# Demographic Prisoner's Dilemma (AMP) (Eclipse AMP examples)

From `DemographicPrisoner_sDilemma.metaabm` of the Eclipse Agent Modeling Platform example models.
Players on a 20 x 20 periodic von Neumann grid each period take a random step, play one random
neighbour, age, have a child on a free neighbouring cell when wealthy enough (the child inherits the
strategy, or mutates), and die when too old or too poor.

Provenance (who made the model, its publications, its earlier implementations and their copyright notices) and the licence are in the suite file.

## Where the model comes from

The model is the `.metaabm` file, translated into mscape models
(`DemographicPrisoner_sDilemma.mscape.json`) and run by the mscape metamodel's
interpreter. Epstein's paper has further variants (movement rules, other neighbourhoods) that are not
in this file.

The charts show the gathered statistics: players and cooperators, and mean wealth and age.
