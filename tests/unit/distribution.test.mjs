import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  metadata, playerFolder, project, verifyArtifacts, verifyPlayer, version
} from '../../app/develop/tools/build/artifacts.mjs';

function fixture(t) {
  const scratch = join(project, '.scratch');
  mkdirSync(scratch, { recursive: true });
  const root = mkdtempSync(join(scratch, 'distribution-unit-'));
  t.after(() => rmSync(root, { recursive: true }));
  const target = join(root, 'unpacked');
  mkdirSync(target);
  return { root, target };
}

const html = Buffer.from('<!doctype html><title>Fixture</title>');
const files = [{ path: 'index.html', ...metadata(html) }];

test('player verifier refuses unowned files and empty directories', t => {
  const { target } = fixture(t);
  writeFileSync(join(target, 'index.html'), html);
  writeFileSync(join(target, 'extra.txt'), 'keep me');
  assert.throws(() => verifyPlayer(target, files), /missing or extra files/);
  rmSync(join(target, 'extra.txt'));
  mkdirSync(join(target, 'extra'));
  assert.throws(() => verifyPlayer(target, files), /Unexpected empty directory/);
});

test('distribution verifier accepts the folder-only artifact and rejects a player ZIP', t => {
  const { root } = fixture(t);
  const artifact = join(root, 'artifact');
  const player = join(artifact, playerFolder);
  mkdirSync(player, { recursive: true });
  writeFileSync(join(player, 'index.html'), html);
  writeFileSync(join(artifact, 'manifest.json'), JSON.stringify({
    schemaVersion: 1, version, files
  }));
  assert.equal(verifyArtifacts(artifact).manifest.version, version);
  writeFileSync(join(artifact, 'brickwave.zip'), 'obsolete');
  assert.throws(() => verifyArtifacts(artifact), /Unexpected files/);
});
