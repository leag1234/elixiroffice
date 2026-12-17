// SPDX-License-Identifier: AGPL-3.0-only
// Requires extracted ElixirOffice packages, their public new-document templates,
// an isolated desktop session, and the shared harness (see docs/desktop.md).
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { editable, launch, root, stop } = require('./harness.cjs');

const baseline = process.env.EO_DRAW_BASELINE;
const candidate = process.env.EO_PACKAGE_EXECUTABLE;
const templates = process.env.EO_DRAW_TEMPLATES;
assert(baseline && candidate && templates, 'Set EO_DRAW_BASELINE, EO_PACKAGE_EXECUTABLE and EO_DRAW_TEMPLATES');
const editors = {
  docx: ['document', 'DE', 'WordKeyTips'],
  xlsx: ['spreadsheet', 'SSE', 'ExcelKeyTips'],
  pptx: ['presentation', 'PE', 'PowerPointKeyTips'],
};

function state(frame) {
  return frame.evaluate(() => ({
    tab: document.querySelector('#toolbar .ribtab.active > a')?.dataset.tab,
    focused: document.activeElement === window.AscCommon?.g_inputContext?.HtmlArea,
    tips: [...document.querySelectorAll('.hint-div')].filter(el => el.offsetParent).map(el => el.textContent.trim()),
  }));
}

async function reset(frame, keyboard, tab = 'home') {
  for (let i = 0; i < 3; i++) {
    await keyboard.press('Escape');
    // The existing HintManager defers the transition after Escape.
    await frame.waitForTimeout(80);
    if (!await frame.evaluate(() => window.Common.UI.HintManager.isHintVisible())) break;
  }
  assert.equal(await frame.evaluate(() => window.Common.UI.HintManager.isHintVisible()), false, 'could not close ribbon KeyTips');
  await frame.evaluate(name => {
    document.querySelector(`#toolbar .ribtab > a[data-tab="${name}"]`).click();
    window.AscCommon.g_inputContext.HtmlArea.focus();
  }, tab);
  await frame.waitForFunction(name => document.querySelector('#toolbar .ribtab.active > a')?.dataset.tab === name &&
    document.activeElement === window.AscCommon.g_inputContext.HtmlArea && document.hasFocus(), tab, { timeout: 5000 });
}

async function chord(keyboard, key) {
  await keyboard.down('Alt');
  try { await keyboard.press(key); } finally { await keyboard.up('Alt'); }
}

async function verify(executable, patched, ext, [editor, ns, controllerName], expectedHomeShortcut) {
  const run = patched ? 'patched' : 'baseline';
  const temp = await fs.mkdtemp(path.join(root, 'draw-fixture-'));
  const file = path.join(temp, 'synthetic.' + ext);
  await fs.copyFile(path.join(templates, 'new.' + ext), file);
  let env;
  try {
    env = await launch({ executable, file, profile: `draw-${run}-${ext}-${Date.now()}` });
    await editable(env);
    const frame = env.page.frames().find(f => f.url().includes(`/${editor}editor/main/`));
    assert(frame, `${ext}: editor iframe not found`);
    assert.equal(await frame.evaluate(([ns, name]) => window[ns].getController(name).tabs.draw, [ns, controllerName]), 'JI');
    assert.equal(await env.page.evaluate(() => Boolean(window.EODrawShortcut)), patched);
    const k = env.page.keyboard;
    const label = `${run} ${ext}`;

    await reset(frame, k);
    await chord(k, 'j');
    let got = await state(frame);
    const opensDraw = patched && process.platform !== 'darwin';
    assert.equal(got.tab, opensDraw ? 'draw' : 'home', `${label}: held Alt+J (${JSON.stringify(got)})`);
    if (opensDraw) assert.equal(got.focused, true, `${label}: held chord stole editor focus`);
    console.log(label, 'held chord: OK');

    await reset(frame, k);
    await k.press('Alt');
    await frame.waitForFunction(() => Array.from(document.querySelectorAll('.hint-div')).some(el => el.offsetParent), null, { timeout: 5000 });
    await k.press('j');
    got = await state(frame);
    assert.equal(got.tab, 'home', `${label}: sequential J should wait for I`);
    await k.press('i');
    await frame.waitForFunction(() => document.querySelector('#toolbar .ribtab.active > a')?.dataset.tab === 'draw', null, { timeout: 5000 });
    console.log(label, 'sequential KeyTips: OK');

    await reset(frame, k);
    await chord(k, 'h');
    await frame.waitForTimeout(200);
    const home = await state(frame);
    assert.equal(home.tab, 'home', `${label}: existing Alt+H left Home`);
    if (patched) assert.deepEqual(home, expectedHomeShortcut, `${label}: existing Alt+H changed`);
    console.log(label, 'existing Alt+H:', JSON.stringify(home));

    if (patched) {
      await reset(frame, k);
      await k.press('Alt+Shift+j');
      assert.equal((await state(frame)).tab, 'home', `${label}: Alt+Shift+J was intercepted`);
      await reset(frame, k);
      await frame.evaluate(() => {
        const field = document.createElement('input');
        field.id = 'draw-shortcut-test-field';
        (document.querySelector('#header') || document.body).append(field);
        field.focus();
      });
      assert.equal((await state(frame)).focused, false, `${label}: test field did not take focus`);
      await chord(k, 'j');
      assert.equal((await state(frame)).tab, 'home', `${label}: intercepted Alt+J in a text field`);
      await frame.locator('#draw-shortcut-test-field').evaluate(el => el.remove());
      await reset(frame, k);
      const old = await frame.evaluate(() => {
        const { localStorage, Utils } = window.Common;
        const key = (localStorage.getKeysFilter()?.split(',')[0] || '') + 'settings-show-alt-hints';
        const value = Utils.InternalSettings.get(key);
        if (!value) throw Error('KeyTips were not enabled before the test');
        Utils.InternalSettings.set(key, false);
        return { key, value };
      });
      try {
        await chord(k, 'j');
        assert.equal((await state(frame)).tab, 'home', `${label}: ignored disabled KeyTips setting`);
      } finally {
        await frame.evaluate(({ key, value }) => window.Common.Utils.InternalSettings.set(key, value), old);
      }
      console.log(label, 'modifier, focus, and disabled-KeyTips guards: OK');
    }
    assert.deepEqual(await fs.readFile(file), await fs.readFile(path.join(templates, 'new.' + ext)), `${label}: test modified the fixture`);
    return home;
  } catch (error) {
    if (env?.errors.length) console.error(env.errors.slice(0, 12));
    throw error;
  } finally {
    if (env) await stop(env);
    await fs.rm(temp, { recursive: true, force: true });
  }
}

(async () => {
  for (const [ext, info] of Object.entries(editors)) {
    const expectedHome = await verify(baseline, false, ext, info);
    await verify(candidate, true, ext, info, expectedHome);
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
