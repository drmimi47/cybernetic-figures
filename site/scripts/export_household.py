"""Export what the Plugins section's Render window shows: v1's live-demo flat (web/src/demo/script.ts DEMO_PLAN), its
household where the demo's author placed them (HOUSEHOLD_AT, ADR 0119), each posed as v1 poses it for the demo's brief
(ADR 0117), and the render v1's Render stage made of each (ADR 0140, 0143, 0144).

v1 runs in-process for the plan (its API's own function, no server) and its own TypeScript runs under Node for the
rest (v1_household.mjs: the demo script's constants, the brief reader, each mannequin posed). Each render is found by
its cache key, worked out here with v1's own `cache_key` from what v1 keys a render by: type, aid, height, the posed
mannequin's posture record, the style line, the model, the prompt version and the figure's own note. The export
stops if a member's render is not in the cache, or if its settings or its square disagree with the member. From the
repo root:

    python -m uv run python site/scripts/export_household.py

Reads the renders from image-archive/renders/ (the committed copy of data/renders/, which it reads only to check
the copy) and checks that site/public/renders/ holds the same images. Writes site/public/data/household.json:
- plan_id, plan: the flat as v1 reads it (export_v1_data.py `compact_plan`, as before);
- brief, style: what Automatic Populate and the Render stage were given;
- people: in the brief's order (the demo's seed rows): the phrase each was read from, its type (v1's ids), the pose
  the brief reader gave it, its note, height, where it stands and faces (plan m; radians counter-clockwise from +x),
  its posed mannequin's joints and gaze in its own frame (feet on y = 0, facing +z, its left +x; the site poses its
  own mannequin to match, src/render/household.ts), its render's key and square (`half`, m: the plan figure's, the
  body at its centre, its front up the image), the inputs the key was worked out from (`keyed`), and `adjust`: the
  small corrections that lay the site's mannequin on its render (ADJUST below);
- earlier: renders in the cache for a member before its note was set (kept in the cache, not shown).
"""

from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = Path(__file__).resolve().parents[1] / "public" / "data" / "household.json"
ARCHIVE = ROOT / "image-archive" / "renders"
CACHE = ROOT / "data" / "renders"
SITE_RENDERS = ROOT / "site" / "public" / "renders"
HELPER = Path(__file__).resolve().parent / "v1_household.mjs"

