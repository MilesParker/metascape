// SPDX-License-Identifier: EPL-2.0
import { RootScape } from '@metascape/engine';
import { describe, expect, it } from 'vitest';
import {
  BargainerTagged,
  DARK_TAG,
  HIGH,
  LIGHT_TAG,
  LOW,
  MEDIUM,
  type Bargainer,
} from './bargaining';
import { suiteLoaders } from '../../../catalog/suites';

const suite = await suiteLoaders['brookings-classes-coded']!();

const make = (model: (typeof suite.models)[number], seed: number | string = 1) =>
  new RootScape(model as never, { seed, parameters: { population: 60 } as never });
const agents = (root: RootScape) => [...root.findScape<Bargainer>('agents')];

describe('Emergence of Classes', () => {
  it('has nine models, with unique names and provenance', () => {
    expect(suite.models).toHaveLength(9);
    expect(new Set(suite.models.map((m) => m.name)).size).toBe(9);
    for (const m of suite.models) {
      expect(m.provenance?.lineage?.at(-1)?.source).toContain('edu.brook.classes.');
      expect(m.provenance?.authors).toContain('Axtell');
    }
  });

  for (const model of suite.models) {
    describe(model.name, () => {
      it('runs 40 periods with valid memories', () => {
        const root = make(model);
        root.run(40);
        expect(root.iteration).toBe(40);
        for (const a of agents(root)) {
          expect(a.memorySize).toBeGreaterThanOrEqual(1);
          expect(a.oldestMemory).toBeLessThan(a.memorySize);
          for (const s of a.strategyMemory) expect([LOW, MEDIUM, HIGH]).toContain(s);
          if (a instanceof BargainerTagged) {
            expect(a.opponentMemory).toHaveLength(a.memorySize);
            expect(a.opponentMemory.includes(a)).toBe(false);
          }
        }
        const last =
          root.data.latest('low') + root.data.latest('medium') + root.data.latest('high');
        expect(last).toBe(60);
      });

      it('is deterministic by seed', () => {
        const run = (seed: number) => {
          const root = make(model, seed);
          root.run(30);
          return root.data.toCSV();
        };
        expect(run(5)).toBe(run(5));
        expect(run(5)).not.toBe(run(6));
      });

      it('only references recorded series in its views', () => {
        const root = make(model);
        const known = new Set(root.data.series.map((s) => s.id));
        for (const v of root.allViews) {
          if (v.type === 'timeSeries') for (const id of v.series) expect(known.has(id)).toBe(true);
        }
        expect(root.allViews.some((v) => v.type === 'continuous')).toBe(true);
      });
    });
  }

  it('Figures 2 and 3 use a memory of exactly 20; figure 3 starts with low or high only', () => {
    const f2 = make(suite.models.find((m) => m.name.endsWith('Figure 2 (coded)'))!);
    expect(agents(f2).every((a) => a.memorySize === 20)).toBe(true);
    const f3 = make(suite.models.find((m) => m.name.endsWith('Figure 3 (coded)'))!);
    for (const a of agents(f3)) expect(a.strategyMemory.includes(MEDIUM)).toBe(false);
  });

  it('applies the start rules of figures 7, 8 and 9', () => {
    const by = (n: string) => make(suite.models.find((m) => m.name.endsWith(`${n} (coded)`))!);
    const tagged = (root: RootScape) => agents(root) as BargainerTagged[];
    for (const a of tagged(by('Figure 7'))) {
      if (a.tag !== LIGHT_TAG) continue;
      a.opponentMemory.forEach((o, i) => {
        if (o.tag === LIGHT_TAG) expect(a.strategyMemory[i]).not.toBe(MEDIUM);
      });
    }
    for (const n of ['Figure 8', 'Figure 9']) {
      for (const a of tagged(by(n))) {
        a.opponentMemory.forEach((o, i) => {
          if (o.tag === a.tag) return;
          expect(a.strategyMemory[i]).toBe(a.tag === LIGHT_TAG ? LOW : HIGH);
        });
        if (n === 'Figure 9' && a.tag === LIGHT_TAG) {
          a.opponentMemory.forEach((o, i) => {
            if (o.tag === LIGHT_TAG) expect(a.strategyMemory[i]).not.toBe(MEDIUM);
          });
        }
        expect(a.countIntra() + a.countInter()).toBe(a.memorySize);
      }
    }
    expect(tagged(by('Figure 8')).some((a) => a.tag === DARK_TAG)).toBe(true);
  });

  it('Peyton uses its own payoffs', () => {
    const root = make(suite.models.find((m) => m.name.endsWith('Peyton (coded)'))!);
    expect(root.parameters).toMatchObject({ lowPayoff: 0.1, mediumPayoff: 0.3, highPayoff: 0.5 });
  });

  it('Figure 2 settles on mostly medium (fair) demands', () => {
    const root = new RootScape(
      suite.models.find((m) => m.name.endsWith('Figure 2 (coded)')) as never,
      {
        seed: 3,
      },
    );
    root.run(600);
    expect(root.data.latest('medium')).toBeGreaterThan(50);
  });
});
