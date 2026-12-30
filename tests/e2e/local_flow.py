"""Real Playwright E2E for Duah Jaabi Milestone 1.

Local mode (default): runs against local Supabase + Mailpit (Docker). No mock harness.
Staging mode (--staging): runs email flow against hosted STAGING Supabase using the
admin generateLink API to obtain email OTP codes (no mail sent, no Docker/Mailpit).
Refuses production via project-ref guard.

Usage:
    python tests/e2e/local_flow.py [--app-url http://127.0.0.1:8080] [--auth-mode email|sms_otp]
    python tests/e2e/local_flow.py --staging --app-url http://127.0.0.1:8080 --auth-mode email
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
import urllib.request
import zlib
from urllib.parse import urlparse
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[2]
SMS_OTP = "123456"
STAGING_MODE = False
DISTRICT_ADMIN_PHONE = "+23276000002"  # seeded, WAU
BO_ADMIN_PHONE = "+23276000004"        # seeded, BO
SUPER_ADMIN_PHONE = "+23276000001"     # seeded
DISTRICT_ADMIN_EMAIL = "districtadmin@example.com"
BO_ADMIN_EMAIL = "boadmin@example.com"
SUPER_ADMIN_EMAIL = "superadmin@example.com"
REGISTER_PHONE = "+23277000001"        # test_otp, unused by seed
WALKIN_PHONE = "+23277000002"          # test_otp, unused by seed
DUP_EMAIL_PHONE = "+23278000001"       # test_otp, unused by seed
KEYBOARD_PHONE = "+23274260405"        # test_otp, unused by seed
LOCKOUT_PHONE = "+23278000001"         # test_otp, unused by seed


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


def local_status() -> dict:
    try:
        out = subprocess.check_output(
            "npx supabase status -o json" if os.name == "nt" else ["npx", "supabase", "status", "-o", "json"],
            text=True,
            cwd=ROOT,
            shell=os.name == "nt",
        )
        return json.loads(out[out.index("{"):])
    except (OSError, subprocess.CalledProcessError, ValueError):
        return {
            "API_URL": os.environ.get("SUPABASE_URL", "http://127.0.0.1:54321"),
            "MAILPIT_URL": os.environ.get("MAILPIT_URL", "http://127.0.0.1:54324"),
        }


def project_ref_from_url(url: str) -> tuple[bool, str | None, str]:
    host = urlparse(url).hostname or ""
    if host in {"127.0.0.1", "localhost", "::1"}:
        return True, None, host
    if host.endswith(".supabase.co"):
        ref = host[: -len(".supabase.co")].lower()
        return False, (ref or None), host
    return False, None, host


def ensure_safe_supabase_target(staging: bool) -> dict:
    url = os.environ.get("SUPABASE_URL", "")
    if not url:
        raise SystemExit("SUPABASE_URL is required.")
    is_local, ref, host = project_ref_from_url(url)
    if is_local:
        if staging:
            raise SystemExit("--staging requires a hosted staging SUPABASE_URL (not local).")
        return {"mode": "local", "ref": None, "host": host, "url": url}

    allowed = (os.environ.get("SUPABASE_PROJECT_REF_ALLOWED") or "").strip().lower()
    blocked = (os.environ.get("SUPABASE_PROJECT_REF_PRODUCTION_BLOCKED") or "").strip().lower()
    if not ref:
        raise SystemExit(
            f"Refusing to run: hosted SUPABASE_URL host ({host}) is not a verifiable <ref>.supabase.co URL."
        )
    if blocked and ref == blocked:
        raise SystemExit(f"Refusing to run against the blocked production project ref ({ref}).")
    if not allowed:
        raise SystemExit(
            "Refusing to run against hosted Supabase without SUPABASE_PROJECT_REF_ALLOWED. Set staging values in .env.local."
        )
    if ref != allowed:
        raise SystemExit(
            f"Refusing to run against project ref '{ref}' (does not match SUPABASE_PROJECT_REF_ALLOWED)."
        )
    return {"mode": "staging", "ref": ref, "host": host, "url": url}


def db_container() -> str:
    names = subprocess.check_output(
        ["docker", "ps", "--filter", "name=supabase_db_", "--format", "{{.Names}}"], text=True
    ).strip().splitlines()
    if not names:
        raise SystemExit("Local Supabase database container is not running")
    return names[0]


def psql(sql: str) -> str:
    if STAGING_MODE:
        raise RuntimeError("Direct SQL is unavailable in --staging mode; use admin_rest() helpers.")
    return subprocess.check_output(
        ["docker", "exec", db_container(), "psql", "-U", "postgres", "-d", "postgres", "-tAc", sql],
        text=True,
    ).strip()


def admin_rest(path: str, *, params: dict[str, str] | None = None, prefer: str = "") -> tuple[object, str]:
    url = os.environ["SUPABASE_URL"].rstrip("/") + path
    if params:
        url += "?" + "&".join(f"{k}={v}" for k, v in params.items())
    headers = {
        "apikey": os.environ["SUPABASE_SERVICE_ROLE_KEY"],
        "Authorization": f"Bearer {os.environ['SUPABASE_SERVICE_ROLE_KEY']}",
    }
    if prefer:
        headers["Prefer"] = prefer
    req = urllib.request.Request(url, headers=headers, method="GET")
    with urllib.request.urlopen(req, timeout=30) as res:
        body = res.read().decode("utf-8")
        content_range = res.headers.get("Content-Range", "")
    data = json.loads(body) if body else None
    return data, content_range


def admin_count(table: str, filters: dict[str, str]) -> int:
    if not STAGING_MODE:
        # local: fall back not used
        pass
    params = {"select": "id", **filters}
    _, content_range = admin_rest(f"/rest/v1/{table}", params=params, prefer="count=exact")
    # content-range: 0-0/1 or */0
    if "/" in content_range:
        return int(content_range.rsplit("/", 1)[1])
    return 0


def admin_value(path: str, params: dict[str, str], key: str) -> str:
    data, _ = admin_rest(path, params=params)
    if isinstance(data, list) and data:
        return str((data[0] or {}).get(key, ""))
    if isinstance(data, dict):
        return str(data.get(key, ""))
    return ""


def reset_local_auth_state(status: dict) -> None:
    """Reset local DB and seed so MFA enrolment, throttles and identities are reproducible."""
    cmd = "npx supabase db reset --yes" if os.name == "nt" else ["npx", "supabase", "db", "reset", "--yes"]
    subprocess.run(
        cmd, cwd=ROOT, shell=os.name == "nt", check=True, stdout=subprocess.DEVNULL
    )
    env = os.environ.copy()
    env["SUPABASE_URL"] = status["API_URL"]
    env["SUPABASE_SERVICE_ROLE_KEY"] = status["SERVICE_ROLE_KEY"]
    subprocess.run(
        ["node", "scripts/seed.mjs"], cwd=ROOT, env=env, check=True, stdout=subprocess.DEVNULL
    )


def admin_generate_email_otp(email: str) -> str:
    """Obtain an email OTP via Supabase admin generateLink (no mail sent)."""
    url = os.environ["SUPABASE_URL"].rstrip("/")
    service_key = os.environ["SUPABASE_SERVICE_ROLE_KEY"]
    body = json.dumps({"type": "magiclink", "email": email}).encode("utf-8")
    req = urllib.request.Request(
        f"{url}/auth/v1/admin/generate_link",
        data=body,
        headers={
            "apikey": service_key,
            "Authorization": f"Bearer {service_key}",
            "Content-Type": "application/json",
        },
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=30) as res:
        payload = json.loads(res.read().decode("utf-8"))
    props = payload.get("properties") or {}
    otp = props.get("email_otp")
    if not otp:
        raise AssertionError("admin generateLink did not return properties.email_otp")
    return str(otp)


def mailpit_code(email: str, mailpit_url: str, seen: set[str]) -> str:
    if STAGING_MODE:
        return admin_generate_email_otp(email)
    deadline = time.time() + 25
    while time.time() < deadline:
        try:
            data = json.load(urllib.request.urlopen(f"{mailpit_url}/api/v1/messages", timeout=5))
            messages = data.get("messages", [])
        except Exception:
            messages = []
        for msg in messages:
            mid = msg.get("ID")
            if not mid or mid in seen:
                continue
            tos = [a.get("Address", "").lower() for a in msg.get("To", [])]
            if email.lower() not in tos:
                continue
            seen.add(mid)
            full = json.load(urllib.request.urlopen(f"{mailpit_url}/api/v1/message/{mid}", timeout=5))
            text = full.get("Text") or re.sub("<[^>]+>", " ", full.get("HTML") or "")
            match = re.search(r"\b\d{6}\b", text)
            if match:
                return match.group(0)
        time.sleep(0.4)
    raise AssertionError(f"No 6-digit code found in Mailpit for {email}")


def goto(page, url: str) -> None:
    page.goto(url, wait_until="domcontentloaded", timeout=60000)
    page.wait_for_load_state("networkidle", timeout=60000)


def visible(page, text: str, timeout: int = 30000) -> None:
    expect(page.get_by_text(text, exact=False).first).to_be_visible(timeout=timeout)


def no_overflow(page, label: str) -> None:
    width = page.evaluate("() => document.documentElement.scrollWidth")
    assert width <= 360, f"{label}: horizontal overflow at 360px ({width}px)"


def profile_input(page, field_id: str):
    """Look up a paper-form input by its stable element id."""
    return page.locator(f"#{field_id}")


def open_section(page, section_id: str) -> None:
    bar = page.locator(f'.paper-section[data-section="{section_id}"] .paper-section-bar')
    if bar.get_attribute("aria-expanded") != "true":
        bar.click()


def verify_scope(page):
    region = page.get_by_role(
        "region", name=re.compile("Verify your (email|phone) to save your registration", re.I)
    )
    return region if region.count() else page


DIALS = ("+232", "+44", "+224")


def split_dial(phone: str) -> tuple[str, str]:
    for dial in sorted(DIALS, key=len, reverse=True):
        if phone.startswith(dial):
            return dial, phone[len(dial):]
    raise AssertionError(f"unsupported test phone country code: {phone}")


def fill_phone_input(scope, phone: str) -> None:
    """Use the country-code picker on public registration; plain input on admin login."""
    picker = scope.locator("#verify-phone")
    if picker.count():
        dial, national = split_dial(phone)
        combo = scope.get_by_role("combobox", name=re.compile("Country calling code", re.I))
        combo.select_option(value=dial.lstrip("+"))
        picker.fill(national)
        # Guard against a stale React state race that can prepend the dial to the national field.
        if picker.input_value() != national:
            picker.fill(national)
    else:
        scope.get_by_role("textbox", name=re.compile("Phone number", re.I)).fill(phone)


def fill_global_phone(page, phone: str, *, national_input_id: str = "phone-display") -> None:
    dial, national = split_dial(phone)
    page.get_by_role("combobox", name=re.compile("Country calling code", re.I)).select_option(
        value=dial.lstrip("+")
    )
    profile_input(page, national_input_id).fill(national)


def send_code(page, mode: str, *, email: str = "", phone: str = "", mailpit_url: str = "", seen: set[str] | None = None) -> None:
    scope = verify_scope(page)
    if mode == "email":
        scope.get_by_role("textbox", name=re.compile("Email address", re.I)).fill(email)
    else:
        fill_phone_input(scope, phone)
    scope.get_by_role("button", name=re.compile("Send verification code", re.I)).click()
    code_el = scope.get_by_role("textbox", name=re.compile("Verification code", re.I))
    code_el.wait_for(timeout=30000)
    code = mailpit_code(email, mailpit_url, seen or set()) if mode == "email" else SMS_OTP
    code_el.fill(code)
    button = "Verify code" if mode == "email" else "Verify phone number"
    scope.get_by_role("button", name=re.compile(button, re.I)).click()


def fill_sms_otp(page, phone: str, after_verify=None) -> None:
    scope = verify_scope(page)
    fill_phone_input(scope, phone)
    page.wait_for_timeout(300)
    send = scope.get_by_role("button", name=re.compile("Send verification code", re.I))
    expect(send).to_be_enabled(timeout=10000)
    send.click()
    code = scope.get_by_role("textbox", name=re.compile("Verification code", re.I))
    try:
        code.wait_for(timeout=15000)
    except Exception:
        # Retry once: guard against a rare React state race in the phone picker.
        fill_phone_input(scope, phone)
        page.wait_for_timeout(300)
        send.click()
        try:
            code.wait_for(timeout=15000)
        except Exception:
            print("DEBUG SMS OTP FAIL:", [(i.get_attribute("id"), i.input_value()) for i in scope.locator("input").all()], flush=True)
            print("DEBUG SMS OTP ALERTS:", [a.inner_text() for a in page.locator('[role="alert"]').all()], flush=True)
            raise
    code.fill(SMS_OTP)
    scope.get_by_role("button", name=re.compile("Verify phone number", re.I)).click()
    if after_verify:
        after_verify()


TOTP_SECRETS: dict[str, str] = {}


def enroll_totp(page, account_key: str) -> None:
    page.get_by_role("button", name=re.compile("^Continue$", re.I)).click()
    secret_el = page.locator("code").first
    code_input = page.get_by_role("textbox", name=re.compile("6-digit code", re.I))
    code_input.wait_for(timeout=30000)
    if secret_el.count():
        # Fresh enrolment: remember the secret for later contexts using the same account.
        secret = secret_el.inner_text().strip()
        TOTP_SECRETS[account_key] = secret
    else:
        # Already enrolled: use the verified factor's secret from the first context.
        secret = TOTP_SECRETS[account_key]
    code_input.fill(totp(secret))
    page.get_by_role("button", name=re.compile("^Verify$", re.I)).click()
    visible(page, "Approval queue", timeout=60000)


def login_admin(page, app_url: str, mode: str, *, email: str, phone: str, mailpit_url: str, seen: set[str]) -> None:
    goto(page, f"{app_url}/auth")
    if mode == "email":
        send_code(page, "email", email=email, mailpit_url=mailpit_url, seen=seen)
    else:
        fill_sms_otp(page, phone)
    visible(page, "Your membership status and digital card are below.", timeout=60000)
    goto(page, f"{app_url}/admin")
    gate = page.get_by_text("Second factor required", exact=False)
    queue = page.get_by_text("Approval queue", exact=False)
    try:
        gate.or_(queue).first.wait_for(timeout=60000)
    except Exception:
        raise AssertionError(f"admin gate did not load: {page.locator('body').inner_text()[:800]}")
    if gate.is_visible():
        enroll_totp(page, email or phone)
    else:
        visible(page, "Approval queue", timeout=60000)


def admin_row(page, name: str):
    return page.locator(".admin-row", has_text=name).first


def mark_contact_checked(page, name: str, note: str = "Phone contact confirmed E2E") -> None:
    row = admin_row(page, name)
    row.wait_for(timeout=60000)
    row.locator("label.field input").fill(note)
    row.get_by_role("button", name=re.compile("Mark contact checked", re.I)).click()
    visible(page, "Saved.", timeout=60000)


def run_action(page, name: str, button: str, reason: str) -> None:
    row = admin_row(page, name)
    row.wait_for(timeout=60000)
    row.get_by_role("button", name=re.compile(button, re.I)).click()
    page.locator('section[aria-label="Action"] input').fill(reason)
    page.locator('section[aria-label="Action"]').get_by_role("button", name=re.compile("^Save$", re.I)).click()
    visible(page, "Saved.", timeout=60000)


def reset_password(page, name: str, reason: str, expect_refused: bool = False) -> str:
    row = admin_row(page, name)
    row.wait_for(timeout=60000)
    row.get_by_role("button", name=re.compile("Reset password", re.I)).click()
    dialog = page.locator('section[aria-label="Action"]')
    dialog.locator("input").fill(reason)
    dialog.get_by_role("button", name=re.compile("^Save$", re.I)).click()
    if expect_refused:
        visible(page, "Chapter administrator with second factor required.", timeout=60000)
        assert dialog.locator("code").count() == 0, "refused cross-chapter reset returned a password"
        return ""
    notice = dialog.locator("div.notice", has_text="Temporary password")
    notice.wait_for(timeout=60000)
    return notice.locator("code").inner_text().strip()


def find_server_fn_call(requests: list[tuple[str, str | None, dict[str, str]]], export_name: str):
    """Locate a captured TanStack Start serverFn request for an exported function."""
    for url, post_data, headers in requests:
        m = re.search(r"/_serverFn/([A-Za-z0-9_-]+)", url)
        if not m:
            continue
        seg = m.group(1)
        try:
            decoded = base64.urlsafe_b64decode(seg + "=" * (-len(seg) % 4)).decode("utf-8")
        except Exception:
            continue
        if f'"export":"{export_name}_createServerFn_handler"' in decoded:
            return url, post_data, headers
    raise AssertionError(f"serverFn request for {export_name} not captured")


def focus_by_keyboard(page, predicate: str, max_tabs: int = 40) -> bool:
    for _ in range(max_tabs):
        page.keyboard.press("Tab")
        if page.evaluate(predicate):
            return True
    return False


def main() -> int:
    global STAGING_MODE
    parser = argparse.ArgumentParser()
    parser.add_argument("--app-url", default="http://127.0.0.1:8080")
    parser.add_argument("--auth-mode", choices=["email", "sms_otp"], default=os.environ.get("VITE_AUTH_MODE", "email"))
    parser.add_argument("--staging", action="store_true", help="Run against hosted staging (email mode, admin API OTP, no Docker/Mailpit)")
    args = parser.parse_args()
    app_url = args.app_url.rstrip("/")
    mode = args.auth_mode
    STAGING_MODE = bool(args.staging)
    status = local_status()
    target = ensure_safe_supabase_target(STAGING_MODE)
    mailpit_url = os.environ.get("MAILPIT_URL") or status.get("MAILPIT_URL", "http://127.0.0.1:54324")
    if STAGING_MODE:
        if mode != "email":
            raise SystemExit("Staging E2E supports --auth-mode email only (SMS not verified on staging).")
        print(f"Staging mode: project ref {target['ref']} (guarded). No Docker/Mailpit/db reset.")
    else:
        reset_local_auth_state(status)

    run_id = str(int(time.time()))[-6:]
    register_email = f"aminata-{run_id}@example.test"
    lockout_email = f"lockout-{run_id}@example.test"
    keyboard_email = f"keyboard-{run_id}@example.test"
    walkin_email = f"ibrahim-{run_id}@example.test"
    seen: set[str] = set()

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

        # 1) Register by email code (email mode) or SMS code (sms_otp mode)
        ctx = browser.new_context(viewport=viewport)
        ctx.on("page", lambda pg: pg.on("pageerror", lambda e: errors.append(f"register: {e}")))
        page = ctx.new_page()
        goto(page, f"{app_url}/")
        no_overflow(page, "home")
        goto(page, f"{app_url}/register")
        visible(page, "Tell us a little about yourself", timeout=60000)
        assert page.locator(".register-locale select").count() == 1 and page.locator(".register-locale select").is_visible(), "missing visible language switch on registration"
        # Country of residence is required in step 2 and drives chapter assignment.
        country_select = page.get_by_role("combobox", name=re.compile("Choose your country of residence", re.I))
        expect(country_select.locator('option[value="Sierra Leone"]')).to_be_attached(timeout=30000)
        page.get_by_role("combobox", name=re.compile("Choose your country of residence", re.I)).select_option("Sierra Leone")
        # Form item 10 (phone) remains required even when sign-in used email; E.164 via country picker.
        fill_global_phone(page, REGISTER_PHONE)
        profile_input(page, "phone-display").fill("123")
        visible(page, "Enter a valid phone number with its country code", timeout=30000)
        fill_global_phone(page, REGISTER_PHONE)
        profile_input(page, "full_name").fill("Aminata Kamara")
        page.locator("#sex-Female").check()
        page.locator("#chapter_id").select_option(label="Western Area Urban")
        profile_input(page, "area_zone").fill("Freetown Central")
        profile_input(page, "date_of_birth").fill("1995-06-10")
        page.get_by_role("button", name=re.compile("Save & continue", re.I)).click()
        if mode == "email":
            send_code(page, "email", email=register_email, mailpit_url=mailpit_url, seen=seen)
        else:
            fill_sms_otp(page, REGISTER_PHONE)
        visible(page, "A shared commitment", timeout=60000)
        page.locator('input[type="file"]').set_input_files(member_photo)
        visible(page, "Photograph saved", timeout=60000)
        page.get_by_role("checkbox", name=re.compile("I agree to the", re.I)).check()
        page.get_by_role("checkbox", name=re.compile("I have read and accept", re.I)).check()
        page.get_by_role("textbox", name=re.compile("Type your full name to sign", re.I)).fill("Aminata Kamara")
        page.get_by_role("button", name=re.compile("Submit registration", re.I)).click()
        visible(page, "PENDING REVIEW", timeout=60000)
        passed.append(f"register by {mode} code + required phone + photo -> PENDING REVIEW")

        # 2) Profile sections A-F including encrypted private fields, save + reload
        goto(page, f"{app_url}/profile")
        for section in ("C", "D", "E", "F"):
            open_section(page, section)
        profile_values = {
            "other_names": "Amina K.",
            "birth_town": "Port Loko",
            "birth_district": "Port Loko District",
            "birth_region": "North West",
            "birth_country": "Sierra Leone",
            "nationality": "Sierra Leonean",
            "tribe_clan": "Temne",
            "address_line": "12 Secret Lane, Freetown",
            "alt_phone": "+23278111222",
            "email": "aminata@example.test",
            "occupation": "Trader",
            "workplace": "Amina Market Stall",
            "work_address": "Central Market",
            "skills": "Tailoring, Trading",
            "father_name": "Secret Father",
            "father_origin": "Port Loko",
            "mother_name": "Secret Mother",
            "mother_origin": "Kambia",
            "next_of_kin_name": "Kin Person",
            "next_of_kin_relationship": "Uncle",
            "next_of_kin_phone": "+23278333444",
            "next_of_kin_address": "Private Kin Address",
            "position_held": "Treasurer",
        }
        for field_id, value in profile_values.items():
            profile_input(page, field_id).fill(value)
        page.get_by_role("button", name=re.compile("Save profile", re.I)).click()
        visible(page, "Your profile was saved.", timeout=60000)
        goto(page, f"{app_url}/profile")
        for section in ("C", "D", "E", "F"):
            open_section(page, section)
        for field_id, value in profile_values.items():
            expect(profile_input(page, field_id)).to_have_value(value, timeout=30000)
        no_overflow(page, "profile")
        passed.append("profile A-F saved and reloaded (encrypted private fields restored)")

        # 3) District admin TOTP enrolment and approval
        admin_ctx = browser.new_context(viewport=viewport)
        admin_ctx.on("page", lambda pg: pg.on("pageerror", lambda e: errors.append(f"district admin: {e}")))
        admin = admin_ctx.new_page()
        login_admin(admin, app_url, mode, email=DISTRICT_ADMIN_EMAIL, phone=DISTRICT_ADMIN_PHONE, mailpit_url=mailpit_url, seen=seen)
        passed.append("district admin TOTP enrolment (AAL2)")
        queue = admin.locator("section.panel", has_text="Approval queue")
        queue.get_by_text("Aminata Kamara").wait_for(timeout=60000)
        mark_contact_checked(admin, "Aminata Kamara")
        queue.get_by_role("button", name=re.compile("^Approve$", re.I)).click()
        visible(admin, "Saved.", timeout=60000)
        admin_row(admin, "Aminata Kamara").get_by_text("APPROVED").wait_for(timeout=60000)
        passed.append("district admin contact-checked and approved registration")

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
        assert exported["profile"]["phone"] == REGISTER_PHONE, "required phone was not saved"
        passed.append("digital card + QR + own export with decrypted private fields")
        page.get_by_role("button", name=re.compile("Request deletion$", re.I)).click()
        page.get_by_role("button", name=re.compile("Yes, request deletion", re.I)).click()
        visible(page, "Your deletion request has been sent", timeout=60000)
        passed.append("member requested deletion")

        # 5) Public verification shows allowed fields only; offline shows no stale ACTIVE
        pub_ctx = browser.new_context(viewport=viewport)
        pub_ctx.on("page", lambda pg: pg.on("pageerror", lambda e: errors.append(f"public verify: {e}")))
        pub = pub_ctx.new_page()
        goto(pub, verify_url)
        visible(pub, "ACTIVE MEMBER", timeout=60000)
        visible(pub, "Aminata Kamara", timeout=60000)
        pub_html = pub.content()
        for secret in ["Port Loko", "Temne", REGISTER_PHONE, "Secret Lane", "Secret Father", "private_encrypted"]:
            assert secret not in pub_html, f"private value {secret!r} leaked on public verify page"
        passed.append("public verify ACTIVE + no private fields")
        pub_ctx.set_offline(True)
        pub.evaluate("() => window.dispatchEvent(new Event('offline'))")
        visible(pub, "Verification needs a connection", timeout=60000)
        assert "ACTIVE MEMBER" not in pub.content(), "stale ACTIVE badge shown offline"
        pub_ctx.set_offline(False)
        pub.evaluate("() => window.dispatchEvent(new Event('online'))")
        visible(pub, "ACTIVE MEMBER", timeout=60000)
        passed.append("offline verification hides stale ACTIVE badge")

        # 6) Suspend -> verify SUSPENDED -> reinstate -> verify ACTIVE
        run_action(admin, "Aminata Kamara", "Suspend member", "Temporary suspension for E2E")
        goto(pub, verify_url)
        visible(pub, "MEMBERSHIP SUSPENDED", timeout=60000)
        run_action(admin, "Aminata Kamara", "Reinstate member", "Reinstated for E2E")
        goto(pub, verify_url)
        visible(pub, "ACTIVE MEMBER", timeout=60000)
        passed.append("suspend -> SUSPENDED, reinstate -> ACTIVE on public verify")

        # 7) Walk-in paper form without email, plus duplicate-phone and duplicate-email guards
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
        walkin_temp = admin.locator("div.notice", has_text="Temporary password").locator("code").inner_text().strip()
        assert len(walkin_temp) >= 8, "walk-in temporary password was not shown once"
        assert psql(f"select count(*) from public.profiles where phone='{WALKIN_PHONE}'") == "1"
        passed.append("walk-in without email: paper form + photos + one-time temporary password")

        def fill_walkin_form(phone: str, name: str, form_no: str, email: str = ""):
            admin.locator("label.field", has_text="Phone number").locator("input").fill(phone)
            if email:
                admin.locator("label.field", has_text="Email address (optional)").locator("input").fill(email)
            admin.locator("label.field", has_text="Full name").locator("input").fill(name)
            admin.locator("label.field", has_text="Sex").locator("select").select_option("Male")
            admin.locator("label.field", has_text="District chapter").locator("select").select_option(label="Western Area Urban")
            admin.locator("label.field", has_text="Paper form number").locator("input").fill(form_no)
            admin.locator("label.field", has_text="Passport-style photograph (required)").locator('input[type="file"]').set_input_files(
                write_tmp_photo(f"e2e-wp-{form_no}.png", (60, 70, 130))
            )
            visible(admin, "Photograph ready.", timeout=60000)
            admin.locator("label.field", has_text="Signed paper form photo (required)").locator('input[type="file"]').set_input_files(
                write_tmp_photo(f"e2e-wf-{form_no}.png", (150, 130, 90))
            )
            visible(admin, "Paper form photo ready.", timeout=60000)
            admin.get_by_role("button", name=re.compile("Submit paper form", re.I)).click()

        fill_walkin_form(WALKIN_PHONE, "Duplicate Person", "PF-E2E-DUP")
        visible(admin, "This phone number is already registered", timeout=60000)
        fill_walkin_form(DUP_EMAIL_PHONE, "Duplicate Email Person", "PF-E2E-EMAIL", "aminata@example.test")
        visible(admin, "This email address is already registered", timeout=60000)
        goto(admin, f"{app_url}/admin")
        assert admin.get_by_text("Duplicate Person").count() == 0, "duplicate phone created a second member"
        assert admin.get_by_text("Duplicate Email Person").count() == 0, "duplicate email created a second member"
        passed.append("duplicate phone + duplicate email refused with no new records")

        queue = admin.locator("section.panel", has_text="Approval queue")
        queue.get_by_text("Ibrahim Sesay").wait_for(timeout=60000)
        mark_contact_checked(admin, "Ibrahim Sesay")
        queue.get_by_role("button", name=re.compile("^Approve$", re.I)).click()
        visible(admin, "Saved.", timeout=60000)
        admin_row(admin, "Ibrahim Sesay").get_by_text("APPROVED").wait_for(timeout=60000)
        passed.append("walk-in member contact-checked and approved")

        # 8) Walk-in first sign-in + forced password change (email mode) / OTP sign-in (sms_otp mode)
        walkin_ctx = browser.new_context(viewport=viewport)
        walkin_ctx.on("page", lambda pg: pg.on("pageerror", lambda e: errors.append(f"walk-in member: {e}")))
        walkin = walkin_ctx.new_page()
        goto(walkin, f"{app_url}/auth")
        if mode == "email":
            walkin.get_by_role("button", name=re.compile("I don't have an email address", re.I)).click()
            walkin.get_by_role("textbox", name=re.compile("Phone number", re.I)).fill(WALKIN_PHONE)
            walkin.get_by_role("textbox", name=re.compile("Password", re.I)).fill(walkin_temp)
            walkin.get_by_role("button", name=re.compile("^Sign in$", re.I)).click()
            visible(walkin, "Change your password", timeout=60000)
            walkin.get_by_role("textbox", name=re.compile("New password", re.I)).fill("WalkinFirst123!")
            walkin.get_by_role("textbox", name=re.compile("Confirm password", re.I)).fill("WalkinFirst123!")
            walkin.get_by_role("button", name=re.compile("Save new password", re.I)).click()
            visible(walkin, "Ibrahim Sesay", timeout=60000)
            passed.append("walk-in first sign-in with phone+temp password -> forced change -> dashboard")
        else:
            fill_sms_otp(walkin, WALKIN_PHONE)
            visible(walkin, "Ibrahim Sesay", timeout=60000)
            passed.append("walk-in same-phone OTP sign-in sees own profile")
        goto(walkin, f"{app_url}/dashboard")
        visible(walkin, "ACTIVE", timeout=60000)
        walkin.locator("img[data-verify-url]").wait_for(timeout=60000)
        no_overflow(walkin, "walk-in dashboard")

        # 9) Same-chapter admin password reset shows one-time temp and forces change (email mode)
        if mode == "email":
            admin_requests: list[tuple[str, str | None, dict[str, str]]] = []
            admin.on(
                "request",
                lambda r: admin_requests.append((r.url, r.post_data, r.headers))
                if "/_serverFn/" in r.url
                else None,
            )
            reset_pw = reset_password(admin, "Ibrahim Sesay", "Same-chapter reset E2E")
            assert len(reset_pw) >= 8, "same-chapter reset did not return a temporary password"
            passed.append("same-chapter admin password reset shows one-time temp password")

            # 10) Cross-chapter admin password reset refused at the app serverFn (BO admin -> WAU member)
            bo_ctx = browser.new_context(viewport=viewport)
            bo_ctx.on("page", lambda pg: pg.on("pageerror", lambda e: errors.append(f"BO admin: {e}")))
            bo = bo_ctx.new_page()
            login_admin(bo, app_url, mode, email=BO_ADMIN_EMAIL, phone=BO_ADMIN_PHONE, mailpit_url=mailpit_url, seen=seen)
            # Replay the exact same-chapter reset request using the BO admin's session.
            fn_url, fn_data, fn_headers = find_server_fn_call(admin_requests, "resetMemberPassword")
            bo_token = bo.evaluate("""() => {
                const entry = Object.entries(localStorage).find(([k]) => k.endsWith('auth-token'));
                return entry ? JSON.parse(entry[1]).access_token : '';
            }""")
            assert bo_token, "BO admin access token not found in browser session"
            replay_headers = {
                k: fn_headers[k]
                for k in ("content-type", "accept", "referer", "x-tsr-serverfn")
                if k in fn_headers
            }
            replay_headers["Authorization"] = f"Bearer {bo_token}"
            resp = bo.request.post(fn_url, data=fn_data or "{}", headers=replay_headers)
            body = resp.text()
            assert '"$TSR/Error"' in body and (
                "Member not found." in body
                or "Chapter administrator with second factor required" in body
            ), f"cross-chapter reset was not refused: status={resp.status}, body={body[:300]}"
            assert "tempPassword" not in body, "cross-chapter reset returned a temporary password"
            passed.append("admin password reset refused across chapters (BO admin -> WAU member)")

            reset_ctx = browser.new_context(viewport=viewport)
            reset_page = reset_ctx.new_page()
            goto(reset_page, f"{app_url}/auth")
            reset_page.get_by_role("button", name=re.compile("I don't have an email address", re.I)).click()
            reset_page.get_by_role("textbox", name=re.compile("Phone number", re.I)).fill(WALKIN_PHONE)
            reset_page.get_by_role("textbox", name=re.compile("Password", re.I)).fill(reset_pw)
            reset_page.get_by_role("button", name=re.compile("^Sign in$", re.I)).click()
            visible(reset_page, "Change your password", timeout=60000)
            reset_page.get_by_role("textbox", name=re.compile("New password", re.I)).fill("WalkinSecond123!")
            reset_page.get_by_role("textbox", name=re.compile("Confirm password", re.I)).fill("WalkinSecond123!")
            reset_page.get_by_role("button", name=re.compile("Save new password", re.I)).click()
            visible(reset_page, "Ibrahim Sesay", timeout=60000)
            passed.append("same-chapter admin password reset + forced change")

            # Shadow account can add and verify a real email later.
            goto(reset_page, f"{app_url}/profile")
            visible(reset_page, "Add an email address for code sign-in", timeout=60000)
            reset_page.get_by_placeholder("name@example.com").fill(walkin_email)
            reset_page.get_by_role("button", name=re.compile("Send verification code", re.I)).click()
            code_el = reset_page.get_by_role("textbox", name=re.compile("Verification code", re.I))
            code_el.wait_for(timeout=30000)
            code_el.fill(mailpit_code(walkin_email, mailpit_url, seen))
            reset_page.get_by_role("button", name=re.compile("Verify email", re.I)).click()
            visible(reset_page, "Email verified. You can now sign in with this email address.", timeout=60000)
            passed.append("shadow-email account added and verified a real email")
        else:
            # BO admin cannot see WAU members or reset their passwords.
            bo_ctx = browser.new_context(viewport=viewport)
            bo_ctx.on("page", lambda pg: pg.on("pageerror", lambda e: errors.append(f"BO admin: {e}")))
            bo = bo_ctx.new_page()
            login_admin(bo, app_url, mode, email=BO_ADMIN_EMAIL, phone=BO_ADMIN_PHONE, mailpit_url=mailpit_url, seen=seen)
            assert bo.get_by_text("Ibrahim Sesay").count() == 0, "BO admin saw a WAU member"
            passed.append("chapter-scoped BO admin cannot see WAU member")

        # 11) Duplicate identity on self-registration (one account per email / phone)
        dup_ctx = browser.new_context(viewport=viewport)
        dup_page = dup_ctx.new_page()
        goto(dup_page, f"{app_url}/auth")
        if mode == "email":
            send_code(dup_page, "email", email="member@example.com", mailpit_url=mailpit_url, seen=seen)
            visible(dup_page, "ACTIVE", timeout=60000)
            if not STAGING_MODE:
                assert psql("select count(*) from auth.users where lower(email)='member@example.com'") == "1"
                assert psql("select count(*) from public.profiles where phone='+23276000003'") == "1"
            goto(dup_page, f"{app_url}/dashboard")
            visible(dup_page, "Demo Member", timeout=60000)
            passed.append("duplicate email code signs into existing account (no second profile)")
        else:
            fill_sms_otp(dup_page, "+23276000003")
            visible(dup_page, "ACTIVE", timeout=60000)
            if not STAGING_MODE:
                assert psql("select count(*) from public.profiles where phone='+23276000003'") == "1"
            passed.append("duplicate phone code signs into existing account (no second profile)")

        # 12) Lockout after repeated wrong codes
        lock_ctx = browser.new_context(viewport=viewport)
        lock_page = lock_ctx.new_page()
        goto(lock_page, f"{app_url}/auth")
        submit_label = "Verify code" if mode == "email" else "Verify phone number"
        if mode == "email":
            lock_page.get_by_role("textbox", name=re.compile("Email address", re.I)).fill(lockout_email)
        else:
            # Lockout needs an existing phone identity: sms_otp sign-in does not create users.
            lock_page.get_by_role("textbox", name=re.compile("Phone number", re.I)).fill("+23276000003")
        lock_page.get_by_role("button", name=re.compile("Send verification code", re.I)).click()
        code_el = lock_page.get_by_role("textbox", name=re.compile("Verification code", re.I))
        code_el.wait_for(timeout=30000)
        locked = False
        for _ in range(18):
            code_el.fill("000000")
            lock_page.get_by_role("button", name=re.compile(submit_label, re.I)).click()
            err_el = lock_page.locator(".error-message")
            expect(err_el.first).to_be_visible(timeout=30000)
            text = err_el.first.inner_text()
            if "Too many attempts" in text:
                locked = True
                break
            assert "not correct" in text or "expired" in text, f"unexpected verification error: {text}"
        assert locked, f"{mode} lockout did not trigger after repeated wrong codes"
        passed.append(f"{mode} verification lockout after repeated wrong codes")

        # 13) Keyboard-only sign-in walk-through at 360px
        kb_ctx = browser.new_context(viewport=viewport)
        kb_page = kb_ctx.new_page()
        goto(kb_page, f"{app_url}/auth")
        no_overflow(kb_page, "auth")
        target_input = "el && el.tagName === 'INPUT' && el.type === '" + ("email" if mode == "email" else "tel") + "'"
        assert focus_by_keyboard(kb_page, f"() => {{ const el = document.activeElement; return {target_input}; }}"), "keyboard could not reach sign-in input"
        kb_page.keyboard.type(keyboard_email if mode == "email" else "+23277000001")
        assert focus_by_keyboard(
            kb_page,
            "() => { const el = document.activeElement; return el && el.tagName === 'BUTTON' && el.innerText.includes('Send verification code'); }",
        ), "keyboard could not reach send-code button"
        kb_page.keyboard.press("Enter")
        code_el = kb_page.get_by_role("textbox", name=re.compile("Verification code", re.I))
        code_el.wait_for(timeout=30000)
        code = mailpit_code(keyboard_email, mailpit_url, seen) if mode == "email" else SMS_OTP
        assert focus_by_keyboard(
            kb_page,
            "() => { const el = document.activeElement; return el && el.tagName === 'INPUT' && el.autocomplete === 'one-time-code'; }",
        ), "keyboard could not reach verification code input"
        kb_page.keyboard.type(code)
        submit_label = "Verify code" if mode == "email" else "Verify phone number"
        assert focus_by_keyboard(
            kb_page,
            f"() => {{ const el = document.activeElement; return el && el.tagName === 'BUTTON' && el.innerText.includes('{submit_label}'); }}",
        ), "keyboard could not reach verify button"
        kb_page.keyboard.press("Enter")
        visible(kb_page, "Your membership status and digital card are below.", timeout=60000)
        passed.append("keyboard-only sign-in walk-through at 360px")

        # 13b) Global registration: +44 and +224 -> International (Diaspora), district admin isolation
        if STAGING_MODE:
            intl_id = admin_value('/rest/v1/chapters', {'select': 'id', 'branch_code': 'eq.INT', 'limit': '1'}, 'id')
        else:
            intl_id = psql("select id from public.chapters where branch_code='INT'")
        assert intl_id, "International (Diaspora) chapter missing"
        global_cases = [
            ("Nadia Cameron", "United Kingdom", "+447700900071", "+23277000003", "London Borough", "Greater London"),
            ("Mariama Diallo", "Guinea", "+224601000072", "+23277000004", "Conakry", "Conakry"),
        ]
        for idx, (name, country, phone, otp_phone, dist, region) in enumerate(global_cases):
            g_ctx = browser.new_context(viewport=viewport)
            g_ctx.on("page", lambda pg: pg.on("pageerror", lambda e: errors.append(f"global {country}: {e}")))
            g_page = g_ctx.new_page()
            goto(g_page, f"{app_url}/register")
            g_country = g_page.get_by_role("combobox", name=re.compile("Choose your country of residence", re.I))
            expect(g_country.locator(f'option[value="{country}"]')).to_be_attached(timeout=30000)
            g_country.select_option(country)
            fill_global_phone(g_page, phone)
            profile_input(g_page, "full_name").fill(name)
            g_page.locator("#sex-Female").check()
            expect(profile_input(g_page, "chapter_display")).to_have_value("International (Diaspora)", timeout=30000)
            profile_input(g_page, "residence_district").fill(dist)
            profile_input(g_page, "residence_region").fill(region)
            profile_input(g_page, "area_zone").fill("Central")
            profile_input(g_page, "date_of_birth").fill("1990-02-15")
            g_page.get_by_role("button", name=re.compile("Save & continue", re.I)).click()
            if mode == "email":
                send_code(g_page, "email", email=f"global-{idx}-{run_id}@example.test", mailpit_url=mailpit_url, seen=seen)
            else:
                fill_sms_otp(g_page, otp_phone)
            visible(g_page, "A shared commitment", timeout=60000)
            g_page.locator('input[type="file"]').set_input_files(write_tmp_photo(f"e2e-global-{idx}.png", (10 + idx * 50, 90, 60)))
            visible(g_page, "Photograph saved", timeout=60000)
            g_page.get_by_role("checkbox", name=re.compile("I agree to the", re.I)).check()
            g_page.get_by_role("checkbox", name=re.compile("I have read and accept", re.I)).check()
            g_page.get_by_role("textbox", name=re.compile("Type your full name to sign", re.I)).fill(name)
            g_page.get_by_role("button", name=re.compile("Submit registration", re.I)).click()
            visible(g_page, "PENDING REVIEW", timeout=60000)
            if STAGING_MODE:
                prof = admin_rest('/rest/v1/profiles', params={'select': 'id,chapter_id', 'phone': f'eq.{phone}', 'limit': '1'})[0]
                assert isinstance(prof, list) and prof, f"{label}: profile not found"
                assert str(prof[0].get('chapter_id')) == intl_id, f"{label}: expected INT chapter"
                assert admin_count('profiles', {'phone': f'eq.{phone}'}) == 1
            else:
                branch = psql(f"select c.branch_code from public.profiles p join public.chapters c on c.id=p.chapter_id where p.phone='{phone}'")
                assert branch == "INT", f"{phone} was assigned to chapter {branch!r}, expected INT"
                assert psql(f"select count(*) from public.profiles where phone='{phone}'") == "1"
            g_ctx.close()
        passed.append("+44 and +224 global registrations -> International (Diaspora) chapter with E.164 phones")

        goto(admin, f"{app_url}/admin")
        for _, name, _, _, _, _ in global_cases:
            assert admin.get_by_text(name).count() == 0, f"district admin saw International member {name}"
        passed.append("district admin cannot see International (Diaspora) members")

        # Super admin can approve an International member with the DJ-INT membership ID format.
        intl_ctx = browser.new_context(viewport=viewport)
        intl_ctx.on("page", lambda pg: pg.on("pageerror", lambda e: errors.append(f"INT admin: {e}")))
        intl_admin = intl_ctx.new_page()
        login_admin(intl_admin, app_url, mode, email=SUPER_ADMIN_EMAIL, phone=SUPER_ADMIN_PHONE, mailpit_url=mailpit_url, seen=seen)
        mark_contact_checked(intl_admin, "Nadia Cameron")
        intl_admin.locator(".admin-row", has_text="Nadia Cameron").first.get_by_role("button", name=re.compile("^Approve$", re.I)).click()
        visible(intl_admin, "Saved.", timeout=60000)
        if STAGING_MODE:
            intl_profile = admin_rest('/rest/v1/profiles', params={'select': 'id', 'full_name': 'eq.Nadia Cameron', 'limit': '1'})[0]
            intl_profile_id = str(intl_profile[0]['id']) if isinstance(intl_profile, list) and intl_profile else ''
            intl_id_code = admin_value('/rest/v1/membership_cards', {'select': 'membership_id', 'member_id': f'eq.{intl_profile_id}', 'limit': '1'}, 'membership_id') if intl_profile_id else ''
        else:
            intl_id_code = psql("select c.membership_id from public.membership_cards c join public.profiles p on p.id=c.member_id where p.full_name='Nadia Cameron'")
        assert re.fullmatch(r"DJ-INT-\d{2}-\d{4}", intl_id_code), f"unexpected International membership ID: {intl_id_code!r}"
        intl_ctx.close()
        passed.append(f"International member approval uses DJ-INT- ID format ({intl_id_code})")

        # 14) Revoke card -> public verify REVOKED, then super admin processes deletion
        run_action(admin, "Aminata Kamara", "Revoke card", "Revoked for E2E")
        goto(pub, verify_url)
        visible(pub, "MEMBERSHIP REVOKED", timeout=60000)
        passed.append("revoke -> MEMBERSHIP REVOKED on public verify")

        super_ctx = browser.new_context(viewport=viewport)
        super_ctx.on("page", lambda pg: pg.on("pageerror", lambda e: errors.append(f"super admin: {e}")))
        super_page = super_ctx.new_page()
        login_admin(super_page, app_url, mode, email=SUPER_ADMIN_EMAIL, phone=SUPER_ADMIN_PHONE, mailpit_url=mailpit_url, seen=seen)
        deletion_panel = super_page.locator("section.panel", has_text="Deletion requests")
        deletion_panel.get_by_text(member_id, exact=False).wait_for(timeout=60000)
        deletion_panel.get_by_role("button", name=re.compile("Process deletion", re.I)).click()
        deletion_panel.get_by_role("button", name=re.compile("Yes, delete", re.I)).click()
        visible(deletion_panel, "Saved.", timeout=60000)
        passed.append("super admin processed deletion request")

        assert not errors, "Browser errors: " + "\n".join(errors)
        browser.close()

    print(f"\nREAL LOCAL E2E RESULTS ({mode}, 360px)")
    for line in passed:
        print("  PASS", line)
    print(f"  {len(passed)} passed, 0 failed")
    return 0


if __name__ == "__main__":
    sys.exit(main())
