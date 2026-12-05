import unittest
from unittest.mock import patch

import run_order_gate as gate


class GateTests(unittest.TestCase):
    def test_older_active_workflows_are_waited_for(self):
        runs = [{"id": 10, "status": "in_progress", "path": ".github/workflows/ci.yml"},
                {"id": 12, "status": "in_progress", "path": ".github/workflows/ci.yml"}]
        self.assertEqual(gate.decide(True, 11, runs), "wait")
        self.assertEqual(gate.decide(False, 11, runs), "off")

    def test_queued_gate_does_not_deadlock_newer_run(self):
        runs = [{"id": 10, "status": "queued", "path": ".github/workflows/ci.yml"}]
        jobs = {10: [{"name": "gate / Wait for older runs", "status": "queued"}]}
        self.assertEqual(gate.decide(True, 11, runs, jobs), "go")

    def test_older_run_still_routing_does_not_deadlock_gate(self):
        runs = [{"id": 10, "status": "in_progress", "path": ".github/workflows/ci.yml"}]
        jobs = {10: [{"name": "route / Choose places", "status": "in_progress"}]}
        self.assertEqual(gate.decide(True, 11, runs, jobs), "go")

    def test_unrelated_or_waiting_workflows_do_not_block(self):
        runs = [{"id": 10, "status": "waiting", "path": ".github/workflows/ci.yml"},
                {"id": 9, "status": "in_progress", "path": ".github/workflows/other.yml"}]
        self.assertEqual(gate.decide(True, 11, runs), "go")

    @patch.dict("os.environ", {"GATE_PLACES": "server", "GITHUB_RUN_ID": "11", "GITHUB_REPOSITORY": "owner/repo", "GH_TOKEN": "test"})
    @patch.object(gate.time, "sleep")
    @patch.object(gate, "check_once", side_effect=OSError("unavailable"))
    def test_repeated_api_failure_fails_gate(self, check_once, sleep):
        self.assertEqual(gate.main(), 1)
        self.assertEqual(check_once.call_count, gate.MAX_API_FAILURES)


if __name__ == "__main__":
    unittest.main()