# Each member's corrections to the site's mannequin, so that it lies on the render v1 made of it (src/render/household.ts
# `Adjust`, `poseAs`, `standOf`). A render is v1's mannequin redrawn by an image model and registered onto the
# mannequin's box (backend render/chroma.py), so the person in it stands, leans and holds its hands a little apart from
# the joints v1 posed. After the general retarget (each hand reaching for v1's wrist, the hips over v1's), these were
# fitted on each render by a search comparing the site's mannequin seen from straight above with the render's alpha
# (their overlap, IoU), then rounded, each kept only if it earned its place and looked natural from the front and the
# side, and held within 5 cm, 8 degrees of turn, 8 of the chest, 15 of the head, 30 of an elbow's swing, 30 of a hand's
# bend and no smaller than 95% of the figure's size. `at`: m, the figure's own frame (x its
# left, z its front); `turn`: degrees toward its left; `chest`: degrees bent forward, twisted left; `head`: degrees nodded
# down, turned left; `wristL`/`wristR`: m, where the hand reaches, moved from v1's wrist; `elbowL`/`elbowR`: degrees, the
# elbow swung out from the body; `handL`/`handR`: degrees, the hand bent at the wrist as a pose's `end` bends it (+
# toward the side the elbow folds to). The fit, per member, from the general retarget to these (IoU): 0.747 -> 0.823,
# 0.758 -> 0.805, 0.673 -> 0.819, 0.852 -> 0.897, 0.720 -> 0.774 (v1's direction-copy retarget before: 0.567, 0.566,
# 0.528, 0.711, 0.533). The three the home page's Render section shows close (rows 0, 1 and 3, RenderPrompt.tsx, drawn
# from above by export_prompt_mannequins.mjs) were fitted again on 2026-12-03 at that size, the search free to bend the
# hands and the result kept only where it also brought the hands' tips nearer the render's: from 0.815, 0.794, 0.891.
ADJUST: dict[int, dict] = {
    # a parent reaching: the render's person stands further into the reach and leans 5 degrees more; its right elbow
    # is turned out and its left hand a centimetre nearer the middle. Both hands are held up at the wrist, the right a
    # little higher and further: the mitten held straight on ran 4 cm past the render's fingers and out of its square
    0: {
        "at": [0, 0.015],
        "chest": [5, 0],
        "elbowR": 15,
        "wristL": [-0.01, 0, 0],
        "wristR": [-0.005, 0.015, 0.01],
        "handL": -20,
        "handR": -25,
        "why": "The render's person stands 1.5 cm further forward and leans 5 degrees further into the reach, the right "
        "elbow turned out and the left hand 1 cm nearer the middle; both hands are held up at the wrist, as the render's "
        "are, the right reaching 1.5 cm higher and 1 cm further.",
    },
    # a parent talking: a slighter person than the mannequin, turned a little to its right and its chest a little to its
    # left, the hanging hand nearer the middle and a little ahead, its elbow out; the raised right hand held up at the
    # wrist and a little higher (held straight on, it ran 5 cm out of the render's square)
    1: {
        "scale": 0.975,
        "turn": -2,
        "chest": [1, 2],
        "wristL": [-0.015, 0, 0.015],
        "wristR": [-0.005, 0.025, -0.01],
        "elbowL": 7,
        "handR": 25,
        "why": "The render's person is a little slighter and turned 2 degrees to its right, the chest turned 2 degrees to "
        "its left, the hanging left hand 1.5 cm nearer the middle and further forward, its elbow out; the raised right "
        "hand is held up at the wrist, as the render's is, and reaches 2.5 cm higher.",
    },
    # the teenager walking: the render's walker is turned 5 degrees to its left and stands 2 cm further back, its chest
    # upright and turned to its left, the right hand (swinging back) further back
    2: {
        "at": [0.01, -0.02],
        "turn": 5,
        "scale": 0.98,
        "chest": [-3, 4],
        "wristR": [0, 0, -0.02],
        "why": "The render's walker is turned 5 degrees to its left and stands 2 cm further back, a little slighter, the "
        "chest 3 degrees more upright and turned 4 degrees to its left, the right hand 2 cm further back.",
    },
    # the child crouching: 1 cm further back, both elbows out, the head bowed a little less and turned a little right,
    # the hands a centimetre nearer (their tips then where the render's are)
    3: {
        "at": [0, -0.01],
        "head": [-7, -2],
        "elbowL": 15,
        "elbowR": 15,
        "wristL": [0, 0, -0.01],
        "wristR": [0, 0, -0.01],
        "why": "The render's child crouches 1 cm further back with both elbows out, the head bowed 7 degrees less and "
        "turned 2 degrees to its right, the hands held 1 cm nearer.",
    },
    # the grandparent reading: a slighter person, bent 2 degrees further over the book, which is held 2 cm nearer
    4: {
        "scale": 0.98,
        "chest": [2, 0],
        "wristL": [0, 0, -0.02],
        "wristR": [0, 0, -0.02],
        "why": "The render's reader is a little slighter, bends 2 degrees further over the book and holds it 2 cm nearer.",
    },
}


def rnd(v, nd: int = 3):
    if isinstance(v, (int, float)):
        return round(float(v), nd)
    return [rnd(c, nd) for c in v]


def v1_household() -> dict:
    node = shutil.which("node")
    if not node:
        raise SystemExit("node is needed to run v1's brief reader and mannequin (v1_household.mjs)")
    out = subprocess.run([node, str(HELPER), str(ROOT / "web")], capture_output=True, text=True, check=False)
    if out.returncode:
        raise SystemExit(f"v1_household.mjs failed:\n{out.stderr}")
    return json.loads(out.stdout)


def same_bytes(a: Path, b: Path) -> bool:
    return a.is_file() and b.is_file() and a.read_bytes() == b.read_bytes()


