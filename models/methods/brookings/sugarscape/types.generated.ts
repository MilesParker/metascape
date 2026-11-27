// SPDX-License-Identifier: EPL-2.0
//
// The types of the attributes of the agents of the suite in models/mscape/brookings/sugarscape,
// which its methods are written against (docs/methods.md, "Typed attributes").
// Generated from its models by `npm run method-types`, and kept current by it: do not edit.

/** The root scape. */
export interface Scape {
  /** Sugar moundness. Topology parameter of the two sugar peaks: larger values give narrower peaks. Only in SugarscapeII1, SugarscapeII2, SugarscapeII3, SugarscapeII4, SugarscapeII5, SugarscapeII6, SugarscapeII7, SugarscapeII8, SugarscapeIII2, SugarscapeIII3, SugarscapeIII6. */
  sugarMoundness: number;
  /** Min vision. The minimum vision an agent may be given on initialization. Only in SugarscapeII1, SugarscapeII2, SugarscapeII3, SugarscapeII4, SugarscapeII5, SugarscapeII6, SugarscapeII7, SugarscapeII8, SugarscapeIII2, SugarscapeIII3, SugarscapeIII6. */
  minVision: number;
  /** Max vision. The maximum vision an agent may be given on initialization. Only in SugarscapeII1, SugarscapeII2, SugarscapeII3, SugarscapeII4, SugarscapeII5, SugarscapeII6, SugarscapeII7, SugarscapeII8, SugarscapeIII2, SugarscapeIII3, SugarscapeIII6. */
  maxVision: number;
  /** Min sugar metabolism. The minimum sugar metabolism an agent may be given on initialization. Only in SugarscapeII1, SugarscapeII2, SugarscapeII3, SugarscapeII4, SugarscapeII5, SugarscapeII6, SugarscapeII7, SugarscapeII8, SugarscapeIII2, SugarscapeIII3, SugarscapeIII6. */
  minSugarMetabolism: number;
  /** Max sugar metabolism. The maximum sugar metabolism an agent may be given on initialization. Only in SugarscapeII1, SugarscapeII2, SugarscapeII3, SugarscapeII4, SugarscapeII5, SugarscapeII6, SugarscapeII7, SugarscapeII8, SugarscapeIII2, SugarscapeIII3, SugarscapeIII6. */
  maxSugarMetabolism: number;
  /** Min initial sugar. The minimum sugar an agent may be given on initialization. */
  minInitialSugar: number;
  /** Max initial sugar. The maximum sugar an agent may be given on initialization. */
  maxInitialSugar: number;
  /** Min death age. The minimum death age an agent may be given on initialization. */
  minDeathAge: number;
  /** Max death age. The maximum death age an agent may be given on initialization. */
  maxDeathAge: number;
  /** Initial population. Agents created at setup. */
  initialPopulation: number;
  /** Winter sugar growback rate. The rate at which sugar grows back in the winter. Only in SugarscapeII7. */
  winterSugarGrowbackRate: number;
  /** Season length. Periods per season. Only in SugarscapeII7. */
  seasonLength: number;
  /** Highest pollution. The most pollution any cell has had so far (at least 1), against which the pollution view is shaded. Only in SugarscapeII8. */
  maxPollution: number;
  /** Spice moundness. Topology parameter of the two spice peaks: larger values give narrower peaks. Only in SugarscapeSpiceII1, SugarscapeSpiceII2, SugarscapeIV1, SugarscapeIVa, SugarscapeIVb, SugarscapeIVc, SugarscapeIVd, SugarscapeIVe, SugarscapeIVf, SugarscapeIVg, SugarscapeIVh, SugarscapeIVi. */
  spiceMoundness: number;
  /** Min spice metabolism. The minimum spice metabolism an agent may be given on initialization. Only in SugarscapeSpiceII1, SugarscapeSpiceII2, SugarscapeIV1, SugarscapeIVa, SugarscapeIVb, SugarscapeIVc, SugarscapeIVd, SugarscapeIVe, SugarscapeIVf, SugarscapeIVg, SugarscapeIVh, SugarscapeIVi. */
  minSpiceMetabolism: number;
  /** Max spice metabolism. The maximum spice metabolism an agent may be given on initialization. Only in SugarscapeSpiceII1, SugarscapeSpiceII2, SugarscapeIV1, SugarscapeIVa, SugarscapeIVb, SugarscapeIVc, SugarscapeIVd, SugarscapeIVe, SugarscapeIVf, SugarscapeIVg, SugarscapeIVh, SugarscapeIVi. */
  maxSpiceMetabolism: number;
  /** Min initial spice. The minimum spice an agent may be given on initialization. Only in SugarscapeSpiceII1, SugarscapeSpiceII2, SugarscapeIV1, SugarscapeIVa, SugarscapeIVb, SugarscapeIVc, SugarscapeIVd, SugarscapeIVe, SugarscapeIVf, SugarscapeIVg, SugarscapeIVh, SugarscapeIVi. */
  minInitialSpice: number;
}

