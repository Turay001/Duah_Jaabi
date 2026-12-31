export const REGISTRATION_STEP_COUNT = 3;

export const REGISTRATION_STEPS = [
  {
    step: 1,
    title: "Identity & Contact",
    description: "Identity, contact & background",
    required: true,
  },
  {
    step: 2,
    title: "Family & Fit",
    description: "Family, next of kin & membership fit",
    required: false,
  },
  {
    step: 3,
    title: "Review & Submit",
    description: "Review, declaration & submit",
    required: true,
  },
] as const;

export type RegistrationStep = (typeof REGISTRATION_STEPS)[number]["step"];
