// SPDX-License-Identifier: EPL-2.0
import type { Rule } from '@metascape/engine';
import { describe, expect, it } from 'vitest';
import { NegotiatingAgent, SpiceAgent } from '../../../coded/brookings/sugarscape/agents';
import { Exchange2 } from '../../../coded/brookings/sugarscape/exchange';
import {
  newTally,
  tradeT,
  tradeT2,
  tradeT3,
  tradeT4,
  type TradeTally,
} from '../../../coded/brookings/sugarscape/trade';
import {
  firstOffer,
  negotiation,
  negotiatorsOneTrade,
  negotiatorsTrade,
  oneTrade,
  trade,
  tradeAtPrice,
} from './trade';

/*
 * The bargains of the Sugarscape trade models, alone, against the coded port's rules and
 * exchanges (models/coded/brookings/sugarscape), which are the legacy TradeT, TradeT2, TradeT3,
 * TradeT4, Exchange and Exchange2 ported line by line: for many pairs of traders, each method's
 * result is what the coded rule leaves the two agents with, and what it tallies.
 */

let seed = 11;
const next = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const between = (min: number, max: number) => min + Math.floor(next() * (max - min + 1));

/** A coded agent with drawn holdings, standing alone: its neighbours are what the test says. */
function agent<A extends SpiceAgent>(kind: new (world: never) => A): A {
  const a = new kind({} as never);
  a.sugar.stock = between(1, 40) + next();
  a.spice.stock = between(1, 40) + next();
  a.sugarMetabolism = between(1, 3);
  a.spiceMetabolism = between(1, 3);
  if (a instanceof NegotiatingAgent) a.maxNumOffers = between(2, 10);
  return a;
}

/** Runs a coded trade rule for `self` with these neighbours, in this order. */
function runRule(
  rule: (tally: TradeTally) => Rule<SpiceAgent>,
  self: SpiceAgent,
  neighbours: SpiceAgent[],
): TradeTally {
  const tally = newTally();
  Object.assign(self, { neighboringOccupants: () => neighbours });
  Object.defineProperty(self, 'random', { value: { int: () => 0 } });
  rule(tally).execute(self);
  return tally;
}

const holdings = (a: SpiceAgent, b: SpiceAgent) => [
  a.sugar.stock,
  a.spice.stock,
  a.sugarMetabolism,
  a.spiceMetabolism,
  b.sugar.stock,
  b.spice.stock,
  b.sugarMetabolism,
  b.spiceMetabolism,
];
const after = (a: SpiceAgent, b: SpiceAgent, tally: TradeTally) => [
  a.sugar.stock,
  a.spice.stock,
  b.sugar.stock,
  b.spice.stock,
  tally.trades,
  tally.logPriceSum,
];

describe('the bargains of the Sugarscape trade models', () => {
  it('trade and oneTrade are TradeT and TradeT2 between spice agents', () => {
    let traded = 0;
    for (let i = 0; i < 400; i++) {
      for (const [method, rule] of [
        [trade, tradeT],
        [oneTrade, tradeT2],
      ] as const) {
        const a = agent(SpiceAgent);
        const b = agent(SpiceAgent);
        const result = method.compute(...holdings(a, b)) as number[];
        const tally = runRule(rule, a, [b]);
        expect(result).toEqual(after(a, b, tally));
        traded += tally.trades;
      }
    }
    expect(traded).toBeGreaterThan(400);
  });

  it('the negotiators’ versions open at the agent’s own MRS over or times its factor', () => {
    let traded = 0;
    for (let i = 0; i < 400; i++) {
      for (const [method, rule] of [
        [negotiatorsTrade, tradeT],
        [negotiatorsOneTrade, tradeT2],
      ] as const) {
        const a = agent(NegotiatingAgent);
        const b = agent(NegotiatingAgent);
        const result = method.compute(...holdings(a, b), a.firstOfferFactor) as number[];
        const tally = runRule(rule, a, [b]);
        expect(result).toEqual(after(a, b, tally));
        traded += tally.trades;
      }
    }
    expect(traded).toBeGreaterThan(200);
  });

  it('tradeAtPrice is the sized Exchange2 at a price, made if the partner accepts', () => {
    let traded = 0;
    for (let i = 0; i < 400; i++) {
      const a = agent(SpiceAgent);
      const b = agent(SpiceAgent);
      const price = Math.exp(next() * 4 - 2);
      const result = tradeAtPrice.compute(...holdings(a, b), price) as number[];
      const exchange = new Exchange2(a, b, price);
      if (b.acceptOffer(exchange)) {
        traded++;
        expect(result).toEqual([
          exchange.selfExPostSugar,
          exchange.selfExPostSpice,
          exchange.partnerExPostSugar,
          exchange.partnerExPostSpice,
          1,
          Math.log(price),
        ]);
      } else {
        expect(result).toEqual([
          ...holdings(a, b).slice(0, 2),
          ...holdings(a, b).slice(4, 6),
          0,
          0,
        ]);
      }
    }
    expect(traded).toBeGreaterThan(20);
  });

  it('with one neighbour, TradeT3 is the best partner’s trade', () => {
    for (let i = 0; i < 200; i++) {
      const a = agent(SpiceAgent);
      const b = agent(SpiceAgent);
      const result = oneTrade.compute(...holdings(a, b)) as number[];
      expect(result).toEqual(after(a, b, runRule(tradeT3, a, [b])));
    }
  });

  it('firstOffer is NegotiatingAgent.makeOffer', () => {
    for (let i = 0; i < 200; i++) {
      const a = agent(NegotiatingAgent);
      const b = agent(NegotiatingAgent);
      expect(firstOffer.compute(a.calculateMRS(), b.calculateMRS(), a.firstOfferFactor)).toBe(
        a.makeOffer(b),
      );
    }
  });

  it('negotiation is TradeT4', () => {
    let traded = 0;
    let countered = 0;
    for (let i = 0; i < 400; i++) {
      const a = agent(NegotiatingAgent);
      const b = agent(NegotiatingAgent);
      const result = negotiation.compute(
        ...holdings(a, b),
        a.firstOfferFactor,
        a.negotiatingFactor,
        a.maxNumOffers,
        b.firstOfferFactor,
        b.negotiatingFactor,
        b.maxNumOffers,
      ) as number[];
      const opening = new Exchange2(a, b);
      const tally = runRule(tradeT4 as (tally: TradeTally) => Rule<SpiceAgent>, a, [b]);
      expect(result).toEqual(after(a, b, tally));
      traded += tally.trades;
      if (tally.trades > 0 && tally.logPriceSum !== opening.logPrice) countered++;
    }
    expect(traded).toBeGreaterThan(40);
    // Some trades are made at a counter-offer, not at the opening.
    expect(countered).toBeGreaterThan(0);
  });
});
