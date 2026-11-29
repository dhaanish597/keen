// One AudioContext shared by the station and the séance. It is created only inside a user gesture
// (browsers keep audio locked otherwise) and every sound goes through one master gain and compressor.

export type AudioHub = Readonly<{
  ctx: AudioContext;
  /** Connect sounds here: master gain, then compressor, then the speakers. */
  out: GainNode;
}>;

export type AudioHubDeps = Readonly<{
  create: () => AudioContext;
  /** True while the page has a fresh user gesture (navigator.userActivation). */
  isUserActive: () => boolean;
}>;

export type AudioHubStore = Readonly<{
  get(): AudioHub | null;
  /** Call from a tap or click handler. Resolves null when audio is unavailable or still locked. */
  unlock(): Promise<AudioHub | null>;
}>;

export const MASTER_COMPRESSOR = { thresholdDb: -24, kneeDb: 12, ratio: 4, attackS: 0.01, releaseS: 0.25 } as const;

function buildHub(ctx: AudioContext): AudioHub {
  const out = ctx.createGain();
  const compressor = ctx.createDynamicsCompressor();
  compressor.threshold.value = MASTER_COMPRESSOR.thresholdDb;
  compressor.knee.value = MASTER_COMPRESSOR.kneeDb;
  compressor.ratio.value = MASTER_COMPRESSOR.ratio;
  compressor.attack.value = MASTER_COMPRESSOR.attackS;
  compressor.release.value = MASTER_COMPRESSOR.releaseS;
  out.connect(compressor);
  compressor.connect(ctx.destination);
  return { ctx, out };
}

async function resumeHub(hub: AudioHub): Promise<AudioHub | null> {
  try {
    if (hub.ctx.state !== "running") await hub.ctx.resume();
    return hub;
  } catch {
    return null;
  }
}

export function createAudioHubStore(deps: AudioHubDeps): AudioHubStore {
  let hub: AudioHub | null = null;
  return {
    get: () => hub,
    async unlock() {
      if (hub === null) {
        if (!deps.isUserActive()) return null;
        try {
          hub = buildHub(deps.create());
        } catch {
          return null;
        }
      }
      return resumeHub(hub);
    },
  };
}

function browserDeps(): AudioHubDeps {
  return {
    create: () => new AudioContext(),
    isUserActive: () => navigator.userActivation?.isActive ?? true,
  };
}

let shared: AudioHubStore | null = null;
/** The page's shared store. */
export function audioHub(): AudioHubStore {
  shared ??= createAudioHubStore(browserDeps());
  return shared;
}