/** The agent type `sugarAgent`, in SugarscapeII1, SugarscapeII2, SugarscapeII3, SugarscapeII5, SugarscapeII6, SugarscapeII7, SugarscapeII8 only. */
export interface SugarAgent {
  /** Sugar held. It starts as a draw between the minimum and maximum initial sugar, rises by what the agent harvests and falls by its metabolism. Declared real, though it holds whole numbers, because no function turns a real into an integer. */
  sugar: number;
  /** Periods lived. It starts as a draw from 0 to the death age, as in the original, and rises by one each period. No rule of this model reads it. */
  age: number;
  /** How many cells the agent sees along each of the four lattice directions. Drawn between the minimum and maximum vision at setup and fixed after. */
  vision: number;
  /** Sugar the agent uses up each period. Drawn between the minimum and maximum sugar metabolism at setup and fixed after. */
  sugarMetabolism: number;
  /** Drawn between the minimum and maximum death age at setup. The original draws it and the starting age depends on it, but no rule of this model uses it: agents die only of starvation. */
  deathAge: number;
  /** Links. How many agents it was linked to when it last took its turn: its neighbours then. Their sum is the number of links of the network. Only in SugarscapeII5. */
  links: number;
  /** The cell the agent stands on, an agent of the model; an error if it stands on none. */
  readonly cell: SugarCell;
}

/** The agent type `sugarCell`, in SugarscapeII1, SugarscapeII2, SugarscapeII3, SugarscapeII4, SugarscapeII5, SugarscapeII6, SugarscapeII7, SugarscapeII8, SugarscapeIII2, SugarscapeIII3, SugarscapeIII6 only. */
export interface SugarCell {
  /** Sugar on the cell now. It starts at capacity, goes to zero when an agent harvests it, and grows back by the cell's growback rule. Declared real, though it holds whole numbers. */
  sugar: number;
  /** The most sugar the cell holds, from 0 to 4 (the legacy MAX_SUGAR). Set once at setup from the two-peaked landscape. Declared real, though it holds whole numbers. */
  capacity: number;
  /** Pollution. The pollution on the cell: 8 for each unit of sugar harvested from it and 50 for each unit of sugar metabolised by an agent on it, shared out among its neighbours each period. Only in SugarscapeII8. */
  pollution: number;
}

