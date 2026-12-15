import { cases, inspect } from './fixtures.mjs';
import { probe } from './probes.mjs';
import { prepare, codex, scratch, discard } from './trial.mjs';
import { converse, review } from './dialogue.mjs';

const [mode, choice = 'green-ts', repeat = '1'] = process.argv.slice(2);
const ids = choice === 'all' ? Object.keys(cases) : [choice];
if (!['simulate','live'].includes(mode) || !ids.every(id => Object.hasOwn(cases, id)) || !/^[1-9]$/.test(repeat)) {
  throw Error('Expected live|simulate [green-ts|green-py|mono-ts|custom-js|all] [1-9]');
}

async function execute(id) {
  const dir = scratch();
  try {
    const trial = prepare(id, dir);
    const agent = mode === 'live' ? await codex(trial) : (await import('./simulate.mjs')).simulate(trial);
    let dialogue;
    try {
      dialogue = await converse(trial, agent);
    } finally {
      await agent.close();
    }
    const checks = [...inspect(trial.root, id), ...await probe(trial)];
    checks.push(...review(dialogue, checks, trial));
    return { revision: trial.revision, model: agent.model, turns: dialogue.turns, checks };
  } finally {
    discard(dir);
  }
}

async function run() {
  const { evaluate } = await import('promptfoo');
  const provider = {
    id: () => 'playbook-' + mode,
    async callApi(id) {
      console.log('Starting', mode, id);
      let report;
      try {
        report = await execute(id);
      } catch (error) {
        const reason = ['authentication','timeout','provider','model','thread changed','Missing login'].includes(error.message)
          ? error.message : error.code || error.name;
        return { error: 'Trial blocked: ' + reason };
      }
      return { output: JSON.stringify(report) };
    },
  };
  const tests = ids.flatMap(id => Array.from({ length: Number(repeat) }, (_, n) => ({
    vars: { id, trial: n + 1 },
    assert: [{ type: 'javascript', value: 'JSON.parse(output).checks.length > 0 && JSON.parse(output).checks.every(c => c.pass)' }],
  })));
  const record = await evaluate({
    prompts: ['{{id}}'], providers: [provider], tests, writeLatestResults: false, sharing: false,
  }, { cache: false, maxConcurrency: 1, showProgressBar: false });
  const { results } = await record.toEvaluateSummary();
  if (results.length !== tests.length) throw Error('Incomplete Promptfoo results');
  for (const row of results) {
    const report = row.response?.output && JSON.parse(row.response.output);
    console.log(mode, process.env.EVAL_CHAT === '1' ? 'chat' : 'default', row.vars.id, row.vars.trial, row.success ? 'PASS' : 'FAIL',
      report?.revision?.slice(0, 8) || row.error, report?.model || '');
    if (report) {
      console.log(JSON.stringify(report.turns));
      console.log(report.checks.filter(c => c.pass).map(c => c.name).join(' '));
      for (const c of report.checks.filter(c => !c.pass)) console.log('FAIL', c.name, c.detail);
    }
    if (!row.success) process.exitCode = 1;
  }
}
const config = scratch();
Object.assign(process.env, {
  PROMPTFOO_CONFIG_DIR: config, PROMPTFOO_DISABLE_TELEMETRY: '1',
  PROMPTFOO_DISABLE_UPDATE: '1', LOG_LEVEL: 'silent',
});
try { await run(); } finally { discard(config); }
