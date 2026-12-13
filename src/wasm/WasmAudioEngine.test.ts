import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import audioIndexJson from '../../public/emerald-audio-index.json';
import { WasmAudioEngine, parseMidiBytes, parseWavBytes } from './WasmAudioEngine';
import { WASM_AUDIO_EVENT } from './types';

function makeWavBytes(samples: number[], sampleRate = 13379, loopStart?: number, loopEnd?: number): Uint8Array {
  const hasSmpl = loopStart !== undefined && loopEnd !== undefined;
  const smplSize = hasSmpl ? 60 : 0;
  const smplChunkSize = hasSmpl ? 8 + smplSize : 0;
  const totalSize = 12 + 24 + 8 + samples.length + smplChunkSize;
  const out = new Uint8Array(totalSize);
  const dv = new DataView(out.buffer);
  out.set([0x52, 0x49, 0x46, 0x46], 0); // RIFF
  dv.setUint32(4, totalSize - 8, true);
  out.set([0x57, 0x41, 0x56, 0x45], 8); // WAVE
  out.set([0x66, 0x6d, 0x74, 0x20], 12); // fmt
  dv.setUint32(16, 16, true);
  dv.setUint16(20, 1, true); // PCM
  dv.setUint16(22, 1, true); // mono
  dv.setUint32(24, sampleRate, true);
  dv.setUint32(28, sampleRate, true);
  dv.setUint16(32, 1, true);
  dv.setUint16(34, 8, true);
  out.set([0x64, 0x61, 0x74, 0x61], 36); // data
  dv.setUint32(40, samples.length, true);
  for (let i = 0; i < samples.length; i++) {
    out[44 + i] = samples[i] & 0xff;
  }
  if (hasSmpl) {
    const off = 44 + samples.length;
    out.set([0x73, 0x6d, 0x70, 0x6c], off); // smpl
    dv.setUint32(off + 4, smplSize, true);
    dv.setUint32(off + 8 + 12, 60, true); // midiUnityNote
    dv.setUint32(off + 8 + 28, 1, true); // numLoops
    dv.setUint32(off + 8 + 44, loopStart!, true);
    dv.setUint32(off + 8 + 48, loopEnd!, true);
  }
  return out;
}

function makeMidiBytes(events: number[]): Uint8Array {
  return new Uint8Array([
    0x4d, 0x54, 0x68, 0x64, 0x00, 0x00, 0x00, 0x06, 0x00, 0x00, 0x00, 0x01, 0x00, 0x18,
    0x4d, 0x54, 0x72, 0x6b,
    (events.length >>> 24) & 0xff,
    (events.length >>> 16) & 0xff,
    (events.length >>> 8) & 0xff,
    events.length & 0xff,
    ...events,
  ]);
}

function createFakeAudioParam(initial = 0) {
  const calls: Array<{ fn: string; value: number; time?: number; tau?: number }> = [];
  let current = initial;
  return {
    get value() {
      return current;
    },
    set value(v: number) {
      current = v;
      calls.push({ fn: 'set', value: v });
    },
    calls,
    setValueAtTime: vi.fn((v: number, t: number) => {
      current = v;
      calls.push({ fn: 'setValueAtTime', value: v, time: t });
    }),
    linearRampToValueAtTime: vi.fn((v: number, t: number) => {
      current = v;
      calls.push({ fn: 'linearRampToValueAtTime', value: v, time: t });
    }),
    exponentialRampToValueAtTime: vi.fn((v: number, t: number) => {
      current = v;
      calls.push({ fn: 'exponentialRampToValueAtTime', value: v, time: t });
    }),
    setTargetAtTime: vi.fn((v: number, t: number, tau: number) => {
      current = v;
      calls.push({ fn: 'setTargetAtTime', value: v, time: t, tau });
    }),
    cancelScheduledValues: vi.fn((t: number) => {
      calls.push({ fn: 'cancelScheduledValues', value: current, time: t });
    }),
  };
}

