"""The Render stage (ADR 0140): prompt, cache key, chroma key, Gemini adapter (HTTP stubbed), the API key's
sources, and the endpoints with the mock provider."""

from __future__ import annotations

import base64
import io
import json

import numpy as np
import pytest
from fastapi.testclient import TestClient
from PIL import Image

from kinematic_entourage import server
from kinematic_entourage.render import api as render_api
from kinematic_entourage.render.cache import RenderCache, cache_key
from kinematic_entourage.render.chroma import cutout, key_out, read_image, register
from kinematic_entourage.render.keys import ENV, KeyStore, load_dotenv, parse_dotenv
from kinematic_entourage.render.prompt import AGE, PROMPT_VERSION, PoseSummary, build_prompt, describe_posture
from kinematic_entourage.render.providers import (
    GEMINI_MODEL,
    Gemini,
    Mock,
    RefImage,
    RenderError,
    _http_error,
    parse_response,
)


def _summary(**kw) -> PoseSummary:
    """A mannequin standing at rest, with `kw` changed."""
    base = {
        "pelvis": {"x": 0, "y": 0.53, "z": 0},
        "l_hand": {"x": 0.12, "y": 0.4, "z": 0.02},
        "r_hand": {"x": -0.12, "y": 0.4, "z": 0.02},
        "l_foot": {"x": 0.06, "y": 0.03, "z": 0},
        "r_foot": {"x": -0.06, "y": 0.03, "z": 0},
        "l_elbow": 15,
        "r_elbow": 15,
    }
    base.update(kw)
    return PoseSummary(**base)


def _png(rgb: np.ndarray) -> bytes:
    buf = io.BytesIO()
    Image.fromarray(np.clip(rgb * 255, 0, 255).astype(np.uint8)).save(buf, "PNG")
    return buf.getvalue()


def _on_green(size=64, box=(20, 10, 44, 54), colour=(0.8, 0.6, 0.5)) -> np.ndarray:
    """A figure (a coloured box, x0 y0 x1 y1) on pure chroma green."""
    im = np.zeros((size, size, 3), np.float32)
    im[..., 1] = 1.0
    x0, y0, x1, y1 = box
    im[y0:y1, x0:x1] = colour
    return im


# --- the prompt --------------------------------------------------------------------
def test_posture_reads_standing_walking_and_crouching():
    assert describe_posture(_summary(), aid=False).startswith("standing upright")
    walk = describe_posture(_summary(l_foot={"x": 0.06, "y": 0.03, "z": 0.12}), aid=False)
    assert "mid-stride" in walk and "left foot ahead" in walk
    crouch = describe_posture(_summary(pelvis={"x": 0, "y": 0.33, "z": 0}), aid=False)
    assert crouch.startswith("crouching")
    # lower still, the author reads it as sitting (ADR 0144)
    sit = describe_posture(_summary(pelvis={"x": 0, "y": 0.25, "z": 0}), aid=False)
    assert sit.startswith("sitting down low on the floor")


def test_posture_reads_hands_head_and_lean():
    p = _summary(
        r_hand={"x": -0.1, "y": 0.85, "z": 0.2},
        r_elbow=90,
        head_turn=20,
        head_pitch=-30,
        lean=12,
    )
    d = describe_posture(p, aid=False)
    assert "right hand raised to shoulder height, held out in front, elbow bent about 90°" in d
    assert "left hand down by the side" in d and "arm nearly straight" in d
    assert "head turned about 20° to their left and bowed" in d
    assert "leaning forward about 10°" in d
    # the same pose always reads the same
    assert d == describe_posture(p, aid=False)


def test_wheelchair_and_default_posture():
    assert "wheelchair" in describe_posture(None, aid=True)
    assert describe_posture(None, aid=False).startswith("standing upright")


