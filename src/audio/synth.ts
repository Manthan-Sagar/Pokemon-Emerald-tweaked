import type {
  AudioBufferLike,
  AudioContextLike,
  AudioNodeLike,
  AudioParamLike,
  AudioScheduledSourceLike,
  ChannelInstrument,
  CompiledMelodicChannel,
  CompiledPercussionChannel,
  CompiledTrack,
  MelodicChannelConfig,
  NoteStep,
  OscillatorNodeLike,
  PercussionChannelConfig,
  PercussionKind,
  TrackDefinition,
} from './types';

const NOTE_SEMITONES: Record<string, number> = {
  C: 0,
  D: 2,
  E: 4,
  F: 5,
  G: 7,
  A: 9,
  B: 11,
};

const VALID_PERC_HITS = new Set<PercussionKind>(['K', 'S', 'H', 'O', 'C', 'T']);

/** Converts pitch notation such as 'C4', 'F#5', or 'Bb3' to a MIDI note number. */
export function noteToMidi(note: string): number | null {
  const match = /^([A-Ga-g])([#b]?)(-?\d+)$/.exec(note.trim());
  if (!match) return null;

  const letter = match[1].toUpperCase();
  const accidental = match[2];
  const octave = Number(match[3]);
  const base = NOTE_SEMITONES[letter];
  if (base === undefined || !Number.isFinite(octave)) return null;

  let semitone = base;
  if (accidental === '#') semitone += 1;
  if (accidental === 'b') semitone -= 1;

  return (octave + 1) * 12 + semitone;
}

/** Converts a MIDI note number to frequency in Hz (A4 = 440 Hz). */
export function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/** Converts a note string such as 'A4' or 'Eb5' directly to Hz. */
export function noteToFreq(note: string): number | null {
  const midi = noteToMidi(note);
  return midi === null ? null : midiToFreq(midi);
}

/**
 * Parses a readable tracker pattern string into step-indexed note events.
 * Syntax:
 * - `|` bar separators (ignored)
 * - `.` or `R` single-step rest (`R:N` for N-step rest)
 * - `-` sustain/extend previous note by 1 step
 * - `<Note>(:<Dur>)?([!*~])?` e.g. `E5`, `G#4:2`, `C5:4~`, `F5!`
 */
export function parseMelodicPattern(
  pattern: string,
  defaultGate: number = 0.85,
): readonly (NoteStep | null)[] {
  const tokens = pattern.trim().split(/\s+/).filter(Boolean);
  const steps: (NoteStep | null)[] = [];
  let lastNoteIndex = -1;

  for (const token of tokens) {
    if (token === '|') continue;

    if (token === '-') {
      if (lastNoteIndex >= 0) {
        const prev = steps[lastNoteIndex];
        if (prev) {
          steps[lastNoteIndex] = {
            ...prev,
            durationSteps: prev.durationSteps + 1,
          };
        }
      }
      steps.push(null);
      continue;
    }

    const restMatch = /^(?:\.|R)(?::(\d+))?$/i.exec(token);
    if (restMatch) {
      const count = restMatch[1] ? Math.max(1, Number(restMatch[1])) : 1;
      lastNoteIndex = -1;
      for (let i = 0; i < count; i++) {
        steps.push(null);
      }
      continue;
    }

    const noteMatch = /^([A-Ga-g][#b]?-?\d+)(?::(\d+))?([!*~])?$/.exec(token);
    if (!noteMatch) {
      throw new Error(`Invalid melodic pattern token "${token}"`);
    }

    const freq = noteToFreq(noteMatch[1]);
    if (freq === null) {
      throw new Error(`Unrecognized note "${noteMatch[1]}" in pattern`);
    }

    const durationSteps = noteMatch[2] ? Math.max(1, Number(noteMatch[2])) : 1;
    const articulation = noteMatch[3];
    let gainScale = 1;
    let gate = defaultGate;
    if (articulation === '!') {
      gainScale = 1.25;
    } else if (articulation === '*') {
      gate = Math.min(defaultGate, 0.5);
    } else if (articulation === '~') {
      gate = 0.98;
    }

    lastNoteIndex = steps.length;
    steps.push({ freq, durationSteps, gainScale, gate });
    for (let i = 1; i < durationSteps; i++) {
      steps.push(null);
    }
  }

  return steps;
}

/**
 * Parses a percussion pattern string (`K`, `S`, `H`, `O`, `C`, `T`, `+` combos, `.` rest, `|` bar).
 */
export function parsePercussionPattern(
  pattern: string,
): readonly (readonly PercussionKind[] | null)[] {
  const tokens = pattern.trim().split(/\s+/).filter(Boolean);
  const steps: (readonly PercussionKind[] | null)[] = [];

  for (const token of tokens) {
    if (token === '|') continue;
    if (token === '.' || token === 'R' || token === '-') {
      steps.push(null);
      continue;
    }
    const parts = token.split('+').filter(Boolean);
    const hits: PercussionKind[] = [];
    for (const part of parts) {
      const upper = part.toUpperCase() as PercussionKind;
      if (!VALID_PERC_HITS.has(upper)) {
        throw new Error(`Invalid percussion token "${token}"`);
      }
      hits.push(upper);
    }
    steps.push(hits.length > 0 ? hits : null);
  }

  return steps;
}

function compileMelodicChannel(cfg: MelodicChannelConfig): CompiledMelodicChannel {
  const defaultGate = cfg.gate ?? (cfg.instrument === 'triangle' ? 0.88 : 0.85);
  return {
    instrument: cfg.instrument,
    volume: cfg.volume,
    defaultGate,
    pan: cfg.pan ?? 0,
    steps: parseMelodicPattern(cfg.pattern, defaultGate),
  };
}

function compilePercussionChannel(cfg: PercussionChannelConfig): CompiledPercussionChannel {
  return {
    volume: cfg.volume,
    steps: parsePercussionPattern(cfg.pattern),
  };
}

/** Compiles a declarative TrackDefinition into a ready-to-schedule CompiledTrack. */
export function compileTrack(def: TrackDefinition): CompiledTrack {
  const pulse1 = compileMelodicChannel(def.pulse1);
  const pulse2 = def.pulse2 ? compileMelodicChannel(def.pulse2) : undefined;
  const bass = def.bass ? compileMelodicChannel(def.bass) : undefined;
  const brass = def.brass ? compileMelodicChannel(def.brass) : undefined;
  const perc = def.perc ? compilePercussionChannel(def.perc) : undefined;

  const lengths = [
    pulse1.steps.length,
    pulse2?.steps.length ?? 0,
    bass?.steps.length ?? 0,
    brass?.steps.length ?? 0,
    perc?.steps.length ?? 0,
  ];
  const totalSteps = Math.max(1, ...lengths);
  const stepSec = 60 / def.bpm / def.stepsPerBeat;
  const loop = def.loop ?? true;
  const loopStartStep = Math.max(0, Math.min(totalSteps - 1, def.loopStartStep ?? 0));

  return {
    id: def.id,
    bpm: def.bpm,
    stepsPerBeat: def.stepsPerBeat,
    stepSec,
    totalSteps,
    loop,
    loopStartStep,
    pulse1,
    pulse2,
    bass,
    brass,
    perc,
  };
}

/** Sets an AudioParam safely across both real Web Audio nodes and minimal test doubles. */
export function setAudioParam(param: AudioParamLike, value: number, time: number): void {
  param.value = value;
  param.setValueAtTime?.(value, time);
}

/** Schedules a linear ramp safely across real Web Audio nodes and minimal test doubles. */
export function linearRampAudioParam(param: AudioParamLike, value: number, time: number): void {
  if (typeof param.linearRampToValueAtTime === 'function') {
    param.linearRampToValueAtTime(value, time);
  } else {
    param.value = value;
  }
}

/** Schedules an exponential ramp safely (clamping target > 0). */
export function expRampAudioParam(param: AudioParamLike, value: number, time: number): void {
  const safeVal = Math.max(0.0001, value);
  if (typeof param.exponentialRampToValueAtTime === 'function') {
    param.exponentialRampToValueAtTime(safeVal, time);
  } else {
    param.value = safeVal;
  }
}

/** Cached PeriodicWave and noise buffers bound to a specific AudioContext instance. */
export interface SynthCache {
  pulse12?: PeriodicWave;
  pulse25?: PeriodicWave;
  pulse50?: PeriodicWave;
  brassWave?: PeriodicWave;
  whiteNoise?: AudioBufferLike | null;
  lfsrNoise?: AudioBufferLike | null;
}

const synthCaches = new WeakMap<AudioContextLike, SynthCache>();

function getSynthCache(ctx: AudioContextLike): SynthCache {
  let cache = synthCaches.get(ctx);
  if (!cache) {
    cache = {};
    synthCaches.set(ctx, cache);
  }
  return cache;
}

function buildPulseWave(ctx: AudioContextLike, duty: number): PeriodicWave | undefined {
  if (typeof ctx.createPeriodicWave !== 'function') return undefined;
  const harmonics = 28;
  const real = new Float32Array(harmonics + 1);
  const imag = new Float32Array(harmonics + 1);
  for (let n = 1; n <= harmonics; n++) {
    // Lanczos sigma + gentle GBA DAC rolloff tames harsh upper-harmonic aliasing while keeping pulse duty snap.
    const x = (Math.PI * n) / (harmonics + 1);
    const lanczos = Math.sin(x) / x;
    const dacRolloff = 1 / (1 + (n / 18) * (n / 18));
    real[n] = (2 / (Math.PI * n)) * Math.sin(Math.PI * n * duty) * lanczos * dacRolloff;
  }
  try {
    return ctx.createPeriodicWave(real, imag);
  } catch {
    return undefined;
  }
}

function buildBrassWave(ctx: AudioContextLike): PeriodicWave | undefined {
  if (typeof ctx.createPeriodicWave !== 'function') return undefined;
  const harmonics = 12;
  const real = new Float32Array(harmonics + 1);
  const imag = new Float32Array(harmonics + 1);
  // Warm Hoenn horn spectrum with rich fundamental and smoothly tapered upper harmonics.
  const weights = [0, 1.0, 0.74, 0.54, 0.34, 0.24, 0.14, 0.08, 0.045, 0.025, 0.012, 0.006, 0.003];
  for (let n = 1; n <= harmonics; n++) {
    imag[n] = weights[n] ?? 0;
  }
  try {
    return ctx.createPeriodicWave(real, imag);
  } catch {
    return undefined;
  }
}

function getWhiteNoiseBuffer(ctx: AudioContextLike): AudioBufferLike | null {
  const cache = getSynthCache(ctx);
  if (cache.whiteNoise !== undefined) return cache.whiteNoise;
  if (typeof ctx.createBuffer !== 'function') {
    cache.whiteNoise = null;
    return null;
  }
  const sampleRate = ctx.sampleRate ?? 44100;
  const length = Math.max(1024, Math.floor(sampleRate * 0.6));
  const buffer = ctx.createBuffer(1, length, sampleRate);
  const data = buffer.getChannelData?.(0);
  if (data) {
    let seed = 0x517cc1b7;
    for (let i = 0; i < data.length; i++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      data[i] = (seed / 0xffffffff) * 2 - 1;
    }
  }
  cache.whiteNoise = buffer;
  return buffer;
}

function getLfsrNoiseBuffer(ctx: AudioContextLike): AudioBufferLike | null {
  const cache = getSynthCache(ctx);
  if (cache.lfsrNoise !== undefined) return cache.lfsrNoise;
  if (typeof ctx.createBuffer !== 'function') {
    cache.lfsrNoise = null;
    return null;
  }
  const sampleRate = ctx.sampleRate ?? 44100;
  const length = Math.max(1024, Math.floor(sampleRate * 0.5));
  const buffer = ctx.createBuffer(1, length, sampleRate);
  const data = buffer.getChannelData?.(0);
  if (data) {
    // Classic 15-bit GBA/GB LFSR stepped noise texture.
    let lfsr = 0x7fff;
    const holdSamples = Math.max(1, Math.floor(sampleRate / 14000));
    let heldVal = 1;
    for (let i = 0; i < data.length; i++) {
      if (i % holdSamples === 0) {
        const bit = ((lfsr ^ (lfsr >> 1)) & 1) >>> 0;
        lfsr = ((lfsr >> 1) | (bit << 14)) & 0x7fff;
        heldVal = lfsr & 1 ? 0.72 : -0.72;
      }
      data[i] = heldVal;
    }
  }
  cache.lfsrNoise = buffer;
  return buffer;
}

/** Configures an oscillator's waveform for the requested GBA channel instrument. */
export function applyInstrumentWaveform(
  ctx: AudioContextLike,
  osc: OscillatorNodeLike,
  instrument: ChannelInstrument,
): void {
  const cache = getSynthCache(ctx);
  if (instrument === 'pulse12') {
    cache.pulse12 ??= buildPulseWave(ctx, 0.125);
    if (cache.pulse12 && typeof osc.setPeriodicWave === 'function') {
      osc.setPeriodicWave(cache.pulse12);
      return;
    }
    osc.type = 'square';
    return;
  }
  if (instrument === 'pulse25') {
    cache.pulse25 ??= buildPulseWave(ctx, 0.25);
    if (cache.pulse25 && typeof osc.setPeriodicWave === 'function') {
      osc.setPeriodicWave(cache.pulse25);
      return;
    }
    osc.type = 'square';
    return;
  }
  if (instrument === 'brass') {
    cache.brassWave ??= buildBrassWave(ctx);
    if (cache.brassWave && typeof osc.setPeriodicWave === 'function') {
      osc.setPeriodicWave(cache.brassWave);
      return;
    }
    osc.type = 'sawtooth';
    return;
  }
  if (instrument === 'pulse50') {
    cache.pulse50 ??= buildPulseWave(ctx, 0.5);
    if (cache.pulse50 && typeof osc.setPeriodicWave === 'function') {
      osc.setPeriodicWave(cache.pulse50);
      return;
    }
    osc.type = 'square';
    return;
  }
  osc.type = instrument;
}

/** Tracks an active source node and auto-removes it once playback completes. */
export function registerActiveSource(
  source: AudioScheduledSourceLike,
  activeSet?: Set<AudioScheduledSourceLike>,
): void {
  if (!activeSet) return;
  activeSet.add(source);
  source.onended = () => {
    activeSet.delete(source);
  };
}

/** Schedules a single melodic note on the requested GBA instrument channel. */
export function scheduleMelodicNote(params: {
  ctx: AudioContextLike;
  dest: AudioNodeLike;
  instrument: ChannelInstrument;
  freq: number;
  startTime: number;
  durationSec: number;
  gain: number;
  pan?: number;
  stereoEnabled?: boolean;
  activeNodes?: Set<AudioScheduledSourceLike>;
}): void {
  const {
    ctx,
    dest,
    instrument,
    freq,
    startTime,
    durationSec,
    gain,
    pan = 0,
    stereoEnabled = true,
    activeNodes,
  } = params;

  if (gain <= 0.0001 || durationSec <= 0.002) return;
  const clampedGain = Math.min(0.95, gain);

  const osc = ctx.createOscillator();
  const env = ctx.createGain();
  applyInstrumentWaveform(ctx, osc, instrument);
  setAudioParam(osc.frequency, freq, startTime);

  const attack =
    instrument === 'brass'
      ? Math.min(0.026, durationSec * 0.24)
      : Math.min(0.006, durationSec * 0.22);
  const release =
    instrument === 'brass'
      ? Math.min(0.045, durationSec * 0.28)
      : instrument === 'triangle'
        ? Math.min(0.03, durationSec * 0.22)
        : Math.min(0.036, durationSec * 0.25);
  const sustainRatio = instrument === 'triangle' ? 0.88 : instrument === 'brass' ? 0.76 : 0.64;
  const peakTime = startTime + attack;
  const decayTime = Math.max(peakTime, startTime + Math.min(durationSec * 0.45, attack + 0.06));
  const releaseStart = Math.max(decayTime, startTime + durationSec - release);
  const stopTime = startTime + durationSec + 0.01;

  setAudioParam(env.gain, 0.0001, startTime);
  linearRampAudioParam(env.gain, clampedGain, peakTime);
  linearRampAudioParam(env.gain, clampedGain * sustainRatio, decayTime);
  if (releaseStart > decayTime) {
    setAudioParam(env.gain, clampedGain * sustainRatio, releaseStart);
  }
  expRampAudioParam(env.gain, 0.0001, stopTime);

  let outputNode: AudioNodeLike = env;
  if (stereoEnabled && Math.abs(pan) > 0.01 && typeof ctx.createStereoPanner === 'function') {
    const panner = ctx.createStereoPanner();
    setAudioParam(panner.pan, Math.max(-1, Math.min(1, pan)), startTime);
    env.connect(panner);
    outputNode = panner;
  }

  osc.connect(env);
  outputNode.connect(dest);

  registerActiveSource(osc, activeNodes);
  osc.start(startTime);
  osc.stop(stopTime);
}

/** Schedules a synthesized noise burst (for percussion or impact/door SFX). */
export function scheduleNoiseBurst(params: {
  ctx: AudioContextLike;
  dest: AudioNodeLike;
  startTime: number;
  durationSec: number;
  gain: number;
  filterType?: BiquadFilterType;
  filterFreq?: number;
  filterQ?: number;
  metallic?: boolean;
  activeNodes?: Set<AudioScheduledSourceLike>;
}): void {
  const {
    ctx,
    dest,
    startTime,
    durationSec,
    gain,
    filterType = 'highpass',
    filterFreq = 1200,
    filterQ = 1,
    metallic = false,
    activeNodes,
  } = params;

  if (typeof ctx.createBufferSource !== 'function') return;
  const buffer = metallic ? getLfsrNoiseBuffer(ctx) : getWhiteNoiseBuffer(ctx);
  if (!buffer) return;

  const src = ctx.createBufferSource();
  src.buffer = buffer;

  const env = ctx.createGain();
  const attack = 0.003;
  setAudioParam(env.gain, 0.0001, startTime);
  linearRampAudioParam(env.gain, gain, startTime + attack);
  expRampAudioParam(env.gain, 0.0001, startTime + durationSec);

  if (typeof ctx.createBiquadFilter === 'function') {
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    setAudioParam(filter.frequency, filterFreq, startTime);
    if (filter.Q) {
      setAudioParam(filter.Q, filterQ, startTime);
    }
    src.connect(filter);
    filter.connect(env);
  } else {
    src.connect(env);
  }

  env.connect(dest);
  registerActiveSource(src, activeNodes);
  src.start(startTime);
  src.stop(startTime + durationSec + 0.01);
}

/** Schedules a GBA percussion channel hit (`K`, `S`, `H`, `O`, `C`, `T`). */
export function schedulePercussionHit(params: {
  ctx: AudioContextLike;
  dest: AudioNodeLike;
  kind: PercussionKind;
  startTime: number;
  volume: number;
  activeNodes?: Set<AudioScheduledSourceLike>;
}): void {
  const { ctx, dest, kind, startTime, volume, activeNodes } = params;
  if (volume <= 0.0001) return;

  switch (kind) {
    case 'K': {
      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      osc.type = 'triangle';
      setAudioParam(osc.frequency, 145, startTime);
      expRampAudioParam(osc.frequency, 44, startTime + 0.085);
      setAudioParam(env.gain, 0.0001, startTime);
      linearRampAudioParam(env.gain, volume * 0.9, startTime + 0.002);
      expRampAudioParam(env.gain, 0.0001, startTime + 0.095);
      osc.connect(env);
      env.connect(dest);
      registerActiveSource(osc, activeNodes);
      osc.start(startTime);
      osc.stop(startTime + 0.1);
      break;
    }
    case 'S': {
      scheduleNoiseBurst({
        ctx,
        dest,
        startTime,
        durationSec: 0.105,
        gain: volume * 0.5,
        filterType: 'bandpass',
        filterFreq: 1750,
        filterQ: 0.9,
        metallic: true,
        activeNodes,
      });
      const body = ctx.createOscillator();
      const bodyEnv = ctx.createGain();
      body.type = 'triangle';
      setAudioParam(body.frequency, 185, startTime);
      expRampAudioParam(body.frequency, 88, startTime + 0.055);
      setAudioParam(bodyEnv.gain, 0.0001, startTime);
      linearRampAudioParam(bodyEnv.gain, volume * 0.42, startTime + 0.002);
      expRampAudioParam(bodyEnv.gain, 0.0001, startTime + 0.065);
      body.connect(bodyEnv);
      bodyEnv.connect(dest);
      registerActiveSource(body, activeNodes);
      body.start(startTime);
      body.stop(startTime + 0.07);
      break;
    }
    case 'H': {
      scheduleNoiseBurst({
        ctx,
        dest,
        startTime,
        durationSec: 0.036,
        gain: volume * 0.25,
        filterType: 'highpass',
        filterFreq: 6800,
        metallic: true,
        activeNodes,
      });
      break;
    }
    case 'O': {
      scheduleNoiseBurst({
        ctx,
        dest,
        startTime,
        durationSec: 0.13,
        gain: volume * 0.3,
        filterType: 'highpass',
        filterFreq: 5600,
        metallic: true,
        activeNodes,
      });
      break;
    }
    case 'C': {
      scheduleNoiseBurst({
        ctx,
        dest,
        startTime,
        durationSec: 0.3,
        gain: volume * 0.36,
        filterType: 'highpass',
        filterFreq: 3800,
        metallic: true,
        activeNodes,
      });
      break;
    }
    case 'T': {
      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      osc.type = 'triangle';
      setAudioParam(osc.frequency, 240, startTime);
      expRampAudioParam(osc.frequency, 115, startTime + 0.075);
      setAudioParam(env.gain, 0.0001, startTime);
      linearRampAudioParam(env.gain, volume * 0.48, startTime + 0.002);
      expRampAudioParam(env.gain, 0.0001, startTime + 0.085);
      osc.connect(env);
      env.connect(dest);
      registerActiveSource(osc, activeNodes);
      osc.start(startTime);
      osc.stop(startTime + 0.09);
      break;
    }
  }
}
