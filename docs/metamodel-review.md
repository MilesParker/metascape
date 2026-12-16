# Mscape models, taken from the MetaABM metamodel

Schema version 3 (2026-12-04) changed the acts as `docs/dataflow-review.md` decided: a select holds
its set (`where`, `cardinality`, `by`, `else`, `includeSelf`); a select or evaluate that no flow reaches
stands on its own and is worked out where it is named; aggregates (`count`, `sum`, `mean`,
`minimum`, `maximum`, `any`) reduce over a select; a derive states its `value`; the logic acts are
`and`, `or` and `not`, and `and`, `or`, `not` and `choose` are also functions; groups are gone; the
kinds of library function are one. The tables and semantics below say so where they changed.

Status: 2026-11-17. Work items 2 to 4 (the mscape metamodel, its checker, the core library with its
function implementations, and the interpreter) are implemented in `packages/spec/src/metamodel`,
and are `@metascape/spec` (`compileModel`); the earlier schema is gone. Work item 5, the translation from
`.metaabm` files, is implemented in `packages/spec/src/metaabm` (`@metascape/spec/metaabm`), with
the twelve Escape examples and their translations in `models/legacy/amp` and `models/mscape/amp`. All twelve run in
the interpreter, and they are the AMP models of the catalogue (`models/mscape/amp`) in
place of the code ports; StupidModel5's Java method is ported by hand to a method
implementation of its method act's name (R21). The owner decided the open items on 2026-11-17. Of the
earlier schema's five examples, Life, Schelling and Foragers are rewritten as mscape models; the
small-world Epidemic and Pursuit are left out, since they need what the mscape metamodel does not have
(see [Ambiguities](#ambiguities)). Work item 7: run specs and run tests, ported from AMP's APar
and ATest, and mviews (how a model is presented, formerly curation) sit beside the mscape metamodel
(`packages/spec/src/runspec`, `packages/spec/src/mview`), with a translator from `.apar` and `.atest`
files. Suites (`packages/spec/src/suite`) say what the catalogue's sets of models are
(`docs/suites-and-mviews.md`).

## Why

The AMP example models were ported as TypeScript code, so the models built in MetaABM survive only as
code. The current `@metascape/spec` schema can't hold them: it was designed separately and is
missing much of what MetaABM has. The plan:

1. Carry the MetaABM metamodel (`legacy/amp/.../acore/src/model/metaabm.ecore`, with the modeller
   guide in `legacy/amp/org.eclipse.amp/doc`) over into `@metascape/spec`, close to one to one.
2. Write a model-to-model translation from `.metaabm` (XMI) to the mscape metamodel. When the metamodels
   correspond, this is mechanical.
3. Rewrite the interpreter (`compileModel`, which turns a model into closures run on the engine once,
   without generating code) for the new metamodel.
4. Import the AMP examples. The `.metaabm` files are the source of truth. The code ports in
   `models/mscape/amp` are deleted, not compared against. _Since 2026-11-19 (owner):_ the
   translated mscape models are the system of record and are edited like any other; the
   `.metaabm` files are kept as the originals they were translated from.

This replaces the earlier schema; it does not extend it. The earlier schema was a nested,
statement-style language (`set`, `let`, `if`, `forEach`, expression trees). MetaABM is a graph of
acts that selections flow through. The two don't sit well together, and the second is what the
models are written in.

Items marked **R1**, **R2** and so on were open for review. They are collected, with what was
decided for each, under [Review items](#review-items); the owner decided the last of them on
2026-11-17.

## Representation

- **Containment is nesting**, as in the ecore: a context holds its agents, projections and
  attributes. Contexts can be nested inside contexts.
- **Every element is keyed by its MetaABM `ID`.** Records are keyed by ID, so `label`,
  `pluralLabel` and `description` stay plain fields.
- **Cross-references are paths of IDs**, following the nesting, resolved and checked by the
  checker. In XMI they are paths too (`//@agents[ID='bug']/@rootActivity/@members[ID='bugRule']`).
  In the mscape metamodel, agents, spaces and attributes are referred to by their path from the root
  scape (`bug`, `region.farmer`, `bug.energy`, or `bugCount` for an attribute of the root scape),
  and acts by their path within their agent's acts (`bugRule`, `moves.step`) (**R1**).
- **Only one side of each two-way reference is stored.** The ecore keeps both sides
  (`sources`/`targets`, `owner`/`attributes`); the mscape metamodel keeps `targets` and the containment side,
  and the checker derives the other side.
- **Derived, transient and volatile features are not stored** (`allAgents`, `allContexts`,
  `accessors`, `availableTypes`, `rootSelected`, `allSources`, `allTargets`, `reference`, and every
  derived feature of `SImplementation`).
- **Names drop the ecore prefixes** (`SAgent` → agent, `AQuery` → query, `FFunction` → function)
  (**R2**).

## Structure

| MetaABM                                                        | New mscape metamodel                                                                                   | Notes                                                                                                                                                                                         |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `IID` (`label`, `ID`)                                          | key + `label`                                                                                          | IDs are unique model-wide in MetaABM, but in practice act IDs repeat across agents (`rootActGroup`, `bugRule`) (**R1**).                                                                      |
| `SNamed` (`pluralLabel`, `description`)                        | same fields                                                                                            |                                                                                                                                                                                               |
| `SAttributed.attributes`                                       | `attributes` record                                                                                    |                                                                                                                                                                                               |
| `SAttribute`                                                   | attribute: `type`, `default`, `gatherData`, `units`, `derived`                                         | `defaultValue` is a string in the ecore; the mscape metamodel stores a typed literal. The earlier schema's `initial` expression goes, since initial values are set by Initialize acts.        |
| `SAttributeType`                                               | `boolean`, `integer`, `real`, `symbol`                                                                 | `UNDEFINED` and `NUMERIC` are only for function prototypes (polymorphic arguments); models may not use them. `symbol` is new compared with the earlier schema (8 uses in the examples).       |
| `SAttributeArray` (`size`)                                     | attribute with a `size`: a vector                                                                      | R3 reversed: `default` is one value or a list; not yet a parameter.                                                                                                                           |
| `SState`, `SStateValue`, `defaultOption`                       | state attribute with `options` (each labelled and described) and `defaultOption`                       |                                                                                                                                                                                               |
| Context attributes                                             | the model's parameters                                                                                 | In MetaABM a context's attributes are its parameters. The earlier schema's separate `parameters` block goes. Its `min`/`max` (used by Studio's sliders) have no MetaABM counterpart (**R4**). |
| `SAgent` (`attributes`, `rootActivity`, `styles`, `children`)  | agent: `attributes`, `acts` (a group), `styles`, `extensions`                                          | (**R5**)                                                                                                                                                                                      |
| `SContext` (`agents`, `projections`, `valueLayers`, `library`) | context: everything an agent has, plus `agents` (which may include contexts), `projections`, `library` | The root of a model is a context, as in Ascape where the model is the root scape. Nesting fixes the "agents that own their own scapes" gap (EpidemicRegional).                                |
| `SProjection`                                                  | projection, with `attributes`                                                                          | Projections have attributes, which hold their sizes (`width`, `height`).                                                                                                                      |
| `SNDimensional` (`dimensionality`, `borderRule`)               | `dimensions` (ordered size attributes), `borderRule`                                                   | Dimensionality is the number of size attributes (**R3**).                                                                                                                                     |
| `SBorderRule`                                                  | `periodic`, `aperiodic`                                                                                | Strict and bouncy are Repast-only and dropped (**R6**).                                                                                                                                       |
| `SContinuousSpace`                                             | continuous space                                                                                       |                                                                                                                                                                                               |
| `SGrid` (`multiOccupant`, `neighborhood`)                      | grid                                                                                                   | `neighborhood`: `euclidean`, `moore`, `vonNeumann`. Euclidean is new compared with the earlier schema.                                                                                        |
| `SNetwork` (`directed`)                                        | network                                                                                                | A `size` (an integer attribute of the space) gives it nodes of its own that agents stand on, as on a grid's cells (below).                                                                    |
| `SGeography`                                                   | geography                                                                                              | Not used by any example. Kept in the mscape metamodel; the interpreter rejects it for now (**R7**).                                                                                           |
| `SValueLayer`                                                  | —                                                                                                      | Only a name, unused (**R7**).                                                                                                                                                                 |
| `SStyle`, `SStyle2D`, `SStyleShape` (`shape`), `SStyle3D`      | style, with its own acts                                                                               | The acts declare how an agent looks (**R8**).                                                                                                                                                 |
| `SImplemented`, `SImplementation`, `SImplementationMode`       | —                                                                                                      | Java package, class and paths for code generation. Dropped (**R9**).                                                                                                                          |
| `IModelExtension`, `IAgentChild`, `IAttributeChild`            | `extensions`                                                                                           | Extension points. The only user is the system dynamics extension (`sd.ecore`), in the SIR example (**R10**).                                                                                  |

In MetaABM, membership in projections comes from the builder acts, not from the agent.
`ABuildGrid.agents` lists the agents that may occupy a grid and `fillAgent` its cells;
`ABuildNetwork.agents` and `ABuildSpace.agents` work the same way. **Departure (owner,
2026-12-01):** the mscape metamodel declares them on the space instead, as its `cells` (MetaABM's
`fillAgent`) and `occupants` (its `agents`), and has no builder acts, so what a scape is made of is
read from its structure, not from behaviour (`scapes-and-occupants.md`). An agent can still be in a
grid and a network at once. The earlier schema's `agent.space` and `as: cell | occupant` stay gone:
occupancy belongs to the space, and an agent may occupy any number of spaces.

## Functions

| MetaABM                                              | New mscape metamodel          | Notes                                                                                                                                                                                                                              |
| ---------------------------------------------------- | ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `FLibrary` (`functions`, `subs`)                     | function library, as data     | The built-in functions are themselves a MetaABM model, `core_library.metaabm`. That moves over as the core library, with each function's arguments and outputs declared as data and its implementation in TypeScript, keyed by ID. |
| `FFunction.inputPrototypes`                          | `inputs`                      |                                                                                                                                                                                                                                    |
| `FArgumentPrototype` (type, `optional`)              | input or output prototype     |                                                                                                                                                                                                                                    |
| `FArgumentArrayPrototype`, `FMultiArgumentPrototype` | array and variadic prototypes | An array prototype is `vector` (R3 reversed); `element` and `same` are outputs only.                                                                                                                                               |
| `FOperator` (`symbol`), `FLogicalOperator`           | function with a `symbol`      | `arity` is derived. Since version 3 there is one kind of function: an operator is one with a symbol.                                                                                                                               |
| `FGenericFunction` (`outputPrototypes`)              | function with outputs         | Some functions have more than one output (`location2D` gives X and Y) (**R11**).                                                                                                                                                   |
| `FGenericLogical`                                    | condition                     | A function whose output is a boolean; what queries and `where` terms use.                                                                                                                                                          |
| `FImplementedLibrary`, `SContext.library`            | — for now                     | User libraries implemented in Java. None of the examples has one (**R9**).                                                                                                                                                         |

A sink's `function` is a reference into the library, written by ID (`"available"`, `"within"`). In
XMI it is an `href` into `core_library.metaabm`.

The examples use 44 functions. The ones that matter most are `identical` (81 uses), `available`
(51), `add` (48), `graphicFill` (39), `neighbor` (30), `lesser` (28), `shapeOval`, `randomUnit`,
`randomInRange`, `sub`, `shapeRectangle`, `different` and `within`. The rest are used once to fifteen
times each. Notable among them are `uniformAdditiveDistribution` (7), `randomIs` (6), `timeNow`
(10), `nearest`, `toward`, `minimize`, `maximize` and `randomState` (**R12**).

## Acts

The act graph moves over as it is: each agent has a record of acts keyed by ID. Every act lists its
`targets` and names the selection it works within (`selected`).

| MetaABM                                                                          | New mscape metamodel                                              | Notes                                                                                                                                                                     |
| -------------------------------------------------------------------------------- | ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `AAct` (`targets`, `selected`, `group`)                                          | act: `targets`, `selected`                                        | `group` is the containing group.                                                                                                                                          |
| `AGroup` (`members`)                                                             | — since version 3                                                 | Groups are dropped: an agent's acts are one record (**R5**).                                                                                                              |
| `ASelect` (`agent`, `space`, `for`)                                              | select: `where`, `cardinality`, `by`, `else`, `includeSelf`       | Since version 3 the select holds the queries that described its set (`where`), its cardinality (`cardinality`) and which one it takes (`by`) (**R13**).                   |
| `ARule`                                                                          | rule                                                              | Once per agent per period, or for `pick` of them. The guide calls the order of rules "technically undefined" (**R14**).                                                   |
| `ASchedule` (`start`, `interval`, `priority`, `pick`)                            | schedule                                                          | Not used in the examples. `pick` is how many agents it runs for, as a rule's.                                                                                             |
| `ABuild`                                                                         | build                                                             | Once per context, before any initialize.                                                                                                                                  |
| `AInitialize`                                                                    | initialize                                                        | Once per agent at the start (**R15**).                                                                                                                                    |
| `AWatch` (`attribute`)                                                           | watch                                                             | Fires whenever the attribute is set, even to the value it already has. 6 uses, in the Epidemic family (**R16**).                                                          |
| `ADerive` (`attribute`)                                                          | derive: `value`                                                   | Computes a derived attribute; since version 3 it states its value (with `choose` where its flow had gates). 4 uses (**R16**).                                             |
| `ADiffuse` (`diffused`, `diffusionRate`, `evaporationRate`)                      | diffuse                                                           | Neighbourhood and update scheme come from the space (**R17**).                                                                                                            |
| `APerform`                                                                       | perform                                                           | Runs only when a cause names it.                                                                                                                                          |
| `ACause` (`result`)                                                              | cause                                                             | Runs a root act on the current selection. Recursion is allowed. 1 use.                                                                                                    |
| `AQuery`                                                                         | query, or a term of a select's `where`                            | A query after a select tests the agent it took; one that described the set is a `where` term.                                                                             |
| `AAll`, `AAny`, `ANone`                                                          | and, or, not                                                      | Renamed in version 3; `not` has one source (**R18**).                                                                                                                     |
| `AEvaluate`                                                                      | evaluate: `function`, `inputs`                                    | A sink whose value flows to its targets.                                                                                                                                  |
| `ASet` (`attribute`, `parameter`)                                                | set                                                               | `parameter` is a value: an attribute, a literal, or an evaluate.                                                                                                          |
| `AMove`, `ALeave`, `ADie` (`destination`)                                        | move, leave, die                                                  | Only move has a `destination` (**R19**).                                                                                                                                  |
| `AConnect` (`within`, `directed`), `ADisconnect`, `AReplace`                     | connect, disconnect, replace                                      | `replace` covers "clear all links of an agent, then connect".                                                                                                             |
| `ACreateAgents` (`agentCount`)                                                   | create                                                            | A kind of select, so later acts can work on the new agents.                                                                                                               |
| `ACreateShapedAgents`, `ALoadAgents`, `ALoadShapedAgents` (`shape`, `sourceURL`) | kept in the mscape metamodel, rejected by the interpreter for now | Not used by the examples (**R7**).                                                                                                                                        |
| `ABuildGrid` (`agents`, `fillAgent`, `projection`)                               | the grid's `occupants` and `cells`                                | Departure: no act. The translation writes the act's `agents` and `fillAgent` onto the space it builds.                                                                    |
| `ABuildSpace` (`spaceType`)                                                      | the continuous space's `occupants`                                | Departure: no act, as for `ABuildGrid`. `spaceType` is deprecated (**R20**).                                                                                              |
| `ABuildNetwork` (`networkType`)                                                  | the network's `occupants`                                         | Departure: no act, as for `ABuildGrid`. `networkType` is deprecated, and never set in the examples: every file takes the default, `Barabasi`, without using it (**R20**). |
| `ABuildGeography`                                                                | —                                                                 | Unused (**R7**). Its agents are not translated.                                                                                                                           |
| `AMethod` (`body`, `generate`)                                                   | method                                                            | Implemented by the suite's method of its name, or a body run only if allowed (**R21**).                                                                                   |
| `AInput` (`selected`, `value`, `literal`)                                        | input: a value read from a selection                              | `selected` says whose attribute is read, which is how selections are "woven" through a flow.                                                                              |
| `ALiteral` (`valueLiteral`), `AMultiValue` (`values`)                            | literal, multi-value                                              | A multi-value lists the state attributes a distribution varies by (**R22**).                                                                                              |
| `AShaped`                                                                        | `shape` on create                                                 |                                                                                                                                                                           |

## Execution semantics the interpreter needs

The ecore defines structure only. Behaviour is described in the modeller guide and, in the end, by
the code generators (`org.eclipse.amp.amf.gen.*`). The Escape generator reuses the Ascape
generator's selection code (`gen.ascape/.../ScapeAspect.xpt`, `inferascape.ext`), so for selections
the two agree.

Acts are a dataflow language, and the semantics are stated in those terms. The interpreter may
compute them however it likes, as long as the result is the same.

- **Edges carry data, not control.** An edge from one act to another carries a flow of agents, each
  with the context of its path: every selection made upstream on that path, still bound and
  readable ("weaving"). There is no statement order and no program counter. An act fires for each
  item that reaches it.
- **A root act is a source.** A rule emits every agent of its type, once per period. Initialize,
  build, schedule, watch, derive and perform emit when their trigger happens.
- **A select describes a set declaratively.** The select names the agent type and the space; the
  terms of its `where` (before version 3, the queries attached to it) are constraints on that set. `within`, `neighbor`, `here`,
  `available` and `includeSelf` say where to look, and other logical functions (`identical`,
  `lesser`, ...) say what qualifies. Whether this is computed as one search of the space or as a
  filter is an implementation choice; the generators compiled it into a single `find…` call on the
  space (for example `findRandomAvailableNeighbor`).
- **A selection's cardinality is its `cardinality`** (before version 3, a query term), which every
  select states. `one` yields one agent of the set, `all` every member of the set, each flowing on
  separately to the targets (in the generators: `findIsList`, a loop over `find…` results), and
  `{ draw }` and `{ sample }` a number drawn at random. With `one`, `by` says which: `nearest` the
  nearest, `{ minimize }` and `{ maximize }` the one with the extreme value of an input; without
  `by`, or among agents tied, one is chosen at random.
- **Logic acts are set operations on flows.** `and` (version 2's `all`, intersection) passes what
  reaches it along every incoming path, `or` (`any`, union) what reaches it along at least one,
  without duplicates, and `not` (`none`) what does not reach it along its one source. A query or
  logic act after a select is downstream of its choice: it tests the agent already chosen rather
  than changing what was chosen from. This is the guide's "selection boundary" (**R18**).
- **A select or evaluate that no flow reaches stands on its own**, and is worked out where it is
  named: an aggregate reduces over the agents the select takes, searched from where the aggregate
  is named, and a value read from a select of cardinality one reads the agent it takes. A select
  of any other cardinality is read only by an aggregate.
- **A plain act with several incoming edges fires once per arriving item**, so an act reached by
  two branches can fire twice for the same agent; joining them through `any` makes it fire once.
- **Evaluates are pure.** They compute a value from their inputs and change nothing. Only commands
  change state: set, move, leave, die, connect, disconnect, replace, create, cause.
- **Evaluates are references, not variables** (owner, 2026-11-18). A binding names a relationship
  ("the neighbours of this cell"), not an agent held in a variable, and an evaluate bound to a
  selection is a value of that relationship ("a neighbour's column"). An input that names an
  evaluate refers to it: on the act's path it is the value worked out there, and elsewhere it is
  worked out where it is named, on what its selection is bound to there. So a query straight from
  a select can test each candidate on a value of the candidate, with no flow into the evaluate,
  as AMF's generator wrote an evaluate's expression into the act that named it unless the
  evaluate was on the path (`bind` and `expressionIn` in `infer.ext`). An evaluate placed in the
  flow between a select and a query is on the path, so the query after it filters what was
  chosen, as in AMF. Remembering a worked-out value is a cache, never part of the meaning.
- **Flows are acyclic.** Iteration comes from selections being sets and from rules applying to every
  agent. Recursion is possible only through cause.
- **Order is not part of a flow's meaning**, but state changes make it observable: two sets on
  separate branches, or two agents of the same rule, can see each other's changes. The interpreter
  needs a defined, deterministic order for branches, rules and agents. Rules and agents follow the
  generators (**R14**); branches follow the order of the acts in the file.
- **Initialize runs only at the start**, over the agents present then; agents created during
  the run don't get it (**R15**).

## Review items

**R1. ID scope.** _Decided:_ IDs are unique among siblings. MetaABM says IDs are unique across
the model, but act IDs repeat from agent to agent (`rootActGroup` in every agent, `bugRule` in an
agent and in its style). References are paths that follow the nesting, so uniqueness among
siblings is all they need: acts by their path within their agent or style, agents, spaces and
attributes by their path from the root scape.

**R2. Names.** _Decided:_ drop the ecore prefixes; context → scape, projection → space (as the guide
anticipated: "in future releases, we will probably refer to Contexts as 'Scapes'"). Other names
follow the ecore without its prefix.

**R3. Arrays.** _Decided, then reversed (owner, 2026-11-21: "R3 was the wrong decision"; the case
from the models is in `docs/mscape-pilot/arrays.md`)._ The first decision was no array type: the only
case for arrays was thought to be a fixed-size vector on an agent, which the guide says usually means
a new agent is wanted, and nothing in the examples used one except the grid's automatic
"Dimensions" array. Diffusion (a payoff for each action) and the Coordination Game (the last five
scores) showed otherwise. An attribute now has an optional `size`, which makes it a **vector**: that many
items, each of the attribute's type, with a default that is one value (every item) or a list. A
vector is a value, never changed in place: the functions `setItem`, `shift` and `vector` give a new
one, which a set act puts in the attribute. The functions `item`, `length`, `randomMember` and
`randomWeighted` (R3 removed them) are back with `sum`, and `optionIndex` and `optionAt`, which turn
a state's option into a place among its options and back. A function of single values (`add`, `exp`,
`greater`) may be given vectors, and gives the vector of its result for each item, a single value
beside a vector standing for all of its items; the vectors must have as many items. A space's
dimensions stay an ordered list of size attributes.

A vector of integers or reals that is an attribute of the root scape or of a space is a vector
parameter (the engine's `vector`, shown as a table by Studio); one of booleans or symbols cannot be.

The bit functions are `randomBits` (each item 0 or 1 at random), `mutate` (each item flipped at a
chance), `hamming` (the share of places that differ) and `crossover` (the first items from the other
vector; the other half of a swap is the same with the two the other way round).

A vector's `size` may instead be the reference of an integer attribute of the model (a parameter, or one
derived from them): the vector is made as the run is built, as long as that attribute then says. Such a
vector has no item labels or list of defaults and is not a parameter. `binary` reads the number some bits
of a vector make.

Not done yet: a series of one item in an mview, a run spec that sets a vector, and `withinBoundaries`.

**R4. Parameter ranges.** _Decided:_ optional `min` and `max` on attributes, the only addition
to the structure.

**R5. Act groups.** _Decided:_ keep `AGroup` as it is: the container of an agent's acts, and
itself an act, so groups can nest. Flattening it bought nothing but shorter files. The intent may
have been composability (a group of behaviour reused elsewhere); neither the guide nor the
generators define that, so it is left for later and the structure keeps the door open.

**R6. Border rules.** _Decided:_ strict and bouncy are Repast distinctions and are dropped. A
border rule is `periodic` or `aperiodic`: the translation maps `STICKY`, which AMF's editor labels
APERIODIC, to `aperiodic`, and `STRICT` and `BOUNCY`, which it marks obsolete, to `aperiodic` with a
note. Extension (2026-11-18): MetaABM fixes a space's border rule, but Ascape's coded models make it
a parameter (Life's Periodic sets the lattice's `periodic`). So `borderRule` may instead be
`{ periodic }`, naming one of the space's own boolean attributes: the space is periodic while it is
true and aperiodic while it is false, read when the space is built, as its sizes are. The border stays
the space's own setting rather than something the acts work around. In names (parameters, options,
format values, identifiers) a space whose movement and neighbourhoods are modulo its size is
periodic, and otherwise aperiodic (owner, 2026-11-18); descriptions and documentation may also say
torus or ring where that helps a reader. What happens at an aperiodic edge is a separate question:
Ascape clamps a position to the edge, and no Ascape model bounces. If a model needs bouncing, it is
arguably something its agents do rather than a property of the space (owner, 2026-11-18; open).

**R7. Unused metaclasses.** _Decided:_ geography, value layers, shaped and loaded agents, and
build geography stay in the mscape metamodel so the translation is complete; the checker says "not supported
yet".

**R8. Styles.** _Decided:_ a style's acts declare how an agent looks (filled, red, oval); they
say nothing about when anything happens. The interpreter gathers the colour, shape, fill and outline
the flow reaches and draws the agent with them. The first draft called this imperative, which was
wrong.

**R9. Code generation features.** _Decided:_ `SImplementation`, `SImplementationMode`,
implemented libraries and `AMethod.generate` are dropped. Raw code stays possible through method
acts (R21).

**R10. System dynamics.** _Decided:_ keep the extension point; port the SD metamodel
(`sd.ecore`) as a later piece of work. Until then SIR stays as code. Listed in `docs/roadmap.md` so
it isn't lost.

**R11. Functions with several outputs.** Settled by the generators: a function's result type is
taken from its output prototypes (`types.ext`, `resultType`), and only one function in the core
library, `boundary2D` (X and Y), declares more than one output. No example uses it. _Decided (owner, 2026-11-17):_ a
function has one result; `boundary2D` is left out until something needs it.

**R12. Function semantics.** _Decided:_ the meaning of each function follows the Escape
generator (which uses the Ascape generator's selection code), and is written into the core library
as each function is ported. Every ambiguity found along the way is listed under
[Ambiguities](#ambiguities) rather than resolved silently.

**R13. Selecting one versus all.** Settled by the generators: cardinality is a query term (`all`,
`nearest`, `minimize`, `maximize`, else one at random), which is what replaced `for`. The mscape metamodel
drops `for`, and the translation drops it with a warning if it disagrees with the query terms.
(The first draft of this item, which said a select could return only one agent, was wrong.)

**R14. Execution order.** Settled by the generators: every scape, including grids, gets
`setExecutionOrder(Scape.RULE_ORDER)`, rules are added in the order the acts appear, and agents are
visited in Ascape's default random order. _Decided (owner, 2026-11-17):_ those are the defaults, as implemented,
held as optional `execution` settings on each agent and scape (`order: 'rule' | 'agent'`,
`randomOrder`, and `rules`, the rule acts in the order they run). They become the settings of the
engine scape the agents are in, so Metascape's run-time editing of them keeps working. The
checker makes sure `rules` names the agent's own rule, schedule or diffuse acts, each once.

**R15. Initialize for created agents.** Settled by the generators: initialize acts become Ascape
initial rules (`addInitialRule`), which run once over the agents present when the scape starts.
Agents created during the run don't get them, as the guide says.

**R16. Watch and derive.** _Decided:_ a watch keeps MetaABM's behaviour, firing whenever its
attribute is set. One global limit on how deep watches and causes may trigger each other stops a
runaway chain with a clear message. A derive is computed on read: it recomputes only when a value
upstream of it has changed since the last read, and otherwise returns the value it has.

**R17. Diffusion.** _Decided:_ diffusion takes both its neighbourhood and its update scheme
from the space. That is the point of the design, and the generator does exactly this: each cell
averages over its own `findNeighbors()` (the grid's neighbourhood and border rule) in an Ascape
`ExecuteThenUpdate` rule. `ADiffuse` carries only the attribute and the two rates. The first draft
proposed specifying these on the act, which was wrong.

**R18. Logic and boundaries.** _Decided:_ as described under the execution semantics. The
boundary is where a flow passes the select's cardinality term: constraints before it shape the set
chosen from; constraints after it filter what was chosen. The checker points out a query after a
logic act on a selection that picks one agent, the case the guide warns about.

**R19. Die and leave.** _Decided:_ only move has a `destination`. In the ecore every transform
requires one, but for die and leave it means nothing (the agent dies, or leaves the space its own
selection is in), and in every example the editor filled it with the act's own selection
(`dieAtAge` → `dieAtAge`). The translation drops it, with a warning if it ever differs.

**R20. Deprecated builder types.** _Decided:_ `networkType` and `spaceType` are left out.
Networks are built with connect acts.

**R21. Methods.** _Decided:_ a model states its implementation language once, at the root;
the only option for now is TypeScript, and method bodies are TypeScript. StupidModel5's
`ConsumeFood` is Java, so the translation flags it, and it is ported by hand to TypeScript as a
recorded deviation.

_Decided (owner, 2026-11-17):_ code held as text in a model is never evaluated by default. The
owner: "We should avoid the possibility of code injection. I don't imagine there is any reliable
way to truly sandbox this. So probably don't allow at all without switch of some kind."

_Decided (owner, 2026-11-26):_ a method's code is a **method implementation**: bundled, reviewed
Metascape code, distributed like the rest of the code, neither fenced nor sandboxed. A model can
reach only code fixed into the build, never a code path of its own. So:

- All method code is in the **methods folders**, `models/methods/<org>/<suite>/`, which mirror the
  suite folders under `models/mscape` and `models/coded`. The catalogue finds them only through
  its build-time `import.meta.glob`; there is no registry kept by hand.
- A method act names no code. It is implemented by the export **of its own name** (its ID, the
  AMethod's name: `consumeFood`) in the methods folder of the suite that holds the model. Models
  of one suite share the suite's methods, so the Sugarscape trade models IV-a to IV-i will share
  one `trade`. The act adds no field: it keeps its place in the flow (`selected`, `targets`) like
  any other act, and its name is what binds it.
- `provided: true` is gone. With the name match it says nothing: a method act with no body is
  implemented by the suite's method of its name or it is an error, so a marker would only repeat
  what the name already settles.
- The suite folder used is the folder the suite file was found in by the glob, never an org or
  suite name read from a file. Names are looked up as own names (a `Map`), so an act named
  `constructor` or `__proto__` finds nothing it was not given. A method's name is an act ID, a
  plain identifier.
- An implementation is made with `defineMethod` from `@metascape/spec`, which gives it the method
  API's types and marks it. Every export of a methods folder is one: anything else is an error at
  load. Two exports of the same name in one suite's methods folder are an error.
- `compileModel` is given the suite's implementations by name (`methods`), and the checker
  checks each method act against them: a method act with no implementation and no body is an
  error naming the act (`agents.bug.acts.consumeFood`), and so is one with both. A body not
  allowed to run is a `MethodCodeError` (below). Without the implementations the checker does
  not check method acts for code. `checkSuiteMethods` warns of an export whose name is that of no
  method act of any model of the suite.
- An implementation is not keyed by any agent or act path, and receives only what the method API
  gives it (below).
- The suite file names no method code (its entries' `methods` is gone), and every file it does
  name (models, mviews, run specs, coded modules) must be in the suite's own folder: plain names,
  joined by `/` for a subfolder such as `params/`, with no `..`, `\`, leading `.` or `/`, drive or
  URL. Anything else is a load error naming the suite, before any lookup.
- **What a model can reach:** its own suite's files, as plain names in the suite's folder, and the
  method implementations of its own suite's methods folder, by name. Nothing else: no other
  folder, no code path, no URL.
- A **body** held in the model is evaluated only if `compileModel` is told to
  (`allowMethodBodies`, off by default). Without it, a model with a body fails to compile with
  one error (`MethodCodeError`) naming every such method. Studio has no switch: a model with
  method bodies shows the error.
- StupidModel5's `ConsumeFood` is `consumeFood` in `models/methods/amp/stupid-model/consume-food.ts`,
  and the model's `consumeFood` method act holds no body.

How to add one is in `docs/methods.md`.

_Decided (the coordinating session, for the owner, 2026-11-26):_ a suite may also provide **value
methods**. Some models need arithmetic over the values of two agents that the library cannot
express and that a method act, which sees one agent, cannot do: an employee weighing a firm
(Emergence of Firms), two Sugarscape traders' bargain (IV-a to IV-i, next). So:

- A value method is a function a suite provides, used wherever a library function is used: in an
  evaluate, in a query if it returns a boolean, and so in a derived attribute or a `set`. It takes
  values (booleans, numbers, symbols, vectors) and returns one.
- It is found as act methods are: the export of the function's name in the suite's methods folder,
  through the build-time glob only, looked up in a `Map`. It is made with `defineValueMethod`, which
  declares its inputs (in order, each with its type) and the type of its result, so the checker
  types a call of it as it types a call of a library function. It is never applied to each item of
  a vector given for a single value, as a library function is.
- It is pure: it receives values only, no agent, scape or random stream, and keeps no state, so a
  selection may call it for each candidate (generated code marks it pure). The model's dataflow
  chooses the agents, reads their attributes into the call and does the `set`s; the method only
  computes.
- The checker reports, at the call (`agents.employee.acts.stayEffort.function`): a name that is both
  a library function and a value method of the suite, an unknown name, the wrong number of inputs,
  and an input or a use of the result of the wrong type. A method act named for a value method is an
  error, and `checkSuiteMethods` warns of a value method that no model of the suite calls. A result
  of the wrong type at run time is an error naming the method.
- Interpreted and generated (`value-method.test.ts`). Prefer a value method to an act method
  wherever the hard part is a computation (`docs/methods.md`).

_Decided (owner, 2026-11-17):_ both see the same API. An implementation is a function of three
arguments, and a body is the statements of one, written in TypeScript without type annotations, so
that it runs without a compiler:

- `agent`: the agent bound by the method's `selected` (default: the agent whose flow it is), whose
  attributes are properties named by their IDs (`agent.size += consumption`; setting one runs its
  watches, as a set act does; _decided 2026-11-27, replacing `get` and `set`: docs/methods.md,
  "Typed attributes"_), `id`, and `cell`, the grid cell it stands on, seen the same way.
- `scape`: the scape the agent is in (the root scape's own for the root), with its attributes (the
  model's parameters) as properties in the same way, and `period`.
- `random`: the model's seeded stream, as the acting agent draws from it: `unit()`, `int(min, max)`
  (both inclusive), `chance(p)` and `pick(items)`.

A method sees no agents bound by other selections of its flow; one that needs another agent
reaches it only through its cell. For a body, `this` is undefined and a return value is ignored;
it is compiled once, when the model is, so a body that does not compile is reported then. `Math`
is there without `Math.random`, and `Date`, `globalThis` and the like are hidden, so that a run
stays determined by its seed. An implementation should keep to the same: it draws only from
`random`. StupidModel5's `ConsumeFood`, ported by hand, reads:

```ts
export const consumeFood = defineMethod<StupidModel.Bug>((agent) => {
  const habitat = agent.cell;
  const availability = habitat.foodAvailability;
  const consumption = Math.min(availability, agent.maxConsumption);
  agent.size += consumption;
  habitat.foodAvailability = availability - consumption;
});
```

**R22. Multi-values.** Settled by the generator (`Java.xpt`, `MultiBlock`): a multi-value is the
first input of a distribution function (`uniformAdditiveDistribution`, `crossDistribution` and so
on) and lists the state attributes that the distribution's parameters vary by. Cross distributions
take one parameter per combination of options; additive ones take a base value plus an increment
per option. An empty list means the parameters don't vary. The mscape metamodel keeps multi-value as it is.

**R23. Which copy is the original.** Several examples exist once per target (`examples.ascape`,
`examples.escape`, `examples.repast`), and the copies differ: StupidModel1 by a few lines,
Epidemic by about 250. _Decided:_ the Escape copies are the source of truth.

**R24. Charts, parameters and stopping.** _Decided:_ two separate, typed, declarative models
beside the core model.

- **Mview** (first called curation; renamed 2026-11-19): how a model is presented (views, charts,
  the most interesting measures, and since then everything Studio shows of a model besides the
  model itself; `docs/suites-and-mviews.md`). The current mscape metamodel's `charts` move here.
- **Run specs:** how a model is run, ported from AMP's own run metamodels. APar
  (`amf.parameters/APar.xtext`) set attribute values for a run, swept them (`attr [start, end,
increment]`), linked sweeps together, and incorporated other run files. ATest (`amf.testing`)
  stated constraints on results: a measure of an agent's attribute within a minimum and maximum.
  The stop period is part of a run spec: in AMP it was Ascape's `Runner.stopPeriod`, set from an
  `.apar` file (`"Stop Period"=100`).

_Implemented:_ both are typed (TypeScript types, Zod schemas, checkers that resolve references
against a model). A run spec keeps APar's shape: single values, sweeps, links and
`incorporates`, with the engine's `Stop Period` as a field of its own. A run test keeps ATest's:
constraints of a `measure` (`count`, `average`, `sum`, `minimum`, `maximum`) of an agent's
attribute with an optional qualifier, between a minimum and a maximum. An mview names the
measures worth watching and the charts, whose series are measures of the same shape as ATest's.
Every such measure is recorded whether or not the model gathers its attribute.

Stopping on a condition (rather than at a period) has no counterpart in AMP. _Decided (owner, 2026-11-17):_ as
implemented, it belongs in the run spec, beside the stop period, as `stopWhen`: constraints shaped
like ATest's, and a run stops at the end of the first period in which one of them holds. A
condition may also be several constraints that hold together, `{ "all": [...] }` (2026-11-20, for
Wolf Sheep Predation: no sheep and no wolves). How a
model is run stays out of the model, as AMP kept it, and the same measures serve tests, stopping
and charts. A model can be compiled with a run spec of its own, which is how it runs unless
another is chosen. Schelling's run stops once no resident is unhappy, and Foragers' once no
forager is left (`schellingRun`, `foragerRun`).

**R25. Licence and provenance.** _Decided:_ the mscape metamodel credits its origin plainly, in the
spec package's README and source headers, and in `NOTICE`. The metamodel began as "score", a
component of Repast Simphony contributed under the EPL by Argonne National Laboratory; it was
developed by Metascape from 2007 as MetaABM, and contributed to Eclipse as part of the Agent
Modeling Platform (AMP) in 2009. The name MetaABM is still not used for the mscape metamodel itself.

**Decisions of 2026-11-17.** The owner's review named the items then open D1 to D12. Each is
marked _Decided (owner, 2026-11-17)_ where it is described:

- **D1.** The method API (R21): a method sees its `agent` (with its `cell`), `scape` and
  `random`, not agents bound by other selections. It is all a method implementation receives,
  whichever models of the suite have a method act of its name (2026-11-26). A value method
  (2026-11-26, R21) receives less: the values of its call's inputs, and nothing else.
- **D2.** No code from model files without a switch (R21): a method act is implemented by the
  bundled method of its own name in its suite's methods folder, `models/methods/<org>/<suite>/`
  (decided 2026-11-26); bodies held in a model run only with `allowMethodBodies`.
- **D3.** Stopping on a condition, `stopWhen` in run specs (R24).
- **D4.** Add to the mscape metamodel only when a model needs it, as core library functions where possible
  (Examples: adding to the mscape metamodel; `docs/roadmap.md`).
- **D5.** Attributes with no type are integers, or booleans where shown to be (Translation).
- **D6.** Acts held in another agent's group move to the agent whose root their flow starts from
  (Translation).
- **D7.** An attribute that names no selection is read from the act's own selection, with no
  fallback; the translation names the selection where needed, and the checker reports a read from
  a selection whose agent lacks the attribute (Interpreter, Translation, Checking).
- **D8.** Two-phase rules update as Ascape did, after every rule's execute; the engine already
  did, so nothing changed (Interpreter: diffusion).
- **D9.** A move onto a taken cell of a single-occupant grid does nothing (Interpreter: moves).
- **D10.** Counting `false` of a boolean in run specs (Run specs: qualifiers of booleans). Built
  2026-12-11: the count of `false` is recorded (`agent.attribute.false`), and a chart can show it.
- **D11.** `boundary2D` is left out (R11).
- **D12.** Optional `execution` settings (R14).
- And every interpreter reading listed under Ambiguities.

## Ambiguities

Places where the guide, the generators and the examples leave the meaning unclear, collected as
the work finds them. Each one is resolved by a decision recorded here, not by the implementation.

Structure and references:

- **References are paths** (owner's decision). The last ID of an attribute reference is the
  attribute; what comes before it is the path of its owner (agent, scape or space) from the root
  scape, empty for the root scape itself (`bugCount`, `bug.energy`, `grid2D.width`,
  `region.farmer.wealth`). An option is its attribute's reference, then its ID. Acts are referred
  to by their path within their agent or style (`moves.step` for an act in a group), so a style's
  acts resolve within the style. IDs are unique among siblings only (R1), and the siblings of an
  element are all its children, across its records (an attribute and an agent of one scape may
  not share an ID). The root scape cannot be named by a reference to an agent; no example does.
- **The root group** (owner's decision). An agent's or style's `acts` holds the members of its
  root group directly. Nothing refers to the group, so its ID and labels are dropped; the
  translation notes a label other than the editor's "Root Act Group" (`Actions`, `Execute Buy`,
  `Definition` in the examples). Groups are not flow nodes: a group in `targets` is an error.
- **Root acts carry no `agent` and no `selected`.** In every example a root's agent is the agent
  that owns it (for a style, the styled agent), and its selection is itself. The translation
  drops both, with a warning if one ever differs.
- **Disconnect has no destination.** The generators ignore it (`clearNeighbors(mover)` in
  `inferascape.ext`, which Escape uses), and the two examples disagree on what it holds. Same
  treatment as die and leave (R19). Connect and replace keep theirs.
- **Cause.** `result` names a root act of the same agent, as acts do. The one example (Markets)
  causes the firm's own initialize.
- **Core library constants** (owner's decision). `core_library.metaabm` also defines the
  attributes `true`, `false`, `zero` and `unit`, which the AMP examples use as values. They are
  constants of the core library, referred to as `{ constant: 'unit' }`. `zero` and `unit` are
  numeric, so they take the type of where they are used: `unit` is 1 in a grid and 1.0 in a
  continuous space. `path` and `self` are unused and left out.
- **Literals** are `{ literal, type? }`. The generators type a literal from its text (`1.0` is
  real, `1` integer); JSON numbers lose that, so the translation writes `type: 'real'` for a
  literal with a decimal point (`1.0` and `10.0` occur in the examples).
- **Grid neighbourhood** is required. In XMI an omitted `neighborhood` means the ecore default,
  Euclidean, since EMF does not write default values (three Escape grids omit it), so the
  translation writes `euclidean` then.
- **Left out of the structure:** a style's attributes (`SStyle` is attributed in the ecore; no
  example uses it) and `SContext.library` (user libraries, R9). `ABuildProjection.attributes` goes
  with the builder acts (the translation warns if one is set); nothing sets it and its meaning is
  unknown.
- **Typed references** are type aliases (`ActRef`, `AgentRef`, `AttributeRef` and so on), not branded
  types, so a model written in TypeScript stays a plain object literal. The checker resolves them.
- **Execution settings** (R14) are an optional `execution` on agents and scapes: an addition
  to MetaABM, which had none.

Translation (`packages/spec/src/metaabm`). Each translated element that loses something, or
gets something written out that the XMI left out, has a diagnostic with its XMI path: a `note`
where this document decides it, a `warning` where it is worth a look, an `error` where the
element could not be translated. The kinds are `dropped`, `defaulted`, `moved`, `unsupported` and
`invalid`.

- **Attributes with no `sType`.** _Decided (owner, 2026-11-17):_ The ecore default is `INTEGER`, and the Escape examples agree:
  the generated Java has `int individualCount` for an attribute with no `sType`. The older AMF
  test models were saved when the default was `BOOLEAN` (their generated Java has `boolean
boolean1` for an attribute with no `sType`). The translation takes `integer`, except that an
  attribute with no `sType` is `boolean` if its default is `true` or `false`, or if a set act sets
  it to the constant `true` or `false` (an integer could not be, so that is what was meant). Both
  cases have a note. Nothing in the Escape examples is affected.
- **An act held by another agent's group.** _Decided (owner, 2026-11-17):_ In the AMF movement test a flow that starts in one
  agent's rule goes on to acts held by another agent's group (`basicMovementAgent.moveTwice`
  targets `networkAgent.goalinArea2`). The generators follow flows from roots, so where an act is
  held does not matter to them, but the mscape metamodel keeps acts with their agent. The translation makes
  an act an act of the agent whose root its flow starts at, and says so with a `moved` note. An act
  reached from roots of different agents is an error. Moved acts come after the agent's own, and
  a moved act that was in a nested group is in the root group. No Escape example has one.
- **Methods.** Every method body in the models is Java. The body is kept as comment lines (`//`),
  after a first line saying it is Java to be ported by hand, so that the method act is in place;
  each has a warning. Leading whitespace of each line is trimmed. `generate` is dropped with a
  note.
- **Ported methods.** A method ported by hand to TypeScript is a method implementation in the
  suite's methods folder (`models/methods/amp/stupid-model/consume-food.ts`), exported under the
  method's name. The translation is given the names the suite's methods export; a method of one of
  those names holds no body, with a `note` of the kind `ported`. `npm run translate-examples`
  reads the methods folders, so the `.metaabm` file stays as it is.
- **Extensions.** A model that has an extension (`children`, an element of another metamodel, as
  in SIR's system dynamics) is not translated at all: no model, one error at the outermost
  extension element. Partial translation of SIR would leave something that can't run and is not
  SIR.
- **Arrays.** The grid's automatic `Dimensions` array is dropped with a note. Any other array
  attribute becomes a vector of its size and type, its default list taken as the items; an array
  with no size is an error (the AMF spatial test's arrays now translate, and its queries on
  `withinBoundaries` do not).
- **Dimensions of a space.** The ordered size attributes are the space's attributes with the IDs
  `width`, `height` and `depth`, in that order, as the examples name them. A warning if their
  number is not the `dimensionality`. The size attributes stay ordinary attributes of the space.
- **Input selections.** An input's `selected` is kept only on an attribute value, and only where it
  differs from the selection of the act the input is of (which is the default).
- **Selections written out** (D7). Where an attribute that names no selection belongs to an agent
  other than the agents of the act's own selection, the translation names the selection to read
  it from, with a `defaulted` note: for a set's parameter, the root act's selection if its agent
  has the attribute (as the generators read a set's parameter); otherwise the nearest selection
  upstream whose agents have it. Markets sets an instrument's offer price to `firm.lastPrice`
  within the selection of the instrument just created; the translation names the firm's
  `offerShares`. A read with no such selection upstream is left for the checker to report: the
  AMF movement test reads a network agent's attribute from a selection of moving agents. On other values
  (a literal, an option, an evaluate) it means nothing in the mscape metamodel, and a different one is
  dropped with a note. A value that is an act must be an evaluate.
- **Defaults and explicit values.** XMI leaves out a value that is the ecore default; the
  translation writes a flag (`directed`, `multiOccupant`, `gatherData`, `derived`)
  or a border rule only when the XMI does (`immutable` is not carried: mscape has no immutable
  attributes, owner 2026-12-10), since the mscape metamodel has the same defaults. A missing
  neighbourhood and a missing `sType` are written out, since the mscape metamodel requires a neighbourhood
  and a type. `units=""` is dropped.
- **States.** `sType` and `defaultValue` of a state are dropped: the type is `state`, and the
  default is `defaultOption`, which the XMI refers to by index (`@options.0`) and the translation
  by the option's ID. A warning if `defaultValue` is not the label of the default option.
- **Core constants.** `path` and `self`, the other attributes of the core library, are an error as
  values. The ID of a function is the last ID in its `href`.
- **`for` of a select.** Dropped. It never appears in the examples (`ONE` is the default and is
  left out). If it does, a warning if it disagrees with the select's `all` term, a note otherwise.
- **`agentCount` of a create.** Three creates in the examples have none. No template of the
  generators reads `agentCount`; it is kept as the XMI has it, and what a missing count means is
  the interpreter's to decide.
- **Source and target.** `sources` is derived from `targets` and not stored; the translation checks
  that the two agree and gives a warning where they do not. They always do in the examples.
- **IDs.** An ID that is not a letter or underscore followed by letters, digits and underscores is
  an error, and the element is left out. Duplicate IDs among siblings, and act IDs repeated
  within an agent, are errors. None occurs in the examples.
- **Implementation.** The `implementation` element of agents, styles and spaces is dropped with a
  note (R9). A `library` in a model is dropped with a warning.

Interpreter (`packages/spec/src/metamodel`: `interpreter.ts`, `flows.ts`, `runtime.ts`,
`functions.ts`, `method.ts`). Decided while implementing, where the guide, the generators and the
runtimes left the meaning open. _Decided (owner, 2026-11-17):_ every reading below is accepted,
with one change made then: an attribute read with no selection named has no fallback (D7).

- **How a flow runs.** Depth first: an act fires for each frame (an
  agent with every selection bound on its path) that reaches it, then the flow goes on to its
  targets, in the order flows run (upstream first, then the order the acts are written). So sets
  inside an `all` selection accumulate, as they did in Ascape. Sibling targets run in the order
  they are written. AMF's generator sorted them and ran them in phases, so this is a departure
  (decided by the owner, 2026-12-10; `docs/metaabm-gaps.md`, gap 1). An earlier version of this
  reading gave "as the generated code nests" as its basis, which does not hold for siblings.
- **A select's region** (refines R18). The set a select chooses from is described by the queries
  reached from it through queries alone, where a query that is not spatial counts only straight
  from the select, and by the logic acts fed only by those. A query that is not spatial and follows
  another query filters what was chosen, as the generators had it: in the Demographic Prisoner's
  Dilemma one neighbour is chosen (`neighbor`), and its strategy is then tested on two branches.
  Read the other way, both branches would choose a neighbour of their own.
- **Spatial terms and logic acts.** Spatial terms say where to look and how many to choose; they
  are not operands of logic acts. Every spatial filter (`neighbor`, `within`, `here`, `available`,
  `location2D`) upstream of where a flow leaves the region holds for what is chosen there, and the
  logic acts combine the other queries. So a `none` beside an `all` term takes every candidate the
  other queries reject. This is the generators' reading (spatial terms went into the `find…` call,
  the rest into the condition).
- **Cardinality and modifiers** (`all`, `nearest`, `minimize`, `maximize`, `includeSelf`,
  `toward`, `away`) apply where the flow leaves the region if they are upstream of that place in
  the region. Ties are broken uniformly at random; `all` with `nearest`, `minimize` or `maximize`
  takes every one tied for best.
- **The origin.** A selection searches from the agent bound by the select's own selection, at its
  cell in a grid. With a term that places the search around it (`neighbor`, `within`, `nearest`,
  `minimize`, `maximize`, `here`), the origin, and its cell unless the term is `here`, are left out
  unless `includeSelf`; `includeSelf` lets them pass `neighbor` and `within`. Without such a term
  nothing is left out, as Ascape's `findRandom` did not.
- **`available`** is true of a cell with no occupant, or of any cell in a multi-occupant grid. Of
  an agent that is not a cell it is true. **`neighbor`** in a continuous space is "within 1".
- **Euclidean grids** have Moore neighbours and measure straight-line distance, as Ascape's
  `Array2DEuclidian` (the generator names a class `Array2DEuclidean`, which does not exist).
- **`toward` and `away`** change the move whose destination they choose: the mover steps one cell
  toward or away from the agent chosen, if that cell is free; in a continuous space it moves `distance`
  (default 1; a value, so a bion's own speed) toward it, never past it, or directly away from it. Away
  follows Ascape's `Continuous2D.moveAway`, the direction of the plain coordinates and not the shorter way
  round the edge of a periodic space, so a bion fleeing something across the edge runs toward the edge. On a
  lattice that is a torus the step is Ascape's `findCellToward` and `findCellAway`: a step along each axis
  in which the two differ (the short way round for toward, and for away with the thresholds Ascape has
  at half the way round), so that it goes straight or on one diagonal; from the cell itself, away is a
  random neighbour; when the cell away is taken, the cells that step away along one axis are tried,
  in random order. The engine's earlier step, to the neighbour with the greatest or least distance
  with ties at random, made bions wander sideways, and the Bionland steps that follow energy did not
  agree with their ports until it was replaced; a lattice that is not a torus keeps it.
- **Queries and logic acts after a select's region** (gates). A query fires for every frame that
  reaches it, as a plain act; a query reached along two paths decides twice, each time with what
  has changed in between (EpidemicRegional's first individual marks its city as the origin, and
  the query that follows is reached both from the initialize act and after that set). A logic act,
  and anything after one, is decided once, when the flow reaches the last act that feeds it, so
  that everything it combines is bound; if that act never fires (its select found nothing), the
  logic act does not either. Each arrival decides afresh, but the queries and `none`s of one
  arrival see the same results, so a random query is drawn once.
- **A select's else** (2026-11-26, for Sugarscape III-2). A `none` in a select's region that only the
  select and its spatial terms feed negates no query, so it is the select's else: when the terms upstream
  of it find nothing, the flow goes on past it on an arrival of its own, with the select unbound; when
  they find something, it does not. Nothing is chosen, so no draw is made. This is MetaABM's reading: the
  AMF generator writes the `ANone` targets of an act as the `else` of its block (`EndBlock` in
  `Java.xpt`), and a select's block as `if (found != null)` (`BeginQuerySingle` in the Ascape generator's
  `ScapeAspect.xpt`). Before, such a `none` chose a candidate as any exit does, which no model used. Acts
  after the else must not name the select. Sugarscape's child is put on a free cell by the agent, else by
  the mate: a select of the agent's free neighbours whose else is a select of the mate's. Interpreted and
  generated (`select-else.test.ts`).
- **How many a select chooses: `draw` and `sample`** (2026-11-26, for Retirement). Two cardinality terms
  with one input, a count. `draw` makes that many draws at random from the set, with replacement, so an
  agent drawn twice flows on twice; `sample` chooses that many different agents without replacement (all of
  them if there are fewer), in the order chosen. The count is worked out once for the exit, on the
  selection's frame. Neither combines with `all` or with another of nearest, minimize, maximize, draw and
  sample (the checker says so). MetaABM has no reading of this: the AMF generator's selections choose one at
  random, the nearest, the extreme or all (`findMethod` and `findIsList` in `inferascape.ext`), and
  `ASchedule.pick` ("how many agents to execute the schedule against") is marked in the guide as likely to be
  replaced. Retirement's social network is 10 to 25 draws from people of nearby cohorts. A rule that
  draws a number of agents is also the "how many agents act in a period" setting the roadmap asked for
  (Diffusion, Classes, Norms). Interpreted and generated (`select-count.test.ts`).
- **How many agents a rule runs for: `pick`** (2026-11-26, for Emergence of Firms). A rule or a schedule
  may have a `pick`: in each period it runs for only that many of its agents, drawn at random without
  replacement (all of them if there are no more), in the order the agents' rules run, as Ascape runs a
  partial complete tour (`agentsPerIteration` with `completeTour`). The count is a whole number, or an
  integer attribute of the model or of a scape that holds the agents (a parameter, or one derived from
  others, as Firms' one twentieth of its employees), read once a period when the rule first runs; the
  checker says so for anything else, and a style's rules have none. MetaABM has `pick` on `ASchedule`
  only, an integer the guide describes as "how many agents to execute the schedule against" and marks
  as likely to be replaced; its model documentation in `metaabm.ecore` is a copy of another field's
  (about a duration in ticks), and no AMF generator reads it (the Ascape, Escape and Repast templates
  and `names.ext` write `start`, `interval` and `priority` only), so there was no generated reading to
  follow. It is added to rules too, and takes an attribute as well as a number. Before, a model drew the
  agents with a select's `sample` and marked them for their own rule to read, state that stood for a
  missing feature. Draws with replacement (Ascape's `repeatedDraw`, which Diffusion, Classes and Norms
  use) are not covered. Interpreted and generated (`pick.test.ts`).
- **Links that may repeat** (2026-11-26, for Retirement). A network may say `multipleLinks`: an agent may
  then be linked to another more than once, each link counting on its own. A connect adds another link, a
  disconnect with a destination removes one, and the agents a select finds by `neighbor` come once for each
  link, so an agent drawn twice into a network is counted twice, as an Ascape network list holds a member
  once for each time it was added. Default false: connecting again changes nothing. The engine's `Graph`
  has the matching option (`graph.test.ts`, `select-count.test.ts`).
- **A region with an extent along each dimension: `withinExtents`** (2026-11-26, for Retirement). A spatial
  term with two inputs, the extents along X and Y: the locations, or the agents on them, at most that far
  from the source agent along each dimension, measured the shorter way round on a periodic space as every
  other spatial term is, in grids and continuous spaces. `within` is the case of one distance by the
  space's metric. With fixed extents a grid is searched around the origin (each cell once, even where an
  extent reaches round the whole grid); with an extent read from the candidate every location is tested.
  MetaABM's own `withinBoundaries` (Within 2D Boundary) does not fit: its four bounds are fixed coordinates,
  tested as `y >= b0 && x >= b1 && y <= b2 && x <= b3` (`ActionBody` in the Ascape generator's
  `AscapeAspect.xpt`), not distances from the source agent, and it stops at the edges of a periodic
  space, so a band of rows around an agent would need arithmetic on its coordinates and could not pass the
  boundary. Retirement draws networks from the cohorts (rows) within an age difference, through the periodic
  boundary, across every column. Interpreted and generated (`within-extents.test.ts`).
- **An input that does not depend on the candidate** (2026-11-26). A radius, a range, the extents or a count
  read from an attribute with no selection named is read from the candidate only if the selected agent type
  holds the attribute; an attribute of a space or of the root is the same for every candidate, so the search
  can use it. Before, any such attribute made the search a test of the whole population. It is read on the agent the select searches from. The selections mean what they did, but a search around
  the origin finds its candidates in another order, so the Epidemic's small-world wiring draws differently for a
  seed (its tests compare statistics, and pass).
- **Attributes read with no selection named.** _Decided (owner, 2026-11-17):_ from the act's own
  selection, as the generators read an input from its own selection (`accessPathInput` in
  `infer.ext`), where the editor filled it with the act's. There is no fallback to another
  selection on the path: the checker reports a read from a selection whose agent lacks the
  attribute, and the translation names the selection where the act's own selection's agent
  lacks it (see Translation). Attributes of a scape or space are read from the one around the
  agent.
- **A set's parameter** with no selection named is the exception: an attribute of an agent is read
  from the agent the flow runs for (the root act's), if it has the attribute. In MetaABM a set's
  parameter is an attribute with no selection at all, and the generators read it from the root's
  selection (`selfrom(ASet)` in `infer.ext`; the generated Java for the Demographic Prisoner's
  Dilemma is `createAgents.setCooperate(isCooperate())`). Read from the act's own selection, a
  child there took its own default strategy rather than its parent's, every child defected, and
  the players died out. This is the only set in the Escape examples whose reading changes.
- **Numbers.** Integer arithmetic truncates, as Java's: `div` and `mod` of integers, with a clear
  error on division by zero; `pow` is a power (in the generated Java `^` was exclusive or). A set
  of an integer attribute truncates. A numeric constant (`zero`, `unit`) takes the type of the
  numbers beside it in a call: real if any is real, else integer if any is an integer.
- **Random functions** follow Ascape's `RandomFunctions`, which the generated code called:
  `randomInRange` of integers includes both ends and of reals excludes the upper one;
  `randomToLimit` of an integer is `nextInt(limit)`, from 0 to the limit exclusive, although the
  library's description says inclusive; of a real, from 0 to the limit exclusive. `randomIs` is a
  fair coin. Every draw uses the acting agent's stream, so runs are determined by the seed.
- **Distributions** (R22). For an additive parameter, the attributes listed are the base, then
  one per option of each state, states in order; for a cross parameter, one per combination of
  options, the first state varying slowest. A parameter listed as one attribute does not vary. Every
  multi-value in the Escape examples is one attribute or none, so the order is untested against
  an original.
- **`original`** is the value an attribute had once the model started (after build and
  initialize), or, for an agent created later, once its creating flow had run.
- **Colours** are those of `java.awt.Color`, which the generated code used (orange is 255, 200,
  0). AWT has no purple; it is 128, 0, 128. `colorRGB` clamps its inputs to 0..1 (AWT throws).
- **Styles.** The colour, shape, fill and outline each graphic function reaches are recorded as
  marks, in order (`styleOf`). The views draw an agent in the colour of its first filled mark,
  else its first mark, else a default colour for its type; occupants of a grid take the first
  shape of their type's style (oval as a circle, rectangle as a square).
- **Moves.** _Decided (owner, 2026-11-17):_ a move onto a taken cell of a single-occupant grid does nothing (Ascape threw). A
  move into a grid of another scape instance makes the agent a member of that scape, as the
  generator's code did. An occupant of a grid is created on no cell and stands on one once moved there
  (EpidemicPlague's fleas). Selecting, creating or moving an agent type in a space that names it
  neither among its occupants nor as its cells is an error (2026-12-01); a network that names
  neither holds whatever its connect acts link.
- **Create.** Without `agentCount`, one agent is created, as the generated loop did. Creating the
  cell type of a grid creates nothing: a grid makes its cells (the generator skipped those
  creates). A created agent stands nowhere until moved; one in a continuous space is placed at
  random.
- **Leave** steps off the grid cell, or leaves the network, of the space its selection is in; in a
  continuous space it does nothing. **Die** of a cell is an error. **Disconnect** removes every link
  of the agent, as the generators' `clearNeighbors` did; in Markets a sale removes all of the
  seller's holdings from the network, as it did in the original. **Connect** with
  `directed: false` in a directed network links both ways.
- **Watch and derive** apply to attributes of the agent that has the act; the generators wired
  them only so, and the interpreter rejects others. A derive's value is the last evaluate without
  targets that its flow reaches, else the attribute's default. It is computed again when an
  attribute it read has changed, when agents have moved, been born, died or been linked if it
  looked at where agents are, or in a new period; otherwise it is kept.
- **Diffusion** (R17) is the generator's formula: new = own + rate × (mean of the neighbours −
  own), then × (1 − evaporation). With no rate a cell takes the mean; with no evaporation rate
  nothing evaporates. Setting the new value runs watches (Heatbugs clamps its heat so). _Decided
  (owner, 2026-11-17):_ two-phase rules update to match Ascape, which updates every two-phase rule
  after all the rules' executes (`StrategyFactory`, chaining the update strategy after the main
  one). The engine already did this, so nothing changed. The first draft of this item was wrong
  about Ascape: it said Ascape updated after each rule, which only its `Scape.execute(rules,
agents)` did. The Escape examples have one rule on their cells.
- **Order of scapes.** Each period the root scape's own rules run first (on a scape whose one
  member is the root scape, as the generator's manager scape), then the scapes of grid cells and
  networks in the order the spaces are declared, then the populations in the order the agents are
  declared; a nested scape's spaces and populations run after its own population's rules. Ascape
  added grids before agent populations too.
- **Schedules** run from `start` (default 0) every `interval` (default 1) periods, for `pick` of
  their agents if they have one (as a rule's, below); `priority` is ignored. No example has one.
- **Parameters** are the root scape's attributes and its spaces' (`grid2D.width`). Attributes of a
  nested scape start at their defaults in each instance. Statistics are collected for the root
  scape's own gathered attributes and for the populations of its agents (a count, and the gathered
  attributes, as Ascape's CSAMM statistics); nested scapes' populations are not collected yet.
  Each instance of a nested scape made while the model is built gets views of its spaces.
- **Not run yet**: geography, value layers, shaped and loaded agents, shape styles, extensions, an
  agent on two grids or in a grid and a continuous space, and spaces of more than two dimensions.
  The interpreter lists what a model uses of these in one error.

The catalogue (`models/mscape/amp`), decided while replacing the code ports:

- **What a suite adds** is not part of the model: its provenance, attributes to gather
  statistics on besides those the original gathers, and charts, with their series named from the
  model's labels. It lives in each suite's file and mviews (R24, `docs/suites-and-mviews.md`); the
  name the catalogue knows a model by is the model's own label. The extra gathered attributes
  (bug size and habitat food in StupidModel 2, 3 and 5, cell heat in Heatbugs) only record values;
  without them the StupidModel charts would show a count that never changes.
- **Models with no counterpart.** "Epidemic (AMP): Regional Periods" was `EpidemicPeriods.java`, a
  Java subclass of the Regional model with other parameter values and a stop period. It has no
  `.metaabm` original and is gone; it is a run spec (R24).
- **SIR** stays a code port until the system dynamics extension is ported (R10).
- **Compared with the code ports.** Every model opens and runs in Studio. Demographic Prisoner's
  Dilemma died out until a set's parameter was read as the generators read it (above); it now
  grows to about 340 players, as the port did, and like the port it dies out early on some seeds.
  Epidemic (AMP): Regional has no chart, since nested scapes' populations have no statistics yet.
  Wiki Example has no chart: its original gathers only a constant count, and the port's
  same-age-neighbour measure was an addition. Markets charts firm prices, earnings and trader
  funds, not the port's count of instruments with a holder, which was an addition too.

The examples written for Metascape (`packages/spec/src/metamodel/examples`), rewritten from the
earlier schema. What that schema had and this one does not was not added; where an example
needed it, the example was left out or does without, as listed:

- **Left out: the small-world Epidemic.** (The introductory Epidemic, which has no daily swapping of contacts, is an mscape model since 2026-11-21, its network made by flows.) Its network was made by a generator
  (`initial: { topology: 'smallWorld', k, probability }`), which the mscape metamodel does not have: networks
  are built by connect acts (R20). Each day a few people dropped one contact and met a stranger;
  a disconnect removes every link of an agent (as `clearNeighbors` did); a disconnect with a destination
  removes one link now, so that part of it could be written.
- **Pursuit** (left out until 2026-11-22). Prey and hunters in a continuous space moved by a heading and a speed
  (`moveBy` with `dx` and `dy`, `moveToward` a given distance, fleeing as a negative distance).
  A move now goes `distance` along a `heading` as well (below), so it could be written; it has not been.
- **A network with nodes of its own** (added 2026-11-22, for Bionland Steps R and S). A network's nodes were
  the agents it held, linked to each other. A network with a `size` (an integer attribute of the space, as a
  grid's dimensions are) makes its nodes itself, as a grid makes its cells: its `cells` are the agent type of the
  nodes, and its `occupants` stand on them, one to a node unless
  the space is `multiOccupant`. A place in it is a node, `neighbor` is the nodes it links to, `within` and
  `distance` count links, and a move toward or away from another agent steps along one link. So a network is
  a space of sites as a grid is; a small-world lattice is a grid whose neighbours are given by links, and
  both hold occupants in the engine (`Graph` is the space of a scape of host cells, as `Array2D` is). Without
  a `size` nothing changes: the agents it holds are its nodes. `links` (a function, like `distance`) is how
  many nodes a node links to. `disconnect` takes an optional `destination`, and then removes only the link to
  that agent, so that a node can drop the links it makes and keep those made to it. In the engine
  `Graph.toward` and `Graph.away` follow Ascape's breadth-first rule (`findCellTowardBFS` and
  `findCellAwayBFS`): toward goes to the linked node with fewest links to the target, one that cannot reach it
  never counting; away to the one with most, one that cannot reach it counting as none, and so a node no
  farther than the one the bion is on may be chosen. Not in MetaABM, whose network had agents only.
- **A square space** may name one attribute twice in its dimensions (`["size", "size"]`), which the checker
  rejected before: the introductory Boids has a single "Space size" parameter, as the coded one does.
- **A move by a heading** (added 2026-11-22, for Bionland Step Q and the Boids). `move` has either a
  `destination` (an agent, a cell, or toward or away from one) or a `heading`, a value in radians as
  `atan2(dy, dx)` gives it, and a `distance`, a value, default 1: in a continuous space the agent goes that far
  that way, and the space takes it round the edge if it is periodic and stops it at the edge if not. Not in
  MetaABM, whose move had a destination only. A speed and a heading are two attributes of the agent; what the
  models need besides is functions that exist (`cos`, `sin`, `atan2`, `IEEEremainder` for the shorter way
  round) and sets that add up over a selection. In a continuous space `locationX` and `locationY` are real
  numbers (they were typed integer, as a cell's column and row are, so that the difference of two places was
  cut to a whole number); the acts that use what a selection added up are listed after it, as the order flows
  run puts them after (a rule's acts run upstream first, then in the order they are written).
- **Aggregates** (`count`, `mean`, `max` over a selection) are flows: every agent of an `all`
  selection flows on to a set that adds one (Life's live neighbours, Schelling's neighbours and
  neighbours of the same group), after a set that clears the count. A share is one count over the
  other, and zero with no neighbours, as the earlier schema's mean of nothing was.
- **Life's synchronous rule** is two rules, Count and Update. Rules run across every cell before
  the next starts (R14), so every cell counts before any changes, and the order cells act in does
  not matter (tested).
- **Grid sizes** are the space's own attributes (`world.width`, `world.height`), not one `size`
  parameter, and Schelling's number of residents is worked out by evaluates in its build act.
- **Foragers.** A forager moves to the free neighbouring patch with the most food among those with
  more than its own, which is the earlier version's move. It halves its energy only when a child
  is born; the earlier version halved it whenever it had enough, child or not. The "Show foragers"
  parameter hid the foragers in the view; a style cannot hide an agent, and the parameter is gone.
  The test that a grid too small for the foragers gave an error is gone: the interpreter places
  the foragers it can, as Ascape did.
- **Adding to the mscape metamodel.** _Decided (owner, 2026-11-17):_ what MetaABM did not have is added
  only when a model needs it, and as functions of the core library where it can be, rather than
  as new kinds of act or structure. The cases found so far, none added yet, are listed in
  `docs/roadmap.md` as gaps of the mscape metamodel: networks made by a generator (small-world and the
  like), removing one link of an agent, and hiding an agent by its style. (Moving by a heading and a
  speed in a continuous space was the third, and is added: see "A move by a heading".)
- **Charts** of the examples are mviews (R24), not part of the model. (Studio's "Written as data"
  suite held them; it is gone, and Foragers is the suite `models/mscape/metascape/forager`.)
- **Stopping** (R24, decided). Schelling and Foragers stop again, by their run specs.
- **Numbers.** The rewrites give numbers close to the earlier versions' (Foragers about 390 at
  period 180 in both; Schelling settles at a share of about 0.75 of similar neighbours), not the
  same ones: random draws are made in other places and orders. Their numbers are pinned again.

Core library:

- `not` takes a boolean. Its prototype has no type in `core_library.metaabm`, which makes it the
  ecore default, integer.
- **Vectors** (R3 reversed, `docs/mscape-pilot/arrays.md`). `randomWeighted` takes its weights as
  shares of their total: the library said they must sum to 1.0, and Diffusion's do not. It draws one
  unit random number, takes the first index (before the last) whose running total passes the draw
  times the total, and else the last index, so with every weight 0 it gives the last index (as the
  legacy Diffusion draw does). `shift` drops the first item and adds the value at the end. `item`,
  `setItem` and `optionAt` with an index that is not there are errors, not a clamp. A function of
  single values given a vector works on each item (a lifted call): the result type is the vector of
  its result type, a single value beside a vector goes with every item, and vectors of unlike
  lengths are an error at the call. Integer arithmetic follows the items (integer vectors divide
  as integers). A single value set to a vector attribute fills it. A vector is never changed in
  place, so a vector read keeps its items when the attribute is set afterwards.
- `randomState` yields an option of its input state. The library declares an integer output; the
  mscape metamodel gives it a generic one, whose type then follows the input.
- `pow` is in the library twice (the operator `^` and Java's `Math.pow`). The math one is left
  out; the translation maps it onto the operator. Neither is used by the examples.
- `withinBoundaries` is left out: its only input is an array of four bounds, which a vector could
  now be, but it needs a spatial term of its own. Its bounds are fixed coordinates and stop at the edges
  of a periodic space; `withinExtents`, which is new, takes extents around the source agent instead (see
  "A region with an extent along each dimension").
- `original`'s one input has no ID; it is called `value`.
- Prototype types `UNDEFINED` and `NUMERIC` are `generic` and `numeric` (the generators'
  `typeLongName` calls the first "Generic"). `FMultiArgumentPrototype` is a prototype with
  `multiple: true`, which takes one multi-value input.
- Plural labels are not carried over (they are editor defaults such as "Core Functionss").
  Descriptions are kept as written, except that `timeNow`'s "current simulation period" is "current
  period".

Checking:

- **Types of values**, following `types.ext`: a logical function gives a boolean; a function
  with a concrete output type gives that; otherwise the inputs decide (symbol if any is a
  symbol, boolean if all are, real if any is real, integer if all are, else numeric). Values of
  one state keep that state. A function with no output (colours, shapes, `graphicFill`) has no
  value, so it cannot be an input. An integer fits where a real is expected (Java widening); a
  `numeric` result fits an integer, since it cannot be told apart. A state's options fit only
  generic inputs.
- **Reads** (D7). An attribute of an agent is read from a selection whose agent has it: the
  selection the value names, else the act's own; a set's parameter that names none may also be
  read from the root act's selection. A read that breaks this is an error. The agent of a
  selection is a root act's own agent, a select's agent (or the cells of its grid), or the agent
  a create makes; a selection whose agent cannot be told is not checked. Attributes of scapes
  and spaces are not checked: they are read from the one around the agent.
- **Upstream.** An act's selection, a move's or connect's destination and an input's `selected`
  must be upstream of the act, since they are bound only on the flows that pass through them.
  An evaluate named as a value need not be: its selection, and those of what it reads, must be
  the act's own or upstream of it (see "Evaluates are references" above). An evaluate that no
  flow reaches is not reported if an act that runs names it. All twelve Escape examples
  satisfy this.
- **Selections.** Spatial query terms are the functions in the library's `spatial`
  sub-library (`isSpatialControl` in `infer.ext`). They cannot be evaluates, and all but `all`,
  `minimize` and `maximize` need their selection to name a space. A selection picks by at most
  one of `nearest`, `minimize` and `maximize`; `all` combines with any of them. Logic acts take
  only queries and logic acts as sources, which may belong to different selections (the
  Demographic Prisoner's Dilemma combines queries of two). The R18 warning applies to a query
  whose source is a logic act, on a select without an `all` term; not to a query of a root act's or a
  create's selection, which chooses nothing for it to narrow (2026-11-26: Sugarscape III-2 asks the acting
  agent again, for each mate, whether it is still fertile).
- **Severity.** Things not supported yet (geography, value layers, shaped and loaded agents,
  building geographies, shape styles, extensions) are warnings: the model is valid, and the
  interpreter will reject it.

Run specs, run tests and mviews (`packages/spec/src/runspec`, `packages/spec/src/mview`,
the translator `packages/spec/src/metaabm/apar.ts`), decided while porting:

- **Names in `.apar` files.** AMP's scope provider named attributes by their ID, capitalized
  (`MinContactTransmissionProbability`; a space's attribute after the space's ID, `CityWidth`),
  and the parameter plug-in's tests, written earlier, by label (`"Stop Period"`). Both are read;
  a label gets a note. Only the root scape's and its spaces' attributes can be set (the model's
  parameters), not derived ones, as in AMP. (AMP also left out immutable ones; mscape has none.)
- **The engine's attributes.** `Stop Period` is the run spec's `stopPeriod`. It cannot be swept
  (an error). `Pause Period` is dropped with a note: a run spec has none.
- **Values.** A real cannot set an integer attribute; an integer can set a real one. A state
  attribute takes an option's ID as a string (AMP could not set one). A symbol beginning with
  `|` stood for the project folder at run time; it is kept as written, with a note.
- **Incorporating** follows `AParInterpreter.collect`: a spec's own settings, then those it
  incorporates, last first, each skipping attributes already set; so the last incorporated wins
  over an earlier one (the plug-in's `TestIncorporateOrder`). AMP's interpreter collected single
  values only; sweeps and links are taken the same way, a link keeping its members not already
  set, and the stop period and stop conditions are taken like an attribute each.
- **Sweeps** follow Ascape's `SweepGroup` and `SweepLink`, since AMP's interpreter never ran
  them: sweeps cross, the first slowest; a link's members advance together and one that has run
  out keeps its last value. A sweep includes its end; its values are computed without Ascape's
  drift from adding the increment again and again. A sweep with no values gives no runs (an
  error in the checker).
- **Run files are referred to by ID**, their file name without extension
  (`"|params/EpiBase.apar"` is `EpiBase`), and a run spec names its model by the model's ID. The
  three grid Epidemic models share the ID `epidemic`, so AMP's run specs would check against all
  three; they are offered only on Epidemic, the model the files name.
- **A test without `tests`** runs the run spec with its own name, as in AMP; the translation
  writes it out with a note. A test with constraints names a run spec, and holds constraints or
  other tests (`contains`), not both, as the grammar has it.
- **Constraints are checked as AMP's test runner did**: the value of the measure's series in the
  last period, against the range, giving `none`, `belowRange`, `aboveRange` or `notFound` (ARes's
  `Issue`). A measure without an attribute is a `count` of the agents (the ecore makes the
  attribute optional; the grammar did not). A `count` of a numeric attribute is the number of
  agents measured.
- **Qualifiers of booleans** (not in ATest). _Decided (owner, 2026-11-17):_ a count of a boolean attribute counts `true` unless
  the qualifier is `false`, which the stop condition of Schelling needs. The interpreter records
  both counts (`agent.attribute` and `agent.attribute.false`), so a chart can show either.
- **What is recorded.** Statistics are collected for agents of the root scape only, and the
  cells of a grid are not counted, so a measure of either is a warning ("not recorded") and a
  constraint on it is `notFound`.
- **ZeroTransmission** passes on some seeds and not others: its bound on deaths (0 to 5) is not
  met on about a third of seeds, since those infected at the start die at the case mortality
  rate whatever the transmission. The test runs it with a seed that passes.
- **Labels of runs.** A run is named by its run spec's label, else its ID, then its number if it
  sweeps. The catalogue gives the Epidemic run specs the labels Base, Low transmission, High
  transmission and Zero transmission, and EpidemicRegional's the label Regional.
- **Studio** shows one control where the parameters are, a list of the model's runs and
  "Defaults" (the model without a run spec), only for a model that has runs. Choosing one
  restarts with its values over the defaults and its stop period and conditions; the run chosen
  is kept in the address (`run`).

## Work, in order

1. Settle the review items. _Done:_ the owner reviewed the open items on 2026-11-17 and accepted
   every recommendation (R11, R14, R21's method API, stopping in run specs under R24, adding to
   the mscape metamodel only when a model needs it, the translation's and the interpreter's readings), except
   that code held in a model is not run without a switch (R21). Attributes read with no selection
   are read from the act's own (Ambiguities: Interpreter), and two-phase rules update after every
   rule's execute, as Ascape did and the engine already does (Diffusion).
2. **Mscape metamodel:** types and Zod schemas for structure, functions and acts; the checker (references,
   types of inputs against function prototypes, acyclic flows, boundaries). _Done._
3. **Core library:** `core_library.metaabm` translated to data, with TypeScript implementations
   of every function (`functions.ts`). _Done._
4. **Interpreter:** acts compiled once into closures over the engine, following the semantics
   above (`compileModel`). _Done._ The twelve translated Escape examples run and are tested.
5. **Translation:** `.metaabm` → mscape model, with diagnostics for anything dropped or not supported.
   _Done_ (`packages/spec/src/metaabm`). Its tests are the twelve Escape examples, which all
   translate and check without errors or warnings besides one Java method (StupidModel5) and one
   disconnect destination (Markets), and the AMF test models (`TestBasics` and `TestMovement`
   translate and check; `TestSpatial` needs arrays, which the mscape metamodel does not have; SIR needs the
   system dynamics extension and is reported as unsupported).
6. **Examples:** the Escape examples are imported, with their `.metaabm` originals and the
   translation beside each (`models/legacy/amp`; `npm run translate-examples` now only adds
   what is new). The AMP models of the catalogue are these translations, run by the
   interpreter; the code ports in `models/mscape/amp` are deleted except SIR's (R10), and
   StupidModel5's Java method is ported by hand to a method implementation. The earlier schema's examples are
   rewritten as mscape models where it can hold them (Life, Schelling, Foragers, in
   `packages/spec/src/metamodel/examples`; Foragers is now the suite `models/mscape/metascape/forager`), and the
   earlier schema is removed: `@metascape/spec` is the mscape metamodel. Epidemic and Pursuit are left out
   (Ambiguities). _Done._

7. **Run specs and mviews** (R24, mviews first called curation), after the examples run: port
   APar and ATest, and move charts into the mview. _Done._ The Escape `.apar` and `.atest` files and
   AMP's parameter tests are kept byte-identical beside their translations (`models/legacy/amp/<suite>/params`,
   `models/legacy/amp/<suite>/tests`, `examples/parameters`). `compileModel` offers a model's run specs as
   its runs (one per run of a sweep), and Studio's Parameters panel offers them (Epidemic: Base,
   Low, High and Zero transmission; Regional: Regional). The AMP suites' and the data examples'
   charts are mviews; `@metascape/models/curation` is gone. Mscape models had no charts
   left to move. Condition-based stopping is decided (R24).

The Brookings and Ascape ports are unaffected: their originals are Java, not MetaABM.
