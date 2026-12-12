# mscape against MetaABM: gaps

A review of the mscape metamodel (schema version 4) against MetaABM and the AMF generators, made
2026-12-09. It lists what MetaABM can express or generate that mscape cannot, or does differently.
Nothing here is decided: each entry says what is missing and what closing it would take, and leaves
the change to the owner.

Sources: the MetaABM ecore and the Xpand generators under `legacy/amp`, read as the generators
emit code wherever the guide is vague; the mscape metamodel (`packages/spec/src/metamodel`), the
importer (`packages/spec/src/metaabm`) and the engine; the 102 mscape models in `models/mscape` and
the `.metaabm` originals. Items already ruled in `docs/metamodel-review.md` (R1–R25 and the
readings of 2026-11-17) and `docs/dataflow-review.md` (the 2026-12-09 rulings, the seven open
points and the 17 departures) are not raised again; one entry below (1) questions the stated basis
of an accepted reading, which is a different thing, and says so.

Paths are shortened:

| Short     | Path under `legacy/amp/org.eclipse.amp.amf/plugins/`      |
| --------- | --------------------------------------------------------- |
| `acore/`  | `org.eclipse.amp.amf.acore/src/model/`                    |
| `gen/`    | `org.eclipse.amp.amf.gen/src/metaabm/tmpl/`               |
| `ascape/` | `org.eclipse.amp.amf.gen.ascape/src/metaabm/ascape/tmpl/` |
| `escape/` | `org.eclipse.amp.amf.gen.escape/src/metaabm/escape/tmpl/` |
| `repast/` | `org.eclipse.amp.amf.gen.repast/src/metaabm/repast/tmpl/` |
| `data/`   | `org.eclipse.amp.amf.data/src/`                           |

The generator files are ISO-8859-1; read them through `iconv -f ISO-8859-1 -t UTF-8`.

## Summary

The gaps that matter most:

1. **The order of an act's targets.** AMF does not run an act's targets in the order they are
   written. It sorts them: acts that are not sinks first (sets, selects, moves, gates), then
   evaluates and conditions, then spatial queries in a fixed rank. And it runs each phase of every
   target before the next phase of any. mscape runs them depth first in the written order. This
   reorders at least one act in 23 of the 102 mscape models, so their random draws, and wherever a
   sibling reads what another writes, their values, differ from the generated code.
2. **`immutable` means a constant in AMF.** An immutable attribute gets no setter, and every read
   is its default inlined. mscape takes it as "fixed once the agent exists", and neither checks it
   nor enforces it. EmergenceOfFirms sets an immutable attribute in its initialize, which AMF would
   not compile.
3. **`derived` is checked only as the model runs.** AMF gives a derived attribute no setter, so a
   set on one fails to compile. mscape's checker passes a set on a derived attribute, a derived
   attribute with no derive, and a derive of an attribute that is not derived. Only the runtime
   throws, and only when the set is reached. No model has any of these today.
4. **A cause can name a root act of another agent type** in MetaABM, and AMF calls it on the agent
   the cause has selected. mscape looks the act up only among the acts of the cause's own agent.
5. **AMF makes a chart for every styled agent without being asked**: a count per state option and
   per boolean value, coloured by the style. mscape makes no view of its own: an mview is written
   by hand, and the importer writes none.

Below the top five: AMF keeps run results as a typed model (AData) that accumulates in a file per
model, where mscape keeps experiment rows in memory. MetaABM has two value forms mscape lacks (an
input with no value, and the `self` constant). AMF also generates documentation, tests and a style
key.

## Gaps

### 1. The order of an act's targets

- **MetaABM / AMF.**
  - `gen/infer.ext:273-293`: `queryOrder` gives each target a sort key:
    - An act that is not an `ASink` gets −2n + its index.
    - An `ASink` (evaluate or query) gets a fixed rank if its function is spatial: toward 1,
      nearest 2, existsIn 3, here 4, neighbor 5, within 6, withinBoundaries 7, includeSelf 8,
      away 9, available 10, and also colorRGB 1 and drawOval 2.
    - Any other `ASink` gets −n + its index.
  - `gen/infer.ext:295-296` (`expansionOrder`) sorts by that key, and `gen/infer.ext:328-329`
    (`expansionSerial`) applies the sort to the targets, together with the leaves beyond their
    gates.
  - `gen/Java.xpt:554-558` (`SerialBlock`) then emits the `BeginBlock` of every sorted target,
    then every `InnerBlock`, then every subtree (`Block`), then every `EndBlock`. So the targets'
    own work runs before any target's flow goes on, and sibling selects open their blocks one
    inside another.
  - The generated code agrees:
    - The DemographicPD player's initialize has targets [randomToMaxAge, randomStrategy,
      setWealth]. The code sets the wealth first, then draws both evaluates, then sets the age
      and the strategy.
    - The Markets firm's initialize sets its shares before drawing its value and price.
