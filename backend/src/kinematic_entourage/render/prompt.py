"""The Render stage's prompt (ADR 0140): what the image model is told about a perceptant, from its type, its
mobility aid, the posed mannequin's geometry and the one style line typed in the Render panel. Nothing else:
no activity word from the brief reaches appearance (ADR 0015, amended by 0140).

The posture is described from the mannequin as posed, measured in the figure's own frame by the workbench
(`PoseSummary`): where each hand and foot is, how far the knees and elbows bend, the head's turn and the
torso's lean. Fixed thresholds turn those numbers into phrases, so the same pose always reads the same.
"""

from __future__ import annotations

from pydantic import BaseModel, Field

# bump when the template or the phrases change: it is part of every render's cache key (cache.py). Not bumped
# for ADR 0143's and 0144's refinements (facing, elbows, the hand at the head, a figure's note, what the camera
# sees, where each part is), on purpose: the author kept the household's approved renders and had only the
# faulty ones made again
PROMPT_VERSION = "1"

# the perceptant types (web/src/userTypes.ts) as the image model is told them: an age only, nothing else
AGE = {
    "adult": "an adult, about 30 to 50 years old",
    "teenager": "a teenager, about 14 years old",
    "child": "a child, about 8 years old",
    "elderly": "an elderly person, about 80 years old",
}
STYLE_MAX = 160  # characters of the style line kept

# thresholds for the posture phrases; positions are shares of the standing height, angles degrees
CROUCH_PELVIS = 0.36  # pelvis below this: crouching
SIT_PELVIS = 0.3  # pelvis below this: sitting down low (ADR 0144: the author reads the low crouch as sitting)
STRIDE = 0.1  # feet this far apart front to back: mid-stride
HAND_ABOVE_HEAD = 0.95
HAND_SHOULDER = 0.78
HAND_CHEST = 0.62
HAND_WAIST = 0.47
HAND_FORWARD = 0.14
HAND_SLIGHTLY_FORWARD = 0.07
HAND_OUT = 0.22  # from the body's centre line, toward its own side
ELBOW_BENT = 60
HAND_AT_HEAD = 0.11  # a hand this near the head's centre: up beside the head
ELBOW_FORWARD = 0.08  # the elbow this far in front of the body: the upper arm angled forward
AHEAD = 5  # % of the image: a hand this much nearer the top edge than the head is said to be in front of it
HEAD_TURN = 8
HEAD_DOWN = -15
HEAD_UP = 15
LEAN = 8


class Point(BaseModel):
    """A point of the posed mannequin in its own frame, as a share of its standing height: x toward its left,
    y up from the floor, z forward (the way it faces)."""

    x: float
    y: float
    z: float


class Mark(BaseModel):
    """A part in the overhead reference (ADR 0144): % of the width from the left, % of the height from the top,
    and whether the camera straight above sees it or it is hidden under the body."""

    u: float
    v: float
    seen: bool


# the parts as the prompt names them, in the order it lists them
MARK_NAMES = {
    "head": "head (its centre)",
    "l_hand": "left hand",
    "r_hand": "right hand",
    "l_elbow": "left elbow",
    "r_elbow": "right elbow",
    "l_knee": "left knee",
    "r_knee": "right knee",
    "l_foot": "left foot",
    "r_foot": "right foot",
}


class PoseSummary(BaseModel):
    """The posed mannequin measured by the workbench (web/src/render/refs.ts)."""

    pelvis: Point
    l_hand: Point
    r_hand: Point
    l_foot: Point
    r_foot: Point
    l_elbow: float = Field(0, description="elbow bend, degrees")
    r_elbow: float = 0
    l_knee: float = Field(0, description="knee bend, degrees")
    r_knee: float = 0
    # where the elbows and the head are (ADR 0143); absent from older clients
    l_elbow_at: Point | None = None
    r_elbow_at: Point | None = None
    head: Point | None = None
    # where each part lands in the overhead reference, and whether it is seen (ADR 0144); absent from older clients
    marks: dict[str, Mark] | None = None
    head_turn: float = Field(0, description="the gaze's turn, degrees, + toward its left")
    head_pitch: float = Field(0, description="the gaze's pitch, degrees, + up")
    lean: float = Field(0, description="the torso's lean from upright, degrees, + forward")


def _side(s: str) -> str:
    return "left" if s == "l" else "right"


