import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { closeSync, mkdirSync, openSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { looks } from './chrome.mjs';
import { assertDirectory, outputRoot, playerFolder, project, verifyArtifacts }
  from '../../app/develop/tools/build/artifacts.mjs';

const [evidence, sourceBaseline] = process.argv.slice(2);
assert.ok(evidence,
  'Usage: node tests\\browser\\package-regression.mjs new-evidence-directory [core-baseline-directory]');
assertDirectory(dirname(outputRoot));
const { manifest } = verifyArtifacts(outputRoot);
const output = resolve(evidence);
mkdirSync(dirname(output), { recursive: true });
mkdirSync(output);
const results = {};
const modes = ['relaxed', 'arcade'];

async function run(root, script, label, args) {
  const log = openSync(join(output, `${label}.log`), 'wx');
  try {
    const child = spawn(process.execPath, [join(import.meta.dirname, `${script}.mjs`), ...args], {
      cwd: project,
      env: { ...process.env, BRICKWAVE_ENTRY: 'core', BRICKWAVE_PLAYER: root },
      stdio: ['ignore', log, log]
    });
    const [code, signal] = await once(child, 'close');
    results[label] = { code, signal };
    console.log(`${label}: ${code === 0 ? 'pass' : 'failed'}`);
  } catch (error) {
    results[label] = { error: error.message };
    console.error(`${label}: ${error.message}`);
  } finally {
    closeSync(log);
  }
}

async function exercise(root) {
  const path = label => join(output, label);
  const suite = async style => {
    for (const mode of modes) {
      const label = `tour-${style}-${mode}`;
      await run(root, 'playtest', label, ['tour', mode, path(label), style]);
    }
  };
  const otherChecks = async () => {
    await run(root, 'portable', 'portable', [path('portable'), root, '--runtime']);
    await run(root, 'localization', 'localization', [path('localization')]);
    await run(root, 'geometry', 'geometry', [path('geometry'),
      ...(sourceBaseline ? [join(sourceBaseline, 'geometry')] : [])]);
    await run(root, 'relief', 'relief', [path('relief'),
      ...(sourceBaseline ? [join(sourceBaseline, 'relief')] : [])]);
    for (const mode of modes) {
      const label = `parity-${mode}`;
      await run(root, 'parity', label, [path(label), mode,
        ...(sourceBaseline ? [join(sourceBaseline, label)] : [])]);
    }
    await run(root, 'signals', 'signals', [path('signals'),
      ...(sourceBaseline ? [join(sourceBaseline, 'signals')] : [])]);
    await run(root, 'touch', 'touch', [path('touch'), 'package']);
    for (const style of looks) {
      for (const mode of modes) {
        const label = `controls-${style}-${mode}`;
        await run(root, 'playtest', label, ['controls', mode, path(label), style]);
      }
    }
  };
  for (const style of looks) await suite(style);
  await otherChecks();
  writeFileSync(path('matrix.json'), JSON.stringify({
    location: `dist\\${manifest.version}\\${playerFolder}\\index.html`,
    results
  }, null, 2) + '\n', { flag: 'wx' });
  assert.ok(Object.values(results).every(({ code }) => code === 0), `Check failure; see matrix.json in ${output}`);
}

await exercise(join(outputRoot, playerFolder));