- **mscape.**
  - Depth first in the written order: an act fires, then its targets' flows each run to the end,
    one after another (`flows.ts`).
  - The reading accepted on 2026-11-17 (`docs/metamodel-review.md`, "How a flow runs") gives as
    its basis "as the generated code nests". For siblings, the generated code does not do that.
- **Use.**
  - Leaving out the conditions inside a select, whose order does not matter, the sort reorders at
    least one act in 23 mscape models (41 acts): BionlandR, BionlandS, Boids, CivilViolenceI,
    ClassesModelOne, ConwayLife, ConwayLifeSmallWorld, CoordinationGameStep1,
    DemographicPrisoner_sDilemma, DemographicPrisonersDilemma, EmergenceOfFirms,
    EpidemicRegional, Heatbugs, Life, Markets, Norms, PD2D, PD2DGA, Population, Schelling,
    SmallConwayLife, Sugarscape and WolfSheep.
  - Most of these reorder random draws, and so whether a run agrees draw by draw with the
    generated code. Whether any of them reads what a sibling writes has not been checked.
  - Every `.metaabm` original with an act of two or more targets is subject to the sort.
- **Closing it.** The owner decides which order is meant:
  - If AMF's, the interpreter sorts targets by the same keys and runs them in phases (and the
    accepted reading is restated).
  - If the written order, record it as a departure and correct the stated basis of the reading.

  The nesting of sibling selects inside one another is a generator artefact either way.

  _Decided (owner, 2026-12-10): the written order._ Sibling targets run depth first in the
  order they are written, a recorded departure from AMF's sort. The basis of the 2026-11-17
  reading is corrected in `docs/metamodel-review.md`. The spatial queries of one select are not
  affected: AMF combines them into one search (`inferascape.ext:228-259`, `findMethod`), and
  mscape takes them as a set (`flows.ts`, `#selection`), so their order means nothing in either.

### 2. `immutable` is a constant in AMF

- **MetaABM / AMF.**
  - `SAttribute.immutable` (`acore/metaabm.ecore`).
  - `gen/Java.xpt:323-326`: `SetterPotential` emits a setter only for an attribute that is
    neither immutable nor derived.
  - `gen/infer.ext:457`: a read of an immutable attribute is its `defaultValue()`, inlined.
  - `gen/names.ext:63-64`: the variable name follows the same rule.
  - So the value is the default, the same for every agent, and no act can change it.
- **mscape.**
  - `types.ts:120-121`: "Whether the value is fixed once the agent exists". That reading allows a
    value set while the agent is built and differing between agents.
  - The checker does not look at the flag (`check.ts:1098`, the case for `set`, checks only the
    type), and neither does the runtime.
  - Only `runspec/check.ts:197` uses it: a run spec cannot set an immutable attribute.
- **Use.**
  - Four mscape models:
    - BusyBeavers: `staticRule2`–`4`.
    - ABCDiffusion and ABCDEFDiffusion: the colour counts.
    - EmergenceOfFirms: `theta`, which `setTheta` sets in the employee's initialize from a draw.
      AMF would generate no setter for it, and every employee would read the default.
  - In the originals: TestBasics only.
- **Closing it.**
  - Either take AMF's meaning: a constant, with the checker refusing any set on one, and
    EmergenceOfFirms' `theta` no longer marked immutable.
  - Or keep mscape's meaning, record it as a departure, and have the checker allow a set only in
    an initialize or build flow.

  _Decided (owner, 2026-12-10): neither; mscape has no immutable attributes._ `theta` was never
  meant as a constant (the legacy model draws it per employee), and the other uses are tables of
  constants that no act sets. The flag is gone from the schema, the editor and the seven models;
  the upgrade and the `.metaabm` translation drop it, and `.apar` parameters still leave out
  derived attributes, as in AMP. No model runs differently.

### 3. `derived` is checked only as the model runs

- **MetaABM / AMF.**
  - `SAttribute.derived`.
  - `gen/Java.xpt:324` gives it no setter, so a set on a derived attribute fails to compile.
- **mscape.**
  - `runtime.ts:641` throws "is derived, so it cannot be set" when a set on one runs.
  - The checker (`check.ts`) reports none of these:
    - a set on a derived attribute;
    - a derived attribute that no derive computes;
    - a derive of an attribute not marked derived.
