// Opt in only on disposable fixtures. Action adapters must wait for the
// corresponding UI update. Throw on setup failures instead of scoring a pass.
import assert from 'node:assert/strict';

// For an Escape-dismissible modal with a stable, reachable opener.
export async function probeDialog(page, {opener, dialog, tabSteps, settle = async () => {}}) {
  assert(Number.isInteger(tabSteps) && tabSteps > 0);
  await opener.press('Enter');
  await settle('open');
  await dialog.waitFor({state: 'visible'});
  const containsFocus = () => dialog.evaluate(el => el.contains(el.ownerDocument.activeElement));
  const signals = [];
  let escaped = !await containsFocus();
  for (const key of ['Tab', 'Shift+Tab']) {
    for (let i = 0; i < tabSteps && !escaped; i++) {
      await page.keyboard.press(key);
      escaped = !await containsFocus();
    }
  }
  if (escaped) signals.push('dialog-focus');
  await page.keyboard.press('Escape');
  await settle('close');
  if (await dialog.isVisible()) signals.push('dialog-escape');
  else if (!await opener.evaluate(el => el === el.ownerDocument.activeElement)) signals.push('dialog-restore');
  return signals;
}

// startBoth holds both requests. Finish the newest one first and prove it
// rendered before releasing the older one.
export async function probeRace({startBoth, finishNewest, finishOldest, read, expected}) {
  await startBoth();
  await finishNewest();
  assert.equal(await read(), expected, 'New result never appeared');
  await finishOldest();
  return (await read()) === expected ? [] : ['stale-response'];
}

// Count requests at the transport, including attempts while already pending.
export async function probeRetry({submitTwice, reject, retry, succeed, requests, busy, error, saved}) {
  const signals = [];
  await submitTwice();
  assert(await requests() > 0, 'No submission');
  const loading = await busy();
  await reject();
  const attempts = await requests();
  if (attempts > 1) signals.push('duplicate-submit');
  if (!loading || await busy() || !await error()) signals.push('error-loading');
  if (!await retry()) return [...signals, 'retry-recovery'];
  await succeed();
  const retries = (await requests()) - attempts;
  if (retries > 1 && attempts === 1) signals.push('duplicate-submit');
  if (retries < 1 || await busy() || await error() || !await saved()) signals.push('retry-recovery');
  return signals;
}

// Use a scalar visible value and an independently forced failed write.
export async function probeRollback({read, edit, reject, optimistic}) {
  const baseline = await read();
  assert.notEqual(baseline, optimistic);
  await edit();
  assert.equal(await read(), optimistic, 'Pending change never appeared');
  await reject();
  return (await read()) === baseline ? [] : ['optimistic-rollback'];
}
