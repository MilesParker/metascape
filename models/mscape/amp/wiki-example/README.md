# Wiki Example (Eclipse AMP examples)

From `WikiExample.metaabm` of the Eclipse Agent Modeling Platform example models. A bounded 20 x 20
Moore "city" holds 50 individuals with an age and a wealth. Each period each individual looks within its
vision for individuals of exactly its own age, picks one at random and moves to a free block next to it.
Same-aged individuals therefore clump.

Provenance (who made the model, its publications, its earlier implementations and their copyright notices) and the licence are in the suite file. The sources state no author or publication.

## Where the model comes from

The model is `WikiExample.metaabm`, translated into mscape models
(`WikiExample.mscape.json`) and run by the mscape metamodel's interpreter. The `.metaabm` files, `.apar` and `.atest` files and
the diagnostics of their translation are in `models/legacy/amp/wiki-example/`.

The original gathers only the number of individuals, which does not change, so the model has no chart.
The earlier code port added a "same-age neighbour" measure; it was not part of the model and is gone.
