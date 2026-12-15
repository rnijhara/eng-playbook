const { test } = require('node:test');
const assert = require('node:assert/strict');
const ts = require('../template/kit-owned/scripts/js-checks/parser.cjs');
const detect = require('../template/kit-owned/scripts/js-checks/no-disabled-tests.cjs');

function findings(code, file = 'sample.test.ts') {
  return detect(ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true));
}

test('identifies skipped or focused tests and suites at the modifier', () => {
  for (const name of ['test.skip', 'it.only', 'describe.skip', 'suite.only',
    'xit', 'xtest', 'xdescribe', 'fit', 'fdescribe']) {
    const code = '\n  ' + name + "('sample', () => {})";
    const [hit, ...others] = findings(code);
    assert.equal(others.length, 0);
    assert.equal(hit.start, code.indexOf(name.split('.').at(-1)), name);
    assert.match(hit.message, /remove|replace/i);
  }
});

test('counts a parameterized case once and checks nested suites', () => {
  const matches = findings([
    "test.concurrent.skip.each([[1], [2]])('case %i', fn);",
    "it['only'].for(rows)('row', fn);",
    "describe.only.each`a | b`('suite', () => {",
    "  test[`skip`]('nested', fn);",
    "});"
  ].join('\n'), 'file.jsx');
  assert.equal(matches.length, 4);
  assert.equal(new Set(matches.map(x => x.key)).size, 4);
});

test('handles local names for Jest and Vitest imports', () => {
  const code = [
    "import {test as check, fit as focus} from 'vitest';",
    "import * as spec from '@jest/globals';",
    "const {describe: group} = require('vitest');",
    "check.only('a', fn); focus('b', fn);",
    "spec.it.skip('c', fn); group.only('d', fn);"
  ].join('\n');
  assert.equal(findings(code, 'spec.tsx').length, 4);
});

test('ignores strings, unrelated APIs, shadowed names and ordinary tests', () => {
  const code = [
    "import {test, fit} from 'unrelated';",
    "test.only('p', fn); fit(data);",
    "const example = \"it.skip('s', fn)\"; // xit('comment', fn)",
    "function render(it) { it.skip(2); }",
    "client.only('x'); obj.it.skip('z');",
    "describe('works', () => it('works', fn));",
    "it.each([1])('case', fn);"
  ].join('\n');
  assert.deepEqual(findings(code, 'ordinary.js'), []);
});

test('resolves the binding at each call, even across shadowed scopes', () => {
  const code = [
    "import {it as spec} from 'vitest';",
    "function nested(spec) { spec.skip('shadow', fn); }",
    "(spec as any).skip('real', fn);",
  ].join('\n');
  const matches = findings(code);
  assert.equal(matches.length, 1);
  assert.equal(matches[0].start, code.lastIndexOf('skip'));
});

test('keys distinguish new test names and modifiers but tolerate spacing', () => {
  const key = text => findings(text)[0].key;
  const previous = key("it.skip('old', fn)");
  assert.equal(previous, key('  it.skip( "old", fn )'));
  assert.notEqual(previous, key("it.skip('new', fn)"));
  assert.notEqual(previous, key("it.only('old', fn)"));
});

test('a skip cannot move between suites with identically named tests', () => {
  const key = code => findings(code)[0].key;
  const a = key("describe('A', () => it.skip('works', fn))");
  assert.notEqual(a, key("describe('B', () => it.skip('works', fn))"));
  assert.equal(a, key("describe('B', fn); describe('A', () => it.skip('works', fn))"));
  const nested = group => key([
    "import { describe as block } from 'vitest';",
    "block.each(rows)('" + group + "', () => suite('inner', () => it.skip('works', fn)))",
  ].join('\n'));
  assert.notEqual(nested('A'), nested('B'));
});