/** The agent type `sexualAgent`, in SugarscapeII4, SugarscapeIII2, SugarscapeIII3, SugarscapeIII6 only. */
export interface SexualAgent {
  /** Sugar held. It starts as a draw between the minimum and maximum initial sugar, rises by what the agent harvests and falls by its metabolism. Declared real, though it holds whole numbers, because no function turns a real into an integer. */
  sugar: number;
  /** Periods lived. It starts as a draw from 0 to the death age, as in the original, and rises by one each period. No rule of this model reads it. */
  age: number;
  /** How many cells the agent sees along each of the four lattice directions. Drawn between the minimum and maximum vision at setup and fixed after. */
  vision: number;
  /** Sugar the agent uses up each period. Drawn between the minimum and maximum sugar metabolism at setup and fixed after. */
  sugarMetabolism: number;
  /** Drawn between the minimum and maximum death age at setup. The original draws it and the starting age depends on it, but no rule of this model uses it: agents die only of starvation. */
  deathAge: number;
  /** The sex of the agent, drawn at random with equal chance at setup and at birth (legacy SexualAgent.female). Agents mate only with agents of the other sex. */
  female: boolean;
  /** Initial sugar endowment. The sugar an agent must hold to be fertile: the initial sugar it was given at setup (legacy SexualAgent.initialSugarEndowment). A child's is a fresh draw between the minimum and maximum initial sugar, not what its parents gave it: the legacy child is initialized as a new agent, which draws its sugar and keeps the draw as its endowment, and only then is given its parent's sugar. Declared real, as the sugar is. */
  initialSugarEndowment: number;
  /** Fertile from. The age from which the agent is fertile, drawn from 12 to 15 (the legacy statics minReproductionBeginsAge and maxReproductionBeginsAge, which are not parameters). */
  beginReproductionAge: number;
  /** Fertile to. The age up to which the agent is fertile, the age itself included: drawn from 40 to 50 for a female and from 50 to 60 for a male (the legacy statics, which are not parameters). */
  endReproductionAge: number;
  /** Red of each vision. The red of the colour an agent of each vision is drawn in, from 0 to 1, an item for each vision from 0 (the legacy GAS_III_2.colorForVision; every agent has the same). The first item is white: the legacy table leaves that place unused. Only in SugarscapeII4, SugarscapeIII2, SugarscapeIII6. */
  visionReds: readonly number[];
  /** Green of each vision. The green of the colour an agent of each vision is drawn in, from 0 to 1, an item for each vision from 0 (the legacy GAS_III_2.colorForVision; every agent has the same). The first item is white: the legacy table leaves that place unused. Only in SugarscapeII4, SugarscapeIII2, SugarscapeIII6. */
  visionGreens: readonly number[];
  /** Blue of each vision. The blue of the colour an agent of each vision is drawn in, from 0 to 1, an item for each vision from 0 (the legacy GAS_III_2.colorForVision; every agent has the same). The first item is white: the legacy table leaves that place unused. Only in SugarscapeII4, SugarscapeIII2, SugarscapeIII6. */
  visionBlues: readonly number[];
  /** Share of the most wealth. The agent's sugar as a share of the most sugar any agent holds, from 0 to 1: the agent's decile of wealth is the tenth of this it is in. Worked out by the derive act shareOfRichest. Only in SugarscapeII4. */
  readonly wealthShare: number;
  /** Red of each sugar metabolism. The red of the colour an agent of each sugar metabolism is drawn in, from 0 to 1, an item for each sugar metabolism from 0 (the legacy GAS_III_3.colorForMetabolism; every agent has the same). The first item is white: the legacy table leaves that place unused. Only in SugarscapeIII3. */
  sugarMetabolismReds: readonly number[];
  /** Green of each sugar metabolism. The green of the colour an agent of each sugar metabolism is drawn in, from 0 to 1, an item for each sugar metabolism from 0 (the legacy GAS_III_3.colorForMetabolism; every agent has the same). The first item is white: the legacy table leaves that place unused. Only in SugarscapeIII3. */
  sugarMetabolismGreens: readonly number[];
  /** Blue of each sugar metabolism. The blue of the colour an agent of each sugar metabolism is drawn in, from 0 to 1, an item for each sugar metabolism from 0 (the legacy GAS_III_3.colorForMetabolism; every agent has the same). The first item is white: the legacy table leaves that place unused. Only in SugarscapeIII3. */
  sugarMetabolismBlues: readonly number[];
  /** Cultural tag. The cultural tag: 11 bits, each 0 or 1 (legacy CulturalSexualAgent.tag, whose length GAS_III_6 sets to 11). Drawn at random at setup, changed one bit at a time by the neighbours that play the agent, and inherited bit by bit from the parents. Only in SugarscapeIII6. */
  tag: readonly number[];
  /** Blue culture. Whether the agent's culture is blue: more than half of its tag bits are 1 (legacy getMajority, true when more than length / 2 bits, the integer division, are set: 6 of 11). Otherwise its culture is red. Worked out by the derive act cultureOf. Only in SugarscapeIII6. */
  readonly blue: boolean;
  /** The cell the agent stands on, an agent of the model; an error if it stands on none. */
  readonly cell: SugarCell;
}

