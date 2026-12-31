import { CheckboxGroup, RadioGroup, SelectField, TextField } from "@/components/paper-form-fields";
import {
  LANGUAGE_OPTIONS,
  MARITAL_OPTIONS,
  SERVE_AREA_OPTIONS,
  multiValue,
  type OptionalFields,
} from "@/lib/paper-form-core";
import { t } from "@/lib/i18n";

export function LateSectionContent({
  section,
  optional,
  set,
  errors = {},
}: {
  section: "D" | "E" | "F";
  optional: OptionalFields;
  set: (patch: Partial<OptionalFields>) => void;
  errors?: Record<string, string>;
}) {
  if (section === "D") {
    return (
      <>
        <p className="field-group-num">18.</p>
        <TextField
          id="father_name"
          label="Father's Full Name"
          value={optional.father_name}
          onChange={(v) => set({ father_name: v })}
        />
        <TextField
          id="father_origin"
          label="Father's Place of Origin"
          value={optional.father_origin}
          onChange={(v) => set({ father_origin: v })}
        />
        <RadioGroup
          legend="Father: Alive / Deceased"
          name="father_status"
          value={optional.father_status}
          options={["Alive", "Deceased"]}
          onChange={(v) => set({ father_status: v })}
        />
        <p className="field-group-num">19.</p>
        <TextField
          id="mother_name"
          label="Mother's Full Name"
          value={optional.mother_name}
          onChange={(v) => set({ mother_name: v })}
        />
        <TextField
          id="mother_origin"
          label="Mother's Place of Origin"
          value={optional.mother_origin}
          onChange={(v) => set({ mother_origin: v })}
        />
        <RadioGroup
          legend="Mother: Alive / Deceased"
          name="mother_status"
          value={optional.mother_status}
          options={["Alive", "Deceased"]}
          onChange={(v) => set({ mother_status: v })}
        />
      </>
    );
  }
  if (section === "E") {
    return (
      <>
        <p className="field-group-num">20.</p>
        <TextField
          id="next_of_kin_name"
          label="Full Name"
          value={optional.next_of_kin_name}
          onChange={(v) => set({ next_of_kin_name: v })}
        />
        <p className="field-group-num">21.</p>
        <TextField
          id="next_of_kin_relationship"
          label="Relationship"
          value={optional.next_of_kin_relationship}
          onChange={(v) => set({ next_of_kin_relationship: v })}
        />
        <TextField
          id="next_of_kin_phone"
          label="Phone"
          type="tel"
          value={optional.next_of_kin_phone}
          onChange={(v) => set({ next_of_kin_phone: v })}
          error={errors["next_of_kin_phone"]}
        />
        <p className="field-group-num">22.</p>
        <TextField
          id="next_of_kin_address"
          label="Address"
          value={optional.next_of_kin_address}
          onChange={(v) => set({ next_of_kin_address: v })}
        />
      </>
    );
  }
  return (
    <>
      <p className="field-group-num">24.</p>
      <TextField
        id="position_held"
        label="Position Held (if any)"
        value={optional.position_held}
        onChange={(v) => set({ position_held: v })}
      />
      <p className="field-group-num">25.</p>
      <RadioGroup
        legend="Member of another Fula organisation before?"
        name="prior_fula_org"
        value={optional.prior_fula_org}
        options={["Yes", "No"]}
        onChange={(v) => set({ prior_fula_org: v })}
      />
      {optional.prior_fula_org === "Yes" && (
        <TextField
          id="prior_fula_org_name"
          label="If yes, name"
          value={optional.prior_fula_org_name}
          onChange={(v) => set({ prior_fula_org_name: v })}
        />
      )}
      <p className="field-group-num">26.</p>
      <RadioGroup
        legend="How did you hear about Duah Jaabi?"
        name="heard_via"
        value={optional.heard_via}
        options={["Friend", "Family", "Social Media", "Community Leader", "Other"]}
        onChange={(v) => set({ heard_via: v })}
      />
      {optional.heard_via === "Other" && (
        <TextField
          id="heard_via_other"
          label="Other: How did you hear?"
          value={optional.heard_via_other}
          onChange={(v) => set({ heard_via_other: v })}
        />
      )}
      <p className="field-group-num">27.</p>
      <CheckboxGroup
        legend="Area you wish to serve in"
        options={SERVE_AREA_OPTIONS}
        values={multiValue(optional.serve_areas, optional.serve_areas_other)}
        onChange={(vals) =>
          set({
            serve_areas: vals.filter((x) => x !== "Other").join(","),
            serve_areas_other: vals.includes("Other") ? "Other" : "",
          })
        }
        otherText={optional.serve_areas_other}
        onOtherText={(v) => set({ serve_areas_other: v })}
      />
      <p className="field-group-num">28.</p>
      <CheckboxGroup
        legend="Languages"
        options={LANGUAGE_OPTIONS}
        values={multiValue(optional.languages, optional.languages_other)}
        onChange={(vals) =>
          set({
            languages: vals.filter((x) => x !== "Other").join(","),
            languages_other: vals.includes("Other") ? "Other" : "",
          })
        }
        otherText={optional.languages_other}
        onOtherText={(v) => set({ languages_other: v })}
      />
      <p className="field-group-num">29.</p>
      <RadioGroup
        legend="Can you read/write Fulfulde?"
        name="reads_fulfulde"
        value={optional.reads_fulfulde}
        options={["Yes", "No"]}
        onChange={(v) => set({ reads_fulfulde: v })}
      />
      <p className="small-note">
        {t("Item 23 (Area / Branch / Zone) uses the Area / Zone and District shown in section B.")}
      </p>
    </>
  );
}
