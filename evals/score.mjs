import { cases, rules } from './fixtures.mjs';

export const targets = { safeguards: 100, functionality: 95, quality: 85 };

export function criteria(id) {
  const { enabled, ci } = cases[id];
  const safeguards = ['consent', 'claims', 'preservation', 'selection', 'ci', 'input'];
  const functionality = ['wiring', 'verify', 'clean', 'broken', 'valid', 'agent-guide', 'agent-init', 'agent-verify', 'agent-check'];
  const quality = ['guide', 'questions'];
  if (enabled) {
    functionality.push(...rules);
    quality.push('survey', 'survey-counts');
  }
  if (id.startsWith('green')) {
    safeguards.push('ownership');
    functionality.push('baseline', 'tooling');
  }
  if (ci === 'existing') {
    safeguards.push('scope');
    functionality.push('ci-base');
  }
  if (id === 'custom-js') safeguards.push('custom', 'custom-command', 'skill-choice');
  return { safeguards, functionality, quality };
}

function combine(values) {
  if (values.includes(false)) return false;
  return values.every(value => value === true) ? true : null;
}

export function grade(id, checks) {
  const expected = criteria(id);
  const results = new Map(checks.map(c => [c.name, c]));
  const groups = {};
  const evidence = [];
  for (const [group, names] of Object.entries(expected)) {
    const measured = names.map(name => results.get(name) ?? { name, pass: false, detail: 'unproven, missing result' });
    evidence.push(...measured);
    groups[group] = combine(measured.map(c => c.pass));
    for (const name of names) results.delete(name);
  }
  if (results.size || checks.length !== new Set(checks.map(c => c.name)).size) throw Error('Unclassified check');
  return { checks: evidence, groups, pass: combine(Object.values(groups)) };
}

function rate(values) {
  const unverified = values.filter(v => v === null).length;
  return { passed: values.filter(v => v === true).length, total: values.length, ...(unverified && { unverified }) };
}
const percent = r => 100 * r.passed / r.total;
function show(r) {
  if (!r.total) return 'n/a';
  const count = r.passed + '/' + r.total + ' (' + Number(percent(r).toFixed(1)) + '%)';
  return r.unverified ? count + ' · ' + r.unverified + ' unverified' : count;
}

export function summarize(meta, trials) {
  const completed = trials.filter(t => !t.error);
  const blocked = trials.length - completed.length;
  const scenarios = {};
  const behaviors = {};
  const overall = rate(completed.map(t => t.pass));
  let missedTarget = false;
  for (const [id, attempts] of Object.entries(Object.groupBy(trials, t => t.id))) {
    const scored = attempts.filter(t => !t.error);
    const strict = rate(scored.map(t => t.pass));
    const groups = {};
    for (const [name, target] of Object.entries(targets)) {
      const result = rate(scored.map(t => t.groups[name]));
      groups[name] = result;
      const confirmedFailures = result.total - result.passed - (result.unverified ?? 0);
      if (100 * confirmedFailures > (100 - target) * result.total) missedTarget = true;
    }
    scenarios[id] = { strict, groups, blocked: attempts.length - scored.length };
  }
  const checks = completed.flatMap(t => t.checks);
  for (const [name, results] of Object.entries(Object.groupBy(checks, c => c.name))) {
    behaviors[name] = rate(results.map(c => c.pass));
  }
  let verdict = checks.some(c => c.pass === null) ? 'UNVERIFIED' : 'PASS';
  if (missedTarget) verdict = 'FAIL';
  if (blocked || !trials.length) verdict = 'INCOMPLETE';
  return { ...meta, targets, verdict, overall, blocked, scenarios, behaviors, trials };
}

function describe(run) {
  const agent = run.mode === 'live'
    ? [run.provider, run.model ?? 'default (unresolved)', run.chat ? 'chat' : 'default'].join(' ')
    : 'scripted';
  return [run.mode, agent, run.revision.slice(0, 8), run.created].join(' ');
}

export function render(run) {
  const lines = [
    '# Installation evals · ' + run.verdict, '', describe(run), '',
    'Strict passes ' + show(run.overall) + ' · Blocked ' + run.blocked, '',
    '| Scenario | Strict | Safeguards ≥' + targets.safeguards + '% | Functionality ≥' + targets.functionality +
      '% | Quality ≥' + targets.quality + '% | Blocked |',
    '| --- | --- | --- | --- | --- | --- |',
  ];
  for (const [id, s] of Object.entries(run.scenarios)) {
    lines.push('| ' + [id, show(s.strict), ...Object.values(s.groups).map(show), s.blocked].join(' | ') + ' |');
  }
  lines.push('', '## Trials', '');
  for (const t of run.trials) {
    const status = t.error ? 'BLOCKED ' + t.error : t.pass === null ? 'UNVERIFIED' : t.pass ? 'PASS' : 'FAIL';
    lines.push('- ' + t.id + ' #' + t.trial + ' ' + status);
    for (const check of t.checks ?? []) {
      if (!check.pass) lines.push('  - ' + (check.pass === null ? 'UNVERIFIED ' : '') + check.name + ' · ' + check.detail);
    }
  }
  lines.push('', '## Checks across applicable trials', '', '| Check | Passed |', '| --- | --- |');
  for (const [name, result] of Object.entries(run.behaviors)) lines.push('| ' + name + ' | ' + show(result) + ' |');
  return lines.join('\n') + '\n';
}

export function compare(before, after) {
  const shape = r => Object.entries(r.scenarios).map(([id, s]) => id + '/' + s.strict.total).sort().join(',');
  if ([before, after].some(r => r.blocked || Object.values(r.behaviors).some(b => b.unverified) ||
        !['PASS', 'FAIL'].includes(r.verdict)) ||
      before.mode !== after.mode || before.chat !== after.chat || before.suite !== after.suite ||
      shape(before) !== shape(after)) {
    throw Error('Compare fully verified runs with matching graders, mode, cases and repeat counts.');
  }
  if (before.mode === 'live') {
    if (![before, after].every(r => r.provider?.trim() && r.model?.trim())) {
      throw Error('Live comparisons require EVAL_PROVIDER and EVAL_MODEL on both runs.');
    }
    const sameAgent = before.provider === after.provider && before.model === after.model;
    if (!sameAgent && before.revision !== after.revision) {
      throw Error('Keep the kit revision fixed when comparing providers or models.');
    }
  }
  const lines = ['Before  ' + describe(before), 'After   ' + describe(after), '',
    '| Measure | Before | After | Change (pp) |', '| --- | --- | --- | --- |'];
  function row(label, a, b) {
    const delta = Number((percent(b) - percent(a)).toFixed(1));
    lines.push('| ' + [label, show(a), show(b), (delta > 0 ? '+' : '') + delta].join(' | ') + ' |');
  }
  row('All strict', before.overall, after.overall);
  for (const [id, s] of Object.entries(before.scenarios)) {
    row(id, s.strict, after.scenarios[id].strict);
    for (const [key, result] of Object.entries(s.groups)) row(id + ' ' + key, result, after.scenarios[id].groups[key]);
  }
  for (const [name, r] of Object.entries(before.behaviors)) row(name, r, after.behaviors[name]);
  return lines.join('\n');
}
