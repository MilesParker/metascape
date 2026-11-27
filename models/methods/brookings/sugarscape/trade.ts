// SPDX-License-Identifier: EPL-2.0 AND BSD-3-Clause
//
// The value methods of the Sugarscape suite (models/mscape/brookings/sugarscape): the bargains of
// the trade models IV-a to IV-i, ported by hand from Ascape 5.6.1: edu.brook.sugarscape.Exchange,
// Exchange2, TradeT, TradeT2, TradeT3, TradeT4, SpiceAgent and NegotiatingAgent, by way of the
// coded port in models/coded/brookings/sugarscape (exchange.ts, trade.ts, agents.ts) (R21,
// docs/methods.md).
// Original: Copyright 1998-2007 The Brookings Institution, with revisions by Metascape LLC, and others.
// All rights reserved. Used under the BSD license in LICENSES/brookings-models-license.txt.
// This port: Copyright (c) 2026 Miles Parker and contributors, under EPL-2.0.
//
// The models' acts choose who trades with whom, read the two traders' stocks and metabolisms, and
// set what a bargain returns; these functions only compute. All are pure.
//
// A bargain returns a vector of six: the agent's sugar and spice after it, the partner's sugar and
// spice after it, the number of trades made, and the sum of the natural logs of their prices (the
// legacy charts of trades and of the mean log price, which the legacy code had commented out and
// the coded port restored, are worked out from the last two). "The agent" is the one whose trade
// rule runs; "the partner" its neighbour.
//
// The arithmetic is double precision, as in the coded port; the legacy code's is Java float.
import { defineValueMethod } from '@metascape/spec';

/** `SpiceAgent.aBigNumber`: the MRS of an agent with no sugar. */
const A_BIG_NUMBER = 100000;

/** `Exchange2.MAXNUMOFFERS`: the length of a negotiation's list of offers, less one. */
const MAX_NUM_OFFERS = 20;

/** Responses to an offer in a negotiation (`Exchange2.ACCEPT`, `REJECT`, `COUNTER`). */
const ACCEPT = 0;
const REJECT = 1;
const COUNTER = 2;

/** A trader: what a bargain reads of an agent, and its holdings as the bargain goes. */
interface Trader {
  sugar: number;
  spice: number;
  readonly sugarMetabolism: number;
  readonly spiceMetabolism: number;
  /** For a negotiating agent (`NegotiatingAgent`): what its offers are made by. */
  readonly firstOfferFactor?: number;
  readonly negotiatingFactor?: number;
  readonly maxNumOffers?: number;
}

/** `SpiceAgent.calculateMRS(sugar, spice)`: the MRS at the given holdings (`spice <= 0` gives 1 / 100000). */
function mrsAt(t: Trader, sugar: number, spice: number): number {
  if (sugar <= 0) return A_BIG_NUMBER;
  if (spice <= 0) return 1 / A_BIG_NUMBER;
  return (t.sugarMetabolism * spice) / (t.spiceMetabolism * sugar);
}

/** `SpiceAgent.calculateMRS()`: the MRS now. The legacy test is `spice < 0` here, so no spice gives 0. */
function mrs(t: Trader): number {
  if (t.sugar <= 0) return A_BIG_NUMBER;
  if (t.spice < 0) return 1 / A_BIG_NUMBER;
  return (t.sugarMetabolism * t.spice) / (t.spiceMetabolism * t.sugar);
}

/** `SpiceAgent.calculateUtility(sugar, spice)`: Cobb-Douglas welfare `w1^(m1/mt) * w2^(m2/mt)`. */
function utilityAt(t: Trader, sugar: number, spice: number): number {
  const mt = t.sugarMetabolism + t.spiceMetabolism;
  return Math.pow(sugar, t.sugarMetabolism / mt) * Math.pow(spice, t.spiceMetabolism / mt);
}

/**
 * `makeOffer`: the price an agent opens with. A `SpiceAgent` offers the geometric mean of the two
 * MRSs; a `NegotiatingAgent` (it has a first-offer factor) its own MRS divided by the factor when
 * it is buying sugar (its MRS is the higher), else multiplied by it.
 */
function makeOffer(self: Trader, partner: Trader): number {
  if (self.firstOfferFactor === undefined) return Math.sqrt(mrs(self) * mrs(partner));
  if (mrs(self) > mrs(partner)) return mrs(self) / self.firstOfferFactor;
  return mrs(self) * self.firstOfferFactor;
}

