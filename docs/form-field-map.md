# Form field map: Dua Jaabi Membership Registration Form (2 pages)

Source: the owner's two scanned paper-form pages (page 1 of 2 and page 2 of 2), transcribed by Claude on 2026-12-23. Printed wording is quoted exactly. "Proposed" marks a decision the owner should confirm. Nothing here has been run against code yet.

Printed instruction: "Complete in BLOCK LETTERS. Attach one passport-size photograph."

**Name spelling:** the form prints **"Dua Jaabi"** and "DUA JAABI – MEMBERSHIP FORM". The app and spec use **"Duah Jaabi"**. Owner must confirm the official spelling before launch; do not change anything until confirmed.

## Storage and visibility key
- **Public profile**: plain column on `profiles`. Visible to the member and to admins of the member's chapter. Shown in a directory only if the member opts in.
- **Encrypted**: inside `private_encrypted` (AES-GCM, server-side). Visible only to the member and chapter admins. Never in a directory, export to others, or the public verify page.
- **Consent**: row in `consent_records`.
- **Admin**: entered by staff, not the member.
- Only these block submission: **full name, sex, district/chapter, phone, declaration (with typed name), passport photo**. Everything else is optional.
- The public verify page shows only: name, photo, chapter, category, active/revoked/suspended.

## Header
| Printed label | Field | Type / options | Required | Storage | Registration step |
|---|---|---|---|---|---|
| Form No. | `paper_form_no` | text | Walk-in only | Public profile (admin-entered) | Walk-in |
| Date | `form_date` | date | Walk-in only (paper date) | Consent / profile | Walk-in; online uses the submit date automatically |
| Ordinary / Youth / Women / Elder | `category` | one of: Ordinary, Youth, Women, Elder | Yes (default Ordinary) | Public profile | Step 2 |
| Attach one passport-size photograph | `photo_path` | image, compressed to under 150 KB | Yes (owner decision) | Private storage bucket | Step 2 |

## A. Personal Information
| # | Printed label | Field | Type / options | Required | Storage | Step |
|---|---|---|---|---|---|---|
| 1 | Full Name | `full_name` | text | **Yes** | Public profile | 2 |
| 2 | Other Names / Nickname | `other_names` | text | No | Public profile | Profile |
| 3 | Date of Birth | `date_of_birth` | date | No (needed for under-18 rule) | Public profile | 2 |
| 3 | Age | derived from date of birth | not stored | n/a | n/a | n/a |
| 3 | Sex: Male / Female | `sex` | Male, Female | **Yes** | Public profile | 2 |
| 4 | Place of Birth: Town/Village | `birth_town` | text | No | Encrypted (proposed) | Profile |
| 4 | Place of Birth: District | `birth_district` | text | No | Encrypted (proposed) | Profile |
| 4 | Place of Birth: Region | `birth_region` | text | No | Encrypted (proposed) | Profile |
| 4 | Country | `birth_country` | text | No | Encrypted (proposed) | Profile |
| 5 | Nationality | `nationality` | text | No | Public profile | Profile |
| 5 | Tribe / Clan | `tribe_clan` | text | No | **Encrypted** | Profile |
| 6 | Marital Status | `marital_status` | Single, Married, Divorced, Widowed | No | **Encrypted** | Profile |
| 7 | Name of Spouse (if married) | `spouse_name` | text | No | **Encrypted** | Profile |
| 8 | Number of Children (if any) | `children_count` | whole number | No | **Encrypted** | Profile |

## B. Contact Information
| # | Printed label | Field | Type / options | Required | Storage | Step |
|---|---|---|---|---|---|---|
| 9 | Current Residential Address | `address_line` | text | No | **Encrypted** (proposed) | Profile |
| 9 | Area / Zone | `area_zone` | text | Yes in current app (see notes) | Public profile | 2 |
| 9 | District | `chapter_id` (district chapter) | one of the 16 districts | **Yes** | Public profile | 2 |
| 9 | Region | derived from the chapter's region | not entered | n/a | n/a | n/a |
| 10 | Phone Number (WhatsApp) | `phone` | international format, verified by OTP | **Yes** | Auth + public profile | 1 |
| 11 | Alternative Phone Number | `alt_phone` | phone | No | Public profile, not directory-visible unless `contact_visible` | Profile |
| 12 | Email Address | `email` | email | No | Public profile, not directory-visible unless `contact_visible` | Profile |

## C. Occupation and Education
| # | Printed label | Field | Type / options | Required | Storage | Step |
|---|---|---|---|---|---|---|
| 13 | Current Occupation | `occupation` | text | No | Public profile | Profile |
| 14 | Place of Work / Business Name | `workplace` | text | No | Public profile | Profile |
| 15 | Work Address | `work_address` | text | No | Public profile | Profile |
| 16 | Education | `education_level` | None, Primary, Secondary, Tertiary, Vocational, Islamic / Quranic | No | Public profile | Profile |
| 17 | Skills / Profession / Talent | `skills` | list of text | No | Public profile | Profile |

## D. Family Information
| # | Printed label | Field | Type / options | Required | Storage | Step |
|---|---|---|---|---|---|---|
| 18 | Father's Full Name | `father_name` | text | No | **Encrypted** | Profile |
| 18 | Father's Place of Origin | `father_origin` | text | No | **Encrypted** | Profile |
| 18 | Father: Alive / Deceased | `father_status` | Alive, Deceased | No | **Encrypted** | Profile |
| 19 | Mother's Full Name | `mother_name` | text | No | **Encrypted** | Profile |
| 19 | Mother's Place of Origin | `mother_origin` | text | No | **Encrypted** | Profile |
| 19 | Mother: Alive / Deceased | `mother_status` | Alive, Deceased | No | **Encrypted** | Profile |

