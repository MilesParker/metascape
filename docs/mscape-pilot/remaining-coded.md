# What is still only coded, and why

Written 2026-11-21, at the end of the second pass that moved the coded models into mscape models
(`docs/roadmap.md`, "Moving the coded models into the mscape metamodel"). Every coded model not named
here has an mscape version beside it, compared with its port over many seeds; the coded model stays for
reference and speed, and Studio no longer lists it (`docs/suites-and-mviews.md`). SIR (system
dynamics) and Artificial Anasazi (data layers that change over time) were left coded by decision, not
for a gap.

Most reasons are gaps in the mscape metamodel, filed as such in `docs/roadmap.md`; a model that needed
an array, a loop or method code was left coded rather than worked around. The Sugarscape Spice
models, the last row that said "not attempted", were moved on 2026-11-23 (below), Emergence of Firms,
with value methods, on 2026-11-26, and the Sugarscape trade models IV-a to IV-i, the last of the gaps, the
same day. What is left is coded by decision.

## Left coded, by suite

| Suite and models                         | What the model needs that the mscape metamodel does not have                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Ascape: Traffic                          | Left coded by decision (2026-11-22). It could be written with the metamodel as it is (column arithmetic for the lane, as the Epidemic's ring has), but its "car ahead" test is not a distance: it keeps the farthest car in range and compares its position inside its tile (0 to 160) with the car's own, so a port would be about nine searches and a hundred acts that reproduce the oddity. A clean model with cars at real positions along a lane would be a new model, not a port. |
| AMP: SIR (system dynamics)               | Left coded by decision: stocks, flows and auxiliary variables are another metamodel.                                                                                                                                                                                                                                                                                                                                                                                                     |
| Brookings: Artificial Anasazi (4 models) | Left coded by decision: water and farming data that change with the year, held as data layers indexed by time.                                                                                                                                                                                                                                                                                                                                                                           |

## Next

If more of this is done, in the order that opens most. The arrays (R3 reversed, `arrays.md`) come first
because Diffusion and the Coordination Game already work around them; the Sugarscape models were on hold
until 2026-11-26 (6, below).

0. **Arrays** are built (`docs/mscape-pilot/arrays.md`), and Diffusion, the Coordination Game and Spatial IPD use them.
1. **Bions on the nodes of a network** (for Bionland Steps R and S): built 2026-11-22 (`docs/metamodel-review.md`). A network with a size makes nodes that agents stand on as they stand on a grid's cells, and Steps R and S are mscape models. No generator was needed: flows make the links.
2. **A move by a heading in a continuous space**: built (`docs/metamodel-review.md`); Bionland Step Q and both Boids use it.
3. **Traffic**: left coded (above).
4. **Bionland's lattice steps**, as an overlay chain on one base (Steps A to M, P and the full model): done, the ones that did not wait on 1 and 2.
5. **Sugarscape Spice II-1, II-2 and IV-1**: done 2026-11-23, with the metamodel as it is. The welfare
   select works as these notes guessed: a `maximize` of an evaluate on the candidate cell that reads
   the agent's own stocks and metabolisms (inputs `selected` by the rule). The port then takes the
   nearest of the best cells, and a select has one of `nearest`, `minimize` and `maximize`, so the
   movement is three selects, as the introductory Sugarscape moves: the best free cell in sight, the
   agent's own cell to compare its welfare with, and the nearest free cell whose welfare equals the
   best's. Spice II-1 is an overlay of II-1 whose spice agent and spice cell extend the sugar ones (which
   it makes abstract), as `SpiceAgent` and `SpiceCell` extend `SugarAgent` and `SugarCell`; II-2 is an
   overlay of Spice II-1 and IV-1 of Spice II-2. `models/mscape/brookings/sugarscape/spice.test.ts`
   compares them with the ports over 16 seeds and checks the movement rule on its own, which the
   statistics hardly see.

