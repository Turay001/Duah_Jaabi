# Registration Form QA Report

Date: 2026-12-31
Environment: Live Netlify registration route
URL: https://duahjaabi.netlify.app/register

The live registration flow was tested with fictional data on desktop and mobile.
No account was created, photograph uploaded, or registration submitted.

## Critical Findings

### 1. Chapter loading repeatedly fails

The live form still shows:

> Chapters: Please check your connection and try again.

This prevents selection of a Sierra Leone district and leaves the international chapter
blank. Both domestic and international submissions can therefore be blocked.

Relevant code:

- [member-api.functions.ts](../../src/lib/member-api.functions.ts)
- [register-form.tsx](../../src/components/register-form.tsx)

**Severity:** Critical

### 2. Calling-code dropdown has duplicate dial-code values

Selecting **United Kingdom (+44)** displayed **Guernsey (+44)** as the selected value.

The dropdown uses `dial` as the HTML option value, even though multiple countries share
the same dial code. Countries with repeated codes such as +44 and +1 can therefore select
the wrong country label.

Relevant code:

- [phone-country-field.tsx](../../src/components/phone-country-field.tsx)

**Severity:** High

## High Findings

### 3. Submission asks for verification before validating required declaration fields

With no photograph, terms, privacy, typed signature, or guardian consent:

- Clicking **Submit registration** opened email verification immediately.
- It did not explain that photograph/declaration fields were incomplete.
- Authentication is occurring before final schema and consent validation.

Relevant code:

- [register-form.tsx](../../src/components/register-form.tsx)

**Severity:** High

## Medium Findings

### 4. Optional-step fields accept invalid values

The following values were accepted and advanced to the next step:

- Negative children count: `-1`
- Invalid email: `not-an-email`
- Invalid alternative phone: `123`
- Invalid next-of-kin phone: `123`

The browser `type="email"` and `type="number"` attributes provide some hints, but these
values are not validated by the wizard or persisted-surface validation.

Relevant code:

- [register-form.tsx](../../src/components/register-form.tsx)
- [paper-form-core.ts](../../src/lib/paper-form-core.ts)

**Severity:** Medium

### 5. Navigating forward marks a step as completed

The stepper displays a checkmark for optional steps after the user advances through them,
even if no data was saved or the step was skipped.

**Severity:** Medium

### 6. Submit validation order is not user-focused

For a signed-out user, validation stops at authentication before checking:

- Photograph
- Terms consent
- Privacy consent
- Typed name
- Guardian requirements
- Chapter availability

Users may complete verification and later discover multiple incomplete fields.

**Severity:** Medium

## Positive Results

- All six wizard steps render successfully.
- Step 2–5 navigation works.
- Under-18 handling works: guardian name, phone, and consent fields appear when the date
  of birth makes the applicant a minor.
- Empty primary-phone submission produces an inline error.
- The country search supports 249 countries.
- No horizontal overflow was found at:
  - 375 px mobile width
  - 1280 px desktop width
- The form does not create data or upload photographs without completing authentication.

## Recommended Fix Priority

1. Restore and verify the public chapter fetch/Netlify environment configuration.
2. Make calling-code option values unique, including the country code.
3. Validate photograph and declaration fields before opening authentication.
4. Add optional-field validation for email, children count, phone numbers, and guardian
   details.
5. Distinguish visited, completed, skipped, and invalid steps in the progress stepper.
6. Add automated end-to-end tests covering the complete six-step journey and its validation
   edge cases.

## Engineering Fixes Applied

### Chapter loading

- Added an explicit 8-second timeout around the public chapter server function.
- Changed chapter data fetch failures to produce meaningful errors instead of silently
  returning an empty array.
- Added a 10-second hook-level timeout and stale-request protection.
- Disabled duplicate in-flight retry requests.
- Added meaningful UI states for timeout and chapter-list failure.
- Retry now executes a real `refetch()` instead of repeating the generic message.
- Entered registration state remains mounted in React state while a chapter request is
  retried.

### Validation and authentication

- Added pre-authentication validation for the photograph, terms, privacy, typed signature,
  chapter, primary phone, and guardian fields.
- Optional fields now validate email format, E.164 phone format, and non-negative whole
  children counts.
- Inline field errors are available for children, alternative phone, email, and next-of-kin
  phone fields.
- Submission is guarded against duplicate actions while upload or save work is in progress.

### Country and phone selection

- Phone options now use ISO country codes as select values rather than duplicate dial
  codes.
- Shared calling codes such as +44 and +1 remain represented by distinct country choices.
- National-number state is preserved when a country is changed.

### Wizard progress

- A step that was merely visited is now labeled **Visited** instead of marked complete.
- Submission is still the only operation that marks the post-review registration as complete.

## Actual Verification

- Live HTTP check: the existing live chapter server function returned HTTP 200 but an empty
  chapter response.
- Desktop live route: no horizontal overflow at 1280 px.
- Mobile live route: no horizontal overflow at 375 px.
- Targeted lint: no errors in touched files; one pre-existing React Hook dependency warning
  remains in `register-form.tsx`.
- TypeScript check: passed.
- Unit/integration tests: passed.
- Production build: passed.
- Netlify deployment: not claimed verified until the latest commit is deployed.

## Performance Budget Verification

- `/`: 19.3 KB transferred; LCP below 3 seconds.
- `/register`: 146.3 KB transferred; LCP 302.1 ms in a normal Chromium load.
- `/login`: 133.0 KB transferred; LCP 194 ms in a normal Chromium load.
- `/register` route-specific compressed JS: 16.6 KB.
- Static checks for service worker, PWA precache, web fonts, metadata images, and WebP
  content images passed.

The performance script's proxy now retries temporary `ConnectionRefusedError` responses
while the Nitro SSR process starts, preventing startup-race proxy requests from producing
false budget failures.