def _height(y: float) -> str:
    if y >= HAND_ABOVE_HEAD:
        return "above the head"
    if y >= HAND_SHOULDER:
        return "shoulder height"
    if y >= HAND_CHEST:
        return "chest height"
    if y >= HAND_WAIST:
        return "waist height"
    return "hip height"


def _upper_arm(p: PoseSummary, s: str) -> str | None:
    """Where the upper arm goes from the shoulder, from the elbow's position (ADR 0143), so a bent arm is not
    read as a raised one."""
    e: Point | None = getattr(p, f"{s}_elbow_at")
    if e is None:
        return None
    out = e.x if s == "l" else -e.x
    way = "hanging down by the side"
    if e.y >= HAND_SHOULDER:
        way = "raised out to the side" if out >= HAND_OUT else "raised forward"
    elif e.z >= ELBOW_FORWARD:
        way = "angled forward and down from the shoulder"
    elif out >= HAND_OUT:
        way = "angled out to the side"
    return f"upper arm {way}, elbow at {_height(e.y)}"


def _hand(p: PoseSummary, s: str) -> str:
    h: Point = getattr(p, f"{s}_hand")
    out = h.x if s == "l" else -h.x  # toward its own side
    head = p.head
    at_head = (
        head is not None and ((h.x - head.x) ** 2 + (h.y - head.y) ** 2 + (h.z - head.z) ** 2) ** 0.5 <= HAND_AT_HEAD
    )
    if at_head:
        where = "raised beside the head, by the ear"
    elif h.y >= HAND_ABOVE_HEAD:
        where = "raised above the head"
    elif h.y >= HAND_SHOULDER:
        where = "raised to shoulder height"
    elif h.y >= HAND_CHEST:
        where = "at chest height"
    elif h.y >= HAND_WAIST:
        where = "at waist height"
    elif h.z >= HAND_FORWARD:  # low but forward: a seated or crouched figure's hands (ADR 0144)
        where = "held low, out in front"
    else:
        where = "down by the side"
    parts = [where]
    if at_head or where == "held low, out in front":
        pass
    elif h.z >= HAND_FORWARD:
        parts.append("held out in front")
    elif h.z >= HAND_SLIGHTLY_FORWARD:
        parts.append("a little in front of the body")
    if out >= HAND_OUT and not at_head:
        parts.append("reaching out to the side")
    bend = getattr(p, f"{s}_elbow")
    parts.append(f"elbow bent about {round(bend / 5) * 5}°" if bend >= ELBOW_BENT else "arm nearly straight")
    upper = _upper_arm(p, s)
    return f"{_side(s)} " + (f"{upper}; hand " if upper else "hand ") + ", ".join(parts)


def describe_posture(p: PoseSummary | None, aid: bool) -> str:
    """The posture in a few fixed phrases, each from a measured number (thresholds above)."""
    if aid:
        lines = ["seated upright in a manual wheelchair, hands resting on the lap or the push rims"]
    elif p is None:
        lines = ["standing upright, arms relaxed at the sides"]
    else:
        lines = []
        stride = p.l_foot.z - p.r_foot.z
        if p.pelvis.y < SIT_PELVIS:
            lines.append("sitting down low on the floor, knees deeply bent and drawn up in front of the body")
        elif p.pelvis.y < CROUCH_PELVIS:
            lines.append("crouching low with both knees deeply bent")
        elif abs(stride) >= STRIDE:
            front = "left" if stride > 0 else "right"
            back = "right" if front == "left" else "left"
            lines.append(f"mid-stride, walking forward: {front} foot ahead, {back} foot behind")
        else:
            lines.append("standing upright, weight on both feet")
        if p.lean >= LEAN:
            lines.append(f"upper body leaning forward about {round(p.lean / 5) * 5}°")
        elif p.lean <= -LEAN:
            lines.append(f"upper body leaning back about {round(-p.lean / 5) * 5}°")
        lines += [_hand(p, "l"), _hand(p, "r")]
    if p is not None:
        head = []
        if abs(p.head_turn) >= HEAD_TURN:
            head.append(
                f"turned about {round(abs(p.head_turn) / 5) * 5}° to their {'left' if p.head_turn > 0 else 'right'}"
            )
        if p.head_pitch <= HEAD_DOWN:
            # which way the crown points, so a bowed head seen from above is not read as facing the bottom
            head.append("bowed forward, looking down at the floor in front, its crown toward the top edge")
        elif p.head_pitch >= HEAD_UP:
            head.append("tilted up")
        if head:
            lines.append("head " + " and ".join(head))
    return "; ".join(lines) + "."


