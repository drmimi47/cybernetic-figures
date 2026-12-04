"""The opening's loft: a real person's silhouette for each of its three figures, made by v1's image model from the
posed mannequin as the section shows it, for the poché the loft ends on (site/src/opening/house.ts).

    python -m uv run python site/scripts/export_loft_figures.py            # call only for a figure with no generation yet
    python -m uv run python site/scripts/export_loft_figures.py --again B2 # one more generation for B2 (budget allowing)
    python -m uv run python site/scripts/export_loft_figures.py --offline  # never call; redo the files from the cache
    python -m uv run python site/scripts/export_loft_figures.py --mock     # v1's offline mock instead of the model

Why not v1's /api/render: its prompt (render/prompt.py `build_prompt`) and its cutout's registration are for overhead
plan figures, seen from directly above. The loft is a section, seen from the side; so this script builds its own fixed
prompt in the spirit of v1's rules (CLAUDE.md "Render stage", ADR 0140, 0143, 0144) and calls v1's own adapter.

The steps, and what each one loses:
1. References (data/renders/loft/refs/, copied to site/public/renders/loft/<id>.ref.png). Each posed mannequin alone,
   in the loft's exact pose, through the section's own camera (HouseScene: orthographic, looking along +z, its lights
   and porcelain), on flat chroma green, 1024 px square, framed on the mannequin with a margin (refs.json keeps each
   square's region of the section, in m). Captured once by a temporary dev page, since deleted. Lost: depth (the near
   and far limbs overlap), everything around the figure (the rail, the sofa, the stair are not drawn).
   They show the mannequin of their day. Since 2026-12-03 the site draws the lay figure instead, re-solved
   (export_house.py) to stand where these did: its outline in the section is within 3 cm of theirs (B1's back, 6 cm;
   the tops of the heads within 2 cm). So the silhouettes keep the registration they were given here, and no image
   was made again.
2. The prompt (<id>.prompt.txt): the figure's type, as v1 names it (prompt.py `AGE`), one short neutral style line,
   the same for all three, and a few fixed phrases on the pose and on what it rests on that is not drawn. Never the
   brief's activity words: no reading, no talking, no book (the drawing's own book stays). Lost: anything a picture and
   a few phrases do not say; the model invents the person's build, hair and clothes.
3. The call: v1's provider (render/providers.py, Gemini, `GEMINI_MODEL`), its key read by v1's key store
   (render/keys.py: the environment, then the repo's .env), never printed, logged, written or returned. At most
   MAX_CALLS generations per figure, each kept in data/renders/loft/ (gitignored, as v1's cache is) and never made
   again; calls.json counts them, failures included. Lost: nothing kept; the model's image is 1024 px RGB on green.
4. The key: v1's own chroma key (render/chroma.py `key_out`: alpha from greenness, despill, a 0.6 px soft edge, specks
   dropped). Lost: hair finer than a pixel or two; any green on the person would be keyed through.
5. The registration, to the mannequin (`register`): one even scale and a shift, no rotation and no warping. The scale
   brings the person to the mannequin's stature (its height for the two standing; for the teenager lying down, its
   length); the lowest point goes to the mannequin's (the soles on the floor, the teenager's seat on the sofa); along
   the floor, the feet go to the mannequin's feet, the teenager where it best covers the mannequin. A person who faces
   the other way is mirrored (a silhouette has no handedness), and said so. Lost: the person's limbs stay where the
   model drew them, a few cm from the mannequin's; `iou` measures how well the two outlines cover each other.
6. The silhouette (<id>.silhouette.png, grey levels = coverage): the registered alpha cut at one half, pinholes under
   120 px filled, outlying islands dropped, at four times the size with the stair-steps blurred off and averaged back
   down (export_render_styles.py's `silhouette`), so its edge is anti-aliased. Lost: everything inside the outline
   (clothes, face, the gaps narrower than a pixel or two).
7. On the page: each silhouette is a quad in the section over its figure's region, filled with the poché's grey.

Writes site/public/renders/loft/: <id>.ref.png, <id>.prompt.txt, <id>.png (the person, keyed and registered on the
reference's square), <id>.silhouette.png, and loft.json (each figure's region, the generation used, the registration,
its fit). Never the key.
"""

from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import json
import shutil
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path.insert(0, str(ROOT / "backend" / "src"))
sys.path.insert(0, str(HERE))

from export_render_styles import poche, silhouette  # noqa: E402

from kinematic_entourage.render.chroma import key_out, mask_of, read_image  # noqa: E402
from kinematic_entourage.render.prompt import AGE  # noqa: E402

