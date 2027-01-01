import assert from 'node:assert/strict';
import { setTimeout as wait } from 'node:timers/promises';

const phoneAgent = 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Mobile Safari/537.36';

export function mobileMetrics(b, width, height, { handheld = true, landscape = false, screenHeight = height } = {}) {
  return b.send('Emulation.setDeviceMetricsOverride', {
    width, height, screenWidth: width, screenHeight, deviceScaleFactor: 1, mobile: handheld,
    screenOrientation: landscape ? { type: 'landscapePrimary', angle: 90 } : { type: 'portraitPrimary', angle: 0 }
  });
}

export async function emulate(b, width, height, { handheld = true, touch = true, landscape = false } = {}) {
  if (handheld) await b.send('Network.setUserAgentOverride', {
    userAgent: phoneAgent,
    userAgentMetadata: {
      brands: [{ brand: 'Chromium', version: '159' }], fullVersion: '159.0.8154.113',
      platform: 'Android', platformVersion: '13.0.0', architecture: '', model: 'Pixel 7', mobile: true
    }
  });
  await mobileMetrics(b, width, height, { handheld, landscape });
  await b.send('Emulation.setTouchEmulationEnabled', touch ? { enabled: true, maxTouchPoints: 5 } : { enabled: false });
}

export const center = ({ x, y, width, height }) => ({ x: x + width / 2, y: y + height / 2 });
export const touchPoint = (id, point) => ({ id, ...point });
export const touch = (b, type, ...touchPoints) => b.send('Input.dispatchTouchEvent', { type, touchPoints });

export async function tap(b, selector) {
  const box = await b.rect(selector);
  assert.ok(box.width && box.height, `Missing visible ${selector}`);
  const point = center(box);
  assert.ok(await b.evaluate(`!!document.elementFromPoint(${point.x}, ${point.y})?.closest(${JSON.stringify(selector)})`),
    `Obscured ${selector}`);
  await touch(b, 'touchStart', touchPoint(1, point));
  await touch(b, 'touchEnd');
  await wait(40);
}
