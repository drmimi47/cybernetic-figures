"""`ke` command line.

ke fixtures                       regenerate synthetic IFC fixtures
ke ingest PLAN [-o plan.json]     IFC/JSON -> PlanModel JSON + validation report
ke field PLAN [--profile P ...]   compute fields, write run dirs with PNG previews
ke profiles                       list composition profiles
ke layers                         list layers, their rationale and tunable params
ke serve                          heatmap workbench API (http://127.0.0.1:8000)
ke dev                            the whole workbench in one window: API (reloading) + UI (http://localhost:5173)
"""

from __future__ import annotations

import argparse
import shutil
import subprocess
import sys
import time
from pathlib import Path

from . import SUBTITLE, TITLE
from .ingest import UnsupportedPlan
from .ingest import load_plan as _load_plan
from .model import PlanModel


def load_plan(path: str | Path) -> PlanModel:
    """`ingest.load_plan`, with an unsupported file reported as a plain error, not a traceback."""
    try:
        return _load_plan(path)
    except UnsupportedPlan as e:
        raise SystemExit(str(e)) from None


def cmd_fixtures(args) -> int:
    from .synthetic.ifc_writer import write_ifc
    from .synthetic.specs import ALL_SPECS

    out = Path(args.out)
    for name, spec in ALL_SPECS.items():
        print(write_ifc(spec, out / f"{name}.ifc"))
    return 0


def cmd_ingest(args) -> int:
    from .validate import validate

    plan = load_plan(args.plan)
    for issue in validate(plan):
        print(issue)
    for w in plan.warnings:
        print(f"[warning] {w}")
    if args.out:
        plan.save(args.out)
        print(f"wrote {args.out}")
    return 0


def cmd_profiles(args) -> int:
    from .field.compose import load_profiles

    for name, p in load_profiles(args.profiles).items():
        print(f"{name:22s} {p.placement:5s} r={p.body_radius:.2f}  {p.description}")
    return 0


def cmd_layers(args) -> int:
    from .field.layers import REGISTRY, load_layer_params

    params = load_layer_params(args.layer_params)
    for name, ld in REGISTRY.items():
        print(f"{name}  {ld.summary}")
        for p in ld.schema()["params"]:
            cur = getattr(params[name], p["name"])
            print(f"    {p['name']:22s} = {cur!s:8s} {p.get('unit') or '':3s} {p['desc']}")
    return 0


def cmd_serve(args) -> int:
    import uvicorn

    uvicorn.run("kinematic_entourage.server:app", host=args.host, port=args.port, reload=args.reload)
    return 0


def cmd_dev(args) -> int:
    """The workbench in one window (ADR 0113): Vite's dev server for the UI as a child process, run straight on
    node (no npm.cmd, whose batch wrapper asks "Terminate batch job?" on Ctrl+C), and the API in this process,
    reloading when the backend's code or its yaml tunables change. Ctrl+C stops both."""
    import uvicorn

    web = Path(__file__).resolve().parents[3] / "web"
    vite = web / "node_modules" / "vite" / "bin" / "vite.js"
    node = shutil.which("node")
    if not node:
        raise SystemExit("node not found on PATH; install Node.js to run the UI")
    if not vite.exists():
        raise SystemExit(f"{vite} is missing; run `npm install` in {web}")
    ui = subprocess.Popen([node, str(vite), *([] if args.no_open else ["--open"])], cwd=web)
    try:
        pkg = Path(__file__).resolve().parent
        uvicorn.run(
            "kinematic_entourage.server:app",
            host="127.0.0.1",
            port=args.port,
            reload=True,
            reload_dirs=[str(pkg)],
            reload_includes=["*.py", "*.yaml"],
        )
    finally:
        ui.terminate()
        ui.wait()
    return 0


def cmd_field(args) -> int:
    from .field.compose import DEFAULT_RES, FieldEngine, load_profiles, save_run
    from .field.layers import load_layer_params
    from .field.render import render_heatmap, render_layers

    t0 = time.perf_counter()
    plan = load_plan(args.plan)
    t_ingest = time.perf_counter() - t0
    profiles = load_profiles(args.profiles)
    names = list(profiles) if args.profile == ["all"] else args.profile
    missing = [n for n in names if n not in profiles]
    if missing:
        raise SystemExit(f"unknown profile(s) {missing}; see `ke profiles`")
    grid_res = DEFAULT_RES if args.res is None else args.res
    engine = FieldEngine(plan, args.level, grid_res, load_layer_params(args.layer_params))
    engine.timings["ingest"] = t_ingest
    for name in names:
        res = engine.compute(profiles[name])
        out = Path(args.out) / plan.name / f"{name}-r{grid_res:g}"
        save_run(res, plan, out, engine.timings)
        render_heatmap(res, engine.level, out / "heatmap.png")
        if not args.no_layers:
            render_layers(res, engine.level, out / "layers.png")
        print(f"{name:22s} mask={res.meta['mask_area_m2']:7.2f} m2  digest={res.digest()[:12]}  -> {out}")
    for w in dict.fromkeys(engine.ctx.warnings):
        print(f"[warning] {w}")
    print(f"total {time.perf_counter() - t0:.2f}s  (grid {engine.grid.nx}x{engine.grid.ny} @ {grid_res} m)")
    return 0


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(prog="ke", description=f"{TITLE}: {SUBTITLE}. Tools")
    sub = ap.add_subparsers(dest="cmd", required=True)

    p = sub.add_parser("fixtures", help="regenerate synthetic IFC fixtures")
    p.add_argument("--out", default="fixtures/synthetic")
    p.set_defaults(fn=cmd_fixtures)

    p = sub.add_parser("ingest", help="ingest a plan and print a validation report")
    p.add_argument("plan")
    p.add_argument("-o", "--out")
    p.set_defaults(fn=cmd_ingest)

    p = sub.add_parser("profiles", help="list composition profiles")
    p.add_argument("--profiles", help="alternative profiles.yaml")
    p.set_defaults(fn=cmd_profiles)

    p = sub.add_parser("layers", help="list layers and their tunable parameters")
    p.add_argument("--layer-params", help="alternative layers.yaml")
    p.set_defaults(fn=cmd_layers)

    p = sub.add_parser("serve", help="run the workbench API")
    p.add_argument("--host", default="127.0.0.1")
    p.add_argument("--port", type=int, default=8000)
    p.add_argument("--reload", action="store_true")
    p.set_defaults(fn=cmd_serve)

    p = sub.add_parser("dev", help="run the whole workbench (API + UI) in one window")
    p.add_argument("--port", type=int, default=8000, help="the API's port (the UI's proxy expects 8000)")
    p.add_argument("--no-open", action="store_true", help="don't open the workbench in the browser")
    p.set_defaults(fn=cmd_dev)

    p = sub.add_parser("field", help="compute suitability fields")
    p.add_argument("plan")
    p.add_argument("--profile", nargs="+", default=["all"], help="profile name(s) or 'all'")
    p.add_argument("--res", type=float, default=None, help='grid resolution in metres (default 0.0254 = 1")')
    p.add_argument("--level", help="level name or id (default: first)")
    p.add_argument("--out", default="runs")
    p.add_argument("--profiles", help="alternative profiles.yaml")
    p.add_argument("--layer-params", help="alternative layers.yaml (layer tunables)")
    p.add_argument("--no-layers", action="store_true", help="skip the per-layer contact sheet")
    p.set_defaults(fn=cmd_field)

    args = ap.parse_args(argv)
    return args.fn(args)


if __name__ == "__main__":
    sys.exit(main())
