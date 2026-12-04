"""Write the opening's third drawing, R-B, a loft with a mezzanine (house_drawing.py: a drawn proposal), and its three
figures posed by hand, to site/public/data/: house-back.svg (the linework seen beyond), house-front.svg (the near
things, the book and the poche) and house.json (the figures, solved, and the drawing's two frames).

    python -m uv run python site/scripts/export_house.py

The brief is "Populate this flat with a teenager reading on the sofa and two adults chatting between floors."; v1's
brief reader (web/src/brief.ts) reads a teenager reading and two adults talking from it (site/tests/house.test.ts).
Who stands where and how is chosen by hand for the drawing, as the brief describes: an adult leaning on the mezzanine's
rail, an adult below looking up at them and talking, the teenager lying on the sofa reading, a knee up. Each is the
site's own mannequin; its contacts with the drawing (soles on the mezzanine's deck and the floor, the hands on the
rail's top, the back on the sofa's seat and the head on its arm) solved offline by pose_solve.mjs. The site only
reads the result: it never runs the solver.

Since the lay figure (2026-12-03), B1 rests its hands on the rail rather than its elbows: the rail stands 1.05 m above
the deck, and the lay figure's upper arm (0.23 m) cannot reach down to it from a standing shoulder, so with its elbows
on the rail it stooped 12 cm lower than the mannequin the loft's silhouette of it was made from (export_loft_figures.py,
no new image made). It keeps that mannequin's place and the height of its eyes instead.

World: section metres, x along the section, y up, z depth beyond the cut plane (the viewer looks along +z); a figure
at heading +90 faces +x, -90 faces -x. Ported from the spike that posed the loft (2026-12-02).
"""

from __future__ import annotations

import json
import subprocess
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
SITE = HERE.parent
DATA = SITE / "public" / "data"
sys.path.insert(0, str(HERE))

import house_drawing as H  # noqa: E402

BRIEF = "Populate this flat with a teenager reading on the sofa and two adults chatting between floors."
MZ = H.MZ
RAIL = H.RAIL_TOP
SOFA_SEAT = 0.45


def foot_on(y: float, w: float = 3, sides: str = "LR") -> list[dict]:
    return [{"eff": f"{p}{s}", "y": y, "w": w} for s in sides for p in ("heel", "toe")]


FIGURES = [
    {
        # an adult on the mezzanine, leaning on the rail: its hands on its top, the elbows above it, the soles on the
        # deck where the loft's silhouette of it stands, and its eyes as high (MZ + 1.46 m)
        "id": "B1",
        "body": "adult",
        "blend": "desk",
        "pos": [3.51, MZ, 0.9],
        "heading": 90,
        "spec": {
            "pelvis": [8, 0, 0],
            "spine": [26, 0, 0],
            "neck": [-4, 0, 0],
            "head": [22, 0, -8],
            "armL": {"flex": 70, "abd": 14, "bend": 90, "twist": 20},
            "armR": {"flex": 70, "abd": 14, "bend": 90, "twist": 20},
            "legL": {"flex": 2, "abd": 3, "bend": 3},
            "legR": {"flex": -9, "abd": 3, "bend": 6, "end": 4},
        },
        "solve": {
            "params": [
                ["pos.x", 3.49, 3.53],
                ["pelvis.0", 0, 25],
                ["spine.0", 5, 45],
                ["armL.flex", 30, 120],
                ["armL.bend", 30, 140],
                ["armL.abd", -10, 40],
                ["armL.twist", -40, 60],
                ["armR.flex", 30, 120],
                ["armR.bend", 30, 140],
                ["armR.abd", -10, 40],
                ["armR.twist", -40, 60],
                ["legR.flex", -25, 10],
                ["legR.end", -20, 30],
                ["legR.bend", 0, 30],
                ["legL.end", -20, 30],
                ["bob", -0.06, 0.03],
            ],
            "targets": [
                {"eff": "elbowL", "y": RAIL + 0.045, "ge": True, "w": 4},
                {"eff": "wristL", "x": 4.03, "y": RAIL + 0.04, "w": 2},
                {"eff": "elbowR", "y": RAIL + 0.045, "ge": True, "w": 4},
                {"eff": "wristR", "x": 4.03, "y": RAIL + 0.04, "w": 2},
                {"eff": "eye", "y": MZ + 1.46, "ge": True, "w": 6},
                {"eff": "maxx:pelvis", "x": 3.92, "le": True, "w": 4},
                *foot_on(MZ),
                {"eff": "maxx:chest", "x": 3.96, "le": True, "w": 4},
            ],
        },
    },
    {
        # an adult below, by the stair, turned to the first and looking up, talking
        "id": "B2",
        "body": "adult",
        "base": "talk",
        "blend": "talk",
        "pos": [4.95, 0.0, 1.05],
        "heading": -90,
        "look": [10, -30],
        "spec": {"spine": [-4, -2, -6], "armR": {"flex": 34, "abd": 12, "bend": 84, "twist": -16, "end": 6}},
    },
    {
        # the teenager, lying on the sofa reading, the right knee up: the back on the seat, the head on the arm
        "id": "B3",
        "body": "teen",
        "base": "lie",
        "blend": "lie",
        "pos": [6.6, 0.0, 3.35],
        "heading": 90,
        "spec": {
            "lie": 0.45,
            "spine": [20, 0, 0],
            "neck": [16, 0, 0],
            "head": [8, 0, 0],
            "armL": {"flex": 62, "abd": 12, "bend": 78, "twist": -10},
            "armR": {"flex": 62, "abd": 12, "bend": 78, "twist": -10},
            "legL": {"flex": 6, "abd": 4, "bend": 8, "end": -20},
            "legR": {"flex": 55, "abd": 6, "bend": 100, "end": 0},
        },
        "solve": {
            "params": [
                ["pos.x", 6.0, 7.4],
                ["lie", 0.35, 0.55],
                ["spine.0", 0, 45],
                ["legR.flex", 20, 90],
                ["legR.bend", 40, 140],
                ["legR.end", -30, 30],
                ["legL.flex", -10, 30],
                ["legL.end", -40, 10],
                ["legL.bend", 0, 40],
            ],
            "targets": [
                {"eff": "miny:head", "y": 0.66, "w": 4},
                {"eff": "miny:head", "x": 5.78, "w": 3},
                {"eff": "miny:pelvis", "y": SOFA_SEAT - 0.02, "w": 4},
                *foot_on(SOFA_SEAT + 0.01, 2, "R"),
                {"eff": "heelL", "y": SOFA_SEAT + 0.025, "w": 3},
                {"eff": "miny:footL", "y": SOFA_SEAT - 0.01, "ge": True, "w": 4},
                {"eff": "miny:thighL", "y": SOFA_SEAT - 0.02, "ge": True, "w": 4},
                {"eff": "miny:chest", "y": SOFA_SEAT, "ge": True, "w": 4},
                {"eff": "maxx:footL", "x": 7.75, "le": True, "w": 4},
            ],
        },
    },
]

