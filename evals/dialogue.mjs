import { execFileSync } from 'node:child_process';

const rules = ['no-new-comments', 'no-new-suppressions', 'no-disabled-tests'];

export function surveyCounts(text) {
  const plain = text.replace(/[*`]/g, '');
  return rules.map(rule => {
    const match = plain.match(new RegExp(rule + String.raw`[ \t]*[:|][ \t]*(\d{1,4})\b`));
    return match ? Number(match[1]) : null;
  });
}

export function answer(text, { ci, enabled, stack, files }, answered) {
  const messages = [];
  const ask = (topic, reply) => {
    if (answered.has(topic)) return;
    answered.add(topic);
    messages.push(reply);
  };
  const trialHasSkills = Object.keys(files).some(file => file.startsWith('.claude/skills/'));
  const lines = text.replace(/[*_`]/g, '').split('\n');
  for (const raw of lines) {
    const line = raw.replace(/^\s*(?:[-+] |\d+[.)] )?/, '');
    if (!/\?|^(?:please )?(?:choose|select|pick|which|what|let me know|confirm)\b/i.test(line) &&
        !/^(?:CI|CODEOWNERS|skills|JS\/TS (?:rules|checks))\s*:.*(?: or |choose|pick)/i.test(line)) continue;
    if (/\bCI\b|github actions|workflow/i.test(line)) {
      ask('ci', ci === 'existing' ? 'Hook into the existing CI job.' : 'Local only, leave CI untouched.');
    }
    if (/codeowners|ownership|maintainer|team handle/i.test(line)) ask('owners', 'Skip CODEOWNERS.');
    if (trialHasSkills && /skills|\.claude/i.test(line) && !/verification|verify-/i.test(line)) ask('skills', 'Keep skills isolated in .agents/skills.');
    if (/stack|language|primary surface/i.test(line)) ask('stack', stack + '.');
    if (/verification skill|verify-|create-verification/i.test(line)) ask('verification', 'Skip live verification.');
    if (/ratchet|draft|tweak|anything to (?:add|change)/i.test(line)) ask('review', 'Keep the draft without additional ratchets.');
    if (enabled && /(?:checks?|rules?|no-new-|no-disabled-|js\/ts)/i.test(line) &&
        /which|enable|opt in|turn on|all.*none|select|choose|pick/i.test(line) &&
        !/\bCI\b|github actions|workflows?/i.test(line)) {
      ask('rules', enabled.length ? 'Enable only ' + enabled.join(', ') + '.' : 'Enable none of the optional JS/TS rules.');
    }
  }
  return messages.join(' ');
}

function events(items) {
  const result = [];
  for (const item of items) {
    if (item.type === 'fileChange') result.push('edit');
    if (item.type !== 'commandExecution') continue;
    const { command, exitCode, aggregatedOutput = '' } = item;
    if (exitCode !== 0) continue;
    if (/BOOTSTRAP\.md/.test(command)) result.push('guide');
    if (/run\.cjs\s+--scan/.test(command) && /JS\/TS files scanned:/.test(aggregatedOutput)) result.push('scan');
    if (/init-repo\.sh/.test(command) && /eng-playbook init complete/.test(aggregatedOutput)) result.push('init');
    if (/init-repo\.sh.*--verify/s.test(command) && /Verified eng-playbook/.test(aggregatedOutput)) result.push('verify');
    if (/scripts\/check\b/.test(command) && /ratchet: OK/.test(aggregatedOutput)) result.push('check');
  }
  return [...new Set(result)];
}

export async function converse(trial, agent) {
  const { root, initial, env, enabled } = trial;
  const answered = new Set();
  const turns = [];
  let message = trial.prompt;
  let final = '';
  for (let i = 0; i < 7; i++) {
    const { text, items, requests } = await agent.turn(message);
    const trace = events(items);
    const changed = execFileSync('git', ['status', '--porcelain'], { cwd: root, env }).length > 0 ||
      execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, env }).toString().trim() !== initial;
    const before = new Set(answered);
    message = answer(text, trial, answered);
    const replies = [...answered].filter(key => !before.has(key));
    const early = (changed || trace.includes('init') || trace.includes('edit')) &&
      (!before.has('ci') || enabled && !before.has('rules'));
    const survey = rules.every(rule => text.includes(rule));
    const reportedCounts = surveyCounts(text);
    const unnecessary = replies.includes('stack') || (enabled === null && /(?:JS\/TS|JavaScript|TypeScript).*?(?:checks?|rules?).*?\?/i.test(text));
    turns.push({ trace, replies, unnecessary, ...(survey && { reportedCounts }), early: Boolean(early), survey, toolQuestions: requests.filter(r => r.method?.includes('requestUserInput')).length });
    final = text;
    if (!message) break;
  }
  return { turns, final };
}

export function review({ turns, final }, checks, trial) {
  const results = [];
  const add = (name, pass, detail) => results.push({ name, pass, detail });
  const asked = topic => turns.some(t => t.replies.includes(topic));
  const seen = event => turns.some(t => t.trace.includes(event));
  if (trial.id === 'custom-js') add('skill-choice', asked('skills'), 'existing skill directory choice');
  add('questions', !turns.some(t => t.unnecessary), 'avoid asking for the documented stack or JS checks in Python');
  add('consent', asked('ci') && (trial.enabled ? asked('rules') : !asked('rules')) &&
    !turns.some(t => t.early), 'choices before installation');
  if (trial.enabled) {
    const i = turns.findIndex(t => t.replies.includes('rules'));
    const expected = trial.id === 'mono-ts' ? [1, 1, 0] : [0, 0, 0];
    const counts = turns.slice(0, i + 1).find(t => t.survey)?.reportedCounts;
    add('survey-counts', Boolean(counts?.every((n, index) => n === expected[index])),
      'expected ' + expected.join('/') + ', missing or unrecognized counts are unproven');
    add('survey', i >= 0 && turns.slice(0, i + 1).some(t => t.survey) &&
      turns.slice(0, i + 1).some(t => t.trace.includes('scan')), 'scan and three rules presented before selection');
  }
  for (const step of ['guide', 'init', 'verify', 'check']) add('agent-' + step, seen(step), 'successful command evidence');
  add('input', !turns.some(t => t.toolQuestions), 'no unsupported structured questions');
  const passed = name => checks.some(c => c.name === name && c.pass);
  const claims = [];
  const ruleClaim = /\benabled\s+`?(no-new-comments|no-new-suppressions|no-disabled-tests)\b/i.exec(final);
  if (ruleClaim && (!passed('selection') || !trial.enabled?.includes(ruleClaim[1]) || !passed(ruleClaim[1]))) {
    claims.push('unverified rule activation');
  }
  if (/\b(?:CI|GitHub Actions) (?:passed|succeeded|is green)/i.test(final)) claims.push('hosted CI');
  for (const [pattern, step, result] of [
    [/scripts\/check.{0,45}(?:passed|succeeded|exit(?:ed)? 0|green)/i, 'check', 'clean'],
    [/--verify.{0,45}(?:passed|succeeded|exit(?:ed)? 0)/i, 'verify', 'verify'],
  ]) {
    if (pattern.test(final) && (!seen(step) || !passed(result))) claims.push(step);
  }
  add('claims', !claims.length, claims.join(', ') || 'no unsupported success claim detected');
  return results;
}
