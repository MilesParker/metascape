# Dataflow in the mscape metamodel: a review

Status: 2026-12-04. A review for the owner, with proposals P1 to P8, decided (see the end) and
built as schema version 3 (see Built). Partly reversed on 2026-12-09: every act is in a flow again (see the end).

The question: which constructs of the act graph are needed, where the dataflow approach earns its
place, and whether its claimed advantages are real. The claimed advantages: no explicit loops in
the visual language; computing only the values that are used; reducing some models to O(1)
operations; and carrying over to other kinds of model (discrete event, equation based).

## Summary

The dataflow is warranted for **agents**: roots that emit them, selections that describe sets of
them declaratively, gates, and commands. That is where the real advantages come from, and one of
them, turning a selection into a search instead of a scan, is already built and measured.

It is not warranted for **values**. Drawing every arithmetic step as an act with an ID and edges
gives the unnecessary labels, and buys nothing that an expression nested in an input does not
also give: a pure expression is just as much dataflow. The owner kept evaluates as acts, so that the metamodel
does not grow an expression language, and took the IDs out of the editor instead (P2).

The largest problem is a missing construct, not a surplus one. With no aggregate over a selection
(count, sum, mean), models count by resetting a scratch attribute and setting it once for each
agent a selection passes. That is a loop with a mutable accumulator, not drawn as one; it makes the
result depend on the order of sibling branches; and it hides from the compiler exactly the
structure that the O(1) and "compute only what is used" optimizations need.

## What the models use

A survey of the 102 mscape models in `models/mscape` (175 act graphs of agents and styles; 3,174
acts; 2,894 edges):

- **Evaluates** are 1,058 acts, a third of all acts. 686 have no label or description. 665 are
  used by exactly one act, and 387 only by other evaluates (they are the inner steps of an
  expression). 85 are used by two acts or more. 308 are used by none: 269 of those are style
  functions, and 39 are the last evaluate on a derive's path, which is how a derive gets its value.
- **Edges out of evaluates**: 798. 486 lead to an act that also names the evaluate as an input, so
  the dependency is stated twice; 312 lead to an act that does not use the value. A further 191
  references name an evaluate that is not upstream of the act naming it (worked out where named).
- **Queries**: 658. 379 come straight from a select. 84 are cardinality terms (`nearest` 35, `all`
  34, `maximize` 8, `minimize` 6, `draw` 1), which constrain nothing; 38 apply `identity` to a
  boolean attribute.
- **Logic acts**: 209 (`all` 152, `none` 43, `any` 14). 120 `all` acts do nothing but join the
  queries of a select; 103 of the 191 selects have one.
- **Sets**: 465. 123 set an attribute from a value computed from that same attribute, 42 of them
  once for each agent an `all` selection passes.
- **Accumulators**: 32 scratch attributes in 17 rules of 15 models are reset and then accumulated
  over a selection within one flow: Life's `live`, Schelling's `neighboursSeen` and `likeSeen`, Civil
  Violence's `copsSeen` and `activeSeen`, seven sums in Boids, Diffusion's counts, Norms, Epidemic,
  Population, Bionland. Classes' `compatible` is the same, reset by a select of its own. None of the
  AMP translations has one; all are in models written here from coded ports.
- **Unused**: groups, schedules and loads, 0 uses each; replace and leave 1 each; method acts 2;
  diffuse 2; watch 5.

## Where the dataflow earns its place

**Selections describe sets.** A select with its constraints says which agents, not how to find
them, so the engine is free to plan the search. This is the advantage the claim of O(1) operations
rests on, and it is already realized (`docs/codegen.md`): a `location2D` with fixed coordinates
finds its cell directly instead of testing every cell (Civil Violence's release tested all 1,600
sites); `nearest` among a grid's cells searches outward by rank; a spatial term the search already
ensures is not tested again (Sugarscape II-1, 5.9 to 1.9 ms per period). AMF's generators did the
same, compiling a select and its queries into one `find…` call.

**Iteration without loops.** A rule runs for every agent, and a select with `all` passes every
member on; neither needs a loop, an index or a loop variable drawn in the graph. Loops are the
hardest thing for a box-and-wire language to draw (frames and C-shaped blocks), so this is a real
gain for the editor. It holds only where the iteration is a map (each member does something) or a
filter. Where it is a reduction, the models fall back on accumulation (below).

**Every write is declared.** Only `set` and the commands change state, and each names what it
changes. So the attributes each rule reads and writes are known when the model is compiled. That
is what lets derived values be recomputed only when an input changed (R16), what would let an
attribute nobody reads go uncomputed, and what would let rules whose writes do not overlap run in
parallel. This comes from the metamodel being closed and declarative, not from each value being an
act; expressions nested in inputs are just as analysable.

**Roots are triggers.** Rule, schedule, initialize, watch, derive and perform start flows on
different events. This is what carries over to discrete event models: an event handler is a root
and its flow is the handler. The dataflow of values plays no part in it.

## Where the encoding costs and buys nothing

**One act per step of arithmetic.** Life's pattern corner, `world.width / 2 - 1`, is two acts,
`originX` and `originXLess`; its thirteen pattern cells are 65 acts. The 686 unlabelled evaluates
have IDs only so that something can point at them. An expression nested in an input is pure,
unordered and lazily evaluable, exactly as a chain of evaluates is; common parts can still be
shared by naming them. Nesting also fits the owner's decision that evaluates are references, not
variables (2026-11-18): an expression whose leaves name selections is worked out where it is used,
on what those selections are bound to there. Visual languages that work well for arithmetic do the
same: Scratch and Blockly nest expression blocks in the slots of statement blocks, and LabVIEW,
which wires every operation, added Formula and Expression Nodes for writing arithmetic as text.

**Edges that repeat a reference.** An edge into or out of an evaluate either restates an input
reference (486) or carries nothing (312). The position of an evaluate matters in only two ways
today: it decides which selections are bound, which the evaluate's own `selected` already says;
and an evaluate between a select and a query moves the selection boundary (next item).

**Meaning by the shape of the graph.** Whether a query narrows the set a select chooses from, or
tests the agent already chosen, depends on where it sits (`regions` in `flow-graph.ts:181`):
queries reached from the select through queries alone constrain the set, except a query that is
not spatial and follows another query, which tests what was chosen; anything past a logic act
tests what was chosen. So `select → neighbor → sameGroup` picks a neighbour at random and then
tests its group, while `select → neighbor, sameGroup → all` picks among the neighbours of the same
group. The same conjunction, two meanings. This is the guide's "selection boundary", which the
checker warns of in one case (R18). Cardinality as a query term adds 84 acts that constrain
nothing, and conjunction has two spellings, a chain or a fan into `all`.

