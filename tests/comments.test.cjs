const test = require('node:test');
const assert = require('node:assert/strict');
const ts = require('../template/kit-owned/scripts/js-checks/parser.cjs');
const comments = require('../template/kit-owned/scripts/js-checks/comments.cjs');

function scan(code, name = 'example.ts') {
  const file = ts.createSourceFile(name, code, ts.ScriptTarget.Latest, true);
  assert.equal(file.parseDiagnostics.length, 0);
  const results = comments(file);
  return [results['no-new-comments'], results['no-new-suppressions']];
}

test('finds leading, trailing, nested, JSX, block, and end-of-file comments', () => {
  const code = [
    '// leading', 'let x = 1; // trailing', 'x = /* why */ 2;',
    'const a = <p>{/* JSX */}</p>;', '/* last */',
  ].join('\n');
  const [issues] = scan(code, 'page.tsx');
  assert.deepEqual(issues.map(i => i.start), ['// leading','// trailing','/* why','/* JSX','/* last'].map(s => code.indexOf(s)));
  assert.equal(scan('// comment')[0].length, 1);
  assert.equal(scan('function f() { /* empty */ }')[0].length, 1);
});

test('ignores comment-like content in strings, regexes, JSX text and template literals', () => {
  const code = [
    'const url = "https://sample.invalid//";',
    'const r = /[/*]foo[//]/;',
    'const s = \x60// @ts-ignore \x24{1 /* inside */} /* end */\x60;',
    'const view = <p> // eslint-disable-next-line /* text */</p>;',
  ].join('\n');
  const [issues, suppressions] = scan(code, 'page.jsx');
  assert.deepEqual(issues.map(i => i.start), [code.indexOf('/* inside')]);
  assert.equal(suppressions.length, 0);
});

test('recognizes leading license headers, standalone links and public API docs', () => {
  const code = [
    '// SPDX-License-Identifier: MIT', '/*! @license Example */',
    '// https://example.org/spec', '/** Public API */', 'export const size = 0;',
    '/** Public class */', 'export class Data {',
    '  /** Visible */', '  size() {}', '  /** Hidden */', '  private internal() {}', '}',
    '/** Local */', 'function helper() {}', '// https://example.org with prose', '// SPDX-License-Identifier: MIT',
  ].join('\n');
  const [issues] = scan(code);
  assert.deepEqual(issues.map(i => i.start), ['/** Hidden', '/** Local', '// https://example.org with', '// SPDX'].map(s => code.lastIndexOf(s)));
});

test('suppression directives are checked separately from ordinary comments', () => {
  for (const directive of [
    '// @ts-nocheck', '// @ts-ignore', '// @ts-expect-error', '// @ts-expect-error: x',
    '// @ts-expect-error -- x', '// @ts-expect-error: ---', '/// @TS-NOCHECK',
    '/* explanation\n * @ts-ignore */', '/// @ts-ignore', '/* @ts-ignore */', '/* eslint-disable */',
    '// eslint-disable-next-line no-alert', '// eslint-disable-line no-console',
  ]) {
    const [issues, suppressions] = scan(directive + '\nrun();', 'file.js');
    assert.equal(issues.length, 0, directive);
    assert.equal(suppressions.length, 1, directive);
  }
  assert.deepEqual(scan('// @ts-expect-error: upstream declaration is incorrect\nrun();'), [[], []]);
  assert.equal(scan('// Avoid @ts-ignore here')[0].length, 1);
});

test('indented block directives have one owner and preserve valid explanations', () => {
  for (const indent of ['  ', ' *   ', '\t']) {
    const code = '/* TODO\n' + indent + '@ts-ignore */\nrun();';
    const file = ts.createSourceFile('fixture.ts', code, ts.ScriptTarget.Latest, true);
    assert.equal(file.commentDirectives.length, 1);
    const [issues, suppressions] = scan(code);
    assert.equal(issues.length, 0);
    assert.equal(suppressions.length, 1);
    assert.deepEqual(scan(code.replace('@ts-ignore', '@ts-expect-error: vendor bug')), [[], []]);
  }
  assert.equal(scan('// @ts-ignore --ratchet-ignore: malformed')[1][0].always, true);
});

test('directive fingerprints follow the affected line', () => {
  for (const code of ['// @ts-ignore\none();', 'one(); // eslint-disable-line no-alert']) {
    const key = scan(code)[1][0].key;
    assert.equal(key, scan('\n' + code)[1][0].key);
    assert.notEqual(key, scan(code.replace('one', 'two'))[1][0].key);
  }
});

test('an exception is scoped to one rule, with a reason, valid date and approver', () => {
  const valid = 'ratchet-ignore: no-new-comments | SDK needs this | expires:2099-01-31 | approved-by:@owner';
  assert.deepEqual(scan('// ' + valid), [[], []]);
  assert.equal(scan('// ' + valid + '\n// next')[0].length, 1);
  const legacy = valid.replace('no-new-comments', 'ts_any');
  assert.deepEqual(scan('let x: any; // ' + legacy), [[], []]);
  assert.equal(scan('// @ts-ignore -- ' + legacy)[1][0].always, true);
  assert.equal(scan('// ' + valid.replace('no-new-comments', 'no-disabled-tests'))[0][0].always, true);
  assert.deepEqual(scan('// @ts-ignore -- ' + valid.replace('no-new-comments','no-new-suppressions')), [[], []]);
  assert.equal(scan('// @ts-ignore -- ' + valid)[1][0].always, true);
  assert.equal(scan('// @ts-expect-error -- ' + valid)[1][0].always, true);
  for (const invalid of [valid.replace('SDK needs this',''), valid.replace('2099','2020'),
    valid.replace('01-31','02-31'), valid.replace('@owner',''), valid + ' -- ' + valid]) {
    assert.equal(scan('// ' + invalid)[0][0].always, true, invalid);
  }
});
