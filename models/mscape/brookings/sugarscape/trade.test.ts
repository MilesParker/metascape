// SPDX-License-Identifier: EPL-2.0
import { type Model, RootScape } from '@metascape/engine';
import { checkModel, compileModel } from '@metascape/spec';
import { describe, expect, it } from 'vitest';
import {
  gasIVa,
  gasIVb,
  gasIVc,
  gasIVd,
  gasIVe,
  gasIVf,
  gasIVg,
  gasIVh,
  gasIVi,
} from '../../../coded/brookings/sugarscape/chapter-4';
import { type AnyModel, expectSameModels, type Params, seeds } from '../../../catalog/compare';
import { mscapeSourceOf } from '../../../catalog/mscape';
import { modelsOf } from '../../../catalog/suites';

/*
 * The Sugarscape trade models IV-a to IV-i, and IV-e, written in mscape models, against the
 * coded ports. The bargains are the suite's value methods, tested alone against the coded rules
 * in models/methods/brookings/sugarscape; here the models are compared statistically, as the runs
 * are not the same run, and what the acts do with a bargain and a newborn is checked on its own.
 */

const models = (await modelsOf('brookings-sugarscape')) as Model[];
const named = (prefix: string) => models.find((m) => m.name.startsWith(`${prefix}:`))!;
const IV1 = named('Sugarscape IV-1');
const IVa = named('Sugarscape IV-a');
const IVb = named('Sugarscape IV-b');
const IVc = named('Sugarscape IV-c');
const IVd = named('Sugarscape IV-d');
const IVe = named('Sugarscape IV-e');
const IVf = named('Sugarscape IV-f');
const IVg = named('Sugarscape IV-g');
const IVh = named('Sugarscape IV-h');
const IVi = named('Sugarscape IV-i');
const source = (m: Model) => mscapeSourceOf(m)!;
const flat = (m: Model) => source(m).model;

const PAIRS: readonly [AnyModel, Model, string][] = [
  [gasIVa, IVa, 'spiceAgent'],
  [gasIVb, IVb, 'spiceAgent'],
  [gasIVc, IVc, 'spiceAgent'],
  [gasIVd, IVd, 'negotiatingAgent'],
  [gasIVe, IVe, 'sexualSpiceAgent'],
  [gasIVf, IVf, 'sexualSpiceAgent'],
  [gasIVg, IVg, 'sexualSpiceAgent'],
  [gasIVh, IVh, 'sexualSpiceAgent'],
  [gasIVi, IVi, 'sexualSpiceAgent'],
];

/** What the test reads of an interpreted agent. */
interface Holder {
  readonly values: unknown[];
  readonly info: { readonly attribute: Map<string, { readonly index: number }> };
  readonly hostCell?: { readonly x: number; readonly y: number };
}
const value = (holder: Holder, attribute: string) =>
  holder.values[holder.info.attribute.get(attribute)!.index] as number;
const agentsOf = (root: RootScape, plural: string) =>
  root.scapes.find((scape) => scape.name === plural)!.members as unknown as Holder[];
const total = (agents: readonly Holder[], attribute: string) =>
  agents.reduce((sum, agent) => sum + value(agent, attribute), 0);

