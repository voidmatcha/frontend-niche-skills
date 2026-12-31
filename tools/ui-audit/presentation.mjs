// Explicit test adapters for disposable contexts. Never run these on URL intake.
export async function copySignals({german, cjk, rtlFirst, rtlLast}) {
  const signals = [];
  for (const [element, signal] of [[german, 'long-copy-clipped'], [cjk, 'cjk-clipped']]) {
    if (await element.evaluate(el => el.scrollWidth > el.clientWidth + 1 ||
      el.scrollHeight > el.clientHeight + 1)) signals.push(signal);
  }
  const [first, last] = await Promise.all([rtlFirst.boundingBox(), rtlLast.boundingBox()]);
  if (!first || !last) throw Error('Expected two visible RTL items');
  if (first.x <= last.x) signals.push('rtl-order');
  return signals;
}

// Synthetic Enter during pre-edit, followed by an explicit commit and submit.
// This checks event handling only. Test actual keyboards separately.
export async function compositionSignals(input, submissionCount) {
  await input.focus();
  const before = await submissionCount();
  await input.evaluate(el => {
    el.dispatchEvent(new CompositionEvent('compositionstart', {bubbles:true}));
    el.value = '하';
    el.dispatchEvent(new InputEvent('input', {data:'하', bubbles:true, isComposing:true}));
    el.dispatchEvent(new KeyboardEvent('keydown', {
      key:'Enter', bubbles:true, cancelable:true, isComposing:true,
    }));
  });
  const during = await submissionCount();
  await input.evaluate(el => {
    el.value = '한';
    el.dispatchEvent(new CompositionEvent('compositionend', {data:'한', bubbles:true}));
    el.dispatchEvent(new InputEvent('input', {data:'한', bubbles:true}));
  });
  await input.press('Enter');
  if (await submissionCount() !== during + 1) throw Error('Committed Enter did not submit once');
  return during === before ? [] : ['composition-submit'];
}

// For opaque labels with an explicit background. This only detects identical
// colors, not all contrast defects. Return manual when emulation is unavailable.
export async function themeReport(page, label) {
  const signals = [], manual = [];
  for (const [media, query, signal] of [
    [{colorScheme:'dark', forcedColors:'none'}, '(prefers-color-scheme: dark)', 'dark-contrast'],
    [{colorScheme:'light', forcedColors:'active'}, '(forced-colors: active)', 'forced-colors-invisible'],
  ]) {
    await page.emulateMedia(media);
    if (!await page.evaluate(q => matchMedia(q).matches, query)) {
      manual.push(signal);
    } else if (await label.evaluate(el => {
      const style = getComputedStyle(el);
      return style.color === style.backgroundColor;
    })) signals.push(signal);
  }
  return {signals, manual};
}

// Target a single, instrumented button in a fresh page. A missing event entry
// stays null. Click duration is one laboratory sample, never field INP.
export async function gridReport({button, readGrid, expectedRow, renderBudget, clickBudgetMs}) {
  const before = await readGrid();
  const timing = await button.evaluateHandle(el => {
    if (!globalThis.PerformanceObserver?.supportedEntryTypes.includes('event')) return null;
    const sample = {ms:null};
    sample.observer = new PerformanceObserver(list => {
      const click = list.getEntries().find(e => e.name === 'click' && e.target === el);
      if (click) sample.ms = click.duration;
    });
    sample.observer.observe({type:'event', durationThreshold:16});
    return sample;
  });
  try {
    await button.click();
    const after = await readGrid();
    const renders = after.renders - before.renders;
    const clickMs = await timing.evaluate(async sample => {
      if (!sample) return null;
      for (let i = 0; i < 30 && sample.ms === null; i++)
        await new Promise(resolve => setTimeout(resolve, 10));
      return sample.ms;
    });
    const signals = [];
    if (after.row !== expectedRow) signals.push('grid-row-mismatch');
    if (renders > renderBudget) signals.push('redundant-render');
    if (clickMs !== null && clickMs > clickBudgetMs) signals.push('slow-interaction');
    return {signals, renders, clickMs};
  } finally {
    await timing.evaluate(sample => sample?.observer.disconnect()).finally(() => timing.dispose());
  }
}

// Call after setting a non-default filter and scroll. Each adapter should wait
// for its view to settle before returning. Test back and reload independently.
export async function restorationSignals({mode, readState, navigate}) {
  if (!['history', 'reload'].includes(mode)) throw Error('Unknown navigation mode');
  const before = await readState();
  if (!before.filter || !Number.isFinite(before.scroll) || before.scroll <= 0) throw Error('Expected filtered and scrolled state');
  await navigate();
  const after = await readState();
  return before.filter !== after.filter || !Number.isFinite(after.scroll) || Math.abs(before.scroll - after.scroll) > 1
    ? [mode + '-state-loss'] : [];
}
