"""Extract a deterministic, stratified subset of Swiss Dwellings apartments as PlanModel JSON.

Usage:
    uv run python scripts/extract_swiss_subset.py [--zip PATH] [--n 50] [--out fixtures/swiss]

Download the archive first (932 MB, CC BY 4.0):
    curl -L -o data/external/swiss-dwellings/swiss-dwellings-v3.0.0.zip \
        https://zenodo.org/api/records/7788422/files/swiss-dwellings-v3.0.0.zip/content

Selection: apartments whose md5(apartment_id) starts with "0" (a stable ~1/16 sample of a
single streaming pass), residential, single elevation, with an entrance door and >= 3
walkable rooms; then stratified by room count and ordered by hash.
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import io
import json
import sys
import zipfile
from collections import defaultdict
from pathlib import Path

from kinematic_entourage.ingest.swiss import plan_from_rows
from kinematic_entourage.validate import validate

csv.field_size_limit(sys.maxsize if sys.maxsize < 2**31 else 2**31 - 1)

DEFAULT_ZIP = Path("data/external/swiss-dwellings/swiss-dwellings-v3.0.0.zip")
MEMBER = "swiss-dwellings-v3.0.0/geometries.csv"


def md5(s: str) -> str:
    return hashlib.md5(s.encode()).hexdigest()


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--zip", type=Path, default=DEFAULT_ZIP)
    ap.add_argument("--n", type=int, default=50)
    ap.add_argument("--out", type=Path, default=Path("fixtures/swiss"))
    ap.add_argument("--prefix", default="0", help="md5 prefix used for the sampling pass")
    args = ap.parse_args()

    groups: dict[str, list[dict]] = defaultdict(list)
    with zipfile.ZipFile(args.zip) as z:
        reader = csv.DictReader(io.TextIOWrapper(z.open(MEMBER), encoding="utf-8"))
        for row in reader:
            aid = row["apartment_id"]
            if aid and row["unit_usage"] == "RESIDENTIAL" and md5(aid).startswith(args.prefix):
                groups[aid].append(row)
    print(f"sampled {len(groups)} apartments", file=sys.stderr)

    candidates = []
    for aid, rows in groups.items():
        areas = [r for r in rows if r["entity_type"] == "area"]
        if len({r["elevation"] for r in areas}) != 1:
            continue
        if not any(r["entity_subtype"] == "ENTRANCE_DOOR" for r in rows):
            continue
        rooms = [r for r in areas if r["entity_subtype"] in {"ROOM", "LIVING_ROOM", "LIVING_DINING", "BEDROOM"}]
        if len(areas) < 3 or not rooms:
            continue
        candidates.append((len(rooms), md5(aid), aid))

    # stratify by number of habitable rooms (1, 2, 3, 4, 5+)
    strata: dict[int, list] = defaultdict(list)
    for n_rooms, _, aid in sorted(candidates):
        strata[min(n_rooms, 5)].append(aid)
    order = []
    while len(order) < args.n and any(strata.values()):
        for k in sorted(strata):
            if strata[k] and len(order) < args.n:
                order.append(strata[k].pop(0))

    args.out.mkdir(parents=True, exist_ok=True)
    index = []
    for aid in order:
        plan = plan_from_rows(aid, groups[aid])
        issues = [str(i) for i in validate(plan) if i.severity != "info"]
        path = args.out / f"{plan.name}.json"
        plan.save(path)
        lv = plan.levels[0]
        index.append(
            {
                "file": path.name,
                "apartment_id": aid,
                "spaces": len(lv.spaces),
                "doors": sum(o.kind == "door" for o in lv.openings),
                "features": len(lv.obstacles),
                "issues": issues,
            }
        )
        print(path, issues or "", file=sys.stderr)
    (args.out / "index.json").write_text(json.dumps(index, indent=1))
    print(f"wrote {len(index)} plans to {args.out}", file=sys.stderr)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
