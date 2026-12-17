"""Find bounded talent plans; the browser runner proves them with the shipped game."""

import argparse
import itertools
import json
from pathlib import Path
import sys

try:
    import z3
except ImportError:
    raise SystemExit("Install the full-test dependencies: python3 -m pip install -r tests/requirements.txt")


class AuditError(ValueError):
    pass


def validate_catalog(catalog):
    for key in ("classes", "trees", "nodes"):
        if not isinstance(catalog.get(key), list) or not catalog[key]:
            raise AuditError(f"Empty or invalid catalog: {key}")
    classes = {c["id"] for c in catalog["classes"]}
    trees = {(t["job"], t["branch"]) for t in catalog["trees"]}
    nodes = {n["id"]: n for n in catalog["nodes"]}
    if len(classes) != len(catalog["classes"]) or len(trees) != len(catalog["trees"]) or len(nodes) != len(catalog["nodes"]):
        raise AuditError("Duplicate class, tree or talent identifiers")
    for tree in catalog["trees"]:
        if tree["job"] not in classes or not any((n["job"], n["branch"]) == (tree["job"], tree["branch"]) for n in nodes.values()):
            raise AuditError(f"Unknown class or empty tree: {tree['job']}/{tree['branch']}")
    for node in nodes.values():
        if (node["job"], node["branch"]) not in trees:
            raise AuditError(f"Talent has no tree: {node['id']}")
        for key, minimum in (("row", 0), ("maxRank", 1), ("requiredPoints", 0)):
            if type(node.get(key)) is not int or node[key] < minimum:
                raise AuditError(f"Invalid {key}: {node['id']}")
        if node.get("path") and "." not in node["path"]:
            raise AuditError(f"Unsupported path identifier: {node['id']}")
        for parent in filter(None, (node.get("req"), node.get("req2"))):
            if parent not in nodes:
                raise AuditError(f"Missing prerequisite {parent}: {node['id']}")
            if (nodes[parent]["job"], nodes[parent]["branch"]) != (node["job"], node["branch"]):
                raise AuditError(f"Cross-tree prerequisite needs an expanded model: {node['id']} -> {parent}")
    visited, active = set(), set()

    def visit(key):
        if key in active:
            raise AuditError(f"Prerequisite cycle: {key}")
        if key in visited:
            return
        active.add(key)
        for parent in filter(None, (nodes[key].get("req"), nodes[key].get("req2"))):
            visit(parent)
        active.remove(key)
        visited.add(key)

    for key in nodes:
        visit(key)
    return nodes


def path_cases(nodes):
    groups = {}
    for node in nodes:
        if path := node.get("path"):
            options = groups.setdefault(path.rsplit(".", 1)[0], [])
            if path not in options:
                options.append(path)
    return itertools.product(*groups.values())


def make_solver(nodes, allowed, budget, timeout_ms, solver_factory=None):
    variables = {node["id"]: z3.Int(f"rank_{i}") for i, node in enumerate(nodes)}
    by_id = {node["id"]: node for node in nodes}
    solver = (solver_factory or z3.Solver)()
    solver.set(timeout=timeout_ms, random_seed=0)
    for node in nodes:
        rank = variables[node["id"]]
        solver.add(rank >= 0, rank <= (node["maxRank"] if node["id"] in allowed else 0))
        earlier = z3.Sum([variables[n["id"]] for n in nodes if n["row"] < node["row"]])
        solver.add(z3.Implies(rank > 0, earlier >= node["requiredPoints"]))
        for parent in filter(None, (node.get("req"), node.get("req2"))):
            solver.add(z3.Implies(rank > 0, variables[parent] == by_id[parent]["maxRank"]))
    solver.add(z3.Sum(list(variables.values())) <= budget)
    return solver, variables


