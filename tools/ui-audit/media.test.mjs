import assert from 'node:assert/strict';
import test from 'node:test';
import {chromium, firefox, webkit} from 'playwright';
import {probeMedia} from './media.mjs';

// Application-state regression only. No hardware, permission prompts or real
// getUserMedia calls. A canvas supplies the track for attachment and retry.
async function fixture(page, fault) {
  await page.setContent('<button>Start</button><output>idle</output><video muted></video>');
  await page.evaluate(fault => {
    const status = document.querySelector('output');
    const video = document.querySelector('video');
    const button = document.querySelector('button');
    const tracks = [];
    let error = null;
    async function capture() {
      if (button.textContent === 'Start' && window.firstError) {
        throw new DOMException('Simulated request', window.firstError);
      }
      const stream = document.createElement('canvas').captureStream();
      tracks.push(...stream.getTracks());
      return stream;
    }
    button.onclick = async () => {
      const retry = button.textContent === 'Retry';
      status.value = 'requesting';
      try {
        const stream = await capture();
        const [track] = stream.getVideoTracks();
        track.onended = () => {
          video.srcObject = null;
          status.value = fault === 'wrong-state' ? 'live' : 'interrupted';
        };
        if (!retry || fault !== 'unattached') video.srcObject = stream;
        status.value = 'live';
      } catch (e) {
        error = e.name;
        status.value = fault === 'wrong-state' ? 'live' :
          e.name === 'NotAllowedError' ? 'denied' : 'missing';
      }
      button.textContent = 'Retry';
    };
    window.endSource = () => {
      const [track] = tracks;
      track.stop();
      track.dispatchEvent(new Event('ended'));
    };
    window.snapshot = () => ({
      error,
      live: tracks.filter(t => t.readyState === 'live').length,
      attached: video.srcObject?.getTracks().some(t => t.readyState === 'live') ?? false,
    });
  }, fault);
}

const adapter = {
  async start(page, scenario) {
    await page.evaluate(name => { window.firstError = name; },
      {denied: 'NotAllowedError', missing: 'NotFoundError', interrupted: null}[scenario]);
    await page.getByRole('button', {name: 'Start'}).click();
  },
  interrupt: page => page.evaluate(() => window.endSource()),
  retry: page => page.getByRole('button', {name: 'Retry'}).click(),
  async read(page) {
    const status = await page.locator('output').innerText();
    return {status, ...await page.evaluate(() => window.snapshot())};
  },
};

for (const engine of [chromium, firefox, webkit]) {
  test(engine.name() + ' simulated capture', async t => {
    const browser = await engine.launch();
    try {
      for (const scenario of ['denied', 'missing', 'interrupted']) {
        for (const fault of ['control', 'wrong-state', 'unattached']) {
          await t.test(scenario + ' ' + fault, async () => {
            const page = await browser.newPage();
            try {
              await fixture(page, fault);
              const signals = await probeMedia(page, scenario, adapter);
              const expected = fault === 'wrong-state' ? ['media-' + scenario] :
                fault === 'unattached' ? ['media-recovery'] : [];
              assert.deepEqual(signals, expected);
            } finally {
              await page.close();
            }
          });
        }
      }
    } finally {
      await browser.close();
    }
  });
}
