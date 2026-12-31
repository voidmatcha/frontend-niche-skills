import test from 'node:test';
import assert from 'node:assert/strict';
import { route, matchesTarget } from './routing.mjs';

const root = 'http://127.0.0.1:18322/';
const names = (screens, failed = false) => route(screens, {failed}).map(r => r.skill);
const screen = (violations = [], extras = {}) => ({width:375, violations, ...extras});
test('healthy and incomplete-only signals do not become failures', () => {
  assert.deepEqual(names([screen([], {manual:['color-contrast']})]), []);
});
test('accessible names and structural findings remain distinct across widths', () => {
  const result = route([screen(['button-name','region']), {...screen(['label']),width:768}], {failed:false});
  assert.deepEqual(result.map(r => r.skill), ['a11y-contract-testing','semantic-markup-contracts']);
  assert.deepEqual(result[0].widths, [375,768]);
});
test('CLS alone routes to performance', () => {
  assert.deepEqual(names([screen()],true), ['core-web-vitals-performance-contracts']);
});
test('overflow and stale state alone do not imply a specific cause', () => {
  assert.deepEqual(names([screen([], {overflow:true,stale:true})]), ['frontend-report-triage']);
});
test('mixed reports preserve unresolved symptoms and limit follow-ups', () => {
  const r = route([screen(['heading-order','label'], {overflow:true,stale:true})],{failed:true});
  assert.equal(r.length, 4);
  assert.deepEqual(r[0].signals, ['overflow','stale']);
});
test('only an explicit root hash alias is accepted', () => {
  assert(matchesTarget(root, root, false));
  assert(!matchesTarget(root+'#/',root,false));
  assert(matchesTarget(root+'#/',root,true));
  for (const path of ['#/login','?secret=1','elsewhere','../other']) assert(!matchesTarget(root+path,root,true));
  assert(!matchesTarget('http://localhost:18322/#/',root,true));
});
test('missing pack preserves findings without claiming a local guide', () => {
  const [hint] = route([screen(['label'])], {failed:false}, '/nonexistent/pack');
  assert.equal(hint.guide, null);
  assert.deepEqual(hint.signals, ['label']);
});

for (const [skill, signals] of [
  ['overlay-focus-scroll-contracts', ['dialog-focus','dialog-escape','dialog-restore']],
  ['async-effect-race-contracts', ['stale-response']],
  ['frontend-data-fetching-cache-contracts', ['error-loading','retry-recovery']],
  ['optimistic-update-rollback-contracts', ['optimistic-rollback']],
  ['media-capture-device-contracts', ['media-denied','media-missing','media-interrupted','media-recovery']],
  ['i18n-copy-and-layout', ['long-copy-clipped','rtl-order']],
  ['cjk-text-and-input', ['cjk-clipped','composition-submit']],
  ['history-scroll-restoration-contracts', ['history-state-loss','reload-state-loss']],
  ['large-list-data-grid-contracts', ['grid-row-mismatch','redundant-render']],
  ['a11y-contract-testing', ['dark-contrast','forced-colors-invisible']],
  ['core-web-vitals-performance-contracts', ['slow-interaction','lcp-budget']],
  ['frontend-report-triage', ['duplicate-submit','unknown']],
]) {
  test('controlled evidence for ' + skill, () => {
    const hints = route([{signals}], {failed:false});
    assert.deepEqual(hints.map(h => h.skill), [skill]);
    assert(hints[0].guide);
    assert.deepEqual(hints[0].signals, signals);
  });
}
test('mixed evidence keeps three follow-ups and preserves the raw observations', () => {
  const signals = ['dialog-focus','stale-response','media-missing','cjk-clipped'];
  assert.equal(route([{signals}], {failed:false}).length, 3);
  assert.equal(signals.length, 4);
});