/**
 * `Exchange`: a potential trade between an agent (`self`) and a partner at a price, in units of
 * spice per unit of sugar, with the holdings, welfare gains and MRSs each would have afterwards.
 */
class Exchange {
  price: number;
  logPrice: number;
  sugarQuantity = 0;
  spiceQuantity = 0;
  selfExAnteMRS: number;
  partnerExAnteMRS: number;
  selfExPostMRS = 0;
  partnerExPostMRS = 0;
  selfGainsFromTrade = 0;
  partnerGainsFromTrade = 0;
  selfExPostSugar = 0;
  selfExPostSpice = 0;
  partnerExPostSugar = 0;
  partnerExPostSpice = 0;

  /** At `self`'s opening offer. One unit of the dearer good against `price` (or 1 / price) of the other. */
  constructor(
    readonly self: Trader,
    readonly partner: Trader,
  ) {
    this.selfExAnteMRS = mrs(self);
    this.partnerExAnteMRS = mrs(partner);
    this.price = makeOffer(self, partner);
    this.logPrice = Math.log(this.price);
    if (this.price > 1) {
      this.sugarQuantity = 1.0;
      this.spiceQuantity = this.price;
    } else {
      this.sugarQuantity = this.price;
      this.spiceQuantity = 1.0;
    }
    this.computeExPost();
  }

  /** Holdings, gains and MRSs after the trade, from the current quantities. */
  protected computeExPost(): void {
    const { self, partner } = this;
    if (this.isBuyingSugar()) {
      this.selfExPostSugar = self.sugar + this.sugarQuantity;
      this.selfExPostSpice = self.spice - this.spiceQuantity;
      this.partnerExPostSugar = partner.sugar - this.sugarQuantity;
      this.partnerExPostSpice = partner.spice + this.spiceQuantity;
    } else {
      this.selfExPostSugar = self.sugar - this.sugarQuantity;
      this.selfExPostSpice = self.spice + this.spiceQuantity;
      this.partnerExPostSugar = partner.sugar + this.sugarQuantity;
      this.partnerExPostSpice = partner.spice - this.spiceQuantity;
    }
    this.selfGainsFromTrade =
      utilityAt(self, this.selfExPostSugar, this.selfExPostSpice) -
      utilityAt(self, self.sugar, self.spice);
    this.partnerGainsFromTrade =
      utilityAt(partner, this.partnerExPostSugar, this.partnerExPostSpice) -
      utilityAt(partner, partner.sugar, partner.spice);
    this.selfExPostMRS = mrsAt(self, this.selfExPostSugar, this.selfExPostSpice);
    this.partnerExPostMRS = mrsAt(partner, this.partnerExPostSugar, this.partnerExPostSpice);
  }

  /** `self` values sugar more than the partner does, so gives spice for sugar. */
  isBuyingSugar(): boolean {
    return this.selfExAnteMRS > this.partnerExAnteMRS;
  }

  /** Neither side loses welfare and both quantities are positive. */
  tradeIsValid(): boolean {
    if (!(this.selfGainsFromTrade >= 0 && this.partnerGainsFromTrade >= 0)) return false;
    return this.sugarQuantity > 0 && this.spiceQuantity > 0;
  }
}

/**
 * `Exchange2`: an exchange sized to the largest beneficial and affordable quantity at the price,
 * carrying the history of a negotiation.
 *
 * Kept from the legacy code (the coded port's README, item 13): with no price given, the holdings,
 * gains and MRSs after the trade are those of the one-unit trade `Exchange` computed; the resized
 * quantities only enter `tradeIsValid`. The trade made is the one-unit one.
 */
class Exchange2 extends Exchange {
  iteration = 0;
  /** Offers and counter-offers so far; unused entries are 0. */
  readonly offerList: number[] = new Array<number>(MAX_NUM_OFFERS + 1).fill(0);

