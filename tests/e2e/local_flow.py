"""Real local Playwright E2E for Duah Jaabi Milestone 1.

Runs against a real local Supabase instance and a running app server.
No mock harness. Uses local test OTP codes from supabase/config.toml.

Usage:
    python tests/e2e/local_flow.py [--app-url http://127.0.0.1:8080]
"""
from __future__ import annotations

import argparse
import base64
import hashlib
import hmac
import json
import os
import re
import struct
import subprocess
import sys
import time
import zlib
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[2]
OTP = "123456"
DISTRICT_ADMIN_PHONE = "+23276000002"  # seeded, WAU
SUPER_ADMIN_PHONE = "+23276000001"     # seeded
REGISTER_PHONE = "+23277000001"        # test_otp, unused by seed
WALKIN_PHONE = "+23277000002"          # test_otp, unused by seed


def totp(secret: str, for_time: float | None = None, step: int = 30, digits: int = 6) -> str:
    secret = secret.strip().replace(" ", "").upper()
    padding = "=" * ((8 - len(secret) % 8) % 8)
    key = base64.b32decode(secret + padding, casefold=True)
    counter = int((for_time or time.time()) // step)
    digest = hmac.new(key, struct.pack(">Q", counter), hashlib.sha1).digest()
    offset = digest[-1] & 0x0F
    code = (struct.unpack(">I", digest[offset:offset + 4])[0] & 0x7FFFFFFF) % (10 ** digits)
    return str(code).zfill(digits)


def make_photo_bytes(color: tuple[int, int, int] = (30, 90, 60)) -> bytes:
    # Tiny valid PNG (solid color) generated without Pillow dependency.
    width, height = 64, 64
    raw = b"".join(b"\x00" + bytes(color) * width for _ in range(height))
    def chunk(tag: bytes, data: bytes) -> bytes:
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)
    return (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0))
        + chunk(b"IDAT", zlib.compress(raw, 9))
        + chunk(b"IEND", b"")
    )


def write_tmp_photo(name: str, color: tuple[int, int, int]) -> str:
    path = ROOT / ".output" / name
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(make_photo_bytes(color))
    return str(path)


def find_chromium() -> str:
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
                        candidate = os.path.join(root, folder, rel)
                        if os.path.isfile(candidate):
                            return candidate
    return ""


def ensure_local_supabase() -> None:
    url = os.environ.get("SUPABASE_URL", "")
    if not (url.startswith("http://127.0.0.1") or url.startswith("http://localhost")):
        raise SystemExit(f"SUPABASE_URL must point to local Supabase, got: {url!r}")


def reset_local_mfa_factors() -> None:
    """Make TOTP enrolment reproducible across repeated runs against the same local DB."""
    names = subprocess.check_output(
        ["docker", "ps", "--filter", "name=supabase_db_", "--format", "{{.Names}}"], text=True
    ).strip().splitlines()
    if not names:
        raise SystemExit("Local Supabase database container is not running")
    sql = (
        "delete from auth.mfa_factors where user_id in "
        "(select id from auth.users where phone in ('23276000001','23276000002'));"
    )
    subprocess.run(["docker", "exec", names[0], "psql", "-U", "postgres", "-d", "postgres", "-c", sql], check=True, stdout=subprocess.DEVNULL)


def goto(page, url: str) -> None:
    page.goto(url, wait_until="domcontentloaded", timeout=60000)
    page.wait_for_load_state("networkidle", timeout=60000)


def visible(page, text: str, timeout: int = 30000) -> None:
    expect(page.get_by_text(text, exact=False).first).to_be_visible(timeout=timeout)


def profile_input(page, label: str):
    """Match a profile label exactly (substring matches collide, e.g. Address)."""
    escaped = label.replace('"', '\\"')
    return page.locator(f'//label[contains(@class,"field") and normalize-space(text())="{escaped}"]//input[1]')