def test_prompt_states_each_image_its_role_the_view_and_the_background():
    p = build_prompt("teenager", False, _summary(), "casual Sunday clothes", side_view=True)
    assert "Image 1 is the overhead pose reference" in p and "Image 2" in p
    assert "directly overhead" in p and "not a three-quarter" in p
    assert "#00FF00" in p and "no shadow" in p
    assert AGE["teenager"] in p and "Clothing: casual Sunday clothes." in p
    assert "No props" in p
    alone = build_prompt("adult", False, None, "", side_view=False)
    assert "Image 2" not in alone and "neutral clothing" in alone


def test_prompt_appearance_comes_from_type_aid_and_style_only():
    """ADR 0015 / 0140: nothing but the type, the aid and the style line shapes the person's appearance."""
    a = build_prompt("elderly", True, None, "", side_view=False)
    assert AGE["elderly"] in a and "wheelchair" in a and "No props" not in a
    for word in ("cooking", "reading", "phone", "playing"):
        assert word not in a


# --- the cache ---------------------------------------------------------------------
def test_cache_key_follows_what_shapes_the_image():
    pose = [[1.04, 2.0], {"a": 3.0}]
    k = cache_key("adult", False, 1.68, pose, "Casual  clothes", GEMINI_MODEL)
    assert len(k) == 24 and int(k, 16) >= 0
    # float noise, spacing and case of the style line do not change it
    assert k == cache_key("adult", False, 1.6801, [[1.0400001, 2.0], {"a": 3.0}], "casual clothes", GEMINI_MODEL)
    for other in (
        cache_key("child", False, 1.68, pose, "casual clothes", GEMINI_MODEL),
        cache_key("adult", True, 1.68, pose, "casual clothes", GEMINI_MODEL),
        cache_key("adult", False, 1.68, [[9.0, 2.0], {"a": 3.0}], "casual clothes", GEMINI_MODEL),
        cache_key("adult", False, 1.68, pose, "formal clothes", GEMINI_MODEL),
        cache_key("adult", False, 1.68, pose, "casual clothes", "mock"),
        cache_key("adult", False, 1.68, None, "casual clothes", GEMINI_MODEL),
    ):
        assert other != k
    assert PROMPT_VERSION  # part of the key


def test_cache_round_trip(tmp_path):
    c = RenderCache(tmp_path / "renders")
    k = "0123456789abcdef01234567"
    assert c.get(k) is None
    c.put(k, b"\x89PNG...", {"half": 0.5})
    assert c.get(k) == {"half": 0.5} and c.png(k).read_bytes() == b"\x89PNG..."
    with pytest.raises(ValueError):
        c.png("../../etc/passwd")


# --- the cutout --------------------------------------------------------------------
def test_key_out_makes_green_clear_and_the_figure_opaque():
    rgba = key_out(_on_green())
    assert rgba.shape == (64, 64, 4)
    assert rgba[2, 2, 3] == 0.0 and rgba[30, 30, 3] > 0.99
    assert np.allclose(rgba[30, 30, :3], (0.8, 0.6, 0.5), atol=0.01)


def test_key_out_despills_edges_and_drops_specks():
    im = _on_green()
    im[30, 19] = (0.5, 0.9, 0.4)  # a green-tinged edge pixel
    im[60, 60] = (0.2, 0.2, 0.2)  # a speck
    rgba = key_out(im)
    edge = rgba[30, 19]
    assert edge[1] <= max(edge[0], edge[2]) + 1e-6  # no green left in it
    assert rgba[60, 60, 3] < 0.05
    # the edge is soft: some partial alpha along the figure's border
    assert ((rgba[..., 3] > 0.05) & (rgba[..., 3] < 0.95)).any()


def test_key_out_follows_an_off_green_background():
    im = _on_green()
    im[(im[..., 1] == 1.0) & (im[..., 0] == 0)] = (0.1, 0.85, 0.15)
    rgba = key_out(im)
    assert rgba[2, 2, 3] == 0.0 and rgba[30, 30, 3] > 0.99


