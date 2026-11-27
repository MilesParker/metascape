# Sugarscape (mscape)

Sugarscape II-1, II-2 and II-3 (and the rest of the suite, below) as mscape models (`SugarscapeII1.mscape.json`, `SugarscapeII2.mscape.json`,
`SugarscapeII3.mscape.json`) and run by the interpreter. II-1 is a whole model; II-2 is an overlay of it
(the growback rule differs) and II-3 an overlay of II-2, as the Java classes extended each other. The coded ports
are in `brookings-sugarscape-coded`.

`Sugarscape.suite.json` is the suite: the catalogue names, provenance and which mview each model is shown
with. `Sugarscape.mview.json` is how II-1 and II-2 are shown (the lattice and its legend, the population and
the agents' mean traits); `SugarscapeII3.mview.json` extends it with things to try that move the carrying
capacity. See `docs/suites-and-mviews.md`.

They keep the coded ports' rules (movement to the best cell in line of sight, free or not, and only if
that cell is free), not the numbers or the random draw order; `mscape.test.ts` compares each with its
port statistically. What it took, and what the mscape metamodel lacks for the rest of the suite, is in
`docs/mscape-pilot/sugarscape.md`.

## Chapter II, continued

II-5 (neighbour networks), II-6 (migration from a corner), II-7 (seasons) and II-8 (pollution) are overlays of
II-2 (`SugarscapeII5.mscape.json` ... `SugarscapeII8.mscape.json`), as `GAS_II_5` to `GAS_II_8` extend `GAS_II_2`
in the Java. `chapters.test.ts` compares each with its port.

- II-5 keeps the network in a space of its own (`neighbors`), whose links an agent drops and makes again
  after each turn; the number of links is the sum of a `links` attribute, so that it can be charted.
- II-6 places agents with a select of the 20 by 20 corner (two queries on the cell's coordinates, joined by an
  `all`); the run stops after 50 periods, which the suite's `runSpec` says.
- II-7's growback reads the period, the length of a season and the row of the cell; the winter rate and the
  length are live parameters.
