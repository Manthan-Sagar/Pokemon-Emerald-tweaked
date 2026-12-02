import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AudioController, AudioTrackId, SfxId } from '../types';
import {
  ALL_AUDIO_TRACK_IDS,
  ALL_SFX_IDS,
  BGM_TRACKS,
  WebAudioController,
  createAudioController,
  noteToFreq,
  noteToMidi,
  parseMelodicPattern,
  parsePercussionPattern,
  type AudioBufferLike,
  type AudioBufferSourceNodeLike,
  type AudioContextLike,
  type AudioNodeLike,
  type AudioParamLike,
  type BiquadFilterNodeLike,
  type GainNodeLike,
  type OscillatorNodeLike,
  type PlayableTrackId,
  type StereoPannerNodeLike,
  type WebAudioControllerOptions,
} from './index';

interface MockAudioParam extends AudioParamLike {
  setValueAtTime: ReturnType<typeof vi.fn>;
  linearRampToValueAtTime: ReturnType<typeof vi.fn>;
  exponentialRampToValueAtTime: ReturnType<typeof vi.fn>;
}

interface MockGainNode extends GainNodeLike {
  gain: MockAudioParam;
  connect: ReturnType<typeof vi.fn>;
  disconnect: ReturnType<typeof vi.fn>;
}

interface MockOscillatorNode extends OscillatorNodeLike {
  frequency: MockAudioParam;
  connect: ReturnType<typeof vi.fn>;
  disconnect: ReturnType<typeof vi.fn>;
  start: ReturnType<typeof vi.fn>;
  stop: ReturnType<typeof vi.fn>;
  setPeriodicWave: ReturnType<typeof vi.fn>;
}

interface MockBufferSourceNode extends AudioBufferSourceNodeLike {
  connect: ReturnType<typeof vi.fn>;
  disconnect: ReturnType<typeof vi.fn>;
  start: ReturnType<typeof vi.fn>;
  stop: ReturnType<typeof vi.fn>;
}

class MockAudioContext implements AudioContextLike {
  state: AudioContextState;
  currentTime = 0;
  sampleRate = 44100;
  readonly destination: AudioNodeLike = { connect: vi.fn(), disconnect: vi.fn() };

  readonly gainNodes: MockGainNode[] = [];
  readonly oscillators: MockOscillatorNode[] = [];
  readonly bufferSources: MockBufferSourceNode[] = [];

  readonly resume = vi.fn(async () => {
    this.state = 'running';
  });
  readonly close = vi.fn(async () => {
    this.state = 'closed';
  });

  constructor(initialState: AudioContextState = 'running') {
    this.state = initialState;
  }

  private createParam(initialValue: number): MockAudioParam {
    const param: MockAudioParam = {
      value: initialValue,
      setValueAtTime: vi.fn((val: number) => {
        param.value = val;
      }),
      linearRampToValueAtTime: vi.fn((val: number) => {
        param.value = val;
      }),
      exponentialRampToValueAtTime: vi.fn((val: number) => {
        param.value = val;
      }),
    };
    return param;
  }

  createGain(): MockGainNode {
    const node: MockGainNode = {
      gain: this.createParam(1),
      connect: vi.fn(),
      disconnect: vi.fn(),
    };
    this.gainNodes.push(node);
    return node;
  }

  createOscillator(): MockOscillatorNode {
    const osc: MockOscillatorNode = {
      type: 'sine',
      frequency: this.createParam(440),
      connect: vi.fn(),
      disconnect: vi.fn(),
      start: vi.fn(),
      stop: vi.fn(),
      setPeriodicWave: vi.fn(),
      onended: null,
    };
    this.oscillators.push(osc);
    return osc;
  }

  createBuffer(channels: number, length: number, sampleRate: number): AudioBufferLike {
    const data = new Float32Array(length);
    return {
      length: channels > 0 ? length : 0,
      sampleRate,
      getChannelData: () => data,
    };
  }

  createBufferSource(): MockBufferSourceNode {
    const src: MockBufferSourceNode = {
      buffer: null,
      connect: vi.fn(),
      disconnect: vi.fn(),
      start: vi.fn(),
      stop: vi.fn(),
      onended: null,
    };
    this.bufferSources.push(src);
    return src;
  }