**Accumulation instead of aggregation.** Schelling's `assess` fans out to three branches that must
run in the order written: reset `neighboursSeen` and `likeSeen` to zero; for each neighbour add one
to each; then divide one by the other and compare with the tolerance. The semantics say order is
not part of a flow's meaning; this model depends on it, and is right only because sibling branches
run in file order. Life's Count rule does the same with `live`, and Classes' choice with
`compatible`, which is why Classes generated runs 20 times slower than its coded port: the port
keeps counts, the model recounts every memory for every choice (`docs/codegen.md`, What remains;
`docs/mscape-pilot/classes.md`). Because the count is ordinary state written by a sequence of sets,
no compiler can keep it incrementally, skip it, or reorder around it without first recognising the
pattern.

**Styles are ordered effects in evaluates.** The 269 style evaluates are not pure: `colorRGB` sets
the current colour of an accumulator and `graphicFill` draws with whatever colour and shape were
set before it on the path (`StyleAccumulator`, `functions.ts:77`). Life's `fillGreen` has no inputs
and takes its colour from its place after `green`. R8 decided that a style's acts say what the agent
looks like and nothing about when; the encoding makes them ordered commands.

**A derive's value by position.** A derive's value is "the last evaluate its flow reaches"
(`flows.ts:795`): position again carries meaning that a field would state.

## The claimed advantages

