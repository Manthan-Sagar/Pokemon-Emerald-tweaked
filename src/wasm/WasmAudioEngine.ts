import { WASM_AUDIO_EVENT } from './types';

export interface MidiBendPoint {
  offsetSec: number;
  semis: number;
}

export interface MidiVolumePoint {
  offsetSec: number;
  gain: number;
}

export interface MidiPanPoint {
  offsetSec: number;
  pan: number;
}

export interface MidiNoteEvent {
  startSec: number;
  durSec: number;
  channel: number;
  midiNote: number;
  velocity: number;
  program: number;
  pan: number;
  gain: number;
  bendSemis: number;
  isPerc: boolean;
  tuneSemis?: number;
  modDepth?: number;
  lfoSpeed?: number;
  modType?: number;
  lfoDelay?: number;
  bendPoints?: MidiBendPoint[];
  volPoints?: MidiVolumePoint[];
  panPoints?: MidiPanPoint[];
}

export interface ParsedMidiSong {
  notes: MidiNoteEvent[];
  durationSec: number;
  loopStartSec: number | null;
  loopEndSec: number | null;
}

export interface ParsedWavSample {
  sampleRate: number;
  samples: Float32Array;
  loop?: boolean;
  loopStart?: number;
  loopEnd?: number;
}

interface SongMeta {
  id: number;
  name: string;
  player: number;
  vg?: string;
  masterVol?: number;
  offset: number;
  length: number;
}

interface CryMeta {
  id: number;
  name: string;
  offset: number;
  length: number;
}

interface SampleMeta {
  id: number;
  name: string;
  offset: number;
  length: number;
  rate: number;
  loop: number;
  loopStart: number;
  loopEnd: number;
}

interface KeysplitTable {
  start: number;
  map: number[];
}

type VoiceDefTuple =
  | [0 | 8 | 16, number, number, number, number, number, number, number] // directsound: [type, baseKey, pan, sampleId, att, dec, sus, rel]
  | [1 | 9, number, number, number, number, number, number, number, number] // square1: [type, baseKey, pan, sweep, duty, att, dec, sus, rel]
  | [2 | 10, number, number, number, number, number, number, number] // square2: [type, baseKey, pan, duty, att, dec, sus, rel]
  | [3 | 11, number, number, number, number, number, number, number] // progwave: [type, baseKey, pan, waveId, att, dec, sus, rel]
  | [4 | 12, number, number, number, number, number, number, number] // noise: [type, baseKey, pan, period, att, dec, sus, rel]
  | [64, string, string] // keysplit: [64, subVg, keysplitName]
  | [128, string]; // keysplit_all: [128, subVg]

interface VoiceGroupMeta {
  start: number;
  voices: number[];
}

interface AudioIndex {
  songs: SongMeta[];
  cries: CryMeta[];
  samples?: SampleMeta[];
  progWaves?: number[][];
  keysplits?: Record<string, KeysplitTable>;
  voiceDefs?: VoiceDefTuple[];
  voicegroups?: Record<string, VoiceGroupMeta>;
}

interface CryParams {
  lengthTicks: number;
  reverse: boolean;
  stereo: boolean;
  release: number;
  chorus: number;
  pitchRaw: number;
}

interface ActiveVoiceHandle {
  source: AudioScheduledSourceNode;
  envGain: GainNode;
  panner: StereoPannerNode | null;
  lfoOsc: OscillatorNode | null;
  lfoGain: GainNode | null;
  baseFreqOrRate: number;
  isOsc: boolean;
  initialBendSemis: number;
  basePan: number;
  basePeak: number;
}

interface ActivePlayback {
  player: number;
  songId: number;
  song: ParsedMidiSong;
  vgName: string;
  masterVol: number;
  startTime: number;
  nextNoteIdx: number;
  paused: boolean;
  pausedOffsetSec: number;
  volumeScale: number;
  tempoScale: number;
  pitchSemis: number;
  panOffset: number;
  modDepthOverride: number | null;
  lfoSpeedOverride: number | null;
  fadeGen: number;
  busGain: GainNode;
  nodes: Set<AudioScheduledSourceNode>;
  voices: Set<ActiveVoiceHandle>;
  loopCount: number;
}

export const WASM_MUTE_STORAGE_KEY = 'pokeemerald.wasm.muted.v1';

const GBA_FPS = 59.72750056960583;
const DEFAULT_TEMPO_US = 500_000;
const SCHEDULER_INTERVAL_MS = 35;
const SCHEDULE_AHEAD_SEC = 0.16;
const MAX_ACTIVE_VOICES = 32;
const DEFAULT_VOLUME = 0.55;
const MIN_AUDIO_BUFFER_RATE = 8000;

// GBA m4a NR43 noise frequency lookup table (MIDI keys 21..80)
const GBA_NOISE_TABLE = [
  0xf7, 0xf6, 0xf5, 0xf4, 0xe7, 0xe6, 0xe5, 0xe4, 0xd7, 0xd6, 0xd5, 0xd4,
  0xc7, 0xc6, 0xc5, 0xc4, 0xb7, 0xb6, 0xb5, 0xb4, 0xa7, 0xa6, 0xa5, 0xa4,
  0x97, 0x96, 0x95, 0x94, 0x87, 0x86, 0x85, 0x84, 0x77, 0x76, 0x75, 0x74,
  0x67, 0x66, 0x65, 0x64, 0x57, 0x56, 0x55, 0x54, 0x47, 0x46, 0x45, 0x44,
  0x37, 0x36, 0x35, 0x34, 0x27, 0x26, 0x25, 0x24, 0x17, 0x16, 0x15, 0x14,
  0x07, 0x06, 0x05, 0x04, 0x03, 0x02, 0x01, 0x00,
];

function readU16BE(bytes: Uint8Array, offset: number): number {
  return (bytes[offset] << 8) | bytes[offset + 1];
}

function readU32BE(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] << 24) |
      (bytes[offset + 1] << 16) |
      (bytes[offset + 2] << 8) |
      bytes[offset + 3]) >>>
    0
  );
}

function readU16LE(bytes: Uint8Array, offset: number): number {
  return bytes[offset] | (bytes[offset + 1] << 8);
}

function readU32LE(bytes: Uint8Array, offset: number): number {
  return (
    (bytes[offset] |
      (bytes[offset + 1] << 8) |
      (bytes[offset + 2] << 16) |
      (bytes[offset + 3] << 24)) >>>
    0
  );
}

export function parseWavBytes(bytes: Uint8Array): ParsedWavSample {
  if (bytes.length < 44) {
    throw new Error('WAV payload too short');
  }
  const riff = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
  const wave = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]);
  if (riff !== 'RIFF' || wave !== 'WAVE') {
    throw new Error('Invalid RIFF/WAVE header');
  }

  let sampleRate = 10512;
  let channels = 1;
  let bitsPerSample = 8;
  let dataOffset = -1;
  let dataSize = 0;
  let loop = false;
  let loopStart = 0;
  let loopEnd = 0;
  let agbPitch = 0;
  let agbLoopEnd = 0;
  let midiNote = 60;
  let pitchFrac = 0;

  let pos = 12;
  while (pos + 8 <= bytes.length) {
    const id = String.fromCharCode(
      bytes[pos],
      bytes[pos + 1],
      bytes[pos + 2],
      bytes[pos + 3],
    );
    const chunkSize = readU32LE(bytes, pos + 4);
    const body = pos + 8;
    if (id === 'fmt ' && body + 16 <= bytes.length) {
      channels = Math.max(1, readU16LE(bytes, body + 2));
      sampleRate = Math.max(1, readU32LE(bytes, body + 4));
      bitsPerSample = readU16LE(bytes, body + 14);
    } else if (id === 'data') {
      dataOffset = body;
      dataSize = Math.min(chunkSize, Math.max(0, bytes.length - body));
    } else if (id === 'smpl' && chunkSize >= 36 && body + 36 <= bytes.length) {
      midiNote = readU32LE(bytes, body + 12);
      pitchFrac = readU32LE(bytes, body + 16);
      const numLoops = readU32LE(bytes, body + 28);
      if (numLoops >= 1 && chunkSize >= 60 && body + 60 <= bytes.length) {
        loop = true;
        loopStart = readU32LE(bytes, body + 44);
        loopEnd = readU32LE(bytes, body + 48) + 1;
      }
    } else if (id === 'agbp' && chunkSize >= 4 && body + 4 <= bytes.length) {
      agbPitch = readU32LE(bytes, body);
    } else if (id === 'agbl' && chunkSize >= 4 && body + 4 <= bytes.length) {
      agbLoopEnd = readU32LE(bytes, body);
    }
    pos = body + chunkSize + (chunkSize & 1);
  }

  if (dataOffset < 0 || dataSize <= 0) {
    return { sampleRate, samples: new Float32Array(0) };
  }

  const tuningCents = (pitchFrac / 4294967296.0) * 100.0;
  const effectiveRate =
    agbPitch > 0
      ? agbPitch / 1024
      : midiNote !== 60 || tuningCents !== 0
        ? sampleRate * Math.pow(2, (60 - midiNote) / 12 + tuningCents / 1200)
        : sampleRate;

  let samples: Float32Array;
  if (bitsPerSample === 16) {
    const frameCount = Math.floor(dataSize / (2 * channels));
    samples = new Float32Array(frameCount);
    for (let i = 0; i < frameCount; i++) {
      const off = dataOffset + i * 2 * channels;
      const raw = ((bytes[off] | (bytes[off + 1] << 8)) << 16) >> 16;
      samples[i] = raw / 32768;
    }
  } else {
    const frameCount = Math.floor(dataSize / channels);
    samples = new Float32Array(frameCount);
    for (let i = 0; i < frameCount; i++) {
      const raw = bytes[dataOffset + i * channels];
      samples[i] = (raw - 128) / 128;
    }
  }

  const resolvedLoopEnd = Math.min(
    samples.length,
    agbLoopEnd > 0 ? agbLoopEnd : loopEnd || samples.length,
  );

  return {
    sampleRate: effectiveRate,
    samples,
    loop,
    loopStart: Math.min(loopStart, resolvedLoopEnd),
    loopEnd: resolvedLoopEnd,
  };
}

