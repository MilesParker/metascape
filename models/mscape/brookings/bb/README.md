# Busy Beavers (mscape)

`Bb` as an mscape model, written from the coded port in `models/coded/brookings/bb/` (suite
`brookings-bb-coded`), with the part the metamodel cannot express, the trials of a step, as a method in
`models/methods/brookings/bb/busy-beavers.ts`. `mscape.test.ts` compares it with the port over 16
seeds (the most ones of each kind of beaver, and the best of their mean ones), and checks the static
beaver's rule exactly; `busy-beavers.test.ts` beside the method checks it alone, on cases worked by hand.

- **The beavers and their kinds are acts.** The build makes them kind by kind, as many of each as the
  legacy numbering gives (beaver 0 is `s`; 1, 4, 7, ... `g`; 2, 5, 8, ... `r`; 3, 6, 9, ... `m`), and
  sets each one's `kind`. Their order makes no difference, since beavers do not meet.
- **The start and the step are acts.** At the start the static beaver takes the static rule for the
  number of states, a genetic one draws its rules at random (`randomBits`), and each beaver causes its
  rule `step` once, as the legacy initial rule has it.
- **One method, the trials of a step.** The rule `step` runs the method act `runTrials`
  (`models/methods/brookings/bb/busy-beavers.ts`): the Trials per step trials, and one more for the
  static beaver in its first step (`firstTime`). The repetition is what acts cannot express, and each
  trial depends on the one before through the genetic algorithm. A trial takes a table by kind (the
  static rule, a table of random bits, or a turn of the genetic algorithm, which records the fitness of
  the last rules from the entries' credits, moves on or breeds a new generation, and hands out the
  current rules), runs the machine to its halt or the Maximum transitions, counts the ones, settles the
  entries' credits, and adds to the beaver's total, trials and most ones. What lasts is in the beaver's
  attributes, read at the start of the step and written back at its end: the rules, the children, the
  fitnesses and the place of the rule being tried, as vectors sized by attributes derived from the
  States (`ruleLength`, `rulesBits`, `fitnessCount`), and the last machine's tape, credits and states
  reached, which the next trial's fitness is recorded from.
- **Statistics are measures of the mview.** The chart plots, for each kind, the highest of the beavers'
  mean ones (`meanOnes`, derived) and of their most ones (`maxOnes`), as the legacy chart plots the
  maximum of its seven statistics.

## Departures from the coded port

- For a beaver of kind `m`, the legacy model steps a state's algorithm when the machine first reaches
  that state; here every algorithm whose state the last machine reached moves on before the next trial,
  so the same rules are tried. An algorithm that has tried all of its rules breeds at the start of the
  next trial, not when its state is next reached; the generation it breeds is the same.
- The genetic algorithms draw from the model's random stream, not from generators of their own seeded
  by the beaver. The runs are therefore not the same run as the port's, and they agree in distribution.
