import assert from 'node:assert/strict';
import {test} from 'node:test';
import {chromium, firefox, webkit} from 'playwright';
import {compositionSignals, copySignals, gridReport, restorationSignals, themeReport} from './presentation.mjs';

function fixture(broken) {
  return `<!doctype html><meta charset="utf-8"><style>
    p { width:140px; overflow:hidden; overflow-wrap:anywhere; }
    ${broken ? 'p { white-space:nowrap }' : ''}
    header { display:flex; direction:${broken ? 'ltr' : 'rtl'} }
    @media (prefers-color-scheme:dark), (forced-colors:active) {
      strong { forced-color-adjust:none; color:${broken ? 'black' : 'white'}; background:black }
    }
    section { height:100px; overflow:auto }
    article { height:3000px }
    </style>
    <p lang="de">Kraftfahrzeughaftpflichtversicherung</p>
    <p lang="ko">필터를 적용한 결과를 모두 다운로드합니다. 완료 후 파일을 확인하세요.</p>
    <header dir="rtl"><span>أول</span><span>آخر</span></header>
    <strong>Save</strong>
    <input><output>0</output>
    <button>Last row</button><div role="grid" aria-rowcount="10000"></div>
    <select><option>All</option><option>Failed</option></select>
    <section><article>Results</article></section>
    <script>
      const broken = ${broken};
      const count = document.querySelector('output');
      document.querySelector('input').onkeydown = event => {
        if (event.key === 'Enter' && (broken || !event.isComposing)) count.value = +count.value + 1;
      };
      const data = Array.from({length:10000}, (_, i) => 'Item ' + (i + 1));
      const grid = document.querySelector('[role=grid]');
      let renders = 0;
      function render(end) {
        renders++;
        grid.dataset.renders = renders;
        grid.replaceChildren(...data.slice(end - 10, end).map(value => {
          const row = document.createElement('div');
          row.setAttribute('role','row');
          row.textContent = value;
          return row;
        }));
      }
      render(10);
      document.querySelector('button').onclick = () => {
        if (broken) {
          render(9999);
          const start = performance.now();
          while (performance.now() - start < 320) {}
        }
        render(broken ? 9999 : 10000);
      };
      const filter = document.querySelector('select');
      const panel = document.querySelector('section');
      function restore(state) {
        filter.value = state?.filter || 'All';
        panel.scrollTop = state?.scroll || 0;
      }
      restore(JSON.parse(sessionStorage.getItem('view')));
      window.onpopstate = event => {
        restore(broken ? null : event.state);
        document.body.dataset.returned = 'true';
      };
      window.save = () => {
        const state = {filter:filter.value, scroll:panel.scrollTop};
        history.replaceState(state, '');
        if (!broken) sessionStorage.setItem('view', JSON.stringify(state));
      };
    </script>`;
}

for (const engine of [chromium, firefox, webkit]) {
  test(engine.name() + ' presentation', async t => {
    const browser = await engine.launch();
    t.after(() => browser.close());
    for (const broken of [false, true]) {
      const page = await browser.newPage({viewport:{width:375, height:900}});
      page.setDefaultTimeout(5000);
      await page.route('http://localhost/**', route => route.fulfill({
        contentType:'text/html; charset=utf-8', body:fixture(broken),
      }));
      await page.goto('http://localhost/');
      const check = (actual, expected) => assert.deepEqual(actual, broken ? expected : []);
      const name = broken ? 'fault' : 'control';
      await t.test(name + ' localization', async () => {
        check(await copySignals({
          german:page.locator('[lang=de]'), cjk:page.locator('[lang=ko]'),
          rtlFirst:page.locator('span').first(), rtlLast:page.locator('span').last(),
        }), ['long-copy-clipped', 'cjk-clipped', 'rtl-order']);
      });
      await t.test(name + ' composition', async () => {
        check(await compositionSignals(page.locator('input'),
          async () => Number(await page.locator('output').textContent())), ['composition-submit']);
      });
      await t.test(name + ' grid', async t => {
        const result = await gridReport({
          button:page.locator('button'), expectedRow:'Item 10000', renderBudget:1, clickBudgetMs:250,
          readGrid:() => page.locator('[role=grid]').evaluate(grid => ({
            row:grid.lastElementChild.textContent, renders:Number(grid.dataset.renders),
          })),
        });
        t.diagnostic(JSON.stringify(result));
        const expected = ['grid-row-mismatch', 'redundant-render'];
        if (broken && engine === chromium) assert(result.clickMs > 250);
        if (result.clickMs !== null) expected.push('slow-interaction');
        check(result.signals, expected);
      });
      for (const mode of ['history', 'reload']) {
        await t.test(name + ' ' + mode, async () => {
          await page.locator('select').selectOption('Failed');
          await page.locator('section').evaluate(el => { el.scrollTop = 720; window.save(); });
          check(await restorationSignals({
            mode,
            readState:() => page.evaluate(() => ({
              filter:document.querySelector('select').value,
              scroll:document.querySelector('section').scrollTop,
            })),
            navigate:async () => {
              if (mode === 'reload') return page.reload();
              await page.evaluate(() => { history.pushState(null, '', '#detail'); restore(null); });
              await page.goBack();
              await page.waitForSelector('body[data-returned]');
            },
          }), [mode + '-state-loss']);
        });
      }
      await t.test(name + ' themes', async t => {
        const {signals, manual} = await themeReport(page, page.locator('strong'));
        if (manual.length) t.diagnostic('Manual: ' + manual.join(', '));
        if (engine === chromium) assert.deepEqual(manual, []);
        check(signals, ['dark-contrast', 'forced-colors-invisible'].filter(s => !manual.includes(s)));
      });
      await page.close();
    }
  });
}