export function parseMidiBytes(bytes: Uint8Array): ParsedMidiSong {
  if (bytes.length < 14 || String.fromCharCode(...bytes.subarray(0, 4)) !== 'MThd') {
    throw new Error('Invalid MIDI header');
  }
  const hdrLen = readU32BE(bytes, 4);
  const numTracks = readU16BE(bytes, 10);
  const tpqn = Math.max(1, readU16BE(bytes, 12));
  let pos = 8 + hdrLen;

  interface RawMidiEvent {
    tick: number;
    order: number;
    kind: 'tempo' | 'noteOn' | 'noteOff' | 'prog' | 'cc' | 'bend';
    channel: number;
    a: number;
    b: number;
  }

  const rawEvents: RawMidiEvent[] = [];
  let loopStartTick: number | null = null;
  let loopEndTick: number | null = null;
  let maxTick = 0;
  let seqOrder = 0;

  for (let t = 0; t < numTracks && pos + 8 <= bytes.length; t++) {
    if (String.fromCharCode(...bytes.subarray(pos, pos + 4)) !== 'MTrk') break;
    const trackLen = readU32BE(bytes, pos + 4);
    const trackEnd = Math.min(bytes.length, pos + 8 + trackLen);
    let i = pos + 8;
    pos += 8 + trackLen;

    let tick = 0;
    let runningStatus = 0;

    while (i < trackEnd) {
      let delta = 0;
      while (i < trackEnd) {
        const b = bytes[i++];
        delta = (delta << 7) | (b & 0x7f);
        if ((b & 0x80) === 0) break;
      }
      tick += delta;
      if (tick > maxTick) maxTick = tick;
      if (i >= trackEnd) break;

      let status = bytes[i];
      if (status < 0x80) {
        status = runningStatus;
      } else {
        i++;
        if (status < 0xf0) runningStatus = status;
      }

      if (status === 0xff) {
        if (i >= trackEnd) break;
        const metaType = bytes[i++];
        let len = 0;
        while (i < trackEnd) {
          const b = bytes[i++];
          len = (len << 7) | (b & 0x7f);
          if ((b & 0x80) === 0) break;
        }
        const metaStart = i;
        const metaEnd = Math.min(trackEnd, i + len);
        i = metaEnd;
        if (metaType === 0x51 && metaEnd - metaStart === 3) {
          const us =
            (bytes[metaStart] << 16) |
            (bytes[metaStart + 1] << 8) |
            bytes[metaStart + 2];
          rawEvents.push({
            tick,
            order: seqOrder++,
            kind: 'tempo',
            channel: 0,
            a: us,
            b: 0,
          });
        } else if (metaType >= 1 && metaType <= 7) {
          let txt = '';
          for (let k = metaStart; k < metaEnd; k++) {
            txt += String.fromCharCode(bytes[k]);
          }
          const trimmed = txt.trim();
          if (trimmed === '[' && loopStartTick === null) {
            loopStartTick = tick;
          } else if (trimmed === ']') {
            loopEndTick = tick;
          }
        }
        continue;
      }

      if (status === 0xf0 || status === 0xf7) {
        let len = 0;
        while (i < trackEnd) {
          const b = bytes[i++];
          len = (len << 7) | (b & 0x7f);
          if ((b & 0x80) === 0) break;
        }
        i = Math.min(trackEnd, i + len);
        continue;
      }

      const cmd = status & 0xf0;
      const channel = status & 0x0f;
      if (cmd === 0xc0 || cmd === 0xd0) {
        if (i >= trackEnd) break;
        const d1 = bytes[i++];
        if (cmd === 0xc0) {
          rawEvents.push({
            tick,
            order: seqOrder++,
            kind: 'prog',
            channel,
            a: d1,
            b: 0,
          });
        }
        continue;
      }

      if (i + 1 >= trackEnd) break;
      const d1 = bytes[i++];
      const d2 = bytes[i++];
      if (cmd === 0x90 && d2 > 0) {
        rawEvents.push({
          tick,
          order: seqOrder++,
          kind: 'noteOn',
          channel,
          a: d1,
          b: d2,
        });
      } else if (cmd === 0x80 || (cmd === 0x90 && d2 === 0)) {
        rawEvents.push({
          tick,
          order: seqOrder++,
          kind: 'noteOff',
          channel,
          a: d1,
          b: d2,
        });
      } else if (cmd === 0xb0) {
        rawEvents.push({
          tick,
          order: seqOrder++,
          kind: 'cc',
          channel,
          a: d1,
          b: d2,
        });
      } else if (cmd === 0xe0) {
        rawEvents.push({
          tick,
          order: seqOrder++,
          kind: 'bend',
          channel,
          a: d1,
          b: d2,
        });
      }
    }
  }

  rawEvents.sort((a, b) => a.tick - b.tick || a.order - b.order);

  const tempoPoints: Array<{ tick: number; sec: number; usPerQuarter: number }> = [
    { tick: 0, sec: 0, usPerQuarter: DEFAULT_TEMPO_US },
  ];
  for (const ev of rawEvents) {
    if (ev.kind !== 'tempo' || ev.a <= 0) continue;
    const prev = tempoPoints[tempoPoints.length - 1];
    const dt = ev.tick - prev.tick;
    const sec = prev.sec + (dt * prev.usPerQuarter) / (tpqn * 1_000_000);
    tempoPoints.push({ tick: ev.tick, sec, usPerQuarter: ev.a });
  }

  const tickToSec = (tick: number): number => {
    let lo = 0;
    let hi = tempoPoints.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >>> 1;
      if (tempoPoints[mid].tick <= tick) lo = mid;
      else hi = mid - 1;
    }
    const p = tempoPoints[lo];
    return p.sec + ((tick - p.tick) * p.usPerQuarter) / (tpqn * 1_000_000);
  };

  interface ChanState {
    program: number;
    volume: number;
    expression: number;
    pan: number;
    bendRaw: number; // -1..1
    bendRange: number;
    tuneSemis: number;
    modDepth: number;
    lfoSpeed: number;
    modType: number;
    lfoDelay: number;
  }
  const chanState = Array.from({ length: 16 }, (): ChanState => ({
    program: 0,
    volume: 100,
    expression: 127,
    pan: 64,
    bendRaw: 0,
    bendRange: 2,
    tuneSemis: 0,
    modDepth: 0,
    lfoSpeed: 22,
    modType: 0,
    lfoDelay: 0,
  }));

  interface ActiveNote {
    startSec: number;
    midiNote: number;
    velocity: number;
    program: number;
    pan: number;
    gain: number;
    bendSemis: number;
    channel: number;
    tuneSemis: number;
    modDepth: number;
    lfoSpeed: number;
    modType: number;
    lfoDelay: number;
    bendPoints: MidiBendPoint[];
    volPoints: MidiVolumePoint[];
    panPoints: MidiPanPoint[];
  }

  const activeNotes = new Map<string, ActiveNote>();
  const notes: MidiNoteEvent[] = [];

  const finalizeNote = (started: ActiveNote, endSec: number, minDur: number): void => {
    const out: MidiNoteEvent = {
      startSec: started.startSec,
      durSec: Math.max(minDur, endSec - started.startSec),
      channel: started.channel,
      midiNote: started.midiNote,
      velocity: started.velocity,
      program: started.program,
      pan: started.pan,
      gain: started.gain,
      bendSemis: started.bendSemis,
      isPerc: started.channel === 9 || started.program >= 120,
      tuneSemis: started.tuneSemis,
      modDepth: started.modDepth,
      lfoSpeed: started.lfoSpeed,
      modType: started.modType,
      lfoDelay: started.lfoDelay,
    };
    if (started.bendPoints.length > 0) out.bendPoints = started.bendPoints;
    if (started.volPoints.length > 0) out.volPoints = started.volPoints;
    if (started.panPoints.length > 0) out.panPoints = started.panPoints;
    notes.push(out);
  };

  for (const ev of rawEvents) {
    const ch = chanState[ev.channel];
    if (ev.kind === 'prog') {
      ch.program = ev.a;
    } else if (ev.kind === 'cc') {
      const sec = tickToSec(ev.tick);
      if (ev.a === 7 || ev.a === 11) {
        if (ev.a === 7) ch.volume = ev.b;
        else ch.expression = ev.b;
        for (const active of activeNotes.values()) {
          if (active.channel !== ev.channel) continue;
          const nextGain = ((active.velocity / 127) * (ch.volume / 127) * (ch.expression / 127)) ** 1.1;
          active.volPoints.push({ offsetSec: Math.max(0, sec - active.startSec), gain: nextGain });
        }
      } else if (ev.a === 10) {
        ch.pan = ev.b;
        for (const active of activeNotes.values()) {
          if (active.channel !== ev.channel) continue;
          active.panPoints.push({
            offsetSec: Math.max(0, sec - active.startSec),
            pan: (ch.pan - 64) / 64,
          });
        }
      } else if (ev.a === 1) {
        ch.modDepth = ev.b;
        for (const active of activeNotes.values()) {
          if (active.channel === ev.channel && active.modDepth === 0) {
            active.modDepth = ev.b;
          }
        }
      } else if (ev.a === 20) {
        ch.bendRange = Math.max(1, ev.b);
      } else if (ev.a === 21) {
        ch.lfoSpeed = ev.b;
      } else if (ev.a === 22) {
        ch.modType = ev.b;
      } else if (ev.a === 24) {
        ch.tuneSemis = (ev.b - 64) / 64;
      } else if (ev.a === 26) {
        ch.lfoDelay = ev.b;
      } else if (ev.a === 121) {
        ch.expression = 127;
        ch.bendRaw = 0;
        ch.modDepth = 0;
      }
    } else if (ev.kind === 'bend') {
      const val14 = ev.a | (ev.b << 7);
      ch.bendRaw = (val14 - 8192) / 8192;
      const semis = ch.bendRaw * ch.bendRange;
      const sec = tickToSec(ev.tick);
      for (const active of activeNotes.values()) {
        if (active.channel !== ev.channel) continue;
        active.bendPoints.push({
          offsetSec: Math.max(0, sec - active.startSec),
          semis,
        });
      }
    } else if (ev.kind === 'noteOn') {
      const key = `${ev.channel}:${ev.a}`;
      const sec = tickToSec(ev.tick);
      const existing = activeNotes.get(key);
      if (existing) {
        finalizeNote(existing, sec, 0.03);
      }
      const gain = ((ev.b / 127) * (ch.volume / 127) * (ch.expression / 127)) ** 1.1;
      activeNotes.set(key, {
        startSec: sec,
        midiNote: ev.a,
        velocity: ev.b,
        program: ch.program,
        pan: (ch.pan - 64) / 64,
        gain,
        bendSemis: ch.bendRaw * ch.bendRange,
        channel: ev.channel,
        tuneSemis: ch.tuneSemis,
        modDepth: ch.modDepth,
        lfoSpeed: ch.lfoSpeed,
        modType: ch.modType,
        lfoDelay: ch.lfoDelay,
        bendPoints: [],
        volPoints: [],
        panPoints: [],
      });
    } else if (ev.kind === 'noteOff') {
      const key = `${ev.channel}:${ev.a}`;
      const started = activeNotes.get(key);
      if (started) {
        activeNotes.delete(key);
        finalizeNote(started, tickToSec(ev.tick), 0.03);
      }
    }
  }

  const endSec = tickToSec(maxTick);
  for (const started of activeNotes.values()) {
    finalizeNote(started, endSec, 0.04);
  }

  notes.sort((a, b) => a.startSec - b.startSec);

  const loopEndSec = loopEndTick !== null ? tickToSec(loopEndTick) : null;
  const loopStartSec =
    loopEndSec !== null
      ? loopStartTick !== null
        ? tickToSec(loopStartTick)
        : 0
      : null;

  return {
    notes,
    durationSec: Math.max(0.05, loopEndSec ?? endSec),
    loopStartSec,
    loopEndSec,
  };
}

