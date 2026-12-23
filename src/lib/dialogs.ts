import { t } from "@/lib/i18n";

type PromptField = {
  label: string;
  name: string;
  type?: "text" | "number";
  required?: boolean;
  defaultValue?: string;
  min?: string;
  pattern?: string;
  title?: string;
};

function baseDialog(title: string, description?: string) {
  const dialog = document.createElement("dialog");
  dialog.className = "admin-dialog";
  const form = document.createElement("form");
  form.method = "dialog";
  const h2 = document.createElement("h2");
  h2.textContent = title;
  form.appendChild(h2);
  if (description) {
    const p = document.createElement("p");
    p.textContent = description;
    form.appendChild(p);
  }
  return { dialog, form };
}

function addActions(form: HTMLFormElement, confirmLabel: string, danger?: boolean) {
  const actions = document.createElement("div");
  actions.className = "form-actions";
  const cancel = document.createElement("button");
  cancel.type = "button";
  cancel.className = "subtle-button";
  cancel.textContent = t("Cancel");
  const ok = document.createElement("button");
  ok.type = "submit";
  ok.className = danger ? "button danger" : "button";
  ok.textContent = confirmLabel;
  actions.append(cancel, ok);
  form.appendChild(actions);
  return { cancel, ok };
}

export function promptDialog(opts: {
  title: string;
  description?: string;
  fields: PromptField[];
  confirmLabel: string;
  danger?: boolean;
}): Promise<Record<string, string> | null> {
  return new Promise((resolve) => {
    const { dialog, form } = baseDialog(opts.title, opts.description);
    const inputs = new Map<string, HTMLInputElement>();
    for (const field of opts.fields) {
      const label = document.createElement("label");
      label.className = "field";
      label.textContent = field.label;
      const input = document.createElement("input");
      input.name = field.name;
      input.type = field.type ?? "text";
      input.value = field.defaultValue ?? "";
      if (field.required) input.required = true;
      if (field.min) input.min = field.min;
      if (field.pattern) input.pattern = field.pattern;
      if (field.title) input.title = field.title;
      label.appendChild(input);
      form.appendChild(label);
      inputs.set(field.name, input);
    }
    const error = document.createElement("p");
    error.className = "notice";
    error.setAttribute("role", "alert");
    error.hidden = true;
    form.appendChild(error);
    const { cancel } = addActions(form, opts.confirmLabel, opts.danger);
    const close = (value: Record<string, string> | null) => {
      dialog.close();
      dialog.remove();
      resolve(value);
    };
    cancel.addEventListener("click", () => close(null));
    dialog.addEventListener("cancel", (e) => {
      e.preventDefault();
      close(null);
    });
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const values: Record<string, string> = {};
      for (const field of opts.fields) {
        const value = (inputs.get(field.name)?.value ?? "").trim();
        if (field.required && !value) {
          error.hidden = false;
          error.textContent = t("Please fill in all required fields.");
          return;
        }
        if (field.type === "number" && value) {
          const n = Number(value);
          if (!Number.isFinite(n) || (field.min !== undefined && n < Number(field.min))) {
            error.hidden = false;
            error.textContent = t("Please enter a valid number.");
            return;
          }
        }
        if (field.pattern && value && !new RegExp(field.pattern).test(value)) {
          error.hidden = false;
          error.textContent = field.title || t("Please check the value.");
          return;
        }
        values[field.name] = value;
      }
      close(values);
    });
    dialog.appendChild(form);
    document.body.appendChild(dialog);
    dialog.showModal();
    const first = inputs.values().next().value;
    first?.focus();
  });
}

export async function confirmDialog(opts: {
  title: string;
  description?: string;
  confirmLabel: string;
  danger?: boolean;
}): Promise<boolean> {
  const result = await promptDialog({ ...opts, fields: [] });
  return result !== null;
}
