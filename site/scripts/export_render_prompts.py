"""Export what v1's Render stage told the image model about three posed figures, for the site's "What Render is told"
section (src/sections/RenderPrompt.tsx).

Reads the three renders whose whole chain is kept in image-archive/renders/ (ADR 0144): `<key>.prompt.txt` (the
prompt as sent), `<key>.json` (the figure's settings), `<key>.ref1.png` (the overhead reference, image 1) and
`<key>.ref2.png` (the side view, image 2). Splits each prompt into segments tagged by where their words come from,
parses the parts' positions and the hidden parts out of the text itself, and checks that the segments join back to
the prompt exactly. From the repo root:

    python -m uv run python site/scripts/export_render_prompts.py

Writes site/public/data/render_prompts.json, and copies the two references of each figure to
site/public/renders/<key>.ref1.png and <key>.ref2.png unchanged (as sent). The keyed overhead reference
(<key>.ref.png, the mannequin on the page's paper) comes from scripts/key_reference.py.

The prompts were written by backend/src/kinematic_entourage/render/prompt.py, whose paragraphs are joined with "\\n\\n";
git checks the .txt files out with CRLF on Windows (core.autocrlf), so CRLF is read back as LF: the text sent.
The two adult prompts came from an earlier template (before the sentence on hands nearer the top edge than the
head); they are split as they are.

Segment kinds:
- fixed: a paragraph or sentence the same in every prompt (`label` names it); the site collapses these;
- plain: the template's own words round a value ("Generate one photorealistic person: ", " Clothing: ");
- type: the age the figure's participant type is told as;
- pose: the posture, in phrases worded from the posed mannequin's measurements by fixed thresholds;
- marks: where each part is in image 1 (% across, % down), measured from the posed mannequin;
- hidden: the parts the camera above cannot see, named as hidden;
- style: the style line typed in the Render panel (told as clothing);
- note: the figure's own note, in the user's words (told as appearance);
- break: the blank line between paragraphs.
`marks` on a segment lists the parts it speaks of (head, l_hand, r_hand, l_elbow, r_elbow, l_knee, r_knee, l_foot,
r_foot), so the site can link the words to the dots.
"""

from __future__ import annotations

import json
import re
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / "image-archive" / "renders"
OUT = ROOT / "site" / "public" / "data" / "render_prompts.json"
RENDERS = ROOT / "site" / "public" / "renders"

# the three figures with the whole chain kept, from the live demo's household (web/src/demo/script.ts BRIEF), in the
# order the site shows them: who they are, a short tab name, the brief's phrase for each, its activity word and the
# pose that word gave (web/src/brief.ts: the earliest activity word in the phrase wins)
FIGURES = [
    ("248d60ed0d3a28af8c8cd1ef", "The child", "playing", "a young child playing", "playing", "crouch"),
    ("0e5eeee01bb481a2996b3956", "A parent", "cooking", "one cooking", "cooking", "reach"),
    ("9ed233111508a742e5fc4057", "A parent", "on the phone", "one talking on the phone", "talking", "talk"),
]

BRIEF = (
    "A family flat in Zurich on a Sunday afternoon: two parents, one cooking and one talking on the phone, a teenager "
    "heading to their room, a young child playing and a grandparent reading."
)

# the parts as the prompt names them (render/prompt.py MARK_NAMES), in its order
MARK_NAMES = {
    "head (its centre)": "head",
    "left hand": "l_hand",
    "right hand": "r_hand",
    "left elbow": "l_elbow",
    "right elbow": "r_elbow",
    "left knee": "l_knee",
    "right knee": "r_knee",
    "left foot": "l_foot",
    "right foot": "r_foot",
}
LEGS = ["l_knee", "r_knee", "l_foot", "r_foot"]

FIXED_PARAGRAPHS = {
    "Image 1 is the overhead pose reference": "Images 1 and 2",
    "Viewpoint:": "Viewpoint",
    "Seen from directly above,": "What shows from above",
    "Facing:": "Facing",
    "Background:": "Background",
}


def seg(text: str, kind: str, marks: list[str] | None = None, label: str | None = None) -> dict:
    s: dict = {"text": text, "kind": kind}
    if marks:
        s["marks"] = marks
    if label:
        s["label"] = label
    return s


def must(pattern: str, text: str) -> re.Match:
    m = re.fullmatch(pattern, text, re.S)
    if not m:
        raise ValueError(f"unexpected prompt text: {text[:80]!r}")
    return m


def pose_segments(pose: str) -> list[dict]:
    """The posture's phrases, each linked to the parts it speaks of: the legs' phrase to the knees and feet, an arm's
    to its hand and elbow, the head's to the head."""
    assert pose.endswith("."), pose
    clauses: list[str] = []
    for piece in pose[:-1].split("; "):
        # "left upper arm ...; hand ...": one arm's phrase, its upper arm and its hand
        if piece.startswith("hand ") and clauses:
            clauses[-1] += "; " + piece
        else:
            clauses.append(piece)
    out: list[dict] = []
    for i, c in enumerate(clauses):
        if i:
            out.append(seg("; ", "pose"))
        if c.startswith("left "):
            marks = ["l_hand", "l_elbow"]
        elif c.startswith("right "):
            marks = ["r_hand", "r_elbow"]
        elif c.startswith("head "):
            marks = ["head"]
        elif c.startswith("upper body"):
            marks = None
        else:
            marks = LEGS
        out.append(seg(c, "pose", marks))
    out.append(seg(".", "pose"))
    return out