  createBiquadFilter(): BiquadFilterNodeLike {
    return {
      type: 'lowpass',
      frequency: this.createParam(1000),
      Q: this.createParam(1),
      connect: vi.fn(),
      disconnect: vi.fn(),
    };
  }

  createPeriodicWave(): PeriodicWave {
    return {} as PeriodicWave;
  }

  createStereoPanner(): StereoPannerNodeLike {
    return {
      pan: this.createParam(0),
      connect: vi.fn(),
      disconnect: vi.fn(),
    };
  }
}

const EXPECTED_TRACKS: readonly AudioTrackId[] = [
  'none',
  'title',
  'littleroot',
  'birch_lab',
  'route_101',
  'route_104',
  'petalburg',
  'petalburg_woods',
  'rustboro',
  'dewford',
  'slateport',
  'route_110',
  'route_111',
  'route_112',
  'mauville',
  'lavaridge',
  'verdanturf',
  'route_119',
  'fortree',
  'lilycove',
  'mossdeep',
  'sootopolis',
  'mt_pyre',
  'hideout',
  'cave_of_origin',
  'underwater',
  'safari_zone',
  'trick_house',
  'abandoned_ship',
  'abnormal_weather',
  'battle_frontier',
  'battle_tower',
  'victory_road',
  'elite_four',
  'champion',
  'hall_of_fame',
  'cave',
  'granite_cave',
  'sky_pillar',
  'pokecenter',
  'shop',
  'gym',
  'surf',
  'wild_battle',
  'trainer_battle',
  'gym_leader_battle',
  'rival_battle',
  'aqua_battle',
  'aqua_magma_leader',
  'kyogre_groudon',
  'frontier_brain',
  'legendary_battle',
  'victory_wild',
  'victory_trainer',
  'victory_gym',
  'evolution',
];

