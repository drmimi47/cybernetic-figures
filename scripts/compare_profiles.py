"""Compare every profile in profiles.yaml against the Path Activity-only baseline (deck slide 12).

Activity profiles were removed (ADR 0015); only layer-only baselines ship, so this compares those
until profiles are added again.

Usage:
    uv run python scripts/compare_profiles.py fixtures/synthetic/apartment.ifc \
        [--figure runs/apartment_profiles.png]

Prints, per profile: Pearson correlation with the Path Activity-only field, share of mass
within 0.9 m of a door, share of the top-10% cells that fall in corridors, and mass share
per room type. Mass shares matter because seeds will be sampled in proportion to S.
"""

from __future__ import annotations

import argparse
import json
import time

import numpy as np
from shapely.geometry import shape
from shapely.ops import unary_union

from kinematic_entourage.field.compose import DEFAULT_RES, FieldEngine, load_profiles
from kinematic_entourage.ingest import load_plan


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("plan")
    ap.add_argument("--res", type=float, default=DEFAULT_RES)
    ap.add_argument("--figure")
    args = ap.parse_args()

    plan = load_plan(args.plan)
    profiles = load_profiles()
    t0 = time.perf_counter()
    eng = FieldEngine(plan, res=args.res)
    results = {n: eng.compute(p) for n, p in profiles.items()}
    elapsed = time.perf_counter() - t0
    g, lv = eng.grid, eng.level

    by_type: dict[str, list] = {}
    for sp in lv.spaces:
        by_type.setdefault(sp.space_type.value, []).append(shape(sp.geometry))
    type_r = {k: g.rasterize(unary_union(v)) for k, v in by_type.items()}
    near_doors = g.rasterize(unary_union([shape(d.geometry).buffer(0.9) for d in eng.ctx.doors]))
    corridor = type_r.get("corridor", np.zeros(g.shape, bool))
    base = results["baseline_path_activity"]

    rows = []
    for name, r in results.items():
        s = r.suitability
        total = float(s.sum()) or 1.0
        common = r.mask & base.mask
        corr = (
            float(np.corrcoef(s[common], base.suitability[common])[0, 1])
            if common.sum() > 2 and s[common].std() > 0
            else None
        )
        top = (s >= np.quantile(s[r.mask], 0.9)) & r.mask
        rows.append(
            {
                "profile": name,
                "corr_with_path_activity": None if corr is None else round(corr, 3),
                "mass_near_doors": round(float(s[near_doors].sum()) / total, 3),
                "top10_in_corridor": round(float((top & corridor).sum()) / max(int(top.sum()), 1), 3),
                "mass_share": {k: round(float(s[m].sum()) / total, 3) for k, m in type_r.items()},
            }
        )
    print(json.dumps({"plan": plan.name, "grid": g.to_dict(), "compute_s": round(elapsed, 3), "rows": rows}, indent=1))

    if args.figure:
        from matplotlib.figure import Figure

        from kinematic_entourage.field.render import draw_field, draw_plan, obstacle_fill

        fig = Figure(figsize=(5 * len(results), 4.6), dpi=120)
        for ax, (n, r) in zip(fig.subplots(1, len(results), squeeze=False)[0], results.items(), strict=True):
            draw_field(ax, r, r.suitability, r.mask)
            draw_plan(ax, lv, labels=False, obstacle_fill=obstacle_fill(r))
            ax.set_title(n.replace("_", " "), fontsize=11)
        fig.tight_layout()
        fig.savefig(args.figure)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
