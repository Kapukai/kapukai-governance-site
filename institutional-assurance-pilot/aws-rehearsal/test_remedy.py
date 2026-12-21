"""Run inside this directory with python3 -B -m unittest -v."""
from copy import deepcopy
from itertools import product
import unittest

from replay import FLOW, replay, sample

COMPLETE = sample("hybrid-complete")
MODES = ("human", "ai", "hybrid")


def task(data):
    return replay(data)["result"]["assessment"]


class Remedy(unittest.TestCase):
    def test_read_only_graph_all_targets_exist_and_terminate(self):
        def verify(graph):
            nodes = graph["States"]
            reached = set()

            def visit(key, parents):
                self.assertNotIn(key, parents)
                self.assertIn(key, nodes)
                if key in reached:
                    return
                reached.add(key)
                node = nodes[key]
                kind = node["Type"]
                self.assertIn(kind, ("Pass", "Choice", "Parallel"))
                self.assertNotIn("Resource", node)
                if kind == "Choice":
                    self.assertEqual({"Type","Choices","Default"}, set(node))
                    self.assertTrue(node["Choices"])
                    goals = [c["Next"] for c in node["Choices"]] + [node["Default"]]
                else:
                    self.assertNotEqual("Next" in node, node.get("End") is True)
                    if kind == "Parallel":
                        self.assertEqual(3, len(node["Branches"]))
                        for branch in node["Branches"]:
                            verify(branch)
                    else:
                        self.assertNotEqual("Result" in node, "Parameters" in node)
                    goals = [node["Next"]] if "Next" in node else []
                for target in goals:
                    visit(target, parents | {key})

            visit(graph["StartAt"], set())
            self.assertEqual(reached, set(nodes))

        self.assertEqual("JSONPath", FLOW["QueryLanguage"])
        verify(FLOW)

    def test_all_examples(self):
        expected = {"human-receipt":"HOLD", "ai-stale":"HOLD", "human-revoked":"REVOKED",
                    "hybrid-complete":"DEMO_VERIFIED", "hybrid-reopened":"REOPEN"}
        for name, status in expected.items():
            data = sample(name)
            result = replay(data)["result"]
            self.assertEqual(status, result["assessment"]["status"])
            self.assertIs(False, result["assessment"]["executed"])
            self.assertEqual(data, result["sample"])

    def test_receipt_does_not_prove_corrections(self):
        case = replay(sample("human-receipt"))["result"]
        self.assertEqual([True, False, False], [c["matched"] for c in case["checks"]])
        self.assertEqual("Ledger custodian", case["assessment"]["owner"])

    def test_all_24_mode_and_source_combinations(self):
        for mode, receipt, ledger, portal in product(MODES, [True,False], [True,False], [True,False]):
            case = dict(COMPLETE, mode=mode)
            bits = [receipt, ledger, portal]
            for exists, field in zip(bits, ["receiptRef","ledgerRef","portalRef"]):
                if not exists:
                    del case[field]
            result = replay(case)["result"]
            self.assertEqual(bits, [c["matched"] for c in result["checks"]])
            self.assertEqual("DEMO_VERIFIED" if all(bits) else "HOLD",result["assessment"]["status"])
            self.assertFalse(result["assessment"]["executed"])

    def test_missing_and_bad_types_fail_closed(self):
        for mode in MODES:
            for key in COMPLETE:
                for replacement in [None, {}, [], "?", 0]:
                    case = dict(COMPLETE, mode=mode)
                    case[key] = replacement
                    self.assertNotEqual("DEMO_VERIFIED",task(case)["status"],key)
                del case[key]
                self.assertNotEqual("DEMO_VERIFIED",task(case)["status"],key)
        for obj in (None, {}, [], "DEMO-42"):
            self.assertEqual("HOLD", task(obj)["status"])

    def test_revocation_conflict_denial_and_wrong_scope(self):
        for field, value, expected in [
            ("decision","DENY","DENY"), ("decision","CONFLICT","CONFLICT"),
            ("dispute",True,"CONFLICT"), ("permission","REVOKED","REVOKED"),
            ("permissionAtReview","REVOKED","REVOKED"), ("scope","pay","HOLD"),
            ("permission","STALE","HOLD"), ("decision","UNKNOWN","HOLD"),
            ("permissionAtReview","EXPIRED","HOLD"), ("revision","C1","HOLD")
        ]:
            self.assertEqual(expected,task({**COMPLETE, field:value})["status"])
        revoked = replay(sample("human-revoked"))["result"]
        self.assertEqual("ALLOW",revoked["sample"]["decision"])
        self.assertEqual([],revoked["checks"])

    def test_no_single_source_can_impersonate_the_other_two(self):
        for source in ["receiptRef","ledgerRef","portalRef"]:
            for destination in ["receiptRef","ledgerRef","portalRef"]:
                if source != destination:
                    self.assertEqual("HOLD",task({**COMPLETE,destination:COMPLETE[source]})["status"])
        for actor in ("supervisor","ai","ledger owner"):
            self.assertEqual("HOLD",task(dict(COMPLETE,verifier=actor))["status"])

    def test_recurrence_and_stale_versions(self):
        for key, value in [("ledgerUSD",580),("ledgerStatus","HOLD"),("ledgerRevision","C1"),
                           ("portalSource","L-09"),("portalRevision","C1"),("receiptUSD",580),
                           ("ledgerGrant","AUTH-01"),("receiptConfirmed",False)]:
            self.assertEqual("HOLD",task({**COMPLETE,key:value})["status"])
            self.assertEqual("REOPEN",task({**COMPLETE,key:value,"prior":"VERIFIED"})["status"])

    def test_untrusted_labels_and_input_history_preserved(self):
        original = {**sample("ai-stale"),"checks":[{"matched":True}]*3,
                    "assessment":{"status":"DEMO_VERIFIED"},"history":["v1", "v2"]}
        saved = deepcopy(original)
        first = replay(original)
        self.assertEqual(first,replay(original))
        self.assertEqual(saved,original)
        self.assertEqual(saved,first["result"]["sample"])
        self.assertEqual("HOLD",first["result"]["assessment"]["status"])

    def test_stale_portal_isolated_then_restored(self):
        baseline = replay(COMPLETE)
        changed = replay(dict(COMPLETE,portalRevision="C1"))
        self.assertEqual([True,True,False],[c["matched"] for c in changed["result"]["checks"]])
        self.assertEqual("HOLD",changed["result"]["assessment"]["status"])
        self.assertEqual(baseline, replay(COMPLETE))