def test_register_puts_the_figure_on_the_reference_box():
    # the model drew it smaller and off centre; the reference's box is centred, 24 x 44 px on 64
    small = key_out(_on_green(box=(5, 5, 17, 27)))
    out = register(small, 64, (32, 32, 24, 44))
    ys, xs = np.nonzero(out[..., 3] > 0.5)
    assert abs((xs.min() + xs.max() + 1) / 2 - 32) <= 1 and abs((ys.min() + ys.max() + 1) / 2 - 32) <= 1
    assert abs((xs.max() + 1 - xs.min()) - 24) <= 2 and abs((ys.max() + 1 - ys.min()) - 44) <= 2


def test_cutout_registers_onto_the_reference_or_a_given_footprint():
    ref = _png(_on_green(box=(20, 10, 44, 54), colour=(0.95, 0.95, 0.93)))
    render = _png(_on_green(size=128, box=(10, 10, 58, 98)))
    out = read_image(cutout(render, ref, 96, None, half=0.5))
    assert out.shape == (96, 96, 4)
    ys, xs = np.nonzero(out[..., 3] > 0.5)
    assert abs((xs.max() + 1 - xs.min()) - 36) <= 3  # 24 px of 64 -> 36 of 96
    # a wheelchair's footprint, 0.5 x 0.75 m in a 1 m square
    wheel = read_image(cutout(render, ref, 100, (0.5, 0.75), half=0.5))
    ys, xs = np.nonzero(wheel[..., 3] > 0.5)
    w, h = xs.max() + 1 - xs.min(), ys.max() + 1 - ys.min()
    assert 40 <= w <= 70 and 60 <= h <= 90


# --- the Gemini adapter ------------------------------------------------------------
def test_gemini_request_shape():
    body = Gemini().request("PROMPT", [RefImage("overhead", b"\x89PNGa"), RefImage("side", b"\x89PNGb")])
    parts = body["contents"][0]["parts"]
    assert parts[0] == {"text": "PROMPT"}
    assert parts[1]["text"].startswith("Image 1") and parts[3]["text"].startswith("Image 2")
    assert parts[2]["inline_data"] == {"mime_type": "image/png", "data": base64.b64encode(b"\x89PNGa").decode()}
    assert body["generationConfig"]["responseModalities"] == ["IMAGE"]
    assert body["generationConfig"]["imageConfig"]["aspectRatio"] == "1:1"
    assert "key" not in json.dumps(body).lower()


def test_gemini_generate_posts_with_the_key_in_a_header_and_reads_the_image(monkeypatch):
    seen = {}

    def fake_post(self, body, key):
        seen["key"], seen["body"] = key, body
        img = base64.b64encode(b"FINAL").decode()
        thought = base64.b64encode(b"DRAFT").decode()
        return {
            "candidates": [
                {
                    "content": {
                        "parts": [
                            {"inlineData": {"mimeType": "image/png", "data": thought}, "thought": True},
                            {"text": "here"},
                            {"inlineData": {"mimeType": "image/png", "data": img}},
                        ]
                    }
                }
            ]
        }

    monkeypatch.setattr(Gemini, "post", fake_post)
    assert Gemini().generate("P", [RefImage("overhead", b"x")], "test-key") == b"FINAL"
    assert seen["key"] == "test-key"
    with pytest.raises(RenderError) as e:
        Gemini().generate("P", [], None)
    assert e.value.kind == "no_key"


