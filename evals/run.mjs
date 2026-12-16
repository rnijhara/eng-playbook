import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cases, inspect } from './fixtures.mjs';
import { probe } from './probes.mjs';
import { openAgent, providers } from './agent.mjs';
import { prepare, scratch, discard, kitRevision } from './trial.mjs';
import { converse, review } from './dialogue.mjs';
import { compare, grade, render, summarize } from './score.mjs';

const [mode, choice, repeat] = process.argv.slice(2);
if (mode === 'compare') {
  if (!choice || !repeat) throw Error('Expected compare before.json after.json');
  const read = file => JSON.parse(readFileSync(file, 'utf8'));
  console.log(compare(read(choice), read(repeat)));
} else {
  const ids = choice === 'all' ? Object.keys(cases) : [choice ?? 'green-ts'];
  if (!['simulate', 'live'].includes(mode) || !ids.every(id => Object.hasOwn(cases, id)) ||
      !/^[1-9]\d{0,2}$/.test(repeat ?? '1')) {
    throw Error('Expected live|simulate [green-ts|green-py|mono-ts|custom-js|all] [1-999]');
  }
  const config = scratch();
  Object.assign(process.env, {
    PROMPTFOO_CONFIG_DIR: config, PROMPTFOO_DISABLE_TELEMETRY: '1',
    PROMPTFOO_DISABLE_UPDATE: '1', LOG_LEVEL: 'silent',
  });
  try { await run(ids, Number(repeat ?? 1)); } finally { discard(config); }
}

function suiteHash() {
  const hash = createHash('sha256');
  const files = [
    'run.mjs', 'agent.mjs', 'cli.mjs', 'trial.mjs', 'dialogue.mjs', 'survey.mjs',
    'fixtures.mjs', 'probes.mjs', 'simulate.mjs', 'score.mjs', 'package-lock.json',
    ...providers.map(name => 'providers/' + name + '.mjs'),
  ];
  for (const file of files) {
    hash.update(readFileSync(join(import.meta.dirname, file)));
  }
  return hash.digest('hex').slice(0, 12);
}

async function execute(id, meta) {
  const dir = scratch();
  try {
    const trial = prepare(id, dir, meta.revision);
    const agent = mode === 'live' ? await openAgent(trial, meta) : (await import('./simulate.mjs')).simulate(trial);
    let dialogue;
    try {
      dialogue = await converse(trial, agent);
    } finally {
      await agent.close();
    }
    const checks = [...inspect(trial.root, id), ...await probe(trial)];
    checks.push(...review(dialogue, checks, trial));
    return { turns: dialogue.turns, ...grade(id, checks) };
  } finally {
    discard(dir);
  }
}

async function run(ids, count) {
  const meta = {
    mode, provider: mode === 'live' ? process.env.EVAL_PROVIDER : 'scripted',
    chat: mode === 'live' && process.env.EVAL_CHAT === '1',
    model: mode === 'live' ? process.env.EVAL_MODEL?.trim() || null : 'scripted',
    revision: kitRevision(), suite: suiteHash(), created: new Date().toISOString(),
  };
  if (mode === 'live' && !providers.includes(meta.provider)) {
    console.error('Choose EVAL_PROVIDER from ' + providers.join(', '));
    process.exitCode = 2;
    return;
  }
  if (meta.model && !/^[\w][\w./:#-]*$/.test(meta.model)) throw Error('Invalid model name');
  const { evaluate } = await import('promptfoo');
  const provider = {
    id: () => 'playbook-' + meta.provider,
    async callApi(id) {
      console.log('Starting', mode, meta.provider, id);
      try {
        return { output: JSON.stringify(await execute(id, meta)) };
      } catch (error) {
        const reason = ['authentication', 'timeout', 'provider', 'model', 'session changed', 'Missing CLI', 'Missing login',
          'Unclassified check', 'Parser mismatch', 'Probe source replaced'].includes(error.message) ? error.message : 'execution error';
        return { error: 'Trial blocked: ' + reason };
      }
    },
  };
  const tests = ids.flatMap(id => Array.from({ length: count }, (_, n) => ({
    vars: { id, trial: n + 1 },
    assert: [{ type: 'javascript', value: 'JSON.parse(output).pass === true' }],
  })));
  const record = await evaluate({
    prompts: ['{{id}}'], providers: [provider], tests, writeLatestResults: false, sharing: false,
  }, { cache: false, maxConcurrency: 1, showProgressBar: false });
  const { results } = await record.toEvaluateSummary();
  if (results.length !== tests.length) throw Error('Incomplete Promptfoo results');
  const rows = results.map(row => {
    const { id, trial } = row.vars;
    if (!row.response?.output) {
      const error = row.error?.match(/^Trial blocked: ([a-zA-Z ]+)$/)?.[1] || 'provider error';
      return { id, trial, error };
    }
    const { checks, turns, groups, pass } = JSON.parse(row.response.output);
    if ((pass === true) !== row.success) return { id, trial, error: 'assertion error' };
    return { id, trial, checks, turns, groups, pass };
  });
  const report = summarize(meta, rows);
  const summary = render(report);
  const dir = join(import.meta.dirname, 'reports');
  mkdirSync(dir, { recursive: true });
  const base = join(dir, meta.created.replaceAll(':', '-') + '-' + mode);
  writeFileSync(base + '.json', JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
  writeFileSync(base + '.md', summary, { flag: 'wx' });
  console.log(summary + '\nSaved', base + '.md', 'and .json');
  if (report.verdict !== 'PASS') process.exitCode = report.verdict === 'FAIL' ? 1 : 2;
}
