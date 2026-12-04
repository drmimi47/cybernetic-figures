"""Who each of the Bend's figures is and how it is posed (export_park.py; v1 places, it does not say what anyone does:
ADR 0015). Two ways, and park.json marks which (`by`):

- By hand, one figure at a time, for every figure the camera's start and end frames see on any screen (HAND: the plan
  rectangles round them on a wide screen, with a margin, which the export checks; tests/drawings.test.ts checks every
  screen) and every figure on the road bridge: each line a decision about one figure, made looking
  at where it stands and who stands near it. CAST keys a figure by its index in v1's run on the whole riverfront,
  BRIDGE by its index in v1's run on the bridge's deck alone.
- By its area's fixed rule, for the rest, far from the camera (RULES, `rule`): each space a list of poses and bodies in
  fixed shares, a figure's pick read from its index in v1's run (the golden-ratio sequence, so neighbours differ); two
  figures closer than PAIR m, each the other's nearest, talk, facing each other; a lying pick that does not fit where
  v1 put the figure (its body along its heading off its space, or over a neighbour) sits up instead. Nothing in a
  rule reads the brief: the space a figure stands in picks from poses a floor plan supports there.

A line: index -> (body, pose, turn). The pose is one of the shared poses (site/src/three/poses.ts: stand, walk, talk,
phone, behind, play, reach, cane, wheel, chart; `walk` is held mid-stride) or one of the park's own (park_poses.py:
lawnSit, lawnKnees, lieBack, lieFront, fish, photo, point, bikeWalk). The turn is None to keep the heading
v1 gave the figure; a number of degrees (plan, counter-clockwise from east); ("face", key or (x, y)) to face another
figure (key "r12": the riverfront's 12th, "b3": the bridge's 3rd) or a point, a lying figure's head then pointing at
it; "rail" to face the railing it stands nearest (an angler); "water" to face the river (on the seating steps).
"""

from __future__ import annotations

import math

from shapely.geometry import LineString, Point
from shapely.prepared import prep

E, N, W, S = 0, 90, 180, -90
# the road bridge runs a little east of north
BRIDGE_N, BRIDGE_S = 85, -95
LYING = {"lieBack", "lieFront"}

# plan rectangles (x0, x1, y0, y1) the camera's start and end frames see, with a margin: everyone in them is by hand
HAND = {
    "start": (424.0, 536.0, 360.0, 416.0),
    "end": (95.0, 155.0, 112.0, 236.0),
}

# points a group faces: the middle of the people in it
SQUARE_THREE = (480.3, 407.3)
SQUARE_EAST = (517.4, 395.1)

CAST: dict[int, tuple] = {
    # ---- the seating steps: people sitting in the evening sun facing the water, a few standing at its edge
    11: ("adult", "lawnSit", "water"),
    58: ("adult", "lawnKnees", "water"),
    468: ("teen", "lawnSit", "water"),
    227: ("adult", "lawnSit", "water"),
    81: ("adult", "lawnSit", "water"),
    144: ("adult", "lawnKnees", ("face", "r81")),  # turned to the friend beside them
    175: ("teen", "lieBack", "water"),
    232: ("adult", "stand", "water"),
    423: ("adult", "phone", None),
    251: ("elderly", "lawnSit", "water"),
    231: ("adult", "lawnSit", "water"),
    374: ("adult", "lawnKnees", "water"),
    297: ("adult", "stand", "water"),  # at the water's edge
    398: ("child", "walk", ("face", "r297")),  # down to them
    182: ("teen", "lawnSit", "water"),
    439: ("adult", "walk", "water"),  # stepping down to the water
    400: ("adult", "lawnSit", "water"),
    # ---- the square: two groups of three, a pair, people crossing it, a map read
    30: ("adult", "talk", ("face", SQUARE_THREE)),
    112: ("adult", "talk", ("face", SQUARE_THREE)),
    418: ("teen", "behind", ("face", SQUARE_THREE)),
    95: ("adult", "talk", ("face", SQUARE_EAST)),
    222: ("elderly", "cane", ("face", SQUARE_EAST)),
    487: ("adult", "talk", ("face", SQUARE_EAST)),
    71: ("adult", "talk", ("face", "r323")),
    323: ("adult", "talk", ("face", "r71")),
    153: ("adult", "walk", None),
    160: ("adult", "walk", None),
    223: ("child", "walk", None),  # behind 160
    230: ("adult", "chart", None),
    269: ("adult", "walk", None),
    306: ("adult", "walk", None),
    499: ("adult", "phone", None),
    # ---- the steps' east end, seen on a very wide screen
    348: ("adult", "lawnSit", "water"),
    57: ("teen", "lawnSit", "water"),  # beside them
    # ---- the banks either end of the road bridge
    382: ("adult", "walk", None),  # along the quay walk, past the bridge's head
    464: ("adult", "lawnSit", "water"),
    449: ("teen", "lawnKnees", "water"),
    # ---- what the end frame sees too on a screen taller than wide, turned a quarter (fitShot): the meadows east of
    #      the bridge close by, the quay's far west end on the horizon
    103: ("adult", "phone", None),
    217: ("adult", "lieBack", None),  # two sunbathing side by side
    214: ("adult", "lieFront", None),
    446: ("child", "play", None),  # near them
    327: ("adult", "lawnSit", ("face", "r289")),  # watching the child play
    289: ("child", "play", None),
    266: ("adult", "stand", "water"),  # at the riverside path's edge
    447: ("teen", "lieFront", None),  # on their own, reading
    84: ("adult", "walk", None),
    270: ("adult", "lawnSit", "water"),
    296: ("adult", "lawnKnees", "water"),
}

