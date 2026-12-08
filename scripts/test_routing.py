import importlib.util
import json
import pathlib
import unittest


ROOT = pathlib.Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location("resolve_runner", ROOT / "resolve-runner.py")
router = importlib.util.module_from_spec(spec)
spec.loader.exec_module(router)


def runner(name, labels, busy=False, status="online"):
    return {"name": name, "status": status, "busy": busy,
            "labels": [{"name": label} for label in labels]}


class RoutingTests(unittest.TestCase):
    def setUp(self):
        self.env = {
            "ROUTE_ORDER": "github,server,pc",
            "ROUTE_PLACES_CHECK": "github,server,pc",
            "ROUTE_PLACES_DATABASE": "github,server,pc",
            "ROUTE_PLACES_ANDROID": "",
            "GATE_PLACES": "server",
            "GATE_LABEL": "gate",
            "POOL_LABEL": "pool",
            "PLACE_TAGS": json.dumps({"server": "server", "pc": "pc"}),
            "BUNDLE_PLACES": "all",
        }

    def test_prefers_hosted_and_disables_unneeded_gate(self):
        results = router.choose(self.env, [], True)
        self.assertEqual(results["check"]["place"], "github")
        self.assertEqual(results["android"]["place"], "github")
        self.assertIsNone(results["gate"])

    def test_falls_back_to_first_idle_then_busy_runner(self):
        runners = [runner("server", ["pool", "server", "Linux", "X64"], busy=True),
                   runner("pc", ["pool", "pc", "Linux", "X64"])]
        results = router.choose(self.env, runners, False)
        self.assertEqual(results["check"]["place"], "pc")
        runners[1]["busy"] = True
        self.assertEqual(router.choose(self.env, runners, False)["check"]["place"], "server")

    def test_database_never_uses_windows_runner(self):
        runners = [runner("pc", ["pool", "pc", "Windows", "X64"])]
        results = router.choose(self.env, runners, False)
        self.assertEqual(results["check"]["place"], "pc")
        self.assertIsNone(results["database"])

    def test_gate_requires_separate_linux_runner(self):
        runners = [runner("work", ["pool", "server", "Linux", "X64", "gate"])]
        self.assertIsNone(router.choose(self.env, runners, False)["gate"])
        runners[0]["labels"] = [label for label in runners[0]["labels"] if label["name"] != "gate"]
        runners.append(runner("gate", ["gate", "server", "Linux"]))
        self.assertEqual(router.choose(self.env, runners, False)["gate"]["place"], "server")

    def test_bundle_includes_all_tasks_only_on_linux(self):
        runners = [runner("server", ["pool", "server", "Linux", "X64"])]
        results = router.choose(self.env, runners, False)
        bundles, warnings = router.plan_bundles(self.env, runners, results)
        self.assertEqual(bundles[0]["tasks"], ["api", "mobile", "web", "policy", "security", "database"])
        self.assertFalse(warnings)
        windows = [runner("pc", ["pool", "pc", "Windows", "X64"])]
        bundles, warnings = router.plan_bundles(self.env, windows, router.choose(self.env, windows, False))
        self.assertEqual(bundles, [])
        self.assertTrue(warnings)

    def test_missing_pool_or_required_class_fails_closed(self):
        self.env["POOL_LABEL"] = ""
        runners = [runner("server", ["server", "Linux", "X64"])]
        results = router.choose(self.env, runners, False)
        self.assertIsNone(results["check"])
        self.assertTrue(router.results_missing(self.env, results, "check"))


if __name__ == "__main__":
    unittest.main()
