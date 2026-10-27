"""The field of view across a floor plan (ADR 0089): exact visibility in the plan, with a declared extrusion
(field/vision.py), on synthetic plans whose geometry is known.

single_room: 4 x 5 m, 0.2 m walls 2.7 m high on x = 0 / 4 and y = 0 / 5 (inner faces at 0.1 / 3.9 and
0.1 / 4.9); a door in the south wall at x = 1 (head 2.1); a 1.5 m window in the north wall at x = 2 (sill
0.9, head 2.1).
view_flat: a half wall 1.1 m high on y = 3, x 0.15-2.2, in the living room (x 0-6, y 0-6).
"""

from __future__ import annotations

import dataclasses
import math
import time
from importlib import resources

import numpy as np
import pytest
import yaml
from shapely.geometry import Point, box

from kinematic_entourage.field import sight
from kinematic_entourage.field.compose import FieldEngine
from kinematic_entourage.field.vision import (
    Hit,
    VisionParams,
    _in_field,
    _isopter,
    _shadows,
    head_frame,
    load_vision_params,
    look,
    occluders,
    outline,
)

P = load_vision_params()
UP = (0.0, 0.0, 1.0)
RES = 0.05


def _dir(bearing: float, pitch: float = 0.0) -> tuple[float, float, float]:
    """A unit vector `bearing` degrees counter-clockwise from +x, `pitch` degrees above the horizon."""
    b, p = math.radians(bearing), math.radians(pitch)
    return (math.cos(p) * math.cos(b), math.cos(p) * math.sin(b), math.sin(p))


def _up(bearing: float, pitch: float) -> tuple[float, float, float]:
    """The head's top for a gaze along `_dir(bearing, pitch)`, without tilt."""
    return _dir(bearing, pitch + 90)


@pytest.fixture(scope="module")
def room(synth_plans):
    ctx = FieldEngine(synth_plans["single_room"], res=RES).ctx

    def see(eye, forward, up=UP, body=None):
        return look(occluders(ctx, eye[2]), eye, forward, up, P, body)

    return ctx, see


@pytest.fixture(scope="module")
def flat(synth_plans):
    ctx = FieldEngine(synth_plans["view_flat"], res=RES).ctx
    return lambda eye, forward: look(occluders(ctx, eye[2]), eye, forward, UP, P)


def test_sense_yaml_matches_vision_params():
    raw = yaml.safe_load(resources.files("kinematic_entourage.field").joinpath("sense.yaml").read_text())
    fields = {f.name: f.default for f in dataclasses.fields(VisionParams)}
    assert set(raw["vision"]) == set(fields), "sense.yaml's vision block must list every VisionParams field"
    assert raw["vision"] == fields  # it restates the defaults: edits here are the tuning surface
    with pytest.raises(ValueError):
        load_vision_params(overrides={"range": 1})


def test_the_declared_extrusion(room, synth_plans):
    """What stops sight depends on the eyes' height: a window between its sill and head, an open door, the
    plan's outline beyond them; a half wall seen over by standing eyes only."""
    ctx, _ = room
    standing, low = occluders(ctx, 1.6), occluders(ctx, 0.7)
    assert standing.solid.contains(Point(0, 2.5))  # the west wall
    assert not standing.solid.contains(Point(2, 5.0))  # the glass at eye height
    assert low.solid.contains(Point(2, 5.0))  # below the sill
    assert not standing.solid.contains(Point(1, 0.0))  # the door stands open
    assert not standing.inside.contains(Point(-0.4, 2.5))  # outside the plan
    assert {k for k, _, _ in standing.exits} == {"door", "window"}
    flat = FieldEngine(synth_plans["view_flat"], res=RES).ctx
    assert not occluders(flat, 1.6).solid.contains(Point(1.0, 3.0))  # the 1.1 m half wall: seen over
    assert occluders(flat, 1.0).solid.contains(Point(1.0, 3.0))


def test_level_gaze_meets_the_facing_wall_exactly(room):
    _, see = room
    v = see((2, 2.5, 1.6), _dir(0))
    assert v.gaze_hit == Hit.WALL and v.gaze_dist == pytest.approx(1.9, abs=1e-9)  # the east wall at x = 3.9
    assert v.gaze[2] == pytest.approx(1.6)


