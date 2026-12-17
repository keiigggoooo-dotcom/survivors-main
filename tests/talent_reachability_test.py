import unittest
from unittest.mock import Mock

import z3
from talent_reachability import AuditError, solve_catalog, validate_catalog


def talent(key, row=0, maximum=5, required=0, **extra):
    return {"id": key, "name": key, "job": "fixture", "branch": 0, "row": row,
            "maxRank": maximum, "requiredPoints": required, **extra}


def catalog(*nodes):
    return {"classes": [{"id": "fixture", "rank": 1}],
            "trees": [{"job": "fixture", "branch": 0, "name": "Fixture"}], "nodes": list(nodes)}


class ReachabilityTests(unittest.TestCase):
    def test_empty_catalog_cannot_pass(self):
        with self.assertRaisesRegex(AuditError, "Empty"):
            solve_catalog({"classes": [], "trees": [], "nodes": []})

    def test_duplicate_talents_cannot_silently_overwrite_each_other(self):
        with self.assertRaisesRegex(AuditError, "Duplicate"):
            validate_catalog(catalog(talent("same"), talent("same")))

    def test_missing_prerequisite_is_reported(self):
        with self.assertRaisesRegex(AuditError, "Missing prerequisite"):
            solve_catalog(catalog(talent("child", req="absent")))

    def test_cross_tree_prerequisite_fails_closed(self):
        data = catalog(talent("root"), talent("child", branch=1, req="root"))
        data["trees"].append({"job": "fixture", "branch": 1, "name": "Other"})
        with self.assertRaisesRegex(AuditError, "Cross-tree"):
            solve_catalog(data)

    def test_prerequisite_cycles_are_not_treated_as_satisfiable_plans(self):
        for nodes in [(talent("a", req="a"),), (talent("a", req="b"), talent("b", req="a"))]:
            with self.subTest(nodes=nodes), self.assertRaisesRegex(AuditError, "cycle"):
                solve_catalog(catalog(*nodes))

    def test_parent_must_be_maxed(self):
        result = solve_catalog(catalog(talent("parent", maximum=3), talent("child", maximum=1, req="parent")))
        plan = next(p for p in result["plans"] if p["target"] == "child")
        self.assertEqual(plan["points"]["parent"], 3)

    def test_known_second_row_bug_and_fix(self):
        for gate, expected in [(5, "failed"), (2, "passed")]:
            with self.subTest(gate=gate):
                result = solve_catalog(catalog(talent("first", maximum=2), talent("next", 1, 1, gate)))
                self.assertEqual(result["summary"]["status"], expected)

    def test_known_fifth_row_bug_and_fix(self):
        for gate, expected in [(20, "failed"), (19, "passed")]:
            with self.subTest(gate=gate):
                result = solve_catalog(catalog(talent("r1", 0, 2), talent("r2", 1, 8, 2),
                    talent("r3", 2, 5, 10), talent("r4", 3, 4, 15), talent("r5", 4, 1, gate)))
                self.assertEqual(result["summary"]["status"], expected)

    def test_same_or_later_row_points_do_not_unlock_a_row(self):
        result = solve_catalog(catalog(talent("first", maximum=2), talent("same", 1, 10, 5), talent("later", 2, 20, 0)))
        self.assertTrue(any(i.get("target") == "same" for i in result["summary"]["issues"]))

    def test_exclusive_paths_cannot_be_counted_together(self):
        result = solve_catalog(catalog(talent("a", path="skill.a"), talent("b", path="skill.b"), talent("later", 1, 1, 8)))
        self.assertEqual(result["summary"]["configurations"], 2)
        blocked = [i for i in result["summary"]["issues"] if i.get("target") == "later"]
        self.assertEqual(len(blocked), 2)
        self.assertTrue(all(i["earlierCapacity"] == 5 for i in blocked))

    def test_path_commitments_are_checked_together(self):
        result = solve_catalog(catalog(talent("root", maximum=4),
            talent("a", maximum=1, path="one.a", req="root"),
            talent("b", maximum=1, path="two.b", req="root")), budget=5)
        self.assertTrue(any(i["kind"] == "path_combination_impossible" for i in result["summary"]["issues"]))

    def test_every_target_gets_its_own_plan_instead_of_a_single_greedy_build(self):
        result = solve_catalog(catalog(talent("filler", maximum=49), talent("one", 1, 1, 45), talent("two", 1, 1, 45)))
        self.assertEqual(result["summary"]["status"], "passed")
        self.assertEqual({p["target"] for p in result["plans"]}, {"filler", "one", "two"})
        self.assertTrue(all(sum(p["points"].values()) <= 50 for p in result["plans"]))

    def test_over_budget_target_is_distinguished_from_an_unreachable_first_rank(self):
        result = solve_catalog(catalog(talent("large", maximum=51)))
        issue = next(i for i in result["summary"]["issues"] if i.get("target") == "large")
        self.assertEqual(issue["firstRankReachable"], "sat")
        self.assertEqual(result["summary"]["status"], "failed")

    def test_unknown_solver_results_never_pass(self):
        solver = Mock()
        solver.check.return_value = z3.unknown
        solver.reason_unknown.return_value = "fixture timeout"
        result = solve_catalog(catalog(talent("one")), solver_factory=lambda: solver)
        self.assertEqual(result["summary"]["status"], "failed")
        self.assertTrue(result["summary"]["unknown"])
        solver.model.assert_not_called()


if __name__ == "__main__":
    unittest.main()