const EXPECTED_SFX: readonly SfxId[] = [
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

describe('src/audio', () => {
  const originalAudioContext = (globalThis as { AudioContext?: unknown }).AudioContext;
  const originalWebkitAudioContext = (globalThis as { webkitAudioContext?: unknown })
    .webkitAudioContext;
  const createdControllers: WebAudioController[] = [];

  function trackController(ctrl: WebAudioController): WebAudioController {
    createdControllers.push(ctrl);
    return ctrl;
  }

  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    for (const ctrl of createdControllers.splice(0)) {
      ctrl.dispose();
    }
    vi.useRealTimers();
    (globalThis as { AudioContext?: unknown }).AudioContext = originalAudioContext;
    (globalThis as { webkitAudioContext?: unknown }).webkitAudioContext =
      originalWebkitAudioContext;
  });

  describe('synth pattern utilities', () => {
    it('parses pitch strings and tracker patterns cleanly', () => {
      expect(noteToMidi('A4')).toBe(69);
      expect(noteToMidi('C4')).toBe(60);
      expect(noteToFreq('A4')).toBeCloseTo(440, 5);
      expect(noteToFreq('invalid')).toBeNull();

      const steps = parseMelodicPattern('C4 - E4:2 | . R:2 G4*');
      expect(steps).toHaveLength(8);
      expect(steps[0]?.durationSteps).toBe(2);
      expect(steps[1]).toBeNull();
      expect(steps[2]?.durationSteps).toBe(2);
      expect(steps[4]).toBeNull();
      expect(steps[7]?.gate).toBeLessThanOrEqual(0.5);

      const drums = parsePercussionPattern('K+C . S H | O T');
      expect(drums).toHaveLength(6);
      expect(drums[0]).toEqual(['K', 'C']);
      expect(drums[1]).toBeNull();
      expect(drums[2]).toEqual(['S']);
    });

    it('covers every AudioTrackId and aligns channel lengths across all 29 tracks', () => {
      expect(new Set(ALL_AUDIO_TRACK_IDS)).toEqual(new Set(EXPECTED_TRACKS));
      expect(ALL_AUDIO_TRACK_IDS).toHaveLength(EXPECTED_TRACKS.length);

      const mismatches: string[] = [];
      for (const id of EXPECTED_TRACKS) {
        if (id === 'none') continue;
        const track = BGM_TRACKS[id as PlayableTrackId];
        expect(track, `Missing compiled track ${id}`).toBeDefined();
        expect(track.totalSteps).toBeGreaterThan(0);
        expect(track.loopStartStep).toBeLessThan(track.totalSteps);
        if (track.pulse1.steps.length !== track.totalSteps) {
          mismatches.push(`${id}.pulse1=${track.pulse1.steps.length}/${track.totalSteps}`);
        }
        if (track.pulse2 && track.pulse2.steps.length !== track.totalSteps) {
          mismatches.push(`${id}.pulse2=${track.pulse2.steps.length}/${track.totalSteps}`);
        }
        if (track.bass && track.bass.steps.length !== track.totalSteps) {
          mismatches.push(`${id}.bass=${track.bass.steps.length}/${track.totalSteps}`);
        }
        if (track.brass && track.brass.steps.length !== track.totalSteps) {
          mismatches.push(`${id}.brass=${track.brass.steps.length}/${track.totalSteps}`);
        }
        if (track.perc && track.perc.steps.length !== track.totalSteps) {
          mismatches.push(`${id}.perc=${track.perc.steps.length}/${track.totalSteps}`);
        }
      }
      expect(mismatches).toEqual([]);

      expect(new Set(ALL_SFX_IDS)).toEqual(new Set(EXPECTED_SFX));
      expect(ALL_SFX_IDS).toHaveLength(EXPECTED_SFX.length);
    });

    it('enforces valid loopStartStep, non-empty lead patterns, low leading silence, and safe gain bounds on all tracks', () => {
      const playableIds = EXPECTED_TRACKS.filter((id): id is PlayableTrackId => id !== 'none');
      expect(playableIds).toHaveLength(55);

      for (const id of playableIds) {
        const track = BGM_TRACKS[id];
        expect(track.loopStartStep, `${id} loopStartStep >= 0`).toBeGreaterThanOrEqual(0);
        expect(track.loopStartStep, `${id} loopStartStep < totalSteps`).toBeLessThan(track.totalSteps);

        // Lead channel (pulse1) must have substantive melodic notes and no excessive leading silence.
        const leadNotes = track.pulse1.steps.filter((step) => step !== null);
        expect(leadNotes.length, `${id} pulse1 lead note count`).toBeGreaterThanOrEqual(16);

        let leadingRests = 0;
        for (const step of track.pulse1.steps) {
          if (step !== null) break;
          leadingRests += 1;
        }
        expect(leadingRests, `${id} pulse1 leading rest steps`).toBeLessThanOrEqual(16);

        // Keep lead notes in a clean, non-piercing GBA register (<= C6 ~ 1046.5 Hz, >= C3 ~ 130.8 Hz).
        for (const step of leadNotes) {
          expect(step.freq, `${id} lead pitch too low`).toBeGreaterThanOrEqual(130);
          expect(step.freq, `${id} lead pitch too high`).toBeLessThanOrEqual(1050);
        }

        // Verify safe gain bounds across all channels so multi-channel playback never clips.
        const melodicChannels = [track.pulse1, track.pulse2, track.bass, track.brass].filter(
          (ch): ch is NonNullable<typeof ch> => Boolean(ch),
        );
        let nominalGainSum = 0;
        let maxAccentedSum = 0;
        for (const ch of melodicChannels) {
          expect(ch.volume, `${id} channel volume > 0`).toBeGreaterThan(0);
          expect(ch.volume, `${id} channel volume <= 0.35`).toBeLessThanOrEqual(0.35);
          expect(Math.abs(ch.pan), `${id} pan in [-1, 1]`).toBeLessThanOrEqual(1);
          nominalGainSum += ch.volume;
          const maxScale = ch.steps.reduce(
            (acc, s) => (s ? Math.max(acc, s.gainScale) : acc),
            1,
          );
          maxAccentedSum += ch.volume * maxScale;
        }
        if (track.perc) {
          expect(track.perc.volume, `${id} perc volume > 0`).toBeGreaterThan(0);
          expect(track.perc.volume, `${id} perc volume <= 0.25`).toBeLessThanOrEqual(0.25);
          nominalGainSum += track.perc.volume;
          maxAccentedSum += track.perc.volume;
        }

        expect(nominalGainSum, `${id} nominal gain sum`).toBeLessThanOrEqual(0.75);
        expect(maxAccentedSum, `${id} accented gain sum`).toBeLessThanOrEqual(0.85);
      }
    });
  });

  describe('graceful no-op when AudioContext is undefined', () => {
    it('degrades safely without throwing and tracks state accurately', async () => {
      (globalThis as { AudioContext?: unknown }).AudioContext = undefined;
      (globalThis as { webkitAudioContext?: unknown }).webkitAudioContext = undefined;

      const audio: AudioController = trackController(createAudioController());
      expect((audio as WebAudioController).isSupported()).toBe(false);

      await expect(Promise.resolve(audio.unlock())).resolves.toBeUndefined();
      expect(audio.getCurrentTrack()).toBe('none');
      expect(audio.isMuted()).toBe(false);
      expect(audio.getVolume()).toBe(0.7);

      expect(() => {
        audio.playBgm('littleroot');
        expect(audio.getCurrentTrack()).toBe('littleroot');
        audio.playBgm('wild_battle', 150);
        expect(audio.getCurrentTrack()).toBe('wild_battle');
        for (const sfx of EXPECTED_SFX) {
          audio.playSfx(sfx);
        }
        (audio as WebAudioController).playCry(252);
        audio.setVolume(1.5);
        expect(audio.getVolume()).toBe(1);
        audio.setVolume(-0.4);
        expect(audio.getVolume()).toBe(0);
        audio.setMuted(true);
        expect(audio.isMuted()).toBe(true);
        audio.stopBgm(100);
        expect(audio.getCurrentTrack()).toBe('none');
      }).not.toThrow();
    });

    it('degrades safely if AudioContext constructor throws', () => {
      const audio = trackController(
        new WebAudioController({
          audioContextFactory: () => {
            throw new Error('NotAllowedError');
          },
        }),
      );
      expect(audio.isSupported()).toBe(false);
      expect(() => {
        audio.playBgm('title');
        audio.playSfx('confirm');
        audio.stopBgm();
      }).not.toThrow();
      expect(audio.getCurrentTrack()).toBe('none');
    });
  });

  describe('volume clamping and mute/unmute', () => {
    it('clamps volume to [0, 1] and updates master gain immediately', () => {
      const mockCtx = new MockAudioContext('running');
      const audio = trackController(
        new WebAudioController({
          volume: 1.8,
          audioContextFactory: () => mockCtx,
        }),
      );

      expect(audio.getVolume()).toBe(1);
      audio.unlock();
      // gainNodes[0] is masterGain
      const masterGain = mockCtx.gainNodes[0];
      expect(masterGain.gain.value).toBe(1);

      audio.setVolume(-0.25);
      expect(audio.getVolume()).toBe(0);
      expect(masterGain.gain.value).toBe(0);

      audio.setVolume(0.42);
      expect(audio.getVolume()).toBeCloseTo(0.42, 5);
      expect(masterGain.gain.value).toBeCloseTo(0.42, 5);

      audio.setVolume(2.9);
      expect(audio.getVolume()).toBe(1);
      expect(masterGain.gain.value).toBe(1);

      audio.setVolume(Number.NaN);
      expect(audio.getVolume()).toBe(1);
    });

    it('mutes and unmutes while preserving configured volume', () => {
      const mockCtx = new MockAudioContext('running');
      const audio = trackController(
        new WebAudioController({
          volume: 0.65,
          audioContextFactory: () => mockCtx,
        }),
      );

      audio.unlock();
      const masterGain = mockCtx.gainNodes[0];
      expect(audio.isMuted()).toBe(false);
      expect(masterGain.gain.value).toBeCloseTo(0.65, 5);

      audio.setMuted(true);
      expect(audio.isMuted()).toBe(true);
      expect(audio.getVolume()).toBeCloseTo(0.65, 5);
      expect(masterGain.gain.value).toBe(0);

      const oscBefore = mockCtx.oscillators.length;
      audio.playSfx('confirm');
      expect(mockCtx.oscillators.length).toBe(oscBefore);

      audio.setMuted(false);
      expect(audio.isMuted()).toBe(false);
      expect(masterGain.gain.value).toBeCloseTo(0.65, 5);

      audio.playSfx('confirm');
      expect(mockCtx.oscillators.length).toBeGreaterThan(oscBefore);
    });
  });

  describe('browser autoplay unlocking', () => {
    it('unlocks suspended AudioContext on first keydown or pointerdown and starts pending BGM', async () => {
      const mockCtx = new MockAudioContext('suspended');
      const audio = trackController(
        new WebAudioController({
          audioContextFactory: () => mockCtx,
        }),
      );

      audio.playBgm('title');
      expect(audio.getCurrentTrack()).toBe('title');
      expect(audio.isUnlocked()).toBe(false);

      const oscBeforeUnlock = mockCtx.oscillators.length;
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'z' }));
      await vi.waitFor(() => {
        expect(mockCtx.resume).toHaveBeenCalledTimes(1);
        expect(audio.isUnlocked()).toBe(true);
      });

      expect(mockCtx.oscillators.length).toBeGreaterThan(oscBeforeUnlock);

      // Subsequent pointerdown should not re-call resume once unlocked.
      window.dispatchEvent(new Event('pointerdown'));
      expect(mockCtx.resume).toHaveBeenCalledTimes(1);
    });

    it('supports unlocking on pointerdown gesture as well', async () => {
      const mockCtx = new MockAudioContext('suspended');
      const audio = trackController(
        new WebAudioController({
          audioContextFactory: () => mockCtx,
        }),
      );

      window.dispatchEvent(new Event('pointerdown'));
      await vi.waitFor(() => {
        expect(mockCtx.resume).toHaveBeenCalledTimes(1);
        expect(audio.isUnlocked()).toBe(true);
      });
    });
  });

  describe('BGM track switching, sequencer playback, and SFX synthesis', () => {
    it('switches tracks cleanly, avoids restarting identical tracks, and stops on none', () => {
      const mockCtx = new MockAudioContext('running');
      const audio = trackController(
        new WebAudioController({
          audioContextFactory: () => mockCtx,
        }),
      );

      audio.playBgm('littleroot');
      expect(audio.getCurrentTrack()).toBe('littleroot');
      const countAfterStart = mockCtx.oscillators.length;
      expect(countAfterStart).toBeGreaterThan(0);

      // Re-requesting the same active track should be a no-op.
      audio.playBgm('littleroot');
      expect(mockCtx.oscillators.length).toBe(countAfterStart);

      // Switching tracks stops active oscillators and starts new track oscillators.
      audio.playBgm('wild_battle');
      expect(audio.getCurrentTrack()).toBe('wild_battle');
      expect(mockCtx.oscillators.length).toBeGreaterThan(countAfterStart);
      expect(mockCtx.oscillators[0].stop).toHaveBeenCalled();

      // Advance mock clock to trigger lookahead sequencer across multiple steps.
      mockCtx.currentTime += 0.5;
      vi.advanceTimersByTime(100);
      const countAfterAdvance = mockCtx.oscillators.length;
      expect(countAfterAdvance).toBeGreaterThan(countAfterStart + 4);

      // Stop with fadeMs ramps down and sets current track to 'none'.
      audio.stopBgm(120);
      expect(audio.getCurrentTrack()).toBe('none');
      vi.advanceTimersByTime(200);

      // Playing 'none' also stops BGM.
      audio.playBgm('route_101');
      expect(audio.getCurrentTrack()).toBe('route_101');
      audio.playBgm('none');
      expect(audio.getCurrentTrack()).toBe('none');
    });

    it('plays every AudioTrackId and every SfxId plus species-specific cries cleanly', () => {
      const mockCtx = new MockAudioContext('running');
      const audio = trackController(
        new WebAudioController({
          audioContextFactory: () => mockCtx,
        }),
      );

      for (const trackId of EXPECTED_TRACKS) {
        audio.playBgm(trackId);
        expect(audio.getCurrentTrack()).toBe(trackId);
        if (trackId !== 'none') {
          mockCtx.currentTime += 0.2;
          vi.advanceTimersByTime(45);
        }
      }
      audio.stopBgm();
      expect(mockCtx.oscillators.length).toBeGreaterThan(50);
      expect(mockCtx.bufferSources.length).toBeGreaterThan(10);

      for (const sfx of EXPECTED_SFX) {
        const prevOsc = mockCtx.oscillators.length;
        const prevNoise = mockCtx.bufferSources.length;
        audio.playSfx(sfx);
        expect(
          mockCtx.oscillators.length + mockCtx.bufferSources.length,
          `SFX ${sfx} produced no audio nodes`,
        ).toBeGreaterThan(prevOsc + prevNoise);
      }

      // Verify classic 5-note Poké Center heal chime spawns multiple layered notes.
      const beforeHeal = mockCtx.oscillators.length;
      audio.playSfx('heal');
      expect(mockCtx.oscillators.length - beforeHeal).toBe(10);

      // Verify key combat, capture, and progression SFX spawn their expected oscillators/noise bursts.
      const beforeBadge = mockCtx.oscillators.length;
      audio.playSfx('badge_get');
      expect(mockCtx.oscillators.length - beforeBadge).toBe(14);

      const beforeLevelUp = mockCtx.oscillators.length;
      audio.playSfx('level_up');
      expect(mockCtx.oscillators.length - beforeLevelUp).toBe(5);

      const beforeHitSuper = mockCtx.oscillators.length + mockCtx.bufferSources.length;
      audio.playSfx('hit_super');
      expect(mockCtx.oscillators.length + mockCtx.bufferSources.length - beforeHitSuper).toBe(3);

      const beforeThrow = mockCtx.oscillators.length + mockCtx.bufferSources.length;
      audio.playSfx('pokeball_throw');
      expect(mockCtx.oscillators.length + mockCtx.bufferSources.length - beforeThrow).toBe(2);

      // Verify all scheduled SFX/BGM gain ramps stay within safe non-clipping bounds.
      for (const gainNode of mockCtx.gainNodes) {
        expect(Number.isFinite(gainNode.gain.value)).toBe(true);
        expect(gainNode.gain.value).toBeGreaterThanOrEqual(0);
        expect(gainNode.gain.value).toBeLessThanOrEqual(1);
      }

      // Verify species-specific cries differ in pitch by dexNumber.
      const beforeTreecko = mockCtx.oscillators.length;
      audio.playCry(252);
      const treeckoFreq = mockCtx.oscillators[beforeTreecko].frequency.value;

      const beforeRayquaza = mockCtx.oscillators.length;
      audio.playCry(384);
      const rayquazaFreq = mockCtx.oscillators[beforeRayquaza].frequency.value;

      expect(treeckoFreq).not.toBe(rayquazaFreq);
    });

    it('works with minimal AudioContext mocks, mono/stereo switching, and real AudioContext typing', () => {
      // Compile-time check that native browser AudioContext satisfies audioContextFactory.
      const nativeFactory: WebAudioControllerOptions['audioContextFactory'] = () =>
        new AudioContext();
      expect(typeof nativeFactory).toBe('function');

      const minimalOscs: OscillatorNodeLike[] = [];
      const minimalCtx: AudioContextLike = {
        currentTime: 0,
        destination: { connect: vi.fn() },
        createGain: () => ({ gain: { value: 1 }, connect: vi.fn() }),
        createOscillator: () => {
          const osc: OscillatorNodeLike = {
            type: 'sine',
            frequency: { value: 440 },
            connect: vi.fn(),
            start: vi.fn(),
            stop: vi.fn(),
          };
          minimalOscs.push(osc);
          return osc;
        },
      };

      const audio = trackController(
        new WebAudioController({
          soundMode: 'mono',
          audioContextFactory: () => minimalCtx,
        }),
      );

      expect(audio.getSoundMode()).toBe('mono');
      audio.setSoundMode('stereo');
      expect(audio.getSoundMode()).toBe('stereo');

      audio.playBgm('gym_leader_battle', 100);
      audio.playSfx('hit_super');
      audio.stopBgm(150);
      // Immediately starting a new track during a fade-out must not be cancelled by the old fade timer.
      audio.playBgm('victory_gym');
      vi.advanceTimersByTime(250);
      expect(audio.getCurrentTrack()).toBe('victory_gym');
      expect(minimalOscs.length).toBeGreaterThan(0);
    });
  });
});
