import { useEffect, useId, useRef, useState } from "react";
import { t } from "@/lib/i18n";

type Field = {
  name: string;
  label: string;
  type?: "text" | "number";
  required?: boolean;
  defaultValue?: string;
  placeholder?: string;
  min?: string;
  pattern?: string;
  title?: string;
};

export function ActionDialog({
  title,
  description,
  fields = [],
  confirmLabel,
  danger,
  onClose,
  onConfirm,
}: {
  title: string;
  description?: string;
  fields?: Field[];
  confirmLabel: string;
  danger?: boolean;
  onClose: () => void;
  onConfirm: (values: Record<string, string>) => void | Promise<void>;
}) {
  const id = useId();
  const ref = useRef<HTMLDialogElement>(null);
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(fields.map((f) => [f.name, f.defaultValue ?? ""])),
  );
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (!dialog.open) dialog.showModal();
    const onCancel = (e: Event) => {
      e.preventDefault();
      if (!busy) onClose();
    };
    dialog.addEventListener("cancel", onCancel);
    return () => dialog.removeEventListener("cancel", onCancel);
  }, [busy, onClose]);

  return (
    <dialog
      ref={ref}
      className="admin-dialog"
      aria-labelledby={`${id}-title`}
      aria-describedby={description ? `${id}-desc` : undefined}
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <form
        method="dialog"
        onSubmit={(e) => {
          e.preventDefault();
          for (const field of fields) {
            const v = (values[field.name] ?? "").trim();
            if (field.required && !v) {
              setError(t("Please fill in all required fields."));
              return;
            }
            if (field.pattern && v && !new RegExp(field.pattern).test(v)) {
              setError(field.title || t("Please check the value."));
              return;
            }
            if (field.type === "number" && v) {
              const n = Number(v);
              if (!Number.isFinite(n) || (field.min !== undefined && n < Number(field.min))) {
                setError(t("Please enter a valid number."));
                return;
              }
            }
          }
          setError("");
          setBusy(true);
          Promise.resolve(onConfirm(Object.fromEntries(fields.map((f) => [f.name, (values[f.name] ?? "").trim()]))))
            .then(() => onClose())
            .catch((e2) => {
              setError(e2 instanceof Error ? e2.message : t("Action failed."));
            })
            .finally(() => setBusy(false));
        }}
      >
        <h2 id={`${id}-title`}>{title}</h2>
        {description ? <p id={`${id}-desc`}>{description}</p> : null}
        {fields.map((field) => (
          <label className="field" key={field.name} htmlFor={`${id}-${field.name}`}>
            {field.label}
            <input
              id={`${id}-${field.name}`}
              name={field.name}
              type={field.type ?? "text"}
              value={values[field.name] ?? ""}
              placeholder={field.placeholder}
              min={field.min}
              required={field.required}
              onChange={(e) => setValues((v) => ({ ...v, [field.name]: e.target.value }))}
            />
          </label>
        ))}
        {error ? (
          <p className="notice" role="alert">
            {error}
          </p>
        ) : null}
        <div className="form-actions">
          <button type="button" className="subtle-button" onClick={onClose} disabled={busy}>
            {t("Cancel")}
          </button>
          <button type="submit" className={danger ? "button danger" : "button"} disabled={busy}>
            {busy ? t("Working...") : confirmLabel}
          </button>
        </div>
      </form>
    </dialog>
  );
}
