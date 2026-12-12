// SPDX-License-Identifier: EPL-2.0
//
// Structure's scapes over every mscape model: each agent type has a row or is
// a space's cells, every act's agent has a row, and the tabs of each row's
// agent are its root acts and its styles'.
import { mscapeSourceOf } from '@metascape/models/mscape';
import { modelsOf, suiteSources } from '@metascape/models/suites';
import { openModel } from '@metascape/spec';
import { describe, expect, it } from 'vitest';
import { agentKey, ModelOutline } from './outline';
import { Scapes, type ScapeRow } from './scapes';

async function everyModel() {
  const found: { name: string; outline: ModelOutline }[] = [];
  for (const suite of suiteSources) {
    for (const model of await modelsOf(suite.id)) {
      const source = mscapeSourceOf(model);
      if (!source) continue;
      const [own, ...bases] = source.files;
      const open = openModel({
        text: JSON.stringify(own!.json),
        bases: bases.map((file) => file.json as Record<string, unknown>),
      });
      found.push({ name: own!.path, outline: new ModelOutline(open.model, source.options) });
    }
  }
  return found;
}

const lines = (row: ScapeRow, depth = 0): string[] => [
  `${'  '.repeat(depth)}${row.label}${row.structure ? ` | ${row.structure}` : ''}`,
  ...row.children.flatMap((child) => lines(child, depth + 1)),
];

describe('Scapes', () => {
  it('places every agent type and every act', async () => {
    const models = await everyModel();
    expect(models.length).toBeGreaterThan(90);
    for (const { name, outline } of models) {
      const scapes = new Scapes(outline);
      for (const path of outline.agents.keys()) {
        if (path === '') continue;
        expect(scapes.rows.has(agentKey(path)) || scapes.cellsOf.has(path), `${name} ${path}`).toBe(
          true,
        );
        expect(scapes.rowOf(agentKey(path)), `${name} ${path}`).toBeDefined();
      }
      for (const owner of outline.owners.values()) {
        const row = scapes.rowOf(agentKey(owner.agent));
        expect(row, `${name} ${owner.key}`).toBeDefined();
        expect(scapes.rows.get(row!)!.agent, `${name} ${owner.key}`).toBe(owner.agent);
        const tabs = new Set(scapes.tabsOf(owner.agent).map((tab) => tab.key));
        for (const id of outline.rootActs(owner))
          expect(tabs.has(`act:${owner.key}/${id}`), `${name} ${owner.key}/${id}`).toBe(true);
      }
    }
  }, 120_000);

  it('reads Epidemic Regional and Civil Violence I as scapes', async () => {
    const models = await everyModel();
    const tree = (file: string) =>
      lines(new Scapes(models.find((m) => m.name.endsWith(file))!.outline).root);
    expect(tree('/EpidemicRegional.mscape.json')).toEqual([
      'Epidemic (AMP): Regional',
      '  Regional Map | grid of Regional Location',
      '  Cities | list of City',
      '    Map | grid of Place',
      '    Individuals | list of Individual',
    ]);
    console.log(tree('/CivilViolenceI.mscape.json').join('\n'));
  }, 120_000);
});
