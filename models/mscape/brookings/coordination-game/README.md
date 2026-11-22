# Coordination Game, the Ascape manual tutorial (mscape)

The five steps of the tutorial as mscape models, written from the coded ports in
`models/coded/brookings/coordination-game/` (suite `brookings-coordination-game-coded`).
`CoordinationGameStep1.mscape.json` is the whole of step 1; step 2 is an overlay of it, steps 3 and 5
of step 2, and step 4 of step 1, so each file shows what its step changes. `mscape.test.ts`
compares each step with its port over many seeds.

- A player remembers its last five scores as a vector (`plays`), shifted along at each play, and (step 3)
  the colours of its last five partners as two vectors of 0 and 1 (`reds` and `blues`), as the legacy
  arrays are. A step 4 player that reproduces keeps only its latest play, by a mask (`latestOnly`).
  The partner's colour is tested after the vectors are shifted, so that the latest partner is the last
  of the five: the version before vectors tested it before and so remembered four partners and an empty place.
- Imitation is "the neighbour that scores most and more than I do", a selection with `maximize`, whose
  colour a set copies. The legacy code takes the first such neighbour in its list; here ties are random.
- The friends of step 5 are four selections of any player (with repetition, possibly the player itself)
  and four connect acts into a directed network.
- A baby of step 4 takes its parent's recent score and count, as in the legacy code.
- The payoff the charts plot is ten times the recent score, kept as an attribute (`payoff`), since a
  chart cannot scale a series.
