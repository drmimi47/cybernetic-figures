"""The Bend's poses that the shared list (site/src/three/poses.ts POSES) does not have, each written by hand and its
contacts solved offline per body (pose_solve.mjs). On the ground: sitting on the grass leaning back on both hands,
sitting hugging the knees, lying on the back with the hands behind the head and a knee up, lying on the front propped
on the elbows with the calves up. On the bridge: fishing with a rod held out over the railing, taking a photo at eye
level, pointing, walking a bike. They stay out of the shared list:
they live in park.json only, with the props some of them hold (export_park.py draws the rod, the camera and the bike
from the solved hands).

The ground (and a deck) is y = 0. A spec is in poses.ts's terms (degrees; `seat` and `lie` in metres); a figure faces +z
at heading 0, its left hand on +x. Each pose names the joint angles the solver may move (with their ranges) and its
contacts: the hips (or the back, or the front) on the ground, the soles flat where the feet rest, the hands on the
ground, round the knees, on a rod, a camera or a handlebar.
"""

from __future__ import annotations

GROUND = 0.0


def _on(eff: str, y: float = GROUND, w: float = 3.0) -> dict:
    return {"eff": eff, "y": y, "w": w}


def _above(eff: str, y: float = GROUND, w: float = 4.0) -> dict:
    return {"eff": eff, "y": y, "ge": True, "w": w}


def _soles() -> list[dict]:
    """Both feet flat on the ground (a standing pose)."""
    return [_on("heelL"), _on("toeL"), _on("heelR"), _on("toeR"), _above("miny:footL"), _above("miny:footR")]


_ARM_RANGE = {"flex": (-40, 150), "abd": (-20, 60), "bend": (0, 150), "twist": (-60, 60), "end": (-60, 40)}


def _arm(side: str) -> list[list]:
    """Every angle of one arm, free in its range."""
    return [[f"arm{side}.{k}", lo, hi] for k, (lo, hi) in _ARM_RANGE.items()]


