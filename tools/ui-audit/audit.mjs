import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import {route, matchesTarget} from './routing.mjs';
import axe from 'axe-core';
import { chromium, firefox, webkit } from 'playwright';

const run = promisify(execFile);
const lhci = fileURLToPath(new URL('node_modules/.bin/lhci', import.meta.url));
const chromePath = process.env.CHROME_PATH || (process.platform === 'darwin'
  ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : chromium.executablePath());
const widths = [375, 768, 1440];
const limit = 0.1;
const allowRootHash = process.env.UI_ROOT_HASH === '1';
const readyText = process.env.UI_READY_TEXT;

async function inspect(browser, url, exercise) {
  const results = [];
  for (const width of widths) {
    const page = await browser.newPage({ viewport: {width, height: 900} });
    try {
      const response = await page.goto(url);
      if (readyText && !exercise) {
        await page.getByText(readyText, {exact:true}).first().waitFor({state:'visible', timeout:15000});
      }
      if (!response?.ok() || !matchesTarget(page.url(), url, allowRootHash)) throw Error('Expected the exact URL and a successful response');
      await page.evaluate(() => document.fonts.ready);
      await page.addScriptTag({ content: axe.source });
      const result = await page.evaluate(async () => {
        const { violations, incomplete } = await window.axe.run();
        return {
          overflow: document.documentElement.scrollWidth > innerWidth + 1,
          violations: violations.map(v => v.id),
          manual: incomplete.map(v => v.id),
        };
      });
      if (exercise) await exercise(page, result);
      results.push({width, ...result});
    } finally {
      await page.close();
    }
  }
  return results;
}

// LHCI writes reports to cwd. Isolate each target and never upload them.
async function measure(url, runs) {
  const cwd = await mkdtemp(join(tmpdir(), 'ui-audit-'));
  try {
    const config = {ci: {
      collect: {url: [url], chromePath, numberOfRuns: runs, settings: {onlyCategories: ['performance']}},
      assert: {assertions: {'cumulative-layout-shift': ['error', {maxNumericValue: limit, aggregationMethod: 'median'}]}},
    }};
    await writeFile(join(cwd, 'lighthouserc.json'), JSON.stringify(config));
    await run(lhci, ['collect'], {cwd});
    const dir = join(cwd, '.lighthouseci');
    const values = [];
    const lcpMs = [];
    for (const name of await readdir(dir)) {
      if (!/^lhr-.*\.json$/.test(name)) continue;
      const report = JSON.parse(await readFile(join(dir, name), 'utf8'));
      assert(matchesTarget(report.finalDisplayedUrl || report.finalUrl, url, allowRootHash), 'Unexpected Lighthouse destination');
      const value = report.audits['cumulative-layout-shift'].numericValue;
      assert(Number.isFinite(value));
      values.push(value);
      const lcp = report.audits['largest-contentful-paint'].numericValue;
      assert(Number.isFinite(lcp) && lcp > 0);
      lcpMs.push(lcp);
    }
    assert.equal(values.length, runs);
    const failed = values.sort((a,b) => a-b)[Math.floor(runs/2)] > limit;
    try {
      await run(lhci, ['assert'], {cwd});
      assert(!failed, 'LHCI missed a layout shift');
    } catch (error) {
      if (!failed || error.code !== 1 || !/cumulative-layout-shift/.test(error.stdout + error.stderr)) throw error;
    }
    return {cls: {values, failed}, lcpMs};
  } finally {
    await rm(cwd, {recursive:true, force:true});
  }
}

async function audit(browser, url, exercise) {
  const screens = await inspect(browser, url, exercise);
  console.log(JSON.stringify({url, screens}));
  const {cls, lcpMs} = await measure(url, exercise ? 1 : 3);
  const guidance = route(screens, cls);
  console.log(JSON.stringify({url, cls, lcpMs, guidance}));
  return {screens, cls, guidance};
}

async function selfTest(browser) {
  const {fixture, exercise} = await import('./fixture.mjs');
  const server = createServer((req, res) => {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.end(fixture(req.url === '/broken'));
  });
  server.listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    for (const broken of [false, true]) {
      const url = 'http://127.0.0.1:' + server.address().port + (broken ? '/broken' : '/control');
      const {screens, cls, guidance} = await audit(browser, url, exercise);
      assert.deepEqual(guidance.map(g => g.skill), broken
        ? ['frontend-report-triage', 'a11y-contract-testing', 'core-web-vitals-performance-contracts']
        : []);
      for (const screen of screens) {
        assert.equal(screen.overflow, broken);
        assert.equal(screen.stale, broken);
        if (broken) assert(screen.violations.includes('button-name'));
        else assert.deepEqual(screen.violations, []);
      }
      assert.equal(cls.failed, broken);
    }
  } finally {
    server.close();
  }
}

const target = process.argv[2];
if (target === '--self-test') {
  const browser = await chromium.launch({executablePath: chromePath});
  try { await selfTest(browser); } finally { await browser.close(); }
} else {
  const url = new URL(target);
  assert(url.protocol === 'http:' && ['localhost','127.0.0.1'].includes(url.hostname)
    && !url.username && !url.password && !url.search && !url.hash, 'Use a local, public test page without credentials or query parameters');
  const screens = [];
  const engines = {chromium, firefox, webkit};
  for (const engine of new Set((process.env.UI_BROWSERS || 'chromium').split(','))) {
    assert(Object.hasOwn(engines, engine), 'Unexpected browser');
    const browser = await engines[engine].launch();
    try {
      for (const screen of await inspect(browser, url.href)) screens.push({engine, ...screen});
    } finally { await browser.close(); }
  }
  console.log(JSON.stringify({url: url.href, screens}));
  const {cls, lcpMs} = await measure(url.href, 3);
  console.log(JSON.stringify({url: url.href, cls, lcpMs, guidance: route(screens, cls)}));
  if (cls.failed || screens.some(s => s.overflow || s.violations.length)) process.exitCode = 1;
}