/** The agent type `spiceAgent`, in SugarscapeSpiceII1, SugarscapeSpiceII2, SugarscapeIV1, SugarscapeIVa, SugarscapeIVb, SugarscapeIVc only. */
export interface SpiceAgent {
  /** Sugar held. It starts as a draw between the minimum and maximum initial sugar, rises by what the agent harvests and falls by its metabolism. Declared real, though it holds whole numbers, because no function turns a real into an integer. */
  sugar: number;
  /** Periods lived. It starts as a draw from 0 to the death age, as in the original, and rises by one each period. No rule of this model reads it. */
  age: number;
  /** How many cells the agent sees along each of the four lattice directions. Drawn between the minimum and maximum vision at setup and fixed after. */
  vision: number;
  /** Sugar the agent uses up each period. Drawn between the minimum and maximum sugar metabolism at setup and fixed after. */
  sugarMetabolism: number;
  /** Drawn between the minimum and maximum death age at setup. The original draws it and the starting age depends on it, but no rule of this model uses it: agents die only of starvation. */
  deathAge: number;
  /** Spice held. It starts as a draw between the minimum and maximum initial spice, rises by what the agent harvests and falls by its spice metabolism. Declared real, though it holds whole numbers. */
  spice: number;
  /** Spice the agent uses up each period. Drawn between the minimum and maximum spice metabolism at setup and fixed after. */
  spiceMetabolism: number;
  /** MRS. The marginal rate of substitution of spice for sugar: how much spice the agent would give for a unit of sugar, by its stocks and metabolisms. Above 1, it values sugar more. Worked out by the derive act mrsOf. */
  readonly mrs: number;
  /** Trades. The trades the agent made this period, as the one whose trade rule ran: each one-unit exchange or sized trade counts once. Set to 0 as its trade rule starts. Not part of the legacy agents: TradeT.executeTrade's statistics of trades and prices were commented out, and the coded port restored a count of trades and the mean log price for its charts; the sums of this and of the log prices give them. Declared real, as the count comes in the bargain's vector of reals, though it holds whole numbers. Only in SugarscapeIVa, SugarscapeIVb, SugarscapeIVc. */
  trades: number;
  /** Log prices. The sum of the natural logs of the prices (spice for a unit of sugar) of the trades the agent made this period, as the one whose trade rule ran. Set to 0 as its trade rule starts. Its sum over the agents over the sum of their trades is the mean log price the charts show. Only in SugarscapeIVa, SugarscapeIVb, SugarscapeIVc. */
  logPrices: number;
  /** The cell the agent stands on, an agent of the model; an error if it stands on none. */
  readonly cell: SpiceCell;
}

/** The agent type `spiceCell`, in SugarscapeSpiceII1, SugarscapeSpiceII2, SugarscapeIV1, SugarscapeIVa, SugarscapeIVb, SugarscapeIVc, SugarscapeIVd, SugarscapeIVe, SugarscapeIVf, SugarscapeIVg, SugarscapeIVh, SugarscapeIVi only. */
export interface SpiceCell {
  /** Sugar on the cell now. It starts at capacity, goes to zero when an agent harvests it, and grows back by the cell's growback rule. Declared real, though it holds whole numbers. */
  sugar: number;
  /** The most sugar the cell holds, from 0 to 4 (the legacy MAX_SUGAR). Set once at setup from the two-peaked landscape. Declared real, though it holds whole numbers. */
  capacity: number;
  /** Spice on the cell now. It starts at capacity, goes to zero when an agent harvests it, and grows back by the cell's growback rule. Declared real, though it holds whole numbers. */
  spice: number;
  /** The most spice the cell holds, from 0 to 5 (the legacy MAX_SPICE). Set once at setup from the two-peaked spice landscape. */
  spiceCapacity: number;
}

