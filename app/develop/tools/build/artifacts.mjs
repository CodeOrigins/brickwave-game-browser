import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { lstatSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

export const project = resolve(import.meta.dirname, '..', '..', '..', '..');
export const version = JSON.parse(readFileSync(join(import.meta.dirname, 'package.json'), 'utf8')).version;
export const playerFolder = 'brickwave';
export const outputRoot = join(project, 'dist', version);
export const digest = bytes => createHash('sha256').update(bytes).digest('hex');
export const metadata = bytes => ({ bytes: bytes.length, sha256: digest(bytes) });
export const notice = path => /^(?:licen[cs]e|copying|notice)(?:\.(?:txt|md|html))?$/i.test(path);

function checkPath(name) {
  assert.ok(name.split('/').every(part =>
    /^[a-z0-9_-][a-z0-9_.-]*$/i.test(part) && !part.endsWith('.') &&
    !/^(?:con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/i.test(part)), `Unsafe player path: ${name}`);
}

export function assertDirectory(path) {
  assert.ok(lstatSync(path).isDirectory(), `Not a regular directory: ${path}`);
}

export function assertFile(path) {
  const entry = lstatSync(path);
  assert.ok(entry.isFile() && entry.nlink === 1, `Not an independent regular file: ${path}`);
}

export function listFiles(root, { rejectEmpty = false } = {}) {
  const files = [];
  function visit(folder, prefix) {
    assertDirectory(folder);
    const entries = readdirSync(folder, { withFileTypes: true });
    assert.ok(!rejectEmpty || entries.length, `Unexpected empty directory: ${folder}`);
    for (const entry of entries) {
      const path = prefix + entry.name;
      checkPath(path);
      if (entry.isDirectory()) visit(join(folder, entry.name), `${path}/`);
      else {
        assertFile(join(folder, entry.name));
        files.push(path);
      }
    }
  }
  visit(root, '');
  return files.sort();
}

function checkBytes(bytes, expected, path) {
  assert.deepEqual(metadata(bytes), { bytes: expected.bytes, sha256: expected.sha256 }, `Payload mismatch: ${path}`);
}

export function verifyPlayer(root, files) {
  const names = files.map(file => file.path);
  assert.ok(names.includes('index.html'), 'Manifest does not include index.html');
  assert.equal(new Set(names.map(name => name.toLowerCase())).size, names.length, 'Duplicate player paths');
  assert.deepEqual(listFiles(root, { rejectEmpty: true }), names, 'Player has missing or extra files');
  for (const file of files) checkBytes(readFileSync(join(root, file.path)), file, file.path);
}

// This also establishes ownership before an old version may be replaced.
export function verifyArtifacts(root, { allowPreviousFolder = false } = {}) {
  assertDirectory(root);
  const entries = readdirSync(root).sort();
  // Accept the pre-handoff layout only as an existing, verified replacement.
  const folder = allowPreviousFolder && entries.includes('player') ? 'player' : playerFolder;
  assert.deepEqual(entries, ['manifest.json', folder].sort(),
    `Unexpected files in ${root}; refusing to replace or verify it`);
  assertFile(join(root, 'manifest.json'));
  const manifest = JSON.parse(readFileSync(join(root, 'manifest.json'), 'utf8'));
  assert.equal(manifest.schemaVersion, 1, 'Unsupported manifest format');
  assert.equal(manifest.version, version, 'Manifest version mismatch');
  verifyPlayer(join(root, folder), manifest.files);
  return { manifest };
}
