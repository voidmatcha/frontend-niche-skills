export function fixture(broken) {
  return `<!doctype html><html lang="en"><meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1"><title>Runs</title>
  <style>main{min-height:65vh; background:#eee; overflow-wrap:anywhere}
  #banner{height:${broken ? 0 : 220}px} p{white-space:${broken ? 'nowrap' : 'normal'}}</style>
  <main><div id="banner"></div><section><h1>Runs</h1>
  <button id="filter" ${broken ? '' : 'aria-label="Toggle failed runs"'}><span aria-hidden="true">↻</span></button>
  <p>${'LongTaskName'.repeat(25)} — 9,999,999,999</p></section></main>
  <script>
    const row = document.querySelector('p');
    row.hidden = sessionStorage.getItem('filtered') === 'true';
    document.querySelector('#filter').onclick = () => {
      row.hidden = !row.hidden;
      ${broken ? '' : "sessionStorage.setItem('filtered', String(row.hidden));"}
    };
    setTimeout(() => document.querySelector('#banner').style.height = '220px', 700);
  </script></html>`;
}

export async function exercise(page, result) {
  const row = page.locator('p');
  await page.locator('button').press('Enter');
  if (await row.isVisible()) throw Error('Filter did not hide the row');
  await page.reload();
  result.stale = await row.isVisible();
  if (!result.stale) {
    await page.locator('button').press('Enter');
    await page.reload();
    result.stale = !await row.isVisible();
  }
}
