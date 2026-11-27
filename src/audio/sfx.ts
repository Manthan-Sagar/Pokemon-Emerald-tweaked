import type { SfxId } from '../types';
import {
  applyInstrumentWaveform,
  expRampAudioParam,
  linearRampAudioParam,
  noteToFreq,
  registerActiveSource,
  scheduleMelodicNote,
  scheduleNoiseBurst,
  setAudioParam,
} from './synth';
import type {
  AudioContextLike,
  AudioNodeLike,
  AudioScheduledSourceLike,
  ChannelInstrument,
} from './types';

export const ALL_SFX_IDS: readonly SfxId[] = [
  'cursor',
  'confirm',
  'cancel',
  'bump',
  'door',
  'stairs',
  'ledge',
  'save',
  'heal',
  'item_get',
  'badge_get',
  'level_up',
  'exp_tick',
  'hit_normal',
  'hit_super',
  'hit_weak',
  'faint',
  'run',
  'pokeball_throw',
  'pokeball_shake',
  'pokeball_click',
  'catch_success',
  'exclamation',
  'stat_up',
  'stat_down',
  'shiny',
  'cry',
];

function playTone(params: {
  ctx: AudioContextLike;
  dest: AudioNodeLike;
  instrument: ChannelInstrument;
  freqStart: number;
  freqEnd?: number;
  startTime: number;
  durationSec: number;
  gain: number;
  activeNodes?: Set<AudioScheduledSourceLike>;
}): void {
  const {
    ctx,
    dest,
    instrument,
    freqStart,
    freqEnd,
    startTime,
    durationSec,
    gain,
    activeNodes,
  } = params;
  const osc = ctx.createOscillator();
  const env = ctx.createGain();
  applyInstrumentWaveform(ctx, osc, instrument);

  setAudioParam(osc.frequency, freqStart, startTime);
  if (freqEnd !== undefined && freqEnd !== freqStart) {
    expRampAudioParam(osc.frequency, freqEnd, startTime + durationSec);
  }

  const attack = Math.min(0.005, durationSec * 0.25);
  setAudioParam(env.gain, 0.0001, startTime);
  linearRampAudioParam(env.gain, gain, startTime + attack);
  expRampAudioParam(env.gain, 0.0001, startTime + durationSec);

  osc.connect(env);
  env.connect(dest);
  registerActiveSource(osc, activeNodes);
  osc.start(startTime);
  osc.stop(startTime + durationSec + 0.01);
}

function playNotesSequence(params: {
  ctx: AudioContextLike;
  dest: AudioNodeLike;
  instrument: ChannelInstrument;
  notes: readonly { note: string; offsetSec: number; durationSec: number; gain?: number }[];
  baseTime: number;
  defaultGain: number;
  pan?: number;
  stereoEnabled?: boolean;
  activeNodes?: Set<AudioScheduledSourceLike>;
}): void {
  const {
    ctx,
    dest,
    instrument,
    notes,
    baseTime,
    defaultGain,
    pan = 0,
    stereoEnabled = true,
    activeNodes,
  } = params;

  for (const entry of notes) {
    const freq = noteToFreq(entry.note);
    if (!freq) continue;
    scheduleMelodicNote({
      ctx,
      dest,
      instrument,
      freq,
      startTime: baseTime + entry.offsetSec,
      durationSec: entry.durationSec,
      gain: entry.gain ?? defaultGain,
      pan,
      stereoEnabled,
      activeNodes,
    });
  }
}

