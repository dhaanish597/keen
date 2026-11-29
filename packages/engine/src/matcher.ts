// Lexicon matcher: finds phrase hits in redacted utterances and quotes them verbatim.
// It uses every language list whatever the session language (requirement 3.3).
import type { EngineConfig } from "./config/load.ts";
import { tokenize, type Token } from "./normalize.ts";
import { SIGNAL_LIMITS, SIGNAL_TYPES, type Signal, type SignalType, type Utterance } from "./signals.ts";

interface Match {
  readonly type: SignalType;
  readonly first: number;
  readonly last: number;
}

function phraseAt(tokens: readonly Token[], at: number, phrase: readonly string[]): boolean {
  return phrase.every((norm, offset) => tokens[at + offset]?.norm === norm);
}

function findMatches(tokens: readonly Token[], config: EngineConfig): readonly Match[] {
  const matches: Match[] = [];
  tokens.forEach((token, at) => {
    for (const phrase of config.lexicon.byFirstToken.get(token.norm) ?? []) {
      if (phraseAt(tokens, at, phrase.tokens)) {
        matches.push({ type: phrase.type, first: at, last: at + phrase.tokens.length - 1 });
      }
    }
  });
  return matches;
}

function overlaps(a: Match, b: Match): boolean {
  return a.first <= b.last && b.first <= a.last;
}

// A scam match that shares a token with a LEGIT_MARKER match is dropped ("we will never ask
// for your OTP" must not read as a credential request).
function dropLegitOverlaps(matches: readonly Match[]): readonly Match[] {
  const legit = matches.filter((m) => m.type === "LEGIT_MARKER");
  return matches.filter(
    (m) => m.type === "LEGIT_MARKER" || !legit.some((l) => overlaps(m, l)),
  );
}

// Earliest match of each type; on a tie of start, the longest.
function bestPerType(matches: readonly Match[]): ReadonlyMap<SignalType, Match> {
  const best = new Map<SignalType, Match>();
  for (const match of matches) {
    const current = best.get(match.type);
    const better =
      current === undefined ||
      match.first < current.first ||
      (match.first === current.first && match.last > current.last);
    if (better) best.set(match.type, match);
  }
  return best;
}

function toSignal(
  match: Match,
  tokens: readonly Token[],
  u: Utterance,
  config: EngineConfig,
): Signal {
  const start = (tokens[match.first] as Token).start;
  const end = (tokens[match.last] as Token).end;
  return {
    type: match.type,
    confidence: config.weights.lexiconConfidence,
    source: "lexicon",
    evidence: u.text.slice(start, end).slice(0, SIGNAL_LIMITS.maxEvidence),
    utteranceId: u.id,
  };
}

export function matchUtterance(u: Utterance, config: EngineConfig): readonly Signal[] {
  const tokens = tokenize(u.text, config.variants);
  const best = bestPerType(dropLegitOverlaps(findMatches(tokens, config)));
  const signals: Signal[] = [];
  for (const type of SIGNAL_TYPES) {
    const match = best.get(type);
    if (match !== undefined) signals.push(toSignal(match, tokens, u, config));
  }
  return signals;
}

export function matchWindow(window: readonly Utterance[], config: EngineConfig): readonly Signal[] {
  return window.flatMap((u) => matchUtterance(u, config));
}
