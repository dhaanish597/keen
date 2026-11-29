export const SETUP_STEPS = ["language", "for_whom", "nickname", "pair", "record", "secret", "done"] as const;
export type SetupStep = (typeof SETUP_STEPS)[number];

/** The number of steps that ask something; "done" is the closing screen. */
export const ASKING_STEPS = SETUP_STEPS.length - 1;

export function nextStep(step: SetupStep): SetupStep {
  return SETUP_STEPS[Math.min(SETUP_STEPS.indexOf(step) + 1, SETUP_STEPS.length - 1)] ?? "done";
}

/** `?step=nickname` opens setup at that step, which is how Settings reaches each one again. */
export function setupStepFromSearch(search: string): SetupStep | undefined {
  const value = new URLSearchParams(search).get("step");
  return SETUP_STEPS.find((step) => step === value);
}