/** The agent type `negotiatingAgent`, in SugarscapeIVd only. */
export interface NegotiatingAgent {
  /** Sugar held. It starts as a draw between the minimum and maximum initial sugar, rises by what the agent harvests and falls by its metabolism. Declared real, though it holds whole numbers, because no function turns a real into an integer. */
  sugar: number;
  /** Periods lived. It starts as a draw from 0 to the death age, as in the original, and rises by one each period. No rule of this model reads it. */
  age: number;
  /** How many cells the agent sees along each of the four lattice directions. Drawn between the minimum and maximum vision at setup and fixed after. */
  vision: number;
  /** Sugar the agent uses up each period. Drawn between the minimum and maximum sugar metabolism at setup and fixed after. */
  sugarMetabolism: number;
  /** Drawn between the minimum and maximum death age at setup. The original draws it and the starting age depends on it, but no rule of this model uses it: agents die only of starvation. */
  deathAge: number;
  /** Spice held. It starts as a draw between the minimum and maximum initial spice, rises by what the agent harvests and falls by its spice metabolism. Declared real, though it holds whole numbers. */
  spice: number;
  /** Spice the agent uses up each period. Drawn between the minimum and maximum spice metabolism at setup and fixed after. */
  spiceMetabolism: number;
  /** MRS. The marginal rate of substitution of spice for sugar: how much spice the agent would give for a unit of sugar, by its stocks and metabolisms. Above 1, it values sugar more. Worked out by the derive act mrsOf. */
  readonly mrs: number;
  /** Trades. The trades the agent made this period, as the one whose trade rule ran: each one-unit exchange or sized trade counts once. Set to 0 as its trade rule starts. Not part of the legacy agents: TradeT.executeTrade's statistics of trades and prices were commented out, and the coded port restored a count of trades and the mean log price for its charts; the sums of this and of the log prices give them. Declared real, as the count comes in the bargain's vector of reals, though it holds whole numbers. */
  trades: number;
  /** Log prices. The sum of the natural logs of the prices (spice for a unit of sugar) of the trades the agent made this period, as the one whose trade rule ran. Set to 0 as its trade rule starts. Its sum over the agents over the sum of their trades is the mean log price the charts show. */
  logPrices: number;
  /** First-offer factor. What the agent's opening offer divides or multiplies its MRS by: 2 for every agent (NegotiatingAgent.firstOfferFactor; the legacy initialize sets it to 2, a random draw from 1.5 to 3.5 commented out). */
  firstOfferFactor: number;
  /** Negotiating factor. How much of the gap to the last offer the agent's counter-offer closes: 0.5 for every agent (NegotiatingAgent.negotiatingFactor; a random draw from 0.125 to 0.5 commented out). */
  negotiatingFactor: number;
  /** Most offers. How many offers the agent is willing to make in a negotiation, drawn from 2 to 10 at setup ('randomize how long agent will negotiate', NegotiatingAgent.initialize). */
  maxNumOffers: number;
  /** The cell the agent stands on, an agent of the model; an error if it stands on none. */
  readonly cell: SpiceCell;
}