def describe_marks(p: PoseSummary | None) -> str | None:
    """Where each part is in image 1, and which parts the camera above cannot see (ADR 0144); None without
    marks."""
    marks = p.marks if p is not None else None
    if not marks:
        return None
    seen = [
        f"{label} at ({round(m.u)}, {round(m.v)})"
        for k, label in MARK_NAMES.items()
        if (m := marks.get(k)) is not None and m.seen
    ]
    hidden = [label for k, label in MARK_NAMES.items() if (m := marks.get(k)) is not None and not m.seen]
    text = (
        "Where each part is in image 1, and so in your image (% of the width from the left edge, % of the height "
        "from the top edge): " + "; ".join(seen) + "."
    )
    head = marks.get("head")
    ahead = [
        MARK_NAMES[k]
        for k in ("l_hand", "r_hand")
        if head is not None and (m := marks.get(k)) is not None and m.seen and m.v < head.v - AHEAD
    ]
    if ahead:
        # the one relation the model lost when a bowed head hid the face (ADR 0144): it turned the figure round
        text += (
            f" The {' and the '.join(ahead)} {'are' if len(ahead) > 1 else 'is'} nearer the top edge than the "
            "head: in front of the person, who faces the top edge."
        )
    if hidden:
        text += (
            " Hidden from the camera above, under the head, shoulders or arms, so they do not show: "
            + ", ".join(hidden)
            + "."
        )
    return text


def clean_style(style: str | None) -> str:
    """The style line as used (and keyed): one line, trimmed, at most STYLE_MAX characters."""
    return " ".join((style or "").split())[:STYLE_MAX]


def build_prompt(
    type_: str, aid: bool, pose: PoseSummary | None, style: str | None, side_view: bool, note: str | None = None
) -> str:
    """The full instruction sent with the reference images. `note`: the figure's own appearance note, in the
    user's words (ADR 0143)."""
    who = AGE.get(type_, AGE["adult"])
    style = clean_style(style)
    note = clean_style(note)
    images = (
        "Image 1 is the overhead pose reference: a plain white mannequin seen from directly above on a green background. "
        + (
            "Match its orientation and position; the person sits in a wheelchair instead of standing."
            if aid
            else "Match its pose, orientation, position and scale exactly."
        )
    )
    if side_view:
        images += (
            " Image 2 shows the same mannequin from its right side, so it faces the image's right, only to make "
            "clear how high and how far forward each limb reaches and how each joint bends. Do not copy its "
            "viewpoint, and do not show the face."
        )
    marks = describe_marks(pose)
    wheelchair = (
        " They sit in a plain manual wheelchair, seen from above as well."
        if aid
        else " No props, furniture or objects of any kind."
    )
    dress = f" Clothing: {style}." if style else " Everyday neutral clothing in muted colours."
    return (
        f"{images}\n\n"
        f"Generate one photorealistic person: {who}, in exactly the pose of the mannequin. "
        f"Pose: {describe_posture(pose, aid)}\n\n"
        "Viewpoint: a true plan view, the camera directly overhead looking straight down (not a three-quarter or "
        "perspective view). We see the top of the head and shoulders, foreshortened as from above.\n\n"
        "Seen from directly above, a person shows the top of the head, the shoulders and whatever reaches out "
        "beyond them; the face, chest, back, legs and feet are mostly hidden beneath, foreshortened to almost "
        "nothing. Not a view from behind and above: do not show the back as a long surface below the head, nor "
        "legs and feet below the body, unless image 1 shows them. Show exactly what the mannequin in image 1 shows "
        "and no more; the person's outline covers the mannequin's outline, part for part.\n\n"
        + (f"{marks}\n\n" if marks else "")
        + "Facing: the person faces the TOP edge of the image, exactly as the mannequin in image 1 does. Their face, "
        "chest, knees, toes and any hands held in front of them point toward the top edge; the back of the head, "
        "the back and the heels are toward the bottom edge. Their left side is on the image's left. Never turn them "
        "to face the bottom of the image or the camera.\n\n"
        "Framing: the whole body, at the same scale and in the same place as the mannequin in image 1, not "
        "re-centred: where the mannequin sits off the image's centre, so does the person."
        f"{wheelchair}{dress}"
        + (f" Appearance: {note}; otherwise neutral." if note else " Neutral appearance otherwise.")
        + " Nothing green on the person.\n\n"
        "Background: a flat, uniform pure chroma green (#00FF00) everywhere around the person, with no shadow, "
        "floor, gradient, texture, text or border."
    )
