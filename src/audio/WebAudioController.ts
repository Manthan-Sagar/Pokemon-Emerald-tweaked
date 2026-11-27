import type { AudioController, AudioTrackId, SfxId } from '../types';
import { playCrySynth, playSfxSynth } from './sfx';
import {
  expRampAudioParam,
  linearRampAudioParam,
  scheduleMelodicNote,
  schedulePercussionHit,
  setAudioParam,
} from './synth';
import { BGM_TRACKS, type PlayableTrackId } from './tracks';
import type {
  AudioContextLike,
  AudioScheduledSourceLike,
  CompiledMelodicChannel,
  CompiledTrack,
  GainNodeLike,
  WebAudioControllerOptions,
} from './types';

const DEFAULT_VOLUME = 0.7;
const DEFAULT_SCHEDULE_AHEAD_SEC = 0.14;
const DEFAULT_SCHEDULER_INTERVAL_MS = 35;

interface PlaybackSession {
  readonly id: number;
  readonly trackId: PlayableTrackId;
  readonly track: CompiledTrack;
  readonly busGain: GainNodeLike;
  readonly activeNodes: Set<AudioScheduledSourceLike>;
  stepIndex: number;
  nextNoteTime: number;
  finished: boolean;
  fadeTimer?: ReturnType<typeof setTimeout>;
}

function clampVolume(value: number, fallback: number): number {
  if (typeof value !== 'number' || Number.isNaN(value)) {
    return fallback;
  }
  return Math.max(0, Math.min(1, value));
}

function resolveDefaultAudioContext(): AudioContextLike | null {
  const g = globalThis as {
    AudioContext?: new () => AudioContextLike;
    webkitAudioContext?: new () => AudioContextLike;
  };
  const Ctor = g.AudioContext ?? g.webkitAudioContext;
  if (typeof Ctor !== 'function') {
    return null;
  }
  try {
    return new Ctor();
  } catch {
    return null;
  }
}

/**
 * Web Audio API chiptune BGM sequencer and SFX synthesizer satisfying AudioController.
 * Supports 4+ GBA channels (Pulse 1, Pulse 2, Triangle bass, Noise percussion, Brass),
 * automatic browser autoplay unlocking on first keydown/pointerdown, and safe no-op
 * degradation when AudioContext is unavailable.
 */
export class WebAudioController implements AudioController {
  private readonly options: WebAudioControllerOptions;
  private readonly scheduleAheadSec: number;
  private readonly schedulerIntervalMs: number;

  private ctx: AudioContextLike | null = null;
  private contextInitAttempted = false;
  private masterGain: GainNodeLike | null = null;
  private bgmGain: GainNodeLike | null = null;
  private sfxGain: GainNodeLike | null = null;

  private volume: number;
  private muted: boolean;
  private soundMode: 'mono' | 'stereo';
  private currentTrack: AudioTrackId = 'none';

  private unlocked = false;
  private pendingResumeOnUnlock = false;
  private disposed = false;

  private nextSessionId = 1;
  private activeSession: PlaybackSession | null = null;
  private fadingSessions = new Set<PlaybackSession>();
  private sfxNodes = new Set<AudioScheduledSourceLike>();
  private schedulerTimer: ReturnType<typeof setInterval> | null = null;

  private unlockTarget: EventTarget | null = null;
  private readonly onGestureUnlock = (): void => {
    void this.unlock();
  };

  constructor(options: WebAudioControllerOptions = {}) {
    this.options = options;
    this.volume = clampVolume(options.volume ?? DEFAULT_VOLUME, DEFAULT_VOLUME);
    this.muted = Boolean(options.muted ?? false);
    this.soundMode = options.soundMode ?? 'stereo';
    this.scheduleAheadSec = Math.max(
      0.04,
      options.scheduleAheadSec ?? DEFAULT_SCHEDULE_AHEAD_SEC,
    );
    this.schedulerIntervalMs = Math.max(
      10,
      options.schedulerIntervalMs ?? DEFAULT_SCHEDULER_INTERVAL_MS,
    );

    if (options.autoAttachUnlockListeners !== false) {
      this.attachUnlockListeners();
    }
  }

  /** Returns true when Web Audio API is available and initialized (or constructible). */
  isSupported(): boolean {
    if (this.ctx) return true;
    if (this.options.audioContextFactory) {
      return this.ensureContext() !== null;
    }
    const g = globalThis as {
      AudioContext?: unknown;
      webkitAudioContext?: unknown;
    };
    return (
      typeof g.AudioContext === 'function' ||
      typeof g.webkitAudioContext === 'function'
    );
  }

