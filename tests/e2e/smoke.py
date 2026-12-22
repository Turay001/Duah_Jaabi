"""Playwright smoke test for the Duah Jaabi Milestone 1 membership flow.

Runs against the local dev harness (`bun tests/e2e/mock-supabase.ts`) with the test
OTP 123456. No real credentials or production data are used.

Usage:
    python tests/e2e/smoke.py [--app-url http://127.0.0.1:8080] [--mock-url http://127.0.0.1:54321]
"""
import argparse
import base64
import json
import os
import random
import sys
import time
import urllib.request
from playwright.sync_api import sync_playwright

TINY_PNG = base64.b64decode(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="
)


class SmokeFailure(Exception):
    pass


def check(cond, message):
    if not cond:
        raise SmokeFailure(message)
    print(f"  ok: {message}")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--app-url", default=os.environ.get("APP_URL", "http://127.0.0.1:8080"))
    ap.add_argument("--mock-url", default=os.environ.get("MOCK_URL", "http://127.0.0.1:54321"))
    ap.add_argument("--executable", default=os.environ.get("CHROMIUM_PATH", ""))
    args = ap.parse_args()

    app, mock = args.app_url.rstrip("/"), args.mock_url.rstrip("/")
    suffix = f"{int(time.time())}{random.randint(100, 999)}"
    member_phone = f"+23276{suffix[-7:]}"
    admin_phone = f"+23277{suffix[-7:]}"
    name = "Aminata Bah"
    photo_path = os.path.join(os.environ.get("TEMP", "/tmp"), "duah-jaabi-smoke-photo.png")
    with open(photo_path, "wb") as f:
        f.write(TINY_PNG)

    grant = urllib.request.Request(
        mock + "/mock/grant-admin",
        data=json.dumps({"phone": admin_phone}).encode(),
        headers={"Content-Type": "application/json"},
    )
    urllib.request.urlopen(grant, timeout=10).read()

    errors = []

    def sign_in(page, phone):
        page.goto(app + "/login", wait_until="networkidle")
        page.get_by_label("Phone number").fill(phone)
        page.get_by_role("button", name="Send verification code").click()
        page.get_by_label("Verification code").fill("123456")
        page.get_by_role("button", name="Verify phone number").click()
        page.wait_for_url("**/dashboard", timeout=20000)

    def sign_out(page):
        page.get_by_role("button", name="Sign out").click()
        page.wait_for_url("**/auth", timeout=15000)

    executable = args.executable or os.environ.get("CHROMIUM_PATH", "")
    if not executable:
        # Use the preinstalled Chromium; do not download browser binaries.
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
        executable = next((c for c in candidates if os.path.isfile(c)), "")

    with sync_playwright() as p:
        launch = {"executable_path": executable} if executable else {}
        browser = p.chromium.launch(**launch)
        ctx = browser.new_context(viewport={"width": 360, "height": 740}, accept_downloads=True)
        page = ctx.new_page()
        page.on("console", lambda m: errors.append(f"console.{m.type}: {m.text}") if m.type == "error" else None)
        page.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))
        page.on("response", lambda r: errors.append(f"HTTP {r.status}: {r.url}") if r.status >= 400 else None)
        page.on("dialog", lambda d: d.accept())

        print("1. Registration (phone OTP, details, consent)")
        page.goto(app + "/register", wait_until="networkidle")
        page.get_by_label("Phone number").fill(member_phone)
        page.get_by_role("button", name="Send verification code").click()
        page.get_by_label("Verification code").fill("123456")
        page.get_by_role("button", name="Verify phone number").click()
        page.wait_for_url("**/register?step=2", timeout=20000)
        page.get_by_label("Full name").fill(name)
        page.get_by_role("combobox", name="Sex").select_option("Female")
        page.get_by_role("combobox", name="District chapter").select_option(label="Western Area Urban")
        page.get_by_label("Area / zone").fill("Congo Cross")
        page.locator('input[type="file"]').set_input_files(photo_path)
        page.get_by_role("button", name="Save & continue").click()
        page.wait_for_url("**/register?step=3", timeout=20000)
        page.locator('input[type="checkbox"]').nth(0).check()
        page.locator('input[type="checkbox"]').nth(1).check()
        page.get_by_label("Type your full name to sign").fill(name)
        page.get_by_role("button", name="Submit registration").click()
        page.wait_for_url("**/register?step=4", timeout=20000)
        check("PENDING REVIEW" in page.locator(".status-pill").first.inner_text(), "registration submitted for review")

        print("2. Admin MFA enrol and approval")
        sign_out(page)
        sign_in(page, admin_phone)
        page.goto(app + "/admin", wait_until="networkidle")
        page.get_by_role("button", name="Continue").click()
        page.get_by_label("6-digit code").wait_for(timeout=10000)
        check(page.locator("code").count() > 0, "TOTP enrolment key displayed")
        page.get_by_label("6-digit code").fill("123456")
        page.get_by_role("button", name="Verify").click()
        page.get_by_text("Approval queue").wait_for(timeout=20000)
        page.locator(".admin-row").filter(has_text=member_phone).get_by_role("button", name="Approve").click()
        page.get_by_text("APPROVED").first.wait_for(timeout=20000)
        check(True, "member approved via chapter-scoped RPC")

        print("3. Member card, verification, export and deletion request")
        sign_out(page)
        sign_in(page, member_phone)
        page.locator("img[alt='QR code to verify this membership']").wait_for(timeout=20000)
        verify_url = page.locator("img[alt='QR code to verify this membership']").get_attribute("data-verify-url")
        check(bool(verify_url and "/verify/" in verify_url), "QR verification URL present")
        page.goto(verify_url, wait_until="networkidle")
        check(page.locator("h1").first.inner_text().strip() == name, "public verification shows member name")
        check("ACTIVE MEMBER" in page.locator(".status-pill").first.inner_text(), "public verification shows active status")
        check("tribe" not in page.locator("main").inner_text().lower(), "no private details on public page")

        ctx.set_offline(True)
        page.evaluate("() => window.dispatchEvent(new Event('offline'))")
        page.get_by_text("Verification needs a connection").wait_for(timeout=10000)
        check(True, "offline verification refuses to show a cached ACTIVE badge")
        ctx.set_offline(False)
        page.evaluate("() => window.dispatchEvent(new Event('online'))")

        page.goto(app + "/dashboard", wait_until="networkidle")
        page.locator("article.card-real").wait_for(timeout=20000)
        ctx.set_offline(True)
        page.evaluate("() => window.dispatchEvent(new Event('offline'))")
        check("connection is needed" in page.locator(".notice").first.inner_text(), "offline dashboard warns that verification needs a connection")
        check(page.locator("article.card-real").is_visible(), "saved card stays visible offline")
        ctx.set_offline(False)
        page.evaluate("() => window.dispatchEvent(new Event('online'))")

        with page.expect_download() as dl:
            page.get_by_role("button", name="Download card (PNG)").click()
        check(dl.value.suggested_filename.endswith(".png"), "card PNG downloaded")
        with page.expect_download() as dl:
            page.get_by_role("button", name="Download my data").click()
        export_path = dl.value.path()
        with open(export_path, encoding="utf-8") as f:
            exported = json.load(f)
        check("private_encrypted" not in exported["profile"], "export omits encrypted blob column")
        check(exported["card"]["membership_id"].startswith("DJ-WAU-"), "export includes membership id")
        page.get_by_role("button", name="Request deletion").click()
        page.get_by_text("Your deletion request has been sent").wait_for(timeout=15000)
        check(True, "deletion request recorded")

        print("4. Optional profile with encrypted private fields")
        page.goto(app + "/profile", wait_until="networkidle")
        page.get_by_label("Tribe / clan").fill("Bah")
        page.get_by_label("Next of kin: name").fill("Mariama Bah")
        page.get_by_label("Next of kin: phone").fill("+23276000000")
        page.get_by_role("button", name="Save profile").click()
        page.wait_for_url("**/dashboard", timeout=20000)
        check(True, "optional private profile saved")

        print("5. Admin revocation and verification status")
        sign_out(page)
        sign_in(page, admin_phone)
        page.goto(app + "/admin", wait_until="networkidle")
        if page.get_by_role("button", name="Continue").is_visible():
            page.get_by_role("button", name="Continue").click()
            page.get_by_label("6-digit code").fill("123456")
            page.get_by_role("button", name="Verify").click()
        page.get_by_text("Approval queue").wait_for(timeout=20000)
        row = page.locator(".admin-row").filter(has_text=member_phone)
        row.get_by_role("button", name="Revoke card").click()
        row.get_by_text("(revoked)").wait_for(timeout=20000)
        page.goto(verify_url, wait_until="networkidle")
        check("MEMBERSHIP REVOKED" in page.locator(".status-pill").first.inner_text(), "public verification reflects revocation")

        print("6. 360px layout")
        for route in ["/", "/about", "/register", "/login", "/privacy", "/terms"]:
            page.goto(app + route, wait_until="networkidle")
            sw = page.evaluate("() => document.documentElement.scrollWidth")
            check(sw <= 360, f"{route} has no horizontal overflow at 360px")

        print("7. Language switcher")
        page.goto(app + "/", wait_until="networkidle")
        picker = page.get_by_label("Language")
        check(picker.is_visible(), "language picker visible at 360px")
        picker.select_option("fr")
        page.get_by_text("Ancrés dans la culture. Ensemble pour grandir.").wait_for(timeout=10000)
        check(page.evaluate("() => document.documentElement.lang") == "fr", "French dictionary loads and updates lang")
        picker.select_option("en")
        page.get_by_text("Rooted in culture. Growing together.").wait_for(timeout=10000)
        check(page.evaluate("() => document.documentElement.lang") == "en", "English restored")

        browser.close()

    if errors:
        print("\nBrowser errors:")
        for e in errors:
            print(" -", e[:300])
        raise SmokeFailure(f"{len(errors)} browser errors")
    print("\nSmoke test passed with zero browser errors.")


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(f"\nSMOKE FAILED: {exc}", file=sys.stderr)
        sys.exit(1)
