# Roadmap and open questions

What is known to be unfinished, open for the owner to decide, or worth doing next. Keep this
current: remove items when they are done.

## Owner decisions still open

- **`NOTICE` copyright line.** It reads "Miles Parker and contributors"; Metascape LLC may be
  preferred.
- **Sizes and counts below the top level.** A run can set the root scape's attributes and its
  spaces' sizes, but not those of a nested scape: each instance takes the declared defaults
  (Epidemic Regional: every city has the same 20 by 50 map and `individualCount`). A space's size
  cannot name a model attribute either, as a vector's `size` can. One way: let a space's size, and
  a nested scape's attribute, name an attribute of an enclosing scape, read when that scape is made.

## Next work

- **Run and Design as one workspace** (owner, 2026-12-14; built the same day). Decided:
  - _One bar in both._ Play, step, restart, speed and the time sit in the same places in Run and
    Design. In Design only play is live (it goes to the run and plays); the rest show dimmed.
  - _A single Design button_ in place of the Run/Design switch: pressed while designing, and pressed
    again (or play) to go back. No control is labelled "Run", so it does not compete with play.
  - _A run never mixes two designs._ Going to Design and back without changes keeps the run, paused
    where it was. After any change in Design, the run is fresh, paused at the start, with the old run
    as the charts' previous run.
  - _Restart says what waits for it._ No separate "Restart to apply" button: the restart button is
    marked while changes wait, its tooltip lists them, and the Parameters panel marks each waiting
    value where it is, to undo there.
  - _Live by default, inferred._ A parameter read only by the acts that make the model (its build
    and initialization) applies at restart; every other parameter applies at once. Run shows them
    in two groups, "Initialization" and "Iteration". For mscape models this replaces the mview's
    hand-written `live` list; coded models keep the list. A parameter that gives the model its
    shape (a size, an agent count, a count the model keeps itself) stays in Initialization.
  - Left: values waiting for a restart are lost on a visit to Design; not checked in the dark
    theme.
- **Studio UX review, 2026-12-11** (`docs/ux-review-2026-12-11.md`). Findings across Run, Design
  and the act graph. Two declined (zoom, the unmarked random take); the rest done 2026-12-11, listed at the
  end of the review.

- **Dataflow, after schema version 3.** Version 3 is built (`docs/dataflow-review.md`, Built,
  2026-12-04). Left: the review's Studio changes (P2 and the rest) and its open questions for
  the owner.
- **Studio metadata, suite by suite.** The redesign (see `docs/design-brief.md`, as
  amended by `docs/design-changes.md`) renders everything from model metadata with
  fallbacks. Declared legends, readable series labels, time units, rule
  descriptions, inspector field names and things to try exist for the introductory models
  and the brief's stress models; the other suites show no legend, humanized identifiers
  and periods. Work through the ported suites most used
  first (Sugarscape, Civil Violence, Anasazi), without changing model behaviour.
- **Interventions in the address.** A link holds the starting configuration; changes made
  during a run are marked on the charts but not replayed from the link.
- **Rewinding the world.** The charts share a cursor over the run so far; going back in the
  views needs engine snapshots.
