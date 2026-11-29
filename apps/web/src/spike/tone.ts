// The intrusion tone cue: 400 Hz sine, 0.15 s on. One shot for the spike.
export const TONE = {
  frequencyHz: 400,
  onSeconds: 0.15,
  attackSeconds: 0.02,
  releaseSeconds: 0.04,
  peakGain: 0.2,
  masterGain: 0.8,
} as const;

interface PeakInput {
  readonly peakGain: number;
  readonly masterGain: number;
}

/** Worst-case peak level in dBFS before the compressor, which only lowers it. */
export function peakDbfs(tone: PeakInput): number {
  return 20 * Math.log10(tone.peakGain * tone.masterGain);
}

export interface ToneGraph {
  play(startAt: number): void;
}

/** master gain -> compressor -> destination, built once per AudioContext. */
export function buildToneGraph(ctx: AudioContext): ToneGraph {
  const master = ctx.createGain();
  master.gain.value = TONE.masterGain;
  const compressor = ctx.createDynamicsCompressor();
  master.connect(compressor);
  compressor.connect(ctx.destination);
  return {
    play(startAt: number): void {
      const osc = ctx.createOscillator();
      const envelope = ctx.createGain();
      const end = startAt + TONE.onSeconds;
      osc.type = "sine";
      osc.frequency.value = TONE.frequencyHz;
      envelope.gain.setValueAtTime(0, startAt);
      envelope.gain.linearRampToValueAtTime(TONE.peakGain, startAt + TONE.attackSeconds);
      envelope.gain.linearRampToValueAtTime(TONE.peakGain, end - TONE.releaseSeconds);
      envelope.gain.linearRampToValueAtTime(0, end);
      osc.connect(envelope);
      envelope.connect(master);
      osc.start(startAt);
      osc.stop(end + 0.01);
    },
  };
}

export interface ToneEngine {
  play(): Promise<void>;
}

/** The AudioContext is created and resumed on the first call, which must come from a user tap. */
export function createToneEngine(): ToneEngine {
  let ctx: AudioContext | null = null;
  let graph: ToneGraph | null = null;
  return {
    async play(): Promise<void> {
      if (!ctx || !graph) {
        ctx = new AudioContext();
        graph = buildToneGraph(ctx);
      }
      if (ctx.state === "suspended") await ctx.resume();
      graph.play(ctx.currentTime + 0.02);
    },
  };
}