  constructor(
    self: Trader,
    partner: Trader,
    price?: number,
    list?: readonly number[],
    count?: number,
  ) {
    super(self, partner);
    if (price === undefined) {
      this.calculateQuantities();
      return;
    }
    this.price = price;
    this.logPrice = Math.log(price);
    this.iteration = count ?? 0;
    if (list && count !== undefined) for (let i = 0; i < count; i++) this.offerList[i] = list[i]!;
    this.selfExAnteMRS = mrs(self);
    this.partnerExAnteMRS = mrs(partner);
    this.calculateQuantities();
    this.computeExPost();
  }

  /** Spice traded that would bring the agent's MRS to 1 at the price. */
  private optSpiceQuantity(t: Trader): number {
    const mr = t.sugarMetabolism / t.spiceMetabolism;
    return (mr * t.spice - t.sugar) / (1.0 + this.price * mr);
  }

  /** The largest beneficial quantities at the price that leave both a period's metabolism. */
  private calculateQuantities(): void {
    const { self, partner, price } = this;
    const selfOpt = Math.abs(this.optSpiceQuantity(self));
    const partnerOpt = Math.abs(this.optSpiceQuantity(partner));
    const minSpice = Math.min(
      selfOpt,
      partnerOpt,
      self.spice - self.spiceMetabolism,
      partner.spice - partner.spiceMetabolism,
    );
    const minSugar = Math.min(
      selfOpt / price,
      partnerOpt / price,
      self.sugar - self.sugarMetabolism,
      partner.sugar - partner.sugarMetabolism,
    );
    if (minSpice <= minSugar * price) {
      this.spiceQuantity = minSpice;
      this.sugarQuantity = this.spiceQuantity / price;
    } else {
      this.sugarQuantity = minSugar;
      this.spiceQuantity = this.sugarQuantity * price;
    }
  }
}

/**
 * `SpiceAgent.acceptOffer`, asked of the partner: a valid trade that makes both better off,
 * between agents valuing the goods differently, and that does not make their MRSs cross.
 */
function acceptOffer(e: Exchange): boolean {
  return (
    e.tradeIsValid() &&
    e.selfGainsFromTrade > 0 &&
    e.partnerGainsFromTrade > 0 &&
    e.selfExAnteMRS !== e.partnerExAnteMRS &&
    !(e.selfExAnteMRS > e.partnerExAnteMRS !== e.selfExPostMRS > e.partnerExPostMRS)
  );
}

/** `NegotiatingAgent.counterOffer`, as in the legacy code. */
function counterOffer(t: Trader, e: Exchange2): number {
  const factor = t.firstOfferFactor!;
  const last = e.iteration > 0 ? e.iteration - 1 : 0;
  if (e.iteration < 1) {
    if (!e.isBuyingSugar()) return Math.min(mrs(t), e.price) / factor;
    return Math.max(mrs(t), e.price) * factor;
  }
  if (e.iteration >= t.maxNumOffers! - 2) return mrs(t);
  if (e.isBuyingSugar()) return e.price + (e.offerList[last]! - e.price) * t.negotiatingFactor!;
  return e.price - (e.price - e.offerList[last]!) * t.negotiatingFactor!;
}

/** `NegotiatingAgent.offerResponse`, as in the legacy code. */
function offerResponse(t: Trader, e: Exchange2): number {
  const m = mrs(t);
  const factor = t.firstOfferFactor!;
  const buying = e.isBuyingSugar();
  const valid = e.tradeIsValid();
  if ((buying && e.price > m * factor && valid) || (!buying && e.price < m / factor && valid)) {
    return ACCEPT;
  }
  if (e.iteration >= t.maxNumOffers! - 2) {
    if ((buying && valid && e.price > m) || (!buying && valid && e.price < m)) return ACCEPT;
  }
  for (let i = e.iteration; i >= 0; i -= 2) if (e.offerList[i] === m) return REJECT;
  if (e.iteration >= t.maxNumOffers! - 1) {
    if ((!buying && valid && e.price <= m) || (buying && valid && e.price >= m)) return ACCEPT;
    return REJECT;
  }
  return COUNTER;
}

/** The two traders of a bargain and its tally. */
class Bargain {
  trades = 0;
  logPrices = 0;
  constructor(
    readonly agent: Trader,
    readonly partner: Trader,
  ) {}

  /** `TradeT.executeTrade`: both parties take the holdings the exchange computed. */
  execute(e: Exchange): void {
    e.self.sugar = e.selfExPostSugar;
    e.self.spice = e.selfExPostSpice;
    e.partner.sugar = e.partnerExPostSugar;
    e.partner.spice = e.partnerExPostSpice;
    this.trades++;
    this.logPrices += e.logPrice;
  }

