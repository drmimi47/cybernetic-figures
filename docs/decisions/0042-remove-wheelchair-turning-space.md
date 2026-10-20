# 0042 Remove the Wheelchair turning space layer

Status: accepted (2026-10-20). Supersedes 0008 and 0030; the turning space a wheelchair user needs
moves to the person (mobility aid, ADR 0043).

## Context
After Wall clearance went (ADR 0034), three layers were left: Circulation flow, View out and Wheelchair
turning space. Averaged into the composite (ADR 0026), turning space seemed to make it worse. It also
describes what one kind of person needs, not where anyone could be. The author asked whether it should go.

Measured on the 50 Swiss fixtures (body-fit floor, 2" grid, adult body; `runs/turning_review/worth.py`):

| | Circulation + View out | with Wheelchair turning space |
|---|---|---|
| composite std | 0.181 | 0.145 |
| sampling weight on the brightest 20% of floor (uniform = 20%) | 27% | 25% |

- Turning space is nearly uniform: mean 0.87, and above 0.95 on 40% of the floor.
- It barely follows the other two (correlation 0.20). Averaging it in adds a near-constant to every spot,
  cutting the composite's contrast by a fifth and Populate's edge over uniform from 7 to 5 points.

## Decision
- **Remove the layer** with its module (`field/layers/turning.py`), its `layers.yaml` block and its
  tests (`test_turning.py`). Tests that used it as a stand-in layer now use Circulation flow or View out.
  The layers are Circulation flow and View out.
- **The need moves to the person.** In the Population panel, a person can use a mobility aid, which sizes
  them by ADA clear floor space (ADR 0043). The turning check is not rebuilt yet. If it comes back, it
  should constrain only the people with a mobility aid, not the heatmap for everyone. The removed code
  (rolling through doorways, ADR 0030) is in git history (commit f7b936c and earlier).

## Consequences
- 210 tests pass (224 before; the turning tests and one parameter-override case went with the layer).
- No layer now reflects wheelchair access. A person with a mobility aid placed by Populate is placed at
  the aid's width, so they fit wherever they are placed. They are not checked for a nearby turning space.
