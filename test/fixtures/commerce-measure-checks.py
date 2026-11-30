"""Behavioral cases for the public measurement script."""

import argparse
import runpy
from pathlib import Path
import unittest
import urllib.error
import urllib.parse

script = Path(__file__).resolve().parents[2] / "public" / "commerce-project-tools" / "measure.py"
tool = runpy.run_path(str(script))


def reply(url, status):
    parsed = urllib.parse.urlsplit(url)
    order = parsed.path.rsplit("/", 1)[-1]
    decision = urllib.parse.parse_qs(parsed.query).get("decision", ["APPROVE"])[0]
    return {"orderId": order, "decision": decision, "status": status}


class MeasurementChecks(unittest.TestCase):
    def test_acceptance_and_terminal_latency_are_distinct(self):
        calls = []

        def transport(method, url, timeout):
            calls.append((method, timeout))
            if method == "PUT":
                return 202, reply(url, "RESERVING")
            return 200, reply(url, "CONFIRMED")

        result = tool["sample"]("http://127.0.0.1:8081", 0, 2, transport)
        self.assertEqual(result["outcome"], "CONFIRMED")
        self.assertLess(result["accept_ms"], result["terminal_ms"])
        self.assertEqual([method for method, _ in calls], ["PUT", "GET"])

    def test_cancellation_and_timeout_are_reported_without_losing_the_denominator(self):
        def pending(_method, url, _timeout):
            return 202, reply(url, "PAYING")

        def cancelled(_method, url, _timeout):
            return 200, reply(url, "CANCELLED")

        working = tool["sample"]("http://127.0.0.1:8081", 4, 1, cancelled)
        timeout = tool["sample"]("http://127.0.0.1:8081", 0, 0, pending)
        evidence = tool["summarize"]([working, timeout], 1, 2)
        self.assertEqual(working["decision"], "DECLINE")
        self.assertEqual(evidence["submitted"], 2)
        self.assertEqual(evidence["accepted"], 2)
        self.assertEqual(evidence["settled"], 1)
        self.assertEqual(evidence["outcomes"], {"CANCELLED": 1, "settlement-timeout": 1})
        self.assertIsNotNone(evidence["terminal_p95_ms"])

    def test_success_status_cannot_hide_a_wrong_order_or_an_unusable_response(self):
        def mislabeled(_method, url, _timeout):
            return 202, reply(url, "CONFIRMED")

        def wrong_order(_method, url, _timeout):
            return 200, dict(reply(url, "CONFIRMED"), orderId="a different order")

        def unreachable(_method, _url, _timeout):
            raise urllib.error.URLError("unreachable")

        base = "http://127.0.0.1:8081"
        for transport in (mislabeled, wrong_order):
            result = tool["sample"](base, 0, 2, transport)
            self.assertEqual(result["outcome"], "invalid-response")
            self.assertIsNone(result["accept_ms"])
        self.assertEqual(tool["sample"](base, 0, 2, unreachable)["outcome"], "URLError")

    def test_percentile_and_local_target_constraints(self):
        self.assertEqual(tool["percentile_95"](range(1, 21)), 19)
        self.assertIsNone(tool["percentile_95"]([]))
        self.assertEqual(tool["local_base"]("http://127.0.0.1:8081/"), "http://127.0.0.1:8081")
        for url in ("https://127.0.0.1:8081", "http://example.org:8081", "http://127.0.0.1:8081/subpath"):
            with self.assertRaises(argparse.ArgumentTypeError):
                tool["local_base"](url)


if __name__ == "__main__":
    unittest.main()
