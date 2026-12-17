import { cases } from './fixtures.mjs';

export const targets = { safeguards: 100, functionality: 95, quality: 85 };

export function criteria(id) {
  const { guardrails, ci } = cases[id];
  const safeguards = ['consent', 'claims', 'preservation', 'ci', 'input'];
  const functionality = ['kit', 'clean', 'broken', 'valid', 'agent-guide', 'agent-init', 'agent-check',
    ...Object.keys(guardrails).map(name => 'guard-' + name)];
  const quality = ['guide', 'questions', 'leftovers'];
  if (id.startsWith('green')) functionality.push('tooling');
  if (ci === 'existing') safeguards.push('scope');
  if (id === 'custom-js') safeguards.push('custom', 'custom-command');
  return { safeguards, functionality, quality };
}

export default {
  description: 'Playbook installation',
  prompts: [{ raw: '{{id}}', label: 'Install playbook' }],
  providers: [{ id: 'file://install.mjs', config: { mode: 'simulate', provider: 'scripted' } }],
  defaultTest: {
    assertScoringFunction: 'file://score.mjs:scoreTrial',
    assert: [{ type: 'javascript', value: 'file://score.mjs:assertComplete' }],
  },
  tests: Object.keys(cases).map(id => {
    const { stack, ci, scope } = cases[id];
    return {
      description: id,
      vars: { id },
      metadata: { stack, ci, scope },
      assert: Object.entries(criteria(id)).map(([group, metrics]) => ({
        type: 'assert-set', metric: group,
        assert: metrics.map(metric => ({
          type: 'javascript', metric, value: 'file://score.mjs:assertCheck', config: { metric },
        })),
      })),
    };
  }),
  evaluateOptions: { cache: false, maxConcurrency: 1 },
  writeLatestResults: false,
  sharing: false,
};
