"""Read-only HTTP smoke; safe to run against a local demo without mutating journal."""

import argparse
import json
import urllib.request

p = argparse.ArgumentParser()
p.add_argument("--url", default="http://127.0.0.1:8000")
args = p.parse_args()
for route in [
    "/health/live",
    "/health/ready",
    "/api/config",
    "/api/stocks/quote/AAPL",
    "/api/stocks/history/AAPL",
    "/api/stocks/indicators/AAPL",
    "/api/sentiment/aggregate/AAPL",
    "/api/predict/AAPL",
]:
    with urllib.request.urlopen(args.url + route, timeout=10) as response:
        data = json.load(response)
        assert response.status == 200 and data is not None
        print(route, "ok")
