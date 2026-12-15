const fs = require('node:fs');
const path = require('node:path');
const { scanFiles, changedFiles } = require('./inputs.cjs');

const available = ['no-new-comments', 'no-new-suppressions', 'no-disabled-tests'];
const scope = path.resolve(__dirname, '../..');
const config = path.join(scope, '.eng-playbook-js-checks.json');

function validate(rules) {
  if (!Array.isArray(rules)) throw new Error('Expected a rules array in ' + config);
  for (const rule of rules) {
    if (!available.includes(rule)) throw new Error('Unknown JS/TS check: ' + rule);
  }
  if (new Set(rules).size !== rules.length) throw new Error('Duplicate JS/TS check');
  return rules;
}

function selected(file) {
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (Object.keys(data).some(key => key !== 'rules')) throw new Error('Unknown setting in ' + file);
  return validate(data.rules);
}

function findings(file, text, rules) {
  const ts = require('./parser.cjs');
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const location = offset => {
    const { line, character } = source.getLineAndCharacterOfPosition(offset);
    return file + ':' + (line + 1) + ':' + (character + 1);
  };
  const error = source.parseDiagnostics[0];
  if (error) throw new Error(location(error.start) + ' ' + ts.flattenDiagnosticMessageText(error.messageText, ' '));
  const hits = rules.some(r => r !== 'no-disabled-tests') ? require('./comments.cjs')(source) : {};
  if (rules.includes('no-disabled-tests')) hits['no-disabled-tests'] = require('./no-disabled-tests.cjs')(source);
  return rules.flatMap(rule => hits[rule].map(hit => ({
    rule, key: rule + ':' + hit.key, always: hit.always,
    diagnostic: location(hit.start) + ' [' + rule + '] ' + hit.message,
  })));
}

function scan(directory) {
  const counts = new Map(available.map(rule => [rule, 0]));
  let checked = 0;
  for (const { path, source } of scanFiles(directory)) {
    for (const { rule } of findings(path, source, available)) counts.set(rule, counts.get(rule) + 1);
    checked++;
  }
  console.log('JS/TS files scanned: ' + checked);
  for (const [rule, count] of counts) console.log(rule + ': ' + count);
}

function check(rules) {
  if (!rules.length) return console.log('JS/TS checks disabled by configuration.');
  const checked = new Set();
  let failures = 0;
  function fail(hit) {
    console.error(hit.diagnostic);
    failures++;
  }
  for (const file of changedFiles(scope, process.env.JS_CHECKS_BASE)) {
    checked.add(file.path);
    const legacy = new Map();
    for (const hit of findings(file.previousPath, file.previous, rules)) {
      legacy.set(hit.key, (legacy.get(hit.key) || 0) + 1);
    }
    for (const hit of findings(file.path, file.source, rules)) {
      const remaining = legacy.get(hit.key);
      if (hit.always || !remaining) fail(hit);
      else legacy.set(hit.key, remaining - 1);
    }
  }
  if (rules.some(rule => rule !== 'no-disabled-tests')) {
    for (const file of scanFiles(scope)) {
      if (checked.has(file.path) || !file.source.includes('ratchet-ignore')) continue;
      for (const hit of findings(file.path, file.source, rules)) if (hit.always) fail(hit);
    }
  }
  if (failures) throw new Error(failures + ' violation(s)');
  console.log('JS/TS: ' + rules.join(', ') + ' | changed files: ' + checked.size);
}

function selection(value) {
  if (value === 'all') return available;
  if (value === 'none') return [];
  return validate(value.split(',').map(s => s.trim()));
}

function main(args) {
  const [mode, value, requested] = args;
  if (args.length === 0) return check(selected(config));
  if (mode === '--validate' && args.length === 3) {
    const configured = selected(value);
    if (requested) {
      const rules = selection(requested);
      if (rules.length !== configured.length || rules.some(rule => !configured.includes(rule))) {
        throw new Error('Edit ' + value + ' to change existing choices. Omit --js-checks to preserve them.');
      }
    }
    return;
  }
  if (args.length === 2 && value) {
    if (mode === '--scan') return scan(value);
    if (mode === '--config') return console.log(JSON.stringify({ rules: selection(value) }, null, 2));
  }
  throw new Error('Usage: node scripts/js-checks/run.cjs [--scan <directory>]');
}

try {
  main(process.argv.slice(2));
} catch (error) {
  console.error('JS/TS checks failed: ' + error.message);
  process.exitCode = 1;
}
