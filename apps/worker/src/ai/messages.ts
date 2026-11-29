// Calm, user-facing sentences the Worker returns in `{ ok: false, error }`. The web app shows its
// own translated text for each status; these English lines are the fallback (structure rule 7).
export const MESSAGES = {
  restart: "Keen needs to start listening again to check this call.",
  busy: "Keen is checking a lot of calls right now. It will keep listening on this device.",
  labBusy: "The lab panel has been read a lot just now. Please try again in a little while.",
  labDown: "The lab panel is resting. Please try again soon.",
  notJson: "Keen could not read that request.",
  tooLarge: "That request is too large for Keen to read.",
  badRequest: "Keen could not read that request.",
} as const;
