import { t } from "@/lib/i18n";

export function FormSelect({
  label,
  value,
  onChange,
  options,
  placeholder = "Choose an option",
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
  placeholder?: string;
}) {
  return (
    <label className="field">
      {t(label)}
      <select
        aria-label={t(label)}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="form-select"
      >
        <option value="">{t(placeholder)}</option>
        {options.map((x) => (
          <option key={x.value} value={x.value}>
            {t(x.label)}
          </option>
        ))}
      </select>
    </label>
  );
}
