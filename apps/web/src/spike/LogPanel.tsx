import { formatLogLine, type LogEntry } from "./log.ts";
import { PRIMARY_BUTTON, Panel } from "./ui.tsx";

export interface LogPanelProps {
  readonly entries: readonly LogEntry[];
  readonly copyStatus: string;
  readonly onCopy: () => void;
}

function LogLine(props: { entry: LogEntry }) {
  const { entry } = props;
  const flagged = entry.flags.length > 0 || entry.kind === "error";
  return (
    <li className={`break-words border-b border-cabinet py-2 text-base ${flagged ? "text-keen" : ""}`}>
      {formatLogLine(entry)}
    </li>
  );
}

export function LogPanel(props: LogPanelProps) {
  const newestFirst = [...props.entries].reverse();
  return (
    <Panel title="Log (newest first)">
      <button type="button" className={PRIMARY_BUTTON} onClick={props.onCopy}>
        Copy log
      </button>
      <p role="status" className="text-base text-cloak">
        {props.copyStatus}
      </p>
      <ol role="log" aria-label="Recognition log" className="max-h-96 overflow-y-auto font-mono">
        {newestFirst.map((entry) => (
          <LogLine key={entry.id} entry={entry} />
        ))}
      </ol>
    </Panel>
  );
}