def test_gemini_errors_are_short_and_never_hold_the_key():
    with pytest.raises(RenderError) as e:
        parse_response({"promptFeedback": {"blockReason": "SAFETY"}})
    assert e.value.kind == "refused"
    with pytest.raises(RenderError) as e:
        parse_response({"candidates": [{"finishReason": "IMAGE_SAFETY", "content": {"parts": []}}]})
    assert e.value.kind == "refused"
    with pytest.raises(RenderError) as e:
        parse_response({"candidates": [{"content": {"parts": [{"text": "no"}]}, "finishReason": "STOP"}]})
    assert e.value.kind == "bad_response"
    assert _http_error(429, "{}").kind == "quota"
    assert _http_error(400, json.dumps({"error": {"message": "API key not valid."}})).kind == "bad_key"
    assert _http_error(503, "").kind == "network"


# --- the API key ---------------------------------------------------------------------
def test_dotenv_parser():
    text = "\n".join(
        [
            "# a comment",
            "",
            "GEMINI_API_KEY=abc123",
            'QUOTED="with spaces # kept"',
            "SINGLE='x=y'",
            "export EXPORTED=1",
            "INLINE=value # comment",
            "not a line",
            "BAD NAME=1",
        ]
    )
    env = parse_dotenv(text)
    assert env == {
        "GEMINI_API_KEY": "abc123",
        "QUOTED": "with spaces # kept",
        "SINGLE": "x=y",
        "EXPORTED": "1",
        "INLINE": "value",
    }


def test_dotenv_file_missing_or_present(tmp_path):
    assert load_dotenv(tmp_path / ".env") == {}
    (tmp_path / ".env").write_text("GEMINI_API_KEY='from-file'\n", encoding="utf-8")
    assert load_dotenv(tmp_path / ".env") == {ENV: "from-file"}


def test_key_precedence_panel_then_environment_then_dotenv():
    environ: dict[str, str] = {}
    keys = KeyStore({ENV: "dotenv-key"}, environ=environ)
    assert keys.get() == ("dotenv-key", ".env")
    environ[ENV] = "env-key"
    assert keys.get() == ("env-key", "env")
    keys.paste("  panel-key ")
    assert keys.get() == ("panel-key", "panel")
    keys.paste("")
    assert keys.get() == ("env-key", "env")
    assert KeyStore({}, environ={}).get() == (None, None)


# --- the endpoints -----------------------------------------------------------------
@pytest.fixture()
def api(tmp_path):
    render_api.configure(tmp_path, provider=Mock(delay=0), keys=KeyStore({}, environ={}))
    yield TestClient(server.app), tmp_path
    render_api.configure(server.ROOT)


def _figure(**kw):
    ref = _png(_on_green(size=96, box=(36, 20, 60, 76), colour=(0.95, 0.95, 0.93)))
    body = {
        "type": "adult",
        "height": 1.68,
        "pose": [[0, 1.5, 2.25]],
        "style": "",
        "half": 0.5,
        "overhead": base64.b64encode(ref).decode(),
        "side": base64.b64encode(ref).decode(),
        "summary": _summary().model_dump(),
    }
    body.update(kw)
    return body


def test_render_caches_and_looks_up(api):
    client, root = api
    spec = {k: _figure()[k] for k in ("type", "height", "pose", "style")}
    assert client.post("/api/render/lookup", json={"figures": [spec]}).json()["figures"][0]["url"] is None
    r = client.post("/api/render", json=_figure())
    assert r.status_code == 200, r.text
    out = r.json()
    assert out["cached"] is False and out["half"] == 0.5
    assert (root / "data" / "renders" / f"{out['key']}.png").is_file()
    found = client.post("/api/render/lookup", json={"figures": [spec]}).json()["figures"][0]
    assert found["key"] == out["key"] and found["url"].startswith(f"/api/render/image/{out['key']}")
    png = client.get(found["url"])
    assert png.status_code == 200 and png.headers["content-type"] == "image/png"
    rgba = read_image(png.content)
    assert rgba.shape[-1] == 4 and rgba[0, 0, 3] == 0 and rgba[..., 3].max() > 0.9
    # again: from the cache; fresh: made again
    assert client.post("/api/render", json=_figure()).json()["cached"] is True
    assert client.post("/api/render", json=_figure(fresh=True)).json()["cached"] is False