describe('Sugarscape IV-a to IV-i, written in mscape models', () => {
  it('pass the checker without a diagnostic, with the suite’s value methods', () => {
    expect([...source(IVa).options.methods!.keys()].sort()).toEqual([
      'firstOffer',
      'negotiation',
      'negotiatorsOneTrade',
      'negotiatorsTrade',
      'oneTrade',
      'trade',
      'tradeAtPrice',
    ]);
    for (const [, model] of PAIRS) {
      expect(checkModel(flat(model), undefined, source(model).options.methods), model.name).toEqual(
        [],
      );
    }
  });

  it('are listed after IV-1, in the order of the book, with the parameters of the coded ports', () => {
    const names = models.map((m) => m.name);
    expect(names.slice(names.indexOf(IV1.name))).toEqual([
      IV1.name,
      ...PAIRS.map(([, model]) => model.name),
    ]);
    for (const [coded, mscape] of PAIRS) {
      expect(mscape.name, coded.name).toBe(coded.name.replace(' (coded)', ''));
      // The lattice's size is a parameter here; the coded port's is a constant.
      const own = Object.keys(mscape.parameters).filter((name) => !name.startsWith('lattice.'));
      expect(own, mscape.name).toEqual(Object.keys(coded.parameters));
      for (const name of own) {
        expect(mscape.parameters[name]!.default, `${mscape.name}: ${name}`).toEqual(
          (coded.parameters as Params)[name]!.default,
        );
      }
    }
    // The spice agent, and the negotiating agent of IV-e to IV-i, are only inherited from.
    expect(Object.keys(flat(IVa).agents!)).toEqual(['spiceAgent', 'spiceCell']);
    expect(Object.keys(flat(IVd).agents!)).toEqual(['spiceCell', 'negotiatingAgent']);
    for (const model of [IVe, IVf, IVi]) {
      expect(Object.keys(flat(model).agents!)).toEqual(['spiceCell', 'sexualSpiceAgent']);
    }
  });

  it('are overlays: each differs from the one it builds on in its bargain or how it trades', () => {
    type Acts = Record<string, { kind: string; function?: string }>;
    const acts = (m: Model, agent: string) => (flat(m).agents![agent] as { acts: Acts }).acts;
    expect(acts(IVa, 'spiceAgent')['bargain']!.function).toBe('trade');
    expect(acts(IVb, 'spiceAgent')['bargain']!.function).toBe('oneTrade');
    expect(Object.keys(acts(IVb, 'spiceAgent'))).toEqual(Object.keys(acts(IVa, 'spiceAgent')));
    expect(acts(IVc, 'spiceAgent')['bargain']).toBeUndefined();
    expect(acts(IVc, 'spiceAgent')['otherTrade']!.function).toBe('tradeAtPrice');
    expect(acts(IVd, 'negotiatingAgent')['bargain']!.function).toBe('negotiation');
    expect(acts(IVe, 'sexualSpiceAgent')['trade']).toBeUndefined();
    expect(acts(IVf, 'sexualSpiceAgent')['bargain']!.function).toBe('negotiatorsTrade');
    expect(acts(IVg, 'sexualSpiceAgent')['bargain']!.function).toBe('negotiatorsOneTrade');
    expect(acts(IVh, 'sexualSpiceAgent')['firstTrade']!.function).toBe('negotiatorsOneTrade');
    expect(acts(IVi, 'sexualSpiceAgent')['bargain']!.function).toBe('negotiation');
    // IV-d has no growback; IV-1 and IV-e do.
    const rules = (m: Model) =>
      Object.values(acts(m, 'spiceCell')).filter((act) => act.kind === 'rule');
    expect(rules(IVd)).toEqual([]);
    expect(rules(IVe)).toHaveLength(1);
  });

  it('move goods between the two traders and keep the totals', () => {
    // IV-a with only its trade rule running: every other rule is picked for no agent.
    const model = JSON.parse(JSON.stringify(flat(IVa))) as ReturnType<typeof flat>;
    const agentActs = model.agents!['spiceAgent']!.acts as Record<string, { pick?: number }>;
    for (const rule of ['movement', 'harvest', 'metabolism', 'starvation'])
      agentActs[rule]!.pick = 0;
    (model.agents!['spiceCell']!.acts as Record<string, { pick?: number }>)['growBack']!.pick = 0;
    const onlyTrade = compileModel(model, source(IVa).options);
    for (const seed of seeds(4)) {
      const root = new RootScape(onlyTrade, { seed });
      const before = agentsOf(root, 'Spice Agents').map((agent) => [
        value(agent, 'sugar'),
        value(agent, 'spice'),
      ]);
      root.run(1);
      const after = agentsOf(root, 'Spice Agents');
      expect(after.length).toBe(before.length);
      expect(total(after, 'trades')).toBeGreaterThan(100);
      const sum = (i: number) => before.reduce((s, held) => s + held[i]!, 0);
      expect(total(after, 'sugar')).toBeCloseTo(sum(0), 6);
      expect(total(after, 'spice')).toBeCloseTo(sum(1), 6);
      // Partners are set as well as the agent whose rule ran: more agents hold other stocks than made trades.
      const changed = after.filter((agent, i) => value(agent, 'sugar') !== before[i]![0]);
      const traders = after.filter((agent) => value(agent, 'trades') > 0);
      expect(changed.length).toBeGreaterThan(traders.length);
      expect(root.data.latest('spiceAgent.trades.sum')).toBe(total(after, 'trades'));
      expect(root.data.latest('formula.meanLogPrice.0')).toBeCloseTo(
        total(after, 'logPrices') / total(after, 'trades'),
        12,
      );
    }
  });

  it('give each newborn what PromiscuousSpiceReprod gives it', () => {
    let born = 0;
    // Births are few: agents are fertile only while they hold their initial endowments.
    for (const seed of seeds(4)) {
      const root = new RootScape(IVe, { seed });
      for (let period = 0; period < 30; period++) {
        root.run(1);
        for (const child of agentsOf(root, 'Sexual Spice Agents').filter(
          (agent) => value(agent, 'age') === 0,
        )) {
          born++;
          // The mate's shares, half its endowments; the agent's own are lost, as in the legacy rule.
          expect(value(child, 'sugar')).toBeGreaterThanOrEqual(0);
          expect(value(child, 'sugar')).toBeLessThanOrEqual(15);
          expect(value(child, 'spice')).toBeGreaterThanOrEqual(0);
          expect(value(child, 'spice')).toBeLessThanOrEqual(15);
          expect(child.hostCell).toBeDefined();
          expect(value(child, 'initialSugarEndowment')).toBeLessThanOrEqual(30);
          expect(value(child, 'initialSpiceEndowment')).toBeLessThanOrEqual(30);
          expect(value(child, 'vision')).toBe(10);
          expect(value(child, 'maxNumOffers')).toBeGreaterThanOrEqual(2);
          expect(value(child, 'maxNumOffers')).toBeLessThanOrEqual(10);
          expect(value(child, 'deathAge')).toBeGreaterThanOrEqual(60);
          expect(value(child, 'deathAge')).toBeLessThanOrEqual(100);
        }
        const cells = agentsOf(root, 'Sexual Spice Agents').map(
          (agent) => `${agent.hostCell!.x},${agent.hostCell!.y}`,
        );
        expect(new Set(cells).size).toBe(cells.length);
      }
    }
    expect(born).toBeGreaterThan(5);
  });

  it('are deterministic by seed', () => {
    for (const [, model] of PAIRS) {
      const csv = (seed: number) => {
        const root = new RootScape(model, { seed });
        root.run(6);
        return root.data.toCSV();
      };
      expect(csv(2), model.name).toBe(csv(2));
      expect(csv(2), model.name).not.toBe(csv(3));
    }
  });

  it('match the coded models over many seeds', { timeout: 600_000 }, () => {
    for (const [coded, mscape, agent] of PAIRS) {
      const stocks = {
        population: { coded: 'population', mscape: `${agent}.count`, floor: 1 },
        sugar: { coded: 'sugar.mean', mscape: `${agent}.sugar.mean`, floor: 1 },
        spice: { coded: 'spice.mean', mscape: `${agent}.spice.mean`, floor: 1 },
      };
      const trades = {
        trades: { coded: 'trades', mscape: `${agent}.trades.sum`, floor: 1 },
        meanLogPrice: { coded: 'meanLogPrice', mscape: 'formula.meanLogPrice.0', floor: 0.02 },
      };
      // IV-d's landscape is eaten out by about period 20, and IV-e to IV-i die out by about 60,
      // with few trades left by 40: the mean log price is compared while there are trades.
      const [periods, pricedTo] =
        mscape === IVd
          ? [[5, 10, 20], 10]
          : agent === 'sexualSpiceAgent'
            ? [[5, 20, 40], 20]
            : [[10, 40, 80], 80];
      const trading = mscape !== IVe;
      expectSameModels({
        coded,
        mscape,
        seeds: seeds(16),
        periods,
        measures: trading ? { ...stocks, trades: trades.trades } : stocks,
      });
      if (trading) {
        expectSameModels({
          coded,
          mscape,
          seeds: seeds(16),
          periods: periods.filter((p) => p <= pricedTo),
          measures: { meanLogPrice: trades.meanLogPrice },
        });
      }
    }
  });
});
