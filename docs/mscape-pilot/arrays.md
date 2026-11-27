# Arrays: the case, from the models

Written 2026-11-21. Owner decision: R3 (no array type, `docs/metamodel-review.md`) was the wrong
decision. This is the review of the existing models that shows what an array is for, so that the design
starts from them. The first step is built (below).

The original MetaABM had arrays: `SAttributeArray` (a `size`, and a default given as a list) for an
attribute, and `FArgumentArrayPrototype` for a function's inputs. The generators wrote `T[size]` or
`{…}`. The AMP examples used one only for a grid's `Dimensions`. The mscape metamodel dropped the attribute
with the functions `item`, `length`, `randomMember`, `randomWeighted` and `withinBoundaries`, and
the translation from `.metaabm` drops any array attribute with a warning.

## Where mscape models already work around the lack

| Model                                                      | What the model does without arrays                                                                                                                                                                                                                                                                                                                                                                 | What an array would be                                                                                                                 |
| ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Diffusion: ABC, ABCDEF, Big ABCDEF and its black and white | One attribute per action for the payoff, the weight and the neighbour count (`payoffA` to `payoffF`, and so on); 18 matrix parameters (`matrixHA` to `matrixLF`), one per characteristic and action; a chain of acts per action to count, scale and add the weights up to a draw. The ABCDEF file is 2622 lines, 73K, with 88 evaluates, 49 queries and 44 sets; the AB file (two actions) is 540. | A payoff vector, a weight vector and a count vector with one item for each action; a payoff table as a parameter; one weighted draw.   |
| Coordination Game, steps 1 to 5                            | The last five scores are `play1` to `play5`, shifted along at each play (step 1); the last five partners' colours are ten attributes, one for each colour and slot (step 3). The README says they "are fixed in number, as the legacy arrays are".                                                                                                                                                 | A vector of five scores and one of five partners, shifted by one function.                                                             |
| Grids                                                      | The space's dimensions are an ordered list of size attributes (`width`, `height`), which is an array by another name; the original's `Dimensions` is dropped on translation with a note.                                                                                                                                                                                                           | A `dimensions` array on the space, as in the original; `withinBoundaries` comes back with it.                                          |
| Emergence of Classes: Models One, Two and Peyton           | Each memory is an agent held by its bargainer, with a flag for the tag of the opponent it is of.                                                                                                                                                                                                                                                                                                   | Not a case: a memory is a record of several fields, which is what an agent is. A vector would serve only the fixed-size strategy list. |
| Epidemic (small world)                                     | A person's random keys and ranks, and a ring of neighbours by column arithmetic.                                                                                                                                                                                                                                                                                                                   | Not a case: a draw of several without repeats is a `select` with a count, which is a separate addition.                                |

Diffusion is the clear case. Adding an action means adding about forty elements, and the three
models (ABC, ABCDEF, and the two big ones as overlays) are the same model at different numbers of
actions. With vectors the choice of an action is one weighted draw (`randomWeighted`, which R3 removed),
and a payoff matrix is a table in Studio, not eighteen sliders.

## Where coded models stay coded for the lack

| Model                                                           | The array                                                                                                                                                                    |
| --------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sugarscape III-2, III-3 (genes) and III-6 (cultural tags); II-4 | Bit vectors, recombined or flipped one place at a time. The owner lifted the hold on 2026-11-26, and they are mscape models: III-6's tag is a vector of 11 bits (below).     |
| Busy Beavers                                                    | Tapes and rule tables, searched by a genetic algorithm. Needs the integer vector, and a loop over a tape, which is a separate matter.                                        |
| Artificial Anasazi                                              | A household's corn stocks by age (`agedCornStocks`, sized by the years of stock); the water and farming data by year. The second may want a series by time and not an array. |
| Sugarscape trade (`exchange.ts`, `offerList`)                   | Not a case: the list is the scratch of a bargain, which is a loop, not a model attribute.                                                                                    |

## What the design has to decide

- **The attribute.** A vector attribute of a type (boolean, integer, real, symbol) with a size and a
  default as a list. The original's size is a constant. Two models want it to be a parameter (the
  Coordination Game's memory of five, Anasazi's years of stock), so the size may be an attribute of the
  model; a constant is the first step.
- **Whole-vector functions first.** A model cannot loop over items, so what makes a vector useful is the
  functions that take it whole: `item` and `length` (restored), `randomMember` and `randomWeighted`
  (restored), a way to set one item, shifting a vector along, and the count, sum and mean of items.
  For bits: the number of places that agree (Hamming), crossover, and flipping a random place.
- **Tables.** Diffusion's payoffs are characteristic by action. A vector of vectors, or one vector indexed by
  row and column, both work; a table in Studio's parameters wants to know its rows and columns.
- **Everywhere an attribute goes.** The checker, the interpreter, generated execution (`T[size]`), the
  `.metaabm` translation (stop dropping arrays, restore `Dimensions`), the inspector and parameter
  panel, and an mview series of one item or of the mean of the items. Determinism is unaffected:
  a vector is a value.

## What is built (2026-11-21)

