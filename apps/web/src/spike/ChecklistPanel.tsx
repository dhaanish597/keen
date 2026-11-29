import { CHECKLIST_ITEMS } from "./checklist.ts";
import type { ChecklistApi } from "./useChecklist.ts";
import { Panel } from "./ui.tsx";

export function ChecklistPanel(props: { checklist: ChecklistApi }) {
  const { list, toggle, storageProblem } = props.checklist;
  return (
    <Panel title="Results checklist">
      {CHECKLIST_ITEMS.map((item) => (
        <label key={item.id} className="flex min-h-14 items-center gap-3 text-lg">
          <input
            type="checkbox"
            className="size-7 accent-lamp"
            checked={list[item.id]}
            onChange={() => toggle(item.id)}
          />
          {item.label}
        </label>
      ))}
      <p className="text-base text-cloak">Ticks are kept in this browser only.</p>
      {storageProblem && <p role="alert">{storageProblem}</p>}
    </Panel>
  );
}
