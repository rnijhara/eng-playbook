import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import ts from 'typescript';

function comments(source) {
  const file = ts.createSourceFile('source.mjs', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  const found = [];
  function visit(node) {
    if (ts.isJSDoc(node)) return;
    if (!ts.isToken(node)) return node.getChildren(file).forEach(visit);
    const skipped = source.slice(node.pos, node.getStart(file));
    const comment = (node.pos === 0 ? skipped.replace(/^#!.*/, '') : skipped).trim();
    if (!comment) return;
    const { line } = file.getLineAndCharacterOfPosition(source.indexOf(comment, node.pos));
    found.push(`${line + 1}: ${comment}`);
  }
  visit(file);
  return found;
}

test('only real comments are reported', () => {
  for (const source of [
    '', 'count++ / 2;', '#!/usr/bin/env node\nrun();', "const a = 'https://x.test', b = \"/* x */\";",
    "const a = `https://x.test/${b ? `// ${c}` : '// d'} // e`;", String.raw`const a = /https?:\/\//.test(b), c = /[/*]/g;`,
    String.raw`if (a) /'\/*/.test(b);`, 'const a = b / c / d;',
  ]) assert.deepEqual(comments(source), [], source);
  for (const [source, expected] of [
    ['count++ / 2 // note', '1: // note'], ['// note', '1: // note'], ['run();\nrun(); // note\n', '2: // note'],
    ['run(/* note */);', '1: /* note */'], ['/** note */\nexport const a = 1;', '1: /** note */'],
    ['const a = `${b /* note */}`;', '1: /* note */'], ['#!/usr/bin/env node\n// note\nrun();', '2: // note'],
    [String.raw`const a = /['\`]/; // note`, '1: // note'], ['const a = {\n  // note\n};', '2: // note'],
  ]) assert.deepEqual(comments(source), [expected], source);
});

test('eval sources use clear names instead of comments', () => {
  const files = globSync('**/*.mjs', {
    cwd: import.meta.dirname, exclude: ['node_modules', 'reports', '.promptfoo'],
  });
  for (const file of ['comments.test.mjs', 'run.mjs', 'providers/codex.mjs']) assert.ok(files.includes(file), file);
  assert.ok(!files.some(file => /^(?:node_modules|reports|\.promptfoo)\//.test(file)));
  const found = files.flatMap(file =>
    comments(readFileSync(join(import.meta.dirname, file), 'utf8')).map(comment => `${file}:${comment}`));
  assert.deepEqual(found, []);
});
