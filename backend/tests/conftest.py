from __future__ import annotations

from functools import lru_cache
from pathlib import Path

import pytest

from kinematic_entourage.field.compose import FieldEngine, load_profiles
from kinematic_entourage.ingest.ifc import ingest_ifc
from kinematic_entourage.model import PlanModel
from kinematic_entourage.synthetic.ifc_writer import write_ifc
from kinematic_entourage.synthetic.specs import ALL_SPECS

ROOT = Path(__file__).resolve().parents[2]
SWISS_DIR = ROOT / "fixtures" / "swiss"


@pytest.fixture(scope="session")
def synth_dir(tmp_path_factory) -> Path:
    """Synthetic IFC fixtures regenerated from specs (tests never depend on stale files)."""
    d = tmp_path_factory.mktemp("synthetic")
    for name, spec in ALL_SPECS.items():
        write_ifc(spec, d / f"{name}.ifc")
    return d


_plans: dict[str, PlanModel] = {}


@pytest.fixture(scope="session")
def synth_plans(synth_dir) -> dict[str, PlanModel]:
    if not _plans:
        for name in ALL_SPECS:
            _plans[name] = ingest_ifc(synth_dir / f"{name}.ifc")
    return _plans


@pytest.fixture(scope="session")
def profiles():
    return load_profiles()


@lru_cache(maxsize=None)
def _engine(key: str, res: float, plan_json: str) -> FieldEngine:
    return FieldEngine(PlanModel.model_validate_json(plan_json), res=res)


@pytest.fixture(scope="session")
def engine_for(synth_plans):
    def get(name: str, res: float = 0.1) -> FieldEngine:
        return _engine(name, res, synth_plans[name].model_dump_json(by_alias=True))

    return get


def swiss_files(limit: int | None = None) -> list[Path]:
    files = sorted(p for p in SWISS_DIR.glob("swiss_*.json"))
    return files[:limit] if limit else files