def fill_phone_otp(page, phone: str, after_verify=None) -> None:
    page.get_by_role("textbox", name=re.compile("Phone number", re.I)).fill(phone)
    page.get_by_role("button", name=re.compile("Send verification code", re.I)).click()
    code = page.get_by_role("textbox", name=re.compile("Verification code", re.I))
    code.wait_for(timeout=30000)
    code.fill(OTP)
    page.get_by_role("button", name=re.compile("Verify phone number", re.I)).click()
    if after_verify:
        after_verify()


def enroll_totp(page) -> None:
    page.get_by_role("button", name=re.compile("^Continue$", re.I)).click()
    secret_el = page.locator("code").first
    secret_el.wait_for(timeout=30000)
    secret = secret_el.inner_text().strip()
    page.get_by_role("textbox", name=re.compile("6-digit code", re.I)).fill(totp(secret))
    page.get_by_role("button", name=re.compile("^Verify$", re.I)).click()
    visible(page, "Approval queue", timeout=60000)


def login_admin(page, app_url: str, phone: str) -> None:
    goto(page, f"{app_url}/auth")
    fill_phone_otp(page, phone)
    visible(page, "Welcome", timeout=60000)
    goto(page, f"{app_url}/admin")
    if page.get_by_role("heading", name=re.compile("Second factor required", re.I)).is_visible():
        enroll_totp(page)
    else:
        visible(page, "Approval queue", timeout=60000)


def admin_row(page, name: str):
    return page.locator(".admin-row", has_text=name).first


