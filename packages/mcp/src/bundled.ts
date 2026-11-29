// The committed lexicon files, bundled at load and parsed with the engine's own schema, so the
// tools that only summarise the lexicon (list_signal_types, keen://lexicon) read no file at run time.
import { LexiconFileSchema, SIGNAL_TYPES } from "@keen/engine";
import type { LexiconFile, SignalType } from "@keen/engine";
import authorityClaim from "../../engine/lexicon/AUTHORITY_CLAIM.json" with { type: "json" };
import accusation from "../../engine/lexicon/ACCUSATION.json" with { type: "json" };
import isolationDemand from "../../engine/lexicon/ISOLATION_DEMAND.json" with { type: "json" };
import urgencyThreat from "../../engine/lexicon/URGENCY_THREAT.json" with { type: "json" };
import verificationPretext from "../../engine/lexicon/VERIFICATION_PRETEXT.json" with { type: "json" };
import credentialRequest from "../../engine/lexicon/CREDENTIAL_REQUEST.json" with { type: "json" };
import remoteAccess from "../../engine/lexicon/REMOTE_ACCESS.json" with { type: "json" };
import paymentDemand from "../../engine/lexicon/PAYMENT_DEMAND.json" with { type: "json" };
import promiseOfGain from "../../engine/lexicon/PROMISE_OF_GAIN.json" with { type: "json" };
import emotionalLever from "../../engine/lexicon/EMOTIONAL_LEVER.json" with { type: "json" };
import legitMarker from "../../engine/lexicon/LEGIT_MARKER.json" with { type: "json" };
const RAW: Readonly<Record<SignalType, unknown>> = {
  AUTHORITY_CLAIM: authorityClaim,
  ACCUSATION: accusation,
  ISOLATION_DEMAND: isolationDemand,
  URGENCY_THREAT: urgencyThreat,
  VERIFICATION_PRETEXT: verificationPretext,
  CREDENTIAL_REQUEST: credentialRequest,
  REMOTE_ACCESS: remoteAccess,
  PAYMENT_DEMAND: paymentDemand,
  PROMISE_OF_GAIN: promiseOfGain,
  EMOTIONAL_LEVER: emotionalLever,
  LEGIT_MARKER: legitMarker,
};
export const LEXICON_FILES: Readonly<Record<SignalType, LexiconFile>> = Object.fromEntries(
  SIGNAL_TYPES.map((type) => [type, LexiconFileSchema.parse(RAW[type])]),
) as Record<SignalType, LexiconFile>;