def test_bad_requests(api):
    client, _ = api
    assert client.post("/api/render", json=_figure(overhead="not base64!")).status_code == 422
    assert client.post("/api/render", json=_figure(type="robot")).status_code == 422
    assert client.get("/api/render/image/..%2F..%2Fsecret").status_code == 404


def test_gemini_without_a_key_is_a_short_error(api, tmp_path):
    client, _ = api
    render_api.configure(tmp_path, provider=Gemini(), keys=KeyStore({}, environ={}))
    st = client.get("/api/render/status").json()
    assert st == {"provider": "gemini", "model": GEMINI_MODEL, "needs_key": True, "key_set": False, "key_from": None}
    r = client.post("/api/render", json=_figure())
    assert r.status_code == 400 and r.json()["detail"]["kind"] == "no_key"


def test_a_pasted_key_is_held_and_never_echoed(api, tmp_path, monkeypatch):
    client, _ = api
    render_api.configure(tmp_path, provider=Gemini(), keys=KeyStore({}, environ={}))
    secret = "sk-test-not-a-real-key"
    r = client.post("/api/render/key", json={"key": secret})
    assert r.json()["key_set"] is True and r.json()["key_from"] == "panel"
    assert secret not in r.text and secret not in client.get("/api/render/status").text
    seen = {}

    def fake_post(self, body, key):
        seen["key"] = key
        raise RenderError("quota", "Quota or rate limit reached; try again later.")

    monkeypatch.setattr(Gemini, "post", fake_post)
    r = client.post("/api/render", json=_figure())
    assert r.status_code == 429 and seen["key"] == secret and secret not in r.text
    # nothing written to disk holds it
    assert not any(secret in p.read_text(errors="ignore") for p in tmp_path.rglob("*") if p.is_file())
    assert client.post("/api/render/key", json={"key": ""}).json()["key_set"] is False


def test_dotenv_at_the_root_sets_the_key(tmp_path, monkeypatch):
    monkeypatch.delenv(ENV, raising=False)
    (tmp_path / ".env").write_text("GEMINI_API_KEY=from-dotenv\n", encoding="utf-8")
    render_api.configure(tmp_path, provider=Gemini())
    try:
        assert render_api.state.keys.get() == ("from-dotenv", ".env")
        monkeypatch.setenv(ENV, "from-env")
        assert render_api.state.keys.get() == ("from-env", "env")
    finally:
        render_api.configure(server.ROOT)


# --- ADR 0143: a figure's note, facing, elbows, a hand at the head ---------------------------------------------


def _pt(x, y, z):
    return {"x": x, "y": y, "z": z}


def _standing(**over):
    base = {
        "pelvis": _pt(0, 0.53, 0),
        "l_hand": _pt(0.12, 0.45, 0.02),
        "r_hand": _pt(-0.12, 0.45, 0.02),
        "l_foot": _pt(0.06, 0.03, 0),
        "r_foot": _pt(-0.06, 0.03, 0),
    }
    base.update(over)
    return PoseSummary(**base)


def test_a_note_keys_only_the_figure_it_is_on():
    args = ("adult", False, 1.75, None, "casual", "m")
    assert cache_key(*args) == cache_key(*args, None) == cache_key(*args, "  ")
    assert cache_key(*args, "a Black person") != cache_key(*args)
    assert cache_key(*args, "a Black person") == cache_key(*args, "a  black person ")


def test_a_note_reaches_the_prompt_and_its_absence_leaves_it_neutral():
    with_note = build_prompt("adult", False, None, "casual", side_view=False, note="a Black person")
    assert "Appearance: a Black person; otherwise neutral." in with_note
    plain = build_prompt("adult", False, None, "casual", side_view=False)
    assert "Appearance:" not in plain and "Neutral appearance otherwise." in plain


