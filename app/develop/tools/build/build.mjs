import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
  lstatSync, mkdirSync, mkdtempSync, readFileSync, rmdirSync, rmSync, writeFileSync
} from 'node:fs';
import { rename } from 'node:fs/promises';
import { dirname, extname, join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import CleanCSS from 'clean-css';
import { minify as minifyHtml } from 'html-minifier-terser';
import { minify as minifyJs } from 'terser';
import { checkOffline } from '../../../../tests/browser/package-smoke.mjs';
import {
  assertDirectory, assertFile, gameFolder, listFiles, metadata, notice, outputRoot, parseVersion, project,
  verifyArtifacts, version, versionFile
} from './artifacts.mjs';

const corePrefix = 'app/core/';
const buildPrefix = 'app/develop/tools/build/';
const tooling = ['artifacts.mjs', 'build.mjs', 'package.json', 'package-lock.json']
  .map(name => buildPrefix + name)
  .concat(['tests/browser/chrome.mjs', 'tests/browser/localized-help.mjs', 'tests/browser/package-smoke.mjs']);
const dist = dirname(outputRoot);
const git = (...args) => execFileSync('git', ['-C', project, ...args], { encoding: 'utf8' });
const legal = /@(?:license|preserve)|copyright|^!/i;
const include = path => ['index.html', 'main.js', 'version.js', 'favicon.svg'].includes(path) || notice(path) ||
  /^(?:content\/(?:docs|levels|locales)|interface|logic|styles\/(?:retro|modern|realistic|tech-noir))\/.+\.(?:js|css)$/.test(path) ||
  /^styles\/(?:retro|modern|realistic|tech-noir)\/backgrounds\/[^/]+\.png$/.test(path) ||
  /^styles\/retro\/fonts\/[^/]+\.woff$/.test(path);
const selected = () => listFiles(join(project, corePrefix)).filter(include);

function gitInputs() {
  const prefix = git('rev-parse', '--show-prefix').trim();
  const status = git('status', '--porcelain=v1', '-z', '--untracked-files=all', '--no-renames',
    '--', corePrefix, ...tooling);
  const uncommitted = status.split('\0').filter(Boolean).map(line => {
    assert.ok(line.slice(3).startsWith(prefix), 'Unexpected Git input path');
    return { status: line.slice(0, 2), path: line.slice(3 + prefix.length) };
  }).filter(({ path }) => tooling.includes(path) || path.startsWith(corePrefix) && include(path.slice(corePrefix.length)));
  return { revision: git('rev-parse', 'HEAD').trim(), uncommitted };
}

function inputBytes(path) {
  const fullPath = join(project, path);
  assertFile(fullPath);
  return readFileSync(fullPath);
}

async function minify(path, bytes) {
  const text = bytes.toString('utf8');
  let result;
  if (notice(path)) return bytes;
  switch (extname(path)) {
    case '.html':
      result = await minifyHtml(text, {
        collapseWhitespace: true, collapseBooleanAttributes: true, removeComments: true,
        ignoreCustomComments: [legal, /^\s*\[if\b/i]
      });
      break;
    case '.css': {
      const { styles, errors, warnings } = new CleanCSS({
        rebase: false, level: { 1: { specialComments: 'all', normalizeUrls: false } }
      }).minify(text);
      assert.deepEqual([...errors, ...warnings], [], `CSS minifier diagnostics: ${path}`);
      result = styles;
      break;
    }
    case '.js':
      // Deferred classic scripts share top-level bindings across files.
      result = (await minifyJs(text, { compress: false, mangle: false, format: { comments: legal } })).code;
      break;
    default:
      return bytes;
  }
  return Buffer.from(result);
}

async function prepare(root) {
  const names = selected();
  const provenance = gitInputs();
  const inputs = new Map([...names.map(path => corePrefix + path), ...tooling].sort()
    .map(path => [path, inputBytes(path)]));
  assert.equal(parseVersion(inputs.get(versionFile).toString('utf8')), version, 'Game version changed during the build');
  const files = [];
  const sizes = {};
  for (const path of names) {
    const sourceBytes = inputs.get(corePrefix + path);
    const bytes = await minify(path, sourceBytes);
    const output = join(root, gameFolder, path);
    mkdirSync(dirname(output), { recursive: true });
    writeFileSync(output, bytes, { flag: 'wx' });
    files.push({ path, ...metadata(bytes) });
    const size = sizes[notice(path) ? 'notice' : extname(path).slice(1)] ??= { original: 0, built: 0 };
    size.original += sourceBytes.length;
    size.built += bytes.length;
  }
  const manifest = {
    schemaVersion: 1, version,
    source: { ...provenance, inputs: [...inputs].map(([path, bytes]) => ({ path, ...metadata(bytes) })) },
    files, sizes
  };
  writeFileSync(join(root, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', { flag: 'wx' });
  assert.deepEqual(verifyArtifacts(root).manifest, manifest);
  return () => {
    assert.deepEqual(selected(), names, 'Game input list changed during the build');
    assert.deepEqual(gitInputs(), provenance, 'Git provenance changed during the build');
    for (const [path, bytes] of inputs) assert.ok(inputBytes(path).equals(bytes), `Build input changed: ${path}`);
  };
}

async function moveBuildDirectory(from, to) {
  for (let attempt = 0; ; attempt++) {
    try {
      await rename(from, to);
      return;
    } catch (error) {
      if (process.platform !== 'win32' || attempt >= 6 ||
          !['EACCES', 'EBUSY', 'EPERM'].includes(error.code)) throw error;
      await delay(250 * (attempt + 1));
    }
  }
}

async function build() {
  assert.equal(process.cwd(), project, 'Run the build from the Brickwave project root');
  mkdirSync(dist, { recursive: true });
  assertDirectory(dist);
  const lock = join(dist, `.${version}.lock`);
  mkdirSync(lock);
  try {
    const replaces = lstatSync(outputRoot, { throwIfNoEntry: false }) !== undefined;
    if (replaces) verifyArtifacts(outputRoot, { allowPreviousFolder: true });
    const stage = mkdtempSync(join(dist, `.${version}-`));
    const next = join(stage, 'next');
    const previous = join(stage, 'previous');
    let promoted = false, movedPrevious = false, keepStage = false;
    try {
      const verifyInputs = await prepare(next);
      if (replaces) {
        await moveBuildDirectory(outputRoot, previous);
        movedPrevious = true;
      }
      await moveBuildDirectory(next, outputRoot);
      promoted = true;
      const { manifest } = verifyArtifacts(outputRoot);
      const names = manifest.files.map(file => file.path);
      const folder = await checkOffline(join(outputRoot, gameFolder), names, manifest.version);
      assert.deepEqual(verifyArtifacts(outputRoot).manifest, manifest);
      verifyInputs();
      return { version, game: join('dist', version, gameFolder, 'index.html'),
        revision: manifest.source.revision, sizes: manifest.sizes,
        files: names.length, offline: folder };
    } catch (error) {
      try {
        if (promoted) await moveBuildDirectory(outputRoot, next);
        if (movedPrevious) await moveBuildDirectory(previous, outputRoot);
      } catch (rollbackError) {
        keepStage = true;
        throw new AggregateError([error, rollbackError], `Rollback failed; recover from ${stage}`);
      }
      throw error;
    } finally {
      if (!keepStage) rmSync(stage, { recursive: true, maxRetries: 6, retryDelay: 150 });
    }
  } finally {
    rmdirSync(lock);
  }
}

try {
  console.log(JSON.stringify(await build(), null, 2));
} catch (error) {
  console.error('Brickwave build failed:', error);
  process.exitCode = 1;
}
