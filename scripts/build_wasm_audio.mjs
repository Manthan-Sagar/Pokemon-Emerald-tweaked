import fs from 'node:fs';
import path from 'node:path';

const repoRoot = process.cwd();
const soundDir = path.join(repoRoot, 'pokeemerald', 'sound');
const midiDir = path.join(soundDir, 'songs', 'midi');
const criesDir = path.join(soundDir, 'direct_sound_samples', 'cries');
const voicegroupsDir = path.join(soundDir, 'voicegroups');
const outDir = path.join(repoRoot, 'public');

const PLAYER_MAP = {
  MUSIC_PLAYER_BGM: 0,
  MUSIC_PLAYER_SE1: 1,
  MUSIC_PLAYER_SE2: 2,
  MUSIC_PLAYER_SE3: 3,
};

function parseSongTable() {
  const text = fs.readFileSync(path.join(soundDir, 'song_table.inc'), 'utf8');
  const songs = [];
  const songRe = /\bsong\s+(\w+),\s*(\w+),\s*\d+/;
  for (const line of text.split(/\r?\n/)) {
    const match = songRe.exec(line);
    if (!match) continue;
    songs.push({
      name: match[1],
      player: PLAYER_MAP[match[2]] ?? 0,
    });
  }
  return songs;
}

function parseMidiCfg() {
  const cfgPath = path.join(midiDir, 'midi.cfg');
  const text = fs.readFileSync(cfgPath, 'utf8');
  const cfg = new Map();
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.split('#', 1)[0].trim();
    if (!line || !line.includes(':')) continue;
    const colon = line.indexOf(':');
    let stem = line.slice(0, colon).trim();
    if (stem.endsWith('.mid')) stem = stem.slice(0, -4);
    const args = line.slice(colon + 1).trim().split(/\s+/);
    let vg = 'dummy';
    let masterVol = 127;
    for (const arg of args) {
      if (arg.startsWith('-G_') || arg.startsWith('-g_')) {
        vg = arg.slice(3);
      } else if (arg.startsWith('-G') || arg.startsWith('-g')) {
        vg = arg.slice(2).replace(/^_/, '');
      } else if (/^-[vV]\d+$/.test(arg)) {
        masterVol = Math.max(0, Math.min(127, Number.parseInt(arg.slice(2), 10)));
      }
    }
    cfg.set(stem, { vg, masterVol });
  }
  return cfg;
}