BRIDGE: dict[int, tuple] = {
    # ---- the west pavement, looking upstream
    2: ("adult", "fish", "rail"),
    14: ("adult", "behind", ("face", (110.5, 191.6))),  # watching the angler's line
    4: ("adult", "photo", 168),  # upriver
    9: ("adult", "bikeWalk", BRIDGE_N),
    0: ("adult", "walk", BRIDGE_S),
    13: ("adult", "fish", "rail"),
    17: ("adult", "point", 182),  # showing the one beside them something on the water
    3: ("adult", "behind", ("face", (106.0, 135.0))),
    15: ("elderly", "walk", BRIDGE_N),
    # ---- the east pavement, looking downstream
    8: ("adult", "fish", "rail"),
    5: ("child", "point", ("face", (141.0, 150.0))),  # at the angler's float
    10: ("adult", "walk", BRIDGE_S),
    16: ("teen", "photo", -4),
    11: ("teen", "talk", ("face", "b12")),
    12: ("teen", "phone", ("face", "b11")),  # showing the other something on it
    1: ("adult", "walk", BRIDGE_N),
    # ---- the crossings at its heads
    6: ("adult", "walk", W),
    7: ("wheelchair", "walk", W),
}

# m: two figures this close, each the other's nearest, talk (where a rule lets pairs talk)
PAIR = 1.6
# m: a lying body's half length along its heading, and the clear ground it needs round it
LIE_HALF, LIE_CLEAR = 1.0, 0.8