def marks_segments(par: str) -> tuple[list[dict], dict]:
    m = must(
        r"(Where each part is in image 1, and so in your image \(% of the width from the left edge, % of the height "
        r"from the top edge\): )(.*?)\.( The .*? the top edge\.)?( Hidden from the camera above, under the head, "
        r"shoulders or arms, so they do not show: )(.*)\.",
        par,
    )
    intro, seen, ahead, hidden_intro, hidden = m.groups()
    out = [seg(intro, "marks")]
    parts: dict = {}
    for i, item in enumerate(seen.split("; ")):
        p = must(r"(.+) at \((\d+), (\d+)\)", item)
        k = MARK_NAMES[p.group(1)]
        parts[k] = {"u": int(p.group(2)), "v": int(p.group(3)), "seen": True}
        if i:
            out.append(seg("; ", "marks"))
        out.append(seg(item, "marks", [k]))
    out.append(seg(".", "marks"))
    if ahead:
        named = must(r" The (.+?) (?:are|is) nearer the top edge than the head: .*", ahead).group(1)
        out.append(seg(ahead, "marks", [MARK_NAMES[n] for n in named.split(" and the ")]))
    out.append(seg(hidden_intro, "hidden"))
    for i, name in enumerate(hidden.split(", ")):
        k = MARK_NAMES[name]
        parts[k] = {"seen": False}
        if i:
            out.append(seg(", ", "hidden"))
        out.append(seg(name, "hidden", [k]))
    out.append(seg(".", "hidden"))
    ordered = {k: parts[k] for k in MARK_NAMES.values() if k in parts}
    return out, ordered


def framing_segments(par: str) -> list[dict]:
    m = must(
        r"(Framing: .*?objects of any kind\.)( Clothing: )(.*?)(\.)"
        r"(?:( Appearance: )(.*?)(; otherwise neutral\.)|( Neutral appearance otherwise\.))"
        r"( Nothing green on the person\.)",
        par,
    )
    framing, clothing, style, stop, appearance, note, neutral, no_note, green = m.groups()
    out = [seg(framing, "fixed", label="Framing"), seg(clothing, "plain"), seg(style, "style"), seg(stop, "plain")]
    if note is not None:
        out += [seg(appearance, "plain"), seg(note, "note"), seg(neutral, "plain")]
    else:
        out.append(seg(no_note, "plain"))
    out.append(seg(green, "fixed", label="No green"))
    return out


def split_prompt(text: str) -> tuple[list[dict], dict]:
    segments: list[dict] = []
    parts: dict = {}
    for i, par in enumerate(text.split("\n\n")):
        if i:
            segments.append(seg("\n\n", "break"))
        fixed = next((label for start, label in FIXED_PARAGRAPHS.items() if par.startswith(start)), None)
        if fixed:
            segments.append(seg(par, "fixed", label=fixed))
        elif par.startswith("Generate one photorealistic person: "):
            m = must(
                r"(Generate one photorealistic person: )(.*?)(, in exactly the pose of the mannequin\. Pose: )(.*)", par
            )
            segments += [seg(m.group(1), "plain"), seg(m.group(2), "type"), seg(m.group(3), "plain")]
            segments += pose_segments(m.group(4))
        elif par.startswith("Where each part is"):
            out, parts = marks_segments(par)
            segments += out
        elif par.startswith("Framing:"):
            segments += framing_segments(par)
        else:
            raise ValueError(f"unexpected paragraph: {par[:80]!r}")
    return segments, parts


def main() -> None:
    RENDERS.mkdir(parents=True, exist_ok=True)
    figures = []
    for key, who, short, phrase, word, pose in FIGURES:
        text = (SRC / f"{key}.prompt.txt").read_text(encoding="utf-8").replace("\r\n", "\n")
        settings = json.loads((SRC / f"{key}.json").read_text(encoding="utf-8"))
        segments, parts = split_prompt(text)
        joined = "".join(s["text"] for s in segments)
        if joined != text:
            raise SystemExit(f"{key}: the segments do not join back to the prompt")
        for n in (1, 2):
            shutil.copyfile(SRC / f"{key}.ref{n}.png", RENDERS / f"{key}.ref{n}.png")
        figures.append(
            {
                "key": key,
                "who": who,
                "short": short,
                "brief": {"phrase": phrase, "word": word, "pose": pose},
                "type": settings["type"],
                "aid": settings["aid"],
                "style": settings["style"],
                "note": settings.get("note", ""),
                "model": settings["model"],
                "seconds": settings["seconds"],
                "half": round(settings["half"], 4),
                "chars": len(text),
                "marks": parts,
                "segments": segments,
            }
        )
        print(
            f"{key}: {len(segments)} segments, {len(text)} characters, {sum(p['seen'] for p in parts.values())} parts placed"
        )
    data = {
        # what Automatic Populate was told (web/src/demo/script.ts BRIEF); its activity words chose the poses only
        "brief": BRIEF,
        "source": "image-archive/renders/<key>.prompt.txt and .json (v1's Render stage, ADR 0140, 0143, 0144), split by "
        "site/scripts/export_render_prompts.py",
        "figures": figures,
    }
    OUT.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8", newline="\n")
    print(f"{OUT.relative_to(ROOT)}: {OUT.stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()
