import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { delimiter, dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const entry = process.env.BRICKWAVE_ENTRY ?? 'develop';
export const looks = ['retro', 'modern', 'pinball', 'industrial'];
if (!['core', 'develop'].includes(entry)) throw new Error('BRICKWAVE_ENTRY must be core or develop');
const packaged = process.env.BRICKWAVE_GAME_DIR;
if (packaged && entry !== 'core') throw new Error('BRICKWAVE_GAME_DIR requires BRICKWAVE_ENTRY=core');
const launcher = packaged ? resolve(packaged, 'index.html') :
  resolve(import.meta.dirname, '..', '..', 'app', entry, 'index.html');

// Sample the actual unpowered ball, including the off-centre steel reflection.
export function ballSample({ x, y }) {
  const { data } = display.ctx.getImageData(Math.round(x) - 6, Math.round(y) - 6, 12, 12);
  let bright = 0, solid = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] > 240) {
      solid++;
      if (Math.min(data[i], data[i + 1], data[i + 2]) > 235) bright++;
    }
  }
  return { center: [...display.ctx.getImageData(x, y, 1, 1).data], bright, solid };
}

export function checkBall(style, sample, threshold = 240) {
  const { center, bright, solid } = sample;
  assert.ok(center[3] === 255 && bright >= 4 && solid >= 130, `${style}: ${JSON.stringify(sample)}`);
  if (style === 'retro' || style === 'modern') assert.ok(center.every(v => v > threshold));
}

export function loadFavicon(evaluate) {
  // Headless tabs do not necessarily request icons themselves.
  return evaluate(`(async () => {
    const icon = document.querySelector('link[rel~="icon"]');
    if (icon?.getAttribute('href') !== 'favicon.svg') throw new Error('Missing local game favicon');
    const image = new Image();
    image.src = icon.href;
    await image.decode();
  })()`);
}

// CHROME_PATH wins; otherwise use the standard desktop Chrome install for this OS.
let chromeExecutable;
function findChrome() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const candidates = process.platform === 'win32'
    ? [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA].filter(Boolean)
      .map(root => join(root, 'Google', 'Chrome', 'Application', 'chrome.exe'))
    : process.platform === 'darwin'
      ? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome']
      : ['google-chrome', 'google-chrome-stable', 'chromium'].flatMap(name =>
        (process.env.PATH ?? '').split(delimiter).filter(Boolean).map(folder => join(folder, name)));
  const found = candidates.find(path => existsSync(path));
  if (!found) throw new Error('Chrome was not found; set CHROME_PATH to the Chrome executable.');
  return found;
}