function parseCries() {
  const dsText = fs.readFileSync(path.join(soundDir, 'direct_sound_data.inc'), 'utf8');
  const cryLabelToFile = new Map();
  let currentLabel = null;
  for (const rawLine of dsText.split(/\r?\n/)) {
    const line = rawLine.trim();
    const labelMatch = /^(Cry_\w+)::/.exec(line);
    if (labelMatch) {
      currentLabel = labelMatch[1];
      continue;
    }
    if (currentLabel) {
      const binMatch = /cries\/([^".]+)\.bin/.exec(line);
      if (binMatch) {
        cryLabelToFile.set(currentLabel, `${binMatch[1]}.wav`);
      }
      currentLabel = null;
    }
  }

  const cryTableText = fs.readFileSync(path.join(soundDir, 'cry_tables.inc'), 'utf8');
  const cries = [];
  const entryRe = /^\s*cry\s+(Cry_\w+)/gm;
  let match;
  while ((match = entryRe.exec(cryTableText)) !== null) {
    const label = match[1];
    cries.push({
      label,
      file: cryLabelToFile.get(label) ?? null,
    });
  }
  return cries;
}

function inspectWavHeader(buf) {
  let rate = 13379;
  let bits = 8;
  let channels = 1;
  let dataBytes = 0;
  let midiNote = 60;
  let pitchFrac = 0;
  let loop = false;
  let loopStart = 0;
  let loopEnd = 0;
  let agbPitch = 0;
  let agbLoopEnd = 0;

  let pos = 12;
  while (pos + 8 <= buf.length) {
    const id = buf.toString('ascii', pos, pos + 4);
    const sz = buf.readUInt32LE(pos + 4);
    const body = pos + 8;
    if (id === 'fmt ' && body + 16 <= buf.length) {
      channels = Math.max(1, buf.readUInt16LE(body + 2));
      rate = Math.max(1, buf.readUInt32LE(body + 4));
      bits = Math.max(8, buf.readUInt16LE(body + 14));
    } else if (id === 'data') {
      dataBytes = Math.min(sz, Math.max(0, buf.length - body));
    } else if (id === 'smpl' && sz >= 36 && body + 36 <= buf.length) {
      midiNote = buf.readUInt32LE(body + 12);
      pitchFrac = buf.readUInt32LE(body + 16);
      const numLoops = buf.readUInt32LE(body + 28);
      if (numLoops >= 1 && sz >= 60 && body + 60 <= buf.length) {
        loop = true;
        loopStart = buf.readUInt32LE(body + 44);
        loopEnd = buf.readUInt32LE(body + 48) + 1;
      }
    } else if (id === 'agbp' && sz >= 4 && body + 4 <= buf.length) {
      agbPitch = buf.readUInt32LE(body);
    } else if (id === 'agbl' && sz >= 4 && body + 4 <= buf.length) {
      agbLoopEnd = buf.readUInt32LE(body);
    }
    pos = body + sz + (sz & 1);
  }

  const numSamples = Math.floor(dataBytes / (channels * (bits / 8)));
  const tuningCents = (pitchFrac / 4294967296.0) * 100.0;
  const effectiveRate =
    agbPitch > 0
      ? agbPitch / 1024
      : rate * Math.pow(2, (60 - midiNote) / 12 + tuningCents / 1200);
  const resolvedLoopEnd = Math.min(numSamples, agbLoopEnd > 0 ? agbLoopEnd : loopEnd || numSamples);

  return {
    rate: Number(effectiveRate.toFixed(4)),
    loop,
    loopStart: Math.min(loopStart, resolvedLoopEnd),
    loopEnd: resolvedLoopEnd,
  };
}

function parseDirectSoundSamples() {
  const dsText = fs.readFileSync(path.join(soundDir, 'direct_sound_data.inc'), 'utf8');
  const labelToId = new Map();
  const sampleMeta = [];
  const sampleChunks = [];
  const fileSpanCache = new Map();
  let sampleOffset = 0;

  let currentLabel = null;
  for (const rawLine of dsText.split(/\r?\n/)) {
    const line = rawLine.trim();
    const labelMatch = /^(\w+)::/.exec(line);
    if (labelMatch) {
      currentLabel = labelMatch[1];
      continue;
    }
    if (!currentLabel) continue;
    const binMatch = /\.incbin\s+"([^"]+)"/.exec(line);
    if (binMatch && !currentLabel.startsWith('Cry_')) {
      const relWav = binMatch[1].replace(/\.bin$/, '.wav');
      const wavPath = path.join(repoRoot, 'pokeemerald', relWav);
      if (fs.existsSync(wavPath)) {
        let cached = fileSpanCache.get(relWav);
        if (!cached) {
          const buf = fs.readFileSync(wavPath);
          const info = inspectWavHeader(buf);
          sampleChunks.push(buf);
          cached = { offset: sampleOffset, length: buf.length, ...info };
          sampleOffset += buf.length;
          fileSpanCache.set(relWav, cached);
        }
        const id = sampleMeta.length;
        labelToId.set(currentLabel, id);
        sampleMeta.push({
          id,
          name: currentLabel,
          offset: cached.offset,
          length: cached.length,
          rate: cached.rate,
          loop: cached.loop ? 1 : 0,
          loopStart: cached.loopStart,
          loopEnd: cached.loopEnd,
        });
      }
    }
    currentLabel = null;
  }

  return { labelToId, sampleMeta, sampleChunks, totalBytes: sampleOffset };
}

function parseProgrammableWaves() {
  const pwText = fs.readFileSync(path.join(soundDir, 'programmable_wave_data.inc'), 'utf8');
  const labelToId = new Map();
  const waves = [];
  let currentLabel = null;
  for (const rawLine of pwText.split(/\r?\n/)) {
    const line = rawLine.split('@', 1)[0].trim();
    if (!line) continue;
    const lm = /^(\w+)::/.exec(line);
    if (lm) {
      currentLabel = lm[1];
      continue;
    }
    if (currentLabel) {
      const bm = /\.incbin\s+"([^"]+)"/.exec(line);
      if (bm) {
        const pcmPath = path.join(repoRoot, 'pokeemerald', bm[1]);
        if (fs.existsSync(pcmPath)) {
          const buf = fs.readFileSync(pcmPath);
          const nibbles = [];
          for (let i = 0; i < buf.length; i++) {
            nibbles.push((buf[i] >> 4) & 0x0f, buf[i] & 0x0f);
          }
          const id = waves.length;
          labelToId.set(currentLabel, id);
          waves.push(nibbles);
        }
      }
      currentLabel = null;
    }
  }
  return { labelToId, waves };
}