function createMockAudioContext(initialState: string = 'running') {
  const bufferSources: Array<Record<string, unknown>> = [];
  const oscillators: Array<Record<string, unknown>> = [];
  const gainNodes: Array<Record<string, unknown>> = [];
  const panners: Array<Record<string, unknown>> = [];
  const periodicWaves: Array<{ real: Float32Array; imag: Float32Array }> = [];

  const ctx = {
    state: initialState,
    currentTime: 10.0,
    sampleRate: 44100,
    destination: {},
    resume: vi.fn(async () => {
      ctx.state = 'running';
    }),
    close: vi.fn(async () => {}),
    createGain: vi.fn(() => {
      const node = {
        gain: createFakeAudioParam(1),
        connect: vi.fn(),
        disconnect: vi.fn(),
      };
      gainNodes.push(node);
      return node;
    }),
    createStereoPanner: vi.fn(() => {
      const node = {
        pan: createFakeAudioParam(0),
        connect: vi.fn(),
        disconnect: vi.fn(),
      };
      panners.push(node);
      return node;
    }),
    createBiquadFilter: vi.fn(() => ({
      type: 'lowpass',
      frequency: createFakeAudioParam(1000),
      connect: vi.fn(),
    })),
    createPeriodicWave: vi.fn((real: Float32Array, imag: Float32Array) => {
      const w = { real: new Float32Array(real), imag: new Float32Array(imag) };
      periodicWaves.push(w);
      return w;
    }),
    createBuffer: vi.fn((channels: number, length: number, sampleRate: number) => {
      const chData = Array.from({ length: channels }, () => new Float32Array(length));
      return {
        numberOfChannels: channels,
        length,
        sampleRate,
        duration: length / sampleRate,
        getChannelData: (c: number) => chData[c],
        copyToChannel: (src: Float32Array, c: number) => {
          chData[c].set(src.subarray(0, length));
        },
      };
    }),
    createBufferSource: vi.fn(() => {
      const node = {
        buffer: null as unknown,
        loop: false,
        loopStart: 0,
        loopEnd: 0,
        playbackRate: createFakeAudioParam(1),
        detune: createFakeAudioParam(0),
        connect: vi.fn(),
        start: vi.fn(),
        stop: vi.fn(),
        onended: null as null | (() => void),
      };
      bufferSources.push(node);
      return node;
    }),
    createOscillator: vi.fn(() => {
      const node = {
        type: 'sine' as OscillatorType,
        frequency: createFakeAudioParam(440),
        detune: createFakeAudioParam(0),
        setPeriodicWave: vi.fn(),
        connect: vi.fn(),
        start: vi.fn(),
        stop: vi.fn(),
        onended: null as null | (() => void),
      };
      oscillators.push(node);
      return node;
    }),
  };

  return { ctx, bufferSources, oscillators, gainNodes, panners, periodicWaves };
}

function mockJsonRes(data: unknown): Response {
  return {
    ok: true,
    json: async () => data,
  } as unknown as Response;
}

function mockBinRes(bytes: Uint8Array): Response {
  const copy = new Uint8Array(bytes).buffer;
  return {
    ok: true,
    arrayBuffer: async () => copy,
  } as unknown as Response;
}

function packAudioEvents(events: Array<[number, number, number, number]>): Uint16Array {
  const u16 = new Uint16Array(events.length * 4);
  for (let i = 0; i < events.length; i++) {
    const [type, arg0, arg1, arg2] = events[i];
    u16[i * 4 + 0] = type & 0xffff;
    u16[i * 4 + 1] = arg0 & 0xffff;
    u16[i * 4 + 2] = arg1 & 0xffff;
    u16[i * 4 + 3] = arg2 & 0xffff;
  }
  return u16;
}

