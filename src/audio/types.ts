import type { AudioTrackId } from '../types';

/** Structural Web Audio AudioParam contract compatible with browser AudioParam and test mocks. */
export interface AudioParamLike {
  value: number;
  setValueAtTime?(value: number, startTime: number): unknown;
  linearRampToValueAtTime?(value: number, endTime: number): unknown;
  exponentialRampToValueAtTime?(value: number, endTime: number): unknown;
  setTargetAtTime?(target: number, startTime: number, timeConstant: number): unknown;
  cancelScheduledValues?(cancelTime: number): unknown;
}

/** Structural AudioNode contract compatible with DOM AudioNode and lightweight mocks. */
export interface AudioNodeLike {
  connect(destination: AudioNodeLike): unknown;
  disconnect?(): void;
}

export interface AudioScheduledSourceLike extends AudioNodeLike {
  onended?: ((ev?: unknown) => unknown) | null;
  start(when?: number): void;
  stop(when?: number): void;
}

export interface GainNodeLike extends AudioNodeLike {
  readonly gain: AudioParamLike;
}

export interface OscillatorNodeLike extends AudioScheduledSourceLike {
  type: OscillatorType;
  readonly frequency: AudioParamLike;
  readonly detune?: AudioParamLike;
  setPeriodicWave?(periodicWave: PeriodicWave): void;
}

export interface AudioBufferLike {
  readonly length: number;
  readonly sampleRate: number;
  getChannelData?(channel: number): Float32Array;
}

export interface AudioBufferSourceNodeLike extends AudioScheduledSourceLike {
  buffer: AudioBufferLike | null;
  loop?: boolean;
}

export interface BiquadFilterNodeLike extends AudioNodeLike {
  type: BiquadFilterType;
  readonly frequency: AudioParamLike;
  readonly Q?: AudioParamLike;
}

export interface StereoPannerNodeLike extends AudioNodeLike {
  readonly pan: AudioParamLike;
}

/** Minimal Web Audio API context contract compatible with real AudioContext and test doubles. */
export interface AudioContextLike {
  readonly state?: AudioContextState;
  readonly currentTime: number;
  readonly sampleRate?: number;
  readonly destination: AudioNodeLike;
  resume?(): Promise<void>;
  close?(): Promise<void>;
  createGain(): GainNodeLike;
  createOscillator(): OscillatorNodeLike;
  createBuffer?(numberOfChannels: number, length: number, sampleRate: number): AudioBufferLike;
  createBufferSource?(): AudioBufferSourceNodeLike;
  createBiquadFilter?(): BiquadFilterNodeLike;
  createPeriodicWave?(real: Float32Array, imag: Float32Array): PeriodicWave;
  createStereoPanner?(): StereoPannerNodeLike;
}

/** GBA-inspired PSG & DirectSound channel wave instruments. */
export type ChannelInstrument =
  | 'pulse12'
  | 'pulse25'
  | 'pulse50'
  | 'triangle'
  | 'sawtooth'
  | 'brass';

/** Noise & DPCM-inspired drum hits. */
export type PercussionKind = 'K' | 'S' | 'H' | 'O' | 'C' | 'T';

/** Parsed melodic step event. */
export interface NoteStep {
  readonly freq: number;
  readonly durationSteps: number;
  readonly gainScale: number;
  readonly gate: number;
}

/** Declarative definition for a melodic sequencer channel. */
export interface MelodicChannelConfig {
  readonly instrument: ChannelInstrument;
  readonly volume: number;
  readonly gate?: number;
  readonly pan?: number;
  readonly pattern: string;
}

/** Declarative definition for a percussion noise channel. */
export interface PercussionChannelConfig {
  readonly volume: number;
  readonly pattern: string;
}

/** Full multi-channel chiptune track definition. */
export interface TrackDefinition {
  readonly id: Exclude<AudioTrackId, 'none'>;
  readonly bpm: number;
  readonly stepsPerBeat: number;
  readonly loop?: boolean;
  readonly loopStartStep?: number;
  readonly pulse1: MelodicChannelConfig;
  readonly pulse2?: MelodicChannelConfig;
  readonly bass?: MelodicChannelConfig;
  readonly brass?: MelodicChannelConfig;
  readonly perc?: PercussionChannelConfig;
}

export interface CompiledMelodicChannel {
  readonly instrument: ChannelInstrument;
  readonly volume: number;
  readonly defaultGate: number;
  readonly pan: number;
  readonly steps: readonly (NoteStep | null)[];
}

export interface CompiledPercussionChannel {
  readonly volume: number;
  readonly steps: readonly (readonly PercussionKind[] | null)[];
}

export interface CompiledTrack {
  readonly id: Exclude<AudioTrackId, 'none'>;
  readonly bpm: number;
  readonly stepsPerBeat: number;
  readonly stepSec: number;
  readonly totalSteps: number;
  readonly loop: boolean;
  readonly loopStartStep: number;
  readonly pulse1: CompiledMelodicChannel;
  readonly pulse2?: CompiledMelodicChannel;
  readonly bass?: CompiledMelodicChannel;
  readonly brass?: CompiledMelodicChannel;
  readonly perc?: CompiledPercussionChannel;
}

/** Configuration options for WebAudioController. */
export interface WebAudioControllerOptions {
  /** Initial master volume in [0, 1]. Defaults to 0.7. */
  volume?: number;
  /** Initial mute flag. Defaults to false. */
  muted?: boolean;
  /** Initial sound output mode. Defaults to 'stereo'. */
  soundMode?: 'mono' | 'stereo';
  /** Custom AudioContext factory (defaults to globalThis.AudioContext / webkitAudioContext). */
  audioContextFactory?: () => AudioContext | AudioContextLike | null | undefined;
  /** Whether to attach keydown/pointerdown unlock listeners automatically in browsers. */
  autoAttachUnlockListeners?: boolean;
  /** Lookahead window in seconds for the step sequencer. Defaults to 0.14. */
  scheduleAheadSec?: number;
  /** Scheduler timer interval in milliseconds. Defaults to 35. */
  schedulerIntervalMs?: number;
}
