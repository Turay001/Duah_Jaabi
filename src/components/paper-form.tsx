import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { Printer, Check, Loader2 } from "lucide-react";
import { t } from "@/lib/i18n";
import { ORG_NAME } from "@/lib/config";
import {
  SECTIONS,
  CORE_SECTION_FIELDS,
  SECTION_FIELDS,
  EDUCATION_OPTIONS,
  MARITAL_OPTIONS,
  PRINT_LABELS,
  ENCRYPTED_FIELDS,
  completedSections,
  ageFromDob,
  isMinor,
  type CoreFields,
  type OptionalFields,
  type SectionId,
} from "@/lib/paper-form-core";
import { RadioGroup, SectionCard, SelectField, TextField } from "@/components/paper-form-fields";
import { chapterForCountry } from "@/lib/registration-core";

const LateSectionContent = lazy(() =>
  import("@/components/paper-sections-late").then((m) => ({ default: m.LateSectionContent })),
);
const CountryResidenceField = lazy(() =>
  import("@/components/country-residence-field").then((m) => ({ default: m.CountryResidenceField })),
);
const PhoneCountryField = lazy(() =>
  import("@/components/phone-country-field").then((m) => ({ default: m.PhoneCountryField })),
);

type Props = {
  core: CoreFields;
  optional: OptionalFields;
  phone: string;
  chapters: {
    id: string;
    name: string;
    region?: string | null;
    international?: boolean;
    branch_code?: string;
  }[];
  /** Global public registration / member profile: country picker, calling codes, dynamic chapter. */
  countryPicker?: boolean;
  onCoreChange: (patch: Partial<CoreFields>) => void;
  onOptionalChange: (patch: Partial<OptionalFields>) => void;
  onPhoneChange?: (phone: string) => void;
  onSaveSection?: ((section: SectionId) => Promise<void> | void) | undefined;
  savingSection?: SectionId | null;
  lastSavedSection?: SectionId | null;
  declarationDone?: boolean;
  formNo?: string;
  formDate?: string;
  error?: string;
  printMode?: boolean;
  /** When printing, include encrypted/private fields only for the member's own copy. */
  printOwn?: boolean;
};