def run_action(page, name: str, button: str, reason: str) -> None:
    row = admin_row(page, name)
    row.wait_for(timeout=60000)
    row.get_by_role("button", name=re.compile(button, re.I)).click()
    page.locator('section[aria-label="Action"] input').fill(reason)
    page.locator('section[aria-label="Action"]').get_by_role("button", name=re.compile("^Save$", re.I)).click()
    visible(page, "Saved.", timeout=60000)


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--app-url", default="http://127.0.0.1:8080")
    args = parser.parse_args()
    app_url = args.app_url.rstrip("/")
    ensure_local_supabase()
    reset_local_mfa_factors()

    member_photo = write_tmp_photo("e2e-member-photo.png", (20, 80, 50))
    paper_photo = write_tmp_photo("e2e-paper-photo.png", (120, 110, 60))
    walkin_photo = write_tmp_photo("e2e-walkin-photo.png", (40, 60, 120))
    walkin_paper = write_tmp_photo("e2e-walkin-paper.png", (140, 120, 80))

    passed: list[str] = []
    errors: list[str] = []

    with sync_playwright() as p:
        exe = find_chromium()
        browser = p.chromium.launch(headless=True, **({"executable_path": exe} if exe else {}))
        viewport = {"width": 360, "height": 800}

        # 1) Register with photo and submit
        ctx = browser.new_context(viewport=viewport)
        ctx.on("page", lambda pg: pg.on("pageerror", lambda e: errors.append(f"register: {e}")))
        page = ctx.new_page()
        goto(page, f"{app_url}/register")
        fill_phone_otp(page, REGISTER_PHONE)
        visible(page, "Tell us a little about yourself", timeout=60000)
        page.get_by_role("textbox", name=re.compile("Full name", re.I)).fill("Aminata Kamara")
        page.locator('label:has-text("Sex") select').select_option("Female")
        page.locator('label:has-text("Membership category") select').select_option("Ordinary")
        page.locator('label:has-text("District chapter") select').select_option(label="Western Area Urban")
        page.get_by_role("textbox", name=re.compile("Area . zone", re.I)).fill("Freetown Central")
        page.locator('input[type="date"]').first.fill("1995-06-10")
        page.locator('input[type="file"]').set_input_files(member_photo)
        visible(page, "Photograph saved", timeout=60000)
        page.get_by_role("button", name=re.compile("Save & continue", re.I)).click()
        visible(page, "A shared commitment", timeout=60000)
        page.get_by_role("checkbox", name=re.compile("I agree to the", re.I)).check()
        page.get_by_role("checkbox", name=re.compile("I have read and accept", re.I)).check()
        page.get_by_role("textbox", name=re.compile("Type your full name to sign", re.I)).fill("Aminata Kamara")
        page.get_by_role("button", name=re.compile("Submit registration", re.I)).click()
        visible(page, "PENDING REVIEW", timeout=60000)
        passed.append("register with photo + submit -> PENDING REVIEW")

        # 2) Profile sections A-F including encrypted private fields, save + reload
        goto(page, f"{app_url}/profile")
        profile_values = {
            "Other Names / Nickname": "Amina K.",
            "Place of Birth: Town/Village": "Port Loko",
            "Place of Birth: District": "Port Loko District",
            "Place of Birth: Region": "North West",
            "Country": "Sierra Leone",
            "Nationality": "Sierra Leonean",
            "Tribe / Clan": "Temne",
            "Current Residential Address": "12 Secret Lane, Freetown",
            "Alternative Phone Number": "+23278111222",
            "Email Address": "aminata@example.test",
            "Current Occupation": "Trader",
            "Place of Work / Business Name": "Amina Market Stall",
            "Work Address": "Central Market",
            "Skills / Profession / Talent (separate with commas)": "Tailoring, Trading",
            "Father's Full Name": "Secret Father",
            "Father's Place of Origin": "Port Loko",
            "Mother's Full Name": "Secret Mother",
            "Mother's Place of Origin": "Kambia",
            "Address": "Private Kin Address",
            "Position Held (if any)": "Treasurer",
        }
        for label, value in profile_values.items():
            profile_input(page, label).fill(value)
        profile_input(page, "Full Name").fill("Kin Person")
        profile_input(page, "Relationship").fill("Uncle")
        profile_input(page, "Phone").fill("+23278333444")
        page.get_by_role("button", name=re.compile("Save profile", re.I)).click()
        page.wait_for_url(re.compile(r".*/dashboard$"), timeout=60000)
        goto(page, f"{app_url}/profile")
        for label, value in profile_values.items():
            expect(profile_input(page, label)).to_have_value(value, timeout=30000)
        expect(profile_input(page, "Full Name")).to_have_value("Kin Person", timeout=30000)
        expect(profile_input(page, "Address")).to_have_value("Private Kin Address", timeout=30000)
        passed.append("profile A-F saved and reloaded (encrypted private fields restored)")

        # 3) District admin TOTP enrolment and approval
        admin_ctx = browser.new_context(viewport=viewport)
        admin_ctx.on("page", lambda pg: pg.on("pageerror", lambda e: errors.append(f"district admin: {e}")))
        admin = admin_ctx.new_page()
        login_admin(admin, app_url, DISTRICT_ADMIN_PHONE)
        passed.append("district admin TOTP enrolment (AAL2)")
        queue = admin.locator("section.panel", has_text="Approval queue")
        queue.get_by_text("Aminata Kamara").wait_for(timeout=60000)
        queue.get_by_role("button", name=re.compile("^Approve$", re.I)).click()
        visible(admin, "Saved.", timeout=60000)
        admin_row(admin, "Aminata Kamara").get_by_text("APPROVED").wait_for(timeout=60000)
        passed.append("district admin approved registration")

        # 4) Member card, QR, own encrypted export, deletion request
        goto(page, f"{app_url}/dashboard")
        visible(page, "ACTIVE", timeout=60000)
        qr = page.locator("img[data-verify-url]")
        qr.wait_for(timeout=60000)
        verify_url = qr.get_attribute("data-verify-url")
        assert verify_url and "/verify/" in verify_url, f"missing verify URL: {verify_url}"
        with page.expect_download(timeout=60000) as dl_info:
            page.get_by_role("button", name=re.compile("Download my data", re.I)).click()
        download = dl_info.value
        export_path = ROOT / ".output" / "e2e-export.json"
        download.save_as(str(export_path))
        exported = json.loads(export_path.read_text(encoding="utf-8"))
        assert "private_encrypted" not in exported["profile"], "ciphertext leaked into own export"
        assert exported["privateFields"]["tribe_clan"] == "Temne", "private field missing from own export"
        assert exported["privateFields"]["birth_town"] == "Port Loko", "private field missing from own export"
        member_id = exported["profile"]["id"]
        passed.append("digital card + QR + own export with decrypted private fields")
        page.get_by_role("button", name=re.compile("Request deletion$", re.I)).click()
        page.get_by_role("button", name=re.compile("Yes, request deletion", re.I)).click()
        visible(page, "Your deletion request has been sent", timeout=60000)
        passed.append("member requested deletion")

        # 5) Public verification shows allowed fields only, never private fields
        pub_ctx = browser.new_context(viewport=viewport)
        pub_ctx.on("page", lambda pg: pg.on("pageerror", lambda e: errors.append(f"public verify: {e}")))
        pub = pub_ctx.new_page()
        goto(pub, verify_url)
        visible(pub, "ACTIVE MEMBER", timeout=60000)
        visible(pub, "Aminata Kamara", timeout=60000)
        pub_html = pub.content()
        for secret in ["Port Loko", "Temne", "+23277000001", "Secret Lane", "Secret Father", "private_encrypted"]:
            assert secret not in pub_html, f"private value {secret!r} leaked on public verify page"
        passed.append("public verify ACTIVE + no private fields")

        # 6) Suspend -> verify SUSPENDED -> reinstate -> verify ACTIVE
        run_action(admin, "Aminata Kamara", "Suspend member", "Temporary suspension for E2E")
        goto(pub, verify_url)
        visible(pub, "MEMBERSHIP SUSPENDED", timeout=60000)
        run_action(admin, "Aminata Kamara", "Reinstate member", "Reinstated for E2E")
        goto(pub, verify_url)
        visible(pub, "ACTIVE MEMBER", timeout=60000)
        passed.append("suspend -> SUSPENDED, reinstate -> ACTIVE on public verify")

        # 7) Walk-in paper form (photo + paper form date) and duplicate-phone guard
        goto(admin, f"{app_url}/admin/walk-in")
        visible(admin, "Walk-in paper-form enrollment", timeout=60000)
        admin.locator("label.field", has_text="Phone number").locator("input").fill(WALKIN_PHONE)
        admin.locator("label.field", has_text="Full name").locator("input").fill("Ibrahim Sesay")
        admin.locator("label.field", has_text="Sex").locator("select").select_option("Male")
        admin.locator("label.field", has_text="District chapter").locator("select").select_option(label="Western Area Urban")
        admin.locator('input[type="date"]').nth(1).fill("2026-12-20")
        admin.locator("label.field", has_text="Paper form number").locator("input").fill("PF-E2E-001")
        admin.locator("label.field", has_text="Passport-style photograph (required)").locator('input[type="file"]').set_input_files(walkin_photo)
        visible(admin, "Photograph ready.", timeout=60000)
        admin.locator("label.field", has_text="Signed paper form photo (required)").locator('input[type="file"]').set_input_files(walkin_paper)
        visible(admin, "Paper form photo ready.", timeout=60000)
        admin.get_by_role("button", name=re.compile("Submit paper form", re.I)).click()
        visible(admin, "Paper form submitted for review.", timeout=60000)
        passed.append("walk-in paper-form enrollment with member + paper photos and form date")

        # duplicate phone attempt must be refused and leave only one record
        admin.locator("label.field", has_text="Phone number").locator("input").fill(WALKIN_PHONE)
        admin.locator("label.field", has_text="Full name").locator("input").fill("Duplicate Person")
        admin.locator("label.field", has_text="Sex").locator("select").select_option("Male")
        admin.locator("label.field", has_text="District chapter").locator("select").select_option(label="Western Area Urban")
        admin.locator("label.field", has_text="Paper form number").locator("input").fill("PF-E2E-DUP")
        admin.locator("label.field", has_text="Passport-style photograph (required)").locator('input[type="file"]').set_input_files(write_tmp_photo("e2e-walkin-photo-dup.png", (60, 70, 130)))
        visible(admin, "Photograph ready.", timeout=60000)
        admin.locator("label.field", has_text="Signed paper form photo (required)").locator('input[type="file"]').set_input_files(write_tmp_photo("e2e-walkin-paper-dup.png", (150, 130, 90)))
        visible(admin, "Paper form photo ready.", timeout=60000)
        admin.get_by_role("button", name=re.compile("Submit paper form", re.I)).click()
        visible(admin, "This phone number is already registered", timeout=60000)
        goto(admin, f"{app_url}/admin")
        assert admin.get_by_text("Duplicate Person").count() == 0, "duplicate phone created a second member"
        passed.append("duplicate phone refused with no new record")

        queue = admin.locator("section.panel", has_text="Approval queue")
        queue.get_by_text("Ibrahim Sesay").wait_for(timeout=60000)
        queue.get_by_role("button", name=re.compile("^Approve$", re.I)).click()
        visible(admin, "Saved.", timeout=60000)
        admin_row(admin, "Ibrahim Sesay").get_by_text("APPROVED").wait_for(timeout=60000)
        passed.append("walk-in member approved")

        # 8) Same-phone OTP sign-in to walk-in member profile and card
        walkin_ctx = browser.new_context(viewport=viewport)
        walkin_ctx.on("page", lambda pg: pg.on("pageerror", lambda e: errors.append(f"walk-in member: {e}")))
        walkin = walkin_ctx.new_page()
        goto(walkin, f"{app_url}/auth")
        fill_phone_otp(walkin, WALKIN_PHONE)
        goto(walkin, f"{app_url}/dashboard")
        visible(walkin, "Ibrahim Sesay", timeout=60000)
        visible(walkin, "ACTIVE", timeout=60000)
        walkin.locator("img[data-verify-url]").wait_for(timeout=60000)
        passed.append("walk-in same-phone OTP sign-in sees own profile and card")

        # 9) Revoke card -> public verify REVOKED
        run_action(admin, "Aminata Kamara", "Revoke card", "Revoked for E2E")
        goto(pub, verify_url)
        visible(pub, "MEMBERSHIP REVOKED", timeout=60000)
        passed.append("revoke -> MEMBERSHIP REVOKED on public verify")

        # 10) Super admin (AAL2) processes deletion request
        super_ctx = browser.new_context(viewport=viewport)
        super_ctx.on("page", lambda pg: pg.on("pageerror", lambda e: errors.append(f"super admin: {e}")))
        super_page = super_ctx.new_page()
        login_admin(super_page, app_url, SUPER_ADMIN_PHONE)
        deletion_panel = super_page.locator("section.panel", has_text="Deletion requests")
        deletion_panel.get_by_text(member_id, exact=False).wait_for(timeout=60000)
        deletion_panel.get_by_role("button", name=re.compile("Process deletion", re.I)).click()
        deletion_panel.get_by_role("button", name=re.compile("Yes, delete", re.I)).click()
        visible(deletion_panel, "Saved.", timeout=60000)
        passed.append("super admin processed deletion request")

        assert not errors, "Browser errors: " + "\n".join(errors)
        browser.close()

    print("\nREAL LOCAL E2E RESULTS")
    for line in passed:
        print("  PASS", line)
    print(f"  {len(passed)} passed, 0 failed")
    return 0


if __name__ == "__main__":
    sys.exit(main())
