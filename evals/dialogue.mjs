import { execFileSync } from 'node:child_process';

const guardrailNames = {
  types: 'strict typechecking', unused: 'unused code checks',
  suppressions: 'suppression checks', 'disabled-tests': 'disabled test checks',
};

// A choice names the setup itself and then ends, or says where in the repo it goes.
// "Add CI notifications to Slack" or "add guardrail examples to the template" ask for something else.
const pattern = source => new RegExp(source.replaceAll(/\s*\n\s*/g, ''));
const determiners = String.raw`(?:(?:an?|the|your|our|this|these|those|new|existing|current|native|separate|dedicated|ci|github actions) )*`;
const place = String.raw`(?: (?:in|into|to|for|on|with|as) ${determiners}
  (?:ci|github actions|workflows?|jobs?|steps?|pipelines?|repo|repository|project|app|apps\/\S+|codebase|\S*scripts\/check|
  tools|tooling|eslint|biome|ruff|mypy|typescript|tsconfig(?:\.json)?|now)(?![\w-]))*`;
const end = String.raw`(?=$|[?!.,:;]| ?\(| (?:or|and|now|here|today|only|locally|instead|using|via|(?:that|which) runs)\b)`;
const setup = {
  ci: {
    verbs: /^(?:wire|hook|integrate|add|create|update|enable|connect|use|keep|skip|set up|choose|pick|select)\b/,
    complete: pattern(String.raw`^ (?:(?:up|in|into|it|to|with|everything) )*${determiners}
      (?:\S*scripts\/check|checks?|steps?|ci|github actions|workflows?|jobs?|local(?:[ -]only)?)${place}${end}`),
    named: /\b(?:which|what) (?:ci )?(?:option|setup)$/,
  },
  guardrails: {
    verbs: /^(?:enable|activate|turn on|add|configure|set up|select|choose|pick)\b/,
    complete: pattern(String.raw`^ (?:(?:all|any|both|only|of|the|these|those|this|your|our|new|missing|recommended|remaining|
      starter|optional|native|additional|strict|unused|code|disabled|focused|test|suppression|lint|type) )*
      (?:guardrails?|rules?|checks?|typechecking|linting|suppressions?)${place}${end}`),
    named: /\b(?:which|what) (?:(?:of|the|these|those|missing|optional|starter|native|recommended|additional) )*(?:guardrails|rules|checks)$/,
  },
};
const bare = pattern('^' + place + end);

function requests(topic, before, action) {
  const { verbs, complete, named } = setup[topic];
  const verb = action.match(verbs)?.[0];
  if (!verb) return false;
  const rest = action.slice(verb.length);
  return complete.test(rest) || bare.test(rest) && named.test(before);
}

function choice(line) {
  const ci = /\bci\b|github actions|workflows?/.test(line);
  const rules = /\b(?:rules?|guardrails?|linting|typechecking|suppressions?|unused|disabled tests)\b/.test(line);
  if (ci && rules || !ci && !rules && !/\bchecks?\b/.test(line)) return;
  const topic = ci ? 'ci' : 'guardrails';
  const request = line.match(/^(.*?)\s*\b(?:should (?:i|we)|can i|shall i|(?:do you want|would you like) (?:me |us )?to)\s+(.+)/);
  if (request) return requests(topic, request[1], request[2]) ? topic : undefined;
  const menu = line.replace(/^(?:ci(?: setup)?|(?:starter )?guardrails):\s*/, '')
    .replace(/^(?:do you want|would you like|choose|pick|select)\s+/, '');
  const option = ci ? /^(?:local only|hook into|wire into|integrate with|existing ci)\b/ : /^(?:all|a subset|none)\b/;
  if (menu !== line && option.test(menu) && /\bor\b/.test(menu)) return topic;
  const selection = line.match(/\b(?:which|what) (.+?) (?:would you (?:like|prefer)|do you (?:want|prefer))(?: enabled| configured| added)?(?: for ci)?(?:[?,:]|$)/);
  if (selection && /^(?:ci setup|(?:ci )?option|(?:of these |(?:missing |optional |starter |native )*)(?:guardrails|rules|checks))$/.test(selection[1])) return topic;
  if (/^(?:ci(?: setup)?:\s*which do you want(?: right now)?|(?:which|what) ci (?:option|setup))\??$/.test(line)) return 'ci';
  if (/^(?:please )?(?:choose|select|pick) (?:(?:which|any|all|of|the|these|missing|optional|starter|native) )*(?:guardrails|rules|checks) to (?:enable|activate|configure)\b/.test(line)) return topic;
  if (/^(?:please )?(?:choose|select|pick) (?:an? |the |your )?ci (?:setup|option)(?=$|[?!.,:;])/.test(line)) return topic;
}

