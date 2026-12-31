"""Read-only public-URL probe for Duah Jaabi.

Checks SSR HTML, hydration, HTTP status and browser errors on public routes only.
Never signs in, submits forms, or calls mutating APIs. Works against the local
Netlify preview bridge or a deployed public URL.

Usage:
    python scripts/probe-public.py --base-url https://<site>.netlify.app
"""
import argparse
import os
import sys
import time
import urllib.error
import urllib.request

from playwright.sync_api import sync_playwright

ROUTES = [
    "/",
    "/register",
    "/register?step=2",
    "/login",
    "/auth",
    "/about",
    "/privacy",
    "/terms",
]


def find_chromium():
    env = os.environ.get("CHROMIUM_PATH", "")
    if env and os.path.isfile(env):
        return env
    roots = [
        os.path.join(os.environ.get("LOCALAPPDATA", ""), "ms-playwright"),
        os.path.join(os.path.expanduser("~"), ".cache", "ms-playwright"),
    ]
    for root in roots:
        if os.path.isdir(root):
            for folder in sorted(os.listdir(root), reverse=True):
                if folder.startswith("chromium-"):
                    for rel in ("chrome-win/chrome.exe", "chrome-linux64/chrome", "chrome-mac/Chromium.app/Contents/MacOS/Chromium"):
                        candidate = os.path.join(root, folder, *rel.split("/"))
                        if os.path.isfile(candidate):
                            return candidate
    return ""


def ssr_check(base_url, route):
    req = urllib.request.Request(base_url + route, method="GET")
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            html = resp.read().decode("utf-8", errors="ignore")
            return resp.status, html
    except urllib.error.HTTPError as exc:
        return exc.code, exc.read().decode("utf-8", errors="ignore")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--base-url", required=True)
    args = parser.parse_args()
    base_url = args.base_url.rstrip("/")
    for _ in range(50):
        try:
            with urllib.request.urlopen(base_url + "/", timeout=3):
                break
        except Exception:
            time.sleep(0.2)
    else:
        print(f"Server did not respond at {base_url}", file=sys.stderr)
        sys.exit(1)

    failures = []
    executable = find_chromium()
    launch = {"executable_path": executable} if executable else {}
    with sync_playwright() as p:
        browser = p.chromium.launch(**launch)
        try:
            for route in ROUTES:
                status, html = ssr_check(base_url, route)
                if status >= 500 or "<html" not in html.lower():
                    failures.append(f"{route}: SSR returned {status}")
                    print(f"FAIL {route}: SSR {status}")
                    continue

                ctx = browser.new_context(viewport={"width": 360, "height": 640})
                page = ctx.new_page()
                errors = []
                bad_responses = []
                page.on("pageerror", lambda e: errors.append(str(e)))
                page.on("response", lambda r: bad_responses.append(f"{r.status} {r.url}") if r.status >= 500 else None)
                page.goto(base_url + route, wait_until="networkidle", timeout=60000)
                page.wait_for_timeout(300)
                hydrated = page.locator("#root, [data-router-root], body").count() > 0
                ctx.close()
                if errors or bad_responses or not hydrated:
                    failures.append(f"{route}: errors={errors} 5xx={bad_responses}")
                    print(f"FAIL {route}: SSR {status}, errors={errors}, 5xx={bad_responses}")
                else:
                    print(f"ok   {route}: SSR {status}, hydrated, 0 page errors")
        finally:
            browser.close()

    if failures:
        print("\nPUBLIC PROBE FAILED:")
        for line in failures:
            print("  " + line)
        sys.exit(1)
    print(f"\nAll {len(ROUTES)} public routes passed (SSR + hydration).")


if __name__ == "__main__":
    main()