  /** Returns whether browser audio playback has been unlocked. */
  isUnlocked(): boolean {
    return this.unlocked;
  }

  /** Unlocks or resumes the AudioContext cleanly on user gesture. */
  unlock(): Promise<void> | void {
    if (this.disposed) return;

    const ctx = this.ensureContext();
    if (!ctx) {
      return;
    }

    if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
      try {
        return Promise.resolve(ctx.resume())
          .then(() => {
            this.handleContextUnlocked();
          })
          .catch(() => {
            // Ignore autoplay restriction rejections until a real user gesture arrives.
          });
      } catch {
        return;
      }
    }

    this.handleContextUnlocked();
  }

  private handleContextUnlocked(): void {
    if (this.disposed || !this.ctx) return;
    if (this.ctx.state === 'suspended') {
      return;
    }

    this.unlocked = true;
    this.detachUnlockListeners();

    if (this.pendingResumeOnUnlock && this.currentTrack !== 'none') {
      this.pendingResumeOnUnlock = false;
      const trackToStart = this.currentTrack;
      if (this.activeSession) {
        this.finalizeStopSession(this.activeSession);
        this.activeSession = null;
      }
      this.startTrackSession(trackToStart, 0);
    }
  }

  /** Plays a looping or fanfare BGM track, optionally crossfading over fadeMs. */
  playBgm(track: AudioTrackId, fadeMs: number = 0): void {
    if (this.disposed) return;

    if (track === 'none') {
      this.stopBgm(fadeMs);
      return;
    }

    if (!(track in BGM_TRACKS)) {
      return;
    }

    if (track === this.currentTrack && this.activeSession && !this.activeSession.finished) {
      return;
    }

    this.currentTrack = track;

    if (this.activeSession) {
      this.stopSession(this.activeSession, fadeMs);
      this.activeSession = null;
    }

    const ctx = this.ensureContext();
    if (!ctx || !this.bgmGain) {
      return;
    }

    if (ctx.state === 'suspended') {
      this.pendingResumeOnUnlock = true;
    } else {
      this.unlocked = true;
      this.pendingResumeOnUnlock = false;
    }

    this.startTrackSession(track, fadeMs);
  }

  /** Stops active BGM playback immediately or with a smooth fade-out over fadeMs. */
  stopBgm(fadeMs: number = 0): void {
    this.currentTrack = 'none';
    this.pendingResumeOnUnlock = false;
    this.clearSchedulerTimer();

    if (this.activeSession) {
      this.stopSession(this.activeSession, fadeMs);
      this.activeSession = null;
    }
  }

  /** Plays a synthesized GBA sound effect. */
  playSfx(sfx: SfxId): void {
    if (this.disposed || this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;

    playSfxSynth({
      ctx,
      dest: this.sfxGain,
      sfx,
      stereoEnabled: this.soundMode === 'stereo',
      activeNodes: this.sfxNodes,
    });
  }

  /** Plays a species-specific pitched Pokémon cry based on National Dex number. */
  playCry(dexNumber: number = 252): void {
    if (this.disposed || this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;

    playCrySynth({
      ctx,
      dest: this.sfxGain,
      dexNumber,
      activeNodes: this.sfxNodes,
    });
  }

  /** Mutes or unmutes all audio output while preserving the configured volume level. */
  setMuted(muted: boolean): void {
    this.muted = Boolean(muted);
    this.applyMasterGain();
  }

  isMuted(): boolean {
    return this.muted;
  }

  /** Sets master volume clamped to [0, 1]. */
  setVolume(volume: number): void {
    this.volume = clampVolume(volume, this.volume);
    this.applyMasterGain();
  }

  getVolume(): number {
    return this.volume;
  }

  getCurrentTrack(): AudioTrackId {
    return this.currentTrack;
  }

  /** Configures mono vs stereo channel panning. */
  setSoundMode(mode: 'mono' | 'stereo'): void {
    this.soundMode = mode;
  }

  getSoundMode(): 'mono' | 'stereo' {
    return this.soundMode;
  }

  /** Releases timers, active audio nodes, event listeners, and AudioContext. */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    this.stopBgm(0);
    for (const session of [...this.fadingSessions]) {
      this.finalizeStopSession(session);
    }
    this.fadingSessions.clear();

    for (const node of [...this.sfxNodes]) {
      this.safeStopNode(node);
    }
    this.sfxNodes.clear();

    this.detachUnlockListeners();

    if (this.ctx && typeof this.ctx.close === 'function') {
      try {
        void Promise.resolve(this.ctx.close()).catch(() => undefined);
      } catch {
        // Ignore close errors.
      }
    }
    this.ctx = null;
    this.masterGain = null;
    this.bgmGain = null;
    this.sfxGain = null;
  }

  private ensureContext(): AudioContextLike | null {
    if (this.ctx) return this.ctx;
    if (this.contextInitAttempted) return null;
    this.contextInitAttempted = true;

    let created: AudioContext | AudioContextLike | null | undefined = null;
    try {
      created = this.options.audioContextFactory
        ? this.options.audioContextFactory()
        : resolveDefaultAudioContext();
    } catch {
      created = null;
    }

    if (!created) {
      return null;
    }

    const ctx = created as AudioContextLike;
    this.ctx = ctx;
    this.masterGain = ctx.createGain();
    this.bgmGain = ctx.createGain();
    this.sfxGain = ctx.createGain();

    this.bgmGain.connect(this.masterGain);
    this.sfxGain.connect(this.masterGain);
    this.masterGain.connect(ctx.destination);

    // Keep slight bus headroom so simultaneous multi-channel BGM + SFX peaks never clip.
    setAudioParam(this.bgmGain.gain, 0.88, ctx.currentTime);
    setAudioParam(this.sfxGain.gain, 0.9, ctx.currentTime);
    this.applyMasterGain();

    if (ctx.state !== 'suspended') {
      this.unlocked = true;
      this.detachUnlockListeners();
    }

    return ctx;
  }

  private applyMasterGain(): void {
    if (!this.ctx || !this.masterGain) return;
    const effectiveGain = this.muted ? 0 : this.volume;
    setAudioParam(this.masterGain.gain, effectiveGain, this.ctx.currentTime);
  }

  private attachUnlockListeners(): void {
    if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') {
      return;
    }
    if (this.unlockTarget) return;
    this.unlockTarget = window;
    window.addEventListener('keydown', this.onGestureUnlock, {
      capture: true,
      passive: true,
    });
    window.addEventListener('pointerdown', this.onGestureUnlock, {
      capture: true,
      passive: true,
    });
  }

  private detachUnlockListeners(): void {
    if (!this.unlockTarget || typeof this.unlockTarget.removeEventListener !== 'function') {
      this.unlockTarget = null;
      return;
    }
    this.unlockTarget.removeEventListener('keydown', this.onGestureUnlock, true);
    this.unlockTarget.removeEventListener('pointerdown', this.onGestureUnlock, true);
    this.unlockTarget = null;
  }

  private startTrackSession(trackId: PlayableTrackId, fadeMs: number): void {
    if (!this.ctx || !this.bgmGain) return;
    const track = BGM_TRACKS[trackId];
    const busGain = this.ctx.createGain();
    const now = this.ctx.currentTime;

    if (fadeMs > 0) {
      const fadeInSec = Math.min(fadeMs / 1000, 0.35);
      setAudioParam(busGain.gain, 0.0001, now);
      linearRampAudioParam(busGain.gain, 1, now + fadeInSec);
    } else {
      setAudioParam(busGain.gain, 1, now);
    }

    busGain.connect(this.bgmGain);

    const session: PlaybackSession = {
      id: this.nextSessionId++,
      trackId,
      track,
      busGain,
      activeNodes: new Set<AudioScheduledSourceLike>(),
      stepIndex: 0,
      nextNoteTime: now + 0.015,
      finished: false,
    };

    this.activeSession = session;
    this.scheduleAhead();
    this.ensureSchedulerTimer();
  }

  private stopSession(session: PlaybackSession, fadeMs: number): void {
    session.finished = true;

    if (fadeMs > 0 && this.ctx) {
      const now = this.ctx.currentTime;
      const fadeSec = fadeMs / 1000;
      setAudioParam(session.busGain.gain, Math.max(0.0001, session.busGain.gain.value), now);
      expRampAudioParam(session.busGain.gain, 0.0001, now + fadeSec);
      this.fadingSessions.add(session);
      session.fadeTimer = setTimeout(() => {
        this.fadingSessions.delete(session);
        this.finalizeStopSession(session);
      }, fadeMs + 25);
      return;
    }

    this.finalizeStopSession(session);
  }

  private finalizeStopSession(session: PlaybackSession): void {
    if (session.fadeTimer !== undefined) {
      clearTimeout(session.fadeTimer);
      session.fadeTimer = undefined;
    }
    for (const node of [...session.activeNodes]) {
      this.safeStopNode(node);
    }
    session.activeNodes.clear();
    try {
      session.busGain.disconnect?.();
    } catch {
      // Ignore already-disconnected errors.
    }
  }

  private safeStopNode(node: AudioScheduledSourceLike): void {
    try {
      node.onended = null;
      node.stop(0);
    } catch {
      // Node may not have started or may already have ended.
    }
    try {
      node.disconnect?.();
    } catch {
      // Ignore disconnect errors.
    }
  }

  private ensureSchedulerTimer(): void {
    if (this.schedulerTimer !== null) return;
    this.schedulerTimer = setInterval(() => {
      this.scheduleAhead();
    }, this.schedulerIntervalMs);
  }

  private clearSchedulerTimer(): void {
    if (this.schedulerTimer !== null) {
      clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
  }

  private scheduleAhead(): void {
    const session = this.activeSession;
    const ctx = this.ctx;
    if (!session || !ctx || session.finished) {
      this.clearSchedulerTimer();
      return;
    }

    const horizon = ctx.currentTime + this.scheduleAheadSec;
    // Guard against huge catch-up loops if a browser tab was backgrounded.
    if (session.nextNoteTime < ctx.currentTime - 0.25) {
      session.nextNoteTime = ctx.currentTime + 0.015;
    }

    let scheduledCount = 0;
    while (session.nextNoteTime < horizon && scheduledCount < 64) {
      if (session.stepIndex >= session.track.totalSteps) {
        if (!session.track.loop) {
          session.finished = true;
          this.clearSchedulerTimer();
          break;
        }
        session.stepIndex = session.track.loopStartStep;
      }

      this.scheduleTrackStep(session, session.stepIndex, session.nextNoteTime);
      session.nextNoteTime += session.track.stepSec;
      session.stepIndex += 1;
      scheduledCount += 1;
    }
  }

  private scheduleTrackStep(
    session: PlaybackSession,
    stepIndex: number,
    startTime: number,
  ): void {
    const { track, busGain, activeNodes } = session;
    const stereoEnabled = this.soundMode === 'stereo';

    this.scheduleChannelStep(
      track.pulse1,
      stepIndex,
      track.stepSec,
      startTime,
      busGain,
      stereoEnabled,
      activeNodes,
    );
    if (track.pulse2) {
      this.scheduleChannelStep(
        track.pulse2,
        stepIndex,
        track.stepSec,
        startTime,
        busGain,
        stereoEnabled,
        activeNodes,
      );
    }
    if (track.bass) {
      this.scheduleChannelStep(
        track.bass,
        stepIndex,
        track.stepSec,
        startTime,
        busGain,
        stereoEnabled,
        activeNodes,
      );
    }
    if (track.brass) {
      this.scheduleChannelStep(
        track.brass,
        stepIndex,
        track.stepSec,
        startTime,
        busGain,
        stereoEnabled,
        activeNodes,
      );
    }
    if (track.perc && track.perc.steps.length > 0) {
      const hits = track.perc.steps[stepIndex % track.perc.steps.length];
      if (hits && this.ctx) {
        for (const kind of hits) {
          schedulePercussionHit({
            ctx: this.ctx,
            dest: busGain,
            kind,
            startTime,
            volume: track.perc.volume,
            activeNodes,
          });
        }
      }
    }
  }

  private scheduleChannelStep(
    channel: CompiledMelodicChannel,
    stepIndex: number,
    stepSec: number,
    startTime: number,
    busGain: GainNodeLike,
    stereoEnabled: boolean,
    activeNodes: Set<AudioScheduledSourceLike>,
  ): void {
    if (!this.ctx || channel.steps.length === 0) return;
    const note = channel.steps[stepIndex % channel.steps.length];
    if (!note) return;

    const totalSec = note.durationSteps * stepSec;
    const durationSec = Math.max(0.015, totalSec * note.gate);
    scheduleMelodicNote({
      ctx: this.ctx,
      dest: busGain,
      instrument: channel.instrument,
      freq: note.freq,
      startTime,
      durationSec,
      gain: channel.volume * note.gainScale,
      pan: channel.pan,
      stereoEnabled,
      activeNodes,
    });
  }
}

/** Convenience factory creating a configured WebAudioController instance. */
export function createAudioController(
  options: WebAudioControllerOptions = {},
): WebAudioController {
  return new WebAudioController(options);
}