/** The agent type `sexualSpiceAgent`, in SugarscapeIVe, SugarscapeIVf, SugarscapeIVg, SugarscapeIVh, SugarscapeIVi only. */
export interface SexualSpiceAgent {
  /** Sugar held. It starts as a draw between the minimum and maximum initial sugar, rises by what the agent harvests and falls by its metabolism. Declared real, though it holds whole numbers, because no function turns a real into an integer. */
  sugar: number;
  /** Periods lived. It starts as a draw from 0 to the death age, as in the original, and rises by one each period. No rule of this model reads it. */
  age: number;
  /** How many cells the agent sees along each of the four lattice directions. Drawn between the minimum and maximum vision at setup and fixed after. */
  vision: number;
  /** Sugar the agent uses up each period. Drawn between the minimum and maximum sugar metabolism at setup and fixed after. */
  sugarMetabolism: number;
  /** Drawn between the minimum and maximum death age at setup. The original draws it and the starting age depends on it, but no rule of this model uses it: agents die only of starvation. */
  deathAge: number;
  /** Spice held. It starts as a draw between the minimum and maximum initial spice, rises by what the agent harvests and falls by its spice metabolism. Declared real, though it holds whole numbers. */
  spice: number;
  /** Spice the agent uses up each period. Drawn between the minimum and maximum spice metabolism at setup and fixed after. */
  spiceMetabolism: number;
  /** MRS. The marginal rate of substitution of spice for sugar: how much spice the agent would give for a unit of sugar, by its stocks and metabolisms. Above 1, it values sugar more. Worked out by the derive act mrsOf. */
  readonly mrs: number;
  /** First-offer factor. What the agent's opening offer divides or multiplies its MRS by: 2 for every agent (NegotiatingAgent.firstOfferFactor; the legacy initialize sets it to 2, a random draw from 1.5 to 3.5 commented out). */
  firstOfferFactor: number;
  /** Negotiating factor. How much of the gap to the last offer the agent's counter-offer closes: 0.5 for every agent (NegotiatingAgent.negotiatingFactor; a random draw from 0.125 to 0.5 commented out). */
  negotiatingFactor: number;
  /** Most offers. How many offers the agent is willing to make in a negotiation, drawn from 2 to 10 at setup ('randomize how long agent will negotiate', NegotiatingAgent.initialize). */
  maxNumOffers: number;
  /** The sex of the agent, drawn at random with equal chance at setup and at birth. Agents mate only with agents of the other sex. */
  female: boolean;
  /** Initial sugar endowment. The sugar an agent must hold to be fertile: the initial sugar it was given at setup; a child's is a fresh draw of initial sugar, not what its parents gave it (the coded port's README, item 4). Half of it is what the agent gives a child. */
  initialSugarEndowment: number;
  /** Initial spice endowment. The spice an agent must hold to be fertile, set as the sugar endowment is. Half of it is what the agent gives a child. */
  initialSpiceEndowment: number;
  /** Fertile from. The age from which the agent is fertile, drawn from 12 to 15 (the legacy statics of SexualAgent, which are not parameters). Agents age two periods each period (the coded port's README, item 6). */
  beginReproductionAge: number;
  /** Fertile to. The age up to which the agent is fertile, the age itself included: drawn from 40 to 50 for a female and from 50 to 60 for a male. */
  endReproductionAge: number;
  /** Trades. The trades the agent made this period, as the one whose trade rule ran: each one-unit exchange or sized trade counts once. Set to 0 as its trade rule starts. Not part of the legacy agents: TradeT.executeTrade's statistics of trades and prices were commented out, and the coded port restored a count of trades and the mean log price for its charts; the sums of this and of the log prices give them. Declared real, as the count comes in the bargain's vector of reals, though it holds whole numbers. Only in SugarscapeIVf, SugarscapeIVg, SugarscapeIVh, SugarscapeIVi. */
  trades: number;
  /** Log prices. The sum of the natural logs of the prices (spice for a unit of sugar) of the trades the agent made this period, as the one whose trade rule ran. Set to 0 as its trade rule starts. Its sum over the agents over the sum of their trades is the mean log price the charts show. Only in SugarscapeIVf, SugarscapeIVg, SugarscapeIVh, SugarscapeIVi. */
  logPrices: number;
  /** The cell the agent stands on, an agent of the model; an error if it stands on none. */
  readonly cell: SpiceCell;
}