function parseKeysplitTables() {
  const text = fs.readFileSync(path.join(soundDir, 'keysplit_tables.inc'), 'utf8');
  const keysplits = {};
  let curName = null;
  let curStart = 0;
  let curTable = null;
  let lastNote = 0;

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.split('@', 1)[0].trim();
    if (!line) continue;
    const ksMatch = /^keysplit\s+(\w+)(?:,\s*(\d+))?/.exec(line);
    if (ksMatch) {
      curName = ksMatch[1];
      curStart = ksMatch[2] ? Number.parseInt(ksMatch[2], 10) : 0;
      lastNote = curStart;
      curTable = [];
      keysplits[curName] = { start: curStart, map: curTable };
      continue;
    }
    const spMatch = /^split\s+(\d+),\s*(\d+)/.exec(line);
    if (spMatch && curTable) {
      const idx = Number.parseInt(spMatch[1], 10);
      const endNote = Number.parseInt(spMatch[2], 10);
      while (lastNote < endNote) {
        curTable.push(idx);
        lastNote++;
      }
    }
  }
  return keysplits;
}

function collectVoicegroupFiles(dir, out = []) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) collectVoicegroupFiles(p, out);
    else if (ent.name.endsWith('.inc')) out.push(p);
  }
  return out;
}

function parseVoicegroups(sampleLabelToId, waveLabelToId) {
  const files = collectVoicegroupFiles(voicegroupsDir);
  const voicegroups = {};
  const voiceDefs = [];
  const voiceDefKeyToId = new Map();

  function internVoice(tuple) {
    const key = JSON.stringify(tuple);
    let id = voiceDefKeyToId.get(key);
    if (id === undefined) {
      id = voiceDefs.length;
      voiceDefs.push(tuple);
      voiceDefKeyToId.set(key, id);
    }
    return id;
  }

  for (const file of files) {
    const text = fs.readFileSync(file, 'utf8');
    let curVg = null;

    for (const rawLine of text.split(/\r?\n/)) {
      const line = rawLine.split('@', 1)[0].trim();
      if (!line) continue;

      const vgMatch = /^voice_group\s+(\w+)(?:,\s*(\d+))?/.exec(line);
      if (vgMatch) {
        const name = vgMatch[1];
        const start = vgMatch[2] ? Number.parseInt(vgMatch[2], 10) : 0;
        curVg = { start, voices: [] };
        voicegroups[name] = curVg;
        continue;
      }

      if (!curVg) continue;

      const parts = line.split(/[\s,]+/).filter(Boolean);
      const cmd = parts[0];
      const args = parts.slice(1);
      const intAt = (idx) => Number.parseInt(args[idx], 10) || 0;

      let tuple = null;
      if (
        cmd === 'voice_directsound' ||
        cmd === 'voice_directsound_no_resample' ||
        cmd === 'voice_directsound_alt'
      ) {
        const type = cmd === 'voice_directsound' ? 0 : cmd === 'voice_directsound_no_resample' ? 8 : 16;
        const sampleId = sampleLabelToId.get(args[2]) ?? -1;
        tuple = [type, intAt(0), intAt(1), sampleId, intAt(3), intAt(4), intAt(5), intAt(6)];
      } else if (cmd === 'voice_square_1' || cmd === 'voice_square_1_alt') {
        const type = cmd === 'voice_square_1' ? 1 : 9;
        tuple = [
          type,
          intAt(0),
          intAt(1),
          intAt(2),
          intAt(3) & 3,
          intAt(4) & 7,
          intAt(5) & 7,
          intAt(6) & 15,
          intAt(7) & 7,
        ];
      } else if (cmd === 'voice_square_2' || cmd === 'voice_square_2_alt') {
        const type = cmd === 'voice_square_2' ? 2 : 10;
        tuple = [
          type,
          intAt(0),
          intAt(1),
          intAt(2) & 3,
          intAt(3) & 7,
          intAt(4) & 7,
          intAt(5) & 15,
          intAt(6) & 7,
        ];
      } else if (cmd === 'voice_programmable_wave' || cmd === 'voice_programmable_wave_alt') {
        const type = cmd === 'voice_programmable_wave' ? 3 : 11;
        const waveId = waveLabelToId.get(args[2]) ?? 0;
        tuple = [
          type,
          intAt(0),
          intAt(1),
          waveId,
          intAt(3) & 7,
          intAt(4) & 7,
          intAt(5) & 15,
          intAt(6) & 7,
        ];
      } else if (cmd === 'voice_noise' || cmd === 'voice_noise_alt') {
        const type = cmd === 'voice_noise' ? 4 : 12;
        tuple = [
          type,
          intAt(0),
          intAt(1),
          intAt(2) & 1,
          intAt(3) & 7,
          intAt(4) & 7,
          intAt(5) & 15,
          intAt(6) & 7,
        ];
      } else if (cmd === 'voice_keysplit') {
        const subVg = args[0].replace(/^voicegroup_/, '');
        const ksName = args[1].replace(/^keysplit_/, '');
        tuple = [64, subVg, ksName];
      } else if (cmd === 'voice_keysplit_all') {
        const subVg = args[0].replace(/^voicegroup_/, '');
        tuple = [128, subVg];
      }

      if (tuple) {
        curVg.voices.push(internVoice(tuple));
      }
    }
  }

  return { voiceDefs, voicegroups };
}

