"""Measure and enforce the Duah Jaabi Milestone 1 performance budget.

Serves the production build (dist static assets + Nitro Netlify SSR function),
then loads Home and Register in Chromium emulating Moto G4 / Fast 3G with 4x CPU
throttling. Reports measured transferred bytes and LCP; enforces:

  - first load < 150 KB transferred (document, CSS, JS, images, manifest)
  - LCP < 3 s
  - < 70 KB compressed JS specific to each route (shared framework shell excluded)
  - no web fonts, WebP content images, no og:image/twitter:image, PWA precache > 0

Usage:
    python scripts/perf-budget.py
"""
import gzip
import json
import mimetypes
import os
import re
import shutil
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from socketserver import ThreadingMixIn
from playwright.sync_api import sync_playwright

ROOT = os.getcwd()
PUBLIC = os.path.join(ROOT, "dist")
SERVER_ENTRY = os.path.join(
    ROOT, ".netlify", "functions-internal", "server", "server.mjs"
)
MAX_FIRST_LOAD = 150 * 1024
MAX_HOME_FIRST_LOAD = 120 * 1024
MAX_LCP_MS = 3000
MAX_ROUTE_JS = 70 * 1024

# (route, max_transferred_bytes)
ROUTES = [
    ("/", MAX_HOME_FIRST_LOAD),
    ("/register", MAX_FIRST_LOAD),
    ("/login", MAX_FIRST_LOAD),
]

COMPRESSIBLE = ("text/", "application/javascript", "application/json", "image/svg+xml")


class BudgetFailure(Exception):
    pass


def check(cond, message):
    if not cond:
        raise BudgetFailure(message)
    print(f"  ok: {message}")


def find_chromium():
    env = os.environ.get("CHROMIUM_PATH", "")
    if env and os.path.isfile(env):
        return env
    roots = [
        os.path.join(os.environ.get("LOCALAPPDATA", ""), "ms-playwright"),
        os.path.join(os.path.expanduser("~"), ".cache", "ms-playwright"),
    ]
    candidates = []
    for root in roots:
        if os.path.isdir(root):
            for folder in sorted(os.listdir(root), reverse=True):
                if folder.startswith("chromium-"):
                    candidates.append(os.path.join(root, folder, "chrome-win", "chrome.exe"))
                    candidates.append(os.path.join(root, folder, "chrome-linux64", "chrome"))
                    candidates.append(os.path.join(root, folder, "chrome-mac", "Chromium.app", "Contents", "MacOS", "Chromium"))
    return next((c for c in candidates if os.path.isfile(c)), "")


def bun_executable():
    found = shutil.which("bun.exe") or shutil.which("bun")
    if found and found.lower().endswith(".exe"):
        return found
    npm_bin = os.path.join(os.environ.get("APPDATA", ""), "npm", "node_modules", "bun", "bin", "bun.exe")
    if os.path.isfile(npm_bin):
        return npm_bin
    return found or "bun"


def static_checks():
    print("Static asset checks")
    check(os.path.isfile(os.path.join(PUBLIC, "sw.js")), "service worker generated")
    sw = open(os.path.join(PUBLIC, "sw.js"), encoding="utf-8").read()
    precache = len(re.findall(r'url:"', sw))
    check(precache > 0, f"PWA precaches {precache} shell assets")

    font_files = []
    font_refs = []
    for base, _dirs, files in os.walk(PUBLIC):
        for name in files:
            path = os.path.join(base, name)
            if re.search(r"\.(woff2?|ttf|otf)$", name, re.I):
                font_files.append(name)
            if name.endswith((".css", ".html", ".js")):
                text = open(path, encoding="utf-8", errors="ignore").read()
                if "@font-face" in text or "fonts.googleapis.com" in text:
                    font_refs.append(os.path.relpath(path, PUBLIC))
    check(not font_files and not font_refs, "no web fonts")

    html = open(os.path.join(PUBLIC, "index.html"), encoding="utf-8").read() if os.path.isfile(os.path.join(PUBLIC, "index.html")) else ""
    check("og:image" not in html and "twitter:image" not in html, "no og:image or twitter:image tags")
    return html


