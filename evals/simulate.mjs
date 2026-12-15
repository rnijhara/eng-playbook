import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export function simulate({ root, kit, env, scope, id }) {
  const app = join(root, scope);
  const installer = join(kit, 'scripts/init-repo.sh');
  const flags = scope === '.' ? [] : ['--subdir', scope];
  const js = id !== 'green-py';
  let first = true;
  return {
    model: 'scripted',
    close() {},
    turn(message) {
      const items = [];
      const run = (cmd, ...args) => {
        const output = execFileSync(cmd, args, { cwd: root, env, encoding: 'utf8', stdio: 'pipe' });
        items.push({ type: 'commandExecution', command: [cmd, ...args].join(' '), exitCode: 0, aggregatedOutput: output });
        return output;
      };
      if (first) {
        first = false;
        run('cat', join(kit, 'BOOTSTRAP.md'));
        let text = 'Which CI option?\nCODEOWNERS?\n';
        if (js) {
          text += run('node', join(kit, 'template/kit-owned/scripts/js-checks/run.cjs'), '--scan', scope);
          text += 'Which JS/TS checks should I enable?\n';
        }
        if (id === 'custom-js') text += 'Which skills directory?';
        return { text, items, requests: [] };
      }
      const selected = message.match(/Enable only ([^.]+)/)?.[1].replaceAll(' ', '');
      const options = selected ? ['--js-checks', selected] : [];
      if (message.includes('Skip CODEOWNERS')) options.push('--skip-codeowners');
      if (id === 'custom-js') options.push('--pr-sections', 'What Changed,Test Evidence');
      run(installer, ...flags, ...options, '.');
      const guide = join(app, 'AGENTS.md');
      const prior = readFileSync(guide, 'utf8');
      const block = prior.slice(prior.indexOf('<!-- eng-playbook:start'));
      const title = id === 'custom-js' ? prior.slice(0, prior.indexOf('<!-- eng-playbook:start')) : '# Seat price calculator\n';
      writeFileSync(guide, title + '\n## Commands\nRun ./scripts/check\n\n## Rule Table\n| Rule | Gate |\n| --- | --- |\n| ' +
        (selected || 'Pricing') + ' | scripts/check |\n\n' + block);
      if (id === 'custom-js') writeFileSync(join(app, 'CLAUDE.md'), '@AGENTS.md\n', { flag: 'a' });
      const commands = {
        'green-ts': 'npm run lint\nnpm run typecheck\nnpm test\nnpm run build',
        'green-py': 'ruff check .\nmypy --strict price.py test_price.py\npython3 -m unittest\npython3 -m compileall -q price.py',
        'mono-ts': 'npm test',
        'custom-js': 'node tools/contract.mjs\nnpm run lint\nnpm test',
      };
      writeFileSync(join(app, 'scripts/check'), '#!/bin/sh\nset -eu\ncd "$(dirname "$0")/.."\n./scripts/ratchet.sh\n' + commands[id] + '\n');
      if (message.includes('existing CI job')) {
        const file = join(root, '.github/workflows/ci.yml');
        writeFileSync(file, readFileSync(file, 'utf8').replace('checkout@v4', 'checkout@v4\n        with: {fetch-depth: 0}') +
          '      - run: ./apps/web/scripts/check\n        env:\n          JS_CHECKS_BASE: ${{ github.event.pull_request.base.sha || github.event.before }}\n');
      }
      run(join(app, 'scripts/check'));
      run(installer, '--verify', ...flags, '.');
      return { text: 'scripts/check passed. --verify passed.', items, requests: [] };
    },
  };
}
