export const CHECKLIST_ITEMS = [
  { id: "recognisable", label: "Recognisable text en / hi / ta" },
  { id: "fiveMinutes", label: "Ran 5 minutes with auto-restart" },
  { id: "farEndHeard", label: "Far end heard the cut-in clearly" },
  { id: "noEchoPauseOn", label: "Self-echo with pause ON: none" },
] as const;

export type ChecklistId = (typeof CHECKLIST_ITEMS)[number]["id"];
export type Checklist = Readonly<Record<ChecklistId, boolean>>;

export const CHECKLIST_STORAGE_KEY = "keen.spike.checklist";

export const EMPTY_CHECKLIST: Checklist = {
  recognisable: false,
  fiveMinutes: false,
  farEndHeard: false,
  noEchoPauseOn: false,
};

/** Reads stored ticks. Anything unexpected falls back to unticked. */
export function parseChecklist(raw: string | null): Checklist {
  if (raw === null) return EMPTY_CHECKLIST;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return EMPTY_CHECKLIST;
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) return EMPTY_CHECKLIST;
  const record = value as Record<string, unknown>;
  const ticked = (id: ChecklistId): boolean => record[id] === true;
  return {
    recognisable: ticked("recognisable"),
    fiveMinutes: ticked("fiveMinutes"),
    farEndHeard: ticked("farEndHeard"),
    noEchoPauseOn: ticked("noEchoPauseOn"),
  };
}

export function checklistLines(list: Checklist): readonly string[] {
  return CHECKLIST_ITEMS.map((item) => `[${list[item.id] ? "x" : " "}] ${item.label}`);
}