/** Synthesizes any SfxId onto the given Web Audio destination node. */
export function playSfxSynth(params: {
  ctx: AudioContextLike;
  dest: AudioNodeLike;
  sfx: SfxId;
  stereoEnabled?: boolean;
  activeNodes?: Set<AudioScheduledSourceLike>;
}): void {
  const { ctx, dest, sfx, stereoEnabled = true, activeNodes } = params;
  const now = ctx.currentTime + 0.004;

  switch (sfx) {
    case 'cursor':
      playTone({
        ctx,
        dest,
        instrument: 'pulse25',
        freqStart: 1050,
        freqEnd: 1320,
        startTime: now,
        durationSec: 0.038,
        gain: 0.16,
        activeNodes,
      });
      break;

    case 'confirm':
      playTone({
        ctx,
        dest,
        instrument: 'pulse25',
        freqStart: 1046.5, // C6
        startTime: now,
        durationSec: 0.042,
        gain: 0.18,
        activeNodes,
      });
      playTone({
        ctx,
        dest,
        instrument: 'pulse25',
        freqStart: 1567.98, // G6
        startTime: now + 0.042,
        durationSec: 0.068,
        gain: 0.2,
        activeNodes,
      });
      break;

    case 'cancel':
      playTone({
        ctx,
        dest,
        instrument: 'pulse50',
        freqStart: 783.99, // G5
        startTime: now,
        durationSec: 0.042,
        gain: 0.16,
        activeNodes,
      });
      playTone({
        ctx,
        dest,
        instrument: 'pulse50',
        freqStart: 523.25, // C5
        startTime: now + 0.04,
        durationSec: 0.07,
        gain: 0.16,
        activeNodes,
      });
      break;

    case 'bump':
      playTone({
        ctx,
        dest,
        instrument: 'triangle',
        freqStart: 120,
        freqEnd: 52,
        startTime: now,
        durationSec: 0.095,
        gain: 0.3,
        activeNodes,
      });
      scheduleNoiseBurst({
        ctx,
        dest,
        startTime: now,
        durationSec: 0.055,
        gain: 0.12,
        filterType: 'lowpass',
        filterFreq: 420,
        activeNodes,
      });
      break;

    case 'door':
      scheduleNoiseBurst({
        ctx,
        dest,
        startTime: now,
        durationSec: 0.18,
        gain: 0.16,
        filterType: 'bandpass',
        filterFreq: 750,
        filterQ: 1.1,
        activeNodes,
      });
      playTone({
        ctx,
        dest,
        instrument: 'triangle',
        freqStart: 320,
        freqEnd: 160,
        startTime: now + 0.02,
        durationSec: 0.14,
        gain: 0.15,
        activeNodes,
      });
      break;

    case 'stairs':
      for (let i = 0; i < 4; i++) {
        const offset = i * 0.06;
        playTone({
          ctx,
          dest,
          instrument: 'triangle',
          freqStart: 220 + i * 45,
          freqEnd: 130 + i * 25,
          startTime: now + offset,
          durationSec: 0.048,
          gain: 0.15,
          activeNodes,
        });
        scheduleNoiseBurst({
          ctx,
          dest,
          startTime: now + offset,
          durationSec: 0.03,
          gain: 0.08,
          filterType: 'highpass',
          filterFreq: 2200,
          activeNodes,
        });
      }
      break;

    case 'ledge':
      playTone({
        ctx,
        dest,
        instrument: 'triangle',
        freqStart: 270,
        freqEnd: 560,
        startTime: now,
        durationSec: 0.07,
        gain: 0.2,
        activeNodes,
      });
      playTone({
        ctx,
        dest,
        instrument: 'triangle',
        freqStart: 560,
        freqEnd: 190,
        startTime: now + 0.07,
        durationSec: 0.11,
        gain: 0.22,
        activeNodes,
      });
      break;

    case 'save':
      playNotesSequence({
        ctx,
        dest,
        instrument: 'pulse25',
        baseTime: now,
        defaultGain: 0.17,
        stereoEnabled,
        activeNodes,
        notes: [
          { note: 'G5', offsetSec: 0, durationSec: 0.08 },
          { note: 'B5', offsetSec: 0.075, durationSec: 0.08 },
          { note: 'D6', offsetSec: 0.15, durationSec: 0.08 },
          { note: 'G6', offsetSec: 0.225, durationSec: 0.26, gain: 0.2 },
        ],
      });
      break;

    case 'heal':
      // Classic 5-note Pokémon Center chime: B4 - B4 - B4 - G#4 - E5
      playNotesSequence({
        ctx,
        dest,
        instrument: 'pulse25',
        baseTime: now,
        defaultGain: 0.19,
        pan: -0.08,
        stereoEnabled,
        activeNodes,
        notes: [
          { note: 'B4', offsetSec: 0, durationSec: 0.16 },
          { note: 'B4', offsetSec: 0.19, durationSec: 0.16 },
          { note: 'B4', offsetSec: 0.38, durationSec: 0.16 },
          { note: 'G#4', offsetSec: 0.57, durationSec: 0.16 },
          { note: 'E5', offsetSec: 0.76, durationSec: 0.42, gain: 0.22 },
        ],
      });
      playNotesSequence({
        ctx,
        dest,
        instrument: 'pulse12',
        baseTime: now,
        defaultGain: 0.09,
        pan: 0.15,
        stereoEnabled,
        activeNodes,
        notes: [
          { note: 'E4', offsetSec: 0, durationSec: 0.16 },
          { note: 'E4', offsetSec: 0.19, durationSec: 0.16 },
          { note: 'E4', offsetSec: 0.38, durationSec: 0.16 },
          { note: 'E4', offsetSec: 0.57, durationSec: 0.16 },
          { note: 'G#4', offsetSec: 0.76, durationSec: 0.42 },
        ],
      });
      break;

    case 'item_get':
      playNotesSequence({
        ctx,
        dest,
        instrument: 'pulse25',
        baseTime: now,
        defaultGain: 0.18,
        stereoEnabled,
        activeNodes,
        notes: [
          { note: 'C5', offsetSec: 0, durationSec: 0.09 },
          { note: 'E5', offsetSec: 0.09, durationSec: 0.09 },
          { note: 'G5', offsetSec: 0.18, durationSec: 0.09 },
          { note: 'C6', offsetSec: 0.28, durationSec: 0.32, gain: 0.21 },
        ],
      });
      break;

    case 'badge_get':
      playNotesSequence({
        ctx,
        dest,
        instrument: 'brass',
        baseTime: now,
        defaultGain: 0.2,
        pan: -0.05,
        stereoEnabled,
        activeNodes,
        notes: [
          { note: 'D5', offsetSec: 0, durationSec: 0.11 },
          { note: 'F#5', offsetSec: 0.11, durationSec: 0.11 },
          { note: 'A5', offsetSec: 0.22, durationSec: 0.11 },
          { note: 'D6', offsetSec: 0.34, durationSec: 0.18 },
          { note: 'B5', offsetSec: 0.54, durationSec: 0.12 },
          { note: 'C#6', offsetSec: 0.67, durationSec: 0.12 },
          { note: 'D6', offsetSec: 0.8, durationSec: 0.5, gain: 0.24 },
        ],
      });
      playNotesSequence({
        ctx,
        dest,
        instrument: 'pulse25',
        baseTime: now,
        defaultGain: 0.11,
        pan: 0.18,
        stereoEnabled,
        activeNodes,
        notes: [
          { note: 'A4', offsetSec: 0, durationSec: 0.11 },
          { note: 'D5', offsetSec: 0.11, durationSec: 0.11 },
          { note: 'F#5', offsetSec: 0.22, durationSec: 0.11 },
          { note: 'A5', offsetSec: 0.34, durationSec: 0.18 },
          { note: 'G5', offsetSec: 0.54, durationSec: 0.12 },
          { note: 'A5', offsetSec: 0.67, durationSec: 0.12 },
          { note: 'F#5', offsetSec: 0.8, durationSec: 0.5 },
        ],
      });
      break;

    case 'level_up':
      playNotesSequence({
        ctx,
        dest,
        instrument: 'pulse25',
        baseTime: now,
        defaultGain: 0.18,
        stereoEnabled,
        activeNodes,
        notes: [
          { note: 'G4', offsetSec: 0, durationSec: 0.075 },
          { note: 'A4', offsetSec: 0.075, durationSec: 0.075 },
          { note: 'B4', offsetSec: 0.15, durationSec: 0.075 },
          { note: 'D5', offsetSec: 0.225, durationSec: 0.09 },
          { note: 'G5', offsetSec: 0.32, durationSec: 0.28, gain: 0.21 },
        ],
      });
      break;

    case 'exp_tick':
      playTone({
        ctx,
        dest,
        instrument: 'pulse12',
        freqStart: 1580,
        freqEnd: 1760,
        startTime: now,
        durationSec: 0.022,
        gain: 0.09,
        activeNodes,
      });
      break;

    case 'hit_normal':
      scheduleNoiseBurst({
        ctx,
        dest,
        startTime: now,
        durationSec: 0.13,
        gain: 0.24,
        filterType: 'bandpass',
        filterFreq: 1100,
        metallic: true,
        activeNodes,
      });
      playTone({
        ctx,
        dest,
        instrument: 'triangle',
        freqStart: 210,
        freqEnd: 65,
        startTime: now,
        durationSec: 0.12,
        gain: 0.28,
        activeNodes,
      });
      break;

    case 'hit_super':
      scheduleNoiseBurst({
        ctx,
        dest,
        startTime: now,
        durationSec: 0.22,
        gain: 0.24,
        filterType: 'bandpass',
        filterFreq: 1650,
        metallic: true,
        activeNodes,
      });
      playTone({
        ctx,
        dest,
        instrument: 'sawtooth',
        freqStart: 360,
        freqEnd: 70,
        startTime: now,
        durationSec: 0.14,
        gain: 0.18,
        activeNodes,
      });
      playTone({
        ctx,
        dest,
        instrument: 'triangle',
        freqStart: 240,
        freqEnd: 55,
        startTime: now + 0.09,
        durationSec: 0.16,
        gain: 0.26,
        activeNodes,
      });
      break;

    case 'hit_weak':
      scheduleNoiseBurst({
        ctx,
        dest,
        startTime: now,
        durationSec: 0.075,
        gain: 0.14,
        filterType: 'lowpass',
        filterFreq: 680,
        activeNodes,
      });
      playTone({
        ctx,
        dest,
        instrument: 'triangle',
        freqStart: 150,
        freqEnd: 95,
        startTime: now,
        durationSec: 0.075,
        gain: 0.18,
        activeNodes,
      });
      break;

    case 'faint':
      playTone({
        ctx,
        dest,
        instrument: 'pulse50',
        freqStart: 420,
        freqEnd: 65,
        startTime: now,
        durationSec: 0.48,
        gain: 0.2,
        activeNodes,
      });
      scheduleNoiseBurst({
        ctx,
        dest,
        startTime: now + 0.12,
        durationSec: 0.36,
        gain: 0.12,
        filterType: 'lowpass',
        filterFreq: 900,
        metallic: true,
        activeNodes,
      });
      break;

    case 'run':
      for (let i = 0; i < 4; i++) {
        const offset = i * 0.055;
        scheduleNoiseBurst({
          ctx,
          dest,
          startTime: now + offset,
          durationSec: 0.04,
          gain: 0.14,
          filterType: 'highpass',
          filterFreq: 1800 + i * 500,
          activeNodes,
        });
        playTone({
          ctx,
          dest,
          instrument: 'pulse12',
          freqStart: 320 + i * 95,
          freqEnd: 460 + i * 110,
          startTime: now + offset,
          durationSec: 0.045,
          gain: 0.1,
          activeNodes,
        });
      }
      break;

    case 'pokeball_throw':
      playTone({
        ctx,
        dest,
        instrument: 'pulse12',
        freqStart: 340,
        freqEnd: 980,
        startTime: now,
        durationSec: 0.2,
        gain: 0.16,
        activeNodes,
      });
      scheduleNoiseBurst({
        ctx,
        dest,
        startTime: now,
        durationSec: 0.16,
        gain: 0.1,
        filterType: 'highpass',
        filterFreq: 2400,
        activeNodes,
      });
      break;

    case 'pokeball_shake':
      playTone({
        ctx,
        dest,
        instrument: 'triangle',
        freqStart: 392,
        freqEnd: 440,
        startTime: now,
        durationSec: 0.06,
        gain: 0.2,
        activeNodes,
      });
      playTone({
        ctx,
        dest,
        instrument: 'triangle',
        freqStart: 440,
        freqEnd: 349,
        startTime: now + 0.065,
        durationSec: 0.08,
        gain: 0.18,
        activeNodes,
      });
      break;

    case 'pokeball_click':
      playTone({
        ctx,
        dest,
        instrument: 'pulse25',
        freqStart: 1280,
        freqEnd: 880,
        startTime: now,
        durationSec: 0.055,
        gain: 0.18,
        activeNodes,
      });
      scheduleNoiseBurst({
        ctx,
        dest,
        startTime: now,
        durationSec: 0.03,
        gain: 0.14,
        filterType: 'highpass',
        filterFreq: 4200,
        activeNodes,
      });
      break;

    case 'catch_success':
      playNotesSequence({
        ctx,
        dest,
        instrument: 'pulse25',
        baseTime: now,
        defaultGain: 0.19,
        pan: -0.06,
        stereoEnabled,
        activeNodes,
        notes: [
          { note: 'C5', offsetSec: 0, durationSec: 0.1 },
          { note: 'E5', offsetSec: 0.11, durationSec: 0.1 },
          { note: 'G5', offsetSec: 0.22, durationSec: 0.1 },
          { note: 'C6', offsetSec: 0.34, durationSec: 0.18 },
          { note: 'A5', offsetSec: 0.54, durationSec: 0.11 },
          { note: 'B5', offsetSec: 0.66, durationSec: 0.11 },
          { note: 'C6', offsetSec: 0.78, durationSec: 0.45, gain: 0.22 },
        ],
      });
      playNotesSequence({
        ctx,
        dest,
        instrument: 'pulse12',
        baseTime: now,
        defaultGain: 0.1,
        pan: 0.16,
        stereoEnabled,
        activeNodes,
        notes: [
          { note: 'G4', offsetSec: 0, durationSec: 0.1 },
          { note: 'C5', offsetSec: 0.11, durationSec: 0.1 },
          { note: 'E5', offsetSec: 0.22, durationSec: 0.1 },
          { note: 'G5', offsetSec: 0.34, durationSec: 0.18 },
          { note: 'F5', offsetSec: 0.54, durationSec: 0.11 },
          { note: 'G5', offsetSec: 0.66, durationSec: 0.11 },
          { note: 'E5', offsetSec: 0.78, durationSec: 0.45 },
        ],
      });
      break;

    case 'exclamation':
      playTone({
        ctx,
        dest,
        instrument: 'pulse25',
        freqStart: 880,
        startTime: now,
        durationSec: 0.055,
        gain: 0.2,
        activeNodes,
      });
      playTone({
        ctx,
        dest,
        instrument: 'pulse25',
        freqStart: 1760,
        startTime: now + 0.055,
        durationSec: 0.14,
        gain: 0.22,
        activeNodes,
      });
      break;

    case 'stat_up':
      playTone({
        ctx,
        dest,
        instrument: 'pulse25',
        freqStart: 523.25,
        freqEnd: 1046.5,
        startTime: now,
        durationSec: 0.22,
        gain: 0.18,
        activeNodes,
      });
      break;

    case 'stat_down':
      playTone({
        ctx,
        dest,
        instrument: 'pulse50',
        freqStart: 698.46,
        freqEnd: 293.66,
        startTime: now,
        durationSec: 0.24,
        gain: 0.17,
        activeNodes,
      });
      break;

    case 'shiny':
      playNotesSequence({
        ctx,
        dest,
        instrument: 'pulse12',
        baseTime: now,
        defaultGain: 0.13,
        stereoEnabled,
        activeNodes,
        notes: [
          { note: 'E6', offsetSec: 0, durationSec: 0.07 },
          { note: 'G#6', offsetSec: 0.06, durationSec: 0.07 },
          { note: 'B6', offsetSec: 0.12, durationSec: 0.07 },
          { note: 'E7', offsetSec: 0.18, durationSec: 0.16, gain: 0.15 },
          { note: 'B6', offsetSec: 0.28, durationSec: 0.07 },
          { note: 'E7', offsetSec: 0.34, durationSec: 0.26, gain: 0.15 },
        ],
      });
      break;

    case 'cry':
      playCrySynth({ ctx, dest, dexNumber: 252, activeNodes });
      break;
  }
}