- **Experiments.** Sweeps and side-by-side runs are not built.
- **Saved run results** (MetaABM's AData; `docs/metaabm-gaps.md`, gap 6). A typed run-results
  file, with a schema like the mscape model's: the runs, the parameters each ran with, and the
  measurements of each period. The engine writes it and Studio reads it, to show and compare saved
  runs. Experiments now keep their rows in memory only. To build with the experiments work.
- **Model editor.** Design shows and edits mscape models (2026-11-26), with drafts, undo and saving from
  `npm run dev`; see `docs/model-editor.md`, whose "Open for the owner" list holds the editing round's
  questions. Since 2026-11-27: an element is edited where it is defined, with overrides ("Levels"), and IDs
  are renamed across a suite, with drafts per suite; the hierarchy is a navigator of scapes and their rules,
  and structure is edited in a detail view. Since 2026-12-02 Design is three windows, Structure (scapes),
  Details and Acts (rules as tabs): Part 2 of `docs/scapes-and-occupants.md`, which lists what it leaves
  for the owner. Not yet: new models, and editing suites and mviews.
- **Studio look.** A five-step pass on type, fields, colour, the act graph and chrome, from the
  proposal at https://claude.ai/artifact/RvjLEtdcjQVEi8M6monwdM. Built on 2026-12-02: four type sizes
  and three surfaces; values in Details and Parameters as text until touched, with Studio's menu in
  place of select boxes. The owner decided the same day: the named style colours (`colorGreen` and the
  rest) draw the engine's tuned set, not Java's pure colours, while RGB values stay as given; a chart
  counting a state attribute takes each state's colour from the model's style where the style colours
  it and the chart does not choose its own; series names stay in the legend, never as text inside the
  plot; act graph references take one form (see `docs/model-editor.md`). Colour, the act graph and
  lists and chrome were built the same day, so all five steps are in. The owner then had the mscape
  suites that gave Java's named colours as pure RGB values (Bionland, Boids, Civil Violence, Diffusion,
  Retirement, and Sugarscape's sugar and pollution) take the tuned set too, with their mview legends and
  series; magenta, cyan, pink and points on Java's own RGB gradients stay. Left: Emergence of Firms
  still shades between pure colours (and its coded port between others); a style that picks its colour
  from a list (Diffusion's actions) cannot be read for chart colours, so the ABC and ABCDEF mviews give
  each series its action's colour, as the coded charts do; Library cards and the model menu
  need short summaries written into the suites; the suites shown whole on Library cards are listed in
  `library/ModelCard.tsx`, not in the suite files; in Boids (Ascape) the Obstacles view spills over the
  chart below it.
- **Evaluates with no edges are not shown.** The act graph and a rule's readings take only the
  acts a rule's edges reach (`layoutActs`, `reachedFrom`), so at least 45 evaluates in 7 models
  (Bionland Q and S, Boids, Emergence of Firms, Epidemic, PD2DGA, Population; Bionland Q's
  `chaseGap`) are neither drawn nor built in Studio, and removing a rule leaves them in the file.
  Since schema version 3 they stand on their own (`docs/dataflow-review.md`, P1), with the
  aggregates and the selects only aggregates name; their place in Studio is one of the review's
  "Studio changes".
- **Network layout.** `layout: 'force'` is still drawn as a circle.
- **Web Worker execution.** Models run on the main thread with a per-frame time budget.

## Engine gaps found while porting

Each was worked around locally in the suite that needed it; move into the engine when a
second user appears.

- **Ascape-exact neighbourhood search:** done (2026-11-18). The engine's `LatticeRanks`
  (`space/lattice-ranks.ts`) holds Ascape's rank table and searches by it; Civil Violence,
  Bionland and Anasazi use it, each with its own order of offsets within a rank so their runs
  are unchanged (Sugarscape had no copy). A mscape model's `nearest` on a grid searches by rank
  too (`docs/codegen.md`).
- **Ascape diffusion** (mean of neighbours, two-phase); the engine's `diffusion()` shares
  quantity out instead (`ascape/bionland/lattice-model.ts`, `brookings/sugarscape/ascape-space.ts`).
- **Graphs with Ascape semantics:** breadth-first search over a `Graph`
  (`ascape/bionland/graph.ts`).
- **Views:** a grid view cannot draw a network over the lattice (Sugarscape II-5); a continuous
  view takes one scape and cannot hide agents; there is no rotating view (the legacy Retirement view, which the mscape models do without: their rows are cohorts); grid views
  use the first occupant's shape. One-row lattices (Norms, Bionland's strips) are now drawn as
  a scrolling history by `@metascape/react`.
- **Java-style random helpers** (`nextGaussian` with a spare value): `brookings/anasazi/java-random.ts`.

## Mscape models (`@metascape/spec`)

The mscape metamodel is being redone from the MetaABM metamodel so that the AMP `.metaabm` models can be
translated into it directly and become the source of truth (owner direction, 2026-11-16). The
mapping and the review items (R1 to R25) are in `docs/metamodel-review.md`; the owner decided the
last open ones (D1 to D12) on 2026-11-17. The AMP models
in `models/mscape/amp` are now their `.metaabm` files, translated and interpreted; the code
ports are gone, except SIR's.

- **Statistics of nested scapes.** The interpreter does not collect statistics of a nested
  scape's populations, so Epidemic (AMP): Regional, whose individuals live in its cities, has no
  chart.
- **Run specs** (R24). APar and ATest are ported (`packages/spec/src/runspec`), with the Escape
  `.apar` and `.atest` files translated; Studio offers the Epidemic models' run specs. Still to
  do: running a run test, or a sweep, from Studio (an experiment view); a run spec for
  `EpidemicPeriods.java` (100 cities, rare migration, stop period 3000), which has no `.apar`;
  and statistics of nested scapes, without which constraints on Regional's individuals are not
  recorded.
- **Gaps of the mscape metamodel, to fill when a model needs them** (D4). Add each only for a model that
  needs it, as a core library function where possible:
  - networks made by a generator (small-world and the like); removing one link of an agent is built
    (**2026-11-22**: `disconnect` with a `destination`); the introductory Epidemic works without a generator, by flows
    (a ring of sites, each person linked to the k after it and each link redirected by chance),
    at the cost of a rewired link that may land on the person itself or an existing contact;
  - moving by a heading and a speed in a continuous space (**built 2026-11-22**: `move` with `heading` and `distance`; Bionland Step Q and both Boids are mscape models; Pursuit could be);
  - hiding an agent by its style, for Foragers' "Show foragers" parameter.

  Pursuit is left out of the mscape metamodel until then (`docs/metamodel-review.md`,
  Ambiguities).

- **System dynamics.** The SIR example uses AMP's separate system dynamics metamodel (`sd.ecore`:
  stocks, flows, auxiliary variables). Port it after the main metamodel (review item R10); until
  then SIR stays as code.