_PATHS = {
    "poses": [
        (0.6, "walk"),
        (0.1, "phone"),
        (0.1, "stand"),
        (0.06, "behind"),
        (0.04, "chart"),
        (0.05, "cane"),
        (0.05, "wheel"),
    ],
    "bodies": [(0.72, "adult"), (0.12, "teen"), (0.1, "elderly"), (0.06, "child")],
    "pairs": True,
}
_LAWNS = {
    "poses": [
        (0.26, "lawnSit"),
        (0.14, "lawnKnees"),
        (0.14, "lieBack"),
        (0.1, "lieFront"),
        (0.12, "stand"),
        (0.14, "walk"),
        (0.06, "play"),
        (0.04, "phone"),
    ],
    "bodies": [(0.7, "adult"), (0.18, "teen"), (0.06, "elderly"), (0.06, "child")],
    "pairs": True,
}
RULES: dict[str, dict] = {
    "Streets north": _PATHS,
    "Streets south": _PATHS,
    "Quay walk": _PATHS,
    "Quay paths": _PATHS,
    "Meadow paths": _PATHS,
    "Riverside path": _PATHS,
    "Levee walk": _PATHS,
    "Footbridge": {**_PATHS, "pairs": False},
    "Meadows": _LAWNS,
    "Quay lawns": _LAWNS,
    "Beach": {
        "poses": [
            (0.22, "lieBack"),
            (0.18, "lieFront"),
            (0.2, "lawnSit"),
            (0.1, "lawnKnees"),
            (0.12, "stand"),
            (0.12, "play"),
            (0.06, "walk"),
        ],
        "bodies": [(0.6, "adult"), (0.25, "teen"), (0.15, "child")],
        "pairs": True,
    },
    "Bend square": {
        "poses": [(0.36, "walk"), (0.24, "stand"), (0.14, "phone"), (0.1, "behind"), (0.06, "chart"), (0.1, "cane")],
        "bodies": [(0.72, "adult"), (0.12, "teen"), (0.12, "elderly"), (0.04, "child")],
        "pairs": True,
    },
    "Seating steps": {
        "poses": [(0.45, "lawnSit"), (0.3, "lawnKnees"), (0.1, "stand"), (0.15, "phone")],
        "bodies": [(0.7, "adult"), (0.22, "teen"), (0.08, "elderly")],
        "pairs": False,
        "turn": "water",
    },
    "Playground": {
        "poses": [(0.5, "play"), (0.3, "stand"), (0.2, "behind")],
        "bodies": [(1.0, "adult")],
        "pairs": False,
    },
    "Pool deck": {
        "poses": [(0.3, "lieBack"), (0.3, "lawnSit"), (0.2, "stand"), (0.2, "walk")],
        "bodies": [(0.7, "adult"), (0.3, "teen")],
        "pairs": True,
    },
}
for _s in ("Market plaza", "Kiosk terrace", "Lagoon deck"):
    RULES[_s] = RULES["Bend square"]

# who a pose asks for, whatever the space's mix
_BODY_OF = {"play": "child", "cane": "elderly", "wheel": "wheelchair"}


def _pick(shares: list[tuple[float, str]], u: float) -> str:
    total = sum(s for s, _ in shares)
    acc = 0.0
    for s, v in shares:
        acc += s / total
        if u < acc:
            return v
    return shares[-1][1]


def rule(people: list[dict], spaces: dict) -> list[tuple]:
    """Each figure's (body, pose, turn): its hand line if it has one, else its space's rule."""
    key = [f"{'r' if q['run'] == 'riverfront' else 'b'}{q['i']}" for q in people]
    xy = [(q["p"]["x"], q["p"]["y"]) for q in people]

    def nearest(k: int) -> tuple[float, int]:
        return min((math.dist(xy[k], xy[j]), j) for j in range(len(people)) if j != k)

    near = [nearest(k) for k in range(len(people))]
    inside = {n: prep(g.buffer(-0.3)) for n, g in spaces.items()}
    out = []
    for k, q in enumerate(people):
        if q["hand"] is not None:
            out.append(q["hand"])
            continue
        r = RULES[q["space"]]
        d, j = near[k]
        u = (q["i"] * 0.618034 + 0.31) % 1
        v = (q["i"] * 0.754878 + 0.57) % 1
        if (
            r["pairs"]
            and d <= PAIR
            and near[j][1] == k
            and people[j]["hand"] is None
            and people[j]["space"] == q["space"]
        ):
            out.append((_pick([(s, b) for s, b in r["bodies"] if b != "child"], v), "talk", ("face", key[j])))
            continue
        pose = _pick(r["poses"], u)
        if pose in LYING:
            h = q["p"].get("heading")
            if h is None:
                pose = "lawnSit"
            else:
                a, b = (
                    (xy[k][0] - LIE_HALF * math.cos(h), xy[k][1] - LIE_HALF * math.sin(h)),
                    (
                        xy[k][0] + LIE_HALF * math.cos(h),
                        xy[k][1] + LIE_HALF * math.sin(h),
                    ),
                )
                body = LineString([a, b])
                clear = all(body.distance(Point(xy[j])) > LIE_CLEAR for j in range(len(people)) if j != k)
                if not (clear and inside[q["space"]].contains(body)):
                    pose = "lawnSit"
        body = _BODY_OF.get(pose) or _pick(r["bodies"], v)
        if body == "child" and pose not in ("walk", "stand", "play", "lawnSit", "lawnKnees", "lieBack", "lieFront"):
            body = "teen"
        out.append((body, pose, r.get("turn")))
    return out
