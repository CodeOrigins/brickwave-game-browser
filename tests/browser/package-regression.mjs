import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { closeSync, mkdirSync, openSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { looks } from './chrome.mjs';
import { assertDirectory, outputRoot, playerFolder, project, verifyArtifacts }
  from '../../app/develop/tools/build/artifacts.mjs';

const options = process.argv.slice(2);
const browserWorkersAt = options.indexOf('--browser-workers');
const workers = browserWorkersAt < 0 ? 8 : Number(options.splice(browserWorkersAt, 2)[1]);
const [evidence, sourceBaseline] = options;
assert.ok(evidence,
  'Usage: node tests\\browser\\package-regression.mjs new-evidence-directory [core-baseline-directory] [--browser-workers count]');
assert.ok(Number.isInteger(workers) && workers >= 1, '--browser-workers must be a positive integer');
assertDirectory(dirname(outputRoot));
const { manifest } = verifyArtifacts(outputRoot);
const output = resolve(evidence);
mkdirSync(dirname(output), { recursive: true });
mkdirSync(output);
const results = {};
const modes = ['relaxed', 'arcade'];

async function run(root, { script, label, args }, progress) {
  const log = openSync(join(output, `${label}.log`), 'wx');
  const started = performance.now();
  const elapsed = () => Math.floor((performance.now() - started) / 1000);
  const status = `[Browser ${progress}] ${label}`;
  console.log(`${status}: running`);
  const heartbeat = setInterval(() => console.log(`${status}: still running (${elapsed()}s elapsed)`), 30_000);
  try {
    const child = spawn(process.execPath, [join(import.meta.dirname, `${script}.mjs`), ...args], {
      cwd: project,
      env: { ...process.env, BRICKWAVE_ENTRY: 'core', BRICKWAVE_PLAYER: root },
      stdio: ['ignore', log, log]
    });
    const [code, signal] = await once(child, 'close');
    results[label] = { code, signal, seconds: elapsed() };
    console.log(`${status}: ${code === 0 ? 'pass' : 'failed'} (${elapsed()}s)`);
  } catch (error) {
    results[label] = { error: error.message };
    console.error(`${status}: ${error.message}`);
  } finally {
    clearInterval(heartbeat);
    closeSync(log);
  }
}

async function exercise(root) {
  const path = label => join(output, label);
  const checks = [];
  const add = (script, label, args, exclusive = false) => checks.push({ script, label, args, exclusive });
  for (const style of looks) {
    for (const mode of modes) {
      const label = `tour-${style}-${mode}`;
      add('playtest', label, ['tour', mode, path(label), style,
        ...(workers > 1 ? ['--skip-wall-clock-quiet'] : [])]);
    }
  }
  add('portable', 'portable', [path('portable'), root, '--runtime'], true);
  add('localization', 'localization', [path('localization')]);
  add('geometry', 'geometry', [path('geometry'),
    ...(sourceBaseline ? [join(sourceBaseline, 'geometry')] : [])]);
  add('relief', 'relief', [path('relief'),
    ...(sourceBaseline ? [join(sourceBaseline, 'relief')] : [])]);
  for (const mode of modes) {
    const label = `parity-${mode}`;
    add('parity', label, [path(label), mode,
      ...(sourceBaseline ? [join(sourceBaseline, label)] : [])]);
  }
  add('signals', 'signals', [path('signals'),
    ...(sourceBaseline ? [join(sourceBaseline, 'signals')] : [])]);
  add('touch', 'touch', [path('touch'), 'package']);
  for (const style of looks) {
    for (const mode of modes) {
      const label = `controls-${style}-${mode}`;
      add('playtest', label, ['controls', mode, path(label), style], true);
    }
  }
  // Number checks in execution order: the parallel pool first, then the serial checks.
  const pooled = checks.filter(check => workers > 1 && !check.exclusive);
  const alone = checks.filter(check => !pooled.includes(check));
  const number = (check, index) => ({ check, progress: `${index + 1}/${checks.length}` });
  const queue = pooled.map(number);
  const serial = alone.map((check, index) => number(check, pooled.length + index));
  const parallelCount = queue.length;
  const lane = async () => {
    for (let next; (next = queue.shift());) await run(root, next.check, next.progress);
  };
  const started = performance.now();
  const minutes = ms => `${Math.floor(ms / 60_000)}m ${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}s`;
  const poolSize = Math.min(workers, parallelCount);
  console.log(`[Browser] ${workers} worker(s): ${parallelCount} checks in parallel, then ${serial.length} one at a time`);
  if (poolSize > 0) await Promise.all(Array.from({ length: poolSize }, lane));
  const parallelDone = poolSize > 0 ? performance.now() : started;
  if (poolSize > 0) {
    console.log(`[Browser] ${parallelCount} checks finished in ${minutes(parallelDone - started)} with ${poolSize} workers`);
  }
  for (const { check, progress } of serial) {
    await run(root, check, progress);
  }
  const finished = performance.now();
  console.log(`[Browser] ${serial.length} serial checks finished in ${minutes(finished - parallelDone)}; ` +
    `browser total ${minutes(finished - started)}`);
  const ordered = Object.fromEntries(checks.map(({ label }) => [label, results[label]]));
  writeFileSync(path('matrix.json'), JSON.stringify({
    location: `dist\\${manifest.version}\\${playerFolder}\\index.html`,
    browserWorkers: workers,
    seconds: {
      parallel: Math.round((parallelDone - started) / 1000),
      serial: Math.round((finished - parallelDone) / 1000),
      total: Math.round((finished - started) / 1000)
    },
    results: ordered
  }, null, 2) + '\n', { flag: 'wx' });
  assert.ok(Object.values(ordered).every(result => result?.code === 0), `Check failure; see matrix.json in ${output}`);
}

await exercise(join(outputRoot, playerFolder));