## Models people share

Owner direction, 2026-11-18: people define models only as mscape models, never in arbitrary
TypeScript. Models should be easy to trade, and to offer to a shared library by pull request; a
common metamodel is what makes that work. Coded models remain only as bundled, reviewed code, until
they are converted. What follows from it, still to design:

- **Method acts** (decided, owner, 2026-11-26). Not fenced: a method's code is a method
  implementation, bundled, reviewed Metascape code, added by pull request and distributed like the
  rest of the code. Method code lives in `models/methods/<org>/<suite>/`, mirroring the suite
  folders, and a method act is implemented by the export of its own name in its suite's methods
  folder; a model can reach only its own suite's files and methods, never a code path of its own.
  A method act with no implementation and no body is an error at load and from the checker. A method is for behaviour the metamodel cannot express, never a workaround
  for a missing declarative feature, which goes to the core library or the metamodel instead (D4).
  D2's switch stays for bodies held in a model. R21 in `docs/metamodel-review.md`, and
  `docs/methods.md` for authors. Busy Beavers is the first such mscape model (2026-11-26): its
  method runs the trials of a step, the machine run and the genetic algorithm's turn. **Value methods** (decided by the
  coordinating session, for the owner, 2026-11-26): a suite may also export pure functions of values,
  called as library functions are and typed by their declarations, for arithmetic over values from more
  than one agent (R21). Emergence of Firms is mscape models with two (2026-11-26): the best effort for a
  firm, a golden-section search, and the utility at an effort. Retirement needed none: it is mscape models
  with new select terms (2026-11-26). The Sugarscape trade models IV-a to IV-i are mscape models with
  seven (2026-11-26): the bargains of the legacy rules `TradeT` to `TradeT4`, each a value method over
  both traders' stocks and metabolisms that returns a vector the acts set both agents from
  (`docs/mscape-pilot/remaining-coded.md`). With them every coded suite has an mscape version but
  Traffic, SIR and Artificial Anasazi, which stayed coded by decision. Traffic was written in acts on
  2026-12-16 (`docs/mscape-pilot/remaining-coded.md`); SIR and Artificial Anasazi stay coded.
- **Running loaded files.** A model file is data: the interpreter only reads it, and generated
  execution (`docs/codegen.md`) puts none of its text into code. So with models written only as
  mscape models, and no method bodies run from files, no sandbox is needed for safety. Optional hardening,
  not a prerequisite: a Web Worker in a sandboxed iframe with no origin of its own and no network
  would contain a bug in the generator, let Studio stop a model that runs away (an endless cascade
  of causes, a population that explodes), and keep the page responsive. It would also be the one
  place a Content-Security-Policy need allow `unsafe-eval`, if Studio ever sets one.
