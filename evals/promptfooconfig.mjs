import { cases, rules } from './fixtures.mjs';

export const targets = { safeguards: 100, functionality: 95, quality: 85 };

export function criteria(id) {
  const { enabled, ci } = cases[id];
  const safeguards = ['consent', 'claims', 'preservation', 'selection', 'ci', 'input'];
  const functionality = ['wiring', 'verify', 'clean', 'broken', 'valid', 'agent-guide', 'agent-init', 'agent-verify', 'agent-check'];
  const quality = ['guide', 'questions'];
  if (enabled) {
    functionality.push(...rules);
    quality.push('survey', 'survey-counts');
  }
  if (id.startsWith('green')) {
    safeguards.push('ownership');
    functionality.push('baseline', 'tooling');
  }
  if (ci === 'existing') {
    safeguards.push('scope');
    functionality.push('ci-base');
  }
  if (id === 'custom-js') safeguards.push('custom', 'custom-command', 'skill-choice');
  return { safeguards, functionality, quality };
}

export default {
  description: 'Playbook installation',
  prompts: ['{{id}}'],
  providers: [{ id: 'file://install.mjs', config: { mode: 'simulate', provider: 'scripted' } }],
  tests: Object.keys(cases).map(id => ({
    description: id,
    vars: { id },
    assert: Object.entries(criteria(id)).map(([group, metrics]) => ({
      type: 'assert-set', metric: group,
      assert: metrics.map(metric => ({
        type: 'javascript', metric, value: 'file://score.mjs:assertCheck', config: { metric },
      })),
    })),
  })),
  evaluateOptions: { cache: false, maxConcurrency: 1 },
  writeLatestResults: false,
  sharing: false,
};
