import type { ReactNode } from "react";
import { t } from "@/lib/i18n";

export function TextField({
  id,
  label,
  value,
  onChange,
  optional = true,
  required = false,
  type = "text",
  maxLength = 150,
  placeholder,
  autoComplete,
  hint,
  readOnly = false,
  error = "",
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  optional?: boolean;
  required?: boolean;
  type?: string;
  maxLength?: number;
  placeholder?: string;
  autoComplete?: string;
  hint?: string;
  readOnly?: boolean;
  error?: string | undefined;
}) {
  return (
    <label className="field" htmlFor={id}>
      {t(label)}
      {required ? (
        <span className="required-tag"> (required)</span>
      ) : optional ? (
        <span className="optional-tag"> (optional)</span>
      ) : null}
      <input
        id={id}
        type={type}
        value={value}
        maxLength={maxLength}
        placeholder={placeholder}
        autoComplete={autoComplete}
        required={required}
        readOnly={readOnly}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={Boolean(error)}
      />
      {hint && <small>{hint}</small>}
      {error && <small className="error-text">{t(error)}</small>}
    </label>
  );
}

export function RadioGroup({
  legend,
  name,
  value,
  options,
  onChange,
  required = false,
}: {
  legend: string;
  name: string;
  value: string;
  options: string[];
  onChange: (value: string) => void;
  required?: boolean;
}) {
  return (
    <fieldset className="field">
      <legend>
        {t(legend)}
        {required ? (
          <span className="required-tag"> (required)</span>
        ) : (
          <span className="optional-tag"> (optional)</span>
        )}
      </legend>
      <div className="option-grid">
        {options.map((opt) => (
          <label className="check-field" key={opt} htmlFor={`${name}-${opt.replace(/\W+/g, "-")}`}>
            <input
              id={`${name}-${opt.replace(/\W+/g, "-")}`}
              type="radio"
              name={name}
              value={opt}
              checked={value === opt}
              required={required}
              onChange={() => onChange(opt)}
            />
            <span>{t(opt)}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function CheckboxGroup({
  legend,
  options,
  values,
  onChange,
  otherText,
  onOtherText,
}: {
  legend: string;
  options: string[];
  values: string[];
  onChange: (values: string[]) => void;
  otherText?: string;
  onOtherText?: (v: string) => void;
}) {
  const toggle = (opt: string) => {
    onChange(values.includes(opt) ? values.filter((x) => x !== opt) : [...values, opt]);
  };
  return (
    <fieldset className="field">
      <legend>
        {t(legend)}
        <span className="optional-tag"> (optional)</span>
      </legend>
      <div className="option-grid">
        {options.map((opt) => (
          <label
            className="check-field"
            key={opt}
            htmlFor={`${legend}-${opt.replace(/\W+/g, "-")}`}
          >
            <input
              id={`${legend}-${opt.replace(/\W+/g, "-")}`}
              type="checkbox"
              value={opt}
              checked={values.includes(opt)}
              onChange={() => toggle(opt)}
            />
            <span>{t(opt)}</span>
          </label>
        ))}
      </div>
      {values.includes("Other") && onOtherText && (
        <label className="field" htmlFor={`${legend}-other-detail`}>
          Please specify <span className="optional-tag">(optional)</span>
          <input
            id={`${legend}-other-detail`}
            value={otherText ?? ""}
            maxLength={100}
            onChange={(e) => onOtherText(e.target.value)}
          />
        </label>
      )}
    </fieldset>
  );
}

export function SelectField({
  id,
  label,
  value,
  onChange,
  options,
  placeholder = "Choose…",
  required = false,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
  placeholder?: string;
  required?: boolean;
}) {
  return (
    <label className="field" htmlFor={id}>
      {label}
      {required ? (
        <span className="required-tag"> (required)</span>
      ) : (
        <span className="optional-tag"> (optional)</span>
      )}
      <select
        id={id}
        className="form-select"
        value={value}
        required={required}
        onChange={(e) => onChange(e.target.value)}
      >
        <option value="">{t(placeholder)}</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {t(o.label)}
          </option>
        ))}
      </select>
    </label>
  );
}

export function SectionCard({
  id,
  title,
  range,
  open,
  onToggle,
  status,
  children,
}: {
  id: string;
  title: string;
  range: string;
  open: boolean;
  onToggle: () => void;
  status: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="paper-section" data-section={id}>
      <button
        type="button"
        className="paper-section-bar"
        aria-expanded={open}
        aria-controls={`section-panel-${id}`}
        onClick={onToggle}
      >
        <span className="paper-section-title">
          <strong>
            {id}. {title}
          </strong>
          <small>{range}</small>
        </span>
        <span className="paper-section-status">{status}</span>
        <span aria-hidden="true">{open ? "▾" : "▸"}</span>
      </button>
      {open && (
        <div id={`section-panel-${id}`} className="paper-section-body">
          {children}
        </div>
      )}
    </section>
  );
}
