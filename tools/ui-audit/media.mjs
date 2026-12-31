// Only call with a disposable page and an explicit test adapter. Its actions
// must await application settlement, and never fall through to a real device.
// start(page, scenario) injects the first request outcome. interrupt(page)
// ends an acquired source. retry(page) supplies a working source. read(page)
// returns visible status, the injected exception name (or null), the count
// of live owned tracks and whether the current live stream is attached.
export async function probeMedia(page, scenario, adapter) {
  const errors = {denied: 'NotAllowedError', missing: 'NotFoundError', interrupted: null};
  if (!Object.hasOwn(errors, scenario)) throw new Error('Unknown media scenario');
  const {start, interrupt, retry, read} = adapter;
  await start(page, scenario);
  if (scenario === 'interrupted') {
    const initial = await read(page);
    if (!initial.attached || initial.live !== 1 || initial.status !== 'live') {
      throw new Error('Interruption requires a live single-track session');
    }
    await interrupt(page);
  }
  const failed = await read(page);
  if (failed.error !== errors[scenario]) throw new Error('Unexpected capture outcome');
  const signals = [];
  if (failed.status !== scenario || failed.attached || failed.live !== 0) {
    signals.push('media-' + scenario);
  }
  await retry(page);
  const recovered = await read(page);
  if (recovered.status !== 'live' || !recovered.attached || recovered.live !== 1) {
    signals.push('media-recovery');
  }
  return signals;
}
