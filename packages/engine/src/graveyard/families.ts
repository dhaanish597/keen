// The eight script families (product scope, D7) and `unknown`. One definition for the demo scripts,
// the tombstone schemas and the family lexicon, so a ninth family cannot slip in one place only.
export const FAMILIES = [
  "digital_arrest",
  "courier_customs",
  "bank_kyc",
  "investment_group",
  "electricity",
  "relative_emergency",
  "tech_support",
  "job_task",
] as const;
export type Family = (typeof FAMILIES)[number];
export const FAMILY_OR_UNKNOWN = [...FAMILIES, "unknown"] as const;
export type FamilyGuess = (typeof FAMILY_OR_UNKNOWN)[number];
