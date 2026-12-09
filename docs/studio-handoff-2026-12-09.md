# Studio handoff, 2026-12-09

What changed in the metamodel and in Studio from the dataflow review and the Boids redesign, for the Studio work that
follows. The details and reasons are in `docs/dataflow-review.md` and `docs/boids-redesign.md`. All of it is committed
on main, not pushed.

## The metamodel, as Studio must show it

**Schema version 3** (dataflow review). Every model has been translated.

- **Selects.**
  - A select has a required `cardinality`: `one`, `all`, `{ draw: n }` or `{ sample: n }`.
  - With `one` it may have a `by`: `nearest`, `{ minimize: value }` or `{ maximize: value }`. Several matches or ties
    give one at random; there is no `ties`.
  - Its tests are a `where`, each term worked out on each agent of the set.
  - Its `else` is decided from the same search.
  - A value read from a select must come from one of cardinality `one`. From any other select, only an aggregate may
    read it.
- **Aggregates.**
  - An aggregate is an evaluate whose `selected` is the select it reduces: `count`, `sum`, `mean`, `minimum`,
    `maximum` and `any`.
  - Of no agents they give: `count` and `sum` 0, `mean` 0, `minimum` +∞, `maximum` −∞, `any` false.
  - One `sum` serves both uses: given a vector it adds the items, and given a number per agent it is the aggregate.
- **Logic.** `and`, `or` and `not` are kinds of their own, and `all`/`any` as logic are gone. `and`, `or` and `choose`
  are lazy.
- **Derives.** A derive has a `value`, which may be a `choose`.
- **Acts no flow reaches.** Evaluates, aggregates and the selects they read are worked out where they are named.
  Each is named by exactly one root, and Studio draws it in that root's tab.

**Boids redesign.**

- **Built-in `heading` and `velocity`** (Ascape's names; `velocity` is a speed) on every agent in a continuous space.
  - A `move` with no destination or heading goes along them, and needs no `distance`.
  - An agent type that declares an attribute named `heading` or `velocity` keeps its own.
  - The built-ins are added when a model is resolved and are never written to its file.
- **A 2D vector type**, with:
  - `vector2D`, `vectorX`, `vectorY`, `magnitude`, `angle`, `along` and `displacement` (the shorter way round on a
    periodic space);
  - `add`, `sub`, `mul`, `neg`, `sum` and `mean`, which also take 2D vectors.

  In prose and in Studio it is a "2D vector". The list functions `vector` and `length` stay lists.

- **New functions:** `turnToward(heading, target, limit)` for turning, and in styles `shapeArrow` and
  `colorHue(angle)`.
- **Chart formulas** (mview) gain `function`, `mean` over agents (with a `where`) and `literal`.

## Studio, built

**Design mode, act graph** (dataflow review):

- A root's tab shows every act its flow uses. Acts used by name hang below the act that uses them, and a select's
  `else` is drawn.
- Removing an act removes the acts only it names, and the preview marks them.
- Evaluates show their expression, with their label first only when they have one. A field that uses an unnamed
  evaluate shows its expression, two levels deep.
- `and`, `or` and `not` are shown and offered by name.
- A select shows its cardinality, its `by`, each `where` term on a line of its own, and its `else`.
- A derive shows its value.
- What the upgrade made carries labels, for example "Blue citizens" in Civil Violence II.

**Layout fix:** a block that joins two branches could be placed left of the canvas edge and cut off. That happened in
the Ascape Boids' Alignment and Cohesion rules, among ten tabs. It's fixed, and the layout test checks for it.

**Boids redesign:**

- **Details** lists heading and velocity first, marked "built in". They can't be renamed, retyped or removed.
- **Attribute types** include "2D vector". A 2D vector parameter is set in the Parameters panel as a pair, labelled x
  and y.
- **The function menu** of an act lists functions under their library groups: Logical Operators, Numeric Operators,
  Math, 2D Vectors, Graphic and so on.
- **The space view** draws an agent whose style uses `shapeArrow` as a triangle along its heading.

## Not done, or not yet seen

- **Both Boids watched in Studio (2026-12-09).** In each, the arrows point along their headings, and in the new Boids
  their colours match the legend. The blue flock forms in the Ascape Boids, and flocks form and cross the periodic edges
  in the new one. With Obstacles above 0, the Ascape Boids draws its obstacles only in the Obstacles view in the Charts
  column, not in the main view.
  - Fixed: a space view in the Charts column (the Ascape Boids' Obstacles) was drawn as a square as wide as its card.
    It ran out of the card and covered the title of the chart below it. It now fits in its card.
- **Where a value's line enters a block:** when the block also has a flow leaving from the middle, the line comes in
  at the right of the block's bottom edge, as in the new Boids' Steer rule where Turn Toward enters Set Next heading.
  The owner hasn't looked at this yet.
- **An act that names another that names it back:** 114 pairs in the models, in Heatbugs, Civil Violence, Bionland,
  the Ascape Boids, Emergence of Classes and others. Every pair is a select or derive and an evaluate worked out on it,
  most often the evaluate in a `where` or `value`. One pair, in Emergence of Firms, is linked through an input that
  reads the derive's agent. In each, the line from the root's side is drawn, and the evaluate names its selection in
  words, as every block does. No two acts name each other in any other way.
- **A new 2D vector attribute starts at `[0, 0]`.** This is the same for every attribute type, because Details holds
  definitions only and defaults are a run concern. To start elsewhere, a model sets the attribute in an act.
- **The act graph is wide for large rules.** The new Boids' Steer is 5,152 pixels across (16 lanes). The widest are
  the Sugarscape reproduction rules: 7,072 pixels (22 lanes) in IV-e to IV-i. 47 of 1,258 tabs are wider than 3,000
  pixels.
- **Names without a label, now in words:** about half the root acts in the models have no label (113 rules, 44
  initializes, 26 derives, 17 builds). Studio showed them by id. On the owner's word, it now shows the id in words, as
  the Parameters panel does: `deriveNearest` reads "Derive nearest" and `headingColour` reads "Heading colour". This
  holds for tabs, block titles, the selection a block names, and Structure.