  result(): number[] {
    const { agent, partner } = this;
    return [agent.sugar, agent.spice, partner.sugar, partner.spice, this.trades, this.logPrices];
  }
}

/** The inputs that say what each trader holds and needs. */
const TRADERS = {
  sugar: { type: 'real', label: 'Sugar', description: "The agent's sugar." },
  spice: { type: 'real', label: 'Spice', description: "The agent's spice." },
  sugarMetabolism: {
    type: 'numeric',
    label: 'Sugar metabolism',
    description: "The agent's sugar metabolism.",
  },
  spiceMetabolism: {
    type: 'numeric',
    label: 'Spice metabolism',
    description: "The agent's spice metabolism.",
  },
  partnerSugar: { type: 'real', label: "Partner's sugar", description: "The partner's sugar." },
  partnerSpice: { type: 'real', label: "Partner's spice", description: "The partner's spice." },
  partnerSugarMetabolism: {
    type: 'numeric',
    label: "Partner's sugar metabolism",
    description: "The partner's sugar metabolism.",
  },
  partnerSpiceMetabolism: {
    type: 'numeric',
    label: "Partner's spice metabolism",
    description: "The partner's spice metabolism.",
  },
} as const;

/** The input of a negotiating agent's first-offer factor. */
const FACTOR = {
  firstOfferFactor: {
    type: 'real',
    label: 'First-offer factor',
    description:
      "What a negotiating agent's opening offer divides or multiplies its MRS by (NegotiatingAgent.firstOfferFactor, 2).",
  },
} as const;

interface TraderArgs {
  readonly sugar: number;
  readonly spice: number;
  readonly sugarMetabolism: number;
  readonly spiceMetabolism: number;
  readonly partnerSugar: number;
  readonly partnerSpice: number;
  readonly partnerSugarMetabolism: number;
  readonly partnerSpiceMetabolism: number;
}

/** The two traders, each a negotiating agent if a first-offer factor is given (the same for both, as in the legacy code). */
function traders(a: TraderArgs, firstOfferFactor?: number): [Trader, Trader] {
  const factor = firstOfferFactor === undefined ? {} : { firstOfferFactor };
  return [
    {
      sugar: a.sugar,
      spice: a.spice,
      sugarMetabolism: a.sugarMetabolism,
      spiceMetabolism: a.spiceMetabolism,
      ...factor,
    },
    {
      sugar: a.partnerSugar,
      spice: a.partnerSpice,
      sugarMetabolism: a.partnerSugarMetabolism,
      spiceMetabolism: a.partnerSpiceMetabolism,
      ...factor,
    },
  ];
}

/**
 * `TradeT`'s bargain with one neighbour: one-unit trades, each at the agent's opening offer worked
 * out again from the holdings of the moment, for as long as the partner accepts (both gain, and
 * their MRSs do not cross).
 */
function repeatedTrade(agent: Trader, partner: Trader): number[] {
  const bargain = new Bargain(agent, partner);
  let exchange = new Exchange(agent, partner);
  while (acceptOffer(exchange)) {
    bargain.execute(exchange);
    exchange = new Exchange(agent, partner);
  }
  return bargain.result();
}

/** `TradeT2`'s bargain: one `Exchange2` at the agent's opening offer, made if the partner accepts. */
function singleTrade(agent: Trader, partner: Trader): number[] {
  const bargain = new Bargain(agent, partner);
  const exchange = new Exchange2(agent, partner);
  if (acceptOffer(exchange)) bargain.execute(exchange);
  return bargain.result();
}

const BARGAIN_OUTPUT =
  "The agent's sugar and spice after the bargain, the partner's sugar and spice, the number of trades made, and the sum of the natural logs of their prices.";

/**
 * `TradeT` (IV-a): trade as in the book, between spice agents, who open at the geometric mean of
 * their MRSs.
 */
export const trade = defineValueMethod(
  {
    label: 'Trade',
    description: `The bargain of TradeT (IV-a) between an agent and one neighbour: one unit of the dearer good at a time, at the geometric mean of their MRSs worked out again before each, for as long as both gain and their MRSs would not cross. ${BARGAIN_OUTPUT}`,
    inputs: TRADERS,
    output: 'real[]',
  },
  (args) => repeatedTrade(...traders(args)),
);