- **Use.**
  - Twelve mscape models have derived attributes: Boids (both files), BionlandQ/R/S, Markets,
    Heatbugs, BusyBeavers, ClassesModelOne, CivilViolenceI, PD2DGA and EmergenceOfFirms.
  - None of them has any of the three faults.
  - In the originals: Heatbugs and Markets.
- **Closing it.** Three checks in `check.ts`. The run-time throw can stay.

  _Decided (owner, 2026-12-10): as AMF, a derived attribute has no setter._ The checker reports
  all three faults as errors, and the view a method is given has no setter for a derived
  attribute, so assigning one throws (method code runs in strict mode); the generated method types
  already made it read-only. The run-time throw stays for anything that gets past the checker.

### 4. A cause on another agent type's root act

- **MetaABM / AMF.**
  - `ACause.result` is any `ARoot` (`acore/metaabm.ecore`).
  - `gen/Java.xpt:673-674` emits `«selected.selid().pre() + result.methodName()»()`: the result's
    method, called on the agent bound to the cause's selection, of whatever type.
- **mscape.**
  - `check.ts:1160` resolves `result` among the acts of the cause's own agent.
  - `flows.ts:1707` runs it within those compiled acts.
  - So a cause can name only its own agent's root acts. (`docs/metamodel-review.md` records that
    Markets' cause is of this kind; it does not record the restriction.)
- **Use.**
  - All 19 causes in mscape models name an act of their own agent.
  - In the originals: Markets, also same-agent. No original uses the cross-agent form.