def test_looking_down_meets_the_floor_and_up_a_wall(room):
    _, see = room
    v = see((2, 2.5, 1.6), _dir(90, -45), _up(90, -45))
    assert v.gaze_hit == Hit.FLOOR and v.gaze[2] == 0 and v.gaze[1] - 2.5 == pytest.approx(1.6, abs=1e-9)
    v = see((2, 2.5, 1.6), _dir(0, 30), _up(0, 30))  # walls go all the way up: nothing above is drawn
    assert v.gaze_hit == Hit.WALL and v.gaze[0] == pytest.approx(3.9, abs=1e-9)
    assert v.gaze[2] == pytest.approx(1.6 + 1.9 * math.tan(math.radians(30)), abs=1e-9)


def test_a_window_is_seen_through_between_its_sill_and_head(room):
    _, see = room
    v = see((2, 3.5, 1.6), _dir(90))
    assert v.gaze_hit == Hit.OUT and v.gaze[1] >= 5.1  # out through the glass to the plan's outline
    assert v.exits(v.gaze[None, :2]) == [("window", "window-1")]
    v = see((2, 3.5, 0.7), _dir(90))
    assert v.gaze_hit == Hit.WALL and v.gaze_dist == pytest.approx(1.4, abs=1e-6)  # below the sill


def test_a_low_wall_is_seen_over_by_standing_eyes_only(flat):
    v = flat((1.0, 1.5, 1.6), _dir(90))
    assert v.gaze_hit == Hit.WALL and v.gaze_dist > 4  # over the half wall to the north wall
    v = flat((1.0, 1.5, 1.0), _dir(90))
    assert v.gaze_hit == Hit.WALL and v.gaze_dist == pytest.approx(1.45, abs=1e-3)


def test_a_view_out_over_a_railing_is_named_by_it(flat):
    # view_flat's balcony (x 3-6, y 6-7.6) behind 1.0 m railings, the north one the plan's outline
    v = flat((4.5, 6.8, 1.6), _dir(90))
    assert v.gaze_hit == Hit.OUT and v.exits(v.gaze[None, :2]) == [("railing", "")]
    v = flat((4.5, 6.8, 0.8), _dir(90))  # below the railing's top: it stops sight at its inner face
    assert v.gaze_hit == Hit.WALL and v.gaze_dist == pytest.approx(0.775, abs=1e-6)


def test_tall_obstacles_stop_sight_and_low_ones_are_seen_over(synth_plans):
    # furnished_room: a 2.0 m bookshelf on the east wall (west face x = 5.545), a 0.8 m sofa on the north wall
    ctx = FieldEngine(synth_plans["furnished_room"], res=RES).ctx
    occ = occluders(ctx, 1.6)
    v = look(occ, (3, 2.6, 1.6), _dir(0), UP, P)
    assert v.gaze_hit == Hit.OBSTACLE and v.gaze_dist == pytest.approx(2.545, abs=1e-6)
    v = look(occ, (3, 2.6, 1.6), _dir(90), UP, P)
    assert v.gaze_hit == Hit.WALL and v.gaze_dist == pytest.approx(2.3, abs=1e-6)  # over the sofa, the wall at 4.9


def test_eyes_leaning_into_a_wall_see_from_out_of_it(room):
    ctx, see = room
    solid = occluders(ctx, 1.6).solid
    v = see((0.05, 2.5, 1.6), _dir(0))  # in the west wall (x -0.1 to 0.1), no body: from just off its face
    assert v.origin[0] == pytest.approx(0.101, abs=1e-6) and not solid.contains(Point(v.origin))
    assert v.gaze_hit == Hit.WALL and v.footprint.area > 1
    v = see((0.05, 2.5, 1.6), _dir(0), body=(0.4, 2.5))  # with a body standing clear of it: from the body
    assert tuple(v.origin) == (0.4, 2.5) and v.footprint.area > 1