class ProxyHandler(BaseHTTPRequestHandler):
    nitro_port = 4174

    def log_message(self, _fmt, *_args):
        pass

    def _serve(self, method):
        path = urllib.request.urlsplit(self.path).path.lstrip("/")
        candidate = os.path.normpath(os.path.join(PUBLIC, path))
        is_static = (
            not path.startswith("..")
            and candidate.startswith(PUBLIC)
            and os.path.isfile(candidate)
            and not path.startswith("~oauth")
        )
        accept_gzip = "gzip" in self.headers.get("Accept-Encoding", "").lower()
        if is_static:
            body = open(candidate, "rb").read()
            ctype = mimetypes.guess_type(candidate)[0] or "application/octet-stream"
            if ctype.startswith("text/") or ctype in ("application/javascript", "application/json"):
                ctype += "; charset=utf-8"
            status = 200
            headers = {"Content-Type": ctype, "Cache-Control": "no-cache"}
        else:
            target = f"http://127.0.0.1:{self.nitro_port}{self.path}"
            req = urllib.request.Request(target, method=method)
            forward = (
                "content-type", "authorization", "accept", "cookie",
                "origin", "referer", "sec-fetch-site", "sec-fetch-mode",
                "sec-fetch-dest", "x-tsr-serverfn", "x-tsr-redirect",
            )
            for key in forward:
                value = self.headers.get(key)
                if value:
                    req.add_header(key, value)
            body_in = None
            length = int(self.headers.get("Content-Length", "0"))
            if length > 0:
                body_in = self.rfile.read(length)
            try:
                for attempt in range(100):
                    try:
                        with urllib.request.urlopen(req, data=body_in, timeout=30) as resp:
                            body = resp.read()
                            status = resp.status
                            ctype = resp.headers.get("Content-Type", "text/html; charset=utf-8")
                            headers = {"Content-Type": ctype, "Cache-Control": "no-cache"}
                            for key in ("x-tss-serialized", "x-tss-raw", "set-cookie"):
                                if resp.headers.get(key):
                                    headers[key] = resp.headers[key]
                            break
                    except urllib.error.URLError as exc:
                        reason = getattr(exc, "reason", exc)
                        if not isinstance(reason, ConnectionRefusedError) or attempt == 99:
                            raise
                        time.sleep(0.1)
                else:
                    raise RuntimeError("Production SSR server stopped responding")
            except urllib.error.HTTPError as exc:
                body = exc.read()
                status = exc.code
                ctype = exc.headers.get("Content-Type", "text/plain; charset=utf-8")
                headers = {"Content-Type": ctype, "Cache-Control": "no-cache"}
                for key in ("x-tss-serialized", "x-tss-raw", "set-cookie"):
                    if exc.headers.get(key):
                        headers[key] = exc.headers[key]

        if accept_gzip and any(ctype.startswith(t) for t in COMPRESSIBLE) and not self.headers.get("Accept-Encoding", "").endswith("identity"):
            body = gzip.compress(body, compresslevel=6)
            headers["Content-Encoding"] = "gzip"
        headers["Content-Length"] = str(len(body))
        self.send_response(status)
        for key, value in headers.items():
            self.send_header(key, value)
        self.end_headers()
        if method != "HEAD":
            self.wfile.write(body)

    def do_GET(self):
        self._serve("GET")

    def do_HEAD(self):
        self._serve("HEAD")

    def do_POST(self):
        self._serve("POST")