6. **Sugarscape III-2, III-3, III-6 and II-4**: done 2026-11-26, after the owner lifted the hold. III-2 is an
   overlay of II-2 whose sexual agent extends the sugar agent (made abstract), as `SexualAgent` extends
   `SugarAgent`; III-3, III-6 and II-4 are overlays of III-2 (`GAS_II_4` extends `GAS_III_2`). The agent
   mates with every fertile neighbour of the other sex (`all`), asking again of itself for each mate whether
   it is still fertile (a gate after the mates' region), and only if it or the mate has a free cell around
   it; the child is created and given what it inherits from both parents, its sugar the mate's share as in
   the legacy rule, and what the legacy child drew as a new agent (death age, sex, fertile ages, endowment),
   then put by the agent, else by the mate. "Else" needed one addition to the interpreter and the
   generated code, MetaABM's own: a `none` that a select's spatial terms alone feed runs when the select
   finds nothing, as the AMF generator wrote it (`docs/metamodel-review.md`, "A select's else"). II-4's
   deciles are an mview histogram of each agent's sugar as a share of the richest agent's (a derived
   attribute: a `maximize` over all the sexual agents). III-6's tag is a vector of 11 bits (`arrays.md`).
   `reproduction.test.ts` compares them with their ports over 16 seeds. Not carried: the legacy rule visits
   the neighbours in a random order, the mscape model in the order of the neighbourhood (it matters only when
   the agent stops being fertile part way); II-4's legacy deciles leave out an agent exactly on a boundary,
   the richest among them; and III-6 runs its starvation rule once, after the play, where the legacy class
   installs it twice. No method acts.

7. **Busy Beavers**: done 2026-11-26, the first suite with method code of its own. The beavers, their
   kinds, the parameters, the start, the step and the statistics are acts and attributes. One method
   act, `runTrials` (`models/methods/brookings/bb/`), runs the trials of a step, the repetition acts
   cannot express: each takes a rule table (a turn of the genetic algorithm for the genetic beavers),
   runs the Turing machine on its tape to its halt or the transition limit, and keeps the counts. The
   algorithms' rules, children, fitnesses and places are vectors on the beaver.
   `models/mscape/brookings/bb/mscape.test.ts` compares it with the port over 16 seeds.

8. **Retirement** (Population, Coupled Populations and Small World Population): done 2026-11-26, with no
   method acts. A person's network is 10 to 25 draws, with replacement, from the people of the cohorts within
   a random age difference: a select with two new terms, `withinExtents` (every column, and the rows within
   the age difference, through the periodic boundary) and `draw` (that many draws), connected in a network
   whose links may repeat (`multipleLinks`), so a person drawn twice counts twice
   (`docs/metamodel-review.md`). Rows are fixed cohorts and age is the person's own: the legacy ring of age
   rows that rotates each period is not kept, but the lattice's periodic boundary is, so a newborn's network
   still takes in the cohorts just younger than it. That is the legacy model's own and changes the result:
   over 24 seeds of the port the retired share of the eligible at period 60 is 0.86 (deviation 0.18) with
   it, and 0.99 (0.003) with a plain age difference. Coupled Populations is an overlay that changes only the
   name, as the legacy coupling is dead code; Small World Population is an overlay whose imitators poll the
   24 people within two sites. `models/mscape/brookings/retirement/retirement.test.ts` compares them with
   the ports over 16 seeds: at periods of the cascade, by the period it settles at, and after it.

9. **Emergence of Firms**: done 2026-11-26, with the first value methods. Employees and firms are agents,
   linked in a network of employment; a firm keeps its effort, its number of members and its place in the
   order of formation (`rank`), which closes up when a firm dissolves, as the legacy list of firms does. One
   twentieth of the employees act in each period: their rule has a `pick`, the number of agents it runs
   for, drawn without replacement (`docs/metamodel-review.md`). An employee steps out of its firm's effort and size,
   and one select finds the best of its own firm and the firms at most one place from it, taken round
   (`maximize` of its utility there, `includeSelf` for its own); it founds a firm if a new one is strictly
   better, else goes to the best firm. The best effort for a firm, the legacy golden-section search with its
   bookkeeping of the probe values, is the value method `bestEffort` (`models/methods/brookings/firms/`),
   and the utility at an effort is `effortUtility`: the selection calls them for each candidate, and the
   acts do the sets (`docs/methods.md`, R21). `models/mscape/brookings/firms/mscape.test.ts` compares it with
   the port over 16 seeds. Not carried: the two views by age (a firm stands in one lattice).

10. **Sugarscape IV-a to IV-i** (trade): done 2026-11-26, with value methods. Each agent's trade rule is a
    select of its neighbours (`all`, in the order of the list, which is the legacy rules' own: they draw a
    random order and do not use it); for each, an evaluate calls the bargain, a value method that takes
    both agents' stocks and metabolisms (and, for negotiators, their factors and how many offers each will
    make) and returns a vector: both agents' sugar and spice after it, the trades made and the sum of their
    log prices. The acts set both agents from it and keep `trades` and `logPrices` on the agent, whose sums
    give the charts of trades and of the mean log price (a formula in the mview). The bargains, in
    `models/methods/brookings/sugarscape/trade.ts`, are the legacy rules' loops: `trade` (repeated one-unit
    trades at the geometric mean of the MRSs until a trade would not raise both welfares or the MRSs would
    cross), `oneTrade` (`TradeT2`: the one-unit trade, as `Exchange2` with no price makes it), `tradeAtPrice`
    (the sized `Exchange2` at a given price) and `negotiation` (`TradeT4`'s offers and counter-offers), and
    `negotiatorsTrade`, `negotiatorsOneTrade` and `firstOffer` for the negotiating agents of IV-d to IV-i,
    whose opening offer is their own MRS over or times 2: `GAS_IV_f` and `GAS_IV_g` run `TradeT` and
    `TradeT2` with those agents, so their trades are not at the geometric mean (kept). `TradeT3` (IV-c,
    IV-h) is two selects: the neighbour whose offer is farthest from the agent's MRS in log (a `maximize`),
    then each other neighbour (a query that it stands on another site) at that price. IV-a to IV-d are
    overlays of IV-1 (IV-b, IV-c and IV-d of IV-a), IV-d's negotiating agent extending the spice agent and
    its cells keeping no growback. IV-e is an overlay of IV-1 with III-2's reproduction written for agents of
    sugar and spice (its sexual spice agent extends a negotiating agent, which extends the spice agent), and
    IV-f to IV-i are overlays of IV-e (IV-g, IV-h and IV-i of IV-f). No cause chains and no method acts.
    `models/mscape/brookings/sugarscape/trade.test.ts` compares the nine with their ports over 16 seeds, and
    `models/methods/brookings/sugarscape/trade.test.ts` checks each bargain against the coded rule, value
    for value. Not carried, as in III-2: the legacy reproduction visits the neighbours in a random order.
    Ties for the best offer go at random, to the first in the list in the legacy rule.

Loops stay out of the mscape metamodel. The repetition in the Sugarscape trade models is in their
bargains, value methods (`docs/methods.md`), with the trade itself, who trades with whom and the sets, as
acts. Spatial IPD, which needed the bit functions, is an mscape suite too.
