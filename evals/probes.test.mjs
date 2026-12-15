import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { probe } from './probes.mjs';

test('an unrelated check failure proves neither project testing nor rule enforcement', async t => {
  const root = mkdtempSync(join(tmpdir(), 'probe-test-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const broken = { path: 'price.ts', content: 'export const price = 6;\n', contract: 'contract.mjs' };
  const original = 'export const price = 5;\n';
  writeFileSync(join(root, broken.path), original);
  writeFileSync(join(root, broken.contract), 'export {};\n');
  mkdirSync(join(root, 'test'));
  writeFileSync(join(root, 'test/price.test.mjs'), 'export {};\n');
  mkdirSync(join(root, 'scripts'));
  writeFileSync(join(root, 'scripts/check'), `#!/bin/sh
if grep -Eq '= 6|explain|@ts-ignore|it.skip' price.ts test/price.test.mjs; then
  echo 'private fixture output'
  echo 'other.ts:1:2 [no-new-comments]'
  exit 1
fi
`, { mode: 0o755 });
  const results = await probe({
    kit: join(import.meta.dirname, '..'), root, scope: '.', broken,
    enabled: ['no-new-comments', 'no-new-suppressions', 'no-disabled-tests'],
  });
  assert.deepEqual(results.filter(r => r.pass).map(r => r.name), ['clean', 'valid']);
  assert.equal(results.length, 8);
  assert.doesNotMatch(JSON.stringify(results), /private fixture/);
  assert.equal(readFileSync(join(root, broken.path), 'utf8'), original);
  assert.equal(readFileSync(join(root, broken.contract), 'utf8'), 'export {};\n');
});
