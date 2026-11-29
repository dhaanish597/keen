import { useCallback, useState } from "react";
import {
  CHECKLIST_STORAGE_KEY,
  EMPTY_CHECKLIST,
  parseChecklist,
  type Checklist,
  type ChecklistId,
} from "./checklist.ts";

export interface ChecklistApi {
  readonly list: Checklist;
  readonly storageProblem: string | null;
  toggle(id: ChecklistId): void;
}

function readStored(): { list: Checklist; problem: string | null } {
  try {
    return { list: parseChecklist(localStorage.getItem(CHECKLIST_STORAGE_KEY)), problem: null };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return { list: EMPTY_CHECKLIST, problem: `Ticks cannot be saved here (${reason}).` };
  }
}

export function useChecklist(): ChecklistApi {
  const [initial] = useState(readStored);
  const [list, setList] = useState<Checklist>(initial.list);
  const [storageProblem, setProblem] = useState<string | null>(initial.problem);
  const toggle = useCallback(
    (id: ChecklistId): void => {
      const next = { ...list, [id]: !list[id] };
      setList(next);
      try {
        localStorage.setItem(CHECKLIST_STORAGE_KEY, JSON.stringify(next));
      } catch (error) {
        setProblem(`Ticks cannot be saved here (${error instanceof Error ? error.message : String(error)}).`);
      }
    },
    [list],
  );
  return { list, storageProblem, toggle };
}
