export { WebAudioController, createAudioController } from './WebAudioController';
export { ALL_AUDIO_TRACK_IDS, BGM_TRACKS, type PlayableTrackId } from './tracks';
export { ALL_SFX_IDS, playCrySynth, playSfxSynth } from './sfx';
export {
  compileTrack,
  midiToFreq,
  noteToFreq,
  noteToMidi,
  parseMelodicPattern,
  parsePercussionPattern,
} from './synth';
export type {
  AudioBufferLike,
  AudioBufferSourceNodeLike,
  AudioContextLike,
  AudioNodeLike,
  AudioParamLike,
  AudioScheduledSourceLike,
  BiquadFilterNodeLike,
  ChannelInstrument,
  CompiledMelodicChannel,
  CompiledPercussionChannel,
  CompiledTrack,
  GainNodeLike,
  MelodicChannelConfig,
  NoteStep,
  OscillatorNodeLike,
  PercussionChannelConfig,
  PercussionKind,
  StereoPannerNodeLike,
  TrackDefinition,
  WebAudioControllerOptions,
} from './types';