def _near(az: float, h: float = 1.6) -> float:
    """How far a level field's lowest sight line at `az` degrees from the gaze (bearing) meets the floor:
    the lowest elevation in the field there, found by halving."""
    frame = head_frame((1, 0, 0), UP)
    lo, hi = -math.pi / 2, 0.0  # out of the field, in it
    for _ in range(50):
        mid = (lo + hi) / 2
        if _in_field(np.radians(az), np.float32(mid), frame, P)[0]:
            hi = mid
        else:
            lo = mid
    return h / math.tan(-hi)


def test_the_field_has_exact_edges(room):
    """A level look east: the floor seen runs on to the walls' faces and into the room's corners exactly, and
    starts where the field's lowest sight lines meet the floor; the wall under the window's sill is not
    floor."""
    _, see = room
    v = see((2, 2.5, 1.6), _dir(0))
    [[ring]] = outline(v.footprint)
    assert np.array(ring)[:, 0].max() == pytest.approx(3.9, abs=1e-6)  # the east wall's face
    assert [3.9, 4.9] in ring and [3.9, 0.1] in ring  # the room's corners, sharp
    assert v.footprint.within(box(0.1, 0.1, 3.9, 4.9).buffer(1e-6))
    assert _near(0) == pytest.approx(1.6 / math.tan(math.radians(P.down)), abs=1e-4)  # 0.429 m ahead
    for az in (0, 60, -60):
        b, r = math.radians(az), _near(az)  # 0.43 m ahead, 0.63 m at 60°
        assert v.footprint.contains(Point(2 + (r + 0.02) * math.cos(b), 2.5 + (r + 0.02) * math.sin(b)))
        assert not v.footprint.contains(Point(2 + (r - 0.02) * math.cos(b), 2.5 + (r - 0.02) * math.sin(b)))
    beside = _near(90)  # beside the figure, the floor is only seen 2.5 m away
    assert v.footprint.distance(Point(2, 2.5 + beside - 0.05)) > 0 and beside > 2.4  # past the north wall


def _lowest(pitch: float) -> float:
    """The lowest elevation (radians) of a field nodded `pitch` degrees: its rim's lowest point."""
    m = np.radians(np.arange(0, 360, 0.05))
    ecc = _isopter(m, P)[0].astype(float)
    p = math.radians(pitch)
    return math.asin(min(np.cos(ecc) * math.sin(p) + np.sin(ecc) * np.sin(m) * math.cos(p)))


def test_looking_up_sees_floor_only_far_ahead(room):
    """Nodding up, the field's lowest line rises: 40° up, the floor starts where its lowest line meets it
    (2.1 m from 1.56 m eyes; straight ahead, 35° below the horizon, 2.23 m); 60° up, nowhere in a 4 x 5 m
    room."""
    _, see = room
    eye, body = (2.0, 1.0, 1.56), (2.0, 0.93)
    v = see(eye, _dir(90, 40), _up(90, 40), body)
    nearest = eye[2] / math.tan(-_lowest(40))
    assert v.footprint.distance(Point(eye[:2])) == pytest.approx(nearest, abs=0.01)
    ahead = eye[2] / math.tan(math.radians(P.down - 40))
    assert v.footprint.contains(Point(2, eye[1] + ahead + 0.05))
    assert not v.footprint.contains(Point(2, eye[1] + ahead - 0.05)) and v.footprint.area < 8
    for pitch in (60, 80):
        assert see(eye, _dir(90, pitch), _up(90, pitch), body).footprint.is_empty


def test_looking_down_sees_floor_only_so_far(room):
    """Nodding down 85°, the field's highest line straight ahead meets the floor 25° below the horizon,
    3.35 m ahead: the floor beyond, up to the north wall 3.9 m ahead, is not seen there. Floor beside the
    figure still is: its sides take in the horizon whatever the nod (peripheral vision)."""
    _, see = room
    eye, body = (2.0, 1.0, 1.56), (2.0, 0.93)
    v = see(eye, _dir(90, -85), _up(90, -85), body)
    end = eye[2] / math.tan(math.radians(85 - P.up))
    assert v.footprint.contains(Point(2, eye[1] + end - 0.05))
    assert not v.footprint.contains(Point(2, eye[1] + end + 0.05))
    assert not v.footprint.contains(Point(2, 4.7))  # short of the north wall's face at 4.9
    assert v.footprint.intersects(box(0.1, 0.1, 0.5, 1.5))  # to the west wall, beside it