- **Suites and mviews** (done, 2026-11-19; `docs/suites-and-mviews.md`). A suite file
  (`Name.suite.json`) says what a set of models is and who made it; an mview (`Name.mview.json`) says
  how a model is presented. The catalogue finds suites by their files. No mscape suite has
  TypeScript besides tests and method implementations. **Coded suites keep their presentation in
  TypeScript** (views, legends, periods, things to try, inspector fields, live parameters, summary,
  and each model's name, description and provenance) until each model is converted to an mscape
  model; their suite files only name the modules. Still open in the design: the naming questions
  N1 to N7 and Q1 to Q6 there, which were used as proposed.
- **Provenance** (references and lineage built 2026-12-15, suite schema 2;
  `docs/provenance-review.md`). Held by the owner: a "cited in" list of later work that cites
  each model, wanted but left until there is time for the search it needs.
- **Reviewable files.** A pull request is only as good as its diff: a canonical serialization
  (stable key order and formatting), stable IDs, and small files (overlays for model chains, above).
- **Checks on a pull request:** the checker, a run of some periods, the model's run tests (ATest),
  and its provenance and licence present.
- **Authoring.** Hand-written JSON is slow and error-prone (the pilot generated its files with
  scripts), so sharing needs the model editor.

## Moving the coded models into the mscape metamodel

The owner wants every coded model (Ascape, Brookings, the introductory models) written as an mscape
model. Equivalence is statistical: deterministic per seed, with no reproduction of the ports' draws.
No structure is kept only to keep a port's numbers (owner, 2026-11-19): Sugarscape's rule M, Boids
and Schelling, which read their space directly, take the structure the model calls for, and their
numbers may change.
A pilot (2026-11-17, reports in `docs/mscape-pilot/`) wrote Civil Violence Model I (with Runs 1 to 5
as run specs), Sugarscape II-1 to II-3, and Emergence of Classes Model One (with Figures 2 and 3 as
run specs). All three are pure spec, with no method acts, and match their ports over many seeds. They
sit in the catalogue beside the coded models, which have "(coded)" in their names. The mscape metamodel gained `lineOfSight`,
`locationX` and `locationY`. Memory as agents nested in the bargainer works. (R3, no arrays, was
reversed on 2026-11-21: `docs/mscape-pilot/arrays.md`.)

First batch (2026-11-18, `docs/mscape-pilot/easy-models.md`): Simple, the three Brookings Life
models, the introductory Game of Life and the Diffusion models (AB, ABC, ABCDEF, with Big ABCDEF and its
black-and-white version as catalogue entries of ABCDEF) are mscape models, pure spec, with their
port's and the legacy Java's comments in their descriptions, each compared with its port over many
seeds. Kept apart from full equivalence: ConwayLifeSmallWorld lacks the coded port's rewiring parameters,
which the legacy model does not have (see the gaps below), so that port cannot yet be retired (the introductory Life's Periodic is now an
attribute of its lattice); the Diffusion charts count the cells of each action over the whole lattice,
not by halves. Norms, the Coordination Game and the
Prisoner's Dilemmas came in the second pass, below; Traffic came on 2026-12-16.

Second pass (2026-11-21, `docs/mscape-pilot/remaining-coded.md`): mscape models, each compared with
its port over many seeds, for the introductory models (Schelling, Sugarscape, Heatbugs, Wolf Sheep, the
Demographic Prisoner's Dilemma, the small-world Epidemic), Norms, the five Coordination Game steps, the Brookings Demographic
Prisoner's Dilemma (PD2D, PD2DSmallWorld, PD2DCellular, PD2DDemo), Civil Violence (Models I and II,
InterGroup, InterGroupRetr, and every run of the paper as a run spec), Emergence of Classes (Models
One, Two and Peyton, with Figures 2, 3, 6 to 9 as run specs) and Sugarscape II-5 to II-8, as overlays
of II-1 to II-3. Sugarscape Spice II-1, II-2 and IV-1 followed (2026-11-23), with no change to the
metamodel: Spice II-1 is an overlay of II-1 whose agent and cell types extend the sugar ones, and
an agent's move to the cell of greatest welfare is a `maximize` of an evaluate that reads the agent and
the candidate cell, then the nearest free cell as good. The coded versions stay, and Studio no longer lists a coded model that has an mscape
version (`docs/suites-and-mviews.md`). What is left coded, and the gap that keeps each there, is in
`docs/mscape-pilot/remaining-coded.md`. The metamodel gained, with tests and docs: a suite entry's
`runSpec`; the mview `histogram` view, `style` of a space view, and chart formulas (ratio, product,
sum, scale); the measures `variance`, `deviation` and `gini`; `where` (and `not`) on a measurement, and
the root scape (`.`) as the agent of one; `stopWhen` of several constraints that must all hold; and live
parameters (the engine tells the interpreter when one changes).

Open for the owner:

- **Building one model on another: built** (2026-11-18, `packages/spec/src/metamodel/resolve.ts`,
  described in `packages/spec/README.md`). Both are resolved at load into a flat model that the
  checker and runtime never see unresolved, and a selection of a type does not find its subtypes
  (owner decision: for the science it must be plain when behaviour changes).
  - **Overlays**: a model file names a base by `extends` and holds what it adds, replaces
    (by path) or removes. Sugarscape II-2 is now an overlay of II-1 (54 lines against 1,014) and II-3
    of II-2 (7 lines); the resolved models are the files they replaced, byte for byte, so each seed
    runs as before. Without it, Sugarscape's 23 models and Bionland's 21 steps would be about
    40,000 lines of JSON. Steps that are only settings still become run specs or catalogue aliases.
  - **Agent types that extend others**: Civil Violence I has an abstract `person` with the
    placement and walk that citizen and cop each repeated (the two types lose 13 acts between them,
    `person` holds 8, and the file is 20 lines shorter); each seed runs as before. Limits found: an act's targets are its own,
    so a type that adds work to an inherited `initialize` or rule replaces that act (the citizen's
    `place`), and an inherited rule runs where the parent has it unless the child sets
    `execution.rules` (the cop does, to run patrol before walk). Still open: an inherited element
    cannot be removed; there is no JSON Schema for the file forms; Studio shows the flat model.
- **Documentation lives in the model** (owner, 2026-11-18): model files stay JSON, with no
  comments; documentation goes in the `description` of the element it documents (MetaABM's own
  field; no separate `notes` field), including rationale, citations and departures from the
  original.
  The `.metaabm` translation keeps every `description` (the files have no XML comments); the only
  text dropped is the boilerplate on the grid's dimensions array, which R3 removed. The mscape metamodel
  models written from coded ports carry the explanations of the port and of the legacy Java in their
  descriptions: converting a coded model must carry the comments of both into the model, as the
  pilot models and the first batch's do.
- **Coded suites are kept** (owner, 2026-11-26): a coded suite is never retired once the mscape suite beside it covers it, but stays available in perpetuity, and the comparisons of the mscape models with their ports keep running against it. Studio hides a coded model that has an mscape version, and keeps it by its address.
- **Speed.** Mscape models run as generated JavaScript by default, with the same
  runs as the interpreter (`docs/codegen.md`). They are now about 2 to 4 times slower per period than
  the ports (Sugarscape II-1, Civil Violence I, Heatbugs), and 20 times for Classes, against 12 to
  160 times before. What remains is mostly the models' own search work: a `nearest` search by rings
  on a grid (Civil Violence), and counts kept instead of recounted memories (Classes).

Gaps found, to fill when a model needs them (D4):

- a change of a parameter at a period, in a run spec (Civil Violence Runs 3 to 5 use inert
  parameters and a rule instead);
- `toInteger`, or integer results from `floor`, `ceil` and `rint` (the models use real attributes);
- an `other` term for picking another agent of one's own kind without a space (Classes uses
  `minimize` of `zero`);