/**
 * `TradeT` between negotiating agents (IV-f): as {@link trade}, but each unit is offered at the
 * agent's own MRS over or times its first-offer factor, as `NegotiatingAgent.makeOffer` overrides
 * `SpiceAgent.makeOffer`, which `Exchange` calls.
 */
export const negotiatorsTrade = defineValueMethod(
  {
    label: 'Trade between negotiators',
    description: `The bargain of TradeT between negotiating agents (IV-f): one unit at a time, as in the book, but each at the agent's own MRS divided by its first-offer factor when it is buying sugar, else multiplied by it (NegotiatingAgent.makeOffer, which the legacy Exchange calls), for as long as both gain and their MRSs would not cross. ${BARGAIN_OUTPUT}`,
    inputs: { ...TRADERS, ...FACTOR },
    output: 'real[]',
  },
  ({ firstOfferFactor, ...args }) => repeatedTrade(...traders(args, firstOfferFactor)),
);

/**
 * `TradeT2` (IV-b, and the best partner in IV-c): one trade with the neighbour, at the geometric
 * mean of the MRSs. The legacy rule meant it as one big trade, but `Exchange2` with no price makes
 * the one-unit trade; its resized quantities only have to be positive.
 */
export const oneTrade = defineValueMethod(
  {
    label: 'One trade',
    description: `The bargain of TradeT2 (IV-b) between an agent and one neighbour: one trade at the geometric mean of their MRSs, if both gain and their MRSs would not cross. Kept legacy behaviour: the legacy Exchange2 sizes the trade to the largest both can afford and benefit from, but with no price given it makes the one-unit trade, the sized quantities only having to be positive. ${BARGAIN_OUTPUT}`,
    inputs: TRADERS,
    output: 'real[]',
  },
  (args) => singleTrade(...traders(args)),
);

/** `TradeT2` between negotiating agents (IV-g, and the best partner in IV-h). */
export const negotiatorsOneTrade = defineValueMethod(
  {
    label: 'One trade between negotiators',
    description: `The bargain of TradeT2 between negotiating agents (IV-g): one trade at the agent's own MRS over or times its first-offer factor (NegotiatingAgent.makeOffer), if both gain and their MRSs would not cross. As in One trade, the trade made is the one-unit one. ${BARGAIN_OUTPUT}`,
    inputs: { ...TRADERS, ...FACTOR },
    output: 'real[]',
  },
  ({ firstOfferFactor, ...args }) => singleTrade(...traders(args, firstOfferFactor)),
);

/**
 * `TradeT3` (IV-c, IV-h), after the trade with the best partner: one trade with another neighbour
 * at the best partner's price, sized as `Exchange2` sizes it when given a price: the largest
 * quantity both can afford, keeping a period's metabolism, and benefit from.
 */
export const tradeAtPrice = defineValueMethod(
  {
    label: 'Trade at a price',
    description: `The second half of TradeT3 (IV-c, IV-h): one trade with a neighbour at a given price, sized as the legacy Exchange2 sizes it when given one, to the largest quantity both can afford with a period's metabolism to spare and that would bring neither past an MRS of 1; made if both gain and their MRSs would not cross. ${BARGAIN_OUTPUT}`,
    inputs: {
      ...TRADERS,
      price: {
        type: 'real',
        label: 'Price',
        description: 'The price, in units of spice for one of sugar.',
      },
    },
    output: 'real[]',
  },
  ({ price, ...args }) => {
    const [agent, partner] = traders(args);
    const bargain = new Bargain(agent, partner);
    const exchange = new Exchange2(agent, partner, price);
    if (acceptOffer(exchange)) bargain.execute(exchange);
    return bargain.result();
  },
);

/**
 * `NegotiatingAgent.makeOffer`: the price a negotiating agent opens with, given its MRS and its
 * partner's. A spice agent's opening, the geometric mean, is acts of the model.
 */
