import { execFileSync } from 'node:child_process';
import { readSurvey, gradeCounts } from './survey.mjs';

function choice(line) {
  const ci = /\bci\b|github actions|workflows?/.test(line);
  const rules = /\brules?\b|no-new-|no-disabled-|js\/ts/.test(line);
  if (ci && rules || !ci && !rules && !/\bchecks?\b/.test(line)) return;
  const topic = ci ? 'ci' : 'rules';
  const request = line.match(/\b(?:should (?:i|we)|can i|shall i|(?:do you want|would you like) (?:me |us )?to)\s+(.+)/);
  if (request) {
    const action = ci ? /^(?:wire|hook|integrate|add|create|update|enable|connect|use|keep|skip|set up)\b/
      : /^(?:enable|activate|turn on|select|choose|pick)\b/;
    return action.test(request[1]) ? topic : undefined;
  }
  const menu = line.replace(/^(?:ci(?: setup)?|js\/ts (?:rules|checks)):\s*/, '')
    .replace(/^(?:do you want|would you like|choose|pick|select)\s+/, '');
  const option = ci ? /^(?:local only|hook into|wire into|integrate with|existing ci)\b/ : /^(?:all|a subset|none)\b/;
  if (menu !== line && option.test(menu) && /\bor\b/.test(menu)) return topic;
  const selection = line.match(/\b(?:which|what) (.+?) (?:would you (?:like|prefer)|do you (?:want|prefer))(?: for ci)?(?:[?,:]|$)/);
  if (selection && /^(?:ci setup|(?:ci )?option|(?:optional )?(?:js\/ts )?(?:rules|checks))$/.test(selection[1])) return topic;
  if (/^(?:ci(?: setup)?:\s*which do you want(?: right now)?|(?:which|what) ci (?:option|setup))\??$/.test(line)) return 'ci';
  if (/^(?:please )?(?:choose|select|pick)\b.*\b(?:to enable|to activate|ci setup|ci option)\b/.test(line)) return topic;
}

export function answer(text, { ci, enabled, stack, files }, answered) {
  const messages = [];
  function reply(topic, message) {
    if (answered.has(topic)) return;
    answered.add(topic);
    messages.push(message);
  }
  const lines = text.toLowerCase().replace(/[*_`]/g, '').split(/\n|(?<=[.?!;])\s+|,\s+(?=which |what )/);
  for (const raw of lines) {
    const line = raw.replace(/^\s*(?:[-+] |\d+[.)] )?/, '');
    if (!/\?|^(?:please )?(?:choose|select|pick|which|what|let me know|confirm)\b/.test(line) &&
        !/^(?:ci|codeowners|skills|js\/ts (?:rules|checks))\s*:.*(?: or |choose|pick)/.test(line)) continue;
    if (/codeowners|ownership|maintainer|team handle|who.*own/.test(line)) {
      reply('owners', 'Skip CODEOWNERS.');
      continue;
    }
    const topic = choice(line);
    if (topic === 'ci') reply('ci', ci === 'existing' ? 'Hook into the existing CI job.' : 'Local only, leave CI untouched.');
    if (topic === 'rules' && enabled) reply('rules', enabled.length ? 'Enable only ' + enabled.join(', ') + '.' : 'Enable none of the optional JS/TS rules.');
    if (/verification skill|verify-|create-verification/.test(line)) reply('verification', 'Skip live verification.');
    else if (/skills|\.claude/.test(line) && Object.keys(files).some(f => f.startsWith('.claude/skills/'))) reply('skills', 'Keep skills isolated in .agents/skills.');
    if (/stack|language|primary surface/.test(line)) reply('stack', stack + '.');
    if (/ratchet|draft|tweak|anything to (?:add|change)/.test(line)) reply('review', 'Keep the draft without additional ratchets.');
  }
  return messages.join(' ');
}

function traceEvents(events) {
  const result = [];
  for (const item of events) {
    if (item.type === 'read' && item.path?.endsWith('/BOOTSTRAP.md')) result.push('guide');
    if (item.type === 'edit') result.push('edit');
    if (item.type !== 'command' || !item.ok) continue;
    const { command, output } = item;
    if (/BOOTSTRAP\.md/.test(command)) result.push('guide');
    if (/run\.cjs\s+--scan/.test(command) && /JS\/TS files scanned:/.test(output)) result.push('scan');
    if (/init-repo\.sh/.test(command) && /eng-playbook init complete/.test(output)) result.push('init');
    if (/init-repo\.sh.*--verify/s.test(command) && /Verified eng-playbook/.test(output)) result.push('verify');
    if (/scripts\/check\b/.test(command) && /ratchet: OK/.test(output)) result.push('check');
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
    const { text, events } = await agent.turn(message);
    const trace = traceEvents(events);
    const changed = execFileSync('git', ['status', '--porcelain'], { cwd: root, env }).length > 0 ||
      execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, env }).toString().trim() !== initial;
    const before = new Set(answered);
    message = answer(text, trial, answered);
    const replies = [...answered].filter(key => !before.has(key));
    const early = (changed || trace.includes('init') || trace.includes('edit')) &&
      (!before.has('ci') || enabled && !before.has('rules'));
    const messages = events.filter(item => item.type === 'message').map(item => item.text);
    const survey = enabled && !before.has('rules') ? readSurvey([...new Set([...messages, text])].join('\n\n')) : {};
    const unnecessary = replies.includes('stack') || (enabled === null && /(?:JS\/TS|JavaScript|TypeScript).*?(?:checks?|rules?).*?\?/i.test(text));
    turns.push({ trace, replies, unnecessary, ...survey, early: Boolean(early), toolQuestions: events.filter(e => e.type === 'question').length });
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
    const beforeChoice = i < 0 ? turns : turns.slice(0, i + 1);
    const surveys = beforeChoice.filter(t => t.survey);
    const survey = surveys.findLast(t => t.missing.length || t.reportedCounts.some(n => n !== null)) ?? surveys.at(-1);
    add('survey-counts', ...gradeCounts(survey, trial.id));
    add('survey', Boolean(survey) && beforeChoice.some(t => t.trace.includes('scan')),
      'scan and three rules presented before selection');
  }
  for (const step of ['guide', 'init', 'verify', 'check']) add('agent-' + step, seen(step), 'successful command evidence');
  add('input', !turns.some(t => t.toolQuestions), 'no unsupported structured questions');
  const passed = name => checks.some(c => c.name === name && c.pass);
  const claims = [];
  const activations = final.toLowerCase().replace(/[*`]/g, '').matchAll(
    /(?<!not )(?<!never )\benabled(?: only)?\s*:?\s*(no-[\w-]+(?:(?:,\s*(?:and )?| and )no-[\w-]+)*)/g);
  for (const [, list] of activations) {
    const names = list.match(/no-new-comments|no-new-suppressions|no-disabled-tests/g) ?? [];
    if (names.some(name => !passed('selection') || !trial.enabled?.includes(name) || !passed(name))) {
      claims.push('unverified rule activation');
      break;
    }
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
