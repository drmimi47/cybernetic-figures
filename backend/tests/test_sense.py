"""The Sense step's measures and reports (ADR 0087, 0089), on single_room's known geometry: 4 x 5 m, 0.2 m walls
on x = 0 / 4 and y = 0 / 5 (inner faces at 0.1 / 3.9 and 0.1 / 4.9); a door in the south wall at x = 1; a
1.5 m window in the north wall at x = 2 (sill 0.9, head 2.1)."""

from __future__ import annotations

import dataclasses
import math
import re
from importlib import resources

import pytest
import yaml

from kinematic_entourage.field.compose import FieldEngine
from kinematic_entourage.field.vision import load_vision_params, look, occluders
from kinematic_entourage.sense import REGISTRY, Reading, load_measure_params, report, standpoint

P = load_vision_params()
M = load_measure_params()
UP = (0.0, 0.0, 1.0)
NORTH, EAST = (0.0, 1.0, 0.0), (1.0, 0.0, 0.0)
DOWN = ((0.0, 0.5, -0.866), (0.0, 0.866, 0.5))  # 60° down, toward north: the line of sight and the head's top


@pytest.fixture(scope="module")
def room(synth_plans):
    ctx = FieldEngine(synth_plans["single_room"], res=0.05).ctx

    def sense(eye, forward, up=UP):
        rep = report(look(occluders(ctx, eye[2]), eye, forward, up, P), standpoint(ctx, eye), M)
        values = {r["measure"]: r for r in rep["readings"]}
        return rep, values

    return sense


def test_sense_yaml_matches_measure_params():
    raw = yaml.safe_load(resources.files("kinematic_entourage.field").joinpath("sense.yaml").read_text())
    assert set(raw) - {"vision"} == set(REGISTRY), "sense.yaml must have a block per measure"
    for name, m in REGISTRY.items():
        fields = {f.name: f.default for f in dataclasses.fields(m.params)}
        assert raw[name] == fields, f"sense.yaml's {name} block must restate its Params"
        for f in dataclasses.fields(m.params):
            assert f.metadata["desc"] and f.metadata["label"], f"{name}.{f.name} needs a description and a label"
        assert m.summary.endswith(".") and m.unit in {"m", "m2", "share"}
    with pytest.raises(ValueError):
        load_measure_params(overrides={"view_out": {"nope": 1}})


def test_facing_the_window_sees_out(room):
    rep, r = room((2, 3.5, 1.6), NORTH)
    assert r["view_depth"]["detail"] == {"ends": "out", "through": "window"}
    assert r["view_out"]["value"] > M["view_out"].some
    assert r["view_out"]["detail"] == {"windows": 1, "doors": 0, "railing": 0, "edge": 0}
    texts = [p["text"] for p in rep["phrases"]]
    assert texts[0] == "Looks outside through a window, 1.7 m ahead"  # 1.65 m to the window's outer face at 5.15
    assert texts[1].startswith("Sees outside through a window: ")
    assert rep["room"]["name"] == "Room" and rep["eye_height"] == pytest.approx(1.6)
    # eyes below the sill see no glass: no view out
    low_rep, low = room((2, 3.5, 0.7), NORTH)
    assert low["view_out"]["value"] == 0 and low["view_depth"]["detail"]["ends"] == "wall"
    assert low_rep["phrases"][1]["text"] == "No view out (0% of its view)"


def test_facing_a_wall_close_by(room):
    rep, r = room((3.6, 2.5, 1.6), EAST)
    assert r["view_depth"]["value"] == pytest.approx(0.3, abs=1e-9)  # the east wall's inner face at x = 3.9
    assert r["view_depth"]["detail"]["ends"] == "wall"
    assert r["enclosure"]["value"] >= M["enclosure"].enclosed
    texts = [p["text"] for p in rep["phrases"]]
    assert texts[0] == "Faces a wall 0.3 m ahead" and texts[2].startswith("Enclosed:")
    # from the middle of the room, less of the view is close
    _, mid = room((2, 2.5, 1.6), EAST)
    assert mid["enclosure"]["value"] < r["enclosure"]["value"] / 2


