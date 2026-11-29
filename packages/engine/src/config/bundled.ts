// The bundled data files, imported as raw JSON. They are parsed once, in load.ts.
import accusation from "../../lexicon/ACCUSATION.json" with { type: "json" };
import authorityClaim from "../../lexicon/AUTHORITY_CLAIM.json" with { type: "json" };
import credentialRequest from "../../lexicon/CREDENTIAL_REQUEST.json" with { type: "json" };
import emotionalLever from "../../lexicon/EMOTIONAL_LEVER.json" with { type: "json" };
import isolationDemand from "../../lexicon/ISOLATION_DEMAND.json" with { type: "json" };
import legitMarker from "../../lexicon/LEGIT_MARKER.json" with { type: "json" };
import paymentDemand from "../../lexicon/PAYMENT_DEMAND.json" with { type: "json" };
import promiseOfGain from "../../lexicon/PROMISE_OF_GAIN.json" with { type: "json" };
import remoteAccess from "../../lexicon/REMOTE_ACCESS.json" with { type: "json" };
import urgencyThreat from "../../lexicon/URGENCY_THREAT.json" with { type: "json" };
import verificationPretext from "../../lexicon/VERIFICATION_PRETEXT.json" with { type: "json" };
import variants from "../../lexicon/variants.json" with { type: "json" };
import weights from "../../lexicon/weights.json" with { type: "json" };
import type { RawConfig } from "./load.ts";

export const BUNDLED_RAW: RawConfig = {
  lexicon: {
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
  },
  weights,
  variants,
};
