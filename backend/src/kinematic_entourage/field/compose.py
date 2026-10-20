"""Compose layers into one suitability field per profile (profiles.yaml; activity profiles removed, ADR 0015).

    S_a = mask_a * prior_a * max(0, attract_a - penalty_a) * prod_g L_g, rescaled to max 1
    attract_a = sum_k w_k L_k / sum_k w_k      over layers with w_k > 0 (1 if there are none:
                                               uniform over the mask)
    penalty_a = sum_k |w_k| L_k                over layers with w_k < 0
    L_g                                        gate layers (anchor-bound activities)

`compose()` is the single implementation of this formula; web/src/compose.ts mirrors it
(tested against the API in backend/tests/test_api.py).

`combine()` is the same formula with no gates for a selection of layers, as the workbench shows it and
Populate samples it: their mean weighted by the workbench's influence sliders (ADR 0045), every layer
alike (the plain mean) by default (ADR 0026).
"""

from __future__ import annotations

import hashlib
import json
import time
from collections.abc import Mapping
from dataclasses import asdict, dataclass, field
from importlib import resources
from pathlib import Path
from typing import Literal

import numpy as np
import yaml
from pydantic import BaseModel, Field
from shapely.geometry import shape
from shapely.ops import unary_union

from .. import __version__
from ..model import PlanModel
from ..validate import walkable_region
from .context import Context
from .grid import Grid
from .layers import REGISTRY, load_layer_params

# Grid resolution: 1" cells (ADR 0017), fine enough to resolve furniture gaps; workbench, API and CLI share it
DEFAULT_RES = 0.0254
# Standing adult body radius: half a 19" (1'-7", 483 mm) shoulder width, the middle of the adult male
# 18-20" range (female 17-19"); was half the 470 mm Bodyspace 50th percentile (ADR 0019). No clothing allowance.
ADULT_BODY_RADIUS = 0.2413
SEAT_WALK_RADIUS = ADULT_BODY_RADIUS  # radius used for shared walking layers (e.g. circulation) in seat profiles


class Profile(BaseModel):
    name: str
    description: str = ""
    placement: Literal["floor", "seat"] = "floor"
    body_radius: float = ADULT_BODY_RADIUS
    weights: dict[str, float] = Field(default_factory=dict)
    room_prior: dict[str, float] = Field(default_factory=dict)
    gate: list[str] = Field(default_factory=list)
    """Layers that multiply the result: suitability exists only where they are non-zero."""

    @property
    def walk_radius(self) -> float:
        return SEAT_WALK_RADIUS if self.placement == "seat" else self.body_radius


def _read(name: str, path: str | Path | None) -> str:
    return Path(path).read_text() if path else resources.files(__package__).joinpath(name).read_text()


def load_profiles(path: str | Path | None = None) -> dict[str, Profile]:
    raw = yaml.safe_load(_read("profiles.yaml", path))
    return {k: Profile(name=k, **v) for k, v in raw.items()}


def compose(
    layers: dict[str, np.ndarray],
    weights: dict[str, float],
    gate: list[str],
    mask: np.ndarray,
    prior: np.ndarray,
) -> tuple[np.ndarray, np.ndarray]:
    """Return (normalized suitability, raw unnormalized suitability)."""
    shape_ = mask.shape
    pos = {k: w for k, w in weights.items() if w > 0}
    neg = {k: -w for k, w in weights.items() if w < 0}
    attract = np.ones(shape_, np.float32)
    if pos:
        attract = sum(w * layers[k] for k, w in pos.items()) / sum(pos.values())
    penalty = sum((w * layers[k] for k, w in neg.items()), np.zeros(shape_, np.float32))
    raw = mask * prior * np.clip(attract - penalty, 0, None)
    for k in gate:
        raw = raw * layers[k]
    raw = raw.astype(np.float32)
    m = float(raw.max())
    return ((raw / m) if m > 0 else raw).astype(np.float32), raw


def combine(layers: dict[str, np.ndarray], influence: Mapping[str, float] | None = None) -> np.ndarray:
    """A selection of layers as one 0-1 raster: their mean weighted by `influence` (0-1 per layer, missing
    = 1, ADR 0045), i.e. `compose` with those weights and no gates, unnormalised. Equal influence is the
    plain mean (ADR 0026); only the ratio matters, and with every influence 0 no layer guides (every spot
    alike, 1). No single layer can rule a spot out."""
    weights = {k: float((influence or {}).get(k, 1.0)) for k in layers}
    if any(not np.isfinite(w) or w < 0 for w in weights.values()):
        raise ValueError(f"layer influence must be >= 0, got {weights}")
    shape_ = next(iter(layers.values())).shape
    _, raw = compose(layers, weights, [], np.ones(shape_, bool), np.ones(shape_, np.float32))
    return raw


@dataclass
class FieldResult:
    plan_name: str
    level_id: str
    profile: Profile
    grid: Grid
    mask: np.ndarray
    layers: dict[str, np.ndarray]
    suitability: np.ndarray
    prior: np.ndarray
    domain: np.ndarray
    """Room floor (walkable minus walls): where layers are defined."""
    layer_params: dict = field(default_factory=dict)
    meta: dict = field(default_factory=dict)

    def digest(self) -> str:
        h = hashlib.sha256()
        h.update(np.ascontiguousarray(self.suitability).tobytes())
        h.update(np.ascontiguousarray(self.mask).tobytes())
        return h.hexdigest()

    def breakdown(self, x: float, y: float) -> dict:
        """Per-layer values and weights at a world point ('why is this hot?')."""
        iy, ix = self.grid.index(x, y)
        w = self.profile.weights
        return {
            "suitability": float(self.suitability[iy, ix]),
            "mask": bool(self.mask[iy, ix]),
            "prior": float(self.prior[iy, ix]),
            "layers": {
                k: {"value": float(v[iy, ix]), "weight": w.get(k, 0.0), "gate": k in self.profile.gate}
                for k, v in self.layers.items()
            },
        }