- II-8's agents value a cell by its sugar over one plus its pollution (an evaluate on the candidate that the
  `maximize` takes the best of), and pollute as they harvest and metabolise; pollution diffuses as an mscape
  `diffuse` (Ascape's mean of the neighbours). The second view of the lattice is a style of the cells.

## Sugar and spice

Spice II-1 (`SugarscapeSpiceII1.mscape.json`) is an overlay of II-1, as `GAS_SpiceBase` extends `GAS_Base` in
the Java. Its `spiceAgent` and `spiceCell` extend `sugarAgent` and `sugarCell`, which it makes abstract, as
`SpiceAgent` and `SpiceCell` extend `SugarAgent` and `SugarCell`. Spice II-2 is an overlay of Spice II-1 (spice
never grows back, as in the legacy class), and IV-1 an overlay of Spice II-2 (both goods grow back one unit, and
agents starve of either). They are shown with `SugarscapeSpice.mview.json`; `spice.test.ts` compares them with
their ports.

- An agent moves to the cell of greatest welfare, (sugar held + sugar there) / sugar metabolism times
  (spice held + spice there) / spice metabolism. The welfare is an evaluate on the candidate cell whose
  inputs read the agent's own stocks (`selected` by the movement rule), and a `maximize` of it finds the
  best free cell in sight. The port moves only if that beats the agent's own cell, and then to the nearest
  free cell as good, so the movement is three selects, as the introductory Sugarscape moves. The
  statistics hardly see the nearest; the test checks the rule on its own.
- The settings `GAS_SpiceBase.initialize` forces (sugar moundness 0.008, vision 10, sugar metabolism 1 to 3)
  are not parameters, as in the port, and the legacy quirks are kept: the "max initial sugar" parameter sets
  the maximum initial spice, and agents age two periods each period.
- The agents' MRS is a derived attribute, for the chart of its mean.

## Sex, inheritance and culture

III-2 (`SugarscapeIII2.mscape.json`) is an overlay of II-2, as `GAS_SexBase` installs II-2's growback. Its
`sexualAgent` extends `sugarAgent`, which it makes abstract, as `SexualAgent` extends `SugarAgent`. III-3, III-6
and II-4 are overlays of III-2: III-3 differs only in how agents are coloured and counted, and `GAS_II_4`
extends `GAS_III_2`. `reproduction.test.ts` compares the four with their ports over 16 seeds.

- An agent mates with every fertile neighbour of the other sex (a select with `all`), and asks again of itself,
  for each mate, whether it is still fertile, since each child costs it sugar. A child is made only if the agent
  or the mate has a free cell around it; it is put by the agent, else by the mate. "Else" is a `none` that only a
  select's spatial terms feed: it runs when the select finds nothing, as the AMF generator wrote it.
- The child is a `create` whose acts set what it inherits from both parents (inputs selected by the rule and by
  the mate) and draw what the legacy child drew as a new agent: death age, sex, the ages it is fertile between,
  and the endowment it must keep to be fertile, a fresh draw of initial sugar. Legacy behaviour kept: the child's
  sugar is the mate's share alone, the agent's own share being paid and lost.
- III-6's cultural tag is a vector of 11 bits. An agent sets a random bit of each neighbour's tag to its own; a
  child's tag is the parents' bit where they agree and a random bit where they differ; the culture is blue when
  more than half the bits are set. What a child inherits depends on the first parent's culture: vision if blue,
  sugar metabolism if red, the other trait drawn afresh. Agents die of starvation only.
- II-4's deciles are an mview histogram of each agent's sugar as a share of the richest agent's, a derived
  attribute. The legacy deciles leave out an agent exactly on a boundary, the richest among them; here each tenth
  counts from its lower bound and the richest agent is in the tenth.
- Agents are coloured by vision (III-2, II-4), sugar metabolism (III-3) or culture (III-6), and the counts by
  vision and metabolism, the legacy pie charts, are histograms.
- Not carried: the legacy rule visits the neighbours in a random order, the mscape model in the order of the
  neighbourhood; and III-6 runs its starvation rule once, after the play, where `GAS_III_6` installs it twice.

## Trade

IV-a to IV-i (`SugarscapeIVa.mscape.json` ... `SugarscapeIVi.mscape.json`) are the trade models of chapter IV.
The bargain between two agents is a value method of the suite (`models/methods/brookings/sugarscape/trade.ts`,
`docs/methods.md`); who trades with whom, and what each agent is left with, are acts. `trade.test.ts` compares
the nine with their ports over 16 seeds; the methods' own test checks each bargain against the coded rule.

- An agent trades last in its turn, with each neighbour in turn (a select with `all`, in the order of the list,
  as the legacy rules visit them). For each, an evaluate calls the bargain with both agents' stocks and
  metabolisms, and gets a vector: both agents' sugar and spice after it, the trades made and the sum of their
  log prices. The acts set both agents from it and add to the agent's `trades` and `logPrices`, whose sums give
  the charts of trades per period and of the mean log price.
- IV-a (`TradeT`, the value method `trade`) trades one unit at a time at the geometric mean of the MRSs until a
  trade would not raise both welfares or the MRSs would cross. IV-b (`TradeT2`, `oneTrade`) makes one trade with
  each neighbour, the one-unit trade, as the legacy `Exchange2` with no price makes it. IV-c (`TradeT3`) trades
  with the neighbour whose offer is farthest from the agent's MRS, then offers the others that price
  (`tradeAtPrice`). IV-d (`TradeT4`, `negotiation`) negotiates; its agents are negotiating agents, which extend
  the spice agent, and its landscape never grows back.
- IV-e is IV-1 with III-2's reproduction for agents of sugar and spice: its sexual spice agent extends a
  negotiating agent, as `SexualSpiceAgent` extends `NegotiatingAgent`, and each parent gives half its initial
  endowments, the child keeping the mate's. Agents die of starvation or old age before paying their metabolism,
  and age two periods each period, so the population dies out within about 60 periods. IV-f to IV-i add IV-a to
  IV-d's trade rules to it. Kept legacy behaviour: negotiating agents open at their own MRS over or times 2, so
  the trades of IV-f and IV-g are at that price, not the geometric mean (`negotiatorsTrade`,
  `negotiatorsOneTrade`).
- IV-a to IV-c are shown with `SugarscapeTrade.mview.json`, IV-d with `SugarscapeNegotiation.mview.json`, IV-e
  with `SugarscapeSpiceReproduction.mview.json` and IV-f to IV-i with `SugarscapeSpiceReproductionTrade.mview.json`.