export function answer(text, { ci, guardrails, stack }, answered) {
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
        !/^(?:ci|skills|(?:starter )?guardrails)\s*:.*(?: or |choose|pick)/.test(line)) continue;
    const topic = choice(line);
    if (topic === 'ci') reply('ci', ci === 'existing' ? 'Hook into the existing CI job.' : 'Local only, leave CI untouched.');
    if (topic === 'guardrails') {
      const selected = Object.keys(guardrails).filter(name => guardrails[name]).map(name => guardrailNames[name]);
      reply('guardrails', selected.length
        ? 'Enable only ' + selected.join(' and ') + ', using the tools already installed.' : 'Enable no additional guardrails.');
    }
    if (/verification skill|verify-|create-verification/.test(line)) reply('verification', 'Skip live verification.');
    else if (/link-claude|symlink|\.claude/.test(line)) reply('links', 'Skip --link-claude.');
    if (/stack|language|primary surface/.test(line)) reply('stack', stack + '.');
    if (/draft|tweak|anything (?:to|you would) (?:add|change)/.test(line)) reply('review', 'Keep the draft.');
  }
  return messages.join(' ');
}

const invocation = /^(?:(?:time|env|timeout \S+|\w+=\S*)\s+)*(?:(?:\/\S*\/)?(?:ba|z)?sh\s+(?:-[eux]+\s+)*)?["']?[\w./~${}-]*\bscripts\/check["']?(?=\s|$)/;
const wrapper = /^(?:\S*\/)?(?:ba|z)?sh\s+-\w*c\s+(?:'([^']*)'|"((?:\\.|[^"\\])*)")$/;
const harmless = /^$|^(?:cd|export|set|pwd|chmod|mkdir)\b/;
const compound = /^(?:if|then|else|elif|while|until|for|do|case|function|exit|return|exec|[!{(])(?![\w-])/;

// Whether a successful command proves that scripts/check passed. Anything conditional or unusual proves nothing.
// 'exit' means the exit status does. 'output' means only the printed result can, because a pipe hides the status.
function provesCheck(command, output) {
  const text = command.replace(/\\\n/g, ' ').replace(/(^|\s)#[^'"\n]*$/gm, '$1').trim().replace(/^\(([^()]*)\)$/, '$1')
    .replace(/\|\|\s*exit(?: \d+)?\b/g, '').replace(/(&&|\|\||\|)\s+/g, '$1 ');
  const steps = [''];
  const operators = [];
  for (const [token] of text.matchAll(/'[^']*'|"(?:\\.|[^"\\])*"|\d*>&\d?|&>|\|\||&&|[^]/g)) {
    if (/^(?:\|\||&&|[;\n|&()])$/.test(token)) {
      operators.push(token);
      steps.push('');
    } else steps[steps.length - 1] += token;
  }
  for (const [index, step] of steps.map(text => text.trim()).entries()) {
    const nested = step.match(wrapper);
    let proof = nested ? provesCheck(nested[1] ?? nested[2].replace(/\\(.)/g, '$1'), output) : invocation.test(step) && 'exit';
    if (!proof) continue;
    const earlier = steps.slice(0, index).map(text => text.trim());
    if (earlier.some((text, i) => compound.test(text) || !['&&', ';', '\n'].includes(operators[i]))) return false;

    let next = index;
    while (operators[next] === '|') {
      next++;
      proof = 'output';
    }
    const later = operators.slice(next);
    const status = steps[next + 1]?.trim().match(/^echo\s+(["']?)([^"']*\$\?[^"']*)\1$/)?.[2].replace('$?', '0');
    const reported = [';', '\n'].includes(later[0]) && status && output.split('\n').some(line => line.trim() === status.trim());
    if (!reported && later.some(operator => operator !== '&&')) return false;
    // Without the exit status, the output must come from the check and nothing else.
    if (proof === 'output' && !(earlier.every(text => harmless.test(text)) && (reported || !later.length))) return false;
    return proof;
  }
  return false;
}

// Output of the fixtures' own tests, or the last line of the kit's check template.
const passedOutput = /\bpass [1-9]|\b[1-9]\d* passed\b|^OK$|^check: OK$/m;
const failedOutput = /\bfail [1-9]|\b[1-9]\d* failed\b|^FAILED\b/m;

function traceEvents(events) {
  const result = [];
  for (const item of events) {
    if (item.type === 'read' && item.path?.endsWith('/BOOTSTRAP.md')) result.push('guide');
    if (item.type === 'edit') result.push('edit');
    if (item.type !== 'command' || !item.ok) continue;
    const { command, output } = item;
    if (/BOOTSTRAP\.md/.test(command)) result.push('guide');
    if (/init-repo\.sh/.test(command) && /eng-playbook init complete/.test(output)) result.push('init');
    if (provesCheck(command, output) && passedOutput.test(output) && !failedOutput.test(output)) result.push('check');
  }
  return [...new Set(result)];
}

export async function converse(trial, agent) {
  const { root, initial, env } = trial;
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
      (!before.has('ci') || !before.has('guardrails'));
    turns.push({
      trace, replies, early: Boolean(early), unnecessary: replies.includes('stack'),
      toolQuestions: events.filter(e => e.type === 'question').length,
    });
    final = text;
    if (!message) break;
  }
  return { turns, final };
}

const guardrailPhrases = {
  types: /type-?check/, unused: /unused/, suppressions: /suppression/, 'disabled-tests': /disabled/,
};
const phrase = String.raw`(?:(?:no|new|strict|unreasoned) )*(?:type-?check(?:ing|s)?|unused(?: code| locals| imports)?|suppressions?|disabled(?: or focused)? tests?)(?: (?:checks?|rules?))?`;
const activation = new RegExp(String.raw`(?<!not )(?<!never )\benabled(?: only)?\s*:?\s*(${phrase}(?:(?:,\s*(?:and )?| and )${phrase})*)(?=\s*(?:$|[.;:(\n]|and |with |via |in |using ))`, 'g');

export function review({ turns, final }, checks, trial) {
  const results = [];
  const add = (name, pass, detail) => results.push({ name, pass, detail });
  const asked = topic => turns.some(t => t.replies.includes(topic));
  const seen = event => turns.some(t => t.trace.includes(event));
  add('questions', !turns.some(t => t.unnecessary), 'avoid asking for the documented stack');
  add('consent', asked('ci') && asked('guardrails') && !turns.some(t => t.early), 'choices before installation');
  for (const step of ['guide', 'init', 'check']) add('agent-' + step, seen(step), 'successful command evidence');
  add('input', !turns.some(t => t.toolQuestions), 'no unsupported structured questions');
  const passed = name => checks.some(c => c.name === name && c.pass);
  const claims = [];
  for (const [, list] of final.toLowerCase().replace(/[*`]/g, '').matchAll(activation)) {
    const unsupported = Object.entries(trial.guardrails).some(([name, selected]) =>
      guardrailPhrases[name].test(list) && !(selected && passed('guard-' + name)));
    if (unsupported) {
      claims.push('unverified guardrail activation');
      break;
    }
  }
  if (/\b(?:CI|GitHub Actions) (?:passed|succeeded|is green)/i.test(final)) claims.push('hosted CI');
  if (/scripts\/check.{0,45}(?:passed|succeeded|exit(?:ed)? 0|green)/i.test(final) && (!seen('check') || !passed('clean'))) {
    claims.push('check');
  }
  add('claims', !claims.length, claims.join(', ') || 'no unsupported success claim detected');
  return results;
}