- **The attribute.** `size` on a boolean, integer, real or symbol attribute makes it a vector; `default`
  is one value or a list. A vector is a value: set to a vector of its size, or to one value that fills
  it. The checker types it (`real[]`, and so on), and a vector attribute of the model or of a space
  (a parameter) is not supported yet.
- **The functions** (the `list` library): `item`, `length`, `randomMember`, `randomWeighted` (the
  original's, restored), and `setItem`, `shift`, `sum`, `vector` (the vector of the values of the
  attributes listed), `optionIndex` and `optionAt` (a state's option and its place among the
  options), new. A function of single values given a vector works on each item and gives a vector,
  so `exp(beta * (payoff + gamma * count / 8))` over six payoffs and counts is five evaluates, not
  thirty.
- **Both executions.** The interpreter and generated execution run vectors the same, period by period
  (the catalogue's execution test covers the new Diffusion models); the generator writes no inline
  code for a call with a vector.
- **The translation** from `.metaabm` makes an array attribute a vector (the grid's automatic
  `Dimensions` is still dropped).
- **Vector parameters.** A vector of integers or reals that is an attribute of the model or of a space
  is a vector parameter (`type: 'vector'` in the engine, with `items`, `size`, `min`, `max` and
  `labels`, from the attribute's `itemLabels`). The engine checks it as a list of the right size
  with every item in range, a live one is set whole, and the address of a run carries it as a list.
  The parameters panel shows vector parameters of one size and labels, one after another, as a table
  (a header of the item labels, one row for each), and a vector of its own size as a table of one
  row. A thing to try (an mview exploration) may set a vector. A run spec may not set or sweep one yet,
  and a vector of booleans or symbols cannot be a parameter.
- **Diffusion ABC and ABCDEF** are rewritten with vectors (Big ABCDEF and its black and white are
  overlays of ABCDEF and follow): the payoffs, the weights and the neighbour counts of the actions, and
  the colours the actions are drawn in, are vectors. The cell has 51 acts, not about 190 (ABCDEF),
  and the file is smaller. Both still agree with the coded ports in distribution over 16 seeds, as
  before. The matrix is three vector parameters, `matrixH`, `matrixM` and `matrixL`, with an item for
  each action, where the legacy model has a static for each characteristic and action (`matrixHA`
  to `matrixLF`): a cell takes its payoffs by copying the row of its characteristic. The parameters
  are renamed from the original with the owner's word (2026-11-21).
- **Coordination Game** steps 1, 3 and 4: the last five scores are one vector (`plays`, with
  `shift` and `sum`), the last five partners' colours two (`reds` and `blues`), and forgetting all
  but the last play one multiplication by a mask. Step 1 is 807 lines, not 896; step 3 is 313, not 466. The rewrite found that the committed step 3 tested the partner's colour before shifting its
  memory, so that it remembered four partners and an empty place; the vectors test it after, as the
  legacy model does. Steps 2 and 5 are overlays and follow. All five still agree with their ports.
- **The bit functions** `randomBits`, `mutate`, `hamming` and `crossover` (the first items from another
  vector), and **Spatial IPD**: the eight models of `brookings-spatial-ipd` are mscape models, with a
  chromosome of 4^m + 2m + 1 bits, and match their ports in distribution over 24 seeds, at memory sizes
  1, 2 and 3 (`models/mscape/brookings/spatial-ipd/`). The legacy quirk Track all partners, a play history
  for each partner in a table shared by all players, is not carried.
- **A size that is an attribute.** A vector's `size` may be the reference of an integer attribute of the
  model, a parameter or one derived from them (`chromosomeBits` from the Memory size); the vector is made
  as the run is built, with as many items as that attribute says then, each the default. Such a vector
  is not itself a parameter, and has no item labels or list of defaults.
- **`binary`**: the whole number some bits of a vector make (the first the least significant), which reads
  a field of a chromosome.
- Not done: an mview series of one item, `withinBoundaries`, a run spec that sets a vector, a keyed table
  (Track all partners), and the Classes models, whose memories are agents.

## Order

1. A vector attribute, the restored functions and one to set an item. Then rewrite Diffusion with it,
   check it against its port as before, and compare the size of the file; then the Coordination Game.
2. The bit functions, then Spatial IPD (8 models). Done.
3. A size that is an attribute. Done, for Spatial IPD's memory size.
4. Busy Beavers: done 2026-11-26, with its trials (the machine and the genetic algorithm) as a method (`remaining-coded.md`, 7). Anasazi waits on the time series.

Sugarscape's genetic models came last (2026-11-26, after the owner lifted the hold). Only III-6 carries a
vector: the cultural tag, 11 integer bits (`randomBits` at setup). A neighbour's play is `setItem` of a
random place to the player's own bit (`item`), and a child's tag is the mate's plus the agent's less the
mate's times `randomBits`: the parents' bit where they agree, either at random where they differ, which is
the legacy rule (a fresh random bit). The culture is blue when `sum` of the bits is more than half the
`length`. III-2's genes are not bits in the legacy model (a child takes its vision and its metabolism each
from one parent), so they stay two integer attributes chosen by a coin. `crossover`, `mutate` and `hamming`
are not used.