def main() -> None:
    os.chdir(ROOT)
    sys.path.insert(0, str(ROOT / "backend" / "src"))
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from export_v1_data import compact_plan
    from fastapi.encoders import jsonable_encoder

    import kinematic_entourage.server as srv
    from kinematic_entourage.render.cache import cache_key
    from kinematic_entourage.render.prompt import PROMPT_VERSION, clean_style
    from kinematic_entourage.render.providers import GEMINI_MODEL

    v1 = v1_household()
    plan_id, style = v1["plan"], v1["style"]
    print(f"{plan_id}: the plan ...")
    plan = compact_plan(jsonable_encoder(srv.plan(plan_id)))

    people, earlier = [], []
    for p in v1["people"]:
        if p["at"] is None:
            raise SystemExit("web/src/demo/script.ts HOUSEHOLD_AT is null: the household is drawn, not placed")
        keyed = {
            "type": p["type"],
            "aid": p["aid"],
            "height": p["height"],
            "style": style,
            "model": GEMINI_MODEL,
            "prompt": PROMPT_VERSION,
            "note": p["note"],
        }
        key = cache_key(p["type"], p["aid"], p["height"], p["posture"], style, GEMINI_MODEL, p["note"])
        png, meta = ARCHIVE / f"{key}.png", ARCHIVE / f"{key}.json"
        who = f"row {p['row']} ({p['type']}, {p['pose']}, '{p['phrase']}')"
        if not (png.is_file() and meta.is_file()):
            raise SystemExit(f"{who}: no render {key} in {ARCHIVE.relative_to(ROOT)}")
        if (CACHE / f"{key}.png").is_file() and not same_bytes(png, CACHE / f"{key}.png"):
            raise SystemExit(f"{who}: {key}.png differs between the cache and its archived copy")
        if not same_bytes(png, SITE_RENDERS / f"{key}.png"):
            raise SystemExit(f"{who}: site/public/renders/{key}.png is missing or not the archived render")
        info = json.loads(meta.read_text(encoding="utf-8"))
        settings = (info["type"], info["aid"], info["style"], info.get("note", ""), info["model"])
        if settings != (p["type"], p["aid"], clean_style(style), clean_style(p["note"]), GEMINI_MODEL):
            raise SystemExit(f"{who}: render {key}'s settings {settings} do not match")
        if abs(info["half"] - p["half"]) > 1e-6:
            raise SystemExit(f"{who}: render {key}'s square ({info['half']} m) is not the posed figure's ({p['half']})")
        if p["note"]:
            plain = cache_key(p["type"], p["aid"], p["height"], p["posture"], style, GEMINI_MODEL, "")
            if (ARCHIVE / f"{plain}.png").is_file():
                earlier.append({"row": p["row"], "render": plain, "why": "made before its note was set"})
        at = p["at"]
        people.append(
            {
                "row": p["row"],
                "phrase": p["phrase"],
                "type": p["type"],
                "pose": p["pose"],
                "note": p["note"],
                "height": p["height"],
                "x": at["x"],
                "y": at["y"],
                "heading": at["heading"],
                "render": key,
                "half": round(info["half"], 4),
                "joints": p["joints"],
                "gaze": p["gaze"],
                **({"adjust": ADJUST[p["row"]]} if p["row"] in ADJUST else {}),
                "keyed": {**keyed, "posture": p["posture"]},
            }
        )
        print(f"  {who}: render {key}, half {info['half']:.4f} m")
    for e in earlier:
        print(f"  earlier, row {e['row']}: {e['render']} ({e['why']})")

    data = {
        "source": "v1 in-process (plan) and its own TypeScript under Node (web/src/demo/script.ts, brief.ts, "
        "mannequin/poses.ts); renders by v1's cache key; exported by site/scripts/export_household.py",
        "plan_id": plan_id,
        "plan": plan,
        "brief": v1["brief"],
        "style": style,
        "people": people,
        "earlier": earlier,
    }
    OUT.write_text(json.dumps(data, separators=(",", ":")), encoding="utf-8", newline="\n")
    print(f"{OUT.relative_to(ROOT)}: {len(people)} people, {OUT.stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()