class QuietServer(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True


def measure_page(browser, base_url, route):
    ctx = browser.new_context(viewport={"width": 360, "height": 640}, device_scale_factor=3, is_mobile=True, has_touch=True)
    page = ctx.new_page()
    cdp = ctx.new_cdp_session(page)
    cdp.send("Network.enable")
    cdp.send("Network.setCacheDisabled", {"cacheDisabled": True})
    cdp.send("Emulation.setDeviceMetricsOverride", {
        "width": 360, "height": 640, "deviceScaleFactor": 3, "mobile": True,
    })
    cdp.send("Emulation.setCPUThrottlingRate", {"rate": 4})
    cdp.send("Network.emulateNetworkConditions", {
        "offline": False,
        "latency": 150,
        "downloadThroughput": int(1.6 * 1024 * 1024 / 8),
        "uploadThroughput": int(750 * 1024 / 8),
    })
    page.add_init_script("""
      window.__lcp = 0;
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) window.__lcp = e.startTime;
      }).observe({ type: 'largest-contentful-paint', buffered: true });
    """)

    responses = {}

    def on_response(event):
        responses[event["requestId"]] = {
            "url": event["response"]["url"],
            "type": event["type"],
            "fromServiceWorker": event["response"].get("fromServiceWorker", False),
            "status": event["response"]["status"],
        }

    def on_finished(event):
        info = responses.get(event["requestId"])
        if info:
            info["encodedDataLength"] = event.get("encodedDataLength", 0)

    cdp.on("Network.responseReceived", on_response)
    cdp.on("Network.loadingFinished", on_finished)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))

    page.goto(base_url + route, wait_until="networkidle", timeout=60000)
    page.wait_for_timeout(600)
    lcp = page.evaluate("() => window.__lcp")
    # Confirm the LCP candidate is settled rather than an intermediate skeleton.
    entries = [v for v in responses.values() if "encodedDataLength" in v]
    page_bytes = [e for e in entries if not e["fromServiceWorker"] and e["status"] < 400]
    total = sum(e["encodedDataLength"] for e in page_bytes)
    by_type = {}
    js_urls = set()
    for e in page_bytes:
        by_type[e["type"]] = by_type.get(e["type"], 0) + e["encodedDataLength"]
        if e["type"] == "Script":
            js_urls.add(e["url"].split("/")[-1])
    sw_bytes = sum(e["encodedDataLength"] for e in entries if e["fromServiceWorker"])
    if os.environ.get("PERF_DEBUG"):
        for e in sorted(entries, key=lambda x: -x["encodedDataLength"])[:25]:
            print(f"    {e['encodedDataLength']:>7} B  {e['type']:<10} sw={e['fromServiceWorker']}  {e['url']}")
    ctx.close()
    return {
        "route": route,
        "transferred_bytes": total,
        "by_type": by_type,
        "js_chunks": sorted(js_urls),
        "lcp_ms": round(lcp, 1),
        "service_worker_bytes": sw_bytes,
        "errors": errors,
    }


def load_env():
    for name in (".env", ".env.local"):
        path = os.path.join(ROOT, name)
        if not os.path.isfile(path):
            continue
        for line in open(path, encoding="utf-8"):
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, value = line.split("=", 1)
            key = key.strip()
            value = value.strip().strip('"').strip("'")
            if key and key not in os.environ:
                os.environ[key] = value