function midiToFreq(midi: number, bendSemis = 0): number {
  return 440 * Math.pow(2, (midi + bendSemis - 69) / 12);
}

function instrumentProfile(program: number, midiNote: number): {
  type: OscillatorType;
  cutoff: number | null;
  gainScale: number;
  attack: number;
} {
  if (program >= 32 && program <= 39) {
    return { type: 'triangle', cutoff: null, gainScale: 1.05, attack: 0.005 };
  }
  if (program >= 56 && program <= 63) {
    return { type: 'sawtooth', cutoff: 2200, gainScale: 0.48, attack: 0.015 };
  }
  if ((program >= 40 && program <= 55) || (program >= 88 && program <= 95)) {
    return { type: 'sawtooth', cutoff: 1800, gainScale: 0.42, attack: 0.025 };
  }
  if (program >= 72 && program <= 79) {
    return { type: 'triangle', cutoff: null, gainScale: 0.85, attack: 0.012 };
  }
  if (program >= 80 && program <= 87) {
    return { type: 'square', cutoff: 3400, gainScale: 0.36, attack: 0.005 };
  }
  if ((program >= 24 && program <= 31) || program === 46) {
    return { type: 'triangle', cutoff: null, gainScale: 0.8, attack: 0.004 };
  }
  if (program <= 15) {
    return {
      type: midiNote < 52 ? 'triangle' : 'square',
      cutoff: 2600,
      gainScale: midiNote < 52 ? 0.9 : 0.36,
      attack: 0.004,
    };
  }
  return { type: 'square', cutoff: 2800, gainScale: 0.35, attack: 0.006 };
}

function cryModeDefaults(mode: number): CryParams {
  let lengthTicks = 140;
  let reverse = false;
  let release = 0;
  let pitchRaw = 15360;
  let chorus = 0;

  switch (mode) {
    case 1: // CRY_MODE_DOUBLES
      lengthTicks = 20;
      release = 225;
      break;
    case 2: // CRY_MODE_ENCOUNTER
      release = 225;
      pitchRaw = 15600;
      chorus = 20;
      break;
    case 3: // CRY_MODE_HIGH_PITCH
      lengthTicks = 50;
      release = 200;
      pitchRaw = 15800;
      chorus = 20;
      break;
    case 4: // CRY_MODE_ECHO_START
      lengthTicks = 25;
      reverse = true;
      release = 100;
      pitchRaw = 15600;
      chorus = -64;
      break;
    case 5: // CRY_MODE_FAINT
      release = 200;
      pitchRaw = 14440;
      break;
    case 6: // CRY_MODE_ECHO_END
      release = 220;
      pitchRaw = 15555;
      chorus = -64;
      break;
    case 7: // CRY_MODE_ROAR_1
      lengthTicks = 10;
      release = 100;
      pitchRaw = 14848;
      break;
    case 8: // CRY_MODE_ROAR_2
      lengthTicks = 60;
      release = 225;
      pitchRaw = 15616;
      break;
    case 9: // CRY_MODE_GROWL_1
      lengthTicks = 15;
      reverse = true;
      release = 125;
      pitchRaw = 15200;
      break;
    case 10: // CRY_MODE_GROWL_2
      lengthTicks = 100;
      release = 225;
      pitchRaw = 15200;
      break;
    case 11: // CRY_MODE_WEAK
      pitchRaw = 15000;
      break;
    case 12: // CRY_MODE_WEAK_DOUBLES
      lengthTicks = 20;
      release = 225;
      pitchRaw = 15000;
      break;
  }

  return { lengthTicks, reverse, stereo: true, release, chorus, pitchRaw };
}

function buildPulsePeriodicWave(ctx: AudioContext, duty: number): PeriodicWave | null {
  if (typeof ctx.createPeriodicWave !== 'function') return null;
  const harmonics = 32;
  const real = new Float32Array(harmonics + 1);
  const imag = new Float32Array(harmonics + 1);
  for (let k = 1; k <= harmonics; k++) {
    real[k] = (2 / (k * Math.PI)) * Math.sin(k * Math.PI * duty);
  }
  return ctx.createPeriodicWave(real, imag);
}

function buildProgPeriodicWave(ctx: AudioContext, nibbles: number[]): PeriodicWave | null {
  if (typeof ctx.createPeriodicWave !== 'function' || nibbles.length === 0) return null;
  const n = nibbles.length;
  const centered = new Float32Array(n);
  let mean = 0;
  for (let i = 0; i < n; i++) mean += nibbles[i];
  mean /= n;
  for (let i = 0; i < n; i++) centered[i] = (nibbles[i] - mean) / 7.5;

  const harmonics = Math.min(16, Math.floor(n / 2));
  const real = new Float32Array(harmonics + 1);
  const imag = new Float32Array(harmonics + 1);
  for (let k = 1; k <= harmonics; k++) {
    let re = 0;
    let im = 0;
    for (let i = 0; i < n; i++) {
      const angle = (2 * Math.PI * k * i) / n;
      re += centered[i] * Math.cos(angle);
      im -= centered[i] * Math.sin(angle);
    }
    real[k] = (2 * re) / n;
    imag[k] = (2 * im) / n;
  }
  return ctx.createPeriodicWave(real, imag);
}

function createLfsrBuffer(ctx: AudioContext, is7Bit: boolean): AudioBuffer {
  const rate = 44100;
  const len = is7Bit ? 127 : 32767;
  const buf = ctx.createBuffer(1, len, rate);
  const out = buf.getChannelData(0);
  let lfsr = is7Bit ? 0x7f : 0x7fff;
  for (let i = 0; i < len; i++) {
    const bit = (lfsr ^ (lfsr >> 1)) & 1;
    out[i] = (lfsr & 1) ? 0.85 : -0.85;
    lfsr = is7Bit ? (lfsr >> 1) | (bit << 6) : (lfsr >> 1) | (bit << 14);
  }
  return buf;
}

function nr43Frequency(midiKey: number): number {
  const clamped = midiKey <= 20 ? 0 : Math.min(59, midiKey - 21);
  const nr43 = GBA_NOISE_TABLE[clamped] ?? 0x44;
  const div = nr43 & 7;
  const shift = (nr43 >> 4) & 0x0f;
  const divisor = div === 0 ? 0.5 : div;
  return 524288 / divisor / (1 << (shift + 1));
}