interface CryProfile {
  baseFreq: number;
  midFreq: number;
  endFreq: number;
  durationSec: number;
  vibratoHz: number;
  instrument: ChannelInstrument;
  noiseMix: number;
}

const SIGNATURE_CRIES: Record<number, Partial<CryProfile>> = {
  // Treecko / Grovyle / Sceptile
  252: { baseFreq: 680, midFreq: 960, endFreq: 520, durationSec: 0.26, instrument: 'pulse25' },
  253: { baseFreq: 560, midFreq: 860, endFreq: 420, durationSec: 0.31, instrument: 'pulse25' },
  254: { baseFreq: 420, midFreq: 690, endFreq: 310, durationSec: 0.36, instrument: 'sawtooth', noiseMix: 0.1 },
  // Torchic / Combusken / Blaziken
  255: { baseFreq: 880, midFreq: 1220, endFreq: 940, durationSec: 0.23, instrument: 'pulse12' },
  256: { baseFreq: 620, midFreq: 920, endFreq: 580, durationSec: 0.3, instrument: 'pulse25' },
  257: { baseFreq: 380, midFreq: 740, endFreq: 300, durationSec: 0.38, instrument: 'brass', noiseMix: 0.12 },
  // Mudkip / Marshtomp / Swampert
  258: { baseFreq: 540, midFreq: 720, endFreq: 480, durationSec: 0.24, instrument: 'pulse50' },
  259: { baseFreq: 400, midFreq: 540, endFreq: 330, durationSec: 0.3, instrument: 'pulse50', noiseMix: 0.08 },
  260: { baseFreq: 250, midFreq: 390, endFreq: 200, durationSec: 0.38, instrument: 'sawtooth', noiseMix: 0.14 },
  // Pikachu
  25: { baseFreq: 780, midFreq: 1180, endFreq: 980, durationSec: 0.25, instrument: 'pulse25' },
  // Ralts / Gardevoir
  280: { baseFreq: 760, midFreq: 980, endFreq: 840, durationSec: 0.26, instrument: 'pulse12' },
  282: { baseFreq: 580, midFreq: 920, endFreq: 720, durationSec: 0.36, instrument: 'pulse25' },
  // Kyogre / Groudon / Rayquaza
  382: { baseFreq: 210, midFreq: 340, endFreq: 150, durationSec: 0.45, instrument: 'brass', noiseMix: 0.15 },
  383: { baseFreq: 155, midFreq: 260, endFreq: 115, durationSec: 0.48, instrument: 'sawtooth', noiseMix: 0.18 },
  384: { baseFreq: 280, midFreq: 640, endFreq: 220, durationSec: 0.48, instrument: 'brass', noiseMix: 0.16 },
};

