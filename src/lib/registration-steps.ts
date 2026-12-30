export const REGISTRATION_STEP_COUNT = 6;

export const REGISTRATION_STEPS = [
  { step: 1, title: "Your details", required: true },
  { step: 2, title: "Background & contact", required: false },
  { step: 3, title: "Work & education", required: false },
  { step: 4, title: "Family & next of kin", required: false },
  { step: 5, title: "Membership & languages", required: false },
  { step: 6, title: "Photo & declaration", required: true },
] as const;

export type RegistrationStep = (typeof REGISTRATION_STEPS)[number]["step"];