def test_looking_down_sees_more_floor(room):
    _, level = room((2, 2.5, 1.6), EAST)
    _, down = room((2, 2.5, 1.6), *DOWN)
    assert down["view_depth"]["detail"]["ends"] == "floor"
    assert down["view_depth"]["value"] == pytest.approx(1.6 / 0.866, abs=1e-3)
    f = down["floor_seen"]
    assert f["detail"]["room_area"] == pytest.approx(3.8 * 4.8, abs=1e-6)  # the room's floor inside its walls
    assert 0 < f["value"] <= f["detail"]["room_area"] + 1e-6
    assert f["detail"]["room_share"] > level["floor_seen"]["detail"]["room_share"]


def test_phrases_by_threshold():
    """Each phrase template, from readings made up to sit either side of its thresholds (sense.yaml's)."""
    enclosure, view_out = REGISTRY["enclosure"], REGISTRY["view_out"]
    view_depth, floor_seen = REGISTRY["view_depth"], REGISTRY["floor_seen"]
    assert enclosure.phrase(Reading(0.1), M["enclosure"]) == "Open: 10% of its view meets a wall within 2.0 m"
    assert enclosure.phrase(Reading(0.3), M["enclosure"]).startswith("Partly enclosed: 30%")
    passes = {"windows": 2, "doors": 1, "railing": 1, "edge": 1}
    assert view_out.phrase(Reading(0.01, passes), M["view_out"]) == (
        "A glimpse outside through 2 windows and a door and over a railing and past the plan's edge: 1% of its view"
    )
    # a share that shows as the threshold's percentage is not a glimpse (2% shown, 2% some)
    assert view_out.phrase(Reading(0.0196, passes), M["view_out"]).startswith("Sees outside")
    assert view_depth.phrase(Reading(1.0, {"ends": "none"}), M["view_depth"]) is None  # straight up
    assert view_depth.phrase(Reading(0.4, {"ends": "body"}), M["view_depth"]) == "Looks down at its own body 0.4 m away"
    assert view_depth.phrase(Reading(7.25, {"ends": "wall"}), M["view_depth"]) == "A long view: 7.3 m ahead to a wall"
    assert view_depth.phrase(Reading(3.0, {"ends": "obstacle"}), M["view_depth"]) == "Looks at an obstacle 3.0 m ahead"
    out = Reading(2.0, {"ends": "out", "through": "edge"})
    assert view_depth.phrase(out, M["view_depth"]) == "Looks outside past the plan's edge, 2.0 m ahead"
    nowhere = {"room": None, "room_share": 0.0, "room_area": 0.0}
    assert floor_seen.phrase(Reading(3.25, nowhere), M["floor_seen"]) == "Sees 3.3 m² of floor"
    room = {"room": "Room", "room_share": 0.2, "room_area": 18.24}
    assert floor_seen.phrase(Reading(3.6, room), M["floor_seen"]) == (
        "Sees little of the Room's floor (20%, 3.6 m² of floor in all)"
    )


def test_eyes_in_no_room_stand_nowhere(synth_plans):
    at = standpoint(FieldEngine(synth_plans["single_room"], res=0.05).ctx, (-3.0, -3.0, 1.6))
    assert at.room is None and at.room_floor.is_empty


def test_every_phrase_states_its_number(room):
    for eye, forward in [((2, 3.5, 1.6), NORTH), ((3.6, 2.5, 1.6), EAST), ((2, 2.5, 1.0), EAST)]:
        rep, _ = room(eye, forward)
        assert [p["measure"] for p in rep["phrases"]] == list(REGISTRY)
        for p in rep["phrases"]:
            assert re.search(r"\d", p["text"]), p["text"]
        # a phrase shows its reading's number as the workbench shows it (rounded half up)
        values = {r["measure"]: r["value"] for r in rep["readings"]}
        assert f"{math.floor(100 * values['view_out'] + 0.5)}% of its view" in rep["phrases"][1]["text"]
        assert f"{math.floor(10 * values['view_depth'] + 0.5) / 10:.1f} m" in rep["phrases"][0]["text"]