function buildCryProfile(dexNumber: number): CryProfile {
  const safeDex = Number.isFinite(dexNumber) ? Math.max(1, Math.floor(dexNumber)) : 252;
  const hash = ((safeDex * 2654435761) >>> 0) % 1000;
  const baseFreq = 260 + (hash % 520);
  const sweepDir = hash % 3 === 0 ? 0.72 : 1.38;
  const endDir = hash % 2 === 0 ? 0.76 : 1.18;
  const instruments: ChannelInstrument[] = ['pulse25', 'pulse12', 'pulse50', 'sawtooth', 'brass'];

  const preset = SIGNATURE_CRIES[safeDex];
  return {
    baseFreq: preset?.baseFreq ?? baseFreq,
    midFreq: preset?.midFreq ?? Math.max(120, Math.min(1600, baseFreq * sweepDir)),
    endFreq: preset?.endFreq ?? Math.max(100, Math.min(1500, baseFreq * endDir)),
    durationSec: preset?.durationSec ?? 0.24 + ((hash % 18) / 100),
    vibratoHz: preset?.vibratoHz ?? 18 + (hash % 24),
    instrument: preset?.instrument ?? instruments[hash % instruments.length],
    noiseMix: preset?.noiseMix ?? ((hash % 5) === 0 ? 0.1 : 0.04),
  };
}