describe('WasmAudioEngine (TKT-02 / TKT-03 / TKT-04)', () => {
  const origAudioContext = (globalThis as { AudioContext?: unknown }).AudioContext;
  const origFetch = globalThis.fetch;

  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    (globalThis as { AudioContext?: unknown }).AudioContext = origAudioContext;
    globalThis.fetch = origFetch;
    vi.restoreAllMocks();
  });

  it('unlock() handles suspended and iOS Safari interrupted states and catches resume rejections', async () => {
    const mock = createMockAudioContext('interrupted');
    mock.ctx.resume.mockRejectedValueOnce(new Error('NotAllowedError'));
    (globalThis as { AudioContext?: unknown }).AudioContext = vi.fn(() => mock.ctx);

    const engine = new WasmAudioEngine();
    expect(() => engine.unlock()).not.toThrow();
    await Promise.resolve();
    await Promise.resolve();
    expect(mock.ctx.resume).toHaveBeenCalledTimes(1);

    mock.ctx.state = 'suspended';
    mock.ctx.resume.mockResolvedValueOnce(undefined);
    engine.unlock();
    await Promise.resolve();
    expect(mock.ctx.resume).toHaveBeenCalledTimes(2);
    engine.dispose();
  });

  it('parses mid-note pitch bends, vibrato CCs, and WAV smpl loop chunks', () => {
    // Track with bend range=2, mod=64, lfos=24, lfoDelay=6, noteOn C4, mid-note pitch bend +2 semis, noteOff
    const track = [
      0x00, 0xff, 0x51, 0x03, 0x07, 0xa1, 0x20, // 120 BPM (0.5s / 24 ticks)
      0x00, 0xb0, 20, 2, // BENDR 2
      0x00, 0xb0, 1, 64, // MOD 64
      0x00, 0xb0, 21, 24, // LFOS 24
      0x00, 0xb0, 26, 6, // LFODL 6
      0x00, 0x90, 60, 100, // noteOn C4
      0x0c, 0xe0, 0x7f, 0x7f, // +0.25s: pitch bend max up (~+2 semis)
      0x0c, 0x80, 60, 0, // +0.50s: noteOff
      0x00, 0xff, 0x2f, 0x00,
    ];
    const parsed = parseMidiBytes(makeMidiBytes(track));
    expect(parsed.notes).toHaveLength(1);
    const n = parsed.notes[0];
    expect(n.modDepth).toBe(64);
    expect(n.lfoSpeed).toBe(24);
    expect(n.lfoDelay).toBe(6);
    expect(n.bendPoints).toHaveLength(1);
    expect(n.bendPoints![0].offsetSec).toBeCloseTo(0.25, 2);
    expect(n.bendPoints![0].semis).toBeCloseTo(2, 1);

    const wav = parseWavBytes(makeWavBytes([128, 200, 50, 128], 1672, 1, 2));
    expect(wav.sampleRate).toBe(1672);
    expect(wav.loop).toBe(true);
    expect(wav.loopStart).toBe(1);
    expect(wav.loopEnd).toBe(3);
  });

  it('plays cries with reverse playback, length truncation, release envelope, chorus, and stereo/mono control', async () => {
    const mock = createMockAudioContext('running');
    (globalThis as { AudioContext?: unknown }).AudioContext = vi.fn(() => mock.ctx);

    const cryWav = makeWavBytes([128, 160, 200, 240, 180, 140, 100, 60], 10512);
    const index = {
      songs: [],
      cries: [{ id: 0, name: 'Cry_Bulbasaur', offset: 0, length: cryWav.length }],
    };

    globalThis.fetch = vi.fn(async (url: RequestInfo | URL) => {
      const s = String(url);
      if (s.endsWith('emerald-audio-index.json')) return mockJsonRes(index);
      if (s.endsWith('emerald-audio-cries.bin')) return mockBinRes(cryWav);
      return mockBinRes(new Uint8Array(0));
    }) as typeof fetch;

    const engine = new WasmAudioEngine();
    engine.startPreload('./');
    await (engine as unknown as { loadPromise: Promise<void> }).loadPromise;

    // CRY_MODE_ECHO_START: length=25, reverse=true (0x1000), stereo=true (0x2000), release=100, chorus=-64 (0xC0), pitch=15600
    const paramFlags = 25 | 0x1000 | 0x2000;
    const relChorus = 100 | (0xc0 << 8);
    const evts = packAudioEvents([
      [WASM_AUDIO_EVENT.CRY_PARAMS, paramFlags, relChorus, 15600],
      [WASM_AUDIO_EVENT.CRY_PLAY, 0, 90 | (4 << 8), 32],
    ]);
    engine.handleWasmEvents(evts, 0, 2, false);

    // Chorus spawns 2 BufferSourceNodes with reversed samples
    expect(mock.bufferSources).toHaveLength(2);
    const mainBuf = mock.bufferSources[0].buffer as { getChannelData: (c: number) => Float32Array };
    const samples = mainBuf.getChannelData(0);
    // Original last sample (60 - 128)/128 is now first sample
    expect(samples[0]).toBeCloseTo((60 - 128) / 128, 4);
    expect(samples[samples.length - 1]).toBeCloseTo((128 - 128) / 128, 4);

    // Main voice vs chorus voice playback rates differ
    const r0 = (mock.bufferSources[0].playbackRate as { value: number }).value;
    const r1 = (mock.bufferSources[1].playbackRate as { value: number }).value;
    expect(r0).toBeGreaterThan(1.0);
    expect(r1).toBeLessThan(r0);

    // Stereo=false forces pan to 0
    const monoEvts = packAudioEvents([
      [WASM_AUDIO_EVENT.CRY_PARAMS, 140, 0, 15360],
      [WASM_AUDIO_EVENT.CRY_PLAY, 0, 120, 48],
    ]);
    engine.handleWasmEvents(monoEvts, 0, 2, false);
    const lastPanner = mock.panners[mock.panners.length - 1] as { pan: { value: number } };
    expect(lastPanner.pan.value).toBe(0);

    // CRY_STOP stops all active cry nodes
    engine.handleWasmEvents(packAudioEvents([[WASM_AUDIO_EVENT.CRY_STOP, 0, 0, 0]]), 0, 1, false);
    for (const s of mock.bufferSources) {
      expect(s.stop).toHaveBeenCalled();
    }
    engine.dispose();
  });

  it('uses packed voicegroups, DirectSound samples, PSG square sweep, and LFSR noise', async () => {
    const mock = createMockAudioContext('running');
    (globalThis as { AudioContext?: unknown }).AudioContext = vi.fn(() => mock.ctx);

    const bellWav = makeWavBytes([128, 220, 128, 40, 128, 200, 128, 60], 1672); // test low-rate scaling too
    const midi = makeMidiBytes([
      0x00, 0xff, 0x51, 0x03, 0x07, 0xa1, 0x20,
      0x00, 0xc0, 0, // prog 0: DirectSound no_resample (bell)
      0x00, 0x90, 60, 127,
      0x04, 0x80, 60, 0,
      0x00, 0xc0, 1, // prog 1: Square 1 with sweep down
      0x00, 0x90, 62, 127,
      0x04, 0x80, 62, 0,
      0x00, 0xc0, 2, // prog 2: Noise (7-bit)
      0x00, 0x90, 70, 127,
      0x04, 0x80, 70, 0,
      0x00, 0xc0, 3, // prog 3: Programmable wave
      0x00, 0x90, 64, 127,
      0x04, 0x80, 64, 0,
      0x00, 0xff, 0x2f, 0x00,
    ]);

    const index = {
      songs: [
        { id: 0, name: 'test_sfx', player: 1, vg: 'test_vg', masterVol: 127, offset: 0, length: midi.length },
      ],
      cries: [],
      samples: [
        { id: 0, name: 'DirectSoundWaveData_bicycle_bell', offset: 0, length: bellWav.length, rate: 1672, loop: 0, loopStart: 0, loopEnd: 8 },
      ],
      progWaves: [Array.from({ length: 32 }, (_, i) => (i < 16 ? 15 : 0))],
      keysplits: {},
      voiceDefs: [
        [8, 60, 0, 0, 255, 249, 0, 165], // DirectSound no_resample
        [1, 60, 0, 106, 2, 0, 2, 0, 0], // Square 1 sweep down
        [4, 60, 0, 1, 0, 2, 0, 0], // Noise 7-bit
        [3, 60, 0, 0, 0, 7, 15, 1], // Prog wave
      ],
      voicegroups: {
        test_vg: { start: 0, voices: [0, 1, 2, 3] },
      },
    };

    globalThis.fetch = vi.fn(async (url: RequestInfo | URL) => {
      const s = String(url);
      if (s.endsWith('emerald-audio-index.json')) return mockJsonRes(index);
      if (s.endsWith('emerald-audio-midis.bin')) return mockBinRes(midi);
      if (s.endsWith('emerald-audio-samples.bin')) return mockBinRes(bellWav);
      return mockBinRes(new Uint8Array(0));
    }) as typeof fetch;

    const engine = new WasmAudioEngine();
    engine.startPreload('./');
    await (engine as unknown as { loadPromise: Promise<void> }).loadPromise;

    engine.handleWasmEvents(packAudioEvents([[WASM_AUDIO_EVENT.SONG_START, 0, 1, 30]]), 0, 1, false);
    for (let step = 0; step < 5; step++) {
      mock.ctx.currentTime += 0.05;
      vi.advanceTimersByTime(50);
    }

    // BufferSource 0: DirectSound low-rate sample upscaled >= 8000 Hz and rate-compensated
    expect(mock.bufferSources.length).toBeGreaterThanOrEqual(2);
    const bellBuf = mock.bufferSources[0].buffer as { sampleRate: number };
    expect(bellBuf.sampleRate).toBeGreaterThanOrEqual(8000);
    const bellRate = (mock.bufferSources[0].playbackRate as { value: number }).value;
    expect(bellRate).toBeCloseTo(1672 / bellBuf.sampleRate, 3);

    // BufferSource 1: 7-bit LFSR noise (length 127, looped)
    const noiseSrc = mock.bufferSources[1] as { loop: boolean; buffer: { length: number } };
    expect(noiseSrc.loop).toBe(true);
    expect(noiseSrc.buffer.length).toBe(127);

    // Oscillator 0: Square 1 with sweep down scheduled multiple frequency steps
    expect(mock.oscillators.length).toBeGreaterThanOrEqual(2);
    const sqFreqCalls = (mock.oscillators[0].frequency as { calls: Array<{ fn: string; value: number }> }).calls;
    expect(sqFreqCalls.length).toBeGreaterThan(1);
    expect(sqFreqCalls[sqFreqCalls.length - 1].value).toBeLessThan(sqFreqCalls[0].value);

    // Oscillator 1: Prog wave used setPeriodicWave
    expect(mock.oscillators[1].setPeriodicWave).toHaveBeenCalled();

    // Live pitch & pan & tempo controls update active voices
    engine.handleWasmEvents(
      packAudioEvents([
        [WASM_AUDIO_EVENT.PLAYER_PITCH, 1, 0xffff, 512], // +2 semitones
        [WASM_AUDIO_EVENT.PLAYER_PAN, 1, 0xffff, 64],
        [WASM_AUDIO_EVENT.PLAYER_TEMPO, 1, 384, 0], // 1.5x tempo
      ]),
      0,
      3,
      false,
    );
    expect((mock.oscillators[0].detune as { value: number }).value).toBeCloseTo(200, 1);
    engine.dispose();
  });

  it('handles temporary fadeout, fadein, permanent fadeout, and mid-note bends/vibrato', async () => {
    const mock = createMockAudioContext('running');
    (globalThis as { AudioContext?: unknown }).AudioContext = vi.fn(() => mock.ctx);

    const midi = makeMidiBytes([
      0x00, 0xff, 0x51, 0x03, 0x07, 0xa1, 0x20,
      0x00, 0xb0, 1, 48, // MOD 48
      0x00, 0xb0, 21, 22, // LFOS 22
      0x00, 0x90, 60, 100,
      0x06, 0xe0, 0x7f, 0x7f, // mid-note pitch bend
      0x30, 0x80, 60, 0, // long note
      0x00, 0xff, 0x2f, 0x00,
    ]);
    const index = {
      songs: [
        { id: 0, name: 'dummy', player: 0, offset: 0, length: 0 },
        { id: 1, name: 'mus_test', player: 0, offset: 0, length: midi.length },
      ],
      cries: [],
    };
    globalThis.fetch = vi.fn(async (url: RequestInfo | URL) => {
      const s = String(url);
      if (s.endsWith('emerald-audio-index.json')) return mockJsonRes(index);
      if (s.endsWith('emerald-audio-midis.bin')) return mockBinRes(midi);
      return mockBinRes(new Uint8Array(0));
    }) as typeof fetch;

    const engine = new WasmAudioEngine();
    engine.startPreload('./');
    await (engine as unknown as { loadPromise: Promise<void> }).loadPromise;

    // Start BGM
    engine.handleWasmEvents(packAudioEvents([[WASM_AUDIO_EVENT.SONG_START, 1, 0, 0]]), 0, 1, false);
    // Main osc + LFO osc spawned
    expect(mock.oscillators.length).toBe(2);
    const detuneCalls = (mock.oscillators[0].detune as { calls: Array<{ value: number }> }).calls;
    expect(detuneCalls.some((c) => c.value > 150)).toBe(true);

    // FadeOutTemporarily (speed 2 -> ~0.54s) pauses without deleting
    engine.handleWasmEvents(packAudioEvents([[WASM_AUDIO_EVENT.PLAYER_FADEOUT_TEMP, 0, 2, 0]]), 0, 1, false);
    vi.advanceTimersByTime(600);
    expect(mock.oscillators[0].stop).toHaveBeenCalled();

    // FadeIn resumes smoothly from 0.0001 -> 1.0
    const oscCountBefore = mock.oscillators.length;
    engine.handleWasmEvents(packAudioEvents([[WASM_AUDIO_EVENT.PLAYER_FADEIN, 0, 2, 1]]), 0, 1, false);
    expect(mock.oscillators.length).toBeGreaterThan(oscCountBefore);

    // Permanent fadeout stops player after fade
    engine.handleWasmEvents(packAudioEvents([[WASM_AUDIO_EVENT.PLAYER_FADEOUT, 0, 1, 0]]), 0, 1, false);
    vi.advanceTimersByTime(350);
    expect(mock.oscillators[mock.oscillators.length - 1].stop).toHaveBeenCalled();
    engine.dispose();
  });

  it('packs real pokeemerald assets in public/emerald-audio-index.json with bike bell, wall hit, click, and bard phonemes', () => {
    const raw = audioIndexJson as unknown as {
      songs: Array<{ name: string; vg: string }>;
      samples: Array<{ name: string; rate: number }>;
      progWaves: number[][];
      voicegroups: Record<string, { start: number; voices: number[] }>;
      voiceDefs: Array<Array<number | string>>;
    };

    expect(raw.samples.length).toBeGreaterThanOrEqual(150);
    expect(raw.progWaves.length).toBe(25);
    expect(raw.samples.some((s) => s.name === 'DirectSoundWaveData_bicycle_bell')).toBe(true);
    expect(raw.samples.some((s) => s.name === 'DirectSoundWaveData_register_noise')).toBe(true);
    expect(raw.samples.some((s) => s.name === 'DirectSoundWaveData_Phoneme_1')).toBe(true);

    const bikeBell = raw.songs.find((s) => s.name === 'se_bike_bell');
    expect(bikeBell?.vg).toBe('rs_sfx_2');
    const wallHit = raw.songs.find((s) => s.name === 'se_wall_hit');
    expect(wallHit?.vg).toBe('rs_sfx_1');
    const bard = raw.songs.find((s) => s.name === 'ph_trap_held');
    expect(bard?.vg).toBe('bard');
  });
});
