"""Offline interpreter for the small JSONPath ASL subset in remedy.asl.json."""
from copy import deepcopy
from pathlib import Path
import argparse
import json
import re

HERE = Path(__file__).resolve().parent
FLOW = json.loads((HERE / "remedy.asl.json").read_text())
CASES = {p.stem: p for p in sorted((HERE / "examples").glob("*.json"))}
MISSING = object()


def sample(name):
    return json.loads(CASES[name].read_text())


def read(value, path):
    """Only dotted ASCII identifiers with optional numeric array indexes."""
    if not re.fullmatch(r"\$(?:\.[A-Za-z]+(?:\[\d+\])?)*", path):
        raise ValueError("Unsupported JSONPath")
    for key, index in re.findall(r"\.([A-Za-z]+)(?:\[(\d+)\])?", path):
        if not isinstance(value, dict) or key not in value:
            return MISSING
        value = value[key]
        if index:
            if not isinstance(value, list) or int(index) >= len(value):
                return MISSING
            value = value[int(index)]
    return value


def matches(rule, item):
    if "And" in rule:
        return all(matches(r, item) for r in rule["And"])
    if "Or" in rule:
        return any(matches(r, item) for r in rule["Or"])
    a = read(item, rule["Variable"])
    if "IsPresent" in rule:
        return (a is not MISSING) == rule["IsPresent"]
    if a is MISSING:
        raise ValueError("Missing IsPresent guard")
    types = {"StringEquals": (str,), "NumericEquals": (int, float), "BooleanEquals": (bool,)}
    for op, allowed in types.items():
        if op in rule:
            return type(a) in allowed and a == rule[op]
    raise ValueError("Unsupported comparison")


def evaluate(machine, original, trail):
    item = deepcopy(original)
    name = machine["StartAt"]
    seen = set()
    while name not in seen:
        seen.add(name)
        trail.append(name)
        state = machine["States"][name]
        if state["Type"] == "Choice":
            name = next((rule["Next"] for rule in state["Choices"] if matches(rule, item)), state["Default"])
            continue
        if state["Type"] == "Parallel":
            # Evaluate isolated branch copies serially in ASL declaration order.
            result = [evaluate(branch, item, trail) for branch in state["Branches"]]
        elif state["Type"] == "Pass":
            if "Parameters" in state:
                result = {k[:-2]: deepcopy(read(item, v)) for k, v in state["Parameters"].items() if k.endswith(".$")}
                result.update({k: deepcopy(v) for k, v in state["Parameters"].items() if not k.endswith(".$")})
            else:
                result = deepcopy(state["Result"])
        else:
            raise ValueError("Only Choice, Parallel and Pass are supported")
        target = state.get("ResultPath", "$")
        if target == "$":
            item = result
        elif target in ("$.checks", "$.assessment"):
            item[target[2:]] = result
        else:
            raise ValueError("Unsupported result path")
        if state.get("End"):
            return item
        name = state["Next"]
    raise ValueError("Loops are outside this fixture")


def replay(incident):
    trail = []
    data = evaluate(FLOW, incident, trail)
    return {"trace": trail, "result": data}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--case", choices=CASES)
    parser.add_argument("--json", action="store_true")
    args = parser.parse_args()
    for case in [args.case] if args.case else CASES:
        run = replay(sample(case))
        if args.json:
            print(json.dumps({"example": case, **run}))
        else:
            result = run["result"]
            action = result["assessment"]
            print(f"{case}  |  {action['status']}  |  {action['owner']}")
            print(" ", action["next"])
            for check in result["checks"]:
                print(" ", check["check"], "matched" if check["matched"] else "unresolved")