## E. Next of Kin
| # | Printed label | Field | Type / options | Required | Storage | Step |
|---|---|---|---|---|---|---|
| 20 | Full Name | `next_of_kin_name` | text | No | **Encrypted** | Profile |
| 21 | Relationship | `next_of_kin_relationship` | text | No | **Encrypted** | Profile |
| 21 | Phone | `next_of_kin_phone` | phone | No | **Encrypted** | Profile |
| 22 | Address | `next_of_kin_address` | text | No | **Encrypted** | Profile |

## F. Membership Information
| # | Printed label | Field | Type / options | Required | Storage | Step |
|---|---|---|---|---|---|---|
| 23 | Area / Branch / Zone | same as `area_zone` and the district chapter above (see notes) | n/a | n/a | n/a | n/a |
| 24 | Position Held (if any) | `position_held` | text | No | Public profile | Profile |
| 25 | Member of another Fula organisation before? | `prior_fula_org` | Yes / No | No | Public profile | Profile |
| 25 | If yes, name | `prior_fula_org_name` | text | No | Public profile | Profile |
| 26 | How did you hear about Duah Jaabi? | `heard_via` | Friend, Family, Social Media, Community Leader, Other | No | Public profile | Profile (admin growth chart uses this) |
| 27 | Area you wish to serve in | `serve_areas` | multiple of: Culture, Youth, Women, Media/PR, Education, Business, Welfare, Security, Other (with text) | No | Public profile | Profile |
| 28 | Languages | `languages` | multiple of: Fulfulde, English, Krio, French, Arabic, Other (with text) | No | Public profile | Profile |
| 29 | Can you read/write Fulfulde? | `reads_fulfulde` | Yes / No | No | Public profile | Profile |

## G. Declaration
Exact printed text, shown unchanged on the registration step (use a translation key; keep the printed English as the source string):

> I declare that the information above is true and correct. I agree to abide by the constitution, rules and regulations of Duah Jaabi, to promote unity, culture and progress, and to pay my dues as required.

(The printed form says "Duah Jaabi" in this sentence but "Dua Jaabi" in the headings. Use whichever spelling the owner confirms.)

| Printed label | Field | Rules | Storage |
|---|---|---|---|
| Name | `typed_name` | must match the full name | Consent record |
| Signature/Thumbprint | typed name online. For walk-ins, the photo of the signed paper form | required to submit | Consent record + private storage (walk-in) |
| Date | recorded automatically at submission (server time). Walk-ins: the paper date | not editable by the member | Consent record |
| Consent toggles | terms, privacy: unticked by default | both required | Consent record (append-only, versioned) |
| Under-18 only (not on the form, added by the owner's spec) | guardian name, phone, consent | required if date of birth is under 18 | Consent record |

## FOR OFFICIAL USE ONLY (admin, never shown on the member form)
| Printed label | Field | Where it lives today |
|---|---|---|
| Received by | `registered_by` (admin id) | `profiles.registered_by`, audit log |
| Date (received) | received date | audit log / `created_at` |
| Membership ID No. | `membership_id` | `membership_cards`, issued by the approve function, format `DJ-<BRANCHCODE>-<YY>-<0001>` |
| Branch Code | chapter `branch_code` | `chapters.branch_code` |
| Registration Fee Paid: Yes, Amount, Receipt No. | fee record | `fee_records` (amount, receipt no., received by) |
| Approved by | approver | audit log, approve function |
| Signature | admin signature | not stored (the audit log is the record) |

## Gaps against the current schema (need a migration plus UI)
No home today for: birth town / district / region / country, nationality, number of children, residential address, alternative phone, email, workplace, work address, father and mother details (name, origin, alive/deceased), next-of-kin relationship and address, position held, prior Fula organisation (yes/no and name), areas to serve, can read/write Fulfulde, and the paper form date for walk-ins. Already covered by the schema: full name, other names, date of birth, sex, category, area/zone, district, phone, occupation, education, skills, languages, heard via, tribe/clan, marital status, spouse, one next-of-kin name and phone. Fields on the form that the app currently offers different options for: Education (app: Primary, Secondary, Vocational, University, Postgraduate vs form: None, Primary, Secondary, Tertiary, Vocational, Islamic / Quranic), How heard (app: Friend or family, Mosque or community event, Social media, Radio, Chapter leader, Other vs form: Friend, Family, Social Media, Community Leader, Other). **Use the form's option lists.**

## Notes and open questions for the owner
1. **"Area / Zone" appears twice** (items 9 and 23). Treat as one field. Item 9 gives the home address area; item 23 is the branch the member joins. Proposed: one `area_zone`, and the district chapter decides the branch.
2. **Area / Zone is required in the current app**, but the form does not mark it required and your spec's blocking list does not include it. Proposed: make it optional.
3. **Encryption of place of birth and residential address** is proposed, because they are personal locations. Tell us if you prefer them visible to chapter admins in the normal member list.
4. **Spelling**: "Dua Jaabi" (form) or "Duah Jaabi" (spec and app)?
5. **Phone**: item 10 says "Phone Number (WhatsApp)". The OTP number is treated as this number. Confirm it is always the WhatsApp number.
6. **Thumbprint**: online members sign by typing their name. Members who cannot write can register through a chapter admin as a walk-in, with a photo of their thumbprinted paper form.
7. **Registration steps**: keep the four steps. Step 2 collects only the blocking fields plus category, date of birth and photo. Sections A–F go in "Complete your profile", grouped under the form's own headings. 