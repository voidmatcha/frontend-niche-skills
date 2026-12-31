import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium, firefox, webkit} from 'playwright';
import {probeDialog, probeRace, probeRetry, probeRollback} from './interactions.mjs';

function fixture(fault) {
  return `<!doctype html><button id="openModal">Open</button>
    <div role="dialog" aria-modal="true" hidden><input aria-label="First"><input aria-label="Last"></div>
    <input id="outside" aria-label="Outside">
    <button id="old">Old</button><button id="latest">New</button><output>Initial</output>
    <button id="save">Save</button><button id="again" hidden>Retry</button>
    <span id="loading" hidden>Saving</span><span id="saved" hidden>Saved</span>
    <button id="edit">Edit</button><p>Original</p>
    <script>
    const fault = ${JSON.stringify(fault)};
    const el = s => document.querySelector(s);
    const dialog = el('[role=dialog]');
    const [first, last] = dialog.children;
    el('#openModal').onclick = () => {
      dialog.hidden = false;
      first.focus();
    };
    document.onkeydown = event => {
      if (dialog.hidden) return;
      if (event.key === 'Tab' && fault !== 'dialog-focus') {
        if (document.activeElement === (event.shiftKey ? first : last)) {
          event.preventDefault();
          (event.shiftKey ? last : first).focus();
        }
      }
      if (event.key === 'Escape' && fault !== 'dialog-escape') {
        dialog.hidden = true;
        el(fault === 'dialog-restore' ? '#outside' : '#openModal').focus();
      }
    };
    window.started = window.finished = 0;
    async function request(path, apply, fail, method = 'GET') {
      window.started++;
      try {
        const response = await fetch(path, {method});
        if (!response.ok) throw Error();
        apply(await response.text());
      } catch {
        fail();
      } finally {
        window.finished++;
      }
    }
    let generation = 0;
    for (const id of ['old','latest']) el('#' + id).onclick = () => {
      const mine = ++generation;
      request('/' + id, value => {
        if (fault === 'stale-response' || generation === mine) el('output').textContent = value;
      }, () => el('output').textContent = 'Failed');
    };
    const loading = el('#loading'), again = el('#again');
    el('#save').onclick = again.onclick = () => {
      if (!loading.hidden && again.hidden && fault !== 'duplicate-submit') return;
      loading.hidden = false;
      again.hidden = true;
      request('/save', () => {
        loading.hidden = true;
        el('#saved').hidden = fault === 'retry-recovery';
      }, () => {
        loading.hidden = fault !== 'error-loading';
        again.hidden = false;
      }, 'POST');
    };
    el('#edit').onclick = () => {
      el('p').textContent = 'Pending';
      request('/edit', () => el('p').textContent = 'Committed', () => {
        if (fault !== 'optimistic-rollback') el('p').textContent = 'Original';
      }, 'POST');
    };
    </script>`;
}

// Intercept every request, including the document. No application server or
// remote service is involved. Wait for both transport and UI acknowledgments.
async function run(page, fault, probe) {
  const pending = [];
  let count = 0;
  await page.route('**/*', route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/') return route.fulfill({contentType: 'text/html', body: fixture(fault)});
    if (route.request().resourceType() !== 'fetch') return route.abort();
    count++;
    pending.push({path, route});
  });
  await page.goto('http://fixture.invalid/');
  const select = selector => page.locator(selector);
  const press = selector => select(selector).press('Enter');
  async function sent() {
    const started = await page.evaluate(() => window.started);
    await assertEventually(() => count === started);
  }
  async function finish(path, body) {
    const matches = pending.filter(item => item.path === path);
    assert(matches.length, 'No pending request for ' + path);
    for (const item of matches) {
      pending.splice(pending.indexOf(item), 1);
      if (body === null) await item.route.abort('failed');
      else await item.route.fulfill({body});
    }
    await page.waitForFunction(n => window.finished === n, count - pending.length);
  }
  switch (probe) {
    case probeDialog:
      return probe(page, {opener: select('#openModal'), dialog: page.getByRole('dialog'), tabSteps: 2});
    case probeRace:
      return probe({
        startBoth: async () => { await press('#old'); await press('#latest'); await sent(); },
        finishNewest: () => finish('/latest', 'Newest'),
        finishOldest: () => finish('/old', 'Older'),
        read: () => select('output').innerText(), expected: 'Newest',
      });
    case probeRetry:
      return probe({
        submitTwice: async () => { await press('#save'); await press('#save'); await sent(); },
        reject: () => finish('/save', null),
        retry: async () => {
          if (!await select('#again').isVisible()) return false;
          await press('#again');
          await sent();
          return pending.length > 0;
        },
        succeed: () => finish('/save', 'Done'),
        requests: () => count, busy: () => select('#loading').isVisible(),
        error: () => select('#again').isVisible(), saved: () => select('#saved').isVisible(),
      });
    case probeRollback:
      return probe({
        read: () => select('p').innerText(), optimistic: 'Pending',
        edit: async () => { await press('#edit'); await sent(); },
        reject: () => finish('/edit', null),
      });
  }
}

async function assertEventually(check) {
  const deadline = Date.now() + 5000;
  while (!check()) {
    assert(Date.now() < deadline, 'Request did not reach the mock transport');
    await new Promise(resolve => setTimeout(resolve, 10));
  }
}

for (const engine of [chromium, firefox, webkit]) {
  test(engine.name() + ' controlled interactions', async t => {
    const browser = await engine.launch();
    t.after(() => browser.close());
    for (const [probe, faults] of [
      [probeDialog, ['dialog-focus', 'dialog-escape', 'dialog-restore']],
      [probeRace, ['stale-response']],
      [probeRetry, ['error-loading', 'retry-recovery', 'duplicate-submit']],
      [probeRollback, ['optimistic-rollback']],
    ]) {
      for (const fault of [null, ...faults]) {
        await t.test(probe.name + ' ' + (fault || 'control'), async tc => {
          const page = await browser.newPage();
          tc.after(() => page.close());
          page.setDefaultTimeout(5000);
          assert.deepEqual(await run(page, fault, probe), fault ? [fault] : []);
        });
      }
    }
  });
}
