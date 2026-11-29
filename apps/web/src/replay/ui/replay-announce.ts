// What a Replay run says through the screen's one polite region (calm-accessibility R6.1): the notes
// that used to be their own status regions. The words are the visible text's keys.
import type { Message } from "../../a11y/Announcer.tsx";
import type { ReplayPhase } from "../useReplay.ts";
export type CopyNote = "copied" | "failed" | null;
export type ReplayAnnounceInput = Readonly<{ phase: ReplayPhase; awaiting: boolean; copyNote: CopyNote }>;
const note = (id: string, key: string): Message => ({ id, say: (t) => t(key) });
/** Slots, in order: creating, local-only, the real-call pause, ended, and the copy note. */
export function replayMessages(input: ReplayAnnounceInput): readonly (Message | null)[] {
  const { phase, awaiting, copyNote } = input;
  return [
    phase === "creating" ? note("replay:creating", "replay.creating") : null,
    phase === "local_offer" ? note("replay:local", "replay.local_only") : null,
    awaiting ? note("replay:real_call", "replay.paused.real_call") : null,
    phase === "ended" ? note("replay:ended", "replay.ended") : null,
    copyNote === null ? null : note(`replay:copy:${copyNote}`, copyNote === "copied" ? "replay.copied" : "replay.copy_failed"),
  ];
}