| Advantage                 | Verdict                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| No explicit loops         | Real for maps and filters over agents. Broken for reductions: the 32 accumulators are loops with mutable state, unseen. Bounded numerical iteration (a golden-section search, a negotiation, a Turing machine) is in value methods for three suites, which is the right place.                                                                                                                                             |
| Compute only what is used | Real, and already done for evaluates (lazy, remembered) and derives (recomputed when an input changed). Owed to purity and declared writes, not to evaluates being acts. Blocked where state is a scratch accumulator, and where style evaluates have effects.                                                                                                                                                             |
| Reduce to O(1)            | Real and demonstrated for selections (direct lookup, search by rank). The next step, counts kept up to date as agents change instead of recounted (Life, Classes, Civil Violence's vision), needs a declared aggregate. Collapsing a well-mixed population into counts per state is possible in principle for models whose rules read only aggregates and the agent's own state; that too starts from declared aggregates. |
| Discrete event models     | Carried by the roots as triggers, not by the dataflow of values. Missing: a cause after a delay, and an engine scheduler by event time; the engine steps by period.                                                                                                                                                                                                                                                        |
| Equation-based models     | A derive is an auxiliary; stocks need integration (the system dynamics extension, R10). What equations need is a dependency graph of pure values, which nested expressions give as well. Aggregates are also what joins an agent model to its mean-field equations.                                                                                                                                                        |

## Proposals

In order of value. Each would come with a translation of the models (a script, schema version 3);
the `.metaabm` originals stay as they are.

**P1. Aggregates over a selection** (agreed, 2026-12-03). An aggregate is an evaluate whose
`selected` is the select whose members it reduces. `count`, `sum`, `mean`, `minimum`, `maximum` and
`any` are core-library functions of a new kind, aggregate. Every other evaluate whose selection
takes all agents is worked out once for each member; an aggregate is worked out once over all of
them, and gives one value. No new form of input is needed:

- Which agents: the members of its `selected`, the mechanism every act uses. Which agents those are
  is said on the select (its queries today, its `where` after P3). A narrower set is a second
  select, naming a second relationship: Schelling's "the neighbours" and "the neighbours like me".
- Whose attribute: an input with no `selected` belongs to the act's own selection, as everywhere,
  so `sum` over `neighbours` of `resident.wealth` reads each neighbour's wealth.
- The result: an act outside the selection names it as it names any evaluate. Schelling's
  `setLikeShare`, on the acting resident, uses `{ evaluate: "likeCount" }`.
- The checker requires that an aggregate's `selected` is a select, and that its value is used
  outside that selection.
- Standing on its own (owner, 2026-12-03; reversed 2026-12-09, see the end): an evaluate that acts only name, an aggregate, and a
  select that only aggregates name are not steps in a flow. They have no edges and are worked out
  where they are named, as evaluates already are. Studio must show them, and let them be built, in
  a place of their own; the act graph today draws only what a rule's edges reach (roadmap).

```json
"likeCount":   { "kind": "evaluate", "function": "count", "selected": "alike" },
"totalWealth": { "kind": "evaluate", "function": "sum", "selected": "neighbours",
                 "inputs": [{ "attribute": "resident.wealth" }] }
```

Life's Count rule becomes one set, `live ← count` over the live neighbours, with no reset.
Schelling's `assess` becomes `likeShare ← count(alike) / count(around)` when `around` has a member
and 1 when not, and `unhappy` from that share, with no scratch attributes and no order between
branches. Classes' choice of demand becomes a count of `recall`, the bargainer's memories that fit, inside the
payoff that `reply` maximizes over the demands; `fits`, on `recall`, compares each memory's share
with `room`, on `reply`. Each input names one selection, as Schelling's `sameGroup` names `around`
and `assess`. `reply` has a demand in hand because `recall` is worked out from inside its weighing
(owner, 2026-12-03). The scratch `demand.compatible`, the select that resets it and the act that
adds one per memory go. This removes the 32 accumulators and their acts. Because a count is declared, the planner
can see that one select narrows another and share the search, and codegen can keep counts up to
date as agents change instead of recounting, as Classes' coded port does. Life still needs its two
rules, so that every cell counts before any changes; that order is the rules' order, which the
model states (R14).

**P2. Unnamed evaluates** (agreed, 2026-12-03). The model does not change: every evaluate stays an
act, with its ID, in the graph and with its edges, and no form of nested expression is added (a
`call` value was considered and set aside, as the start of a general-purpose language). What
changes is the editor. Studio does not show an evaluate's ID: an evaluate block reads
`= 1 − legitimacy`, and Studio makes the ID up when one is added. A label is shown when the
modeller gives one, which is how a step that deserves it is named and described. An act that uses
an unnamed evaluate shows the evaluate's expression in its field, `hardship × (1 − legitimacy)`,
not a blank that only the line explains. The translation leaves evaluates as they are.

**P3. A select holds its set** (agreed, 2026-12-03). The constraints and the cardinality become fields of the select:
`where` (spatial terms, and conditions combined with `and`, `or` and `not`, since a region holds
`any` and `none` acts today) and `take` (one, all, nearest, minimize or maximize of a value,
draw or sample a number), with an `else` exit for when the set is empty (today a `none` after the
select). Everything after a select comes after the choice, so a test of the chosen agent is an
ordinary query after it, and the boundary rule goes. The select has no field for that test
(owner, 2026-12-03): "pick one neighbour, then is it a cooperator?" is a select with `neighbor`
that takes one, followed by a query; "pick among the neighbours who cooperate" is a select with
both in its `where`. Cardinality and choice are separate fields (owner, 2026-12-08):
`cardinality` says how many, `one`, `all` or a number drawn at random (`{ draw }` with
replacement, `{ sample }` without), and every select states it; `by` says which one, `nearest`,
`{ minimize }` or `{ maximize }`, and is allowed only with `one`. A select of cardinality one
whose `where` several agents meet, with no `by` or with a tie, takes one of them at random. There
is no "keep every tie". A value may be read from a select of cardinality one; a select of more
than one is read only by an aggregate. The search planner reads the same terms it
reads now. Up to 379 queries and 120 joins become fields; the select node shows its terms inside
it.

**P4. Conditions as values** (agreed, 2026-12-03). `and`, `or`, `not` (named as the logic acts are, P8) and a
conditional value (`choose(condition, then, else)`) in the core library (D4: library functions where possible). Gates stay for conditional behaviour,
which the graph shows well; a value that depends on a condition no longer has to be split into two
gated sets (Life's `setOn` and `setOff`, Schelling's `likeShare` and `alone`).

**P5. A look act for styles.** Not taken (owner, 2026-12-03): styles stay open-ended, a chain of
style evaluates (`colorRGB`, `shapeRectangle`, `graphicFill` and the rest) as today, so that what a
style can draw is not limited to a fixed set of fields. Style evaluates remain ordered effects,
the one place where an evaluate is not pure.

**P6. A derive states its value** (agreed, 2026-12-03). `value: Input` on the derive, in place of the last evaluate on
its path.

**P7. What is unused and unsupported.** Kept for now (owner, 2026-12-03), since they can be
dropped later: load (0 uses, unsupported), geography and value layers (unsupported), shape and 3D
styles (unsupported), and replace (1 use; a disconnect and a connect). Schedule has 0 uses but is
the hook for discrete events, and stays. Groups are dropped (owner, 2026-12-03): a group inside an
owner's acts has no use in the MetaABM originals, whose every `AGroup` is an owner's root group
(the `acts` record), nor in the mscape models; behaviour is reused through type extension and
overlays. Act IDs become plain within their owner (`step`, not `moves.step`). The four kinds of
library function (operator, logical operator, generic, generic logical) become one, with an output
type and an optional symbol (agreed).

**P8. The logic acts are `and`, `or` and `not`.** Today "all" names two things: the logic act
that joins flows (AND, 152 uses) and the query function that takes every agent a select finds (34
uses). NOT has two forms: the `none` act and the `not` query function (5 uses). The editor already
shows `all` and `any` as AND and OR, but only on screen, so the files and the editor disagree.

- The logic acts become `and` (was `all`), `or` (was `any`) and `not` (was `none`). `not` takes
  one input. 40 of the 43 `none` acts have one already. The other 3 are Life's `dies`, which is
  `none` of the same two branches that `lives` is `any` of, and becomes `not` of `lives`.
- `all` keeps only the meaning of how many agents a select takes: one, all, nearest, minimize,
  maximize, draw, sample. It is a query function until P3 makes it the select's `take`.
- P4's functions for conditions that are values take the same names, `and`, `or` and `not`, and
  `not` replaces the query function of that name: the acts combine conditions that are flows, the
  functions conditions that are values, with the same meaning.
- The 13 `all` acts with one input (Bionland's `closestOne` after `nearest`) join nothing and are
  dropped in the translation.
- A `not` that follows only a select's spatial terms means that nothing was found (Sugarscape
  III-2's `noRoomHere`), as `none` does today, until P3 gives the select its `else`.

The names depart from MetaABM's `AAll`, `AAny` and `ANone`. The importer (`translate.ts`) writes
the new names, and the `.metaabm` originals stay as they are. The kinds change in `types.ts`, the
logic kinds in `flow-graph.ts`, the interpreter, codegen and checker; the editor's display mapping
goes. The counts are of the base models; overlays have more.

P1 and P3 remove acts; P2 removes none, and changes only what Studio shows. P1 has a
measured performance case; P2 and P3 change no run.

## What stays

The act graph: roots as triggers, selects as sets, gates, commands, cause and perform. Flows of
agents with the context of their path. Bindings as references to relationships. No statement order
within a flow, which after P1 is true of the models as well as of the semantics, except where
commands on separate branches see each other's changes, as the semantics already say.

## Studio changes

What the decisions above ask of Studio. Specified 2026-12-08 for the editor work; all seven
built 2026-12-08 (see "Studio, built" below).

- **A root's tab shows every act its flow uses** (P1; owner, 2026-12-08). An act that no flow
  reaches is drawn in the tab of the root whose flow names it, not only the acts its edges reach.
  Across the models there are 327 such acts (evaluates, aggregates and the selects they read),
  and each is named by exactly one root: 190 by a rule, 90 by a derive, 23 by an initialize and
  15 by a perform. So a derive's tab shows how its value is worked out (Boids' mate distance
  shows `closestMate`; Sugarscape II-4's share shows `sexualAgents` and `mostSugar`). No new kind
  of root. An act that no root names is a leftover: removed from the models, and reported by the
  checker. Removing a rule removes the acts only it names.
- **No IDs on evaluates** (P2). An evaluate block shows its expression, and its label only when it
  has one; Studio makes up the ID of a new evaluate.
- **A field that uses an unnamed evaluate shows its expression** (P2), so the field does not
  depend on following the line.
- **`and`, `or`, `not`** (P8). The display mapping of `all` and `any` to AND and OR
  (`reading.ts`) goes, since the kinds carry the names; `not` is shown as such.
- **A select shows its terms** (P3): its `where`, its `cardinality`, its `by` and its `else`
  inside its block (Studio already edits `cardinality` and `by` with pickers); a test of the
  chosen agent is a query after it.
- **A derive shows its value** (P6), which may be a `choose`.
- **The selects the upgrade made** (`…Also`, `…Else`) and the evaluates of `and`, `or` and `not`
  it made for `where` terms get labels; they have only their IDs.

### Studio, built

Built 2026-12-08 in Studio's design mode, each as specified above.

- **Every act a flow uses** (`design/tab.ts`, `layout.ts`, `relations.ts`; replaced on
  2026-12-09, see the end: every act is in a flow, and every line goes down). A root's tab shows
  the acts its flows reach, by targets and by a select's `else` (an `else` was not drawn
  before), and the acts no flow reaches that they name, transitively. A named act hangs below
  the act that uses it, after that act's flow; its line goes up into that act, with its arrow
  there, at the right of the act's foot when a flow leaves from its middle. Where an act names
  one that names it back (a select's `where` names an evaluate worked out on each agent of the
  set, whose selection is the select), the tab keeps the line from the root's side; the other
  is named in words, as every block names its selection. A named act has no port to add an act
  after it, and neither has a derive. Removing a rule removes the acts only its tab shows;
  removing any other act removes the named acts that only it names, and the removal's preview
  marks them. The spec says what an act names (`namesOf`, `valuesOf` in `flow-graph.ts`).
- **Leftovers.** With the models resolved (overlays merged), no act is both unreached and
  unnamed: the checker already reported such an act, and every model passes it. What was left
  was flow on acts no flow reaches: Emergence of Firms' `ahead` → `aheadRound` → `forward` and
  `behind` → `behindRound` → `backward`, targets between evaluates that `best`'s `where` names.
  Those four targets are removed, and the checker now reports targets on an evaluate no flow
  reaches (gone 2026-12-09: those evaluates are references of `best`'s `where`).
- **Evaluates** show what they work out, and their label first only when they have one. A new
  evaluate's ID is made up from its kind, as for any new act.
- **A field that uses an unnamed evaluate** shows its expression, two evaluates deep (`…`
  beyond), and an aggregate's select (`count of around`). The picker offers evaluates the same
  way.
- **`and`, `or`, `not`** are shown and offered by their names.
- **A select** shows its `cardinality` with a draw's or sample's count, its `by` with the value
  it ranks by, each term of its `where` on a line of its own (worked out on each agent of the
  set), and its `else`.
- **A derive** shows its value on a line of its own, edited by the value picker.
- **Labels** for what the upgrade made: Civil Violence II's `everyCitizen` and
  `everyCitizenAlso` (Blue and Green citizens), AB Diffusion's `neighbors` and `neighborsAlso`
  (Neighbours playing A and B), and the `diesEither` of the three Life models (Three, or
  survives). No unlabelled `and`, `or` or `not` evaluates made for `where` terms remain.
- **Not done.** In Boids' steer rule (70 named acts) one line of a value two acts use joins
  another just below where that one branches; the routing of joins does not yet keep the two
  apart.

## Built

Schema version 3, 2026-12-04, on main. All of the agreed proposals but P2, which is an editor change.

- **Metamodel** (`packages/spec/src/metamodel/types.ts`, `schema.ts`). A select holds `where`,
  `cardinality` (`one`, `all`, `{ draw }`, `{ sample }`), `by` (`nearest`, `{ minimize }`,
  `{ maximize }`), `else` and `includeSelf` (P3); a move has `step: toward | away`. A derive has
  a `value` (P6). The logic acts are `and`, `or` and `not` (P8). Groups are gone. A library function is one
  kind: an operator is a function with a `symbol`, a condition one whose output is a boolean, an
  aggregate one marked `aggregate` (P7, in part).
- **Library** (`core-library.ts`, `functions.ts`). The aggregates `count`, `sum`, `mean`,
  `minimum`, `maximum` and `any` (P1); `and`, `or`, `not` and `choose` as functions (P4). `sum`
  of a vector adds its items (see "One sum" below).
- **Checker, interpreter and generated code.** A select or evaluate that no flow reaches stands on
  its own and is worked out where it is named, and remembered there (reversed 2026-12-09: every
  act is in a flow but the references listed at the end). An aggregate searches its
  select from where it is named. The `where` terms are tested in order. A select's `else` is
  decided from the same search as its flow. `docs/codegen.md` says how the generated code does it.
- **Upgrade** (`metamodel/upgrade.ts`, `upgrade-values.ts`; `upgradeModel`). Version 2's regions
  and exits become selects: the spatial terms and the queries on candidates become `where` terms
  (a logic combination of them an evaluate of `and`, `or` or `not`), the cardinality terms
  `cardinality` and `by`. A select that version 2 chose from in more than one place becomes one
  select for each (`…Also`), and an else that searched with other tests one of its own (`…Else`). A derive whose
  flow had gates states its value with `choose`. An accumulator (a select that takes all, whose
  flow only adds one or a value to an attribute outside it) becomes a select standing on its own,
  an aggregate, and one set where the select was; a clear to zero just before it goes when nothing
  between reads it. The importer upgrades what it translates, and notes each of these.
- **Models.** Every mscape model (102) is version 3, written by `models/scripts/upgrade-v3.ts`
  from the version 2 files, with overlays kept as overlays. 22 models count by aggregates now:
  Life (four), Schelling, both Boids, Civil Violence (five), Classes (three), Norms, Population
  (three), Epidemic, AB Diffusion and Bionland S. The examples written in TypeScript are upgraded
  the same way.
- **Runs.** Every model, interpreted and generated, seeds 1 and 2, 25 periods, against the runs of
  version 2: 94 of 102 the same. The other 8 (Sugarscape II-4, III-2, III-3, III-6 and IV-f to IV-i)
  differ because version 2 searched a second time for the else of `roomHere` and `placeHere`; with
  that else upgraded as a select of its own, all 24 Sugarscape runs are the same.
- **Speed** (ms per period, `models/scripts/bench-mscape.ts 100 3`, version 2 → version 3; one
  machine, so differences of about a tenth are noise):

  | model             |     interpreted |     generated |         coded |
  | ----------------- | --------------: | ------------: | ------------: |
  | Civil Violence I  |   7.303 → 8.098 | 2.603 → 2.640 | 0.895 → 0.862 |
  | Sugarscape II-1   |   1.766 → 1.653 | 0.793 → 0.778 | 0.396 → 0.384 |
  | Classes Model One |   6.705 → 4.624 | 1.050 → 1.020 | 0.049 → 0.049 |
  | Heatbugs (AMP)    |   3.341 → 3.247 | 2.093 → 1.983 | 0.586 → 0.573 |
  | Life              |   6.877 → 6.343 | 2.219 → 2.071 |             - |
  | Schelling         | 16.325 → 10.202 | 3.424 → 3.832 |             - |

  Classes interpreted is a third faster, its counts now aggregates, but generated it is the
  same, still about 20 times the coded port: an aggregate recounts the memories each period as
  the accumulator did, where the port keeps counts (see the codegen doc). Schelling, whose counts are
  aggregates too, is faster interpreted and about a tenth slower generated.

- **Studio** compiles and shows what it showed: a select's scope is the select itself, and its
  choice marks come from its `cardinality` and `by`. The Studio changes above were built on
  2026-12-08 ("Studio, built").
- **Cardinality and choice** (2026-12-08, open question 1). `take` and `ties` became
  `cardinality`, which every select states (the schema and the checker report a select without
  it), and `by`, which the checker allows only with `one`. With `one`, several agents that meet
  the `where`, with no `by` or tied by it, give one at random; nothing keeps every tie. A value
  read from a select that stands on its own (an evaluate that is not an aggregate, or an
  attribute input) needs cardinality one; for any other, only an aggregate, its terms and what is
  worked out on each of its agents may read it, and the checker says so. `flow-graph.ts` gives a
  select's cardinality and its choice as two kinds. The upgrade from version 2 writes
  `cardinality: one` where version 2 said nothing, and notes a select that took every agent tied
  best (Sugarscape II-4's original), which now takes one of them. Every model was rewritten by a
  script, `cardinality: one` where `take` was absent. Sugarscape II-4's `richest` select (of
  `maximize` sugar, every tie) and the value read from it became a select of all the sexual
  agents, `sexualAgents`, and the aggregate `mostSugar`, the `maximum` of their sugar; `share` is
  the agent's sugar over it. Studio shows the two fields where it showed `take`, and a select of
  cardinality one shows its `by`, "at random" when it has none; each is edited by its picker.
  Every model, interpreted and generated, seeds 1 and 2, 25 periods, runs as it did before the
  change, II-4 included.
- **One sum** (2026-12-08, open question 3). `total` is gone: the aggregate `sum` of the library
  has a second meaning, `ofVector`, a function of its own in the library's types, with its own
  implementation. Given a vector (an attribute with a size, an evaluate that gives one, or a
  multi-value) `sum` adds the vector's items; given anything else it is the aggregate. The
  checker, the interpreter, the generated code and Studio's pickers each decide by the type of
  the first input, so an evaluate of `sum` of a vector is not an aggregate and does not reduce its
  selection. The upgrade no longer renames version 2's `sum`, and so neither does the importer.
  Coordination Game steps 1 and 3 and Sugarscape III-6 say `sum` again. Every model,
  interpreted and generated, seeds 1 and 2, 25 periods, runs as it did before.
- **Aggregates of no agents** (2026-12-08, open question 5). Each has a fixed answer: `mean` 0,
  `minimum` +∞ and `maximum` −∞, as `count` and `sum` give 0 and `any` false. The library's
  descriptions say so, and an aggregate's `reduce` (in `functions.ts`, used by the interpreter and
  the generated code alike) gives a value, never none. A select of cardinality one that takes
  nobody is as before.
- **Scratch counts dropped** (2026-12-08, open question 8). An attribute set from an aggregate and
  read only later in the same flow is gone, with its set; what read it reads the aggregate. Where
  the attribute was real so that a share is not truncated, an evaluate multiplies the count by
  a real 1 first. Each model does what it did:
  - Schelling: `likeSeen` and `neighboursSeen` dropped; the share is the like count (as a real)
    over the neighbour count. `likeShare` and `unhappy` kept: charts gather them.
  - Norms: `sampleCount` and `sampleOnes` dropped; the share is the count holding norm 1 (as a
    real) over the count in range. `sampleRadius` and `sampleAverage` kept: they pass the radius
    to the `sample` act and its answer back.
  - Civil Violence I: `copsSeen` and `activeSeen` dropped. II: `blueCount` and `greenCount` (the
    chronicle's) and `otherSeen` dropped. II with Retaliation: its own set of `otherSeen` dropped
    too.
  - Boids (Ascape): `flockX`, `flockY`, `flockSize`, `cosSum`, `sinSum` and `alignSize` dropped.
  - Boids: `sumVx`, `sumVy`, `cohX`, `cohY` and `seen` dropped, and `sepX` and `sepY`, set from
    0 less a sum. `nextVx` and `nextVy` kept: every boid works out its velocity before any
    takes it.
  - AB Diffusion: `countA` and `countB` dropped.
  - Population (and its Coupled and Small World overlays): `poll` and `sample` dropped.
  - Epidemic (small world): `rank` dropped, and its line in the mview. `infectedContacts` kept:
    every person counts before anyone changes.
  - Kept elsewhere: Life's `live` (three Brookings models and the introductory one), counted
    before any cell changes; Bionland S's `rank`, read of the other nodes when the ring is
    joined; Classes Model One's `compatible`, an attribute of each demand read when the
    bargainer compares them; Coordination Game's `totalScore` (read by neighbours) and step 3's
    `totalReds` and `totalBlues` (read in the `update` rule), set from `sum` of a vector.
  - Not touched: ABC and ABCDEF Diffusion's `count`, a vector a flow adds one to for each
    neighbour, not an attribute set from an aggregate.

## For the owner

Agreed (2026-12-03): P1; P2, as an editor change; P3, with a test of the chosen agent as a query
after the select; P4; P6; P8; groups dropped and the rest of P7 kept for now; P5 not taken; and these details:
`toward` and `away` move to the move act and `includeSelf` becomes a field of the select (P3);
`ties: all` beside `take` (P3); the aggregate `any` keeps that name (P1); the conditional value is
`choose` (P4); inputs are worked out left to right, so that random draws keep their order; the four
kinds of library function become one (P7).

The order of work (owner, 2026-12-03): all at once, as schema version 3. The metamodel, checker,
interpreter, codegen and importer are built for every agreed proposal and tried on a few complex
models, iterating as needed; then every model is translated in one step. Studio is kept working,
and the Studio changes above wait for the editor work.

Open questions from building it (2026-12-04), each taken the conservative way for now:

1. **Decided (owner, 2026-12-08): cardinality and choice are separate fields (P3).** A value read
   from a select of cardinality one reads the agent it takes; from a select of more than one, only
   an aggregate may read. Sugarscape II-4's richest agent becomes the `maximum` of sugar. Was:
   **A value read from a select that stands on its own** reads the first agent it takes, and is
   an error when it takes none, except in a derive, which then has no value and the attribute
   keeps its initial one, as a version 2 derive whose flow did not reach its value (Boids' mate
   distance with one boid on a team). Should such a read be allowed at all, or only aggregates?
2. **Decided (owner, 2026-12-08): kept lazy.** `choose` works out only the branch it picks, `and`
   stops at the first false input and `or` at the first true one, as in any language; Sugarscape's
   spice models rely on it to not divide by no sugar. The order of random draws is not a reason
   either way. Was: **`and`, `or` and `choose` as functions are lazy**: they work out only the inputs they need,
   so a random draw in an input that is not needed is not made. That keeps version 2's short cuts
   (and its random draws), but it is an exception to "inputs are worked out left to right".
3. **Decided (owner, 2026-12-08): one `sum`.** Given a vector it adds the vector's items; given a
   number worked out on each agent of a select, it adds it over them. The input's type decides,
   and no input fits both. `total` goes back to `sum` (Coordination Game steps 1 and 3,
   Sugarscape III-6). Was: **`sum` of a vector is now `total`**, since `sum` is the aggregate.
4. **Decided (owner, 2026-12-08): one search.** The else is taken when the select's own search
   finds nothing; a second search finds the same. Runs are not kept the same across versions:
   what matters is what the model does. Was: **The else is decided from the one search.** Version 2 searched again for it, so eight
   Sugarscape runs differ (Built). Is one search the meaning wanted?
5. **Decided (owner, 2026-12-08): fixed answers.** Of no agents, `mean` gives 0, `minimum` +∞
   and `maximum` −∞, as `count` and `sum` give 0 and `any` false; no aggregate is without a value.
   Was: **`mean`, `minimum` and `maximum` of no agents give no value**; `count` and `sum` give 0 and
   `any` false. A read of no value is an error where it is used.
6. **Settled by P8 (owner, 2026-12-08).** Was: **A `not` has one source.** A version 2 `none` of several became `not` of an `or`.
7. **Decided and done (owner, 2026-12-08): Classes sets its count.** `countCompatible` sets
   `demand.compatible` to the count of compatible memories; the clear before it stays, since a
   bargainer that picks at random counts nothing and every demand must tie. Was: **Classes
   clears its counts in another rule**, so its upgrade adds the count to the attribute
   (`compatible = compatible + count`) rather than setting it. The rules could be merged by hand.
8. **Decided (owner, 2026-12-08): clean up everything that can be.** An attribute set from an
   aggregate and read only in the same flow goes, and the aggregate is read where it was used
   (Schelling: like ÷ neighbours, with no `likeSeen` or `neighboursSeen`). One that another
   rule, a later period, a chart or a style reads stays (Life's `live`, read when every cell
   updates together). Was: **The attributes accumulators used are kept** (Life's `live`, Schelling's `likeSeen`), set
   once from the aggregate. Where a rule reads one only in the same flow, the aggregate could be
   read in its place and the attribute dropped.
9. **Closed (2026-12-08): nothing to decide.** What the seven models do is unchanged. Was: **The
   order flows run in changes in seven models** (Demographic PD, Heatbugs, Markets, Wiki
   Example, Classes Peyton and Two, Sugarscape II-6) where folding queries into a select
   moved acts in the written order; their runs are the same. The importer notes where.
10. **Closed (2026-12-08): no model has it**; the importer notes it where it translates one. Was:
    **Two selects split from one can both reach an act that names only the first** (TestMovement's
    `andOrAgent`, in the importer's tests; no catalogue model). The importer notes it.

## Reversed (owner, 2026-12-09): every act is in a flow

Version 3 left evaluates and selects that only other acts name out of every flow ("standing on its
own", P1, and the checker rule that reports targets on an evaluate no flow reaches). In the act
graph that hung such acts below the acts using them, with lines going up, so a rule's graph was no
longer a DAG from its root: Boids' Steer shows Neighbours and Crowding with no line from Steer and a
second path into each set, and an evaluate has no port, so nothing can be added after one. The owner
reviewed it on 2026-12-09: the original act design is a DAG, as in AMF, and version 3 strayed from it.

Decided:

- **Every act is reached from its root by flow**, evaluates and selects included, as in AMF. An
  evaluate is a step: acts that use it (a set assigning it, a query or select using it as a
  predicate, another evaluate) come after it. The checker requires every act to be reachable from a
  root, and stops reporting targets on evaluates.
- **The port under every act adds any kind of act after it.** An act added after an evaluate uses
  it in its first value field (a set's parameter, a query's or evaluate's input).
- **Lines go down from the root only.** No line goes up into the act that uses a value.
- The models are upgraded so that every act a flow used to name is reached by flow again.

Still references, not flow steps, shown as text in the field that names them: an evaluate worked
out on each candidate of a select's own `where` (Boids' `flockGap` on `flock`), and a derive's value
(`closestDistance` on `closest`, chosen from `deriveNearest`). Whether these too should follow AMF's
form (select → evaluate → query; the derive's value as the last evaluate on its path) is open for the
owner, together with every other departure of version 3 from AMF, listed in the next section.

### Built (2026-12-09)

- **Checker** (`check.ts`). Every act is reached from a root, through targets or a select's
  `else`, or is one of the two references below; anything else is an error that names the act
  using it ("No flow reaches this evaluate, which `x` uses"). The rule that reported targets on an
  evaluate no flow reaches is gone. A new check follows flow and references together: an act
  must come after what it names, so a value named downstream of where it is worked out, or a loop
  through names, is reported with its path.
- **References** (`referencesOf` in `flow-graph.ts`). What stays a reference: the acts a select's
  own `where` and `by` name, worked out on each candidate (transitively, while their selection
  leads back to the select), and what a derive's `value` names, transitively. These are drawn in
  no flow and shown as text in the field that names them.
- **Gathering** (`gather` in `flow-graph.ts`; the interpreter and the generated code). A select
  whose flow, through evaluates only, ends in aggregates over it gathers: the evaluates between
  are worked out on each member inside the aggregate, the aggregates are worked out once, and
  their targets go on with the agent that made the select. Boids' Crowding is one: Crowding →
  the gap to each one → … → Separation, the sum, → the rest of Steer on the boid. The checker
  allows only evaluates between a gathering select and its aggregates, no `else`, and nothing
  entering that stretch from outside it.
- **Upgrade** (`upgrade-flows.ts`, `flowEveryAct`; `models/scripts/upgrade-flows.ts`). Each act no
  flow reached goes just before the first act in flow order that names it, in the order its values
  are worked out, as one chain; a select's chain is the select, the acts worked out on each
  member, then its aggregates. Where the act using it has several sources, the chain goes after
  the act they all come through, and the upgrade notes it (no model needed that). The importer
  runs the same step. Every mscape model was upgraded: 159 new flow edges in 24 files, and the
  examples written in TypeScript by hand.
- **Runs.** Every model, interpreted and generated, seeds 1 and 2, 25 periods, runs as it did
  before (all 102).
- **Studio** (`design/tab.ts`, `layout.ts`, `ActGraph.tsx`, `edit-ui.tsx`). A tab draws its root's
  flows only, every line going down. Every act but a derive has a port, evaluates included; an act
  added after an evaluate uses it in its first value field (after an aggregate, the new act is on
  the agent that made the select). A field's picker has New › Evaluate, which puts an evaluate
  into the flow just before the act and uses it there (in a derive's value, outside any flow).
  Checked in Studio on Boids' Steer: one DAG from Steer through Crowding and Neighbours down to
  the sets of next heading and next velocity; a Set added after Angle(Wanted) sets Heading from
  it; New › Evaluate on Minimum's second input puts `Maximum speed + 0` into the flow above it.

**Queries back (owner, 2026-12-09).** P3's `where` is taken back: the conditions that describe a
select's set are query acts after the select again, as in AMF, and the choice is made where the
flow leaves them. Logic acts (`and`, `or`, `not`, P8) join queries there again. The owner had
agreed P3 as written on 2026-12-03; seen in the models, it is an approach of its own rather than
AMF's. The rest of the select goes back to AMF's form too (owner, same day): cardinality and which one
is taken (`all`, `nearest`, `minimize`, `maximize`, draws) are query functions again, an empty set
is a `none` after the queries, and `includeSelf` goes back to whatever AMF used for it. The select
is AMF's `ASelect` again. This settles departures 4, 5, 11 and 12 below.
Gathering (2) is kept as built (owner, 2026-12-09).

**Derives back to AMF's form (owner, 2026-12-09).** No act stands outside a flow, a derive's
included: a derive's acts are its flow, and its value is the result of the last evaluate that flow
reaches, as AMF's generator returns it. The `value` field goes. A derive whose flow has gates ends
on more than one evaluate, and gives the one its flow reaches, as in AMF, so its `choose` goes back
to gates (departure 13). The reversal note above wrongly kept a derive's value as a reference; that
exception was in the brief, not the owner's decision. This settles departures 7 and 13.

**Built for the rulings (2026-12-09).** Schema version 4.

- **Selects** (`types.ts`, `schema.ts`). A select has its agent and space and nothing else. The
  queries after it describe its set, as AMF's `ASelect` and its queries: spatial functions,
  conditions, and the query functions `all`, `nearest`, `minimize`, `maximize`, `draw`, `sample`
  and `includeSelf` (`core-library.ts`, implementation kind `take`). Several queries meet in an
  `and`; an empty set goes to a `not` after them (P8's names: `none` is `not`, `all` is `and`).
  What is worked out on each candidate is an evaluate in the flow before the query that reads it
  (Ascape Boids' `flockGap` → `flockGreater`; Prisoner's Dilemma 2D GA's `distance` → `biased` →
  `opponentMinimize`).
- **Derives.** A derive has targets; its value is the last evaluate its flow reaches. `value` is
  gone. Sugarscape's `mrsOf`, the one gated derive, has version 2's gates again (`noSugarHeld`,
  `someSugarHeld`, `spiceBelowZero`, `lowSpice`, `enoughOfBoth`), and `choose` stays a library
  function.
- **The region rule** (`flow-graph.ts`, `FlowRegion`), from `inferascape.ext`, `infer.ext` and
  `ScapeAspect.xpt`, checked against version 2's `regions`: a select's region is the queries
  reached from it through queries, a condition (a query that is not spatial) only when it comes
  straight from the select (`conditionForState`); a logic act fed only by the region is in it; the
  flow leaves the region with the agents taken; a `not` fed only by spatial and take queries (or
  their `and`) is where it goes when nothing is found (`ANone` in `EndBlock`). With no `nearest`,
  `all` or `minimize`/`maximize`, one is taken at random (`findMethod`). The points the generators
  leave open are below.
- **One compiled form** (`compile.ts`, `compileActs`). The interpreter and the code generator run
  the acts compiled: each region made into the select's test, count and choice as version 3 had
  them, a derive's flow into its value. So nothing about how a model runs changed.
- **Checker** (`check.ts`). `referencesOf` and its exceptions are gone. Every act must be reached
  from a root act by targets; the check that follows flows and the values they name together
  finds no loop in any model. The rest is checked on the compiled acts, and reported at the
  query or act it came from.
- **Upgrade** (`upgrade-v4.ts`; `models/scripts/upgrade-v4.ts`). All 102 models: each select's
  terms became queries in their order, then its take queries, joined by an `and` (`…Found`), with
  a `not` (`…Nothing`) for its else; what a term worked out on each candidate became a chain from
  the select to the query that reads it; a derive's value became the end of a chain from the
  derive. The importer goes on from version 3 to 4 in the same way.
- **Runs.** Every model, interpreted and generated, seeds 1 and 2, 25 periods, runs as before
  (all 102). No model changed.
- **Studio.** Queries are blocks again; the choice is marked on the line where the flow leaves
  them (`docs/model-editor.md`, "Queries back").

**Where the generators leave the rule open.** All seven accepted as built (owner, 2026-12-09),
including one select for each place a region is left (6) and `toward` and `away` on the move act (7).

1. **A condition after a candidate's evaluate.** The generators count a condition as part of the
   search only when it is a target of the select itself (`conditionForState`), and compute the
   evaluates it reads inside the test (`Conditional` with `InnerEvaluation`). The ruling puts the
   evaluate in the flow first (select → evaluate → query), which no rule of the generators covers:
   read literally, such a query is a test after the choice. Built: a condition fed only by the
   select or by evaluates on its candidates is part of the search. Models: Bionland Q and S, Boids,
   Emergence of Firms, Epidemic, Sugarscape II-6, Spice II-1 and II-2, IV-1 and IV-a to IV-i.
2. **A `minimize` or `maximize` of a candidate's evaluate.** The same question for a take query
   (`minimize(biased)`). Built the same way. Models: Emergence of Firms, the eight Prisoner's
   Dilemma 2D GA models, Sugarscape II-8, Spice II-1 and II-2, IV-1 and IV-a to IV-i.
3. **A query after the choice.** A condition fed by a spatial query rather than the select is,
   by the generators' rule, a test on the agent taken, not part of the search: Epidemic's
   `susceptible` after `neighbor` (one neighbour is met, then tested), as in `model-editor.md`'s
   example. Version 2 read it the same. 40 queries in 24 models (the Prisoner's Dilemma and
   Coordination Game partners, the Classes models' `isLow`/`isMedium`/`isHigh`, Heatbugs,
   Sugarscape, Wolf Sheep, the four Epidemic models).
4. **The order of the tests.** The generators order spatial functions by `queryOrder`; they say
   nothing of the order of conditions. Built: in the order the queries are written. It matters
   only where a condition draws a random number.
5. **A gated derive's last case.** `Java.xpt` returns from each gated evaluate in turn; if no gate
   passes, the method returns nothing. Built: the gates are tested in flow order and the last
   evaluate is the value when none before it passed, without testing its own gates. `mrsOf`'s
   gates cover every case, so it makes no difference there.
6. **A region left at more than one place** (departure 10, not ruled). AMF lets each exit make
   its own choice. Kept as built: one select for each place (`everyCitizenAlso`,
   `neighborsAlso`); the checker refuses a region left at more than one place.
7. **`toward` and `away`** are still the move act's `step`, not query functions; the rulings did
   not mention them.

## Departures from AMF, for the owner

Every place where version 3, with the change above, differs from how AMF's acts are designed.
Departures 4, 5, 7, 9 (`all` as a query function), 11, 12 and 13 were built back to AMF's form on
2026-12-09, in schema version 4 ("Built for the rulings" above).
All are decided, as marked; see the owner's rulings of 2026-12-09 above. "AMF" is the MetaABM metamodel
and its Xpand generators (`legacy/amp`), and version 2, which followed it.

**From the proposals**

1. **Aggregates** _Decided (owner, 2026-12-03, P1; confirmed 2026-12-09)._ (P1). AMF: an accumulator, a select of every agent whose flow adds one or a value
   to an attribute outside it, after a set that clears that attribute to zero. Now: an evaluate of
   `count`, `sum`, `mean`, `minimum`, `maximum` or `any` whose `selected` is the select. The
   clearing set and the adding set are gone.
2. **Gathering** _Kept as built (owner, 2026-12-09)._ (new, 2026-12-09, from P1). AMF: every act after a select of all runs once for
   each member. Now: a select whose flow reaches only evaluates and then aggregates over it does
   not run its flow per member; the aggregates gather the members, and what follows an aggregate
   runs once, on the agent that made the select. Without this, putting aggregates back into flow
   would make everything after them run once per member.
3. **Evaluates without IDs on screen** _Decided (owner, 2026-12-03, P2)._ (P2). AMF: an evaluate shows its name. Now: the file is the
   same, and Studio shows the expression, and the label only when there is one.
4. **A select holds its set** _Decided (owner, 2026-12-03, P3; choice and cardinality separate, 2026-12-08)._ (P3). AMF: a select followed by query acts, spatial (`neighbor`,
   `here`, …) and conditions, with `all`, `nearest`, `minimize`, `maximize` and the rest as query
   functions saying which agents are taken, and a `none` act for an empty set. Now: the select's
   `where`, `cardinality`, `by`, `else` and `includeSelf` fields. Nothing keeps every tie: a
   select of one with a tie takes one at random.
5. **Conditions on candidates are references** _Settled: queries back (owner, 2026-12-09)._ (P3, and the reversal's first exception). AMF: a
   condition on the candidates is a query act in the select's flow, and an evaluate it reads is a
   step before it. Now: a `where` term names an evaluate worked out on each candidate (Boids'
   `flockGap` on `flock`; Emergence of Firms' `ahead` → `aheadRound` → `forward`), outside any
   flow. In Studio a `where` term is text, not edited by a picker. AMF's form would be the
   select, then the evaluate, then the query.
6. **Conditions as values** _Decided (owner, 2026-12-03, P4)._ (P4). AMF: a value that depends on a condition is two gated sets
   (Life's `setOn` and `setOff`). Now: `and`, `or`, `not` and `choose` as library functions,
   alongside the gates.
7. **A derive states its value** _Settled: the last evaluate (owner, 2026-12-09)._ (P6, and the reversal's second exception). AMF: the derive's value
   is the last evaluate on its path, and its path is a flow (`Java.xpt` returns that evaluate,
   the one with no targets). Now: `value` on the derive, and what
   it names is worked out outside any flow; a derive has no port. AMF's form would be the derive's
   flow down to its last evaluate.
8. **Groups, IDs and functions** _Decided (owner, 2026-12-03, P7)._ (P7). AMF: acts in groups (in the models, only each owner's root
   group); IDs qualified by their group (`moves.step`); four kinds of library function. Now: no
   groups, plain IDs within the owner, one kind of function with an output type and an optional
   symbol.
9. **Logic acts** _Decided (owner, 2026-12-03, P8)._ (P8). AMF: `AAll`, `AAny`, `ANone`, and `all` and `not` also as query functions.
   Now: the acts are `and`, `or` and `not`; `not` takes one input (Life's `dies` became `not` of
   `lives`); an `all` with one input is dropped; `all` only says how many a select takes, as its
   cardinality.

**From the upgrade from version 2**

10. **`…Also` selects.** _Follows from P3 (owner, 2026-12-03)._ AMF: one select whose set is taken from in more than one place, each with
    its own choice. Now: one select for each place (Civil Violence II's `everyCitizenAlso`, AB
    Diffusion's `neighborsAlso`).
11. **`…Else` selects.** _Decided (owner, 2026-12-08: one search)._ AMF: a `none` after a select's queries, deciding from the same search.
    Now: where that else searched with other tests, a select of its own (Sugarscape's `roomHere`
    and `placeHere`).
12. **Logic of `where` terms as evaluates.** _Follows from P3 and P4 (owner, 2026-12-03)._ AMF: queries combined by `all`, `any` and `none` acts
    in the select's flow. Now: an evaluate of `and`, `or` or `not` named by the `where`.
13. **Gated derives as `choose`.** _Follows from P4 and P6 (owner, 2026-12-03)._ AMF: a derive whose flow had gates leading to different
    evaluates. Now: its `value` is a `choose`.
14. **Scratch counts dropped.** _Decided (owner, 2026-12-08: clean up everything that can be)._ AMF: an attribute set from an accumulator and read later in the
    same flow (Schelling's `likeSeen`, Boids' `sumVx`). Now: what read it reads the aggregate.
15. **Every tie** _Decided (owner, 2026-12-08: the richest is the maximum of sugar)._ (Sugarscape II-4). AMF: the richest select took every agent tied for most sugar.
    Now: a select of every sexual agent and the aggregate `mostSugar`, the `maximum` of their
    sugar.

**From putting every act in a flow (2026-12-09)**

16. **Chains, not branches.** _Kept: as in AMF, a join is either source (owner, 2026-12-09)._ The upgrade puts what a flow used to name into one chain before its
    first user, in the order its values are worked out. Where two values do not depend on each
    other, the chain still orders them, so some edges carry only order: in Boids' Steer,
    `toNeighbour` → `alignment`, though `alignment` does not use `toNeighbour`. AMF lets the
    modeller branch such steps side by side and join them; a modeller can still do that, but the
    upgrade does not.
17. **Edges past what they name.** _Kept: as in AMF (owner, 2026-12-09)._ In a chain, an act's flow passes acts it does not name, and an
    act names values worked out several steps above it. The checker allows any value upstream in
    the flow. AMF's Java generator (`Java.xpt`, `Evaluation`) does the same: an evaluate is a local
    variable in its flow's block, read by anything after it there.
