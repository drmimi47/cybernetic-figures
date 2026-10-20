"""Map free-text names / IFC types to normalized space and obstacle categories.

Revit exports most semantics as names (family:type:id) rather than typed enums, so the
keyword tables here are the main lever for ingestion quality. Unmatched items are
reported, never silently guessed.
"""

from __future__ import annotations

import re

from ..model import ObstacleCategory as OC
from ..model import SpaceType as ST

# order matters: first match wins
_SPACE_KEYWORDS: list[tuple[str, ST]] = [
    (r"bed|schlaf|chambre|dormitorio|zimmer$", ST.bedroom),
    (r"living|lounge|wohn|salon|family|sitting", ST.living),
    (r"kitchen|küche|kueche|cuisine|pantry|kitchenette", ST.kitchen),
    (r"dining|essen", ST.dining),
    (r"bath|wc|toilet|restroom|lavatory|shower|washroom|\bbad\b|powder", ST.bath),
    (r"corridor|hall|circulation|passage|gang|flur|lobby|vestibule|foyer", ST.corridor),
    (r"entr|entry|eingang|reception area|windfang", ST.entrance),
    (r"wait", ST.waiting),
    (r"office|study|work|meeting|conference|exam|consult|büro|buero", ST.office),
    (r"stor|closet|cloak|wardrobe|utility|laundry|mech|elec|shaft|abstell|reduit|keller", ST.storage),
    (r"balcon|terrace|patio|loggia|garden|outdoor|deck", ST.outdoor),
]

_OBSTACLE_KEYWORDS: list[tuple[str, OC]] = [
    (r"reception|front desk|check-?in", OC.reception),
    (r"bath ?tub|\btub\b|bathtub|\bbath\b", OC.bathtub),
    (r"shower", OC.shower),
    (r"toilet|water ?closet|\bwc\b|urinal|toiletpan|wcseat", OC.toilet),
    (r"sink|lavatory|basin|washhandbasin|vanity", OC.sink),
    (r"sofa|couch|settee|sectional|loveseat", OC.sofa),
    (r"bench", OC.bench),
    (r"chair|stool|seat|armchair|recliner", OC.chair),
    (r"\bdesk|workstation|work ?station", OC.desk),
    (r"counter|casework|base ?cabinet|kitchen ?unit|island", OC.counter),
    (r"table", OC.table),
    (r"\bbed\b|bed[-_ ]|^bed|crib|bunk", OC.bed),
    (r"refrigerator|fridge|range|oven|stove|cooktop|dishwasher|washer|dryer|appliance", OC.appliance),
    (r"shel(f|ves|ving)|bookcase|bookshelf|rack", OC.shelf),
    (
        r"cabinet|wardrobe|dresser|nightstand|night stand|closet|storage|locker|credenza|cupboard|filecabinet",
        OC.cabinet,
    ),
    (r"plant|planter|tree|pot\b", OC.plant),
    (r"column|pillar|pier", OC.column),
    (r"stair|step|ramp", OC.stair),
    (r"railing|handrail|guard", OC.railing),
]

_IFC_CLASS_DEFAULT = {
    "IfcColumn": OC.column,
    "IfcStair": OC.stair,
    "IfcStairFlight": OC.stair,
    "IfcRamp": OC.stair,
    "IfcRampFlight": OC.stair,
    "IfcRailing": OC.railing,
    "IfcElectricAppliance": OC.appliance,
}


def classify_space(*texts: str | None) -> ST:
    blob = " ".join(t for t in texts if t).lower()
    for pattern, st in _SPACE_KEYWORDS:
        if re.search(pattern, blob):
            return st
    return ST.other


def classify_obstacle(ifc_class: str, *texts: str | None) -> OC:
    blob = " ".join(t for t in texts if t).lower()
    for pattern, oc in _OBSTACLE_KEYWORDS:
        if re.search(pattern, blob):
            return oc
    return _IFC_CLASS_DEFAULT.get(ifc_class, OC.other)
