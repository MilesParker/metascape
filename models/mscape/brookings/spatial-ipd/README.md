# Spatial Iterated Prisoner's Dilemma with a genetic algorithm (mscape)

The eight models of the suite as mscape models, written from the coded ports in
`models/coded/brookings/spatial-ipd/` (suite `brookings-spatial-ipd-coded`). `PD2DGA` is the model
(`PD2DGA.mscape.json`, a copy of Epstein's demographic game, `../prisoners-dilemma/PD2D.mscape.json`,
with the settings `PD2DGA` makes and a chromosome for each player); the others are overlays of it that
change what the legacy classes change, the rules that play. `mscape.test.ts` compares each of the six
that differ from `PD2DGA` with its port over many seeds (cooperation counts, the cooperate and defect
ratios, wealth and, for the preference model, the ratios split by the preference gene), and `PD2DGA` at
memory sizes 2 and 3 too.

- **The chromosome is a vector of bits** (`strategies`), 4^m + 2m + 1 of them for the memory size m: the
  response to each round remembered (4^m, indexed by the rounds as a number), the round assumed before a
  first meeting (2m bits) and the preference gene. Its size is an attribute of the model, `chromosomeBits`,
  derived from the Memory size parameter, so the Memory size is a parameter as in the legacy models.
  The play is one `perform` act (`play`), which the rules that play cause after saying what partner they
  look for (`bias`: 0 any, 1 the closest, -1 the furthest). The partner is the neighbour with the least of
  the bias times the Hamming distance between the two chromosomes (`minimize` of an evaluate worked out
  for each neighbour); with a bias of 0 every neighbour scores the same, so it is one at random, as ties are.
- **The bit functions** (`randomBits`, `mutate`, `hamming`, `binary`, `crossover`) are in the core library
  (`docs/mscape-pilot/arrays.md`). Mutation flips each bit at the mutation probability; a crossover
  swaps the first bits, up to a locus drawn at random, with a random occupied neighbour.
- **A model has the rules it has.** A rule not listed in `execution.rules` still runs, after the listed
  ones, so the models that play by another rule have that rule's acts added and the random rule's
  removed, and the rules listed in the order the legacy rule list gives.

## Departures from the legacy models

- **Track all partners is not carried.** It keeps one play history for each partner in a table shared by
  all players, a legacy quirk; each player keeps one history, the last rounds. A keyed table is a gap
  of the metamodel (`docs/roadmap.md`).
- A player's history starts from the round its chromosome assumes when it is created, where the legacy
  history starts at its first play. A child copies its parent's history; in the legacy model the two
  share one object that holds it, so that their histories move together.
- The cooperate and defect ratios of a player are whether it cooperated or defected in the last play it
  began (1 or 0), which is what the legacy ratios are, since a turn is one play. The charts sum them.
  `PD2DGA_PREFERENCE` splits the sums by the preference gene, as the legacy chart does.
- The lattice colours players by their current move, as the demographic game does; the legacy view
  colours them by genome.
- `PD2DGAMulti` equals `PD2DGA`: its export of the commonest genomes, and the sweeps of `PD2DGAMultiple`
  and `PD2DGAMultipleTo`, are not carried (`PD2DGAMultipleTo` stops when the population is extinct,
  by its run spec).
- The legacy classes `PD2DGA_PREFERENCE` and `PD2DGAMultiple` select a rule "Play Preference" that no
  code defines, so they throw when created; the rule is supplied from the legacy `playPreference` method,
  as in the coded port.
- Random numbers are drawn in other places and orders than in the coded port, so only distributions agree.
