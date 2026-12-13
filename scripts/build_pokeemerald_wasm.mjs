import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';

const repoRoot = process.cwd();
const pokeemeraldDir = path.join(repoRoot, 'pokeemerald');
const wasmOut = path.join(pokeemeraldDir, 'build', 'wasm', 'pokeemerald.wasm');
const publicWasm = path.join(repoRoot, 'public', 'pokeemerald.wasm');

if (!existsSync(pokeemeraldDir)) {
  console.error(`Missing pokeemerald source directory at ${pokeemeraldDir}`);
  process.exit(1);
}

const jobsArg = process.env.WASM_JOBS || '8';
let result;

if (process.platform === 'win32') {
  const wslPath = pokeemeraldDir
    .replace(/\\/g, '/')
    .replace(/^([A-Za-z]):/, (_, drive) => `/mnt/${drive.toLowerCase()}`);
  const cmd = `export PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin; cd '${wslPath}' && make wasm -j${jobsArg}`;
  result = spawnSync('wsl', ['-d', 'Ubuntu', '-u', 'root', '--', 'bash', '-c', cmd], {
    stdio: 'inherit',
  });
} else {
  result = spawnSync('make', ['wasm', `-j${jobsArg}`], {
    cwd: pokeemeraldDir,
    stdio: 'inherit',
  });
}

if (result.status !== 0) {
  process.exit(result.status ?? 1);
}

if (!existsSync(wasmOut)) {
  console.error(`Expected compiled WASM at ${wasmOut}`);
  process.exit(1);
}

mkdirSync(path.dirname(publicWasm), { recursive: true });
copyFileSync(wasmOut, publicWasm);
console.log(`Copied ${wasmOut} -> ${publicWasm}`);