def test_what_the_eyes_see_over_hides_the_floor_behind_it(synth_plans):
    """The 1.1 m half wall (north face at y = 3.05) hides the floor behind it from 1.75 m eyes 1.55 m
    before it, to where their line over its top meets the floor: 1.55 x 1.75 / 0.65 = 4.17 m from them."""
    ctx = FieldEngine(synth_plans["view_flat"], res=RES).ctx
    v = look(occluders(ctx, 1.75), (1.0, 1.5, 1.75), _dir(90), UP, P)
    end = 1.5 + 1.55 * 1.75 / 0.65
    assert not v.footprint.contains(Point(1.0, 3.2)) and not v.footprint.contains(Point(1.0, end - 0.05))
    assert v.footprint.contains(Point(1.0, end + 0.05))


def test_corners_cast_exact_shadows(synth_plans):
    """Through a doorway, the field's edges run from the eye past the jambs: every outline corner lies on a
    line from the eye through a jamb, on a wall, on the shadow a sill casts, or where the field's lowest
    lines meet the floor."""
    ctx = FieldEngine(synth_plans["apartment"], res=RES).ctx
    occ = occluders(ctx, 1.6)
    g = ctx.grid
    iy, ix = np.nonzero(ctx.free & (ctx.edt_free > 0.5))
    k = len(iy) // 3
    eye = (g.x0 + (ix[k] + 0.5) * g.res, g.y0 + (iy[k] + 0.5) * g.res, 1.6)
    v = look(occ, eye, _dir(0), UP, P)
    corners = np.unique(np.vstack([occ.seg[:, :2], occ.seg[:, 2:]]), axis=0)
    edges = occ.seg
    shadows = _shadows(np.array(eye), None, P, occ.low, occ.size).boundary
    for x, y in (pt for part in outline(v.footprint) for ring in part for pt in ring):
        a = math.atan2(y - eye[1], x - eye[0])
        if _on_floor_edge(v, a, math.hypot(x - eye[0], y - eye[1])):
            continue
        on_edge = np.min(_distance_to_segments(np.array([x, y]), edges)) < 1e-6 or shadows.distance(Point(x, y)) < 2e-3
        ca = np.arctan2(corners[:, 1] - eye[1], corners[:, 0] - eye[0])
        on_ray = np.min(np.abs((ca - a + math.pi) % (2 * math.pi) - math.pi)) < 1e-3
        near_eye = math.hypot(x - eye[0], y - eye[1]) < 1e-6
        assert on_edge or on_ray or near_eye or _on_field_side(v, a), (x, y)


def _distance_to_segments(p: np.ndarray, seg: np.ndarray) -> np.ndarray:
    a, b = seg[:, :2], seg[:, 2:]
    ab = b - a
    t = np.clip(((p - a) * ab).sum(axis=1) / np.maximum((ab**2).sum(axis=1), 1e-12), 0, 1)
    return np.hypot(*(a + ab * t[:, None] - p).T)


def _on_floor_edge(v, a: float, dist: float) -> bool:
    """Whether a point `dist` m from the eyes at bearing `a` lies where a level field's lowest lines meet the
    floor (the vertices drawn every `step`)."""
    az = math.degrees((a - math.atan2(v.forward[1], v.forward[0]) + math.pi) % (2 * math.pi) - math.pi)
    # outlines are drawn to the millimetre, and near the field's sides its floor edge moves 12 cm a degree
    return abs(az) < P.temporal and abs(dist - _near(az, float(v.eye[2]))) < 3e-3


def _on_field_side(v, a: float) -> bool:
    """Whether bearing `a` is one of the field's own side edges (a level field: 100° from the gaze)."""
    d = abs((a - math.atan2(v.forward[1], v.forward[0]) + math.pi) % (2 * math.pi) - math.pi)
    return abs(math.degrees(d) - P.temporal) < 1e-2