/** Synthesizes a species-specific GBA Pokémon cry from a Pokédex number. */
export function playCrySynth(params: {
  ctx: AudioContextLike;
  dest: AudioNodeLike;
  dexNumber?: number;
  activeNodes?: Set<AudioScheduledSourceLike>;
}): void {
  const { ctx, dest, dexNumber = 252, activeNodes } = params;
  const profile = buildCryProfile(dexNumber);
  const now = ctx.currentTime + 0.004;
  const midTime = now + profile.durationSec * 0.42;
  const endTime = now + profile.durationSec;

  const osc = ctx.createOscillator();
  const env = ctx.createGain();
  applyInstrumentWaveform(ctx, osc, profile.instrument);

  setAudioParam(osc.frequency, profile.baseFreq, now);
  linearRampAudioParam(osc.frequency, profile.midFreq, midTime);
  expRampAudioParam(osc.frequency, profile.endFreq, endTime);

  // Add secondary harmonic/FM modulation voice for authentic GBA cry rasp.
  const subOsc = ctx.createOscillator();
  const subEnv = ctx.createGain();
  subOsc.type = 'square';
  setAudioParam(subOsc.frequency, profile.baseFreq * 1.5, now);
  linearRampAudioParam(subOsc.frequency, profile.midFreq * 1.25, midTime);
  expRampAudioParam(subOsc.frequency, profile.endFreq * 0.9, endTime);

  setAudioParam(env.gain, 0.0001, now);
  linearRampAudioParam(env.gain, 0.2, now + 0.014);
  linearRampAudioParam(env.gain, 0.16, midTime);
  expRampAudioParam(env.gain, 0.0001, endTime);

  setAudioParam(subEnv.gain, 0.0001, now);
  linearRampAudioParam(subEnv.gain, 0.08, now + 0.015);
  expRampAudioParam(subEnv.gain, 0.0001, endTime);

  osc.connect(env);
  env.connect(dest);
  subOsc.connect(subEnv);
  subEnv.connect(dest);

  registerActiveSource(osc, activeNodes);
  registerActiveSource(subOsc, activeNodes);
  osc.start(now);
  osc.stop(endTime + 0.015);
  subOsc.start(now);
  subOsc.stop(endTime + 0.015);

  if (profile.noiseMix > 0) {
    scheduleNoiseBurst({
      ctx,
      dest,
      startTime: now + 0.01,
      durationSec: profile.durationSec * 0.7,
      gain: profile.noiseMix,
      filterType: 'bandpass',
      filterFreq: profile.midFreq * 1.6,
      filterQ: 1.5,
      metallic: true,
      activeNodes,
    });
  }
}