function main() {
  if (!fs.existsSync(soundDir)) {
    console.error(`Missing sound directory at ${soundDir}`);
    process.exit(1);
  }

  fs.mkdirSync(outDir, { recursive: true });

  const songEntries = parseSongTable();
  const midiCfg = parseMidiCfg();
  const midiChunks = [];
  const midiOffsetsByName = new Map();
  let midiOffset = 0;

  const songMeta = songEntries.map((entry, id) => {
    if (entry.name === 'dummy_song_header') {
      return {
        id,
        name: entry.name,
        player: entry.player,
        vg: 'dummy',
        masterVol: 127,
        offset: 0,
        length: 0,
      };
    }
    let span = midiOffsetsByName.get(entry.name);
    if (!span) {
      const midiPath = path.join(midiDir, `${entry.name}.mid`);
      if (fs.existsSync(midiPath)) {
        const buf = fs.readFileSync(midiPath);
        midiChunks.push(buf);
        span = { offset: midiOffset, length: buf.length };
        midiOffset += buf.length;
      } else {
        span = { offset: 0, length: 0 };
      }
      midiOffsetsByName.set(entry.name, span);
    }
    const cfg = midiCfg.get(entry.name) ?? { vg: 'dummy', masterVol: 127 };
    return {
      id,
      name: entry.name,
      player: entry.player,
      vg: cfg.vg,
      masterVol: cfg.masterVol,
      offset: span.offset,
      length: span.length,
    };
  });

  const cryEntries = parseCries();
  const cryChunks = [];
  const cryOffsetsByFile = new Map();
  let cryOffset = 0;

  const cryMeta = cryEntries.map((entry, id) => {
    if (!entry.file) {
      return { id, name: entry.label, offset: 0, length: 0 };
    }
    let span = cryOffsetsByFile.get(entry.file);
    if (!span) {
      const wavPath = path.join(criesDir, entry.file);
      if (fs.existsSync(wavPath)) {
        const buf = fs.readFileSync(wavPath);
        cryChunks.push(buf);
        span = { offset: cryOffset, length: buf.length };
        cryOffset += buf.length;
      } else {
        span = { offset: 0, length: 0 };
      }
      cryOffsetsByFile.set(entry.file, span);
    }
    return {
      id,
      name: entry.label,
      offset: span.offset,
      length: span.length,
    };
  });

  const { labelToId: sampleLabelToId, sampleMeta, sampleChunks, totalBytes: sampleBytes } =
    parseDirectSoundSamples();
  const { labelToId: waveLabelToId, waves: progWaves } = parseProgrammableWaves();
  const keysplits = parseKeysplitTables();
  const { voiceDefs, voicegroups } = parseVoicegroups(sampleLabelToId, waveLabelToId);

  fs.writeFileSync(path.join(outDir, 'emerald-audio-midis.bin'), Buffer.concat(midiChunks));
  fs.writeFileSync(path.join(outDir, 'emerald-audio-cries.bin'), Buffer.concat(cryChunks));
  fs.writeFileSync(path.join(outDir, 'emerald-audio-samples.bin'), Buffer.concat(sampleChunks));
  fs.writeFileSync(
    path.join(outDir, 'emerald-audio-index.json'),
    JSON.stringify({
      songs: songMeta,
      cries: cryMeta,
      samples: sampleMeta,
      progWaves,
      keysplits,
      voiceDefs,
      voicegroups,
    }),
  );

  console.log(
    `Packed ${midiOffsetsByName.size} MIDIs (${midiOffset} bytes), ${cryOffsetsByFile.size} cries (${cryOffset} bytes), ${sampleMeta.length} samples (${sampleBytes} bytes), ${Object.keys(voicegroups).length} voicegroups (${voiceDefs.length} unique voices).`,
  );
}

main();