// Only the new profile is automated. The debugging pipe does not serve the game.
export async function withChrome(run, { profile: reusedProfile } = {}) {
  chromeExecutable ??= findChrome();
  const profile = reusedProfile ?? mkdtempSync(join(process.cwd(), '.playtest-'));
  const chrome = spawn(chromeExecutable, [
    // Silence the test browser's speakers, not the Web Audio graph being measured.
    '--headless', '--mute-audio', '--no-first-run', '--no-default-browser-check',
    '--disable-background-networking', '--remote-debugging-pipe',
    `--user-data-dir=${profile}`, 'about:blank'
  ], { stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe'] });
  try {
    await once(chrome, 'spawn');
  } catch (error) {
    if (!reusedProfile) rmSync(profile, { recursive: true, maxRetries: 6, retryDelay: 150 });
    throw error;
  }
  const closed = once(chrome, 'close');
  const pending = new Map();
  const clearPending = () => {
    for (const { timer } of pending.values()) clearTimeout(timer);
    pending.clear();
  };
  closed.then(clearPending, clearPending);
  const errors = [];
  const requests = [];
  const resources = [];
  const loading = new Map();
  let directory;
  let buffer = '';
  let id = 0;
  let sessionId;
  chrome.stderr.setEncoding('utf8').on('data', text => {
    if (/FATAL|remote debugging pipe/i.test(text)) console.error(text.trim());
  });
  chrome.stdio[4].setEncoding('utf8').on('data', text => {
    const messages = (buffer + text).split('\0');
    buffer = messages.pop();
    for (const message of messages) {
      const { id, result, error, method, params } = JSON.parse(message);
      if (pending.has(id)) {
        const { resolve, reject, timer } = pending.get(id);
        clearTimeout(timer);
        pending.delete(id);
        if (error) reject(new Error(error.message));
        else resolve(result);
      }
      if (method === 'Runtime.exceptionThrown') errors.push(params.exceptionDetails.exception?.description ?? params.exceptionDetails.text);
      if (method === 'Network.requestWillBeSent') {
        const url = new URL(params.request.url);
        requests.push(url.protocol + url.pathname.split('/').pop());
        const resource = {
          protocol: url.protocol,
          path: url.protocol === 'file:' ? relative(directory, fileURLToPath(url)) : url.protocol,
          finished: false
        };
        resources.push(resource);
        loading.set(params.requestId, resource);
      }
      if (method === 'Network.responseReceived' && loading.has(params.requestId)) {
        loading.get(params.requestId).status = params.response.status;
      }
      if (method === 'Network.loadingFinished' && loading.has(params.requestId)) {
        loading.get(params.requestId).finished = true;
        loading.delete(params.requestId);
      }
      if (method === 'Network.loadingFailed') errors.push(params.errorText);
    }
  });
  function send(method, params = {}, timeoutMs = 15000) {
    return new Promise((resolve, reject) => {
      const key = ++id;
      const timer = setTimeout(() => {
        pending.delete(key);
        reject(new Error(`Timeout: ${method}`));
      }, timeoutMs);
      pending.set(key, { resolve, reject, timer });
      chrome.stdio[3].write(JSON.stringify({ id: key, method, params, sessionId }) + '\0');
    });
  }
  function waitForClose(timeoutMs) {
    if (chrome.exitCode !== null) return Promise.resolve(true);
    return new Promise(resolve => {
      const timer = setTimeout(() => resolve(false), timeoutMs);
      closed.then(() => {
        clearTimeout(timer);
        resolve(true);
      }, () => {
        clearTimeout(timer);
        resolve(false);
      });
    });
  }
  async function evaluate(expression) {
    const { result, exceptionDetails } = await send('Runtime.evaluate', {
      expression, awaitPromise: true, returnByValue: true
    });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  }
  async function open(file = launcher) {
    directory = dirname(resolve(file));
    const url = pathToFileURL(resolve(file)).href;
    const { errorText } = await send('Page.navigate', { url });
    if (errorText) throw new Error(errorText);
    // A background headless tab cannot acquire Pointer Lock, even after a trusted click.
    await send('Page.bringToFront');
    for (let i = 0; i < 100; i++) {
      if (await evaluate(`location.href === ${JSON.stringify(url)} && document.readyState === 'complete'`)) return;
      await new Promise(resolve => setTimeout(resolve, 25));
    }
    throw new Error(`Navigation incomplete: ${file}`);
  }
  // Fixture only: set up the same approach without adding a board selector to the game.
  const stageBoard = level => evaluate(`campaign.restart(${level}); showGame(campaign)`);
  const prepareBoard = number => entry === 'develop' ? press(`Digit${number}`) : stageBoard(number - 1);
  const resize = (width, height) => send('Emulation.setDeviceMetricsOverride', {
    width, height, deviceScaleFactor: 1, mobile: false
  });
  const rect = selector => evaluate(`document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect().toJSON()`);
  const key = (code, type, { autoRepeat = false, shift = false } = {}) => {
    const simple = /^(?:Key|Digit)([A-Z0-9])$/.exec(code)?.[1];
    return send('Input.dispatchKeyEvent', {
      type, code, autoRepeat, modifiers: shift ? 8 : 0,
      key: code === 'Space' ? ' ' : simple ? shift ? simple : simple.toLowerCase() : code,
      text: code === 'Enter' && type === 'keyDown' ? '\r' : undefined,
      windowsVirtualKeyCode: simple ? simple.charCodeAt(0) :
        { Backspace: 8, Tab: 9, Enter: 13, Escape: 27, Space: 32, End: 35, Home: 36,
          ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40 }[code]
    });
  };
  async function press(code, options) {
    await key(code, 'keyDown', options);
    await key(code, 'keyUp', options);
  }
  let mouseX, mouseY;
  function moveMouse(x, y) {
    mouseX = x;
    mouseY = y;
    return send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  }
  const moveBy = (dx, dy = 0) => moveMouse(mouseX + dx, mouseY + dy);
  async function click(selector, button = 'left') {
    if (selector) {
      const box = await rect(selector);
      await moveMouse(box.x + box.width / 2, box.y + box.height / 2);
    }
    for (const type of ['mousePressed', 'mouseReleased']) {
      await send('Input.dispatchMouseEvent', { type, x: mouseX, y: mouseY, button, clickCount: 1 });
    }
  }
  async function screenshot() {
    const { data } = await send('Page.captureScreenshot', { format: 'png' });
    return Buffer.from(data, 'base64');
  }
  async function chooseOptions({ style, mode } = {}) {
    await click('#options-open');
    if (style) await click(`[data-style="${style}"]`);
    if (mode) await click(`[data-mode="${mode}"]`);
    await click('#options-dialog [autofocus]');
    const selected = await evaluate(`(() => {
      const look = document.body.dataset.look, bank = styles[look];
      return [look, game.mode, display.art === bank.art && display.motion === bank.motion &&
        (!sound || sound.cues === bank.cues), !optionsDialog.open];
    })()`);
    assert.deepEqual(selected, [style ?? selected[0], mode ?? selected[1], true, true]);
  }
  let failed = false;
  try {
    const { product } = await send('Browser.getVersion');
    const { targetInfos } = await send('Target.getTargets');
    const { targetId } = targetInfos.find(t => t.type === 'page');
    ({ sessionId } = await send('Target.attachToTarget', { targetId, flatten: true }));
    await send('Page.enable');
    await send('Runtime.enable');
    await send('Network.enable');
    await send('Network.emulateNetworkConditions', {
      offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0
    });
    return await run({ product, open, resize, evaluate, send, screenshot, requests, resources, errors, rect, key, press, moveMouse,
      moveBy, click, chooseOptions, stageBoard, prepareBoard });
  } catch (error) {
    failed = true;
    throw error;
  } finally {
    sessionId = undefined;
    let cleanupError;
    try {
      if (chrome.exitCode === null) {
        try {
          await Promise.race([send('Browser.close', {}, 3000), closed]);
        } catch (error) {
          if (chrome.exitCode === null) console.warn(`[Browser] Browser.close did not complete: ${error.message}`);
        }
      }
      if (!(await waitForClose(3000)) && chrome.exitCode === null) {
        console.warn('[Browser] Chrome did not exit after Browser.close; terminating the test process.');
        chrome.kill();
        if (!(await waitForClose(3000))) throw new Error('Chrome did not exit after termination.');
      }
      await closed;
    } catch (error) {
      cleanupError = error;
    }
    try {
      if (!reusedProfile) rmSync(profile, { recursive: true, maxRetries: 6, retryDelay: 150 });
    } catch (error) {
      cleanupError ??= error;
    }
    if (cleanupError) {
      if (failed) console.error(`[Browser] Cleanup also failed: ${cleanupError.message}`);
      else throw cleanupError;
    }
  }
}