CACHE = ROOT / "data" / "renders" / "loft"
REFS = CACHE / "refs"
OUT = ROOT / "site" / "public" / "renders" / "loft"

# bump when the prompt's template or phrases change: a generation made under another version is not used
PROMPT_VERSION = "loft-1"
MAX_CALLS = 3  # generations per figure, at most (the author's budget: 9 in all)
SIZE = 1024  # px: the references' square, and every image written
STYLE = "everyday casual clothing in plain muted colours"  # one short neutral line, the same for all three
FEET_BAND = 0.04  # share of the figure's height at its foot: where the feet are read from
SHIFT = 0.15  # share of the box's width: how far along the seat the teenager's person may be moved to fit
ISLAND = 0.03  # a separate piece of the silhouette smaller than this share of the largest is dropped
MIRROR_GAIN = 0.05  # the mirrored person is used only if it covers the mannequin this much better

# Each figure: its type as v1 names it, which way it faces in the section, what it rests on (`feet`, or `seat`: lying
# on the sofa), how its stature is measured in the picture, and the fixed phrases on its pose and on what holds it up
# that the picture leaves out. Written by hand from the poses solved in export_house.py, as the poses themselves were.
FIGURES = {
    "B1": {
        "type": "adult",
        "faces": "right",
        "rest": "feet",
        "stature": "height",
        "pose": (
            "standing on both feet, legs straight, the upper body bent forward from the hips, both forearms held out "
            "level in front of the chest, elbows bent, the head bowed a little, looking down ahead"
        ),
        "held": (
            "The mannequin leans its forearms on a railing that is not shown: draw no railing; the forearms stay in "
            "the air exactly where the mannequin's are."
        ),
    },
    "B2": {
        "type": "adult",
        "faces": "left",
        "rest": "feet",
        "stature": "height",
        "pose": (
            "standing upright on both feet, the head tilted back, looking up and ahead; one arm raised forward, "
            "elbow bent, the hand open at about shoulder height; the other arm hanging, the hand by the thigh"
        ),
        "held": "They stand on a floor that is not shown: draw no floor.",
    },
    "B3": {
        "type": "teenager",
        "faces": "up",
        "rest": "seat",
        "stature": "length",
        "pose": (
            "lying on the back, face up, the head at the image's left end, propped up so the upper body is a little "
            "raised; one knee bent up high with that foot flat; the other leg straight out, the heel down and the "
            "toes up; both hands raised together in front of the face, elbows bent"
        ),
        "held": (
            "The mannequin lies on a sofa that is not shown: draw no sofa, cushion, bed or anything else under or "
            "behind them; the body lies in the air exactly where the mannequin's does."
        ),
    },
}
FACING = {
    "right": (
        "Facing: the person faces the RIGHT edge of the image, exactly as the mannequin in image 1 does: their face, "
        "chest, knees and toes point toward the right edge; the back of the head, the back and the heels toward the "
        "left edge. Never turn them toward the camera or the other way."
    ),
    "left": (
        "Facing: the person faces the LEFT edge of the image, exactly as the mannequin in image 1 does: their face, "
        "chest, knees and toes point toward the left edge; the back of the head, the back and the heels toward the "
        "right edge. Never turn them toward the camera or the other way."
    ),
    "up": (
        "Facing: the person lies with their face and chest toward the TOP edge of the image, the head at the left end "
        "and the feet toward the right edge, exactly as the mannequin in image 1 does. Never turn them toward the "
        "camera, face down, or end to end."
    ),
}

# Which generation each figure uses (1-based, in data/renders/loft/<id>.<n>.png), chosen by looking at them against
# their references; why, in WHY (decided 2026-12-03: the first of each, so three calls in all).
CHOSEN: dict[str, int | None] = {"B1": 1, "B2": 1, "B3": 1}
WHY: dict[str, str] = {
    "B1": "faces right as the mannequin does, bent forward from the hips, the forearms out where the rail's top is, "
    "no rail drawn; its outline follows the mannequin's from the soles to the hands",
    "B2": "faces left, the head back looking up, the near hand open at shoulder height and the other by the thigh, as "
    "the mannequin is; the closest of the three to its mannequin",
    "B3": "lies face up, head at the left, the knee up and the other leg out, the hands raised where the book is "
    "drawn; nothing drawn under them",
}