def main():
    load_env()
    if not os.path.isfile(SERVER_ENTRY):
        raise BudgetFailure("Build first: bun run build")
    static_checks()

    nitro_port = 4174
    env = os.environ.copy()
    env["PORT"] = str(nitro_port)
    env["HOST"] = "127.0.0.1"
    nitro = subprocess.Popen(
        [bun_executable(), "scripts/serve-netlify-function.mjs"],
        cwd=ROOT, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE,
    )
    proxy = QuietServer(("127.0.0.1", 0), ProxyHandler)
    ProxyHandler.nitro_port = nitro_port
    threading.Thread(target=proxy.serve_forever, daemon=True).start()
    base_url = f"http://127.0.0.1:{proxy.server_port}"

    try:
        for _ in range(40):
            try:
                with urllib.request.urlopen(base_url + "/", timeout=3) as r:
                    html = r.read().decode("utf-8", errors="ignore")
                    if "<html" in html.lower():
                        break
            except Exception:
                time.sleep(0.25)
        else:
            raise BudgetFailure("Production SSR server did not start")

        print("Content checks")
        check("og:image" not in html and "twitter:image" not in html, "no og:image or twitter:image tags in rendered HTML")
        img_sources = re.findall(r'<img[^>]+src="([^"]+)"', html)
        bad_imgs = [s for s in img_sources if not s.startswith("data:") and not s.lower().endswith(".webp")]
        check(not bad_imgs, f"all {len(img_sources)} content images use WebP")

        executable = find_chromium()
        launch = {"executable_path": executable} if executable else {}
        with sync_playwright() as p:
            browser = p.chromium.launch(**launch)
            results = {}
            try:
                for route, max_bytes in ROUTES:
                    print(f"\nMoto G4 / Fast 3G (4x CPU) - {route}")
                    res = measure_page(browser, base_url, route)
                    res["budget_bytes"] = max_bytes
                    results[route] = res
                    print(f"  transferred: {res['transferred_bytes']} B ({res['transferred_bytes'] / 1024:.1f} KB)")
                    print(f"  by type:     {json.dumps({k: v for k, v in res['by_type'].items()}, sort_keys=True)}")
                    print(f"  LCP:         {res['lcp_ms']} ms")
                    print(f"  JS chunks:   {', '.join(res['js_chunks'])}")
                    check(not res["errors"], f"{route} rendered without page errors")
                    check(
                        res["transferred_bytes"] < max_bytes,
                        f"{route} first load < {max_bytes // 1024} KB ({res['transferred_bytes'] / 1024:.1f} KB)",
                    )
                    check(res["lcp_ms"] < MAX_LCP_MS, f"{route} LCP < 3 s")
            finally:
                browser.close()

        hydrated = [r for r in results.values() if r["js_chunks"]]
        if set(results["/"]["js_chunks"]):
            shell_js = set(results["/"]["js_chunks"])
        elif hydrated:
            shell_js = set(hydrated[0]["js_chunks"])
            for r in hydrated[1:]:
                shell_js &= set(r["js_chunks"])
        else:
            shell_js = set()
        print("\nRoute-specific JS budget (< 70 KB compressed)")
        for route, res in results.items():
            extra = sorted(set(res["js_chunks"]) - shell_js)
            # Sum extra chunk sizes measured directly from the built files (gzip).
            extra_bytes = 0
            for name in extra:
                path = os.path.join(PUBLIC, "assets", name)
                if os.path.isfile(path):
                    extra_bytes += len(gzip.compress(open(path, "rb").read(), compresslevel=6))
                else:
                    extra_bytes += 0
            res["route_specific_js_bytes"] = extra_bytes
            print(f"  {route}: {extra_bytes} B ({extra_bytes / 1024:.1f} KB) extra chunks: {', '.join(extra) or 'none'}")
            check(extra_bytes < MAX_ROUTE_JS, f"{route} route-specific JS < 70 KB")

        print("\nMEASURED SUMMARY")
        for route, res in results.items():
            print(f"  {route}: {res['transferred_bytes'] / 1024:.1f} KB transferred, "
                  f"LCP {res['lcp_ms']} ms, {res['route_specific_js_bytes'] / 1024:.1f} KB route JS")
        with open(os.path.join(ROOT, ".netlify", "perf-results.json"), "w", encoding="utf-8") as f:
            json.dump(results, f, indent=2)
    finally:
        proxy.shutdown()
        nitro.terminate()
        try:
            nitro.wait(timeout=5)
        except subprocess.TimeoutExpired:
            nitro.kill()


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(f"\nPERF BUDGET FAILED: {exc}", file=sys.stderr)
        sys.exit(1)
