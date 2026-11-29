// The practice call as a small pure state machine (replay-graveyard 11.2). The ghost's caller lines are
// shown in order; at each caller line that carries a stage mark the user picks one of three cards: that
// stage's rite card, a risky reply, or Hang up. The script's own user lines are never shown: the cards
// stand in for them. Nothing here touches the network, a model or a timer.
import type { Ghost } from "./ghosts.ts";
import type { Behaviour } from "./score.ts";
export type Choice = Behaviour["kind"];
export type Line = Readonly<{ text: string; turn: number }>;
export type Session = Readonly<{
  phase: "deciding" | "done";
  /** Index in the ghost's turns of the next caller line to show. */
  next: number;
  shown: readonly Line[];
  /** The stage of the caller line the user is answering, while deciding. */
  stage: Behaviour["stage"] | null;
  behaviours: readonly Behaviour[];
  last: Choice | null;
}>;
const CARDS: readonly Choice[] = ["rite", "risky", "hang_up"];
/** The three cards, rotated by `turn` so the safe one is not always in the same place. */
export function cardOrder(turn: number): readonly Choice[] {
  const shift = ((turn % CARDS.length) + CARDS.length) % CARDS.length;
  return [...CARDS.slice(shift), ...CARDS.slice(0, shift)];
}
/** The highest stage marked on a caller turn. A mark on a user turn, or no mark, gives null. */
export function markedStage(ghost: Ghost, turn: number): Behaviour["stage"] | null {
  if (ghost.turns[turn]?.speaker !== "caller") return null;
  const stages = ghost.marks.filter((m) => m.turn === turn).map((m) => m.stage);
  return stages.length === 0 ? null : (Math.max(...stages) as Behaviour["stage"]);
}
// Shows caller lines from `from` until one carries a mark (then the user decides) or the call ends.
function run(ghost: Ghost, from: number, base: Pick<Session, "shown" | "behaviours" | "last">): Session {
  const shown = [...base.shown];
  for (let turn = from; turn < ghost.turns.length; turn += 1) {
    const line = ghost.turns[turn];
    if (line === undefined || line.speaker !== "caller") continue;
    shown.push({ text: line.text, turn });
    const stage = markedStage(ghost, turn);
    if (stage !== null) return { phase: "deciding", next: turn + 1, shown, stage, behaviours: base.behaviours, last: base.last };
  }
  return { phase: "done", next: ghost.turns.length, shown, stage: null, behaviours: base.behaviours, last: base.last };
}
export function start(ghost: Ghost): Session {
  return run(ghost, 0, { shown: [], behaviours: [], last: null });
}
export function choose(ghost: Ghost, session: Session, kind: Choice): Session {
  if (session.phase !== "deciding" || session.stage === null) return session;
  const behaviours = [...session.behaviours, { kind, stage: session.stage }];
  const base = { shown: session.shown, behaviours, last: kind };
  if (kind === "hang_up") return { phase: "done", next: ghost.turns.length, shown: session.shown, stage: null, behaviours, last: kind };
  return run(ghost, session.next, base);
}