def build_prompt(fid: str) -> str:
    f = FIGURES[fid]
    return (
        "Image 1 is the pose reference: a plain white mannequin seen exactly from the side, as an architectural "
        "section shows a person, on a green background. Match its pose, orientation, position and scale exactly.\n\n"
        f"Generate one photorealistic person: {AGE[f['type']]}, in exactly the pose of the mannequin, with real "
        "human proportions (a real head, neck, shoulders, hands and feet, not the mannequin's simplified ones). "
        f"Pose: {f['pose']}.\n\n"
        "Viewpoint: a true side elevation, the camera level with the person and exactly side-on, looking straight "
        "across: orthographic, no perspective, not from above or below, not a three-quarter view. We see the person "
        "in profile, as the mannequin is seen.\n\n"
        f"{FACING[f['faces']]}\n\n"
        "Framing: the whole body inside the image, at the same scale and in the same place as the mannequin in "
        "image 1, not re-centred; the lowest point of the body at the same height in the image as the mannequin's.\n\n"
        f"{f['held']} No props, furniture or objects of any kind; the hands are empty. Clothing: {STYLE}. Neutral "
        "appearance otherwise. Nothing green on the person.\n\n"
        "Background: a flat, uniform pure chroma green (#00FF00) everywhere around the person, with no shadow, "
        "floor, gradient, texture, text or border."
    )


# ---- the calls ----------------------------------------------------------------------------------------------------


def ledger_path(mock: bool) -> Path:
    return (CACHE / "mock" if mock else CACHE) / "calls.json"


def read_ledger(mock: bool) -> dict[str, list[dict]]:
    p = ledger_path(mock)
    return json.loads(p.read_text(encoding="utf-8")) if p.exists() else {}


def generate(fid: str, ledger: dict[str, list[dict]], mock: bool) -> None:
    """One generation for `fid`, through v1's adapter; counted whether it comes back or not."""
    from kinematic_entourage.render.keys import KeyStore, load_dotenv
    from kinematic_entourage.render.providers import Mock, RefImage, RenderError, provider_from_env

    calls = ledger.setdefault(fid, [])
    if len(calls) >= MAX_CALLS:
        raise SystemExit(f"{fid}: {len(calls)} generations made, the budget is {MAX_CALLS}; not calling again")
    provider = Mock(delay=0) if mock else provider_from_env()
    if not mock and provider.name != "gemini":
        raise SystemExit("KE_RENDER_PROVIDER is not gemini: unset it, or pass --mock")
    key = None
    if provider.needs_key:
        key, _ = KeyStore(load_dotenv(ROOT / ".env")).get()
        if not key:
            raise SystemExit("no image model key (GEMINI_API_KEY in the environment or the repo's .env)")
    prompt = build_prompt(fid)
    ref = (REFS / f"{fid}.ref.png").read_bytes()
    n = len(calls) + 1
    entry = {
        "n": n,
        "model": provider.model,
        "prompt_version": PROMPT_VERSION,
        "prompt_sha": hashlib.sha256(prompt.encode()).hexdigest()[:16],
        "at": dt.datetime.now(dt.UTC).isoformat(timespec="seconds"),
    }
    calls.append(entry)
    folder = ledger_path(mock).parent
    folder.mkdir(parents=True, exist_ok=True)
    # counted before the call, so a crash mid-call still counts against the budget
    ledger_path(mock).write_text(json.dumps(ledger, indent=1), encoding="utf-8")
    print(f"{fid}: generation {n} of {MAX_CALLS} ({provider.name}) ...", flush=True)
    try:
        png = provider.generate(prompt, [RefImage("side", ref)], key)
    except RenderError as e:
        entry["error"] = e.kind
        print(f"{fid}: no image ({e.kind}: {e.message})")
    except Exception as e:  # anything else: its type only, never its text (nothing of the request is echoed)
        entry["error"] = type(e).__name__
        print(f"{fid}: no image ({type(e).__name__})")
    else:
        name = f"{fid}.{n}.png"
        (folder / name).write_bytes(png)
        (folder / f"{fid}.{n}.prompt.txt").write_text(prompt, encoding="utf-8")
        entry["file"] = name
        print(f"{fid}: kept {name}")
    finally:
        key = None
        ledger_path(mock).write_text(json.dumps(ledger, indent=1), encoding="utf-8")


# ---- the registration and the silhouette --------------------------------------------------------------------------


def box(mask: np.ndarray) -> tuple[int, int, int, int]:
    """x0, x1, y0, y1 (px, end exclusive) of the mask's pixels."""
    ys, xs = np.nonzero(mask)
    return int(xs.min()), int(xs.max()) + 1, int(ys.min()), int(ys.max()) + 1


