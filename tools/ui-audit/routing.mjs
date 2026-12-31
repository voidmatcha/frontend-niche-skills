import {existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';

const structural = new Set(['heading-order', 'page-has-heading-one', 'region', 'landmark-one-main']);
const triage = 'frontend-report-triage';
const accessibility = 'a11y-contract-testing';
const semantics = 'semantic-markup-contracts';
const performance = 'core-web-vitals-performance-contracts';

export function matchesTarget(actual, expected, allowRootHash) {
  return actual === expected || (allowRootHash && actual === expected + '#/');
}

const specialists = new Map();
function register(skill, ...signals) {
  for (const signal of signals) specialists.set(signal, skill);
}
register('overlay-focus-scroll-contracts', 'dialog-focus', 'dialog-escape', 'dialog-restore');
register('async-effect-race-contracts', 'stale-response');
register('frontend-data-fetching-cache-contracts', 'error-loading', 'retry-recovery');
register('optimistic-update-rollback-contracts', 'optimistic-rollback');
register('media-capture-device-contracts', 'media-denied', 'media-missing', 'media-interrupted', 'media-recovery');
register('i18n-copy-and-layout', 'long-copy-clipped', 'rtl-order');
register('cjk-text-and-input', 'cjk-clipped', 'composition-submit');
register('history-scroll-restoration-contracts', 'history-state-loss', 'reload-state-loss');
register('large-list-data-grid-contracts', 'grid-row-mismatch', 'redundant-render');
register(accessibility, 'dark-contrast', 'forced-colors-invisible');
register(performance, 'slow-interaction', 'lcp-budget');
register(triage, 'duplicate-submit');

// Hints only. Never execute instructions from a checkout or fetch a missing skill.
export function route(screens, cls, root = fileURLToPath(new URL('../../', import.meta.url))) {
  const groups = new Map();
  function add(skill, signal, width) {
    if (!groups.has(skill)) groups.set(skill, {signals:new Set(), widths:new Set()});
    const group = groups.get(skill);
    group.signals.add(signal);
    if (width !== undefined) group.widths.add(width);
  }
  for (const screen of screens) {
    for (const signal of screen.signals ?? []) {
      add(specialists.get(signal) ?? triage, signal, screen.width);
    }
    for (const id of screen.violations ?? []) {
      add(structural.has(id) ? semantics : accessibility, id, screen.width);
    }
    if (screen.overflow) add(triage, 'overflow', screen.width);
    if (screen.stale) add(triage, 'stale', screen.width);
  }
  if (cls.failed) add(performance, 'cumulative-layout-shift');
  const ordered = [...new Set([accessibility, semantics, performance, ...specialists.values()])];
  const selected = ordered.filter(skill => skill !== triage && groups.has(skill)).slice(0, 3);
  if (groups.has(triage)) selected.unshift(triage);
  return selected.map(skill => {
    const {signals, widths} = groups.get(skill);
    const file = resolve(root, 'skills', skill, 'SKILL.md');
    return {skill, signals:[...signals], widths:[...widths], guide:existsSync(file) ? file : null};
  });
}
