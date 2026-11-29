// Locale keys for the parts of a tombstone. A tombstone stores engine keys; each viewer reads them in
// their own language, so no sentence is ever stored (replay-graveyard 7.2).
import type { ExplanationKey, FamilyGuess } from "@keen/engine";
const ENGINE_PREFIX = "explain.";
export const explanationKey = (key: ExplanationKey): string => `graveyard.explain.${key.slice(ENGINE_PREFIX.length)}`;
export const familyKey = (family: FamilyGuess): string => `graveyard.family.${family}`;
export const stageLabelKey = (stage: number): string => `stage.${stage}.plain`;