export class WasmAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private bgmBus: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private lfsr15Buffer: AudioBuffer | null = null;
  private lfsr7Buffer: AudioBuffer | null = null;
  private readonly pulseWaves = new Map<number, PeriodicWave>();
  private readonly progWaves = new Map<number, PeriodicWave>();

  private index: AudioIndex | null = null;
  private midisBuffer: Uint8Array | null = null;
  private criesBuffer: Uint8Array | null = null;
  private samplesBuffer: Uint8Array | null = null;
  private loadPromise: Promise<void> | null = null;

  private readonly songCache = new Map<number, ParsedMidiSong>();
  private readonly cryCache = new Map<number, AudioBuffer>();
  private readonly reversedCryCache = new Map<number, AudioBuffer>();
  private readonly sampleCache = new Map<number, { buffer: AudioBuffer; bufRate: number; rawRate: number }>();
  private readonly players = new Map<number, ActivePlayback>();
  private readonly activeCryNodes = new Set<AudioScheduledSourceNode>();
  private readonly recentSfxAt = new Map<number, number>();
  private pendingCryParams: CryParams | null = null;
  private activeVoiceCount = 0;

  private muted = false;
  private volume = DEFAULT_VOLUME;
  private schedulerTimer: ReturnType<typeof setInterval> | null = null;
  private disposed = false;
  private onUnlockChange?: () => void;

  constructor(private readonly storage?: Storage) {
    try {
      const savedMute = this.storage?.getItem(WASM_MUTE_STORAGE_KEY);
      if (savedMute === '1') this.muted = true;
    } catch {
      // Ignore storage failures
    }
  }

  startPreload(baseUrl = './'): void {
    if (this.loadPromise || typeof fetch !== 'function') return;
    const prefix = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
    this.loadPromise = Promise.all([
      fetch(`${prefix}emerald-audio-index.json`).then((r) =>
        r.ok ? (r.json() as Promise<AudioIndex>) : null,
      ),
      fetch(`${prefix}emerald-audio-midis.bin`).then((r) =>
        r.ok ? r.arrayBuffer().then((b) => new Uint8Array(b)) : null,
      ),
      fetch(`${prefix}emerald-audio-cries.bin`).then((r) =>
        r.ok ? r.arrayBuffer().then((b) => new Uint8Array(b)) : null,
      ),
      fetch(`${prefix}emerald-audio-samples.bin`)
        .then((r) => (r.ok ? r.arrayBuffer().then((b) => new Uint8Array(b)) : null))
        .catch(() => null),
    ])
      .then(([idx, midis, cries, samples]) => {
        if (this.disposed) return;
        if (idx && midis && cries) {
          this.index = idx;
          this.midisBuffer = midis;
          this.criesBuffer = cries;
          this.samplesBuffer = samples;
        }
      })
      .catch(() => {
        // Non-fatal: game remains playable silently if audio pack fails to load
      });
  }

  unlock(): void {
    if (this.disposed) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const state = ctx.state as string;
    if ((state === 'suspended' || state === 'interrupted') && typeof ctx.resume === 'function') {
      void Promise.resolve(ctx.resume())
        .then(() => {
          this.onUnlockChange?.();
        })
        .catch(() => {
          // Ignore resume rejections (e.g. autoplay policy before gesture)
        });
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    try {
      this.storage?.setItem(WASM_MUTE_STORAGE_KEY, muted ? '1' : '0');
    } catch {
      // Ignore storage errors
    }
    this.applyMasterGain();
  }

  toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  setVolume(volume: number): void {
    if (!Number.isFinite(volume)) return;
    this.volume = Math.max(0, Math.min(1, volume));
    this.applyMasterGain();
  }

  handleWasmEvents(
    u16: Uint16Array,
    ptr: number,
    count: number,
    suppressSfx: boolean,
  ): void {
    if (this.disposed || count <= 0) return;
    const base = ptr >>> 1;
    for (let i = 0; i < count; i++) {
      const off = base + i * 4;
      const type = u16[off];
      const arg0 = u16[off + 1];
      const arg1 = u16[off + 2];
      const arg2 = (u16[off + 3] << 16) >> 16;

      switch (type) {
        case WASM_AUDIO_EVENT.SONG_START:
          if (arg1 === 0 || !suppressSfx) {
            this.playSong(arg0, arg1);
          }
          break;
        case WASM_AUDIO_EVENT.SONG_STOP:
          this.stopSong(arg0, arg1);
          break;
        case WASM_AUDIO_EVENT.PLAYER_STOP:
          this.stopPlayer(arg0);
          break;
        case WASM_AUDIO_EVENT.PLAYER_PAUSE:
          this.pausePlayer(arg0);
          break;
        case WASM_AUDIO_EVENT.PLAYER_CONTINUE:
          this.continuePlayer(arg0, arg1);
          break;
        case WASM_AUDIO_EVENT.PLAYER_FADEOUT:
          this.fadeOutPlayer(arg0, arg1, false);
          break;
        case WASM_AUDIO_EVENT.PLAYER_FADEOUT_TEMP:
          this.fadeOutPlayer(arg0, arg1, true);
          break;
        case WASM_AUDIO_EVENT.PLAYER_FADEIN:
          this.fadeInPlayer(arg0, arg1, arg2);
          break;
        case WASM_AUDIO_EVENT.PLAYER_VOLUME:
          this.setPlayerVolume(arg0, arg1);
          break;
        case WASM_AUDIO_EVENT.PLAYER_TEMPO:
          this.setPlayerTempo(arg0, arg1);
          break;
        case WASM_AUDIO_EVENT.PLAYER_PITCH:
          this.setPlayerPitch(arg0, arg2);
          break;
        case WASM_AUDIO_EVENT.PLAYER_PAN:
          this.setPlayerPan(arg0, arg2);
          break;
        case WASM_AUDIO_EVENT.PLAYER_MOD_DEPTH:
          this.setPlayerModDepth(arg0, arg2);
          break;
        case WASM_AUDIO_EVENT.PLAYER_LFO_SPEED:
          this.setPlayerLfoSpeed(arg0, arg2);
          break;
        case WASM_AUDIO_EVENT.ALL_STOP:
          this.stopAll();
          break;
        case WASM_AUDIO_EVENT.CRY_PARAMS: {
          const lengthTicks = arg0 & 0x0fff;
          const reverse = (arg0 & 0x1000) !== 0;
          const stereo = (arg0 & 0x2000) !== 0;
          const release = arg1 & 0xff;
          const chorus = ((arg1 >> 8) << 24) >> 24;
          this.pendingCryParams = {
            lengthTicks,
            reverse,
            stereo,
            release,
            chorus,
            pitchRaw: arg2,
          };
          break;
        }
        case WASM_AUDIO_EVENT.CRY_PLAY: {
          const params = this.pendingCryParams;
          this.pendingCryParams = null;
          if (!suppressSfx) {
            const volume = arg1 & 0xff;
            const mode = (arg1 >> 8) & 0xff;
            this.playCry(arg0, arg2, volume, mode, params);
          }
          break;
        }
        case WASM_AUDIO_EVENT.CRY_STOP:
          this.pendingCryParams = null;
          this.stopCries();
          break;
      }
    }
  }

  stopAll(): void {
    for (const player of Array.from(this.players.keys())) {
      this.stopPlayer(player);
    }
    this.stopCries();
  }

  dispose(): void {
    this.disposed = true;
    if (this.schedulerTimer !== null) {
      clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
    this.stopAll();
    if (this.ctx && typeof this.ctx.close === 'function') {
      void this.ctx.close().catch(() => {});
    }
    this.ctx = null;
    this.masterGain = null;
    this.bgmBus = null;
    this.sfxBus = null;
  }

  private ensureContext(): AudioContext | null {
    if (this.ctx) return this.ctx;
    const g = globalThis as {
      AudioContext?: typeof AudioContext;
      webkitAudioContext?: typeof AudioContext;
    };
    const Ctor = g.AudioContext ?? g.webkitAudioContext;
    if (typeof Ctor !== 'function') return null;

    try {
      const ctx = new Ctor();
      const master = ctx.createGain();
      const bgm = ctx.createGain();
      const sfx = ctx.createGain();
      bgm.connect(master);
      sfx.connect(master);
      master.connect(ctx.destination);

      this.ctx = ctx;
      this.masterGain = master;
      this.bgmBus = bgm;
      this.sfxBus = sfx;
      this.applyMasterGain();
      this.startScheduler();
      return ctx;
    } catch {
      return null;
    }
  }

  private applyMasterGain(): void {
    if (!this.ctx || !this.masterGain) return;
    const target = this.muted ? 0 : this.volume;
    this.masterGain.gain.setValueAtTime(target, this.ctx.currentTime);
  }

  private getSong(songId: number): ParsedMidiSong | null {
    const cached = this.songCache.get(songId);
    if (cached) return cached;
    if (!this.index || !this.midisBuffer) return null;
    const meta = this.index.songs[songId];
    if (!meta || meta.length <= 0) return null;
    try {
      const parsed = parseMidiBytes(
        this.midisBuffer.subarray(meta.offset, meta.offset + meta.length),
      );
      this.songCache.set(songId, parsed);
      return parsed;
    } catch {
      return null;
    }
  }

  private getCryBuffer(ctx: AudioContext, cryId: number, reverse = false): AudioBuffer | null {
    if (reverse) {
      const revCached = this.reversedCryCache.get(cryId);
      if (revCached) return revCached;
    } else {
      const cached = this.cryCache.get(cryId);
      if (cached) return cached;
    }

    let fwd = this.cryCache.get(cryId) ?? null;
    if (!fwd) {
      if (!this.index || !this.criesBuffer) return null;
      const meta = this.index.cries[cryId];
      if (!meta || meta.length <= 0) return null;
      try {
        const wav = parseWavBytes(
          this.criesBuffer.subarray(meta.offset, meta.offset + meta.length),
        );
        if (wav.samples.length === 0) return null;
        const rawRate = wav.sampleRate;
        const mult = rawRate < MIN_AUDIO_BUFFER_RATE ? Math.ceil(MIN_AUDIO_BUFFER_RATE / rawRate) : 1;
        const bufRate = rawRate * mult;
        fwd = ctx.createBuffer(1, wav.samples.length, bufRate);
        fwd.copyToChannel(new Float32Array(wav.samples), 0);
        this.cryCache.set(cryId, fwd);
      } catch {
        return null;
      }
    }

    if (!reverse) return fwd;

    const srcData = fwd.getChannelData(0);
    const revData = new Float32Array(srcData.length);
    for (let i = 0; i < srcData.length; i++) {
      revData[i] = srcData[srcData.length - 1 - i];
    }
    const revBuf = ctx.createBuffer(1, revData.length, fwd.sampleRate);
    revBuf.copyToChannel(revData, 0);
    this.reversedCryCache.set(cryId, revBuf);
    return revBuf;
  }

  private getSampleBuffer(
    ctx: AudioContext,
    sampleId: number,
  ): { buffer: AudioBuffer; bufRate: number; rawRate: number; meta: SampleMeta } | null {
    const meta = this.index?.samples?.[sampleId];
    if (!meta || meta.length <= 0 || !this.samplesBuffer) return null;
    const cached = this.sampleCache.get(sampleId);
    if (cached) return { ...cached, meta };
    try {
      const wav = parseWavBytes(
        this.samplesBuffer.subarray(meta.offset, meta.offset + meta.length),
      );
      if (wav.samples.length === 0) return null;
      const rawRate = meta.rate > 0 ? meta.rate : wav.sampleRate;
      const mult = rawRate < MIN_AUDIO_BUFFER_RATE ? Math.ceil(MIN_AUDIO_BUFFER_RATE / rawRate) : 1;
      const bufRate = rawRate * mult;
      const buffer = ctx.createBuffer(1, wav.samples.length, bufRate);
      buffer.copyToChannel(new Float32Array(wav.samples), 0);
      const entry = { buffer, bufRate, rawRate };
      this.sampleCache.set(sampleId, entry);
      return { ...entry, meta };
    } catch {
      return null;
    }
  }

  private getPulseWave(ctx: AudioContext, duty: number): PeriodicWave | null {
    const key = duty & 3;
    const cached = this.pulseWaves.get(key);
    if (cached) return cached;
    const ratios = [0.125, 0.25, 0.5, 0.75];
    const wave = buildPulsePeriodicWave(ctx, ratios[key]);
    if (wave) this.pulseWaves.set(key, wave);
    return wave;
  }

  private getProgWave(ctx: AudioContext, waveId: number): PeriodicWave | null {
    const cached = this.progWaves.get(waveId);
    if (cached) return cached;
    const nibbles = this.index?.progWaves?.[waveId];
    if (!nibbles) return null;
    const wave = buildProgPeriodicWave(ctx, nibbles);
    if (wave) this.progWaves.set(waveId, wave);
    return wave;
  }

  private resolveVoice(
    vgName: string,
    program: number,
    midiNote: number,
  ): { def: VoiceDefTuple; note: number; rhythmPan: number | null } | null {
    const idx = this.index;
    if (!idx?.voicegroups || !idx.voiceDefs) return null;
    const vg = idx.voicegroups[vgName] ?? idx.voicegroups.dummy;
    if (!vg) return null;
    const rawIdx = program - vg.start;
    if (rawIdx < 0 || rawIdx >= vg.voices.length) return null;
    const defId = vg.voices[rawIdx];
    const def = idx.voiceDefs[defId];
    if (!def) return null;

    if (def[0] === 128) {
      const subVg = idx.voicegroups[def[1]];
      if (!subVg) return null;
      const subIdx = midiNote - subVg.start;
      if (subIdx < 0 || subIdx >= subVg.voices.length) return null;
      const subDef = idx.voiceDefs[subVg.voices[subIdx]];
      if (!subDef || subDef[0] === 64 || subDef[0] === 128) return null;
      const panByte = subDef[2];
      const rhythmPan = panByte !== 0 ? (panByte - 64) / 64 : null;
      return { def: subDef, note: subDef[1], rhythmPan };
    }

    if (def[0] === 64) {
      const subVg = idx.voicegroups[def[1]];
      const ks = idx.keysplits?.[def[2]];
      if (!subVg || !ks) return null;
      const ksIdx = Math.max(0, Math.min(ks.map.length - 1, midiNote - ks.start));
      const voiceSlot = ks.map[ksIdx] ?? 0;
      const subDef = idx.voiceDefs[subVg.voices[Math.max(0, Math.min(subVg.voices.length - 1, voiceSlot))]];
      if (!subDef || subDef[0] === 64 || subDef[0] === 128) return null;
      return { def: subDef, note: midiNote, rhythmPan: null };
    }

    return { def, note: midiNote, rhythmPan: null };
  }

  private playSong(songId: number, playerHint: number, initialGain = 1): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.bgmBus || !this.sfxBus) return;
    const song = this.getSong(songId);
    if (!song || song.notes.length === 0) return;

    const meta = this.index?.songs[songId];
    const player = meta?.player ?? playerHint;
    if (player !== 0) {
      const nowMs = performance.now();
      const prev = this.recentSfxAt.get(songId);
      if (prev !== undefined && nowMs - prev < 35) return;
      this.recentSfxAt.set(songId, nowMs);
    }

    const existing = this.players.get(player);
    if (existing && player === 0 && existing.songId === songId && !existing.paused) {
      return;
    }
    this.stopPlayer(player);

    const parentBus = player === 0 ? this.bgmBus : this.sfxBus;
    const busGain = ctx.createGain();
    busGain.gain.setValueAtTime(initialGain, ctx.currentTime);
    busGain.connect(parentBus);

    const pb: ActivePlayback = {
      player,
      songId,
      song,
      vgName: meta?.vg ?? 'dummy',
      masterVol: meta?.masterVol ?? 127,
      startTime: ctx.currentTime + 0.015,
      nextNoteIdx: 0,
      paused: false,
      pausedOffsetSec: 0,
      volumeScale: 1,
      tempoScale: 1,
      pitchSemis: 0,
      panOffset: 0,
      modDepthOverride: null,
      lfoSpeedOverride: null,
      fadeGen: 0,
      busGain,
      nodes: new Set(),
      voices: new Set(),
      loopCount: 0,
    };
    this.players.set(player, pb);
    this.schedulePlayback(pb);
  }

  private stopSong(songId: number, player: number): void {
    const pb = this.players.get(player);
    if (pb && pb.songId === songId) {
      this.stopPlayer(player);
    }
  }

  private stopPlayer(player: number): void {
    const pb = this.players.get(player);
    if (!pb) return;
    pb.fadeGen++;
    this.players.delete(player);
    this.stopPlaybackNodes(pb);
    try {
      pb.busGain.disconnect();
    } catch {
      // Ignore disconnect errors
    }
  }

  private pausePlayer(player: number): void {
    const pb = this.players.get(player);
    if (!pb || pb.paused || !this.ctx) return;
    pb.fadeGen++;
    pb.paused = true;
    pb.pausedOffsetSec = Math.max(0, (this.ctx.currentTime - pb.startTime) * pb.tempoScale);
    this.stopPlaybackNodes(pb);
  }

  private continuePlayer(player: number, songId: number): void {
    const pb = this.players.get(player);
    if (!pb) {
      if (songId > 0) this.playSong(songId, player);
      return;
    }
    if (!this.ctx || !pb.paused) return;
    pb.fadeGen++;
    pb.paused = false;
    pb.startTime = this.ctx.currentTime - pb.pausedOffsetSec / pb.tempoScale + 0.01;
    const notes = pb.song.notes;
    let idx = 0;
    while (idx < notes.length && notes[idx].startSec < pb.pausedOffsetSec) idx++;
    pb.nextNoteIdx = idx;
    pb.busGain.gain.setValueAtTime(pb.volumeScale, this.ctx.currentTime);
    this.schedulePlayback(pb);
  }

  private fadeOutPlayer(player: number, speed: number, temporary: boolean): void {
    const pb = this.players.get(player);
    if (!pb || !this.ctx) return;
    const fadeSec = speed > 0 ? Math.max(0.05, (16 * speed) / GBA_FPS) : 0.02;
    const now = this.ctx.currentTime;
    const gen = ++pb.fadeGen;
    pb.busGain.gain.cancelScheduledValues?.(now);
    pb.busGain.gain.setValueAtTime(pb.busGain.gain.value, now);
    pb.busGain.gain.linearRampToValueAtTime(0.0001, now + fadeSec);
    setTimeout(() => {
      const cur = this.players.get(player);
      if (cur !== pb || cur.fadeGen !== gen) return;
      if (temporary) {
        this.pausePlayer(player);
      } else {
        this.stopPlayer(player);
      }
    }, Math.ceil(fadeSec * 1000) + 30);
  }

  private fadeInPlayer(player: number, speed: number, songId: number): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    let pb = this.players.get(player);
    if (!pb) {
      if (songId > 0) {
        this.playSong(songId, player, 0.0001);
        pb = this.players.get(player);
      }
      if (!pb) return;
    } else if (pb.paused) {
      pb.paused = false;
      pb.startTime = ctx.currentTime - pb.pausedOffsetSec / pb.tempoScale + 0.01;
      const notes = pb.song.notes;
      let idx = 0;
      while (idx < notes.length && notes[idx].startSec < pb.pausedOffsetSec) idx++;
      pb.nextNoteIdx = idx;
      pb.busGain.gain.setValueAtTime(0.0001, ctx.currentTime);
      this.schedulePlayback(pb);
    }

    pb.fadeGen++;
    const now = ctx.currentTime;
    const fadeSec = speed > 0 ? Math.max(0.05, (16 * speed) / GBA_FPS) : 0.02;
    pb.busGain.gain.cancelScheduledValues?.(now);
    pb.busGain.gain.setValueAtTime(Math.max(0.0001, pb.busGain.gain.value), now);
    pb.busGain.gain.linearRampToValueAtTime(pb.volumeScale, now + fadeSec);
  }

  private setPlayerVolume(player: number, volume: number): void {
    const pb = this.players.get(player);
    if (!pb || !this.ctx) return;
    const scale = Math.max(0, Math.min(1, volume / 256));
    pb.volumeScale = scale;
    pb.busGain.gain.cancelScheduledValues?.(this.ctx.currentTime);
    pb.busGain.gain.setValueAtTime(scale, this.ctx.currentTime);
  }

  private setPlayerTempo(player: number, tempo: number): void {
    const pb = this.players.get(player);
    if (!pb || !this.ctx) return;
    const newScale = Math.max(0.25, Math.min(4.0, tempo / 256));
    const now = this.ctx.currentTime;
    if (!pb.paused) {
      const songPos = (now - pb.startTime) * pb.tempoScale;
      pb.startTime = now - songPos / newScale;
    }
    pb.tempoScale = newScale;
  }

  private setPlayerPitch(player: number, rawPitch: number): void {
    const pb = this.players.get(player);
    if (!pb || !this.ctx) return;
    const nextSemis = rawPitch / 256;
    pb.pitchSemis = nextSemis;
    const now = this.ctx.currentTime;
    for (const v of pb.voices) {
      const totalCents = (v.initialBendSemis + nextSemis) * 100;
      const src = v.source as AudioScheduledSourceNode & {
        detune?: AudioParam;
        frequency?: AudioParam;
        playbackRate?: AudioParam;
      };
      if (src.detune && typeof src.detune.setValueAtTime === 'function') {
        src.detune.setValueAtTime(totalCents, now);
      } else if (v.isOsc && src.frequency) {
        src.frequency.setValueAtTime(v.baseFreqOrRate * Math.pow(2, nextSemis / 12), now);
      } else if (!v.isOsc && src.playbackRate) {
        src.playbackRate.setValueAtTime(v.baseFreqOrRate * Math.pow(2, nextSemis / 12), now);
      }
    }
  }

  private setPlayerPan(player: number, rawPan: number): void {
    const pb = this.players.get(player);
    if (!pb || !this.ctx) return;
    const offset = Math.max(-1, Math.min(1, rawPan / 128));
    pb.panOffset = offset;
    const now = this.ctx.currentTime;
    for (const v of pb.voices) {
      if (v.panner) {
        v.panner.pan.setValueAtTime(Math.max(-1, Math.min(1, v.basePan + offset)), now);
      }
    }
  }

  private setPlayerModDepth(player: number, modDepth: number): void {
    const pb = this.players.get(player);
    if (!pb || !this.ctx) return;
    pb.modDepthOverride = Math.max(0, Math.min(127, modDepth));
    const now = this.ctx.currentTime;
    for (const v of pb.voices) {
      if (v.lfoGain) {
        v.lfoGain.gain.setValueAtTime(pb.modDepthOverride * 6.25, now);
      }
    }
  }

  private setPlayerLfoSpeed(player: number, lfoSpeed: number): void {
    const pb = this.players.get(player);
    if (!pb || !this.ctx) return;
    pb.lfoSpeedOverride = Math.max(0, Math.min(255, lfoSpeed));
    const now = this.ctx.currentTime;
    const hz = Math.max(0.1, (pb.lfoSpeedOverride * GBA_FPS) / 256);
    for (const v of pb.voices) {
      if (v.lfoOsc) {
        v.lfoOsc.frequency.setValueAtTime(hz, now);
      }
    }
  }

  private playCry(
    cryId: number,
    pan: number,
    volume: number,
    mode: number,
    explicitParams: CryParams | null = null,
  ): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxBus) return;

    const params = explicitParams ?? cryModeDefaults(mode);
    const buf = this.getCryBuffer(ctx, cryId, params.reverse);
    if (!buf) return;

    const rate = Math.pow(2, (params.pitchRaw - 15360) / (12 * 256));
    const naturalDur = buf.duration / Math.max(0.1, rate);
    const holdSec = params.lengthTicks > 0 ? params.lengthTicks / GBA_FPS : naturalDur;

    const now = ctx.currentTime;
    const vol = Math.max(0.05, Math.min(1, volume / 127)) * 0.55;
    const releaseTau =
      params.release > 0
        ? Math.max(0.01, -1 / (GBA_FPS * Math.log(Math.max(1, Math.min(254, params.release)) / 256)))
        : 0;
    const releaseTail = params.release > 0 ? Math.min(1.0, releaseTau * 4.5) : 0.015;
    const stopAt = now + Math.min(naturalDur + 0.05, holdSec + releaseTail);

    const spawnVoice = (voiceRate: number, gainMult: number): void => {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = voiceRate;

      const gain = ctx.createGain();
      const peak = vol * gainMult;
      gain.gain.setValueAtTime(peak, now);

      if (holdSec < naturalDur) {
        const cutAt = now + holdSec;
        gain.gain.setValueAtTime(peak, cutAt);
        if (params.release > 0) {
          gain.gain.setTargetAtTime(0.0001, cutAt, releaseTau);
        } else {
          gain.gain.linearRampToValueAtTime(0.0001, cutAt + 0.015);
        }
      }

      let tail: AudioNode = gain;
      if (typeof ctx.createStereoPanner === 'function') {
        const panner = ctx.createStereoPanner();
        const panVal = params.stereo ? Math.max(-1, Math.min(1, pan / 64)) : 0;
        panner.pan.setValueAtTime(panVal, now);
        gain.connect(panner);
        tail = panner;
      }
      src.connect(gain);
      tail.connect(this.sfxBus!);

      this.activeCryNodes.add(src);
      src.onended = () => {
        this.activeCryNodes.delete(src);
      };
      src.start(now);
      if (holdSec < naturalDur) {
        src.stop(stopAt);
      }
    };

    spawnVoice(rate, 1);

    if (params.chorus !== 0) {
      const chorusSemis = params.chorus / 128;
      const chorusRate = rate * Math.pow(2, chorusSemis / 12);
      spawnVoice(chorusRate, 0.72);
    }
  }

  private stopCries(): void {
    for (const node of this.activeCryNodes) {
      try {
        node.stop();
      } catch {
        // Already stopped
      }
    }
    this.activeCryNodes.clear();
  }

  private stopPlaybackNodes(pb: ActivePlayback): void {
    for (const node of pb.nodes) {
      try {
        node.stop();
      } catch {
        // Already stopped
      }
    }
    pb.nodes.clear();
    pb.voices.clear();
  }

  private startScheduler(): void {
    if (this.schedulerTimer !== null) return;
    this.schedulerTimer = setInterval(() => {
      if (this.disposed) return;
      for (const pb of Array.from(this.players.values())) {
        this.schedulePlayback(pb);
      }
    }, SCHEDULER_INTERVAL_MS);
  }

  private schedulePlayback(pb: ActivePlayback): void {
    const ctx = this.ctx;
    if (!ctx || pb.paused || ctx.state !== 'running') return;

    const now = ctx.currentTime;
    const horizon = now + SCHEDULE_AHEAD_SEC;
    const { song } = pb;
    const tempoScale = pb.tempoScale;

    while (true) {
      if (pb.nextNoteIdx < song.notes.length) {
        const note = song.notes[pb.nextNoteIdx];
        const when = pb.startTime + note.startSec / tempoScale;
        if (when > horizon) break;
        pb.nextNoteIdx++;
        if (when >= now - 0.04) {
          this.scheduleNote(pb, note, Math.max(now, when));
        }
        continue;
      }

      if (song.loopEndSec !== null && song.loopStartSec !== null) {
        const loopStart = song.loopStartSec;
        const loopEnd = Math.max(loopStart + 0.05, song.loopEndSec);
        const loopStartTime = pb.startTime + loopEnd / tempoScale;
        if (loopStartTime > horizon) break;
        pb.startTime = loopStartTime - loopStart / tempoScale;
        pb.loopCount++;
        let idx = 0;
        while (idx < song.notes.length && song.notes[idx].startSec < loopStart - 0.001) {
          idx++;
        }
        pb.nextNoteIdx = idx;
        continue;
      }

      if (now > pb.startTime + song.durationSec / tempoScale + 0.25) {
        this.stopPlayer(pb.player);
      }
      break;
    }
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer) return this.noiseBuffer;
    const len = Math.floor(ctx.sampleRate * 0.3);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buf;
    return buf;
  }

  private getLfsrBuffer(ctx: AudioContext, is7Bit: boolean): AudioBuffer {
    if (is7Bit) {
      if (!this.lfsr7Buffer) this.lfsr7Buffer = createLfsrBuffer(ctx, true);
      return this.lfsr7Buffer;
    }
    if (!this.lfsr15Buffer) this.lfsr15Buffer = createLfsrBuffer(ctx, false);
    return this.lfsr15Buffer;
  }

  private applyModulationAndBends(
    ctx: AudioContext,
    pb: ActivePlayback,
    note: MidiNoteEvent,
    startTime: number,
    durSec: number,
    source: AudioScheduledSourceNode,
    voiceHandle: ActiveVoiceHandle,
  ): void {
    const tempoScale = pb.tempoScale;
    const detuneParam = (source as AudioScheduledSourceNode & { detune?: AudioParam }).detune;

    if (detuneParam && typeof detuneParam.setValueAtTime === 'function') {
      const initialCents = (note.bendSemis + pb.pitchSemis) * 100;
      detuneParam.setValueAtTime(initialCents, startTime);

      if (note.bendPoints && note.bendPoints.length > 0) {
        for (const bp of note.bendPoints) {
          if (bp.offsetSec > durSec + 0.02) continue;
          const t = startTime + bp.offsetSec / tempoScale;
          detuneParam.setValueAtTime((bp.semis + pb.pitchSemis) * 100, t);
        }
      }
    } else if (voiceHandle.isOsc && note.bendPoints && note.bendPoints.length > 0) {
      const osc = source as OscillatorNode;
      for (const bp of note.bendPoints) {
        if (bp.offsetSec > durSec + 0.02) continue;
        const t = startTime + bp.offsetSec / tempoScale;
        osc.frequency.setValueAtTime(
          midiToFreq(note.midiNote, bp.semis + pb.pitchSemis + (note.tuneSemis ?? 0)),
          t,
        );
      }
    }

    const modDepth = pb.modDepthOverride ?? note.modDepth ?? 0;
    const lfoSpeed = pb.lfoSpeedOverride ?? note.lfoSpeed ?? 22;
    const modType = note.modType ?? 0;
    if (modDepth > 0 && lfoSpeed > 0 && modType === 0 && detuneParam) {
      const lfoOsc = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfoOsc.type = 'triangle';
      lfoOsc.frequency.setValueAtTime(Math.max(0.1, (lfoSpeed * GBA_FPS) / 256), startTime);
      const delaySec = (note.lfoDelay ?? 0) / GBA_FPS;
      const depthCents = modDepth * 6.25;
      if (delaySec > 0.005) {
        lfoGain.gain.setValueAtTime(0, startTime);
        lfoGain.gain.setValueAtTime(depthCents, startTime + delaySec);
      } else {
        lfoGain.gain.setValueAtTime(depthCents, startTime);
      }
      lfoOsc.connect(lfoGain);
      lfoGain.connect(detuneParam);
      pb.nodes.add(lfoOsc);
      lfoOsc.start(startTime);
      voiceHandle.lfoOsc = lfoOsc;
      voiceHandle.lfoGain = lfoGain;
    }
  }

  private scheduleNote(
    pb: ActivePlayback,
    note: MidiNoteEvent,
    startTime: number,
  ): void {
    const ctx = this.ctx;
    if (!ctx || this.activeVoiceCount >= MAX_ACTIVE_VOICES) return;

    const tempoScale = pb.tempoScale;
    const dur = Math.min(4.0, Math.max(0.025, note.durSec / tempoScale));
    const masterScale = pb.masterVol / 127;
    const resolved = this.resolveVoice(pb.vgName, note.program, note.midiNote);

    if (resolved) {
      const { def, note: targetNote, rhythmPan } = resolved;
      const type = def[0];
      const basePan = rhythmPan ?? note.pan;
      const effectivePan = Math.max(-1, Math.min(1, basePan + pb.panOffset));

      if (type === 0 || type === 8 || type === 16) {
        this.scheduleDirectSound(ctx, pb, note, def, targetNote, effectivePan, masterScale, startTime, dur);
        return;
      }
      if (type === 1 || type === 9 || type === 2 || type === 10 || type === 3 || type === 11) {
        this.schedulePsgTone(ctx, pb, note, def, targetNote, effectivePan, masterScale, startTime, dur);
        return;
      }
      if (type === 4 || type === 12) {
        this.schedulePsgNoise(ctx, pb, note, def, targetNote, effectivePan, masterScale, startTime, dur);
        return;
      }
    }

    if (note.isPerc) {
      this.schedulePerc(pb, note, startTime);
      return;
    }

    const prof = instrumentProfile(note.program, note.midiNote);
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = prof.type;
    const baseFreq = midiToFreq(note.midiNote, (note.tuneSemis ?? 0) + pb.pitchSemis);
    osc.frequency.setValueAtTime(baseFreq, startTime);

    const peak = Math.max(0.002, Math.min(0.32, note.gain * masterScale * prof.gainScale * 0.42));
    const releaseStart = Math.max(startTime + prof.attack, startTime + dur - 0.02);

    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(peak, startTime + prof.attack);
    env.gain.setValueAtTime(peak * 0.85, releaseStart);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + dur + 0.025);

    let chain: AudioNode = osc;
    if (prof.cutoff !== null && typeof ctx.createBiquadFilter === 'function') {
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(prof.cutoff, startTime);
      chain.connect(filter);
      chain = filter;
    }
    chain.connect(env);

    let panner: StereoPannerNode | null = null;
    let tail: AudioNode = env;
    if (typeof ctx.createStereoPanner === 'function' && Math.abs(note.pan + pb.panOffset) > 0.02) {
      panner = ctx.createStereoPanner();
      panner.pan.setValueAtTime(Math.max(-1, Math.min(1, note.pan + pb.panOffset)), startTime);
      env.connect(panner);
      tail = panner;
    }
    tail.connect(pb.busGain);

    const voiceHandle: ActiveVoiceHandle = {
      source: osc,
      envGain: env,
      panner,
      lfoOsc: null,
      lfoGain: null,
      baseFreqOrRate: baseFreq,
      isOsc: true,
      initialBendSemis: note.bendSemis,
      basePan: note.pan,
      basePeak: peak,
    };

    this.applyModulationAndBends(ctx, pb, note, startTime, dur, osc, voiceHandle);

    this.activeVoiceCount++;
    pb.nodes.add(osc);
    pb.voices.add(voiceHandle);
    osc.onended = () => {
      if (voiceHandle.lfoOsc) {
        try {
          voiceHandle.lfoOsc.stop();
        } catch {
          // Ignore
        }
        pb.nodes.delete(voiceHandle.lfoOsc);
      }
      pb.nodes.delete(osc);
      pb.voices.delete(voiceHandle);
      this.activeVoiceCount = Math.max(0, this.activeVoiceCount - 1);
    };
    osc.start(startTime);
    const stopAt = startTime + dur + 0.035;
    osc.stop(stopAt);
    voiceHandle.lfoOsc?.stop(stopAt);
  }

  private scheduleDirectSound(
    ctx: AudioContext,
    pb: ActivePlayback,
    note: MidiNoteEvent,
    def: Extract<VoiceDefTuple, [0 | 8 | 16, ...number[]]>,
    targetNote: number,
    pan: number,
    masterScale: number,
    startTime: number,
    dur: number,
  ): void {
    const [type, , , sampleId, attack, decay, sustain, release] = def;
    const sample = this.getSampleBuffer(ctx, sampleId);
    if (!sample) return;

    const src = ctx.createBufferSource();
    src.buffer = sample.buffer;

    const baseScale = sample.rawRate / sample.bufRate;
    const pitchRatio =
      type === 8
        ? 1.0
        : Math.pow(2, (targetNote - 60 + (note.tuneSemis ?? 0) + pb.pitchSemis) / 12);
    const baseRate = Math.max(0.05, Math.min(16, baseScale * pitchRatio));
    src.playbackRate.setValueAtTime(baseRate, startTime);

    const looped = sample.meta.loop === 1 && sample.meta.loopEnd > sample.meta.loopStart;
    if (looped) {
      src.loop = true;
      src.loopStart = sample.meta.loopStart / sample.bufRate;
      src.loopEnd = sample.meta.loopEnd / sample.bufRate;
    }

    const env = ctx.createGain();
    const peak = Math.max(0.002, Math.min(0.65, note.gain * masterScale * 0.52));
    const attackSec =
      attack >= 255 ? 0.004 : Math.max(0.004, Math.ceil(255 / Math.max(1, attack)) / GBA_FPS);
    const sustainRatio = sustain / 255;
    const decayEnd = startTime + attackSec;

    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(peak, decayEnd);

    if (decay === 0) {
      env.gain.setValueAtTime(Math.max(0.0001, peak * sustainRatio), decayEnd + 0.003);
    } else if (decay < 255 && sustain < 255) {
      const decayTau = Math.max(0.008, -1 / (GBA_FPS * Math.log(Math.max(1, decay) / 256)));
      env.gain.setTargetAtTime(Math.max(0.0001, peak * sustainRatio), decayEnd, decayTau);
    }

    const noteOffAt = startTime + dur;
    const releaseTau =
      release > 0
        ? Math.max(0.008, -1 / (GBA_FPS * Math.log(Math.max(1, Math.min(254, release)) / 256)))
        : 0;
    const releaseDur = release > 0 ? Math.min(1.1, releaseTau * 4.2) : 0.014;
    const stopAt = noteOffAt + releaseDur;

    if (release > 0) {
      env.gain.setTargetAtTime(0.0001, noteOffAt, releaseTau);
    } else {
      env.gain.linearRampToValueAtTime(0.0001, noteOffAt + 0.012);
    }

    let panner: StereoPannerNode | null = null;
    let tail: AudioNode = env;
    if (typeof ctx.createStereoPanner === 'function' && Math.abs(pan) > 0.02) {
      panner = ctx.createStereoPanner();
      panner.pan.setValueAtTime(pan, startTime);
      env.connect(panner);
      tail = panner;
    }
    src.connect(env);
    tail.connect(pb.busGain);

    const voiceHandle: ActiveVoiceHandle = {
      source: src,
      envGain: env,
      panner,
      lfoOsc: null,
      lfoGain: null,
      baseFreqOrRate: baseRate,
      isOsc: false,
      initialBendSemis: type === 8 ? 0 : note.bendSemis,
      basePan: pan,
      basePeak: peak,
    };

    if (type !== 8) {
      this.applyModulationAndBends(ctx, pb, note, startTime, dur, src, voiceHandle);
    }

    this.activeVoiceCount++;
    pb.nodes.add(src);
    pb.voices.add(voiceHandle);
    src.onended = () => {
      if (voiceHandle.lfoOsc) {
        try {
          voiceHandle.lfoOsc.stop();
        } catch {
          // Ignore
        }
        pb.nodes.delete(voiceHandle.lfoOsc);
      }
      pb.nodes.delete(src);
      pb.voices.delete(voiceHandle);
      this.activeVoiceCount = Math.max(0, this.activeVoiceCount - 1);
    };

    src.start(startTime);
    if (looped || stopAt < startTime + sample.buffer.duration / baseRate) {
      src.stop(stopAt);
    }
    voiceHandle.lfoOsc?.stop(stopAt);
  }

  private schedulePsgTone(
    ctx: AudioContext,
    pb: ActivePlayback,
    note: MidiNoteEvent,
    def: Extract<VoiceDefTuple, [1 | 9 | 2 | 10 | 3 | 11, ...number[]]>,
    targetNote: number,
    pan: number,
    masterScale: number,
    startTime: number,
    dur: number,
  ): void {
    const type = def[0];
    let sweep = 0;
    let duty = 2;
    let waveId = 0;
    let attack: number;
    let decay: number;
    let sustain: number;
    let release: number;

    if (type === 1 || type === 9) {
      [, , , sweep, duty, attack, decay, sustain, release] = def;
    } else if (type === 2 || type === 10) {
      [, , , duty, attack, decay, sustain, release] = def;
    } else {
      [, , , waveId, attack, decay, sustain, release] = def;
    }

    const osc = ctx.createOscillator();
    if (type === 3 || type === 11) {
      const wave = this.getProgWave(ctx, waveId);
      if (wave) osc.setPeriodicWave(wave);
      else osc.type = 'triangle';
    } else {
      const wave = this.getPulseWave(ctx, duty);
      if (wave) osc.setPeriodicWave(wave);
      else osc.type = 'square';
    }

    const baseFreq = midiToFreq(targetNote, (note.tuneSemis ?? 0) + pb.pitchSemis);
    osc.frequency.setValueAtTime(baseFreq, startTime);

    // Hardware Square 1 NR10 pitch sweep
    if ((type === 1 || type === 9) && sweep !== 0) {
      const sweepTime = (sweep >> 4) & 7;
      const sweepDown = (sweep & 8) !== 0;
      const sweepShift = sweep & 7;
      if (sweepTime > 0 && sweepShift > 0) {
        const stepSec = sweepTime / 128;
        let f = baseFreq;
        for (let t = stepSec; t <= dur + 0.05; t += stepSec) {
          const delta = f / (1 << sweepShift);
          f = sweepDown ? f - delta : f + delta;
          if (f < 25 || f > 18000) break;
          osc.frequency.setValueAtTime(f, startTime + t);
        }
      }
    }

    const env = ctx.createGain();
    const isWaveChan = type === 3 || type === 11;
    const peak = Math.max(0.002, Math.min(0.32, note.gain * masterScale * (isWaveChan ? 0.34 : 0.24)));
    const stepUnit = 1 / 64;
    const attackSec = attack === 0 ? 0.003 : Math.max(0.004, attack * 15 * stepUnit);
    const sustainRatio = sustain / 15;
    const decaySec = decay === 0 ? 0.004 : Math.max(0.005, decay * 15 * (1 - sustainRatio) * stepUnit);
    const releaseSec = release === 0 ? 0.008 : Math.max(0.01, release * 15 * Math.max(0.25, sustainRatio || 0.5) * stepUnit);

    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(peak, startTime + attackSec);
    if (sustain === 0 && decay === 0) {
      env.gain.setValueAtTime(0.0001, startTime + attackSec + 0.004);
    } else {
      env.gain.linearRampToValueAtTime(
        Math.max(0.0001, peak * sustainRatio),
        startTime + attackSec + decaySec,
      );
    }
    const noteOffAt = Math.max(startTime + attackSec + 0.004, startTime + dur);
    env.gain.setValueAtTime(Math.max(0.0001, peak * sustainRatio), noteOffAt);
    env.gain.exponentialRampToValueAtTime(0.0001, noteOffAt + releaseSec);

    let panner: StereoPannerNode | null = null;
    let tail: AudioNode = env;
    if (typeof ctx.createStereoPanner === 'function' && Math.abs(pan) > 0.02) {
      panner = ctx.createStereoPanner();
      panner.pan.setValueAtTime(pan, startTime);
      env.connect(panner);
      tail = panner;
    }
    osc.connect(env);
    tail.connect(pb.busGain);

    const voiceHandle: ActiveVoiceHandle = {
      source: osc,
      envGain: env,
      panner,
      lfoOsc: null,
      lfoGain: null,
      baseFreqOrRate: baseFreq,
      isOsc: true,
      initialBendSemis: note.bendSemis,
      basePan: pan,
      basePeak: peak,
    };

    this.applyModulationAndBends(ctx, pb, note, startTime, dur, osc, voiceHandle);

    this.activeVoiceCount++;
    pb.nodes.add(osc);
    pb.voices.add(voiceHandle);
    osc.onended = () => {
      if (voiceHandle.lfoOsc) {
        try {
          voiceHandle.lfoOsc.stop();
        } catch {
          // Ignore
        }
        pb.nodes.delete(voiceHandle.lfoOsc);
      }
      pb.nodes.delete(osc);
      pb.voices.delete(voiceHandle);
      this.activeVoiceCount = Math.max(0, this.activeVoiceCount - 1);
    };

    const stopAt = noteOffAt + releaseSec + 0.015;
    osc.start(startTime);
    osc.stop(stopAt);
    voiceHandle.lfoOsc?.stop(stopAt);
  }

  private schedulePsgNoise(
    ctx: AudioContext,
    pb: ActivePlayback,
    note: MidiNoteEvent,
    def: Extract<VoiceDefTuple, [4 | 12, ...number[]]>,
    targetNote: number,
    pan: number,
    masterScale: number,
    startTime: number,
    dur: number,
  ): void {
    const [, , , period, attack, decay, sustain, release] = def;
    const is7Bit = period === 1;
    const buf = this.getLfsrBuffer(ctx, is7Bit);

    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;

    const nrFreq = nr43Frequency(targetNote);
    const baseRate = Math.max(0.01, Math.min(16, nrFreq / buf.sampleRate));
    src.playbackRate.setValueAtTime(baseRate, startTime);

    const env = ctx.createGain();
    const peak = Math.max(0.002, Math.min(0.28, note.gain * masterScale * 0.22));
    const stepUnit = 1 / 64;
    const attackSec = attack === 0 ? 0.003 : Math.max(0.004, attack * 15 * stepUnit);
    const sustainRatio = sustain / 15;
    const decaySec = decay === 0 ? 0.004 : Math.max(0.005, decay * 15 * (1 - sustainRatio) * stepUnit);
    const releaseSec = release === 0 ? 0.008 : Math.max(0.01, release * 15 * Math.max(0.25, sustainRatio || 0.5) * stepUnit);

    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(peak, startTime + attackSec);
    env.gain.linearRampToValueAtTime(
      Math.max(0.0001, peak * sustainRatio),
      startTime + attackSec + decaySec,
    );
    const noteOffAt = Math.max(startTime + attackSec + 0.004, startTime + dur);
    env.gain.setValueAtTime(Math.max(0.0001, peak * sustainRatio), noteOffAt);
    env.gain.exponentialRampToValueAtTime(0.0001, noteOffAt + releaseSec);

    let panner: StereoPannerNode | null = null;
    let tail: AudioNode = env;
    if (typeof ctx.createStereoPanner === 'function' && Math.abs(pan) > 0.02) {
      panner = ctx.createStereoPanner();
      panner.pan.setValueAtTime(pan, startTime);
      env.connect(panner);
      tail = panner;
    }
    src.connect(env);
    tail.connect(pb.busGain);

    const voiceHandle: ActiveVoiceHandle = {
      source: src,
      envGain: env,
      panner,
      lfoOsc: null,
      lfoGain: null,
      baseFreqOrRate: baseRate,
      isOsc: false,
      initialBendSemis: note.bendSemis,
      basePan: pan,
      basePeak: peak,
    };

    this.activeVoiceCount++;
    pb.nodes.add(src);
    pb.voices.add(voiceHandle);
    src.onended = () => {
      pb.nodes.delete(src);
      pb.voices.delete(voiceHandle);
      this.activeVoiceCount = Math.max(0, this.activeVoiceCount - 1);
    };

    const stopAt = noteOffAt + releaseSec + 0.015;
    src.start(startTime);
    src.stop(stopAt);
  }

  private schedulePerc(
    pb: ActivePlayback,
    note: MidiNoteEvent,
    startTime: number,
  ): void {
    const ctx = this.ctx;
    if (!ctx) return;

    if (note.midiNote === 35 || note.midiNote === 36) {
      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(145, startTime);
      osc.frequency.exponentialRampToValueAtTime(42, startTime + 0.09);
      const peak = Math.max(0.02, Math.min(0.28, note.gain * 0.35));
      env.gain.setValueAtTime(peak, startTime);
      env.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.11);
      osc.connect(env);
      env.connect(pb.busGain);
      this.activeVoiceCount++;
      pb.nodes.add(osc);
      osc.onended = () => {
        pb.nodes.delete(osc);
        this.activeVoiceCount = Math.max(0, this.activeVoiceCount - 1);
      };
      osc.start(startTime);
      osc.stop(startTime + 0.12);
      return;
    }

    const src = ctx.createBufferSource();
    src.buffer = this.getNoiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    const isSnare = note.midiNote === 38 || note.midiNote === 40;
    const isCrash = note.midiNote === 49 || note.midiNote === 57 || note.midiNote === 55;
    filter.type = isSnare ? 'bandpass' : 'highpass';
    filter.frequency.setValueAtTime(isSnare ? 1900 : isCrash ? 4200 : 6500, startTime);

    const dur = isCrash ? 0.24 : isSnare ? 0.1 : 0.045;
    const peak = Math.max(0.01, Math.min(0.16, note.gain * (isSnare ? 0.18 : 0.11)));
    const env = ctx.createGain();
    env.gain.setValueAtTime(peak, startTime);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + dur);

    src.connect(filter);
    filter.connect(env);
    env.connect(pb.busGain);

    this.activeVoiceCount++;
    pb.nodes.add(src);
    src.onended = () => {
      pb.nodes.delete(src);
      this.activeVoiceCount = Math.max(0, this.activeVoiceCount - 1);
    };
    src.start(startTime);
    src.stop(startTime + dur + 0.01);
  }
}