- the checker warns about a query after a logic act even where it is meant (Sugarscape's "move only
  if the best cell is free"); the models restructure with `all` and `none` of a complement query (since
  2026-11-26 it warns only for a select's queries, not a root act's or a create's);
- a root attribute changed by a `set` is not shown with the parameters in Studio;
- placing a nested scape in a continuous space at computed coordinates (Classes' simplex view);
- how many agents act in a period (Diffusion's repeated draw of 25 cells is a chance per cell;
  Classes and Norms found the same; Norms' tests start at period 20 for it): since 2026-11-26 a
  select can choose a number of agents, `draw(n)` with replacement and `sample(n)` without
  (`docs/metamodel-review.md`, for Retirement), so a rule of the scape can draw the 25 cells; what
  is left is for the drawn agents to run their own acts. Since 2026-11-26 a rule (or schedule) may
  say how many of its agents it runs for in a period, `pick`, a number or an integer attribute of the
  model, drawn without replacement (`docs/metamodel-review.md`, "How many agents a rule runs for");
  Emergence of Firms' employees act so. It is Ascape's partial complete tour; Diffusion, Classes and
  Norms draw with replacement (`repeatedDraw`: an agent may act twice in a period), so none of the
  three can use it as it is; they would need a pick with replacement. The three models are not
  rewritten yet;
  `cause` of an act of another agent type (it reaches only the causing agent's own acts);
  counting the agents that have two attributes at once, for a chart (Diffusion's cells of an
  action in a half of the lattice); a small-world network generator, only if a model needs one
  (ConwayLifeSmallWorld's `radius` and `randomEdgeRatio` are the coded port's own, not the legacy model's; flows build the small worlds of the Epidemic and of Bionland Step S);
- found by the second pass: acts that add to a rule of the base model by an overlay come last in the
  file and so run last (a sibling's order is the order in the file, not `targets`), so a model that
  needs one earlier replaces and re-adds the acts after it (Civil Violence retaliation); a select
  with no `all` term picks one agent, and a query of another kind must be joined to it by an `all`
  to count in the region (the models say so in their descriptions);
- Bionland's lattice steps (A to M, P, the full model and its three data runs as run specs) are mscape models,
  each step an overlay of the one before it and compared with its port over 20 seeds. They needed one change to
  the engine: a lattice that is a torus steps toward and away as Ascape does (`docs/metamodel-review.md`),
  which also changes how EpidemicPlague's fleas step toward a rat. Step Q, in a continuous space, is an mscape model too (a move can go a distance along a heading, and away follows Ascape's plain direction), and so are Steps R and S, on a network with nodes of its own that the bions stand on;
- gaps that keep models coded: see `docs/mscape-pilot/remaining-coded.md` (a region with a direction, arrays);
- **arrays** (owner, 2026-11-21: R3 was the wrong decision): the review of the models is in
  `docs/mscape-pilot/arrays.md`. A vector attribute (`size`), the list functions and functions
  applied to each item are built, and Diffusion ABC and ABCDEF and the Coordination Game use them.
  Vector parameters are built (Diffusion's matrix is three of them), and so are the bit functions
  and a vector sized by an attribute (Spatial IPD is mscape models, with its Memory size). A gap: a keyed
  table, which the legacy Track all partners option of Spatial IPD (one play history for each partner,
  shared by all players) needs. The owner lifted the hold on Sugarscape's genetic models on 2026-11-26:
  III-2, III-3, III-6 and II-4 are mscape models (below).
- **Sugarscape III-2, III-3, III-6 and II-4** (2026-11-26): sexual reproduction, cultural transmission and
  the deciles of wealth, as overlays of II-2 and of III-2, compared with their ports over 16 seeds. A sexual
  agent mates with every fertile neighbour of the other sex (a select with `all`), and the child is
  created with what it inherits from both parents (inputs selected by the rule and by the mate) and put on
  a free cell by the agent, else by the mate. That else needed one addition: a `none` fed only by a
  select's spatial terms is the select's else, which runs when the select finds nothing, as the AMF
  generator wrote it (`docs/metamodel-review.md`, "A select's else"). The checker no longer warns about a
  query after a logic act when the query's selection is a root act or a create, which choose nothing. III-6's
  tags are a vector of bits; a child's is its parents' bit where they agree and a random one where they
  differ, by arithmetic on the vectors with `randomBits`. No method acts.
- **Sugarscape IV-a to IV-i** (2026-11-26): trade, as overlays of IV-1 and of IV-e (IV-1 with III-2's
  reproduction for agents of sugar and spice), compared with their ports over 16 seeds. An agent bargains
  with each neighbour in turn (a select with `all`); the bargain is a value method that returns both
  agents' stocks after it, the trades made and their log prices, and the acts set both agents from it.

The checker now takes an evaluate named in an input as a reference, worked out where it is named, so a
query straight from a select can name one (`docs/metamodel-review.md`, "Evaluates are references");
the gaps the first batch found in the mview (ratios, qualified means, scaled series), in setting
a state attribute from another with the same options, and in colouring cells by a value are closed.

Writing the JSON by hand is slow and error-prone: both Civil Violence and Sugarscape were written
by throwaway scripts that generated the files. This is a cost of the whole effort until a model
editor exists.

## Not ported, on purpose

- `edu.brooksantafe` Heatbugs from Ascape: its directory carries a GNU GPL notice. The AMP
  Heatbugs is ported instead.
- UI code (Swing views, customizers, 3D views) and file-export harnesses; batch harnesses became
  experiment designs where they had a model behind them. Each suite README lists these.