def feet_x(mask: np.ndarray) -> float:
    """The middle of the feet: the mean x of the mask's pixels in its lowest FEET_BAND of its height."""
    _, _, y0, y1 = box(mask)
    band = mask[max(y0, y1 - max(2, round(FEET_BAND * (y1 - y0)))) : y1]
    return float(np.nonzero(band)[1].mean()) + 0.5


def warp(rgba: np.ndarray, s: float, tx: float, ty: float) -> np.ndarray:
    """The image scaled by s and moved by (tx, ty) px onto a SIZE square: out(u, v) = in((u - tx) / s, (v - ty) / s)."""
    im = Image.fromarray(np.clip(np.rint(rgba * 255), 0, 255).astype(np.uint8), "RGBA")
    out = im.transform(
        (SIZE, SIZE), Image.Transform.AFFINE, (1 / s, 0, -tx / s, 0, 1 / s, -ty / s), Image.Resampling.BICUBIC
    )
    return np.asarray(out, dtype=np.float32) / 255.0


def iou(a: np.ndarray, b: np.ndarray) -> float:
    return float((a & b).sum() / max(1, (a | b).sum()))


def register(fid: str, person: np.ndarray, ref_mask: np.ndarray) -> dict:
    """The person scaled to the mannequin's stature, its lowest point on the mannequin's and its feet on the
    mannequin's (the teenager: moved along the seat to where it covers the mannequin best)."""
    f = FIGURES[fid]
    mask = person[..., 3] > 0.5
    rx0, rx1, ry0, ry1 = box(ref_mask)
    px0, px1, py0, py1 = box(mask)
    s = (ry1 - ry0) / (py1 - py0) if f["stature"] == "height" else (rx1 - rx0) / (px1 - px0)
    ty = ry1 - s * py1
    if f["rest"] == "feet":
        tx = feet_x(ref_mask) - s * feet_x(mask)
        out = warp(person, s, tx, ty)
        return {"s": s, "tx": tx, "ty": ty, "out": out, "iou": iou(out[..., 3] > 0.5, ref_mask)}
    # along the seat: the shift that covers the mannequin best, from the boxes' centres aligned
    tx0 = (rx0 + rx1) / 2 - s * (px0 + px1) / 2
    base = warp(person, s, tx0, ty)[..., 3] > 0.5
    reach = round(SHIFT * (rx1 - rx0))
    best = (-1.0, 0)
    for d in range(-reach, reach + 1):
        moved = np.zeros_like(base)
        if d >= 0:
            moved[:, d:] = base[:, : SIZE - d]
        else:
            moved[:, :d] = base[:, -d:]
        best = max(best, (iou(moved, ref_mask), d))
    out = warp(person, s, tx0 + best[1], ty)
    return {"s": s, "tx": tx0 + best[1], "ty": ty, "out": out, "iou": iou(out[..., 3] > 0.5, ref_mask)}


def islands(alpha: np.ndarray) -> tuple[np.ndarray, int]:
    """The alpha with any separate piece much smaller than the person dropped, and how many were."""
    lab, n = ndimage.label(alpha > 0.5)
    if n <= 1:
        return alpha, 0
    sizes = ndimage.sum_labels(np.ones_like(alpha), lab, index=np.arange(1, n + 1))
    small = 1 + np.flatnonzero(sizes < ISLAND * sizes.max())
    # each dropped piece with its soft edge: the pixels nearer it than the person
    keep = ~np.isin(lab, small) & (lab > 0)
    near_small = ndimage.distance_transform_edt(~np.isin(lab, small)) < ndimage.distance_transform_edt(~keep)
    return np.where(near_small, 0.0, alpha), len(small)


def to_m(region: list[float], b: tuple[int, int, int, int]) -> list[float]:
    """A px box on the reference's square as section m: x0, x1, y0, y1 (y up)."""
    x0, x1, y0, y1 = region
    sx = (x1 - x0) / SIZE
    sy = (y1 - y0) / SIZE
    return [round(x0 + b[0] * sx, 4), round(x0 + b[1] * sx, 4), round(y1 - b[3] * sy, 4), round(y1 - b[2] * sy, 4)]


