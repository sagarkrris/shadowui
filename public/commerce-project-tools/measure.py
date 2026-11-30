#!/usr/bin/env python3
"""Collect a bounded, local Checkout Lab NFR sample with Python 3.9+."""

import argparse
from collections import Counter
from concurrent.futures import FIRST_COMPLETED, ThreadPoolExecutor, wait
import http.client
import json
import math
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid

TERMINAL = frozenset(("CONFIRMED", "CANCELLED"))
PENDING = frozenset(("RESERVING", "PAYING", "COMPENSATING"))


def integer_in_range(minimum, maximum):
    def parse(value):
        number = int(value)
        if not minimum <= number <= maximum:
            raise argparse.ArgumentTypeError(f"expected an integer from {minimum} to {maximum}")
        return number
    return parse


def local_base(value):
    parsed = urllib.parse.urlsplit(value)
    if (parsed.scheme != "http" or parsed.hostname not in ("127.0.0.1", "::1")
            or parsed.username or parsed.password or parsed.path not in ("", "/")
            or parsed.query or parsed.fragment):
        raise argparse.ArgumentTypeError("use a loopback URL such as http://127.0.0.1:8081")
    return value.rstrip("/")


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def request(method, url, timeout):
    client = urllib.request.build_opener(urllib.request.ProxyHandler({}), NoRedirect())
    try:
        with client.open(urllib.request.Request(url, method=method), timeout=timeout) as response:
            payload = response.read(65_537)
            if len(payload) > 65_536:
                raise ValueError("response-too-large")
            return response.status, json.loads(payload)
    except urllib.error.HTTPError as error:
        with error:
            return error.code, None


def checked_status(payload, order_id, decision):
    if not isinstance(payload, dict) or payload.get("orderId") != order_id or payload.get("decision") != decision:
        raise ValueError("unexpected-order")
    status = payload.get("status")
    if not isinstance(status, str) or status not in TERMINAL | PENDING:
        raise ValueError("unknown-order-state")
    return status


def sample(base_url, ordinal, settle_seconds, requester=request):
    order = str(uuid.uuid4())
    decision = "DECLINE" if (ordinal + 1) % 5 == 0 else "APPROVE"
    path = f"{base_url}/orders/{order}"
    start = time.monotonic()
    result = {"decision": decision, "accept_ms": None, "terminal_ms": None}
    try:
        code, payload = requester("PUT", f"{path}?decision={decision}", 3)
        if code not in (200, 202):
            result["outcome"] = f"put-http-{code}"
            return result
        status = checked_status(payload, order, decision)
        if (code == 200) != (status in TERMINAL):
            raise ValueError("put-status-mismatch")
        result["accept_ms"] = (time.monotonic() - start) * 1000
        deadline = start + settle_seconds
        while status not in TERMINAL:
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                result["outcome"] = "settlement-timeout"
                return result
            time.sleep(min(0.2, remaining))
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                result["outcome"] = "settlement-timeout"
                return result
            code, payload = requester("GET", path, min(3, remaining))
            if code != 200:
                result["outcome"] = f"get-http-{code}"
                return result
            status = checked_status(payload, order, decision)
        result["terminal_ms"] = (time.monotonic() - start) * 1000
        result["outcome"] = status
    except (urllib.error.URLError, TimeoutError, OSError, http.client.HTTPException) as error:
        result["outcome"] = type(error).__name__
    except (ValueError, UnicodeError) as error:
        result["outcome"] = "invalid-response"
        result["detail"] = str(error)[:120]
    return result


def percentile_95(values):
    if not values:
        return None
    ordered = sorted(values)
    return round(ordered[math.ceil(0.95 * len(ordered)) - 1], 2)


def summarize(samples, elapsed, target_rate):
    accept = [item["accept_ms"] for item in samples if item["accept_ms"] is not None]
    terminal = [item["terminal_ms"] for item in samples if item["terminal_ms"] is not None]
    return {
        "submitted": len(samples),
        "accepted": len(accept),
        "settled": len(terminal),
        "outcomes": dict(Counter(item["outcome"] for item in samples)),
        "accept_p95_ms": percentile_95(accept),
        "terminal_p95_ms": percentile_95(terminal),
        "target_start_rate_per_second": target_rate,
        "wall_seconds_including_settlement": round(elapsed, 2),
        "poll_interval_ms": 200,
        "scope": "Local synthetic sample. P95 values exclude incomplete samples. Use counts to see failures.",
    }


def run(args):
    pending = set()
    completed = []
    start = time.monotonic()
    next_offer = start
    with ThreadPoolExecutor(max_workers=args.concurrency) as workers:
        for index in range(args.orders):
            if len(pending) == args.concurrency:
                done, pending = wait(pending, return_when=FIRST_COMPLETED)
                completed.extend(future.result() for future in done)
            time.sleep(max(0, next_offer - time.monotonic()))
            pending.add(workers.submit(sample, args.base_url, index, args.settle_seconds))
            next_offer = time.monotonic() + 1 / args.rate
        completed.extend(future.result() for future in pending)
    return summarize(completed, time.monotonic() - start, args.rate)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base-url", type=local_base, default="http://127.0.0.1:8081")
    parser.add_argument("--orders", type=integer_in_range(1, 200), default=8)
    parser.add_argument("--rate", type=integer_in_range(1, 20), default=2)
    parser.add_argument("--concurrency", type=integer_in_range(1, 16), default=4)
    parser.add_argument("--settle-seconds", type=integer_in_range(1, 30), default=10)
    args = parser.parse_args()
    report = run(args)
    print(json.dumps(report, indent=2))
    return 0 if report["settled"] == report["submitted"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