export function PaperForm({
  core,
  optional,
  phone,
  chapters,
  onCoreChange,
  onOptionalChange,
  onPhoneChange,
  onSaveSection,
  savingSection = null,
  lastSavedSection = null,
  declarationDone = false,
  formNo,
  formDate,
  error = "",
  printMode = false,
  printOwn = true,
  countryPicker = false,
}: Props) {
  const [open, setOpen] = useState<Set<SectionId>>(new Set(["A", "B"]));
  const [phoneValue, setPhoneValue] = useState(phone);
  const [status, setStatus] = useState("");
  useEffect(() => {
    if (phone) setPhoneValue(phone);
  }, [phone]);
  const timers = useRef<Partial<Record<SectionId, ReturnType<typeof setTimeout>>>>({});
  const dirty = useRef<Set<SectionId>>(new Set());

  const flush = useCallback(
    async (section: SectionId) => {
      const timer = timers.current[section];
      if (timer) clearTimeout(timer);
      delete timers.current[section];
      if (!dirty.current.has(section) || !onSaveSection) return;
      dirty.current.delete(section);
      try {
        await onSaveSection(section);
        setStatus(`${t("Saved section")} ${section}.`);
      } catch {
        dirty.current.add(section);
        setStatus(
          t("Could not save this section. Your entries are still on this device; try again."),
        );
      }
    },
    [onSaveSection],
  );

  useEffect(() => {
    const currentTimers = timers.current;
    return () => {
      for (const id of Object.keys(currentTimers) as SectionId[]) {
        const timer = currentTimers[id];
        if (timer) clearTimeout(timer);
      }
    };
  }, []);

  const markDirty = (section: SectionId) => {
    dirty.current.add(section);
    const timer = timers.current[section];
    if (timer) clearTimeout(timer);
    timers.current[section] = setTimeout(() => void flush(section), 800);
  };

  const setCore = (section: SectionId, patch: Partial<CoreFields>) => {
    onCoreChange(patch);
    markDirty(section);
  };
  const setOptional = (section: SectionId, patch: Partial<OptionalFields>) => {
    onOptionalChange(patch);
    markDirty(section);
  };

  const toggle = (id: SectionId) => {
    if (open.has(id)) {
      void flush(id);
      setOpen((s) => new Set([...s].filter((x) => x !== id)));
    } else {
      setOpen((s) => new Set([...s, id]));
    }
  };

  const completed = completedSections(core, optional, declarationDone);
  const minor = isMinor(core.date_of_birth);
  const chapter = chapters.find((c) => c.id === core.chapter_id);
  const today = formDate || new Date().toISOString().slice(0, 10);

  const header = (
    <header className="paper-header">
      <img
        src="/duah-jaabi-logo.webp"
        alt={ORG_NAME}
        className="paper-logo"
        width={160}
        height={108}
      />
      <h1>{t("Membership Registration Form")}</h1>
      <p className="paper-instruction">
        {t("Complete in BLOCK LETTERS. Attach one passport-size photograph.")}
      </p>
      <div className="paper-top-row">
        <span>
          {t("Form No.")}: <strong>{formNo || t("Assigned when approved")}</strong>
        </span>
        <span>
          {t("Date")}: <strong>{today}</strong> {t("(read-only)")}
        </span>
      </div>
      <fieldset className="field paper-category">
        <legend>
          {t("Category")} <span className="required-tag">(required)</span>
        </legend>
        <div className="option-grid">
          {(["Ordinary", "Youth", "Women", "Elder"] as const).map((cat) => (
            <label className="check-field" key={cat} htmlFor={`category-${cat}`}>
              <input
                id={`category-${cat}`}
                type="radio"
                name="category"
                checked={core.category === cat}
                onChange={() => setCore("A", { category: cat })}
              />
              <span>{t(cat)}</span>
            </label>
          ))}
        </div>
      </fieldset>
    </header>
  );

  const sectionsAtoC = (
    <>
      <p className="field-group-num">1.</p>
      <TextField
        id="full_name"
        label="Full Name"
        value={core.full_name}
        required
        optional={false}
        maxLength={150}
        autoComplete="name"
        onChange={(v) => setCore("A", { full_name: v })}
      />
      <p className="field-group-num">2.</p>
      <TextField
        id="other_names"
        label="Other Names / Nickname"
        value={optional.other_names}
        onChange={(v) => setOptional("A", { other_names: v })}
      />
      <p className="field-group-num">3.</p>
      <TextField
        id="date_of_birth"
        label="Date of Birth"
        type="date"
        maxLength={10}
        value={core.date_of_birth}
        onChange={(v) => setCore("A", { date_of_birth: v })}
        hint={t("Needed to check if you are under 18.")}
      />
      <p className="field-group-num">
        {t("Age")}: <strong>{ageFromDob(core.date_of_birth) || "—"}</strong>
      </p>
      <RadioGroup
        legend="Sex"
        name="sex"
        required
        value={core.sex}
        options={["Male", "Female"]}
        onChange={(v) => setCore("A", { sex: v })}
      />
      <p className="field-group-num">4.</p>
      <TextField
        id="birth_town"
        label="Place of Birth: Town/Village"
        value={optional.birth_town}
        onChange={(v) => setOptional("A", { birth_town: v })}
      />
      <TextField
        id="birth_district"
        label="Place of Birth: District"
        value={optional.birth_district}
        onChange={(v) => setOptional("A", { birth_district: v })}
      />
      <TextField
        id="birth_region"
        label="Place of Birth: Region"
        value={optional.birth_region}
        onChange={(v) => setOptional("A", { birth_region: v })}
      />
      <TextField
        id="birth_country"
        label="Country"
        value={optional.birth_country}
        onChange={(v) => setOptional("A", { birth_country: v })}
      />
      <p className="field-group-num">5.</p>
      <TextField
        id="nationality"
        label="Nationality"
        value={optional.nationality}
        onChange={(v) => setOptional("A", { nationality: v })}
      />
      <TextField
        id="tribe_clan"
        label="Tribe / Clan"
        value={optional.tribe_clan}
        onChange={(v) => setOptional("A", { tribe_clan: v })}
      />
      <p className="field-group-num">6.</p>
      <RadioGroup
        legend="Marital Status"
        name="marital_status"
        value={optional.marital_status}
        options={MARITAL_OPTIONS}
        onChange={(v) => setOptional("A", { marital_status: v })}
      />
      <p className="field-group-num">7.</p>
      <TextField
        id="spouse_name"
        label="Name of Spouse (if married)"
        value={optional.spouse_name}
        onChange={(v) => setOptional("A", { spouse_name: v })}
      />
      <p className="field-group-num">8.</p>
      <TextField
        id="children_count"
        label="Number of Children (if any)"
        type="number"
        maxLength={4}
        value={optional.children_count}
        onChange={(v) => setOptional("A", { children_count: v })}
      />
      {minor && (
        <div className="notice" role="status">
          <strong>{t("Under 18: guardian details required")}</strong>{" "}
          {t("Guardian name, phone and consent are requested in the declaration step.")}
        </div>
      )}
    </>
  );

  const isSierraLeone = core.country_of_residence.trim().toLowerCase() === "sierra leone";
  const internationalChapter = chapters.find((c) => c.international || c.branch_code === "INT");
  const districtChapters = chapters.filter((c) => !c.international && c.branch_code !== "INT");
  const showGlobalLocation = countryPicker && Boolean(core.country_of_residence);

  const sectionB = (
    <>
      <p className="field-group-num">9.</p>
      <TextField
        id="address_line"
        label="Current Residential Address"
        value={optional.address_line}
        onChange={(v) => setOptional("B", { address_line: v })}
      />
      <TextField
        id="area_zone"
        label="Area / Zone"
        value={core.area_zone}
        onChange={(v) => setCore("B", { area_zone: v })}
      />
      {countryPicker && (
        <Suspense fallback={<p className="small-note">{t("Loading countries…")}</p>}>
          <CountryResidenceField
            value={core.country_of_residence}
            onChange={(country) =>
              setCore("B", {
                country_of_residence: country,
                chapter_id: chapterForCountry(country, chapters),
              })
            }
          />
        </Suspense>
      )}
      {showGlobalLocation && isSierraLeone ? (
        <>
          <SelectField
            id="chapter_id"
            label="District"
            required
            value={core.chapter_id}
            options={districtChapters.map((c) => ({ value: c.id, label: c.name }))}
            placeholder="Choose your district chapter"
            onChange={(v) => setCore("B", { chapter_id: v })}
          />
          <TextField
            id="region_display"
            label="Region"
            value={chapter?.region ?? ""}
            readOnly
            onChange={() => undefined}
            hint={t("Shown from the selected district.")}
          />
        </>
      ) : showGlobalLocation ? (
        <>
          <TextField
            id="chapter_display"
            label="Chapter"
            value={internationalChapter?.name ?? ""}
            readOnly
            onChange={() => undefined}
            hint={t("Assigned automatically from your country of residence.")}
          />
          <TextField
            id="residence_district"
            label="District"
            value={core.residence_district}
            onChange={(v) => setCore("B", { residence_district: v })}
          />
          <TextField
            id="residence_region"
            label="Region"
            value={core.residence_region}
            onChange={(v) => setCore("B", { residence_region: v })}
          />
        </>
      ) : !countryPicker ? (
        <>
          <SelectField
            id="chapter_id"
            label="District"
            required
            value={core.chapter_id}
            options={chapters.map((c) => ({ value: c.id, label: c.name }))}
            placeholder="Choose your district"
            onChange={(v) => setCore("B", { chapter_id: v })}
          />
          <TextField
            id="region_display"
            label="Region"
            value={chapter?.region ?? ""}
            readOnly
            onChange={() => undefined}
            hint={t("Shown from the selected district.")}
          />
        </>
      ) : null}
      <p className="field-group-num">10.</p>
      {countryPicker ? (
        <Suspense fallback={<p className="small-note">{t("Loading phone codes…")}</p>}>
          <PhoneCountryField
            id="phone-display"
            value={phoneValue}
            readOnly={Boolean(phone)}
            onChange={(v) => {
              setPhoneValue(v);
              onPhoneChange?.(v);
              if (!phone) markDirty("B");
            }}
          />
        </Suspense>
      ) : (
        <TextField
          id="phone-display"
          label="Phone Number (WhatsApp)"
          required
          optional={false}
          type="tel"
          value={phoneValue}
          readOnly={Boolean(phone)}
          onChange={(v) => {
            setPhoneValue(v);
            onPhoneChange?.(v);
            if (!phone) markDirty("B");
          }}
          hint={t(
            phone
              ? "Your account phone number (read-only)."
              : "Your phone number (WhatsApp) is required and must be unique.",
          )}
        />
      )}
      <p className="field-group-num">11.</p>
      <TextField
        id="alt_phone"
        label="Alternative Phone Number"
        type="tel"
        value={optional.alt_phone}
        onChange={(v) => setOptional("B", { alt_phone: v })}
      />
      <p className="field-group-num">12.</p>
      <TextField
        id="email"
        label="Email Address"
        type="email"
        value={optional.email}
        onChange={(v) => setOptional("B", { email: v })}
      />
    </>
  );

  const sectionC = (
    <>
      <p className="field-group-num">13.</p>
      <TextField
        id="occupation"
        label="Current Occupation"
        value={optional.occupation}
        onChange={(v) => setOptional("C", { occupation: v })}
      />
      <p className="field-group-num">14.</p>
      <TextField
        id="workplace"
        label="Place of Work / Business Name"
        value={optional.workplace}
        onChange={(v) => setOptional("C", { workplace: v })}
      />
      <p className="field-group-num">15.</p>
      <TextField
        id="work_address"
        label="Work Address"
        value={optional.work_address}
        onChange={(v) => setOptional("C", { work_address: v })}
      />
      <p className="field-group-num">16.</p>
      <RadioGroup
        legend="Education"
        name="education_level"
        value={optional.education_level}
        options={EDUCATION_OPTIONS}
        onChange={(v) => setOptional("C", { education_level: v })}
      />
      <p className="field-group-num">17.</p>
      <TextField
        id="skills"
        label="Skills / Profession / Talent (separate with commas)"
        value={optional.skills}
        onChange={(v) => setOptional("C", { skills: v })}
      />
    </>
  );

  const renderSectionBody = (id: SectionId) => {
    if (id === "A") return sectionsAtoC;
    if (id === "B") return sectionB;
    if (id === "C") return sectionC;
    return (
      <Suspense fallback={<p className="small-note">{t("Loading…")}</p>}>
        <LateSectionContent
          section={id}
          optional={optional}
          set={(patch) => setOptional(id, patch)}
        />
      </Suspense>
    );
  };

  const sectionStatus = (id: SectionId) => {
    if (savingSection === id) return <Loader2 size={14} aria-label={t("Saving…")} />;
    if (lastSavedSection === id) return <Check size={14} aria-label={t("Saved")} />;
    return <span className="small-note">{open.has(id) ? t("Editing") : t("Tap to open")}</span>;
  };

  const formBody = (
    <div className="paper-form">
      {header}
      <div className="paper-progress" role="status" aria-live="polite">
        {completed} {t("of")} 7 {t("sections complete")}
      </div>
      {error && (
        <div className="error-message" role="alert">
          {t(error)}
        </div>
      )}
      {status && (
        <div className="save-status" aria-live="polite">
          {status}
        </div>
      )}
      {SECTIONS.map((s) => (
        <SectionCard
          key={s.id}
          id={s.id}
          title={s.title}
          range={s.range}
          open={printMode || open.has(s.id)}
          onToggle={() => toggle(s.id)}
          status={sectionStatus(s.id)}
        >
          {renderSectionBody(s.id)}
        </SectionCard>
      ))}
    </div>
  );

  const printLayout = (
    <div className="paper-print" aria-hidden="true">
      <div className="paper-print-inner">
        {header}
        {SECTIONS.map((s) => (
          <section className="paper-print-section" key={s.id}>
            <h2>
              {s.id}. {t(s.title)} ({s.range})
            </h2>
            <dl>
              {[
                ...CORE_SECTION_FIELDS[s.id],
                ...(s.id === "B" ? (["phone"] as const) : []),
                ...SECTION_FIELDS[s.id],
              ].map((field) => {
                if (!printOwn && ENCRYPTED_FIELDS.has(field)) return null;
                const val =
                  field === "phone"
                    ? phone
                    : field in core
                      ? core[field as keyof CoreFields]
                      : optional[field as keyof OptionalFields];
                const label = PRINT_LABELS[field] ?? field;
                return (
                  <div key={field} className="paper-print-row">
                    <dt>{t(label)}</dt>
                    <dd>
                      {typeof val === "boolean" ? (val ? t("Yes") : t("No")) : String(val || "—")}
                    </dd>
                  </div>
                );
              })}
            </dl>
          </section>
        ))}
        <p className="small-note">{t("Member copy only — official-use section is not printed.")}</p>
      </div>
    </div>
  );

  return (
    <>
      {formBody}
      {!printMode && (
        <div className="form-actions paper-actions">
          <button type="button" className="subtle-button" onClick={() => window.print()}>
            <Printer size={16} /> {t("Print my form")}
          </button>
        </div>
      )}
      {printLayout}
    </>
  );
}
