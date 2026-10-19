# Circulation-only vs activity-conditioned fields: slide-12 apartment

> Historical: uses the layer set before ADR 0003 (affordance zones, isovist visibility,
> entrance view, working_at_counter). Re-run the command below for current numbers.

Reproduce:
```sh
uv run python scripts/compare_profiles.py fixtures/synthetic/apartment.ifc \
    --figure docs/figures/apartment_circulation_vs_activity.png
```
Plan: `fixtures/synthetic/apartment.ifc` (replica of the deck's slide-12 plan, 79 m², 5 doors,
21 furniture items). Grid 3 7/8". Seven profiles computed in 0.23 s (warm imports). Floor masks require the body to fit
*and* to be reachable from a door at that body size.

![fields](../figures/apartment_circulation_vs_activity.png)

| profile | corr. with circulation | mass within 2'-11 3/8" of a door | top-10% cells in hall/corridor | mass in living / kitchen / hall |
|---|---|---|---|---|
| baseline_circulation (deck model) | 1.00 | 0.28 | 0.35 | 0.33 / 0.20 / 0.31 |
| walking | 0.95 | 0.25 | 0.46 | 0.39 / 0.18 / 0.33 |
| standing_conversing | 0.37 | 0.03 | 0.00 | 0.60 / 0.13 / 0.12 |
| waiting | 0.45 | 0.03 | 0.00 | 0.59 / 0.15 / 0.19 |
| seated | - (seat placement) | 0.00 | 0.00 | 0.89 / 0.09 / 0.00 |
| working_at_counter | 0.22 | 0.16 | 0.00 | 0.03 / 0.87 / 0.00 |
| wheelchair_user | 0.78* | 0.00 | 0.00 | 0.00 / 1.00 / 0.00 |

\* computed only over the few cells reachable by wheelchair (kitchen), so not comparable.

## Reading
- The deck's heatmap is recovered as the *walking* field (r = 0.95 with circulation-only).
- Stationary activities are largely decorrelated from circulation (r = 0.37-0.45), keep
  < 3% of their mass within 2'-11 3/8" of doors (vs 28%), and put none of their top cells in the hall.
  Seeds drawn from the circulation-only map would put ~28% of figures next to doorways.
- `working_at_counter` needed a multiplicative gate on the affordance layer: as a weighted
  mean only, a weak clearance term spread mass everywhere (kitchen share 33%); gated, 87%.
- The wheelchair field acts as the slide-17 "body as sensor": entering through the kitchen
  door at a 1'-3 3/4" body radius, the kitchen table + chairs leave only a 1'-6 1/8" gap to the
  wall stub, so the rest of the apartment is unreachable and all wheelchair mass stays in
  the kitchen. (The clinic fixture, by contrast, is fully reachable.) This is a property of
  the replica's furniture layout, i.e. exactly the kind of conflict the tool should surface.

## Caveats
- These are internal-consistency results, not evidence of plausibility: that needs the
  M4 annotation benchmark. Weights are priors.
- One synthetic plan; Swiss Dwellings plans have no furniture, so stationary profiles
  there reduce mostly to edge + visibility, and `seated` is empty on all 50 of them.
- Batch over the 50 Swiss plans: 0 failures, median 0.24 s per plan for six profiles (max 1.1 s);
  `working_at_counter` empty on 4 (no reachable kitchen feature), `wheelchair_user` empty on 6.
