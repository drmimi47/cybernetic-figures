"""Ingestion: source files -> PlanModel. Everything downstream consumes the PlanModel only."""

from __future__ import annotations

from pathlib import Path

from ..model import PlanModel


class UnsupportedPlan(ValueError):
    """A plan file that is neither IFC nor PlanModel JSON."""


def load_plan(path: str | Path) -> PlanModel:
    """An IFC file (ingested) or a PlanModel JSON file (loaded as saved), by suffix."""
    p = Path(path)
    suffix = p.suffix.lower()
    if suffix == ".ifc":
        from .ifc import ingest_ifc

        return ingest_ifc(p)
    if suffix == ".json":
        return PlanModel.load(p)
    raise UnsupportedPlan(f"unsupported plan file: {p} (expected .ifc or PlanModel .json)")
