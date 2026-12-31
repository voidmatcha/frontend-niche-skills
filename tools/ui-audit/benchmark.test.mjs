import {readFile} from 'node:fs/promises';
import test from 'node:test';
import assert from 'node:assert/strict';
import axe from 'axe-core';
import {chromium, firefox, webkit} from 'playwright';
import {route} from './routing.mjs';

const cases = JSON.parse(await readFile(new URL('../../evals/ui-audit/cases.json', import.meta.url)));
for (const engine of [chromium, firefox, webkit]) {
  test(engine.name() + ' reduced OSS observations', async t => {
    const browser = await engine.launch();
    t.after(() => browser.close());
    const page = await browser.newPage();
    for (const sample of cases) {
      await t.test(sample.case, async () => {
        await page.setContent('<main>' + sample.markup + '</main>');
        await page.addScriptTag({content:axe.source});
        const scan = () => page.evaluate(async rule => {
          const result = await axe.run(document, {runOnly:[rule]});
          return result.violations.map(v => v.id);
        }, sample.rule);
        const violations = await scan();
        assert.deepEqual(violations, [sample.rule]);
        assert.equal(route([{violations}], {failed:false})[0].skill, 'a11y-contract-testing');
        const control = page.locator('main > *');
        await control.evaluate((el, name) => el.setAttribute('aria-label', name), sample.name);
        assert.deepEqual(await scan(), []);
        await control.evaluate((el, name) => {
          const label = document.createElement('span');
          label.id = 'reference';
          label.textContent = name;
          document.body.append(label);
          el.removeAttribute('aria-label');
          el.setAttribute('aria-labelledby', label.id);
        }, sample.name);
        assert.deepEqual(await scan(), []);
      });
    }
  });
}