def test_tilting_the_head_turns_the_field(room):
    """Tilted onto either side, the field mirrors about the line of sight, and differs from upright."""
    _, see = room
    eye = (2, 2.5, 1.6)
    down = _dir(90, -40)
    upright = see(eye, down, _up(90, -40))
    left = see(eye, down, (-1.0, 0.0, 0.2))
    right = see(eye, down, (1.0, 0.0, 0.2))
    assert left.footprint.area == pytest.approx(right.footprint.area, rel=1e-3)
    assert left.footprint.centroid.x - 2 == pytest.approx(2 - right.footprint.centroid.x, abs=1e-3)
    assert abs(left.footprint.area - upright.footprint.area) > 0.1


def test_level_sight_agrees_with_the_2d_sight_mask(synth_plans):
    """At eye height, sight across the plan stops where the plan's 2D sight mask (Exterior Visibility's
    rules, doors open) does, within two of its cells: exact geometry keeps everything the raster saw."""
    ctx = FieldEngine(synth_plans["apartment"], res=RES).ctx
    eye = 1.6
    see = sight.sight_mask(ctx, eye)
    g = ctx.grid
    iy, ix = np.nonzero(ctx.room_floor & (ctx.edt_free > 0.5))
    k = len(iy) // 2
    x, y = g.x0 + (ix[k] + 0.5) * g.res, g.y0 + (iy[k] + 0.5) * g.res
    v = look(occluders(ctx, eye), (x, y, eye), _dir(0), UP, P)
    m = v.counted
    agree = 0
    for th, dist in zip(v.bearing[m], v.wall[m], strict=True):
        t = g.res / 2
        while t < 30:
            cy, cx = int((y + math.sin(th) * t - g.y0) // g.res), int((x + math.cos(th) * t - g.x0) // g.res)
            if not (0 <= cy < g.ny and 0 <= cx < g.nx) or not see[cy, cx]:
                break
            t += g.res / 2
        agree += abs(t - dist) <= 2 * g.res
    assert agree >= 0.95 * m.sum()


def test_the_field_is_the_two_eyes_measured_fields():
    """Each eye's field reaches its measured extent along each of the eight meridians, smoothly between; the
    whole field is where either eye sees, the part both eyes see where both do: 100° to each side and 60° of
    it seen by both, 60° up, 75° down, fullest low and outward (85°)."""
    deg = [P.temporal, P.up_temporal, P.up, P.up_nasal, P.nasal, P.down_nasal, P.down, P.down_temporal]
    m = np.radians(np.arange(8) * 45.0)
    whole, both = (np.degrees(r) for r in _isopter(m, P))
    mirror = [deg[(4 - k) % 8] for k in range(8)]  # the left eye's reach along the same meridians
    assert whole == pytest.approx(np.maximum(deg, mirror), abs=1e-4)
    assert both == pytest.approx(np.minimum(deg, mirror), abs=1e-4)
    between = np.degrees(_isopter(np.radians([10.0, 20, 30]), P)[0])
    assert np.all(np.diff(between) < 0) and between[0] < P.temporal and between[-1] > P.up_temporal

    frame = head_frame((1, 0, 0), UP)  # a level head looking along +x: bearing = az, elevation = el

    def sees(az, el):
        return [bool(s) for s in _in_field(np.radians(az), np.radians(el), frame, P)]

    assert sees(P.temporal - 0.1, 0) == [True, False] and sees(P.temporal + 0.1, 0) == [False, False]
    assert sees(P.nasal - 0.1, 0) == [True, True] and sees(P.nasal + 0.1, 0) == [True, False]
    assert sees(0, P.up - 0.1) == [True, True] and sees(0, P.up + 0.1) == [False, False]
    assert sees(0, -(P.down - 0.1)) == [True, True] and sees(0, -(P.down + 0.1)) == [False, False]
    # a sight line a hair below the horizon on the head's right: its meridian is a hair under a whole turn
    assert sees(-30, -1e-16) == [True, True]


def test_the_body_hides_below_and_behind_the_eyes(room):
    """Looking down, the sight lines under the chin meet the figure's own neck and chest (a 1.56 m eye, the
    body 0.07 m behind it): nothing is seen behind its back, nor the floor under its chest, which the field
    takes in without a body."""
    _, see = room
    eye, body = (2.0, 2.5, 1.56), (2.0, 2.43)
    r = P.torso * eye[2]
    behind = box(body[0] - r, 0.1, body[0] + r, body[1] - r)  # straight behind its back
    for pitch in (-40, -60, -80):
        v = see(eye, _dir(90, pitch), _up(90, pitch), body)
        bare = see(eye, _dir(90, pitch), _up(90, pitch))
        assert v.footprint.intersection(behind).area < 1e-9
        assert not v.footprint.intersects(Point(body).buffer(r))  # its own footprint
        if pitch <= -60:
            assert bare.footprint.contains(Point(eye[:2]))  # without a body, round the feet
    assert see(eye, _dir(90, -80), _up(90, -80), body).gaze_hit == Hit.BODY
    level, bare = see(eye, _dir(90), UP, body), see(eye, _dir(90), UP)
    # looking ahead, it hides only the floor under its shoulders' shadow: their disc scaled about the eyes by
    # h / (h - shoulders), past the toes
    k = 1 / (1 - P.shoulders)
    shoulders = Point(eye[0] + k * (body[0] - eye[0]), eye[1] + k * (body[1] - eye[1])).buffer(k * r)
    hidden = bare.footprint.difference(level.footprint)
    assert level.footprint.within(bare.footprint.buffer(1e-6)) and hidden.difference(shoulders).area < 1e-6
    assert hidden.area < 0.15


def test_sight_has_no_range(synth_plans):
    """Sight runs on until the plan stops it, however far: the corridor's far end, and out of the plan's
    outline through its door, with no fall-off along the way."""
    ctx = FieldEngine(synth_plans["corridor"], res=RES).ctx
    occ = occluders(ctx, 1.6)
    x0, y0, x1, y1 = occ.inside.bounds
    long = x1 - x0 > y1 - y0
    eye = (x0 + 0.5, (y0 + y1) / 2, 1.6) if long else ((x0 + x1) / 2, y0 + 0.5, 1.6)
    v = look(occ, eye, _dir(0 if long else 90), UP, P)
    assert v.gaze_hit in (Hit.WALL, Hit.OUT) and v.gaze_dist > 0.8 * max(x1 - x0, y1 - y0) - 1
    reach = v.footprint.bounds[2] - eye[0] if long else v.footprint.bounds[3] - eye[1]
    assert reach > 0.8 * max(x1 - x0, y1 - y0) - 1  # the floor seen runs to the far end


def test_the_vision_z_buffer_ranks_by_nearness(room):
    """The z-buffer's depths are the straight distances from the eyes to the nearest and farthest floor
    seen; its priority is 1 there, 0 at the farthest, linear between, and 0 outside the field."""
    _, see = room
    eye = (2.0, 2.5, 1.6)
    v = see(eye, _dir(90))
    near, far = v.depth
    assert near == pytest.approx(math.hypot(1.6, 1.6 / math.tan(math.radians(P.down))), abs=0.01)
    assert far == pytest.approx(math.hypot(1.6, math.hypot(1.9, 2.4)), abs=1e-3)  # the room's far corners
    at = [(2.0, 3.0), (2.0, 4.0), (2.0, 4.85), (2.0, 1.0)]  # ahead, near to far; behind its back
    pr = v.priority(at)
    assert pr[0] > pr[1] > pr[2] > 0 and pr[3] == 0
    d = math.hypot(1.6, 1.5)
    assert pr[1] == pytest.approx((far - d) / (far - near), abs=1e-6)
    up = see(eye, _dir(90, 80), _up(90, 80))
    assert up.depth == (0.0, 0.0) and not up.priority(at).any()


def test_speed(room):
    _, see = room
    see((2, 2.5, 1.6), _dir(90))
    t0 = time.perf_counter()
    for b in range(0, 360, 36):
        see((2, 2.5, 1.6), _dir(b, -20), _up(b, -20), (2.0 - 0.07 * math.cos(math.radians(b)), 2.5))
    assert (time.perf_counter() - t0) / 10 < 0.05
