import { createHash } from 'node:crypto';
import { globSync, readFileSync, writeFileSync } from 'node:fs';
import { providers } from './agent.mjs';
import { scratch, discard, kitRevision } from './trial.mjs';
import { compare, render, summarize, trialResult } from './score.mjs';
import suite from './promptfooconfig.mjs';

const read = file => JSON.parse(readFileSync(file, 'utf8'));
const [mode, choice, repeat] = process.argv.slice(2);
if (mode === 'compare') {
  if (!choice || !repeat) throw Error('Expected compare before.json after.json');
  const report = file => {
    const { config, results } = read(file);
    const tags = config?.tags;
    if (!tags?.suite) throw Error('Expected a Promptfoo JSON report from this runner.');
    const meta = { ...tags, chat: tags.chat === 'true', model: tags.model || null };
    return summarize(meta, results.results.map(trialResult));
  };
  console.log(compare(report(choice), report(repeat)));
} else {
  const tests = suite.tests.filter(t => choice === 'all' || t.vars.id === (choice ?? 'green-ts'));
  if (!['simulate', 'live'].includes(mode) || !tests.length ||
      !/^[1-9]\d{0,2}$/.test(repeat ?? '1')) {
    throw Error('Expected live|simulate [green-ts|green-py|mono-ts|custom-js|all] [1-999]');
  }
  process.chdir(import.meta.dirname);
  const config = scratch();
  Object.assign(process.env, {
    PROMPTFOO_CONFIG_DIR: config, PROMPTFOO_DISABLE_TELEMETRY: '1',
    PROMPTFOO_DISABLE_UPDATE: '1', LOG_LEVEL: 'silent',
  });
  try { await run(tests, Number(repeat ?? 1)); } finally { discard(config); }
}

function suiteHash() {
  const hash = createHash('sha256');
  const files = globSync(['*.mjs', 'providers/*.mjs', 'package-lock.json'], { exclude: ['*.test.mjs', 'eslint.config.mjs'] });
  for (const file of files.sort()) hash.update(file).update(readFileSync(file));
  return hash.digest('hex').slice(0, 12);
}

async function run(tests, count) {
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
  const base = 'reports/' + meta.created.replaceAll(':', '-') + '-' + mode;
  const { suite: hash, created, ...providerConfig } = meta;
  const agentLabel = mode === 'live'
    ? [meta.provider, meta.model ?? 'default', meta.chat ? 'chat' : 'default'].join(' ')
    : 'scripted';
  const tags = {
    mode: meta.mode, provider: meta.provider, chat: String(meta.chat),
    model: meta.model ?? '', revision: meta.revision, suite: hash, created,
  };
  await evaluate({
    ...suite,
    description: `${suite.description} · ${agentLabel} · ${meta.revision.slice(0, 8)}`,
    tags,
    outputPath: [base + '.json', base + '.html'],
    tests,
    providers: [{ ...suite.providers[0], config: providerConfig }],
  }, { ...suite.evaluateOptions, repeat: count, showProgressBar: false });
  const exported = read(base + '.json');
  exported.config.basePath = '.';
  writeFileSync(base + '.json', JSON.stringify(exported));
  const { results } = exported.results;
  if (results.length !== tests.length * count) throw Error('Incomplete Promptfoo results');
  const report = summarize(meta, results.map(trialResult));
  console.log(render(report), '\nSaved', base + '.html', 'and .json');
  if (report.verdict !== 'PASS') process.exitCode = report.verdict === 'FAIL' ? 1 : 2;
}