def test_the_prompt_says_which_way_the_person_faces():
    p = build_prompt("child", False, None, "", side_view=True)
    assert "faces the TOP edge of the image" in p and "Never turn them" in p


def test_a_hand_near_the_head_reads_as_by_the_ear():
    pose = _standing(r_hand=_pt(-0.07, 0.9, 0.03), head=_pt(0, 0.93, 0.02), r_elbow=110)
    assert "right" in describe_posture(pose, False)
    assert "raised beside the head, by the ear" in describe_posture(pose, False)


def test_a_bent_arm_says_where_its_elbow_is():
    pose = _standing(r_hand=_pt(-0.1, 0.8, 0.2), r_elbow=85, r_elbow_at=_pt(-0.12, 0.66, 0.1))
    text = describe_posture(pose, False)
    assert "right upper arm angled forward and down from the shoulder, elbow at chest height" in text
    # without the elbow's position (an older client) the phrase is as before
    assert "upper arm" not in describe_posture(_standing(r_elbow=85), False)


# --- what the overhead camera sees (ADR 0144) -----------------------------------------
def _marks(**hidden):
    names = ("head", "l_hand", "r_hand", "l_elbow", "r_elbow", "l_knee", "r_knee", "l_foot", "r_foot")
    return {n: {"u": 40 + i, "v": 10 + i, "seen": not hidden.get(n, False)} for i, n in enumerate(names)}


def test_the_prompt_places_each_part_and_names_the_hidden_ones():
    pose = _summary(marks=_marks(l_foot=True, r_foot=True, l_knee=True, r_knee=True))
    p = build_prompt("adult", False, pose, "", side_view=True)
    assert "head (its centre) at (40, 10)" in p and "right hand at (42, 12)" in p
    assert "so they do not show: left knee, right knee, left foot, right foot." in p
    assert "left foot at" not in p
    assert "Not a view from behind and above" in p and "from its right side" in p


def test_without_marks_the_prompt_has_no_placements():
    p = build_prompt("adult", False, _summary(), "", side_view=True)
    assert "Where each part is" not in p and "Not a view from behind and above" in p
    every = build_prompt("adult", False, _summary(marks=_marks()), "", side_view=False)
    assert "Hidden from the camera above" not in every


def test_low_hands_held_forward_are_not_down_by_the_side():
    sit = _summary(pelvis={"x": 0, "y": 0.25, "z": 0}, l_hand={"x": 0.11, "y": 0.26, "z": 0.25})
    d = describe_posture(sit, aid=False)
    assert "left hand held low, out in front" in d and "right hand down by the side" in d


def test_the_prompt_does_not_recentre_the_figure():
    p = build_prompt("adult", False, None, "", side_view=False)
    assert "not re-centred" in p and "centred, at the same scale" not in p


def test_what_the_model_was_given_is_kept_beside_the_render(api):
    """ADR 0144: the prompt and the reference images, to compare a render with; nothing else."""
    client, root = api
    key = client.post("/api/render", json=_figure()).json()["key"]
    folder = root / "data" / "renders"
    assert "Image 1 is the overhead pose reference" in (folder / f"{key}.prompt.txt").read_text(encoding="utf-8")
    assert (folder / f"{key}.ref1.png").read_bytes().startswith(b"\x89PNG")
    assert (folder / f"{key}.ref2.png").is_file()


def test_hands_nearer_the_top_than_the_head_are_said_to_be_in_front():
    marks = _marks()
    marks["head"] = {"u": 50, "v": 26, "seen": True}
    marks["l_hand"] = {"u": 34, "v": 7, "seen": True}
    marks["r_hand"] = {"u": 66, "v": 24, "seen": True}  # level with the head: not said
    p = build_prompt("child", False, _summary(marks=marks, head_pitch=-40), "", side_view=True)
    assert "The left hand is nearer the top edge than the head" in p and "right hand is nearer" not in p
    assert "its crown toward the top edge" in p