def process(fid: str, gen: Path, region: list[float]) -> dict:
    ref = read_image((REFS / f"{fid}.ref.png").read_bytes())
    ref_mask = mask_of(ref[..., :3])
    raw = Image.open(gen).convert("RGB")
    size_in = list(raw.size)
    if raw.size != (SIZE, SIZE):
        raw = raw.resize((SIZE, SIZE), Image.Resampling.LANCZOS)
    keyed = key_out(np.asarray(raw, dtype=np.float32) / 255.0)
    keyed[..., 3], dropped = islands(keyed[..., 3])
    plain = register(fid, keyed, ref_mask)
    mirrored = register(fid, keyed[:, ::-1].copy(), ref_mask)
    use_mirror = mirrored["iou"] > plain["iou"] + MIRROR_GAIN
    reg = mirrored if use_mirror else plain
    person = reg["out"]
    sil = poche(silhouette(person[..., 3]))
    sil_mask = sil > 0.5
    return {
        "person": person,
        "silhouette": sil,
        "info": {
            "model_image_px": size_in,
            "mirrored": bool(use_mirror),
            "scale": round(reg["s"], 4),
            "offset_px": [round(reg["tx"], 1), round(reg["ty"], 1)],
            "iou": round(iou(sil_mask, ref_mask), 3),
            "iou_other_way": round((plain if use_mirror else mirrored)["iou"], 3),
            "islands_dropped": dropped,
            "box": to_m(region, box(sil_mask)),
            "mannequin_box": to_m(region, box(ref_mask)),
        },
    }


def write_l(path: Path, v: np.ndarray) -> None:
    Image.fromarray(np.clip(np.rint(v * 255), 0, 255).astype(np.uint8), "L").save(path, optimize=True)


def write_rgba(path: Path, rgba: np.ndarray) -> None:
    # fully clear pixels black, so the file is the same every run
    rgba = np.where(rgba[..., 3:4] > 0, rgba, 0.0)
    Image.fromarray(np.clip(np.rint(rgba * 255), 0, 255).astype(np.uint8), "RGBA").save(path, optimize=True)


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--again", nargs="*", default=[], help="one more generation for these figures (budget allowing)")
    ap.add_argument("--offline", action="store_true", help="never call the model; use the generations kept")
    ap.add_argument(
        "--mock", action="store_true", help="v1's offline mock instead of the model (kept apart, not counted)"
    )
    args = ap.parse_args()
    refs = json.loads((REFS / "refs.json").read_text(encoding="utf-8"))
    ledger = read_ledger(args.mock)
    folder = CACHE / "mock" if args.mock else CACHE

    def made(fid: str) -> list[dict]:
        return [c for c in ledger.get(fid, []) if c.get("file") and c["prompt_version"] == PROMPT_VERSION]

    if not args.offline:
        for fid in FIGURES:
            if fid in args.again or not made(fid):
                generate(fid, ledger, args.mock)

    out = CACHE / "mock" / "out" if args.mock else OUT
    out.mkdir(parents=True, exist_ok=True)
    result: dict = {
        "note": "Each loft figure's silhouette: a real person made by v1's image model from the posed mannequin seen "
        "side-on (<id>.ref.png, <id>.prompt.txt), keyed, registered to the mannequin and cut at one half "
        "(scripts/export_loft_figures.py).",
        "prompt_version": PROMPT_VERSION,
        "style": STYLE,
        "size": SIZE,
        "figures": {},
    }
    for fid in FIGURES:
        gens = made(fid)
        if not gens:
            print(f"{fid}: no generation kept")
            continue
        pick = CHOSEN[fid] if not args.mock else None
        entry = next((c for c in gens if c["n"] == pick), gens[0])
        region = refs[fid]["region"]
        done = process(fid, folder / entry["file"], region)
        write_rgba(out / f"{fid}.png", done["person"])
        write_l(out / f"{fid}.silhouette.png", done["silhouette"])
        shutil.copyfile(REFS / f"{fid}.ref.png", out / f"{fid}.ref.png")
        (out / f"{fid}.prompt.txt").write_text(build_prompt(fid) + "\n", encoding="utf-8")
        result["figures"][fid] = {
            "type": FIGURES[fid]["type"],
            "region": [round(v, 4) for v in region],
            "model": entry["model"],
            "generation": entry["n"],
            "generations": len(ledger.get(fid, [])),
            "why": WHY.get(fid, ""),
            **done["info"],
        }
        i = done["info"]
        print(
            f"{fid}: generation {entry['n']}, scale {i['scale']}, iou {i['iou']} (other way {i['iou_other_way']}), "
            f"mirrored {i['mirrored']}, islands dropped {i['islands_dropped']}"
        )
    (out / "loft.json").write_text(json.dumps(result, indent=1) + "\n", encoding="utf-8")
    print(f"wrote {out.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