NEW: dict[str, dict] = {
    "lawnSit": {
        # sitting on the grass, leaning back on both hands; the left leg out, the right knee up
        "spec": {
            "seat": 0.0,
            "pelvis": [-20, 0, 0],
            "spine": [8, 0, 0],
            "neck": [4, 0, 0],
            "head": [4, 0, 0],
            "armL": {"flex": -38, "abd": 16, "bend": 6, "end": -55, "twist": 0},
            "armR": {"flex": -38, "abd": 16, "bend": 6, "end": -55, "twist": 0},
            "legL": {"flex": 108, "abd": 6, "bend": 8, "end": -10},
            "legR": {"flex": 135, "abd": 10, "bend": 95, "end": 15},
        },
        "params": [
            ["seat", -0.12, 0.15],
            ["pelvis.0", -40, 0],
            ["spine.0", -10, 30],
            ["legL.flex", 80, 130],
            ["legL.bend", 0, 30],
            ["legL.end", -40, 20],
            ["legR.flex", 100, 160],
            ["legR.bend", 50, 140],
            ["legR.end", -20, 50],
            ["armL.flex", -80, 0],
            ["armL.bend", 0, 40],
            ["armL.abd", 0, 40],
            ["armL.end", -90, 0],
            ["armR.flex", -80, 0],
            ["armR.bend", 0, 40],
            ["armR.abd", 0, 40],
            ["armR.end", -90, 0],
        ],
        "targets": [
            _on("miny:pelvis", w=4),
            _on("heelL"),
            _above("miny:shinL"),
            _above("miny:thighL"),
            _above("miny:footL"),
            _on("heelR"),
            _on("toeR"),
            _above("miny:footR"),
            _on("handL", 0.03),
            _on("handR", 0.03),
            _above("miny:handL"),
            _above("miny:handR"),
            {"eff": "handL", "z": -0.2, "le": True, "w": 2},
            {"eff": "handR", "z": -0.2, "le": True, "w": 2},
        ],
    },
    "lawnKnees": {
        # sitting on the grass hugging the knees, the feet flat
        "spec": {
            "seat": 0.0,
            "pelvis": [-6, 0, 0],
            "spine": [34, 0, 0],
            "neck": [6, 0, 0],
            "head": [-10, 0, 0],
            "armL": {"flex": 60, "abd": 10, "bend": 40, "twist": 20, "end": 0},
            "armR": {"flex": 60, "abd": 10, "bend": 40, "twist": 20, "end": 0},
            "legL": {"flex": 120, "abd": 8, "bend": 128, "end": 0},
            "legR": {"flex": 118, "abd": 6, "bend": 126, "end": 0},
        },
        "params": [
            ["seat", -0.12, 0.15],
            ["pelvis.0", -30, 15],
            ["spine.0", 10, 60],
            ["legL.flex", 100, 160],
            ["legL.bend", 100, 165],
            ["legL.end", -40, 35],
            ["legR.flex", 100, 160],
            ["legR.bend", 100, 165],
            ["legR.end", -40, 35],
            ["armL.flex", 20, 100],
            ["armL.bend", 10, 120],
            ["armL.abd", -20, 30],
            ["armL.twist", -20, 70],
            ["armR.flex", 20, 100],
            ["armR.bend", 10, 120],
            ["armR.abd", -20, 30],
            ["armR.twist", -20, 70],
        ],
        "targets": [
            _on("miny:pelvis", w=4),
            _on("heelL"),
            _on("toeL"),
            _on("heelR"),
            _on("toeR"),
            _above("miny:footL"),
            _above("miny:footR"),
            # the hands clasped in front of the shins, under the knees (2026-12-03: each reached to the far knee's
            # outside before, which the lay figure's short arms and broad shoulders cannot)
            {"eff": "handL", "ref": {"eff": "kneeL", "d": [-0.06, -0.12, 0.08]}, "w": 2},
            {"eff": "handR", "ref": {"eff": "kneeR", "d": [0.06, -0.12, 0.08]}, "w": 2},
            {"eff": "eye", "z": 0.06, "ge": True, "w": 3},
        ],
    },
    "lieBack": {
        # lying on the back on the grass, the hands behind the head, the right knee up
        "base": "lie",
        "spec": {
            "lie": 0.0,
            "spine": [0, 0, 0],
            "neck": [0, 0, 0],
            "head": [-14, 0, 8],
            "armL": {"flex": 150, "abd": 80, "bend": 135, "twist": 0, "end": 0},
            "armR": {"flex": 150, "abd": 80, "bend": 135, "twist": 0, "end": 0},
            "legL": {"flex": 4, "abd": 6, "bend": 6, "end": -25},
            "legR": {"flex": 60, "abd": 6, "bend": 110, "end": 10},
        },
        "params": [
            ["lie", -0.15, 0.15],
            ["spine.0", -10, 15],
            ["head.0", -40, 10],
            ["legL.flex", -5, 15],
            ["legL.end", -45, 0],
            ["legR.flex", 30, 90],
            ["legR.bend", 60, 140],
            ["legR.end", -20, 40],
            ["armL.flex", 100, 185],
            ["armL.bend", 80, 155],
            ["armL.abd", 10, 120],
            ["armR.flex", 100, 185],
            ["armR.bend", 80, 155],
            ["armR.abd", 10, 120],
        ],
        "targets": [
            _on("miny:pelvis", w=4),
            _on("miny:chest", w=4),
            _on("heelL"),
            _above("miny:footL"),
            _above("miny:thighL"),
            _on("heelR"),
            _on("toeR"),
            _above("miny:footR"),
            _on("miny:head", 0.05),
            {"eff": "handL", "ref": {"eff": "head", "d": [0.06, -0.08, 0.0]}, "w": 1},
            {"eff": "handR", "ref": {"eff": "head", "d": [-0.06, -0.08, 0.0]}, "w": 1},
            _above("miny:handL"),
            _above("miny:handR"),
            _above("miny:forearmL"),
            _above("miny:forearmR"),
            {"eff": "elbowL", "y": 0.12, "le": True, "w": 3},
            {"eff": "elbowR", "y": 0.12, "le": True, "w": 3},
            {"eff": "elbowL", "x": 0.3, "ge": True, "w": 2},
            {"eff": "elbowR", "x": -0.3, "le": True, "w": 2},
        ],
    },
    "lieFront": {
        # lying on the front on the grass, propped on the elbows, the calves up
        "base": "lie",
        "spec": {
            "lie": 0.0,
            "pelvis": [0, 0, 180],
            "spine": [-30, 0, 0],
            "neck": [-10, 0, 0],
            "head": [-14, 0, 0],
            "armL": {"flex": 80, "abd": 18, "bend": 95, "twist": 0, "end": 0},
            "armR": {"flex": 80, "abd": 18, "bend": 95, "twist": 0, "end": 0},
            "legL": {"flex": -4, "abd": 6, "bend": 95, "end": -30},
            "legR": {"flex": -2, "abd": 5, "bend": 65, "end": -30},
        },
        "params": [
            ["lie", -0.15, 0.15],
            ["pelvis.0", -20, 15],
            ["spine.0", -55, -10],
            ["neck.0", -30, 10],
            ["armL.flex", 30, 140],
            ["armL.bend", 40, 150],
            ["armL.abd", -10, 40],
            ["armR.flex", 30, 140],
            ["armR.bend", 40, 150],
            ["armR.abd", -10, 40],
            ["legL.flex", -30, 20],
            ["legR.flex", -30, 20],
        ],
        "targets": [
            _on("miny:pelvis", w=4),
            _on("miny:thighL", w=2),
            _on("miny:thighR", w=2),
            _above("miny:shinL"),
            _above("miny:shinR"),
            _on("miny:forearmL", w=3),
            _on("miny:forearmR", w=3),
            _above("miny:handL"),
            _above("miny:handR"),
            _above("miny:chest", 0.06),
            _above("miny:head", 0.12),
        ],
    },
    "fish": {
        # fishing from the bridge: the rod in both hands, the rear hand at the hip, the fore hand up the rod 0.42 m on,
        # so the rod is held out at 35 degrees above level, over the railing; the head bowed a little to the float
        "base": "stand",
        "spec": {
            "spine": [4, 0, -6],
            "neck": [6, 0, 0],
            "head": [14, 0, 0],
            "armR": {"flex": 40, "abd": 8, "bend": 62, "twist": -10, "end": -6},
            "armL": {"flex": 70, "abd": -2, "bend": 34, "twist": -10, "end": -4},
        },
        "params": [["spine.0", -4, 16], ["spine.2", -20, 10], *_arm("L"), *_arm("R")],
        "targets": [
            *_soles(),
            {"eff": "handR", "x": -0.06, "y": 0.98, "z": 0.26, "w": 3},
            {"eff": "handL", "x": -0.03, "y": 1.221, "z": 0.604, "w": 3},
        ],
    },
    "photo": {
        # taking a photo: a camera held in both hands at eye level, the elbows out
        "base": "stand",
        "spec": {
            "head": [2, 0, 0],
            "armL": {"flex": 62, "abd": 24, "bend": 118, "twist": -20, "end": -10},
            "armR": {"flex": 62, "abd": 24, "bend": 118, "twist": -20, "end": -10},
        },
        "params": [*_arm("L"), *_arm("R")],
        "targets": [
            *_soles(),
            {"eff": "handL", "ref": {"eff": "eye", "d": [0.07, -0.04, 0.24]}, "w": 3},
            {"eff": "handR", "ref": {"eff": "eye", "d": [-0.07, -0.04, 0.24]}, "w": 3},
        ],
    },
    "point": {
        # pointing at something on the water, the right arm out, the head along it
        "base": "stand",
        "spec": {
            "spine": [-2, 2, -4],
            "head": [10, 0, -6],
            "armR": {"flex": 82, "abd": 14, "bend": 6, "twist": 0, "end": 4},
            "armL": {"flex": 8, "abd": 10, "bend": 20},
        },
        "params": _arm("R"),
        "targets": [*_soles(), {"eff": "tipR", "ref": {"eff": "eye", "d": [-0.12, -0.16, 0.44]}, "w": 2}],
    },
    "bikeWalk": {
        # walking a bike, held mid-stride: the right hand on the near grip of its handlebar, the bike on the right
        "spec": {
            "pelvis": [0, 0, 4],
            "spine": [4, 0, -4],
            "head": [2, 0, 0],
            "legL": {"flex": 20, "abd": 3, "bend": 6, "end": 2},
            "legR": {"flex": -14, "abd": 2, "bend": 22, "end": -18},
            "armL": {"flex": -10, "abd": 8, "bend": 18},
            "armR": {"flex": 38, "abd": 22, "bend": 30, "twist": -10, "end": -10},
        },
        "params": [
            ["bob", -0.1, 0.02],
            ["legL.flex", 5, 32],
            ["legL.bend", 0, 25],
            ["legL.end", -15, 25],
            ["legR.flex", -32, -4],
            ["legR.bend", 5, 45],
            ["legR.end", -45, 5],
            *_arm("R"),
        ],
        "targets": [
            _on("heelL"),
            _on("toeR"),
            _above("miny:footL"),
            _above("miny:footR"),
            {"eff": "toeL", "y": 0.02, "ge": True, "w": 2},
            {"eff": "handR", "x": -0.26, "y": 0.98, "z": 0.36, "w": 3},
        ],
    },
}


def figure_input(name: str, body: str) -> dict:
    """One pose on one body, as pose_solve.mjs reads it (its own id, so a target may name the figure's own points)."""
    p = NEW[name]
    fid = f"{name}:{body}"
    targets = []
    for t in p["targets"]:
        t = dict(t)
        if "ref" in t:
            t["ref"] = {**t["ref"], "fig": fid}
        targets.append(t)
    d = {"id": fid, "body": body, "pos": [0, 0, 0], "heading": 0, "spec": p["spec"]}
    if "base" in p:
        d["base"] = p["base"]
    d["solve"] = {"params": p["params"], "targets": targets, "iters": 800}
    return d
