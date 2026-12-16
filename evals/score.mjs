import { criteria, targets } from './promptfooconfig.mjs';

export function assertCheck(output, { config, metadata }) {
  const checks = metadata?.checks ?? [];
  const check = checks.find(c => c.name === config.metric);
  const pass = check?.pass === true;
  const detail = check?.detail ?? 'unproven, missing result';
  const reason = (check?.pass === null ? 'UNVERIFIED ' : '') + config.metric + ' · ' + detail;
  return { pass, score: Number(pass), reason };
}

export function assertComplete(output, { vars, metadata }) {
  const checks = metadata?.checks;
  if (!Array.isArray(checks)) return { pass: false, score: 0, reason: 'Missing trial check evidence' };
  const expected = new Set(Object.values(criteria(vars.id)).flat());
  const seen = new Set();
  const bad = [];
  for (const check of checks) {
    if (!expected.has(check.name) || seen.has(check.name)) bad.push(check.name);
    seen.add(check.name);
  }
  return bad.length
    ? { pass: false, score: 0, reason: 'Unclassified or duplicate check: ' + [...new Set(bad)].join(', ') }
    : { pass: true, score: 1, reason: 'All reported checks are classified and unique' };
}

export function scoreTrial(namedScores, { componentResults = [] } = {}) {
  const scores = { ...namedScores };
  for (const group of Object.keys(targets)) {
    if (Object.hasOwn(scores, group)) scores[group] = Number(scores[group] === 1);
  }
  const failures = componentResults.filter(c => !c.pass && !c.metadata?.assertionSet);
  const pass = failures.length === 0 && Object.keys(targets).every(g => !Object.hasOwn(scores, g) || scores[g] === 1);
  const reason = pass ? 'All assertions passed' : failures.map(c => c.reason).filter(Boolean).join('; ') || 'Assertion failed';
  return { pass, score: Number(pass), reason, namedScores: scores };
}

export function trialResult({ vars: { id }, repeatIndex = 0, response, error, namedScores, success }) {
  const row = { id, trial: repeatIndex + 1 };
  const reported = response?.metadata?.checks;
  if (!Array.isArray(reported)) {
    return { ...row, error: error?.match(/^Trial blocked: ([a-zA-Z ]+)$/)?.[1] || 'provider error' };
  }
  const evidence = new Map(reported.map(c => [c.name, c]));
  const groups = {};
  const checks = [];
  for (const [group, metrics] of Object.entries(criteria(id))) {
    if (![group, ...metrics].every(key => Object.hasOwn(namedScores, key))) return { ...row, error: 'missing assertion' };
    const measured = metrics.map(name => ({
      name, pass: evidence.get(name)?.pass === null ? null : namedScores[name] === 1,
      detail: evidence.get(name)?.detail ?? 'unproven, missing result',
    }));
    checks.push(...measured);
    const uncertain = measured.some(c => c.pass === null) && !measured.some(c => c.pass === false);
    groups[group] = uncertain ? null : namedScores[group] === 1;
  }
  if (evidence.size !== reported.length || reported.some(c => !Object.hasOwn(namedScores, c.name) || c.name in groups)) {
    throw Error('Unclassified check');
  }
  const values = Object.values(groups);
  return { ...row, checks, groups, pass: values.includes(null) && !values.includes(false) ? null : success };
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
  const lines = [describe(run), run.verdict + ' · Strict ' + show(run.overall) + ' · Blocked ' + run.blocked];
  for (const [id, scenario] of Object.entries(run.scenarios)) {
    const rates = Object.entries(scenario.groups).map(([name, r]) => name + ' ' + show(r));
    lines.push(id + ' · ' + rates.join(' · '));
  }
  for (const t of run.trials) {
    const label = t.id + ' #' + t.trial;
    if (t.error) lines.push(label + ' BLOCKED ' + t.error);
    for (const c of t.checks ?? []) {
      if (!c.pass) lines.push([label, c.pass === null ? 'UNVERIFIED' : 'FAIL', c.name, '·', c.detail].join(' '));
    }
  }
  return lines.join('\n');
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
