import type { AudioTrackId } from '../types';
import { EMERALD_MIDI_TRACKS } from './emeraldMidiTracks';
import { compileTrack } from './synth';
import type { CompiledTrack, TrackDefinition } from './types';

export type PlayableTrackId = Exclude<AudioTrackId, 'none'>;

const TRACK_DEFINITIONS: Record<PlayableTrackId, TrackDefinition> = {
  // Title Screen: Mysterious shimmer intro (2 bars = 16 steps) -> Heroic Emerald Brass Fanfare (8 bars = 64 steps)
  title: {
    id: 'title',
    bpm: 126,
    stepsPerBeat: 2,
    loop: true,
    loopStartStep: 16,
    pulse1: {
      instrument: 'pulse25',
      volume: 0.16,
      pan: -0.15,
      pattern:
        // Intro (16 steps)
        'D5 - A4 - D5 - F5 - | E5 - A4 - E5 - G5 - | ' +
        // Main heroic Hoenn fanfare (64 steps)
        'D5:3 E5 F5:2 A5:2 | G5:2 F5:2 E5:2 D5:2 | C5:3 D5 E5:2 G5:2 | F5:4 E5:4 | ' +
        'D5:3 F5 A5:2 D6:2 | C6:2 Bb5:2 A5:2 G5:2 | F5:2 G5:2 A5:2 E5:2 | D5:6 R:2',
    },
    pulse2: {
      instrument: 'pulse12',
      volume: 0.1,
      pan: 0.2,
      pattern:
        'A4 - F4 - A4 - D5 - | A4 - G4 - A4 - C#5 - | ' +
        'A4:2 D5:2 D5:2 F5:2 | E5:2 D5:2 C#5:2 A4:2 | G4:2 C5:2 C5:2 E5:2 | D5:4 C#5:4 | ' +
        'A4:2 D5:2 F5:2 A5:2 | G5:2 G5:2 F5:2 E5:2 | D5:2 E5:2 F5:2 C#5:2 | A4:6 R:2',
    },
    brass: {
      instrument: 'brass',
      volume: 0.12,
      pan: 0.05,
      pattern:
        'R:8 | R:8 | ' +
        'D4:4 F4:4 | G4:4 A4:4 | C4:4 E4:4 | D4:4 A3:4 | ' +
        'D4:4 A4:4 | Bb4:4 A4:4 | D4:4 A3:4 | D4:6 R:2',
    },
    bass: {
      instrument: 'triangle',
      volume: 0.22,
      pattern:
        'D3 . D3 . D3 . D3 . | A2 . A2 . A2 . A2 . | ' +
        'D3 D3 A2 D3 D3 D3 A2 D3 | G2 G2 D3 G2 A2 A2 E3 A2 | C3 C3 G2 C3 C3 C3 G2 C3 | Bb2 Bb2 F2 Bb2 A2 A2 E2 A2 | ' +
        'D3 D3 A2 D3 D3 D3 A2 D3 | G2 G2 D3 G2 A2 A2 E2 A2 | Bb2 Bb2 F2 Bb2 A2 A2 E2 A2 | D3:4 D3:2 R:2',
    },
    perc: {
      volume: 0.14,
      pattern:
        'H . H . H . H . | H . H . S S S S | ' +
        'K+C . H . S . H . | K . H K S . H . | K . H . S . H . | K . H . S T S T | ' +
        'K+C . H . S . H . | K . H K S . H O | K . H . S . H . | K+C . . . S . S .',
    },
  },

  // Littleroot Town: Warm, gentle pastoral F major melody
  littleroot: {
    id: 'littleroot',
    bpm: 104,
    stepsPerBeat: 2,
    pulse1: {
      instrument: 'pulse25',
      volume: 0.15,
      pan: -0.1,
      pattern:
        'C5:2 A4:2 F4:2 G4:2 | A4:3 Bb4 C5:4 | D5:2 C5:2 Bb4:2 A4:2 | G4:4 R:4 | ' +
        'C5:2 A4:2 F4:2 A4:2 | G4:3 A4 Bb4:2 G4:2 | A4:2 F4:2 G4:2 E4:2 | F4:6 R:2',
    },
    pulse2: {
      instrument: 'pulse12',
      volume: 0.08,
      pan: 0.22,
      pattern:
        'A4 . F4 . C4 . E4 . | F4 . F4 . A4 . F4 . | Bb4 . F4 . F4 . F4 . | E4 . C4 . G4 . E4 . | ' +
        'A4 . F4 . C4 . F4 . | E4 . F4 . G4 . E4 . | F4 . D4 . E4 . C4 . | C4:4 A3:2 R:2',
    },
    bass: {
      instrument: 'triangle',
      volume: 0.2,
      pattern:
        'F3:2 C3:2 F3:2 C3:2 | F3:2 C3:2 F3:2 C3:2 | Bb2:2 F3:2 Bb2:2 F3:2 | C3:2 G3:2 C3:2 G2:2 | ' +
        'F3:2 C3:2 A2:2 D3:2 | G2:2 D3:2 C3:2 G2:2 | F3:2 Bb2:2 C3:2 C3:2 | F3:4 F2:2 R:2',
    },
    perc: {
      volume: 0.06,
      pattern:
        'H . . . H . . . | H . . . H . T . | H . . . H . . . | H . . . T . H . | ' +
        'H . . . H . . . | H . . . H . T . | H . . . H . . . | H . . . . . . .',
    },
  },

  // Birch's Lab: Curious, cheerful G major academic bounce
  birch_lab: {
    id: 'birch_lab',
    bpm: 118,
    stepsPerBeat: 2,
    pulse1: {
      instrument: 'pulse50',
      volume: 0.14,
      pan: -0.1,
      pattern:
        'B4* G4* D5:2 B4* G4* E5:2 | D5:2 B4:2 A4:4 | C5* A4* E5:2 C5* A4* F#5:2 | D5:4 B4:4 | ' +
        'G5:2 F#5:2 E5:2 D5:2 | C5:2 B4:2 A4:2 G4:2 | A4:2 B4:2 C5:2 F#4:2 | G4:6 R:2',
    },
    pulse2: {
      instrument: 'pulse12',
      volume: 0.09,
      pan: 0.18,
      pattern:
        'G4 . B4 . G4 . C5 . | B4 . G4 . F#4 . D4 . | A4 . C5 . A4 . D5 . | B4 . G4 . G4 . D4 . | ' +
        'B4 . A4 . G4 . B4 . | E4 . G4 . F#4 . D4 . | E4 . G4 . A4 . D4 . | B4:4 G4:2 R:2',
    },
    bass: {
      instrument: 'triangle',
      volume: 0.2,
      pattern:
        'G3 . D3 . G3 . C3 . | G3 . D3 . D3 . A2 . | A2 . E3 . D3 . A2 . | G3 . D3 . G3 . D3 . | ' +
        'G3 . D3 . E3 . B2 . | C3 . G2 . D3 . B2 . | C3 . E3 . D3 . D2 . | G2:4 G3:2 R:2',
    },
    perc: {
      volume: 0.1,
      pattern:
        'K . H . S . H . | K . H . S . T . | K . H . S . H . | K . H . S T S . | ' +
        'K . H . S . H . | K . H . S . H . | K . H . S . S . | K . H . S . . .',
    },
  },

  // Route 101: Energetic, optimistic adventure march in C/F major
  route_101: {
    id: 'route_101',
    bpm: 132,
    stepsPerBeat: 2,
    pulse1: {
      instrument: 'pulse25',
      volume: 0.16,
      pan: -0.1,
      pattern:
        'G4:2 C5:2 E5:2 C5:2 | G5:3 E5 C5:4 | A4:2 C5:2 F5:2 D5:2 | B4:3 C5 D5:4 | ' +
        'E5:2 G5:2 C6:2 G5:2 | F5:2 E5:2 D5:2 C5:2 | A4:2 F5:2 E5:2 D5:2 | C5:6 R:2',
    },
    pulse2: {
      instrument: 'pulse12',
      volume: 0.1,
      pan: 0.2,
      pattern:
        'E4 . G4 . C5 . G4 . | E5 . C5 . G4 . E4 . | F4 . A4 . C5 . A4 . | G4 . A4 . B4 . G4 . | ' +
        'C5 . E5 . G5 . E5 . | D5 . C5 . B4 . G4 . | F4 . C5 . C5 . B4 . | E4:4 G4:2 R:2',
    },
    bass: {
      instrument: 'triangle',
      volume: 0.22,
      pattern:
        'C3 . G2 . C3 . G2 . | C3 . G2 . C3 . E2 . | F2 . C3 . F2 . C3 . | G2 . D3 . G2 . B2 . | ' +
        'C3 . G2 . E3 . C3 . | D3 . A2 . G2 . D3 . | F2 . F2 . G2 . G2 . | C3 . G2 . C3 . R:2',
    },
    perc: {
      volume: 0.13,
      pattern:
        'K . H . S . H . | K . H K S . H . | K . H . S . H . | K . H . S T S T | ' +
        'K+C . H . S . H . | K . H K S . H O | K . H . S . S . | K . H . S . . .',
    },
  },

  // Route 104: Breezy coastal Hoenn trumpets & bright major 6th melody in Bb major
  route_104: {
    id: 'route_104',
    bpm: 136,
    stepsPerBeat: 2,
    pulse1: {
      instrument: 'brass',
      volume: 0.16,
      pan: -0.08,
      pattern:
        'F5:2 D5:2 Bb4:2 D5:2 | G5:3 F5 D5:4 | Eb5:2 C5:2 G4:2 C5:2 | F5:4 A4:4 | ' +
        'Bb4:2 D5:2 F5:2 Bb5:2 | A5:2 G5:2 F5:2 D5:2 | Eb5:2 G5:2 F5:2 C5:2 | Bb4:6 R:2',
    },
    pulse2: {
      instrument: 'pulse25',
      volume: 0.1,
      pan: 0.22,
      pattern:
        'D5 . Bb4 . F4 . Bb4 . | Eb5 . D5 . Bb4 . F4 . | C5 . G4 . Eb4 . G4 . | C5 . A4 . F4 . C4 . | ' +
        'F4 . Bb4 . D5 . F5 . | F5 . Eb5 . D5 . Bb4 . | Bb4 . Eb5 . C5 . A4 . | F4:4 D4:2 R:2',
    },
    bass: {
      instrument: 'triangle',
      volume: 0.22,
      pattern:
        'Bb2 . F3 . Bb2 . F3 . | Eb3 . Bb2 . Bb2 . F3 . | C3 . G3 . C3 . G3 . | F2 . C3 . F2 . C3 . | ' +
        'Bb2 . F3 . Bb2 . D3 . | Eb3 . Bb2 . Bb2 . F2 . | Eb2 . Bb2 . F2 . C3 . | Bb2:4 F2:2 R:2',
    },
    perc: {
      volume: 0.13,
      pattern:
        'K . H . S . H . | K . H . S . H O | K . H . S . H . | K . H K S T S . | ' +
        'K+C . H . S . H . | K . H K S . H . | K . H . S . S . | K . H . S . . .',
    },
  },

  // Petalburg City: Calm, dignified formal town theme in Eb major
  petalburg: {
    id: 'petalburg',
    bpm: 108,
    stepsPerBeat: 2,
    pulse1: {
      instrument: 'pulse50',
      volume: 0.14,
      pan: -0.1,
      pattern:
        'Eb5:3 F5 G5:2 Bb5:2 | Ab5:2 G5:2 F5:4 | G5:3 F5 Eb5:2 C5:2 | D5:4 Bb4:4 | ' +
        'Eb5:2 G5:2 Bb5:2 G5:2 | Ab5:2 F5:2 D5:2 F5:2 | Eb5:2 C5:2 D5:2 Bb4:2 | Eb5:6 R:2',
    },
    pulse2: {
      instrument: 'pulse12',
      volume: 0.09,
      pan: 0.2,
      pattern:
        'G4 . Bb4 . Eb5 . G5 . | F5 . Eb5 . D5 . Bb4 . | Eb5 . D5 . C5 . Ab4 . | Bb4 . F4 . D4 . Bb3 . | ' +
        'G4 . Bb4 . Eb5 . Bb4 . | C5 . Ab4 . F4 . Bb4 . | G4 . Ab4 . F4 . Ab4 . | G4:4 Eb4:2 R:2',
    },
    bass: {
      instrument: 'triangle',
      volume: 0.2,
      pattern:
        'Eb3:2 Bb2:2 Eb3:2 G2:2 | Ab2:2 Eb3:2 Bb2:2 F2:2 | Eb2:2 G2:2 Ab2:2 C3:2 | Bb2:2 F2:2 Bb2:2 D2:2 | ' +
        'Eb3:2 Bb2:2 G2:2 Eb2:2 | Ab2:2 C3:2 Bb2:2 F2:2 | G2:2 Ab2:2 Bb2:2 Bb2:2 | Eb3:4 Eb2:2 R:2',
    },
    perc: {
      volume: 0.08,
      pattern:
        'K . H . T . H . | K . H . T . H . | K . H . T . H . | K . H . T . S . | ' +
        'K . H . T . H . | K . H . T . H . | K . H . T . T . | K . . . . . . .',
    },
  },

  // Petalburg Woods: Moody, mysterious Dorian forest atmosphere
  petalburg_woods: {
    id: 'petalburg_woods',
    bpm: 102,
    stepsPerBeat: 4,
    pulse1: {
      instrument: 'pulse12',
      volume: 0.13,
      pan: -0.18,
      pattern:
        'D5* . F5* . A5* . R . G5* . E5* . C5* . R . | D5:2 A4* . F4* . A4* . E4:4 R:4 | ' +
        'D5* . E5* . F5* . A5* . B5* . A5* . F5* . D5* . | E5:2 C5* . A4:2 F4* . D4:4 R:4',
    },
    pulse2: {
      instrument: 'pulse25',
      volume: 0.08,
      pan: 0.24,
      pattern:
        'R:4 D4 . . . R:4 C4 . . . | Bb3 . . . A3 . . . D4 . . . R:4 | ' +
        'R:4 F4 . . . G4 . . . F4 . . . | C4 . . . A3 . . . A3:4 R:4',
    },
    bass: {
      instrument: 'triangle',
      volume: 0.2,
      pattern:
        'D3:4 R:2 D3:2 C3:4 R:2 C3:2 | Bb2:4 A2:4 D3:4 R:4 | ' +
        'D3:4 R:2 D3:2 G2:4 F2:4 | C3:4 A2:4 D3:4 R:4',
    },
    perc: {
      volume: 0.09,
      pattern:
        'H . H . T . H . H . H . T . H . | H . H . T . H . K . . . H . T . | ' +
        'H . H . T . H . H . H . T . H . | H . H . T . H . K . . . . . . .',
    },
  },

  // Rustboro City: Industrious, proud stone-city march in Bb major
  rustboro: {
    id: 'rustboro',
    bpm: 120,
    stepsPerBeat: 2,
    pulse1: {
      instrument: 'pulse50',
      volume: 0.15,
      pan: -0.1,
      pattern:
        'D5:2 F5:2 Bb5:2 F5:2 | G5:2 Eb5:2 C5:4 | F5:2 D5:2 Bb4:2 D5:2 | C5:2 A4:2 F4:4 | ' +
        'Bb4:2 C5:2 D5:2 F5:2 | G5:2 Bb5:2 A5:2 F5:2 | G5:2 Eb5:2 F5:2 A4:2 | Bb4:6 R:2',
    },
    pulse2: {
      instrument: 'pulse25',
      volume: 0.09,
      pan: 0.2,
      pattern:
        'Bb4* D5* F5* D5* Bb4* D5* F5* D5* | Eb5* G5* Bb5* G5* Eb5* C5* A4* F4* | ' +
        'D5* F5* Bb5* F5* D5* Bb4* D5* Bb4* | A4* C5* F5* C5* A4* C5* F4* R | ' +
        'F4* Bb4* D5* Bb4* F4* Bb4* D5* Bb4* | Eb5* G5* Eb5* G5* F5* C5* A4* F4* | ' +
        'Eb5* G5* C5* G5* D5* F5* C5* F4* | D4:4 F4:2 R:2',
    },
    bass: {
      instrument: 'triangle',
      volume: 0.21,
      pattern:
        'Bb2 . F3 . Bb2 . F3 . | Eb3 . Bb2 . F2 . C3 . | Bb2 . F3 . Bb2 . F3 . | F2 . C3 . F2 . C3 . | ' +
        'Bb2 . F3 . Bb2 . D3 . | Eb3 . Bb2 . F3 . C3 . | Eb2 . C3 . F2 . F2 . | Bb2:4 Bb2:2 R:2',
    },
    perc: {
      volume: 0.12,
      pattern:
        'K . H . S . H . | K . H . S . S . | K . H . S . H . | K . H . S T S . | ' +
        'K . H . S . H . | K . H K S . H . | K . H . S . S . | K . H . S . . .',
    },
  },

  // Dewford Town: Laid-back, sunny island groove in A major
  dewford: {
    id: 'dewford',
    bpm: 112,
    stepsPerBeat: 2,
    pulse1: {
      instrument: 'pulse25',
      volume: 0.15,
      pan: -0.1,
      pattern:
        'E5* . C#5* . A4:2 E5:2 | F#5:2 E5:2 C#5:4 | D5* . B4* . G#4:2 D5:2 | E5:2 C#5:2 A4:4 | ' +
        'A5:2 F#5:2 D5:2 F#5:2 | E5:2 C#5:2 A4:2 C#5:2 | B4:2 D5:2 E5:2 G#4:2 | A4:6 R:2',
    },
    pulse2: {
      instrument: 'pulse12',
      volume: 0.09,
      pan: 0.22,
      pattern:
        'R C#5 R A4 R E4 R A4 | R D5 R B4 R A4 R E4 | R B4 R G#4 R E4 R G#4 | R C#5 R A4 R E4 R A4 | ' +
        'R D5 R A4 R D5 R A4 | R C#5 R A4 R E4 R A4 | R B4 R D5 R B4 R E4 | C#4:4 E4:2 R:2',
    },
    bass: {
      instrument: 'triangle',
      volume: 0.21,
      pattern:
        'A2:2 . E3 A2 . E3 . | D3:2 . A2 A2 . E3 . | E2:2 . B2 E2 . B2 . | A2:2 . E3 A2 . E3 . | ' +
        'D3:2 . A2 D3 . A2 . | A2:2 . E3 A2 . E3 . | E2:2 . B2 E2 . E3 . | A2:4 E2:2 R:2',
    },
    perc: {
      volume: 0.1,
      pattern:
        'K . H . T . H K | . . H . T . H . | K . H . T . H K | . . H . S . H . | ' +
        'K . H . T . H K | . . H . T . H . | K . H . T . S . | K . . . T . . .',
    },
  },

  // Slateport City: Grand harbor brass fanfare & lively walking bass in F major
  slateport: {
    id: 'slateport',
    bpm: 130,
    stepsPerBeat: 2,
    pulse1: {
      instrument: 'brass',
      volume: 0.16,
      pan: -0.05,
      pattern:
        'C5:2 F5:2 A5:2 F5:2 | G5:3 E5 C5:4 | D5:2 F5:2 Bb5:2 A5:2 | G5:4 C5:4 | ' +
        'F5:2 A5:2 C6:2 A5:2 | Bb5:2 G5:2 E5:2 C5:2 | D5:2 F5:2 G5:2 E5:2 | F5:6 R:2',
    },
    pulse2: {
      instrument: 'pulse25',
      volume: 0.1,
      pan: 0.2,
      pattern:
        'A4 . C5 . F5 . C5 . | E5 . C5 . G4 . C5 . | Bb4 . D5 . F5 . D5 . | E5 . C5 . G4 . E4 . | ' +
        'C5 . F5 . A5 . F5 . | G5 . E5 . C5 . G4 . | Bb4 . D5 . C5 . Bb4 . | A4:4 C5:2 R:2',
    },
    bass: {
      instrument: 'triangle',
      volume: 0.22,
      pattern:
        'F3 . C3 . F3 . A2 . | C3 . G2 . C3 . E2 . | Bb2 . F3 . Bb2 . D3 . | C3 . G2 . C3 . E2 . | ' +
        'F3 . C3 . A2 . F2 . | Bb2 . G2 . C3 . G2 . | Bb2 . D3 . C3 . C2 . | F2:4 C3:2 R:2',
    },
    perc: {
      volume: 0.13,
      pattern:
        'K+C . H . S . H . | K . H K S . H . | K . H . S . H . | K . H K S T S . | ' +
        'K+C . H . S . H . | K . H K S . H O | K . H . S . S . | K . H . S . . .',
    },
  },

  // Route 110: High-energy cycling / adventure theme in G major (16th-note arps!)
  route_110: {
    id: 'route_110',
    bpm: 146,
    stepsPerBeat: 4,
    pulse1: {
      instrument: 'pulse25',
      volume: 0.16,
      pan: -0.12,
      pattern:
        'D5:2 G5:2 B5:4 A5:2 G5:2 F#5:2 G5:2 | E5:4 C5:4 D5:4 R:4 | ' +
        'C5:2 E5:2 G5:4 F#5:2 E5:2 D5:2 C5:2 | D5:6 B4:2 G4:4 R:4 | ' +
        'G5:2 A5:2 B5:4 D6:2 B5:2 G5:2 D5:2 | E5:2 G5:2 C6:4 B5:2 A5:2 G5:2 E5:2 | ' +
        'D5:2 G5:2 B5:2 G5:2 A5:4 F#5:4 | G5:8 R:8',
    },
    pulse2: {
      instrument: 'pulse12',
      volume: 0.09,
      pan: 0.22,
      pattern:
        'G4 B4 D5 B4 G4 B4 D5 B4 G4 B4 D5 B4 F#4 A4 D5 A4 | C5 E5 G5 E5 C5 E5 G5 E5 D5 F#5 A5 F#5 D5 F#5 A5 F#5 | ' +
        'C4 E4 G4 E4 C4 E4 G4 E4 A4 C5 E5 C5 A4 C5 E5 C5 | B4 D5 G5 D5 B4 D5 G5 D5 G4 B4 D5 B4 G4 B4 D5 B4 | ' +
        'B4 D5 G5 D5 B4 D5 G5 D5 B4 D5 G5 D5 B4 D5 G5 D5 | C5 E5 G5 E5 C5 E5 G5 E5 C5 E5 A5 E5 C5 E5 A5 E5 | ' +
        'B4 D5 G5 D5 B4 D5 G5 D5 A4 D5 F#5 D5 A4 D5 F#5 D5 | B4:4 D5:4 G5:4 R:4',
    },
    bass: {
      instrument: 'triangle',
      volume: 0.22,
      pattern:
        'G3 . G3 . D3 . G3 . G3 . G3 . D3 . G3 . | C3 . C3 . G2 . C3 . D3 . D3 . A2 . D3 . | ' +
        'C3 . C3 . G2 . C3 . A2 . A2 . E2 . A2 . | G2 . G2 . D3 . G2 . G2 . G2 . D3 . G2 . | ' +
        'G3 . G3 . D3 . G3 . G3 . G3 . D3 . G3 . | C3 . C3 . G2 . C3 . A2 . A2 . E2 . A2 . | ' +
        'D3 . D3 . G2 . G2 . D3 . D3 . A2 . D3 . | G2:4 D3:4 G2:4 R:4',
    },
    perc: {
      volume: 0.14,
      pattern:
        'K+C . H . S . H . K . H K S . H . | K . H . S . H . K . H . S T S T | ' +
        'K . H . S . H . K . H K S . H . | K . H . S . H . K . H . S . S . | ' +
        'K+C . H . S . H . K . H K S . H O | K . H . S . H . K . H K S . H . | ' +
        'K . H . S . H . K . H . S T S T | K+C . . . S . S . K . . . . . . .',
    },
  },

  // Route 111: Sun-baked desert frontier in E Phrygian / minor
  route_111: {
    id: 'route_111',
    bpm: 122,
    stepsPerBeat: 2,
    pulse1: {
      instrument: 'pulse25',
      volume: 0.15,
      pan: -0.1,
      pattern:
        'E4:2 F4:2 G4:2 A4:2 | G4:3 F4 E4:4 | F4:2 A4:2 C5:2 B4:2 | A4:4 G4:4 | ' +
        'E5:2 D5:2 C5:2 B4:2 | A4:2 G4:2 F4:4 | G4:2 F4:2 E4:2 D4:2 | E4:6 R:2',
    },
    pulse2: {
      instrument: 'pulse12',
      volume: 0.09,
      pan: 0.2,
      pattern:
        'B3 . E4 . B3 . E4 . | C4 . E4 . B3 . E4 . | C4 . F4 . D4 . F4 . | C4 . E4 . B3 . D4 . | ' +
        'G4 . F4 . E4 . G4 . | C4 . E4 . A3 . D4 . | B3 . D4 . G3 . B3 . | B3:4 G3:2 R:2',
    },
    bass: {
      instrument: 'triangle',
      volume: 0.21,
      pattern:
        'E3 . B2 . E3 . B2 . | C3 . G2 . E3 . B2 . | F2 . C3 . D3 . A2 . | E3 . B2 . G2 . D3 . | ' +
        'C3 . G2 . A2 . E2 . | F2 . C3 . D2 . A2 . | G2 . D3 . E2 . B2 . | E3:4 E2:2 R:2',
    },
    perc: {
      volume: 0.11,
      pattern:
        'K . H . S . H . | K . H . S . T . | K . H . S . H . | K . H . S T S . | ' +
        'K . H . S . H . | K . H . S . T . | K . H . S . S . | K . H . S . . .',
    },
  },

  // Route 112: Brisk mountain trail climb in A Dorian
  route_112: {
    id: 'route_112',
    bpm: 130,
    stepsPerBeat: 2,
    pulse1: {
      instrument: 'pulse25',
      volume: 0.15,
      pan: -0.1,
      pattern:
        'A4:2 C5:2 E5:2 D5:2 | C5:2 B4:2 A4:4 | D5:2 F#5:2 A5:2 G5:2 | E5:4 D5:4 | ' +
        'A5:2 G5:2 E5:2 C5:2 | D5:2 E5:2 G5:2 E5:2 | D5:2 C5:2 B4:2 G4:2 | A4:6 R:2',
    },
    pulse2: {
      instrument: 'pulse12',
      volume: 0.09,
      pan: 0.2,
      pattern:
        'E4 . A4 . C5 . A4 . | G4 . D4 . E4 . C4 . | F#4 . A4 . D5 . B4 . | G4 . C5 . F#4 . A4 . | ' +
        'C5 . E5 . G4 . C5 . | F#4 . A4 . B4 . G4 . | F#4 . A4 . G4 . D4 . | E4:4 C4:2 R:2',
    },
    bass: {
      instrument: 'triangle',
      volume: 0.21,
      pattern:
        'A2 . E3 . A2 . E3 . | G2 . D3 . A2 . E2 . | D3 . A2 . G2 . D3 . | C3 . G2 . D3 . A2 . | ' +
        'A2 . E3 . C3 . G2 . | D3 . A2 . G2 . D3 . | D3 . A2 . G2 . D2 . | A2:4 E2:2 R:2',
    },
    perc: {
      volume: 0.12,
      pattern:
        'K . H . S . H . | K . H K S . H . | K . H . S . H . | K . H . S T S . | ' +
        'K+C . H . S . H . | K . H K S . H . | K . H . S . S . | K . H . S . . .',
    },
  },

  // Mauville City: Electric, upbeat E major city shuffle
  mauville: {
    id: 'mauville',
    bpm: 134,
    stepsPerBeat: 2,
    pulse1: {
      instrument: 'pulse25',
      volume: 0.15,
      pan: -0.1,
      pattern:
        'B4:2 E5:2 G#5:2 E5:2 | F#5:2 D#5:2 B4:4 | C#5:2 E5:2 A5:2 G#5:2 | F#5:4 B4:4 | ' +
        'G#5:2 B5:2 E6:2 B5:2 | A5:2 G#5:2 F#5:2 E5:2 | D#5:2 F#5:2 B4:2 D#5:2 | E5:6 R:2',
    },
    pulse2: {
      instrument: 'pulse12',
      volume: 0.09,
      pan: 0.22,
      pattern:
        'G#4* B4* E5* B4* G#4* B4* E5* B4* | F#4* B4* D#5* B4* F#4* B4* D#5* B4* | ' +
        'A4* C#5* E5* C#5* A4* C#5* E5* C#5* | B4* D#5* F#5* D#5* B4* F#4* D#4* B3* | ' +
        'B4* E5* G#5* E5* B4* E5* G#5* E5* | A4* C#5* E5* C#5* A4* C#5* E5* C#5* | ' +
        'F#4* B4* D#5* B4* F#4* A4* B4* D#5* | G#4:4 B4:2 R:2',
    },
    bass: {
      instrument: 'triangle',
      volume: 0.22,
      pattern:
        'E3 . B2 . E3 . G#2 . | B2 . F#2 . B2 . D#2 . | A2 . E3 . A2 . C#3 . | B2 . F#2 . B2 . D#2 . | ' +
        'E3 . B2 . G#2 . E2 . | A2 . E3 . C#3 . A2 . | B2 . F#2 . B2 . B1 . | E2:4 B2:2 R:2',
    },
    perc: {
      volume: 0.13,
      pattern:
        'K . H . S . H . | K . H K S . H . | K . H . S . H . | K . H . S T S . | ' +
        'K+C . H . S . H . | K . H K S . H O | K . H . S . S . | K . H . S . . .',
    },
  },

  // Lavaridge Town: Warm, soothing hot-springs town theme in G major
  lavaridge: {
    id: 'lavaridge',
    bpm: 108,
    stepsPerBeat: 2,
    pulse1: {
      instrument: 'pulse50',
      volume: 0.14,
      pan: -0.08,
      pattern:
        'D5:2 B4:2 G4:2 A4:2 | B4:3 C5 D5:4 | E5:2 D5:2 C5:2 B4:2 | A4:4 R:4 | ' +
        'D5:2 B4:2 G4:2 B4:2 | A4:3 B4 C5:2 A4:2 | B4:2 G4:2 A4:2 F#4:2 | G4:6 R:2',
    },
    pulse2: {
      instrument: 'pulse12',
      volume: 0.08,
      pan: 0.2,
      pattern:
        'B4 . G4 . D4 . F#4 . | G4 . A4 . B4 . G4 . | C5 . G4 . A4 . G4 . | F#4 . D4 . A4 . F#4 . | ' +
        'B4 . G4 . D4 . G4 . | F#4 . G4 . A4 . F#4 . | G4 . E4 . F#4 . D4 . | D4:4 B3:2 R:2',
    },
    bass: {
      instrument: 'triangle',
      volume: 0.2,
      pattern:
        'G3:2 D3:2 G3:2 D3:2 | G3:2 D3:2 G3:2 D3:2 | C3:2 G3:2 A2:2 E3:2 | D3:2 A2:2 D3:2 A2:2 | ' +
        'G3:2 D3:2 B2:2 E3:2 | A2:2 E3:2 D3:2 A2:2 | G3:2 C3:2 D3:2 D2:2 | G2:4 G3:2 R:2',
    },
    perc: {
      volume: 0.07,
      pattern:
        'H . . . H . . . | H . . . H . T . | H . . . H . . . | H . . . T . H . | ' +
        'H . . . H . . . | H . . . H . T . | H . . . H . . . | H . . . . . . .',
    },
  },

  // Route 119: Lush rain-soaked Hoenn adventure march in F major
  route_119: {
    id: 'route_119',
    bpm: 132,
    stepsPerBeat: 2,
    pulse1: {
      instrument: 'brass',
      volume: 0.15,
      pan: -0.08,
      pattern:
        'C5:2 F5:2 A5:2 G5:2 | F5:3 D5 C5:4 | Bb4:2 D5:2 G5:2 F5:2 | E5:4 C5:4 | ' +
        'F5:2 A5:2 C6:2 A5:2 | G5:2 F5:2 E5:2 D5:2 | C5:2 Bb4:2 A4:2 G4:2 | F4:6 R:2',
    },
    pulse2: {
      instrument: 'pulse25',
      volume: 0.09,
      pan: 0.2,
      pattern:
        'A4 . C5 . F5 . C5 . | D5 . Bb4 . A4 . F4 . | G4 . Bb4 . D5 . Bb4 . | C5 . G4 . E4 . G4 . | ' +
        'C5 . F5 . A5 . F5 . | E5 . D5 . C5 . Bb4 . | A4 . G4 . F4 . E4 . | C4:4 A3:2 R:2',
    },
    bass: {
      instrument: 'triangle',
      volume: 0.21,
      pattern:
        'F3 . C3 . F3 . C3 . | D3 . A2 . F3 . C3 . | G2 . D3 . G2 . D3 . | C3 . G2 . C3 . E2 . | ' +
        'F2 . C3 . F3 . C3 . | C3 . G2 . Bb2 . F2 . | C3 . G2 . C3 . C2 . | F2:4 C3:2 R:2',
    },
    perc: {
      volume: 0.12,
      pattern:
        'K . H . S . H . | K . H K S . H . | K . H . S . H . | K . H . S T S . | ' +
        'K+C . H . S . H . | K . H K S . H O | K . H . S . S . | K . H . S . . .',
    },
  },

  // Fortree City: Playful wooden-canopy xylophone-pulse groove in C major
  fortree: {
    id: 'fortree',
    bpm: 118,
    stepsPerBeat: 2,
    pulse1: {
      instrument: 'pulse12',
      volume: 0.14,
      pan: -0.1,
      pattern:
        'E5* G5* C6:2 A5* G5* E5:2 | D5* F5* A5:2 G5:4 | C5:2 E5:2 G5:2 E5:2 | D5:4 G4:4 | ' +
        'E5* G5* C6:2 B5* A5* G5:2 | F5* A5* B5:2 C6:4 | B5:2 G5:2 A5:2 F5:2 | E5:6 R:2',
    },
    pulse2: {
      instrument: 'pulse50',
      volume: 0.08,
      pan: 0.2,
      pattern:
        'C4 . E4 . G4 . E4 . | F4 . A4 . D4 . G4 . | E4 . G4 . C5 . G4 . | B3 . D4 . G4 . B3 . | ' +
        'C4 . E4 . G4 . E4 . | D4 . F4 . A4 . F4 . | G4 . D4 . F4 . D4 . | C4:4 G3:2 R:2',
    },
    bass: {
      instrument: 'triangle',
      volume: 0.2,
      pattern:
        'C3:2 G2:2 C3:2 G2:2 | F2:2 C3:2 G2:2 D3:2 | C3:2 G2:2 E3:2 C3:2 | G2:2 D3:2 G2:2 B2:2 | ' +
        'C3:2 G2:2 E3:2 C3:2 | D3:2 A2:2 F2:2 C3:2 | G2:2 D3:2 G2:2 B2:2 | C3:4 G2:2 R:2',
    },
    perc: {
      volume: 0.1,
      pattern:
        'K . T . S . T . | K . T . S . H . | K . T . S . T . | K . T . S T S . | ' +
        'K . T . S . T . | K . T . S . H . | K . T . S . S . | K . T . S . . .',
    },
  },

  // Mossdeep City: Breezy island port in Eb major
  mossdeep: {
    id: 'mossdeep',
    bpm: 114,
    stepsPerBeat: 2,
    pulse1: {
      instrument: 'pulse25',
      volume: 0.14,
      pan: -0.08,
      pattern:
        'Bb4:2 Eb5:2 G5:2 F5:2 | Eb5:3 C5 Bb4:4 | Ab4:2 C5:2 F5:2 Eb5:2 | D5:4 Bb4:4 | ' +
        'Eb5:2 G5:2 Bb5:2 G5:2 | Ab5:2 F5:2 Eb5:2 C5:2 | Bb4:2 Eb5:2 D5:2 F5:2 | Eb5:6 R:2',
    },
    pulse2: {
      instrument: 'pulse12',
      volume: 0.08,
      pan: 0.2,
      pattern:
        'G4 . Bb4 . Eb5 . Bb4 . | G4 . Eb4 . G4 . Bb4 . | C5 . Ab4 . C5 . Ab4 . | Bb4 . F4 . D4 . F4 . | ' +
        'G4 . Bb4 . Eb5 . Bb4 . | C5 . Ab4 . G4 . Eb4 . | G4 . Bb4 . F4 . Ab4 . | G4:4 Eb4:2 R:2',
    },
    bass: {
      instrument: 'triangle',
      volume: 0.2,
      pattern:
        'Eb3:2 Bb2:2 Eb3:2 Bb2:2 | Eb3:2 Bb2:2 G2:2 Bb2:2 | Ab2:2 Eb3:2 F2:2 C3:2 | Bb2:2 F2:2 Bb2:2 D2:2 | ' +
        'Eb3:2 Bb2:2 G2:2 Eb2:2 | Ab2:2 F2:2 G2:2 C3:2 | Bb2:2 G2:2 Bb2:2 Bb1:2 | Eb2:4 Bb2:2 R:2',
    },
    perc: {
      volume: 0.09,
      pattern:
        'H . H . S . H . | H . H . S . T . | H . H . S . H . | H . H . S T S . | ' +
        'H . H . S . H . | H . H . S . T . | H . H . S . S . | H . H . . . . .',
    },
  },

  // Sootopolis City: Grand white-stone caldera city in Bb major
  sootopolis: {
    id: 'sootopolis',
    bpm: 106,
    stepsPerBeat: 2,
    pulse1: {
      instrument: 'brass',
      volume: 0.14,
      pan: -0.05,
      pattern:
        'F4:2 Bb4:2 D5:2 F5:2 | Eb5:3 D5 C5:4 | D5:2 C5:2 Bb4:2 A4:2 | G4:4 F4:4 | ' +
        'Bb4:2 D5:2 F5:2 Bb5:2 | A5:2 G5:2 F5:2 D5:2 | Eb5:2 C5:2 D5:2 C5:2 | Bb4:6 R:2',
    },
    pulse2: {
      instrument: 'pulse50',
      volume: 0.09,
      pan: 0.18,
      pattern:
        'D4 . F4 . Bb4 . D5 . | C5 . Bb4 . A4 . F4 . | Bb4 . F4 . D4 . F4 . | Eb4 . Bb4 . A4 . C4 . | ' +
        'D4 . F4 . Bb4 . D5 . | F5 . Eb5 . D5 . Bb4 . | C5 . A4 . Bb4 . A4 . | F4:4 D4:2 R:2',
    },
    bass: {
      instrument: 'triangle',
      volume: 0.21,
      pattern:
        'Bb2:2 F3:2 Bb2:2 F3:2 | C3:2 G2:2 F2:2 C3:2 | G2:2 D3:2 Bb2:2 F2:2 | Eb2:2 Bb2:2 F2:2 C3:2 | ' +
        'Bb2:2 F3:2 D3:2 Bb2:2 | F3:2 C3:2 Bb2:2 G2:2 | C3:2 F2:2 Bb2:2 F2:2 | Bb2:4 F2:2 R:2',
    },
    perc: {
      volume: 0.08,
      pattern:
        'K . H . S . H . | K . H . S . T . | K . H . S . H . | K . H . S . S . | ' +
        'K+C . H . S . H . | K . H . S . T . | K . H . S . S . | K . H . . . . .',
    },
  },

  // Victory Road: Tense, heroic dungeon march in E minor
  victory_road: {
    id: 'victory_road',
    bpm: 136,
    stepsPerBeat: 2,
    pulse1: {
      instrument: 'brass',
      volume: 0.16,
      pan: -0.05,
      pattern:
        'E4:2 G4:2 B4:2 E5:2 | D#5:3 E5 B4:4 | C5:2 B4:2 A4:2 G4:2 | F#4:4 B4:4 | ' +
        'E5:2 G5:2 F#5:2 D#5:2 | E5:2 B4:2 C5:2 A4:2 | G4:2 F#4:2 E4:2 D#4:2 | E4:6 R:2',
    },
    pulse2: {
      instrument: 'pulse25',
      volume: 0.1,
      pan: 0.2,
      pattern:
        'B3 . E4 . G4 . B4 . | F#4 . B4 . D#5 . B4 . | E4 . A4 . C5 . A4 . | D#4 . F#4 . B4 . F#4 . | ' +
        'G4 . B4 . F#4 . B4 . | G4 . E4 . E4 . C5 . | B4 . A4 . G4 . F#4 . | G4:4 E4:2 R:2',
    },
    bass: {
      instrument: 'triangle',
      volume: 0.22,
      pattern:
        'E2 . B2 . E3 . B2 . | B2 . F#2 . B2 . D#2 . | A2 . E3 . C3 . A2 . | B2 . F#2 . B2 . B1 . | ' +
        'E2 . B2 . B2 . F#2 . | E2 . G2 . A2 . E3 . | B2 . F#2 . B2 . B1 . | E2:4 B2:2 R:2',
    },
    perc: {
      volume: 0.14,
      pattern:
        'K+C . H . S . H . | K . H K S . H . | K . H . S . H . | K . H . S T S T | ' +
        'K+C . H . S . H . | K . H K S . H O | K . H . S . S . | K . H . S . . .',
    },
  },

  // Cave (Rusturf Tunnel / Connecting Caves): Atmospheric echoing C minor
  cave: {
    id: 'cave',
    bpm: 96,
    stepsPerBeat: 2,
    pulse1: {
      instrument: 'pulse12',
      volume: 0.12,
      pan: -0.2,
      pattern:
        'C5:2 R:2 G4:2 R:2 | Ab4:3 G4 Eb4:4 | F4:2 R:2 D4:2 R:2 | G4:4 R:4 | ' +
        'C5:2 Eb5:2 D5:2 Bb4:2 | Ab4:2 G4:2 F4:4 | Eb4:2 D4:2 C4:2 B3:2 | C4:6 R:2',
    },
    pulse2: {
      instrument: 'pulse25',
      volume: 0.07,
      pan: 0.25,
      pattern:
        'R:2 Eb4:2 R:2 C4:2 | R:2 F4:2 R:2 Eb4:2 | R:2 D4:2 R:2 B3:2 | R:2 D4:2 G4:2 R:2 | ' +
        'R:2 G4:2 R:2 F4:2 | R:2 Eb4:2 R:2 D4:2 | R:2 C4:2 R:2 G3:2 | G3:4 R:4',
    },
    bass: {
      instrument: 'triangle',
      volume: 0.2,
      pattern:
        'C3:4 G2:4 | Ab2:4 Eb2:4 | F2:4 Bb2:4 | G2:4 D2:4 | ' +
        'C3:4 Bb2:4 | Ab2:4 F2:4 | G2:4 G2:4 | C3:4 C2:4',
    },
    perc: {
      volume: 0.07,
      pattern:
        'K . . . H . . . | . . T . H . . . | K . . . H . . . | . . T . . . H . | ' +
        'K . . . H . . . | . . T . H . . . | K . . . T . . . | . . . . . . . .',
    },
  },

  // Granite Cave: Deeper, darker F# minor subterranean crystalline echoes
  granite_cave: {
    id: 'granite_cave',
    bpm: 92,
    stepsPerBeat: 2,
    pulse1: {
      instrument: 'pulse12',
      volume: 0.13,
      pan: -0.15,
      pattern:
        'F#4:2 A4:2 C#5:4 | D5:2 C#5:2 B4:4 | G#4:2 B4:2 E5:2 D5:2 | C#5:6 R:2 | ' +
        'F#5:2 E5:2 D5:2 C#5:2 | B4:2 A4:2 G#4:4 | A4:2 F#4:2 E#4:2 C#4:2 | F#4:6 R:2',
    },
    pulse2: {
      instrument: 'pulse50',
      volume: 0.07,
      pan: 0.25,
      pattern:
        'R C#4 R F#4 R A4 R F#4 | R B4 R A4 R G#4 R E4 | R E4 R G#4 R B4 R G#4 | R G#4 C#5 G#4 F#4:2 R:2 | ' +
        'R A4 R C#5 R F#4 R A4 | R D4 R F#4 R E4 R B3 | R C#4 R A3 R G#3 R C#4 | A3:4 R:4',
    },
    bass: {
      instrument: 'triangle',
      volume: 0.21,
      pattern:
        'F#2:4 C#3:4 | D3:4 B2:4 | E2:4 B2:4 | C#3:4 G#2:4 | ' +
        'F#2:4 E2:4 | D2:4 E2:4 | F#2:4 C#2:4 | F#2:4 R:4',
    },
    perc: {
      volume: 0.08,
      pattern:
        'K . . . H . T . | K . . . H . . . | K . . . H . T . | . . . . S . . . | ' +
        'K . . . H . T . | K . . . H . . . | K . . . T . S . | K . . . . . . .',
    },
  },

  // Sky Pillar: Awe-inspiring ancient ascending tower in D harmonic minor
  sky_pillar: {
    id: 'sky_pillar',
    bpm: 138,
    stepsPerBeat: 2,
    pulse1: {
      instrument: 'brass',
      volume: 0.16,
      pan: -0.05,
      pattern:
        'D5:3 E5 F5:2 A5:2 | Bb5:2 A5:2 G5:2 E5:2 | F5:3 G5 A5:2 D6:2 | C#6:4 A5:4 | ' +
        'D6:2 C6:2 Bb5:2 A5:2 | G5:2 F5:2 E5:2 D5:2 | Bb4:2 D5:2 C#5:2 E5:2 | D5:6 R:2',
    },
    pulse2: {
      instrument: 'pulse25',
      volume: 0.1,
      pan: 0.2,
      pattern:
        'A4 D5 F5 D5 A4 D5 F5 D5 | G4 Bb4 D5 Bb4 G4 Bb4 E5 C#5 | A4 D5 F5 D5 A4 D5 F5 D5 | A4 C#5 E5 C#5 A4 C#5 E5 A4 | ' +
        'F5 A5 D5 A5 D5 G5 Bb4 G5 | Bb4 E5 G4 E5 A4 D5 F4 D5 | G4 Bb4 D5 Bb4 A4 C#5 E5 C#5 | F4:4 A4:2 R:2',
    },
    bass: {
      instrument: 'triangle',
      volume: 0.23,
      pattern:
        'D3 D3 A2 D3 D3 D3 A2 D3 | G2 G2 D3 G2 E2 E2 A2 E2 | D3 D3 A2 D3 D3 D3 A2 D3 | A2 A2 E3 A2 A2 A2 E2 A2 | ' +
        'D3 D3 A2 D3 Bb2 Bb2 F2 Bb2 | G2 G2 D2 G2 A2 A2 D3 A2 | G2 G2 Bb2 G2 A2 A2 E2 A2 | D3:4 A2:2 R:2',
    },
    perc: {
      volume: 0.14,
      pattern:
        'K+C . H . S . H . | K . H K S . H . | K+C . H . S . H . | K . H K S T S T | ' +
        'K+C . H . S . H . | K . H K S . H O | K . H . S . S . | K+C . . . S . S .',
    },
  },

  // Pokémon Center: Warm, comforting sanctuary theme in D major
  pokecenter: {
    id: 'pokecenter',
    bpm: 124,
    stepsPerBeat: 2,
    pulse1: {
      instrument: 'pulse50',
      volume: 0.15,
      pan: -0.08,
      pattern:
        'D5:2 A4:2 D5:2 A5:2 | G5:2 F#5:2 E5:2 C#5:2 | E5:2 A4:2 E5:2 G5:2 | F#5:2 E5:2 D5:4 | ' +
        'D5:2 F#5:2 A5:2 F#5:2 | G5:2 B5:2 A5:4 | G5:2 F#5:2 E5:2 C#5:2 | D5:6 R:2',
    },
    pulse2: {
      instrument: 'pulse12',
      volume: 0.09,
      pan: 0.2,
      pattern:
        'F#4 . A4 . F#4 . D5 . | B4 . D5 . C#5 . A4 . | C#5 . E5 . C#5 . E5 . | D5 . C#5 . A4 . F#4 . | ' +
        'A4 . D5 . F#5 . D5 . | B4 . G5 . F#5 . D5 . | B4 . D5 . C#5 . A4 . | F#4:4 A4:2 R:2',
    },
    bass: {
      instrument: 'triangle',
      volume: 0.21,
      pattern:
        'D3 . A2 . D3 . F#2 . | G2 . B2 . A2 . E3 . | A2 . E3 . A2 . C#3 . | D3 . A2 . D3 . A2 . | ' +
        'D3 . A2 . D3 . C3 . | B2 . G2 . D3 . A2 . | G2 . B2 . A2 . A2 . | D3:4 D2:2 R:2',
    },
    perc: {
      volume: 0.1,
      pattern:
        'K . H . S . H . | K . H . S . H . | K . H . S . H . | K . H . S . T . | ' +
        'K . H . S . H . | K . H . S . H . | K . H . S . S . | K . H . S . . .',
    },
  },

  // Poké Mart / Shop: Cheerful, brisk shopping jingle in F major
  shop: {
    id: 'shop',
    bpm: 128,
    stepsPerBeat: 2,
    pulse1: {
      instrument: 'pulse25',
      volume: 0.14,
      pan: -0.08,
      pattern:
        'C5* A4* C5* F5 E5* D5* C5:2 | Bb4* G4* Bb4* D5 C5* Bb4* A4:2 | ' +
        'G4* A4* Bb4* C5* D5:2 Bb4:2 | C5:4 G4:4 | ' +
        'F5:2 C5:2 A4:2 C5:2 | D5:2 Bb4:2 G4:2 Bb4:2 | A4:2 C5:2 G4:2 E4:2 | F4:6 R:2',
    },
    pulse2: {
      instrument: 'pulse12',
      volume: 0.09,
      pan: 0.2,
      pattern:
        'A4 . F4 . A4 . F4 . | G4 . D4 . G4 . F4 . | E4 . G4 . F4 . D4 . | E4 . G4 . C5 . E4 . | ' +
        'A4 . F4 . C4 . F4 . | F4 . D4 . Bb3 . D4 . | C4 . F4 . E4 . C4 . | C4:4 A3:2 R:2',
    },
    bass: {
      instrument: 'triangle',
      volume: 0.2,
      pattern:
        'F3 . C3 . F3 . A2 . | G2 . D3 . G2 . C3 . | C3 . G2 . Bb2 . G2 . | C3 . G2 . C3 . E2 . | ' +
        'F3 . C3 . F3 . A2 . | Bb2 . F2 . G2 . Bb2 . | C3 . A2 . C3 . C2 . | F2:4 F3:2 R:2',
    },
    perc: {
      volume: 0.11,
      pattern:
        'K . H . S . H . | K . H . S . H . | K . H . S . H . | K . H . S T S . | ' +
        'K . H . S . H . | K . H . S . H . | K . H . S . S . | K . H . S . . .',
    },
  },

  // Pokémon Gym: Focused, determined A minor / C major march
  gym: {
    id: 'gym',
    bpm: 132,
    stepsPerBeat: 2,
    pulse1: {
      instrument: 'brass',
      volume: 0.15,
      pan: -0.05,
      pattern:
        'A4:3 B4 C5:2 E5:2 | D5:2 C5:2 B4:4 | C5:3 D5 E5:2 G5:2 | E5:4 B4:4 | ' +
        'A5:2 G5:2 F5:2 E5:2 | D5:2 C5:2 B4:2 A4:2 | F5:2 D5:2 E5:2 G#4:2 | A4:6 R:2',
    },
    pulse2: {
      instrument: 'pulse25',
      volume: 0.1,
      pan: 0.2,
      pattern:
        'E4 . A4 . E4 . A4 . | G4 . F4 . E4 . G#4 . | E4 . G4 . C5 . G4 . | G4 . E4 . E4 . G#4 . | ' +
        'C5 . B4 . A4 . C5 . | F4 . A4 . G4 . E4 . | A4 . F4 . E4 . E4 . | C4:4 E4:2 R:2',
    },
    bass: {
      instrument: 'triangle',
      volume: 0.22,
      pattern:
        'A2 A2 E3 A2 A2 A2 E3 A2 | G2 G2 D3 G2 E2 E2 B2 E2 | C3 C3 G2 C3 C3 C3 G2 C3 | E2 E2 B2 E2 E2 E2 B2 E2 | ' +
        'A2 A2 E3 A2 F2 F2 C3 F2 | D2 D2 A2 D2 E2 E2 B2 E2 | D2 D2 F2 D2 E2 E2 B2 E2 | A2:4 E2:2 R:2',
    },
    perc: {
      volume: 0.13,
      pattern:
        'K+C . H . S . H . | K . H K S . H . | K . H . S . H . | K . H K S T S T | ' +
        'K+C . H . S . H . | K . H K S . H . | K . H . S . S . | K . H . S . . .',
    },
  },

  // Surf: Flowing, sweeping 3/4 ocean waltz in D major (6 steps per bar = 48 steps)
  surf: {
    id: 'surf',
    bpm: 126,
    stepsPerBeat: 2,
    pulse1: {
      instrument: 'pulse25',
      volume: 0.15,
      pan: -0.1,
      pattern:
        'F#5:3 G5 A5:2 | D6:4 A5:2 | B5:3 A5 G5:2 | F#5:4 D5:2 | ' +
        'E5:3 F#5 G5:2 | A5:2 F#5:2 D5:2 | E5:3 F#5 E5:2 | D5:5 R',
    },
    pulse2: {
      instrument: 'pulse12',
      volume: 0.09,
      pan: 0.22,
      pattern:
        'A4 D5 F#5 D5 A4 D5 | F#5 A5 F#5 D5 A4 F#4 | G4 B4 D5 B4 G4 B4 | A4 D5 F#5 D5 A4 F#4 | ' +
        'G4 B4 E5 B4 G4 B4 | F#4 A4 D5 A4 F#4 A4 | G4 A4 C#5 A4 G4 A4 | F#4:3 A4:2 R',
    },
    bass: {
      instrument: 'triangle',
      volume: 0.2,
      pattern:
        'D3:2 A2:2 F#2:2 | D3:2 A2:2 F#2:2 | G2:2 D3:2 B2:2 | D3:2 A2:2 F#2:2 | ' +
        'E2:2 B2:2 G2:2 | D2:2 A2:2 F#2:2 | A2:2 E3:2 C#3:2 | D3:4 D2:2',
    },
    perc: {
      volume: 0.07,
      pattern:
        'K . H . H . | K . H . H . | K . H . H . | K . H . T . | ' +
        'K . H . H . | K . H . H . | K . H . T . | K . . . . .',
    },
  },

  // Wild Battle: Urgent chromatic intro (16 steps) -> frantic 168 BPM E minor battle loop (64 steps)
  wild_battle: {
    id: 'wild_battle',
    bpm: 168,
    stepsPerBeat: 4,
    loop: true,
    loopStartStep: 16,
    pulse1: {
      instrument: 'pulse25',
      volume: 0.16,
      pan: -0.1,
      pattern:
        // Intro siren run (16 steps)
        'E5 F5 F#5 G5 G#5 A5 Bb5 B5 C6 B5 Bb5 A5 G#5 G5 F#5 F5 | ' +
        // Main wild battle loop (64 steps)
        'E5 . E5:2 G5:2 F#5:2 | E5:2 B4:2 E5:2 G5:2 | D5 . D5:2 F#5:2 E5:2 | D5:2 A4:2 D5:2 F#5:2 | ' +
        'C5:2 E5:2 G5:2 B5:2 | A5:2 G5:2 F#5:2 E5:2 | B5:2 G5:2 F#5:2 D#5:2 | E5:4 B4:4',
    },
    pulse2: {
      instrument: 'pulse12',
      volume: 0.11,
      pan: 0.22,
      pattern:
        'E4 F4 F#4 G4 G#4 A4 Bb4 B4 C5 B4 Bb4 A4 G#4 G4 F#4 F4 | ' +
        'B4 . E5 . B4 . E5 . B4 . E5 . B4 . E5 . | A4 . D5 . A4 . D5 . A4 . D5 . A4 . D5 . | ' +
        'G4 . C5 . G4 . C5 . F#4 . B4 . F#4 . B4 . | G4 . B4 . F#4 . B4 . G4 . B4 . E4:4',
    },
    bass: {
      instrument: 'triangle',
      volume: 0.24,
      pattern:
        'E3 E2 E3 E2 E3 E2 E3 E2 E3 E2 E3 E2 E3 E2 E3 E2 | ' +
        'E3 E2 E3 E2 E3 E2 E3 E2 | E3 E2 E3 E2 E3 E2 G3 E2 | D3 D2 D3 D2 D3 D2 D3 D2 | D3 D2 D3 D2 D3 D2 F#3 D2 | ' +
        'C3 C2 C3 C2 C3 C2 C3 C2 | A2 A2 E3 A2 B2 B2 F#3 B2 | B2 B2 F#2 B2 B2 B2 D#3 B2 | E3 E2 G3 B2 E3:4',
    },
    perc: {
      volume: 0.15,
      pattern:
        'K . S . K . S . K S K S S S S S | ' +
        'K+C . H . S . H . K . H K S . H . | ' +
        'K . H . S . H K S . H . S T S T | ' +
        'K+C . H . S . H . K . H K S . H O | ' +
        'K . H . S . K . S . S . S T S T',
    },
  },

  // Trainer Battle: Heroic competitive D minor / F major Hoenn clash (16 intro + 64 loop)
  trainer_battle: {
    id: 'trainer_battle',
    bpm: 162,
    stepsPerBeat: 4,
    loop: true,
    loopStartStep: 16,
    pulse1: {
      instrument: 'brass',
      volume: 0.16,
      pan: -0.05,
      pattern:
        'D5:2 A4:2 F5:2 E5:2 D5:2 C#5:2 A4:4 | ' +
        'D5:3 E5 F5:2 A5:2 | G5:2 F5:2 E5:2 C#5:2 | D5:3 E5 F5:2 D5:2 | E5:4 A4:4 | ' +
        'Bb5:2 A5:2 G5:2 F5:2 | E5:2 F5:2 G5:2 A5:2 | F5:2 D5:2 E5:2 C#5:2 | D5:4 A4:4',
    },
    pulse2: {
      instrument: 'pulse25',
      volume: 0.11,
      pan: 0.2,
      pattern:
        'A4:2 F4:2 D5:2 C#5:2 A4:2 G4:2 E4:4 | ' +
        'F4 A4 D5 A4 F4 A4 D5 A4 | G4 Bb4 D5 Bb4 E4 A4 C#5 A4 | F4 A4 D5 A4 F4 A4 D5 A4 | E4 A4 C#5 A4 E4 A4 C#5 A4 | ' +
        'D5 F5 Bb5 F5 D5 F5 Bb5 F5 | C5 E5 G5 E5 A4 C#5 E5 C#5 | D5 F5 A5 F5 E5 G5 C#5 G5 | F4 A4 D5 A4 D4:4',
    },
    bass: {
      instrument: 'triangle',
      volume: 0.24,
      pattern:
        'D3 D2 D3 D2 D3 D2 D3 D2 A2 A1 A2 A1 A2 A1 E2 A1 | ' +
        'D3 D2 D3 D2 D3 D2 A2 D3 | G2 G2 D3 G2 A2 A2 E2 A2 | D3 D2 D3 D2 D3 D2 A2 D3 | A2 A2 E3 A2 A2 A2 E2 A2 | ' +
        'Bb2 Bb2 F2 Bb2 Bb2 Bb2 F2 Bb2 | C3 C3 G2 C3 A2 A2 E2 A2 | D3 D2 Bb2 Bb2 A2 A2 E2 A2 | D3 D2 A2 D3 D2:4',
    },
    perc: {
      volume: 0.15,
      pattern:
        'K+C . S . K . S . K . S S S T S T | ' +
        'K+C . H . S . H . K . H K S . H . | ' +
        'K . H . S . H . K . H K S T S . | ' +
        'K+C . H . S . H . K . H K S . H O | ' +
        'K . H . S . K . S . S . S T S T',
    },
  },

  // Gym Leader Battle: Intense 172 BPM C# minor boss battle!
  gym_leader_battle: {
    id: 'gym_leader_battle',
    bpm: 172,
    stepsPerBeat: 4,
    loop: true,
    loopStartStep: 16,
    pulse1: {
      instrument: 'pulse25',
      volume: 0.17,
      pan: -0.1,
      pattern:
        'C#5 . G#5 . C#5 . G#5 . C#5 D5 D#5 E5 F#5 G#5 A5 B5 | ' +
        'C#6:3 B5 A5:2 G#5:2 | F#5:2 G#5:2 A5:2 E5:2 | D#5:3 E5 F#5:2 D#5:2 | G#5:4 C#5:4 | ' +
        'C#6:2 B5:2 A5:2 G#5:2 | F#5:2 A5:2 G#5:2 E5:2 | D#5:2 F#5:2 G#5:2 B#4:2 | C#5:4 G#4:4',
    },
    pulse2: {
      instrument: 'brass',
      volume: 0.12,
      pan: 0.2,
      pattern:
        'G#4 . C#5 . G#4 . C#5 . G#4 A4 B4 C#5 D#5 E5 F#5 G#5 | ' +
        'E5 G#5 C#6 G#5 C#5 E5 A5 E5 | A4 D5 F#5 D5 G#4 C#5 E5 C#5 | F#4 B4 D#5 B4 F#4 B4 D#5 B4 | G#4 B#4 D#5 B#4 G#4 B#4 D#5 G#4 | ' +
        'E5 G#5 C#6 G#5 E5 G#5 C#6 G#5 | D5 F#5 A5 F#5 C#5 E5 G#5 E5 | B4 D#5 F#5 D#5 G#4 B#4 D#5 B#4 | E4 G#4 C#5 G#4 C#4:4',
    },
    bass: {
      instrument: 'triangle',
      volume: 0.25,
      pattern:
        'C#3 C#2 C#3 C#2 C#3 C#2 C#3 C#2 C#3 C#2 G#2 C#3 C#3 C#2 G#2 C#3 | ' +
        'C#3 C#2 C#3 C#2 A2 A1 A2 A1 | D3 D2 D3 D2 C#3 C#2 G#2 C#3 | B2 B1 B2 B1 B2 B1 F#2 B2 | G#2 G#1 G#2 G#1 G#2 G#1 D#2 G#2 | ' +
        'C#3 C#2 C#3 C#2 E3 E2 E3 E2 | F#2 F#1 F#2 F#1 C#3 C#2 G#2 C#3 | G#2 G#1 G#2 G#1 G#2 G#1 D#2 G#2 | C#3 C#2 G#2 C#3 C#2:4',
    },
    perc: {
      volume: 0.16,
      pattern:
        'K+C . S . K . S . K S K S S S S S | ' +
        'K+C . H . S . H K K . H K S . H . | ' +
        'K . H . S . H K K . H K S T S T | ' +
        'K+C . H . S . H K K . H K S . H O | ' +
        'K . H . S . K . S . S . S T S T',
    },
  },

  // Rival Battle (May / Brendan): Energetic, bright yet fierce 166 BPM B minor / D major
  rival_battle: {
    id: 'rival_battle',
    bpm: 166,
    stepsPerBeat: 4,
    loop: true,
    loopStartStep: 16,
    pulse1: {
      instrument: 'pulse25',
      volume: 0.16,
      pan: -0.1,
      pattern:
        'B4:2 F#5:2 E5:2 D5:2 C#5:2 B4:2 A4:4 | ' +
        'B4:2 D5:2 F#5:4 | G5:2 F#5:2 E5:2 D5:2 | E5:2 G5:2 B5:4 | A5:4 F#5:4 | ' +
        'B5:2 A5:2 G5:2 F#5:2 | E5:2 D5:2 C#5:2 B4:2 | G5:2 E5:2 F#5:2 C#5:2 | B4:4 F#4:4',
    },
    pulse2: {
      instrument: 'pulse12',
      volume: 0.11,
      pan: 0.22,
      pattern:
        'F#4:2 B4:2 A4:2 G4:2 F#4:2 D4:2 C#4:4 | ' +
        'D4 F#4 B4 F#4 D4 F#4 B4 F#4 | E4 G4 B4 G4 E4 G4 B4 G4 | G4 B4 E5 B4 G4 B4 E5 B4 | F#4 A4 D5 A4 F#4 A4 C#5 A4 | ' +
        'D5 F#5 B5 F#5 D5 F#5 B5 F#5 | C#5 E5 G5 E5 B4 D5 F#5 D5 | E5 G5 B5 G5 C#5 E5 A#4 E5 | D4 F#4 B4 F#4 B3:4',
    },
    bass: {
      instrument: 'triangle',
      volume: 0.23,
      pattern:
        'B2 B1 B2 B1 B2 B1 B2 B1 F#2 F#1 F#2 F#1 F#2 F#1 C#2 F#2 | ' +
        'B2 B1 B2 B1 B2 B1 F#2 B2 | E2 E2 B2 E2 E2 E2 B2 E2 | G2 G2 D3 G2 G2 G2 D3 G2 | D3 D2 A2 D3 F#2 F#1 C#2 F#2 | ' +
        'B2 B1 B2 B1 B2 B1 F#2 B2 | A2 A1 E2 A2 G2 G1 D2 G2 | E2 E2 B2 E2 F#2 F#1 C#2 F#2 | B2 B1 F#2 B2 B1:4',
    },
    perc: {
      volume: 0.15,
      pattern:
        'K+C . S . K . S . K . S S S T S T | ' +
        'K+C . H . S . H . K . H K S . H . | ' +
        'K . H . S . H K S . H . S . O . | ' +
        'K+C . H . S . H . K . H K S . H . | ' +
        'K . H . S . K . S . S . S T S T',
    },
  },

  // Team Aqua Battle: Stormy, pirate/ocean villain 165 BPM G minor
  aqua_battle: {
    id: 'aqua_battle',
    bpm: 165,
    stepsPerBeat: 4,
    loop: true,
    loopStartStep: 16,
    pulse1: {
      instrument: 'brass',
      volume: 0.16,
      pan: -0.05,
      pattern:
        'G4:2 Bb4:2 D5:2 F5:2 Eb5:2 D5:2 C5:4 | ' +
        'G5:3 F5 Eb5:2 D5:2 | C5:2 D5:2 Eb5:2 C5:2 | D5:3 Eb5 F5:2 D5:2 | G5:4 D5:4 | ' +
        'Bb5:2 A5:2 G5:2 F5:2 | Eb5:2 G5:2 F5:2 D5:2 | C5:2 Eb5:2 D5:2 F#4:2 | G4:4 D4:4',
    },
    pulse2: {
      instrument: 'pulse25',
      volume: 0.11,
      pan: 0.2,
      pattern:
        'D4:2 G4:2 Bb4:2 D5:2 C5:2 Bb4:2 A4:4 | ' +
        'Bb4 D5 G5 D5 Bb4 D5 G5 D5 | G4 C5 Eb5 C5 G4 C5 Eb5 C5 | A4 D5 F5 D5 A4 D5 F5 D5 | Bb4 D5 G5 D5 A4 C5 F#5 C5 | ' +
        'D5 G5 Bb5 G5 D5 G5 Bb5 G5 | C5 Eb5 G5 Eb5 Bb4 D5 F5 D5 | G4 C5 Eb5 C5 A4 C5 D5 F#4 | Bb3 D4 G4 D4 G3:4',
    },
    bass: {
      instrument: 'triangle',
      volume: 0.24,
      pattern:
        'G2 G1 G2 G1 G2 G1 G2 G1 D3 D2 D3 D2 D3 D2 A2 D3 | ' +
        'G2 G1 G2 G1 G2 G1 D2 G2 | C3 C2 C3 C2 C3 C2 G2 C3 | D3 D2 D3 D2 D3 D2 A2 D3 | G2 G1 D2 G2 D2 D1 A1 D2 | ' +
        'G2 G1 G2 G1 G2 G1 D2 G2 | C3 C2 G2 C3 Bb2 Bb1 F2 Bb2 | C3 C2 G2 C3 D3 D2 A2 D3 | G2 G1 D2 G2 G1:4',
    },
    perc: {
      volume: 0.15,
      pattern:
        'K+C . S . K . S . K S K S S S S S | ' +
        'K+C . H . S . H . K . H K S . H . | ' +
        'K . H . S . H K S . H . S . O . | ' +
        'K+C . H . S . H . K . H K S . H O | ' +
        'K . H . S . K . S . S . S T S T',
    },
  },

  // Legendary Battle (Rayquaza / Weather Trio): Thunderous 178 BPM C minor epic showdown!
  legendary_battle: {
    id: 'legendary_battle',
    bpm: 178,
    stepsPerBeat: 4,
    loop: true,
    loopStartStep: 16,
    pulse1: {
      instrument: 'pulse25',
      volume: 0.17,
      pan: -0.08,
      pattern:
        'C5! . C#5! . D5! . Eb5! . E5! . F5! . F#5! . G5! . | ' +
        'C6:3 B5 Bb5:2 A5:2 | Ab5:2 G5:2 F#5:2 G5:2 | Eb5:3 F5 G5:2 C6:2 | B5:4 G5:4 | ' +
        'C6:2 Bb5:2 Ab5:2 G5:2 | F5:2 Eb5:2 D5:2 C5:2 | Ab5:2 F5:2 G5:2 B4:2 | C5:4 G4:4',
    },
    pulse2: {
      instrument: 'brass',
      volume: 0.13,
      pan: 0.2,
      pattern:
        'G4 . Ab4 . A4 . Bb4 . B4 . C5 . C#5 . D5 . | ' +
        'G5 C6 Eb6 C6 G5 C6 Eb6 C6 | F5 Ab5 C6 Ab5 Eb5 G5 C6 G5 | C5 Eb5 G5 Eb5 G5 C6 Eb6 C6 | D5 G5 B5 G5 D5 G5 B5 G5 | ' +
        'Eb5 Ab5 C6 Ab5 Eb5 G5 Bb5 G5 | D5 F5 Ab5 F5 C5 Eb5 G5 Eb5 | F5 Ab5 C6 Ab5 G5 B5 D6 B5 | Eb4 G4 C5 G4 C4:4',
    },
    bass: {
      instrument: 'triangle',
      volume: 0.25,
      pattern:
        'C3 C2 C3 C2 C3 C2 C3 C2 C3 C2 C3 C2 G2 B2 D3 G2 | ' +
        'C3 C2 C3 C2 C3 C2 G2 C3 | Ab2 Ab1 Ab2 Ab1 G2 G1 G2 G1 | C3 C2 C3 C2 Eb3 Eb2 Bb2 Eb3 | G2 G1 D2 G2 G2 G1 D2 G2 | ' +
        'Ab2 Ab1 Eb2 Ab2 G2 G1 D2 G2 | F2 F1 C2 F2 Eb2 Eb1 Bb1 Eb2 | F2 F1 C2 F2 G2 G1 D2 G2 | C3 C2 G2 C3 C2:4',
    },
    perc: {
      volume: 0.17,
      pattern:
        'K+C . S . K . S . K S K S S S S S | ' +
        'K+C . H K S . H K K . H K S . H . | ' +
        'K . H K S . H K K . H K S T S T | ' +
        'K+C . H K S . H K K . H K S . H O | ' +
        'K . H K S . K . S . S . S T S T',
    },
  },

  // Elite Four Battle: Urgent 172 BPM F# minor high-stakes league theme
  elite_four: {
    id: 'elite_four',
    bpm: 172,
    stepsPerBeat: 4,
    loop: true,
    loopStartStep: 16,
    pulse1: {
      instrument: 'pulse25',
      volume: 0.16,
      pan: -0.08,
      pattern:
        'F#5! . F5! . E5! . Eb5! . D5! . C#5! . B4! . C#5! . | ' +
        'F#5:3 G#5 A5:2 B5:2 | C6:2 B5:2 A5:2 G#5:2 | F#5:3 A5 G#5:2 E5:2 | F#5:4 C#5:4 | ' +
        'B5:2 A5:2 G#5:2 F#5:2 | G#5:2 F#5:2 E#5:2 C#5:2 | D5:2 F#5:2 E#5:2 G#5:2 | F#5:4 C#5:4',
    },
    pulse2: {
      instrument: 'brass',
      volume: 0.12,
      pan: 0.2,
      pattern:
        'C#4 . D4 . E4 . F4 . F#4 . G#4 . A4 . B4 . | ' +
        'A4 C#5 F#5 C#5 A4 C#5 F#5 C#5 | G#4 B4 E5 B4 G#4 B4 E5 B4 | A4 D5 F#5 D5 G#4 B4 E5 B4 | A4 C#5 F#5 C#5 G#4 B4 E#5 B4 | ' +
        'B4 D5 F#5 D5 B4 D5 F#5 D5 | G#4 C#5 E#5 C#5 G#4 C#5 E#5 C#5 | A4 D5 F#5 D5 G#4 C#5 E#5 C#5 | A4 C#5 F#5 C#5 F#4:4',
    },
    bass: {
      instrument: 'triangle',
      volume: 0.24,
      pattern:
        'F#2 F#1 F#2 F#1 E2 E1 E2 E1 D2 D1 D2 D1 C#2 C#1 C#2 C#1 | ' +
        'F#2 F#1 C#3 F#2 F#2 F#1 C#3 F#2 | E2 E1 B2 E2 E2 E1 B2 E2 | D2 D1 A2 D2 E2 E1 B2 E2 | F#2 F#1 C#3 F#2 C#2 C#1 G#2 C#2 | ' +
        'B2 B1 F#2 B2 B2 B1 F#2 B2 | C#3 C#2 G#2 C#3 C#3 C#2 G#2 C#3 | D3 D2 A2 D3 C#3 C#2 G#2 C#3 | F#2 F#1 C#3 F#2 F#1:4',
    },
    perc: {
      volume: 0.16,
      pattern:
        'K+C . S . K . S . K S K S S S S S | ' +
        'K+C . H K S . H K K . H K S . H . | ' +
        'K . H K S . H K K . H K S T S T | ' +
        'K+C . H K S . H K K . H K S . H O | ' +
        'K . H K S . K . S . S . S T S T',
    },
  },

  // Champion Wallace Battle: Regal, electrifying 176 BPM D minor championship theme
  champion: {
    id: 'champion',
    bpm: 176,
    stepsPerBeat: 4,
    loop: true,
    loopStartStep: 16,
    pulse1: {
      instrument: 'brass',
      volume: 0.17,
      pan: -0.06,
      pattern:
        'D5:2 E5:2 F5:2 G5:2 A5:2 Bb5:2 C6:2 A5:2 | ' +
        'C6:3 B5 Bb5:2 A5:2 | G5:2 A5:2 Bb5:2 G5:2 | A5:3 G5 F5:2 E5:2 | D5:4 A4:4 | ' +
        'Bb5:2 A5:2 G5:2 F5:2 | E5:2 G5:2 F5:2 D5:2 | C#5:2 E5:2 A5:2 G5:2 | F5:4 D5:4',
    },
    pulse2: {
      instrument: 'pulse25',
      volume: 0.12,
      pan: 0.2,
      pattern:
        'A4 . Bb4 . C5 . D5 . E5 . F5 . G5 . A5 . | ' +
        'F5 A5 D6 A5 F5 A5 D6 A5 | Eb5 G5 Bb5 G5 Eb5 G5 Bb5 G5 | F5 A5 D6 A5 E5 G5 C#6 G5 | F5 A5 D6 A5 E5 G5 C#6 G5 | ' +
        'G5 Bb5 D6 Bb5 G5 Bb5 D6 Bb5 | E5 G5 Bb5 G5 F5 A5 D6 A5 | E5 A5 C#6 A5 E5 A5 C#6 A5 | F4 A4 D5 A4 D4:4',
    },
    bass: {
      instrument: 'triangle',
      volume: 0.24,
      pattern:
        'D3 D2 D3 D2 D3 D2 D3 D2 A2 A1 A2 A1 A2 E2 A2 E2 | ' +
        'D3 D2 A2 D3 D3 D2 A2 D3 | G2 G1 D2 G2 G2 G1 D2 G2 | D3 D2 A2 D3 A2 A1 E2 A2 | D3 D2 A2 D3 A2 A1 E2 A2 | ' +
        'G2 G1 D2 G2 G2 G1 D2 G2 | C3 C2 G2 C3 D3 D2 A2 D3 | A2 A1 E2 A2 A2 A1 E2 A2 | D3 D2 A2 D3 D2:4',
    },
    perc: {
      volume: 0.17,
      pattern:
        'K+C . S . K . S . K S K S S S S S | ' +
        'K+C . H K S . H K K . H K S . H . | ' +
        'K . H K S . H K K . H K S T S T | ' +
        'K+C . H K S . H K K . H K S . H O | ' +
        'K . H K S . K . S . S . S T S T',
    },
  },

  // Hall of Fame & Ending Credits: Uplifting, triumphant D major anthem
  hall_of_fame: {
    id: 'hall_of_fame',
    bpm: 116,
    stepsPerBeat: 2,
    loop: true,
    loopStartStep: 8,
    pulse1: {
      instrument: 'brass',
      volume: 0.16,
      pan: -0.05,
      pattern:
        'D5 E5 F#5 A5 C6:4 | ' +
        'B5:2 G5:2 D5:2 G5:2 | A5:2 F#5:2 D5:4 | G5:2 E5:2 F#5:2 D5:2 | E5:4 A4:4 | ' +
        'D5:2 F#5:2 A5:2 B5:2 | C6:2 B5:2 A5:2 G5:2 | F#5:2 D5:2 E5:2 C#5:2 | D5:6 R:2',
    },
    pulse2: {
      instrument: 'pulse25',
      volume: 0.1,
      pan: 0.2,
      pattern:
        'A4 D5 F#5 A5:5 | ' +
        'G5 . D5 . B4 . D5 . | F#5 . D5 . A4 . D5 . | E5 . B4 . D5 . A4 . | C#5 . A4 . E4 . A4 . | ' +
        'A4 . D5 . F#5 . A5 . | A5 . G5 . F#5 . E5 . | D5 . B4 . C#5 . A4 . | A4:4 F#4:2 R:2',
    },
    bass: {
      instrument: 'triangle',
      volume: 0.21,
      pattern:
        'D3 F#3 A3 D3:5 | ' +
        'G2 . D3 . G2 . D3 . | D3 . A2 . D3 . A2 . | E3 . B2 . D3 . A2 . | A2 . E3 . A2 . E2 . | ' +
        'D3 . A2 . F#2 . D2 . | G2 . D3 . A2 . E3 . | B2 . G2 . A2 . A1 . | D2:4 A2:2 R:2',
    },
    perc: {
      volume: 0.12,
      pattern:
        'K+C S S S K+C . . . | ' +
        'K . H . S . H . | K . H K S . H . | K . H . S . H . | K . H . S T S . | ' +
        'K+C . H . S . H . | K . H K S . H . | K . H . S . S . | K+C . H . S . . .',
    },
  },

  // Victory Wild: Bright 1-bar celebratory stinger (8 steps) -> Cheerful F major victory loop (32 steps)
  victory_wild: {
    id: 'victory_wild',
    bpm: 138,
    stepsPerBeat: 2,
    loop: true,
    loopStartStep: 8,
    pulse1: {
      instrument: 'pulse25',
      volume: 0.16,
      pan: -0.05,
      pattern:
        'C5 E5 G5 C6:5 | ' +
        'A5:2 F5:2 C5:2 F5:2 | G5:2 E5:2 C5:4 | Bb5:2 G5:2 E5:2 G5:2 | A5:4 F5:4',
    },
    pulse2: {
      instrument: 'pulse12',
      volume: 0.1,
      pan: 0.2,
      pattern:
        'G4 C5 E5 A5:5 | ' +
        'F5 . C5 . A4 . C5 . | E5 . C5 . G4 . C5 . | G5 . E5 . C5 . E5 . | F5:4 C5:4',
    },
    bass: {
      instrument: 'triangle',
      volume: 0.21,
      pattern:
        'C3 E3 G3 F3:5 | ' +
        'F3 . C3 . F3 . C3 . | C3 . G2 . C3 . G2 . | C3 . G2 . C3 . C3 . | F3 . C3 . F2:4',
    },
    perc: {
      volume: 0.13,
      pattern:
        'K+C . S . S . K+C . | ' +
        'K . H . S . H . | K . H K S . H . | K . H . S . H . | K . H . S . S .',
    },
  },

  // Victory Trainer: Proud triumphant brass intro (8 steps) -> joyful bouncing loop (32 steps)
  victory_trainer: {
    id: 'victory_trainer',
    bpm: 142,
    stepsPerBeat: 2,
    loop: true,
    loopStartStep: 8,
    pulse1: {
      instrument: 'brass',
      volume: 0.16,
      pan: -0.05,
      pattern:
        'D5 F#5 A5 D6:5 | ' +
        'B5:2 G5:2 D5:2 G5:2 | A5:2 F#5:2 D5:4 | G5:2 E5:2 C#5:2 E5:2 | D5:4 A4:4',
    },
    pulse2: {
      instrument: 'pulse25',
      volume: 0.11,
      pan: 0.2,
      pattern:
        'A4 D5 F#5 A5:5 | ' +
        'G5 . D5 . B4 . D5 . | F#5 . D5 . A4 . D5 . | E5 . C#5 . A4 . C#5 . | F#5:4 D5:4',
    },
    bass: {
      instrument: 'triangle',
      volume: 0.22,
      pattern:
        'D3 F#3 A3 D3:5 | ' +
        'G2 . D3 . G2 . D3 . | D3 . A2 . D3 . A2 . | A2 . E3 . A2 . E3 . | D3 . A2 . D3:4',
    },
    perc: {
      volume: 0.14,
      pattern:
        'K+C S S S K+C . . . | ' +
        'K . H . S . H . | K . H K S . H . | K . H . S . H . | K . H K S T S .',
    },
  },

  // Victory Gym: Grand ceremonial fanfare (8 steps) -> majestic resolving chord loop (32 steps)
  victory_gym: {
    id: 'victory_gym',
    bpm: 140,
    stepsPerBeat: 2,
    loop: true,
    loopStartStep: 8,
    pulse1: {
      instrument: 'brass',
      volume: 0.17,
      pan: -0.05,
      pattern:
        'C5 E5 G5 C6:2 G5 C6:2 | ' +
        'A5:2 F5:2 C6:2 A5:2 | G5:2 E5:2 C5:4 | F5:2 D5:2 G5:2 B4:2 | C5:6 R:2',
    },
    pulse2: {
      instrument: 'pulse25',
      volume: 0.11,
      pan: 0.22,
      pattern:
        'G4 C5 E5 G5:2 E5 G5:2 | ' +
        'F5 . C5 . A5 . F5 . | E5 . C5 . G4 . C5 . | D5 . Bb4 . D5 . G4 . | E5:4 C5:2 R:2',
    },
    bass: {
      instrument: 'triangle',
      volume: 0.22,
      pattern:
        'C3 E3 G3 C3:5 | ' +
        'F2 . C3 . F3 . C3 . | C3 . G2 . C3 . E2 . | Bb2 . F2 . G2 . G2 . | C3 . G2 . C2:4',
    },
    perc: {
      volume: 0.15,
      pattern:
        'K+C S S S K+C . S . | ' +
        'K+C . H . S . H . | K . H K S . H . | K . H . S . S . | K+C . H . S T S .',
    },
  },

  // Evolution: Mysterious suspenseful shimmering arpeggio build-up
  evolution: {
    id: 'evolution',
    bpm: 120,
    stepsPerBeat: 4,
    pulse1: {
      instrument: 'pulse12',
      volume: 0.14,
      pan: -0.15,
      pattern:
        'C5 . E5 . G5 . C6 . G5 . E5 . C5 . E5 . | ' +
        'D5 . F#5 . A5 . D6 . A5 . F#5 . D5 . F#5 . | ' +
        'E5 . G#5 . B5 . E6 . B5 . G#5 . E5 . G#5 . | ' +
        'F5 . A5 . C6 . F6 . C6 . A5 . G5 . B5 .',
    },
    pulse2: {
      instrument: 'pulse25',
      volume: 0.09,
      pan: 0.2,
      pattern:
        'C4:4 E4:4 G4:4 E4:4 | D4:4 F#4:4 A4:4 F#4:4 | ' +
        'E4:4 G#4:4 B4:4 G#4:4 | F4:4 A4:4 G4:4 B4:4',
    },
    bass: {
      instrument: 'triangle',
      volume: 0.2,
      pattern:
        'C3 . C3 . C3 . C3 . C3 . C3 . C3 . C3 . | ' +
        'D3 . D3 . D3 . D3 . D3 . D3 . D3 . D3 . | ' +
        'E3 . E3 . E3 . E3 . E3 . E3 . E3 . E3 . | ' +
        'F3 . F3 . F3 . F3 . G3 . G3 . G3 . G3 .',
    },
    perc: {
      volume: 0.09,
      pattern:
        'H . . . H . . . H . . . H . . . | H . . . H . . . H . . . H . T . | ' +
        'H . . . H . . . H . . . H . . . | H . H . H . H . S . S . S T S T',
    },
  },
  verdanturf: EMERALD_MIDI_TRACKS.verdanturf!,
  lilycove: EMERALD_MIDI_TRACKS.lilycove!,
  mt_pyre: EMERALD_MIDI_TRACKS.mt_pyre!,
  hideout: EMERALD_MIDI_TRACKS.hideout!,
  cave_of_origin: EMERALD_MIDI_TRACKS.cave_of_origin!,
  underwater: EMERALD_MIDI_TRACKS.underwater!,
  safari_zone: EMERALD_MIDI_TRACKS.safari_zone!,
  trick_house: EMERALD_MIDI_TRACKS.trick_house!,
  abandoned_ship: EMERALD_MIDI_TRACKS.abandoned_ship!,
  abnormal_weather: EMERALD_MIDI_TRACKS.abnormal_weather!,
  battle_frontier: EMERALD_MIDI_TRACKS.battle_frontier!,
  battle_tower: EMERALD_MIDI_TRACKS.battle_tower!,
  aqua_magma_leader: EMERALD_MIDI_TRACKS.aqua_magma_leader!,
  kyogre_groudon: EMERALD_MIDI_TRACKS.kyogre_groudon!,
  frontier_brain: EMERALD_MIDI_TRACKS.frontier_brain!,
};

export const ALL_AUDIO_TRACK_IDS: readonly AudioTrackId[] = [
  'none',
  ...(Object.keys(TRACK_DEFINITIONS) as PlayableTrackId[]),
];

/** Pre-compiled BGM tracks indexed by PlayableTrackId, prioritizing real Pokémon Emerald MIDI transcriptions. */
export const BGM_TRACKS: Readonly<Record<PlayableTrackId, CompiledTrack>> = (
  Object.keys(TRACK_DEFINITIONS) as PlayableTrackId[]
).reduce(
  (acc, id) => {
    acc[id] = compileTrack(EMERALD_MIDI_TRACKS[id] ?? TRACK_DEFINITIONS[id]);
    return acc;
  },
  {} as Record<PlayableTrackId, CompiledTrack>,
);
