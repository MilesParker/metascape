# Introductory examples (mscape)

Well-known models written afresh for Metascape as short, readable examples, as mscape models. Each is
the mscape version of a coded model in `models/coded/metascape/` (suite `metascape-examples-coded`,
whose models have "(coded)" in their names), and `*.test.ts` compares it with that model over many
seeds.

| model                          | file                                      | mview                                    | run spec (what stops it)           |
| ------------------------------ | ----------------------------------------- | ---------------------------------------- | ---------------------------------- |
| Game of Life                   | `Life.mscape.json`                        | `Life.mview.json`                        |                                    |
| Schelling segregation          | `Schelling.mscape.json`                   | `Schelling.mview.json`                   | `schellingSettled`: nobody unhappy |
| Sugarscape                     | `Sugarscape.mscape.json`                  | `Sugarscape.mview.json`                  |                                    |
| Heatbugs                       | `Heatbugs.mscape.json`                    | `Heatbugs.mview.json`                    |                                    |
| Wolf Sheep Predation           | `WolfSheep.mscape.json`                   | `WolfSheep.mview.json`                   | `wolfSheepExtinct`: no animals     |
| Demographic Prisoner's Dilemma | `DemographicPrisonersDilemma.mscape.json` | `DemographicPrisonersDilemma.mview.json` | `pdExtinct`: no players            |
| Epidemic (SIR, small world)    | `Epidemic.mscape.json`                    | `Epidemic.mview.json`                    | `epidemicOver`: no one is infected |

Boids is still coded (see `docs/mscape-pilot/remaining-coded.md`).

## What differs from the coded models

- **Parameters** keep their names. A lattice's sizes and its border rule are attributes of the lattice, so
  the width of Schelling's town is `town.width`, and Demographic Prisoner's Dilemma's one grid size
  is the torus's width and height.
- **Schelling** is assessed twice a period: when each resident has its turn, and once more after every
  turn, so that the charts show the town as it is at the end of the period. Each resident's like share
  is worked out by counting its neighbours as they are met.
- **Sugarscape**'s rule M is three selections (the most sugar at an unoccupied site in sight, the site
  the agent stands on, then the nearest site that has that much), which is what the coded rule does by
  looking at one distance at a time. The wealth distribution and the Gini coefficient are an mview
  histogram and the `gini` measure.
- **Wolf Sheep Predation** stops when there are no sheep and no wolves, which a run spec says as
  `{ "all": [...] }`.
- **Demographic Prisoner's Dilemma** keeps its strategy in a state attribute (cooperate, defect), so
  that a chart can count both.
- **Epidemic** has no network generator to call, so the network is made by flows. The people stand on
  a ring of sites (the ring's length, `ring.population`, is the population) and each person is
  linked to the k people after it; each of those links, with the rewiring probability, goes to a
  person chosen at random instead. The coded model's generator never chooses the person itself or an
  existing contact, which here can happen (a chance of about the number of contacts over the
  population). The first people infected are those with the lowest of numbers drawn at random, which
  is a random set of the size asked for. Each period every person counts its infected contacts, then
  decides what it becomes, then everybody changes, so the order people act in does not matter.
- Where a coded model stops itself when nothing is left to happen, the suite names a run spec (`runSpec`
  in the suite file), which the model runs by unless another is chosen.