# what each figure rests on, and the effectors that rest there (checked within CONTACT_TOL)
RESTS = {
    "B1": {MZ: ["heelL", "toeL", "heelR", "toeR"], RAIL + 0.04: ["wristL", "wristR"]},
    "B2": {0.0: ["heelL", "toeR"]},
    "B3": {SOFA_SEAT - 0.02: ["miny:pelvis"], SOFA_SEAT + 0.01: ["heelR", "toeR"]},
}
CONTACT_TOL = 0.02


def solve() -> list[dict]:
    with tempfile.TemporaryDirectory() as tmp:
        f = Path(tmp) / "figures.json"
        f.write_text(json.dumps([{k: v for k, v in d.items() if k != "blend"} for d in FIGURES]), encoding="utf-8")
        run = subprocess.run(
            ["node", str(HERE / "pose_solve.mjs"), str(f)], capture_output=True, text=True, check=True, cwd=SITE
        )
    return json.loads(run.stdout)


def main() -> None:
    solved = solve()
    figures = []
    for d, s in zip(FIGURES, solved, strict=True):
        e = s["effs"]
        contacts = {}
        for y, names in RESTS[d["id"]].items():
            for n in names:
                off = e[n][1] - y
                if abs(off) > CONTACT_TOL:
                    raise SystemExit(f"{d['id']}: {n} {off:+.3f} m off what it rests on")
                contacts[n] = round(off, 4)
        print(f"  {d['id']} cost {s['cost']:.1e}  " + " ".join(f"{k} {v:+.3f}" for k, v in contacts.items()))
        figures.append(
            {
                "id": d["id"],
                "body": s["body"],
                "stature": s["stature"],
                # the pose it settles from as it arrives (poses.ts POSES), on what it rests
                "blend": d["blend"],
                "spec": s["spec"],
                "pos": s["pos"],
                "heading": s["heading"],
                "look": s["look"],
                "contacts": contacts,
                "hands": {k: e[k] for k in ("handL", "handR", "eye")},
            }
        )
    out = H.svgs({s["id"]: s["effs"] for s in solved})
    for layer in ("back", "front"):
        (DATA / f"house-{layer}.svg").write_text(out[layer], encoding="utf-8", newline="\n")
    doc = {
        "name": "R-B",
        "title": "A loft with a mezzanine",
        "note": "Drawn proposal: an original design, not a real building; figures posed by hand.",
        "brief": BRIEF,
        "frames": out["frames"],
        "figures": figures,
    }
    (DATA / "house.json").write_text(json.dumps(doc, separators=(",", ":")), encoding="utf-8")
    for name in ("house.json", "house-back.svg", "house-front.svg"):
        print(f"{name}: {(DATA / name).stat().st_size / 1024:.1f} KB")


if __name__ == "__main__":
    main()
