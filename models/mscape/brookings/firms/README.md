# Emergence of Firms (mscape)

`Model1` as an mscape model, written from the coded port in `models/coded/brookings/firms/` (suite
`brookings-firms-coded`), with the part the library cannot express, the best effort for a firm, as a
value method in `models/methods/brookings/firms/effort.ts`. `mscape.test.ts` compares it with the port
over 16 seeds (the number of firms, their mean, largest and spread of size, the mean effort, and the
mean and greatest output per member) and checks, period by period, what each turn keeps;
`effort.test.ts` beside the methods checks the search against the port's, probe for probe.

- **Employees and firms are agents**, linked in the network `employment`. A firm keeps its effort and
  number of members, which the acts that hire and leave change, and its place in the order of
  formation, `rank`, as the legacy list of firms has it: a new firm comes last, and when a firm
  dissolves the firms after it move up one place.
- **One twentieth act in each period.** The employees' rule Choose has a `pick`, the derived attribute
  `actorsPerPeriod` (employees / 20): it runs for that many employees, drawn without replacement, in a
  random order, as the legacy partial tour (`agentsPerIteration`).
- **The choice is selects.** The employee steps out of its firm's effort and size, then one select finds
  the best firm among its own and the firms at most one place from it in the order of formation, taken
  round (Ascape's `findWithin` with radius 1 on the list of firms, which gives every other firm when
  there are three or fewer): `maximize` of its utility there, with `includeSelf` for its own firm. If a
  new firm, with no other members, is strictly better, it founds one; otherwise it goes to the best firm,
  which may be its own. A firm left with no members dissolves.
- **Two value methods.** `bestEffort` is the legacy golden-section search for the effort with the highest
  utility, given the other members' effort and number and the returns parameters, with its bookkeeping of
  the probe values; `effortUtility` is the utility at an effort. The selection calls them for each
  candidate firm; the acts read the firms' attributes into the calls and set what they return.
- **Views are an mview.** The firms stand in a lattice of slots, each in the first slot free when it
  was formed, coloured by average effort (blue to green) or by output per member over the most (red to
  green), as the legacy fixed-position firm views; a histogram of firm sizes and two charts are the
  coded port's.

## Departures from the coded port

- The legacy model compares its options in order and takes one only if it is strictly better than the
  best so far; here the best of the employee's own firm and its neighbours is one selection, ties at
  random, and a new firm must be strictly better than it. The two differ only where utilities are exactly
  equal: a sole member weighs its own firm and a new one the same, and stays, in both.
- A firm's effort is kept by adding and taking away its members' efforts, not summed afresh each time;
  a firm whose only member steps out has none, exactly, so the sole member's tie is kept.
- The returns parameters, sigma and beta, are parameters of the model; the legacy model and the port
  fix them at 1 and 2.
- The two "by age" views, which pack the firms in order of formation, are not drawn: a firm stands in
  one lattice. The legacy views also draw a firm's size as the height of its column; size is in the
  histogram and the charts.
- The random streams are the model's own: runs are determined by the seed and agree with the port in
  distribution.