- **Closing it.**
  - Resolve `result` among the root acts of the cause's selected agent type.
  - Run that agent's compiled acts on the selected agent.

  _Decided (owner, 2026-12-10): as AMF._ A cause's result is a root act of the agent type its
  selection takes: its own acts (or its style's) when that is the cause's own type, else the
  other type's acts. The checker resolves it there (`check.ts`, `actsOf`), the interpreter and the
  generated code run it there (`Behaviour.causeBehaviour`), and renames follow it
  (`edit/references.ts`). Studio change still to make: the act editor shows a cause's result,
  and offers its choices, from the cause's own agent only (`design/reading.ts`); it should use
  the selected agent's root acts.

### 5. The default chart

- **MetaABM / AMF.**
  - `ascape/AscapeAspect.xpt:106-157` and `escape/EscapeAspect.xpt:211-272` generate a chart for
    every styled agent.
  - The series come from `escape/inferescape.ext:12-19`, `setterSpace`: one per state option ("Ask
    Instrument status") and two per boolean ("… is True", "… is False").
  - Each series is coloured by what the agent's style draws for that value (Ascape's
    `ScapeAspect.xpt:394-458`, the colour feature).
  - The Escape code generated for the catalogue has 21 such series, for example the Markets
    instrument's Ask, Held and Bid, and the Epidemic statuses.
- **mscape.**
  - No view is made from a model. Charts are mviews written by hand, and the importer writes none.
  - The statistics they need are collected: a count per state option, and booleans' count of true.
    The count of false is already recorded as a gap.
  - `style-colors.ts` (`stateColors`) can give series colours from styles.
- **Use.**
  - Every styled agent in the originals has one.
  - Markets' mview has no instrument status chart; Epidemic's has its status counts.
- **Closing it.** Either of these, both from the model:
  - The importer writes a default mview: a chart of the state counts of each styled agent,
    coloured by `stateColors`.
  - Studio shows such a chart when the model has no mview.

  _Decided (owner, 2026-12-11): the default chart is made from the model, as in AMF, and shown
  alongside an mview's own views; an mview can leave it out with an "include auto chart"
  setting, on by default._ One chart per styled agent: a series per state option and two per
  boolean (true and false), coloured as the agent's style draws each value. It needs the count of
  `false` for booleans (D10).

  _Built (2026-12-11)._
  - `autoCharts` (`mview/auto-charts.ts`) makes the charts from the model when it is compiled; none
    is stored. One per styled agent type of the root scape, titled with its plural label: a series
    per option of each state attribute and two per boolean ("Unhappy", "Not unhappy"). An option
    is named with its attribute only where two of the agent's state attributes share an option
    name. Agents of a nested scape have none, since their counts are not recorded.
  - `valueColors` (`style-colors.ts`, was `stateColors`) reads the colour of each value from the
    style's flow, booleans included, and now follows a `not` of a query to the values it leaves
    (Schelling's two groups, Life's dead cells). A value it cannot read takes the chart's own colour.
    The colours apply to an mview's own count series too.
  - The interpreter records the count of `false` as a series of its own (`agent.attribute.false`),
    so a chart can show it and D10 is closed.
  - `compileModel` puts the default charts after the mview's views, and with no mview, alone. An
    mview leaves them out with `"includeAutoChart": false`.
  - Off where the mview's charts already hold every count of the default chart: Epidemic (AMP),
    Civil Violence, Coordination Game, AB Diffusion, Norms, Demographic PD (Brookings) and the
    introductory Demographic PD. The mviews that extend them inherit it; Civil Violence II charts
    four of its five counts and keeps it off. The ABC and ABCDEF Diffusion mviews keep it off too
    (owner, 2026-12-11): it would repeat their action counts, and a cell's characteristic is fixed
    when the lattice is built, so its counts are flat.

### 6. Run results as a model (AData)

- **MetaABM / AMF.**
  - `data/AData.ecore`:
    - `Catalog` › `Run` › `ParameterSet`, `Measurement` › `DataPoint`.
    - `ScaleType`: Count, Sum, Average, Min, Max, StdDev, Variance, Individual and Custom.
  - Escape's `FileEMFSimDataCollector`
    (`legacy/amp/org.eclipse.amp.escape/plugins/org.eclipse.amp.escape.amf.ide/src/org/eclipse/amp/escape/view/FileEMFSimDataCollector.java`)
    writes every run to an `.adata` file beside the model, where runs accumulate.
- **mscape.**
  - Experiments yield `ExperimentRow`s in memory (`packages/engine/src/run/experiment.ts:24`).
  - There is no typed, persisted model of run results.
- **Use.** No model uses AData, which is not a part of a model; it is what running one leaves.
- **Closing it.**
  - A typed run-results file (runs, the parameters each ran with, and measurements per period),
    with a schema like the mscape model's.
  - Studio and the engine write it and read it.

  _Decided (owner, 2026-12-11): on the roadmap, with the experiments work (`docs/roadmap.md`,
  "Saved run results")._ Not built.

### 7. Two value forms

- **MetaABM / AMF.**
  - `gen/infer.ext:438-442` covers both:
    - An `AInput` with no `value` is the last sink on the path before the input's own sink.
    - An input whose value is the core constant `self` is the agent bound to its selection, as a
      value.
  - The core library's `path` constant is never read by the generators.
- **mscape.**
  - `packages/spec/src/metaabm/translate.ts:1651` refuses both:
    - an input with no value is an error;
    - a core constant other than true, false, zero or unit is an error.
  - An agent as a value is reached in other ways (a select's binding).
- **Use.**
  - No mscape model, and no catalogue original.
  - An input with no value appears only in the editor's test fixtures (`acore.edit.test`, 18
    files). `self` and `path` appear nowhere.
- **Closing it.**
  - An input with no value: the translation finds the last sink on the path and writes it as an
    `{ evaluate }` value.
  - `self`: a value form for the selection's agent, or a translation into whatever reference to a
    selection's agent the metamodel already has.

  _Decided (owner, 2026-12-11): neither form is carried, since nothing uses them._ The translation
  goes on refusing both, and nothing is added to the metamodel or the translation.

### 8. Generated documentation, tests and key (low)

- **MetaABM / AMF.**
  - `gen/HtmlDoc.xpt`, `HtmlDocSimple`, `TextDoc` and `WikiText` generate documentation of a model
    from its descriptions.
  - `gen/TestCaseAspect.xpt` generates a JUnit test per act. Methods whose names start with
    `test` or `assert` run in testing mode (`gen/Java.xpt:233-235`, `285-288`).
  - `ExtAspect.xpt` (`org.eclipse.amp.amf.gen.extras`), `GraphicsKeyWriter`, draws an image of
    each style for each state option and boolean value: a key.
- **mscape.**
  - None of the first two.
  - A legend exists (`packages/react/src/legend.ts`).
- **Use.** Not in models: these are generator outputs.
- **Closing it.**
  - Documentation: a page made from an mscape model's descriptions.
  - Tests: owner's call, given that the tests made by Claude are throwaway.
  - Key: compare the legend with `GraphicsKeyWriter` before calling it a gap.

  _Decided (owner, 2026-12-11):_
  - Documentation and tests per act are not carried. Descriptions live in the model, where
    Studio shows them, and run specs (ATest) check what a model does.
  - The key is a gap. A spatial view's legend is labelled only when its mview declares one;
    otherwise it lists the colours it finds, unnamed. When the mview declares none, the legend is
    made from the model's styles (`valueColors`), one entry per state option and boolean value,
    as `GraphicsKeyWriter` drew them.

  _Built (2026-12-11)._
  - **The key.** A spatial view whose mview declares no legend gets a key: one entry per state
    option and boolean value that a style colours (`styleKey`,
    `packages/spec/src/metamodel/style-key.ts`). The style used is the one the view draws with.
    Entries are named as the default chart names its series (`namedValues`: Alive and Not
    alive). The agent's name goes in front only when the key covers more than one agent type.
  - **The legend.** `legendOf` lists every key entry with its count, unless another entry has the
    same colour. It then lists the colours found that the key does not name, unlabelled; when
    there are too many of those to list, it still marks the legend continuous, as with a
    gradient. A declared legend is returned as before.
  - **Studio** shows the legend when any entry has a name, so a key shows where nothing did
    before. It is counted again at each frame.
  - **Unlike AMF**, there is no entry for a value no style colours. AMF drew each style once per
    value of every state and boolean attribute, whether the style tested it or not.
  - **Models.**
    - Game of Life and the Conway's Life models show Alive and Not alive.
    - The Epidemic (AMP) models show their six statuses.
    - AB Diffusion shows A and B.
    - Markets shows Ask and Held, with Bid unnamed because no style draws it.
    - Schelling and Wolf Sheep declare their legends and are unchanged.

## Departures: mscape has what MetaABM does not

Not gaps. Listed so that each is a known choice:

- **Schedules run.**
  - Ascape and Escape never schedule an `ASchedule`.
  - Only Repast uses its start, interval and priority (`repast/RepastAspect.xpt:42-50`), and there
    rules get priority −index.
  - mscape runs schedules.
- **A create's flow in a build runs per created agent.**
  - AMF's `Builder FOR ACreateAgents` (`gen/Java.xpt:524-526`) emits only the `InnerBlock` of the
    create's immediate targets.
  - Its count goes to `scape.setSize` (`ascape/ScapeAspect.xpt:286-290`).
  - mscape runs the whole flow for each created agent. Eleven creates in builds have targets, in
    Boids, BusyBeavers, ClassesModelOne and Schelling.
- **`distance` is implemented.** In the generators it is a method stub.
- **Added to the metamodel and engine:**
  - pick on rules;
  - execution settings;
  - attribute min and max;
  - `vector2D` attributes and the vectors2D library;
  - heading moves;
  - lineOfSight and withinExtents;
  - draw and sample;
  - aggregates and `choose`;
  - value methods and method implementations;
  - a network's size, its cells, and multipleLinks;
  - a border rule taken from a parameter;
  - overlays and abstract types;
  - item labels;
  - shapeArrow and colorHue;
  - list functions.
- **Added to mviews:** subsets (cross statistics), histograms and gini.

## Naming differences

These are the same thing under another name:

| MetaABM                    | mscape                                             |
| -------------------------- | -------------------------------------------------- |
| The `A`, `S`, `F` prefixes | Dropped                                            |
| `SContext`                 | scape                                              |
| `SProjection`              | space                                              |
| `AAll`, `AAny`, `ANone`    | `and`, `or`, `not`                                 |
| The four kinds of function | One kind (an operator is a function with a symbol) |
| `FArgumentArrayPrototype`  | vector                                             |
| `FMultiArgumentPrototype`  | `multiple`                                         |

## Checked and found to agree

These were checked against the generators and the Ascape runtime and found to agree:

- statistics per state option;
- cross statistics, through mview subsets;
- shape markers and inset;
- the diffuse formula (`ascape/ScapeAspect.xpt:51-85`);
- period numbering (initialize at period 0, then the period advances before each iteration's
  rules);
- what replace and disconnect do to links.

## Already recorded, not raised again

These are already recorded and are not raised again here:

- The roadmap's open items:
  - sizes and counts below the top level;
  - statistics of nested scapes;
  - networks made by a generator (R20);
  - hiding an agent by its style;
  - system dynamics (R10);
  - a grid view cannot draw a network;
  - sweeps in Studio.
- The interpreter's refusal of geography, value layers, shaped and loaded agents, 3D styles and
  extensions.
- Strict and bouncy borders read as aperiodic.
- User libraries dropped (R9).
- Schedule priority ignored.
- Booleans counted true only.
- Created agents not initialized.
- A derive cached and recomputed on change.
- A watch firing on every set.
- withinBoundaries and boundary2D left out.
- pow mapped onto the operator.
- Disconnect clearing every link.
- Replace as clear then connect.
