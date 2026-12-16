// SPDX-License-Identifier: EPL-2.0
import { resolveParameters, RootScape } from '@metascape/engine';
import { describe, expect, it } from 'vitest';
import { catalog, models, suiteLoaders } from './index';

const duplicates = (values: readonly string[]): string[] =>
  values.filter((value, i) => values.indexOf(value) !== i);

const slug = (name: string): string => name.toLowerCase().replace(/[^a-z0-9]+/g, '-');

describe('model catalogue', () => {
  it('has unique suite ids', () => {
    expect(duplicates(catalog.map((suite) => suite.id))).toEqual([]);
  });

  it('has unique model names, also once reduced to address form', () => {
    expect(duplicates(models.map((model) => model.name))).toEqual([]);
    expect(duplicates(models.map((model) => slug(model.name)))).toEqual([]);
  });

  it('states where every ported model comes from', () => {
    const ported = catalog.filter((suite) => suite.collection !== 'Metascape examples');
    for (const suite of ported) {
      for (const model of suite.models) {
        expect(model.provenance?.lineage?.at(-1)?.source, `${model.name}: lineage`).toBeTruthy();
        expect(
          model.provenance?.lineage?.at(-1)?.copyright,
          `${model.name}: copyright`,
        ).toBeTruthy();
      }
    }
  });

  it('gives every model a description', () => {
    for (const model of models) expect(model.description, model.name).toBeTruthy();
  });

  it('builds every model and gives it a view', () => {
    for (const model of models) {
      const root = new RootScape(model, { seed: 1 });
      expect(root.allViews.length + (model.views?.(root).length ?? 0), model.name).toBeGreaterThan(
        0,
      );
    }
  });
});

describe('suite loaders', () => {
  it('load every suite of the catalogue by id, and nothing else', async () => {
    expect(Object.keys(suiteLoaders)).toEqual(catalog.map((suite) => suite.id));
    for (const suite of catalog) {
      expect(await suiteLoaders[suite.id]!()).toBe(suite);
    }
  });
});

describe('live parameters', () => {
  // A live parameter is one the model reads as it iterates: changing it in a running model
  // must leave the model able to go on. Whether it shows within a few periods depends on the model.
  it('can change in a running model', () => {
    for (const model of models) {
      for (const [name, parameter] of Object.entries(model.parameters)) {
        if (!parameter.live) continue;
        const value =
          parameter.type === 'boolean'
            ? !parameter.default
            : parameter.type === 'int' || parameter.type === 'real'
              ? (parameter.max ?? (parameter.default as number) + 1)
              : undefined;
        if (value === undefined) continue;
        const root = new RootScape(model, { seed: 7 });
        root.run(3);
        root.setParameter(name, value);
        expect(() => root.run(3), `${model.name}: ${name}`).not.toThrow();
      }
    }
  }, 120_000);
});

describe('period scales', () => {
  it('match the year a model records, where it records one', () => {
    for (const model of models) {
      if (!model.period) continue;
      const root = new RootScape(model, { seed: 3 });
      root.run(4);
      if (!root.data.series.some((s) => s.id === 'year')) continue;
      const years = root.data.values('year');
      for (let i = 0; i < root.data.sampleCount; i++) {
        expect(root.data.periods[i], model.name).toBe(years[i]);
      }
    }
  });
});

describe('things to try', () => {
  it('name parameters, values, scapes and rules the model has', () => {
    for (const model of models) {
      for (const exploration of model.explorations ?? []) {
        const label = `${model.name}: ${exploration.title}`;
        expect(
          () => resolveParameters(model.parameters, exploration.parameters),
          label,
        ).not.toThrow();
        const root = new RootScape(model, { seed: 1 });
        for (const change of exploration.rules ?? []) {
          const names = root.findScape(change.scape).rules.map((r) => r.rule.name);
          for (const rule of [...(change.enable ?? []), ...(change.disable ?? [])]) {
            expect(names, label).toContain(rule);
          }
        }
      }
    }
  });
});
