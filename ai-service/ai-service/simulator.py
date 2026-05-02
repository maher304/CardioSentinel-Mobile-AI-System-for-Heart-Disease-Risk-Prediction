"""
Wearable Device Simulator
=========================
Simulates an IoT wearable sending periodic heart rate, blood pressure,
and ECG-derived readings to the CardioSentinel API.

Usage:
  python simulator.py                    # default: send every 3s
  python simulator.py --interval 1       # send every 1s
  python simulator.py --patient high     # simulate a high-risk patient
  python simulator.py --url http://192.168.1.10:8000  # remote server

This mimics what a real smartwatch/chest strap would do:
  1. Read sensors (HR, BP, ECG)
  2. POST to /api/wearable
  3. Optionally trigger a full prediction via /api/predict
"""

import argparse
import math
import random
import time
import json
from datetime import datetime

try:
    import requests
except ImportError:
    requests = None


# ── Patient Profiles ──
PROFILES = {
    "healthy": {
        "description": "Healthy 35-year-old female, active lifestyle",
        "static": {"age": 35, "sex": 0, "cp": 2, "chol": 180, "fbs": 0, "exang": 0, "ca": 0, "thal": 1},
        "wearable_base": {"thalach": 165, "trestbps": 115, "restecg": 0, "oldpeak": 0.2, "slope": 2},
        "hr_variability": 8,
        "bp_variability": 5,
    },
    "moderate": {
        "description": "55-year-old male, some risk factors",
        "static": {"age": 55, "sex": 1, "cp": 1, "chol": 250, "fbs": 0, "exang": 0, "ca": 1, "thal": 2},
        "wearable_base": {"thalach": 140, "trestbps": 140, "restecg": 1, "oldpeak": 1.5, "slope": 1},
        "hr_variability": 10,
        "bp_variability": 8,
    },
    "high": {
        "description": "68-year-old male, multiple risk factors",
        "static": {"age": 68, "sex": 1, "cp": 0, "chol": 310, "fbs": 1, "exang": 1, "ca": 3, "thal": 3},
        "wearable_base": {"thalach": 110, "trestbps": 165, "restecg": 2, "oldpeak": 3.2, "slope": 0},
        "hr_variability": 15,
        "bp_variability": 12,
    },
}


def simulate_reading(profile: dict, tick: int) -> dict:
    """Generate a simulated wearable reading with realistic variation."""
    base = profile["wearable_base"]
    hr_var = profile["hr_variability"]
    bp_var = profile["bp_variability"]

    # Heart rate: sinusoidal variation + noise (simulates activity cycles)
    hr = base["thalach"] + math.sin(tick * 0.05) * hr_var + random.gauss(0, hr_var * 0.3)
    hr = max(50, min(220, hr))

    # Blood pressure: slower drift + noise
    bp = base["trestbps"] + math.sin(tick * 0.02) * bp_var + random.gauss(0, bp_var * 0.3)
    bp = max(80, min(220, bp))

    # ST depression: slight variation
    oldpeak = base["oldpeak"] + random.gauss(0, 0.1)
    oldpeak = max(0, min(7, oldpeak))

    return {
        "device_id": "sim-wearable-001",
        "thalach": round(hr),
        "trestbps": round(bp),
        "restecg": base["restecg"],
        "oldpeak": round(oldpeak, 1),
        "slope": base["slope"],
    }


def full_prediction_payload(profile: dict, wearable: dict) -> dict:
    """Combine static patient data with wearable readings for full prediction."""
    payload = {**profile["static"]}
    # Map wearable readings into the prediction format
    payload["thalach"] = wearable["thalach"]
    payload["trestbps"] = wearable["trestbps"]
    payload["restecg"] = wearable["restecg"]
    payload["oldpeak"] = wearable["oldpeak"]
    payload["slope"] = wearable["slope"]
    payload["apply_mlkf"] = True
    return payload


def send_http(url: str, endpoint: str, payload: dict) -> dict:
    """Send data via HTTP POST."""
    if requests is None:
        # Fallback to urllib
        import urllib.request
        data = json.dumps(payload).encode('utf-8')
        req = urllib.request.Request(
            f"{url}{endpoint}",
            data=data,
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=5) as resp:
            return json.loads(resp.read().decode())
    else:
        resp = requests.post(f"{url}{endpoint}", json=payload, timeout=5)
        resp.raise_for_status()
        return resp.json()


def main():
    ap = argparse.ArgumentParser(description="CardioSentinel Wearable Device Simulator")
    ap.add_argument("--url", default="http://localhost:8000", help="Server URL")
    ap.add_argument("--interval", type=float, default=3.0, help="Seconds between readings")
    ap.add_argument("--patient", default="moderate", choices=PROFILES.keys(),
                    help="Patient profile: healthy, moderate, high")
    ap.add_argument("--predict", action="store_true",
                    help="Also run full prediction after each wearable update")
    ap.add_argument("--count", type=int, default=0,
                    help="Number of readings to send (0 = infinite)")
    args = ap.parse_args()

    profile = PROFILES[args.patient]
    print(f"\n  CardioSentinel Wearable Simulator")
    print(f"  Patient: {profile['description']}")
    print(f"  Server:  {args.url}")
    print(f"  Interval: {args.interval}s")
    print(f"  Full prediction: {'Yes' if args.predict else 'No (wearable stream only)'}")
    print(f"  Press Ctrl+C to stop\n")
    print(f"  {'#':<5} {'Time':<12} {'HR':>5} {'BP':>5} {'ST':>5} {'Status':<20} {'Risk':<10}")
    print(f"  {'-'*70}")

    tick = 0
    sent = 0
    try:
        while True:
            reading = simulate_reading(profile, tick)
            tick += 1

            try:
                # Send wearable data
                result = send_http(args.url, "/api/wearable", reading)
                status = "OK"

                risk_str = ""
                if args.predict:
                    pred_payload = full_prediction_payload(profile, reading)
                    pred = send_http(args.url, "/api/predict", pred_payload)
                    risk_str = f"{pred['risk_level'].upper()} ({pred['risk_score']*100:.0f}%)"
                    status = pred["prediction_label"]

            except Exception as e:
                status = f"ERR: {str(e)[:30]}"
                risk_str = ""

            now = datetime.now().strftime("%H:%M:%S")
            print(f"  {sent+1:<5} {now:<12} {reading['thalach']:>5} {reading['trestbps']:>5} {reading['oldpeak']:>5} {status:<20} {risk_str:<10}")

            sent += 1
            if args.count > 0 and sent >= args.count:
                break

            time.sleep(args.interval)

    except KeyboardInterrupt:
        print(f"\n\n  Stopped after {sent} readings.\n")


if __name__ == "__main__":
    main()
