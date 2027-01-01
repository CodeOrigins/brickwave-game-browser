import assert from 'node:assert/strict';
import { setTimeout as wait } from 'node:timers/promises';

export async function clickLabRow({ evaluate, rect, send, click }, selector) {
  for (let i = 0; i < 12; i++) {
    const box = await rect(selector);
    assert.ok(box.height, `Tree row is hidden: ${selector}`);
    const hit = await evaluate(`document.querySelector(${JSON.stringify(selector)})
      .contains(document.elementFromPoint(${box.x + box.width / 2}, ${box.y + box.height / 2}))`);
    if (hit) return click(selector);
    const tree = await rect('#lab-tree');
    const y = tree.y + tree.height / 2;
    await send('Input.dispatchMouseEvent', {
      type: 'mouseWheel', x: tree.x + tree.width / 2, y, deltaX: 0, deltaY: box.y + box.height / 2 - y
    });
    await wait(40);
  }
  assert.fail(`Cannot reach tree row by mouse: ${selector}`);
}

export async function pickLab(browser, id, { collapse = true } = {}) {
  const { evaluate, click } = browser;
  if (await evaluate('document.querySelector("#lab-panel").hidden')) await click('#lab-toggle');
  const path = await evaluate(`(() => {
    const path = [];
    for (let node = document.querySelector('#lab-tree [data-trial="${id}"]'); node;
      node = node.parentElement.closest('[role="treeitem"]')) {
      path.unshift({ row: '#' + node.firstElementChild.id, expanded: node.getAttribute('aria-expanded') });
    }
    return path;
  })()`);
  assert.ok(path.length >= 2, `Missing tree path for ${id}`);
  for (const { row, expanded } of path) if (expanded !== 'true') await clickLabRow(browser, row);
  assert.deepEqual(await evaluate(`[game.boards[0].id, game.phase,
    document.querySelector('#lab-tree [aria-selected="true"]').dataset.trial]`), [id, 'ready', id]);
  if (collapse) await click('#lab-close');
}