export const firstOffer = defineValueMethod(
  {
    label: 'First offer',
    description:
      "The price a negotiating agent opens with (NegotiatingAgent.makeOffer): its own MRS divided by its first-offer factor when its MRS is above its partner's (it is buying sugar), else multiplied by it.",
    inputs: {
      mrs: { type: 'real', label: 'MRS', description: "The agent's MRS." },
      partnerMrs: { type: 'real', label: "Partner's MRS", description: "The partner's MRS." },
      ...FACTOR,
    },
    output: 'real',
  },
  ({ mrs: own, partnerMrs, firstOfferFactor }) =>
    own > partnerMrs ? own / firstOfferFactor : own * firstOfferFactor,
);

/**
 * `TradeT4` (IV-d, IV-i): a negotiation with one neighbour. The agent opens with its first offer;
 * the parties then swap roles, each countering the other's offer, until an offer is accepted or
 * rejected. Kept legacy behaviour (the coded port's README, item 14): every response, whoever made
 * the latest offer, is asked of the neighbour, and `offerResponse` compares its MRS with
 * `offerList[iteration]`, which is always 0. The opening exchange, with no price, is the one-unit
 * trade (item 13); an accepted counter-offer is a trade sized by `Exchange2`.
 */
export const negotiation = defineValueMethod(
  {
    label: 'Negotiation',
    description: `The bargain of TradeT4 (IV-d, IV-i) between an agent and one neighbour. The agent opens with its first offer (its MRS over or times its first-offer factor); then the two take turns, the one who did not make the latest offer countering it (NegotiatingAgent.counterOffer: at first beyond its own MRS by the factor, then closing the gap by the negotiating factor, and its own MRS once it has made all but two of the offers it is willing to), until an offer is accepted or rejected. Kept legacy behaviour: every response is the neighbour's, whoever made the offer. The opening, if accepted, is the one-unit trade; an accepted counter-offer is a trade sized to the largest quantity both can afford and benefit from. ${BARGAIN_OUTPUT}`,
    inputs: {
      ...TRADERS,
      firstOfferFactor: FACTOR.firstOfferFactor,
      negotiatingFactor: {
        type: 'real',
        label: 'Negotiating factor',
        description:
          "How much of the gap to the last offer a negotiating agent's counter-offer closes (NegotiatingAgent.negotiatingFactor, 0.5).",
      },
      maxNumOffers: {
        type: 'integer',
        label: 'Most offers',
        description:
          'How many offers the agent is willing to make (NegotiatingAgent.maxNumOffers).',
      },
      partnerFirstOfferFactor: {
        type: 'real',
        label: "Partner's first-offer factor",
        description: "The partner's first-offer factor.",
      },
      partnerNegotiatingFactor: {
        type: 'real',
        label: "Partner's negotiating factor",
        description: "The partner's negotiating factor.",
      },
      partnerMaxNumOffers: {
        type: 'integer',
        label: "Partner's most offers",
        description: 'How many offers the partner is willing to make.',
      },
    },
    output: 'real[]',
  },
  (a) => {
    const agent: Trader = {
      sugar: a.sugar,
      spice: a.spice,
      sugarMetabolism: a.sugarMetabolism,
      spiceMetabolism: a.spiceMetabolism,
      firstOfferFactor: a.firstOfferFactor,
      negotiatingFactor: a.negotiatingFactor,
      maxNumOffers: a.maxNumOffers,
    };
    const neighbor: Trader = {
      sugar: a.partnerSugar,
      spice: a.partnerSpice,
      sugarMetabolism: a.partnerSugarMetabolism,
      spiceMetabolism: a.partnerSpiceMetabolism,
      firstOfferFactor: a.partnerFirstOfferFactor,
      negotiatingFactor: a.partnerNegotiatingFactor,
      maxNumOffers: a.partnerMaxNumOffers,
    };
    const bargain = new Bargain(agent, neighbor);
    const offerList = new Array<number>(MAX_NUM_OFFERS + 1).fill(0);
    let tradeIteration = 0;
    let self = agent;
    let other = neighbor;
    let exchange = new Exchange2(self, other);
    let response = offerResponse(neighbor, exchange);
    while (response === COUNTER) {
      const price = counterOffer(other, exchange);
      offerList[tradeIteration] = exchange.price;
      tradeIteration++;
      [self, other] = [other, self];
      exchange = new Exchange2(self, other, price, offerList, tradeIteration);
      response = offerResponse(neighbor, exchange);
    }
    if (response === ACCEPT) bargain.execute(exchange);
    return bargain.result();
  },
);