def solve_catalog(catalog, budget=50, timeout_ms=5000, solver_factory=None):
    validate_catalog(catalog)
    if type(budget) is not int or budget < 1:
        raise AuditError("The talent budget must be a positive integer")
    cases, plans, issues, unknown = [], [], [], []
    for tree in catalog["trees"]:
        nodes = [n for n in catalog["nodes"] if (n["job"], n["branch"]) == (tree["job"], tree["branch"])]
        for paths in path_cases(nodes):
            paths = list(paths)
            allowed = {n["id"] for n in nodes if not n.get("path") or n["path"] in paths}
            solver, variables = make_solver(nodes, allowed, budget, timeout_ms, solver_factory)
            case = {"id": len(cases), "job": tree["job"], "branch": tree["branch"],
                    "tree": tree["name"], "paths": paths, "allowedNodes": len(allowed)}
            cases.append(case)
            solver.push()
            for path in paths:
                solver.add(z3.Sum([variables[n["id"]] for n in nodes if n.get("path") == path]) >= 1)
            compatible = solver.check()
            if compatible != z3.sat:
                if compatible == z3.unknown:
                    unknown.append({**case, "reason": solver.reason_unknown()})
                else:
                    issues.append({**case, "kind": "path_combination_impossible"})
                solver.pop()  # Still diagnose individual talents without impossible path commitments.
            for target in (n for n in nodes if n["id"] in allowed):
                solver.push()
                solver.add(variables[target["id"]] == target["maxRank"])
                result = solver.check()
                if result == z3.sat:
                    model = solver.model()
                    points = {key: model.eval(value).as_long() for key, value in variables.items()
                              if model.eval(value).as_long() > 0}
                    plans.append({"case": case["id"], "target": target["id"], "rank": target["maxRank"], "points": points})
                elif result == z3.unknown:
                    unknown.append({**case, "target": target["id"], "reason": solver.reason_unknown()})
                else:
                    solver.pop()
                    solver.push()
                    solver.add(variables[target["id"]] >= 1)
                    issues.append({**case, "kind": "target_max_rank_unreachable", "target": target["id"],
                                   "name": target["name"], "row": target["row"] + 1,
                                   "requiredPoints": target["requiredPoints"],
                                   "earlierCapacity": sum(n["maxRank"] for n in nodes if n["id"] in allowed and n["row"] < target["row"]),
                                   "firstRankReachable": str(solver.check())})
                solver.pop()
    summary = {"status": "failed" if issues or unknown else "passed", "solver": z3.get_version_string(),
               "budget": budget, "classes": len(catalog["classes"]), "trees": len(catalog["trees"]),
               "nodes": len(catalog["nodes"]), "configurations": len(cases),
               "targetChecks": sum(c["allowedNodes"] for c in cases), "witnessPlans": len(plans),
               "issues": issues, "unknown": unknown}
    return {"summary": summary, "cases": cases, "plans": plans}


def historical_gate_controls(catalog):
    """Independently restore each old gate, for both jobs and every path choice."""
    controls = []
    for job in ("knight", "crusader"):
        base = [n for n in catalog["nodes"] if n["job"] == job and n["branch"] == 0]
        if not base:
            raise AuditError(f"Missing mounted-tree regression control: {job}")
        for paths in path_cases(base):
            allowed = {n["id"] for n in base if not n.get("path") or n["path"] in paths}
            for row, legacy_gate in ((1, 5), (4, 20)):
                target = next((n for n in base if n["row"] == row and not n.get("path")), None)
                if target is None:
                    raise AuditError(f"Missing historical control target: {job}, row {row + 1}")
                outcomes = []
                for legacy in (False, True):
                    nodes = [{**n, "requiredPoints": legacy_gate if legacy and n["row"] == row else n["requiredPoints"]} for n in base]
                    solver, variables = make_solver(nodes, allowed, 50, 5000)
                    solver.add(variables[target["id"]] >= 1)
                    outcomes.append(str(solver.check()))
                controls.append({"job": job, "paths": list(paths), "row": row + 1,
                                 "current": outcomes[0], "legacy": outcomes[1], "passed": outcomes == ["sat", "unsat"]})
    return controls


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--catalog", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    try:
        catalog = json.loads(args.catalog.read_text(encoding="utf-8"))
        result = solve_catalog(catalog)
        controls = historical_gate_controls(catalog)
        result["summary"]["negativeControls"] = len(controls)
        if not all(c["passed"] for c in controls):
            result["summary"]["status"] = "failed"
            result["summary"]["issues"].append({"kind": "historical_regression_control_failed"})
        (args.output / "model-summary.json").write_text(json.dumps(result["summary"], ensure_ascii=False, indent=2), encoding="utf-8")
        (args.output / "negative-controls.json").write_text(json.dumps(controls, indent=2), encoding="utf-8")
        (args.output / "witness-plans.json").write_text(json.dumps({"cases": result["cases"], "plans": result["plans"]}, separators=(",", ":")), encoding="utf-8")
        summary = result["summary"]
        print(json.dumps({key: value for key, value in summary.items() if key not in ("issues", "unknown")}, ensure_ascii=False))
        for issue in (summary["issues"] + summary["unknown"])[:10]:
            print(json.dumps(issue, ensure_ascii=False), file=sys.stderr)
        return 0 if result["summary"]["status"] == "passed" else 1
    except (AuditError, KeyError, TypeError, ValueError) as error:
        (args.output / "model-summary.json").write_text(json.dumps({"status": "failed", "error": str(error)}), encoding="utf-8")
        print(f"Talent model failed: {error}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