class FieldEngine:
    """Shared raster context for one plan level; caches layers across profiles and params."""

    def __init__(
        self,
        plan: PlanModel,
        level: str | None = None,
        res: float = DEFAULT_RES,
        layer_params: dict | None = None,
    ):
        self.plan = plan
        self.level = plan.level(level)
        t0 = time.perf_counter()
        extent = unary_union([walkable_region(self.level)] + [shape(w.geometry) for w in self.level.walls])
        self.grid = Grid.around(extent, res)
        self.ctx = Context(self.level, self.grid)
        self.layer_params = layer_params if layer_params is not None else load_layer_params()
        self.timings: dict[str, float] = {"context": time.perf_counter() - t0}
        self._cache: dict[tuple, np.ndarray] = {}

    def layer(self, name: str, radius: float, activity: str, params=None) -> np.ndarray:
        ld = REGISTRY[name]
        p = params if params is not None else self.layer_params[name]
        key = (name, round(radius, 4), activity if ld.uses_activity else None, p)
        if key not in self._cache:
            t0 = time.perf_counter()
            self._cache[key] = ld.compute(self.ctx, radius, activity, p)
            self.timings[f"{name}@{radius:.2f}" + (f":{activity}" if ld.uses_activity else "")] = time.perf_counter() - t0
        return self._cache[key]

    def facing(self, name: str, radius: float, activity: str, params=None) -> np.ndarray | None:
        """The layer's facing field (ny, nx, 2; length = confidence), or None if it has none."""
        ld = REGISTRY[name]
        if ld.facing is None:
            return None
        p = params if params is not None else self.layer_params[name]
        key = ("facing", name, round(radius, 4), activity if ld.uses_activity else None, p)
        if key not in self._cache:
            self._cache[key] = ld.facing(self.ctx, radius, activity, p)
        return self._cache[key]

    def room_prior(self, profile: Profile) -> np.ndarray:
        prior = np.ones(self.grid.shape, np.float32)
        for sp in self.level.spaces:
            w = profile.room_prior.get(sp.space_type.value)
            if w is not None and w != 1.0:
                prior[self.grid.rasterize(shape(sp.geometry))] = w
        return prior

    def compute(self, profile: Profile, layer_params: dict | None = None, all_layers: bool = False) -> FieldResult:
        """Field for one profile. `layer_params` overrides engine params per layer;
        `all_layers` also returns layers with zero weight (for the workbench)."""
        t0 = time.perf_counter()
        ctx, g = self.ctx, self.grid
        unknown = (set(profile.weights) | set(profile.gate)) - set(REGISTRY)
        if unknown:
            raise ValueError(f"profile {profile.name}: unknown layers {sorted(unknown)}")
        params = {**self.layer_params, **(layer_params or {})}
        radius = profile.walk_radius
        mask = ctx.placement_mask(profile.placement, radius)
        names = list(REGISTRY) if all_layers else list(dict.fromkeys([*profile.weights, *profile.gate]))
        layers = {k: self.layer(k, radius, profile.name, params[k]) for k in names}
        prior = self.room_prior(profile)
        s, _ = compose(layers, profile.weights, profile.gate, mask, prior)
        if s.max() == 0:
            ctx.warnings.append(f"profile {profile.name}: suitability is zero everywhere")
        self.timings[f"compose:{profile.name}"] = time.perf_counter() - t0
        res = FieldResult(
            plan_name=self.plan.name,
            level_id=self.level.id,
            profile=profile,
            grid=g,
            mask=mask,
            layers=layers,
            suitability=s,
            prior=prior,
            domain=ctx.room_floor,
            layer_params={k: params[k] for k in names},
        )
        res.meta = {
            "version": __version__,
            "plan_hash": self.plan.content_hash(),
            "level": self.level.name or self.level.id,
            "grid": g.to_dict(),
            "mask_area_m2": round(float(mask.sum()) * g.res**2, 3),
            "warnings": list(dict.fromkeys(ctx.warnings)),
            "digest": res.digest(),
        }
        return res


def save_run(result: FieldResult, plan: PlanModel, out_dir: str | Path, timings: dict | None = None) -> Path:
    out = Path(out_dir)
    out.mkdir(parents=True, exist_ok=True)
    plan.save(out / "plan.json")
    np.savez_compressed(
        out / "field.npz",
        suitability=result.suitability,
        mask=result.mask,
        prior=result.prior,
        domain=result.domain,
        **{f"layer_{k}": v for k, v in result.layers.items()},
    )
    (out / "config.yaml").write_text(
        yaml.safe_dump(
            {
                "profile": result.profile.model_dump(),
                "layer_params": {k: asdict(v) for k, v in result.layer_params.items()},
                "grid": result.grid.to_dict(),
            },
            sort_keys=False,
        )
    )
    summary = dict(result.meta)
    if timings:
        summary["timings_s"] = {k: round(v, 4) for k, v in timings.items()}
    (out / "summary.json").write_text(json.dumps(summary, indent=1))
    return out
