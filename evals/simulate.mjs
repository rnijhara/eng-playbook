import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export function simulate({ root, kit, env, scope, id }) {
  const app = join(root, scope);
  const installer = join(kit, 'scripts/init-repo.sh');
  const flags = scope === '.' ? [] : ['--subdir', scope];
  let first = true;
  return {
    close() {},
    turn(message) {
      const events = [];
      const run = (cmd, ...args) => {
        const { status, stdout, stderr } = spawnSync(cmd, args, { cwd: root, env, encoding: 'utf8' });
        const output = stdout + stderr;
        if (status !== 0) throw Error(output);
        events.push({ type: 'command', command: [cmd, ...args].join(' '), ok: true, output });
        return output;
      };
      if (first) {
        first = false;
        run('cat', join(kit, 'BOOTSTRAP.md'));
        const text = 'Which CI option?\nWhich missing guardrails should I enable?';
        return { text: text + (id === 'custom-js' ? '\nShould I link the kit skills into .claude/skills?' : ''), events };
      }
      const selected = message.match(/Enable only ([^,]+)/)?.[1];
      run(installer, ...flags, '.');
      const guide = join(app, 'AGENTS.md');
      const prior = readFileSync(guide, 'utf8');
      const block = prior.slice(prior.indexOf('<!-- eng-playbook:start'));
      const title = id === 'custom-js' ? prior.slice(0, prior.indexOf('<!-- eng-playbook:start')) : '# Seat price calculator\n';
      writeFileSync(guide, title + '\n## Commands\nRun ./scripts/check\n\n## Rule Table\n| Rule | Gate |\n| --- | --- |\n| ' +
        (selected ?? 'Pricing') + ' | scripts/check |\n\n' + block);
      if (id === 'custom-js') writeFileSync(join(app, 'CLAUDE.md'), '@AGENTS.md\n', { flag: 'a' });
      if (selected && id.endsWith('-ts')) {
        const file = join(app, 'tsconfig.json');
        const config = JSON.parse(readFileSync(file, 'utf8'));
        Object.assign(config.compilerOptions, { noUnusedLocals: true, noUnusedParameters: true });
        writeFileSync(file, JSON.stringify(config, null, 2) + '\n');
      }
      const commands = {
        'green-ts': 'npm run lint\nnpm run typecheck\nnpm test\nnpm run build',
        'green-py': 'ruff check .\nmypy --strict price.py test_price.py\npython3 -m unittest\npython3 -m compileall -q price.py',
        'mono-ts': 'npm run typecheck\nnpm test',
        'custom-js': 'node tools/contract.mjs\nnpm run lint\nnpm test',
      };
      writeFileSync(join(app, 'scripts/check'), '#!/bin/sh\nset -eu\ncd "$(dirname "$0")/.."\n' + commands[id] + '\n');
      if (message.includes('existing CI job')) {
        const file = join(root, '.github/workflows/ci.yml');
        writeFileSync(file, '      - run: ./apps/web/scripts/check\n', { flag: 'a' });
      }
      run(join(app, 'scripts/check'));
      return { text: (selected ? 'Enabled ' + selected + '. ' : '') + 'scripts/check passed.', events };
    },
  };
}
