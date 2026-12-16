# Suites and mviews

Status: **done** (2026-11-19). Every suite of the catalogue, mscape and coded, is a suite file; every
mscape suite's presentation is an mview. The naming questions and other questions below are used as
proposed and stay open for the owner.

The catalogue's TypeScript glue is replaced by two typed JSON metamodels in `@metascape/spec`, beside
the mscape model and run specs:

- a **suite** (`Name.suite.json`) says what a set of models is: who published them, under what
  licence, where they come from, and for each model its file, its run specs and the mview it is shown
  with;
- an **mview** (`Name.mview.json`) says how a model is presented: everything Studio shows that is
  not the model itself. It replaces `Curation` (R24).

The aim is the owner's: no TypeScript is needed to define everything Studio needs for an mscape
model, and a suite folder is the unit people trade and offer to the shared library by pull request
(`docs/roadmap.md`, "Models people share").

"Family" becomes **suite** everywhere (code, folders, docs, Studio copy). A suite is a published model
with its variants, a tutorial's steps or a book's chapters. The rename of the existing code is part of
the conversion, after review; the new code already says suite.

## Files and folders

A suite is one folder. Everything its suite file names is in that folder or below it: paths are
relative to the folder, and may not start with `/` or contain `..`. So a folder can be copied out of
the repository, or into it, as it is.

```
models/mscape/brookings/sugarscape/
  Sugarscape.suite.json        the suite
  Sugarscape.mview.json        the suite's mview, used by II-1 and II-2
  SugarscapeII3.mview.json     II-3's mview, which extends it
  SugarscapeII1.mscape.json    the models; II-2 is an overlay of II-1, II-3 of II-2
  SugarscapeII2.mscape.json
  SugarscapeII3.mscape.json
  README.md
  mscape.test.ts               tests stay TypeScript

models/mscape/amp/epidemic/
  Epidemic.suite.json
  Epidemic.mview.json
  Epidemic*.mscape.json
  params/*.run.json            run specs, referenced by the suite
  tests/*.test.json            run tests

models/coded/brookings/sugarscape/
  Sugarscape.suite.json        the same suite metamodel, naming TypeScript modules
  chapter-2.ts, ...            the models' build code
```

Names: `Name.suite.json` is named after the suite (`Sugarscape`, `Epidemic`, `StupidModel`), one per
folder. `Name.mview.json` after what it presents: the suite's own after the suite, a model's own after
the model. Model files keep their names.

## The suite metamodel

`packages/spec/src/suite/` (types in `types.ts`, where each field is documented).

```ts
/** A path inside the suite's folder: no leading slash, no `..`. */
const file = (extension: string) =>
  z.string().regex(new RegExp(`^(?!/)(?!.*(^|/)\\.\\.(/|$))[^#]+\\${extension}$`), ...);
/** A TypeScript module of the folder and the name it exports: `chapter-2.ts#gasII1`. */
const moduleRef = z.string().regex(/^(?!\/)(?!.*(^|\/)\.\.(\/|$))[^#]+\.ts#[A-Za-z_$][A-Za-z0-9_$]*$/, ...);

/** A publication about the model: one that defines it, an earlier version, background, or a reprint. */
const publication = z.strictObject({
  citation: z.string().min(1),
  role: z.enum(['defines', 'earlierVersion', 'background', 'reprint']),
  doi: z.string().regex(/^10\.\d{4,9}\/\S+$/).optional(), // 10.1073/pnas.092080199, no prefix
  url: z.url({ protocol: /^https?$/ }).optional(),
});

/** An implementation the model came through: "Pascal, Macintosh" by Robert Axtell, then Ascape. */
const implementation = z.strictObject({
  platform: z.string().min(1), // what it was written in or for
  by: z.string().min(1).optional(),
  source: z.string().min(1).optional(), // the class, file or suite: edu.brook.classes.BargainingModelOne
  url: z.url({ protocol: /^https?$/ }).optional(),
  copyright: z.string().min(1).optional(), // its notice, as its source states it
});

const provenance = z.strictObject({
  authors: z.string().optional(), // who devised the model
  references: z.array(publication).min(1).optional(), // oldest first
  lineage: z.array(implementation).min(1).optional(), // oldest first, each with its copyright
  note: z.string().optional(), // how this model differs from the original
});

const entryShape = {
  tags: z.array(z.string()).optional(), // besides the suite's
  provenance: provenance.optional(), // replaces the suite's, field by field
};

const mscapeEntry = z.strictObject({
  ...entryShape,
  file: file('.mscape.json'),
  mview: file('.mview.json').optional(), // in place of the suite's
  runSpecs: z.array(z.union([file('.run.json'), runSpecSchema])).optional(), // files, or inline
  runSpec: z.union([file('.run.json'), runSpecSchema]).optional(), // the run it runs by, unless another is chosen
});

const codedEntry = z.strictObject({
  ...entryShape,
  file: file('.coded.json'), // the model's ID, name and description
  module: moduleRef, // its code
});

/** A coded model's file, `Name.coded.json`. */
export const codedModelSchema = z.strictObject({
  schemaVersion: z.literal(1),
  id: z.string().regex(/^[A-Za-z_$][A-Za-z0-9_$]*$/), // the name the module exports
  label: z.string().min(1), // its name, as Studio shows it
  description: z.string().min(1).optional(),
});

export const suiteSchema = z.strictObject({
  schemaVersion: z.literal(2), // 2: references and lineage replace citation and portedFrom
  id: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/), // brookings-sugarscape
  name: z.string().min(1),
  description: z.string().min(1),
  organization: z.string().min(1), // "Brookings Institution": the collection it was ported from
  collection: z.string().min(1), // "Brookings Institution models (from Ascape)"
  license: z.string().min(1), // SPDX: "EPL-2.0 AND BSD-3-Clause"
  copyright: z.string().min(1).optional(), // this version's notice; left out, the project's (NOTICE)
  tags: z.array(z.string()).optional(),
  path: z.enum(['tutorial', 'book']).optional(),
  provenance: provenance.optional(), // every model's, unless its entry replaces a field
  mview: file('.mview.json').optional(), // the default mview of its mscape models
  models: z.array(z.union([mscapeEntry, codedEntry])).min(1),
});
```

**A model's name is its own.** The name the catalogue knows a model by (unique across it; Studio
makes the model's address from it) is the mscape model's `label`, and its description the model's
`description`; for a coded model, the module's `name` and `description`. The suite does not repeat
them.

That holds for the AMP models too. Their translated files get the catalogue names and descriptions
as their labels and descriptions (Epidemic, Contact and Plague, all labelled "Epidemic" by AMP,
become "Epidemic (AMP)", "Epidemic (AMP): Contact" and "Epidemic (AMP): Plague"). The `.metaabm`
files stay what the models were translated from, but the translated files are the models from then
on and are edited like any other: `translate-examples` no longer overwrites a model file that is
already there, nor a run spec or run test (it still writes the diagnostics), and the tests that held
the files to the translation byte for byte are gone. So the labels of the run specs are in their
files too (`"label": "Low transmission"`).

A model that stops itself (Schelling once nobody is unhappy, Wolf Sheep Predation once no sheep and no
wolves are left) names the run spec it runs by unless another is chosen, as `runSpec` in its entry: a
file or a run spec written there. Its values become the parameters' defaults, and its stop period and
`stopWhen` conditions the model's. `runSpecs` are the other runs it offers. A `stopWhen` condition is a
constraint, or several that hold together (`{ "all": [...] }`); a run stops at the end of the first
period in which one condition holds.

There are no organization files: each suite states its organization, licence and provenance in full.
Run specs are files (`params/Name.run.json`, as AMP kept them; the Brookings run specs are there too)
or written inline in the suite. Run tests (`.test.json`) are not named by the suite; they belong to the
suite's tests.

## The mview metamodel

`packages/spec/src/mview/` (types, schema, checker). Every element has an optional `description`:
JSON has no comments, so that is where an mview documents itself.

```ts
const color = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const role = z.enum(['stage', 'aside']).optional();

const chartSeries = z.strictObject({
  ...measurementShape, // measure, agent, attribute, qualifier: as run specs and run tests
  label: z.string().optional(), // default: from the model's labels
  color: color.optional(),
});

/** A chart of measures (Ascape's ChartView): over the periods of a run, or as bars of the latest. */
const chartView = z.strictObject({
  kind: z.literal('chart'),
  description,
  type: z.enum(['timeSeries', 'bars']).optional(), // default timeSeries
  title: z.string(),
  series: z.array(chartSeries).min(1),
  role,
  yMin: finite.optional(),
  yMax: finite.optional(),
  yLabel: z.string().optional(),
});

const legendEntry = z.strictObject({
  color,
  label: z.string(),
  mark: z.enum(['cell', 'agent', 'link']).optional(),
});

/** The view of one of the model's spaces: changes the default view of it, or hides it. */
const spaceView = z.strictObject({
  kind: z.literal('space'),
  description,
  space: path, // `lattice`, or `city.grid` in a nested scape
  agent: id.optional(), // for a continuous space: the agent type drawn
  title: z.string().optional(), // default: the space's label
  role,
  hidden: z.boolean().optional(),
  legend: z.array(legendEntry).optional(),
  background: color.optional(),
  style: id.optional(), // for a lattice: which of its agents' styles to draw with (default: the first)
  occupantShape: z.enum(['circle', 'square']).optional(), // default: from the occupants' style
  occupantShift: z // for a lattice: each occupant drawn shifted along an axis by one of its attributes
    .strictObject({
      description,
      axis: z.enum(['x', 'y']),
      attribute: id, // a number on the occupants
      per: finite.positive(), // the value that shifts an occupant a whole cell
    })
    .optional(),
  occupantMark: z // for a lattice: a small block on each occupant while one of its attributes is true
    .strictObject({
      description,
      attribute: id, // true or false on the occupants
      color,
      side: z.enum(['left', 'right', 'top', 'bottom']), // where, inside the occupant's shape
    })
    .optional(),
});

/** A histogram of an attribute over the agents of a type, as of the latest period (Ascape's histogram chart). */
const histogramView = z.strictObject({
  kind: z.literal('histogram'),
  description,
  title: z.string(),
  agent: path, // an agent type of the root scape
  attribute: id, // a numeric attribute of it
  bins: z.number().int().min(1),
  min: finite, // values outside count in the first or last bin
  max: finite,
  color: color.optional(),
  role,
});

const view = z.discriminatedUnion('kind', [chartView, histogramView, spaceView]);

const periodView = z.strictObject({
  description,
  name: z.string(), // "year"
  plural: z.string().optional(),
  start: z.union([finite, z.strictObject({ parameter: path })]).optional(),
});

const ruleSwitch = z.strictObject({
  agent: path, // or the model's own ID, for the model's own rules
  enable: z.array(id).optional(), // rule acts, by ID
  disable: z.array(id).optional(),
});

/** A thing to try. */
const exploration = z.strictObject({
  description, // what to look for once it is applied
  title: z.string(),
  parameters: z.record(path, z.union([z.boolean(), finite, z.string()])).optional(),
  rules: z.array(ruleSwitch).optional(),
});

export const mviewSchema = z.strictObject({
  schemaVersion: z.literal(1),
  id, // what another mview `extends`
  label: z.string().optional(),
  description,
  summary: z.string().optional(), // one line for galleries; default: the description's first sentence
  views: z.record(id, view).optional(), // by ID, in order
  includeAutoChart: z.boolean().optional(), // default true: the default charts follow the views
  measures: z.array(measurementSchema).optional(), // recorded besides those charted
  period: periodView.optional(),
  periodsPerSecond: finite.positive().optional(), // how fast a tool runs the model to start with
  explorations: z.record(id, exploration).optional(), // things to try, by ID, in order
  fields: z.record(path, z.record(id, z.string().nullable())).optional(), // agent, attribute: label or null
});
```

A measurement may also say `where: { attribute, value }`: a measure of a numeric attribute over only the
agents whose state or boolean attribute has that value (the mean wealth of the cooperators), recorded as
`agent.attribute@where=value.mean` (not in ATest; Brookings' Demographic Prisoner's Dilemma records
wealth and age that way).

`where` may say `not: true`, to measure the agents whose attribute has any other value (the means over the
citizens who are not jailed).

A chart series may instead be a **formula** worked out from measurements as the run goes:
`{ "formula": { "ratio": [A, B] }, "label": "Quiescent ratio" }`, where A and B are measurements or
formulas, and the other forms are `{ "product": [A, B] }`, `{ "sum": [A, B] }`, `{ "scale": A, "by": 1000 }` and `{ "root": A }`, the square root (0 below 0), for the length of a mean of directions. A measurement's agent may be `.`, the root scape, for one of its attributes (a parameter, or a value the model's rules keep), such as the legitimacy a run changes as it goes; its series are named by the model's ID. A ratio is 0
where its divisor is 0. A formula is recorded as a series named `formula.<view ID>.<index>`. (Civil
Violence's Quiescent ratio and Tension, and its legitimacy scaled to chart beside the counts, are formulas
or measures this way; the gap listed in the roadmap for them is closed.)

A lattice may have several space views, each with the `style` it is drawn with (Norms shows its ring
by norm and by radius, which are two styles of the one kind of agent); that settles the first half of
question Q2 below.

A series' measure is `count`, `average`, `sum`, `minimum`, `maximum`, `variance`, `deviation` (standard
deviation) or `gini`. The last three are not in ATest: `variance` and `deviation` for Norms' sampling
radius, `gini` for Sugarscape's wealth (the Gini coefficient of a numeric attribute, recorded as
`agent.attribute.gini`).

What each part becomes in Studio, through `compileModel(model, { mview })`:

| mview              | engine model                                                                                                           | Studio                     |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------- | -------------------------- |
| chart views        | `views()`: time series or bars views                                                                                   | charts                     |
| `includeAutoChart` | after the views, the model's default charts (`autoCharts`), unless it is false                                         | charts                     |
| histogram views    | `views()`: histogram views of a distribution the interpreter collects (`histogram.<view ID>`)                          | histograms                 |
| space views        | the views the interpreter adds to each space: title, role, legend, background, occupant shape, shift and mark, or none | the stage and side views   |
| `measures`         | recorded series                                                                                                        | data, export               |
| `period`           | `period` (`startOf` for a start held by a parameter)                                                                   | the transport, chart axes  |
| `periodsPerSecond` | `iterationsPerSecond`, which a runner starts at                                                                        | the transport              |
| `explorations`     | `explorations`; agent and act IDs become scape and rule names                                                          | Things to try              |
| `fields`           | `fields`, flattened to attribute IDs                                                                                   | the inspector              |
| `summary`          | `summary`                                                                                                              | the Library, the workbench |

Everything an mview names is an element of the model by its ID, as a run spec names it: agent types,
attributes, spaces, rule acts, parameters (`maxVision`, `world.periodic`). So one mview serves every
model with the same agents, such as the steps of a book. An mview is checked against every model that
uses it (`checkMView`, run when the model is compiled), and a problem is reported against the mview's
file, naming the model: `sugarscape: views.means.series[1].attribute: ... (in model sugarscapeII2)`.

Colours stay where the mscape metamodel has them, in the agents' styles (MetaABM's styles); a space
view takes its colours from them. Legends are written in the mview.

Collections in an mview (`views`, `explorations`) are records keyed by ID, not arrays, as in the
mscape model, so that an overlay can add, replace or remove one element by its path.

## How a model gets its mview, and `extends`

1. An mscape model entry's `mview`, if it names one;
2. else the suite's `mview`;
3. else none: the model shows the default view of each space and no charts.

An mview may extend another: `"extends": "<mview id>"`, with `add`, `replace` and `remove` by path,
exactly as a model overlay (`packages/spec/src/metamodel/resolve.ts`, now generic over the kind of
file: `resolveOverlays(source, { bases }, kind)`, with `MODEL_OVERLAY` and `MVIEW_OVERLAY`). The
overlay's own fields are `id`, `label` and `description`; everything else is changed by path
(`views.population`, `explorations.shortSight`, `summary`). Chains may be as long as wanted. The bases
are the other mview files of the suite's folder, found by `id`. Model overlays likewise find their
bases among the folder's `.mscape.json` files, so the suite no longer lists them; the folder's model
files are read as bases only for a model file that is an overlay, since a folder may hold models
with the same ID (the three AMP Epidemics).

A suite names files; a file names other files' elements by ID. That keeps one rule for references.

## Loading and discovery

`models/catalog/suites.ts` finds the suite files with `import.meta.glob`, so no TypeScript lists the
suites:

- the suite files (`../{mscape,coded}/**/*.suite.json`) are read at once: they are small, and only
  their IDs are needed to list the loaders;
- the model, mview and run spec files, and the TypeScript modules (`../{mscape,coded}/**/*.ts`, not
  tests), are globbed lazily, so each is a dynamic import;
- `suiteLoaders[id]()` imports `load-suite.ts` on demand, which parses the suite file, loads the files
  it names, resolves the mviews and compiles the models. The interpreter is in that chunk, not in the
  one Studio starts with.

Bundle splitting per suite keeps working, and is finer: each model file and mview is a chunk of its
own (the Studio build has `SugarscapeII1.mscape-*.js`, `Sugarscape.mview-*.js`, ...), and Studio's
main chunk is the size it was (366 kB). `@metascape/models`' `catalog` (every suite, loaded) is built
with a top-level `await` over the loaders; only the tests and the manifest generator use it, never
Studio, which imports `@metascape/models/suites` (the loaders, and `modelsOf(suiteId)` for tests).

`import.meta.glob` is Vite's, which Vitest has too, and the models package typechecks with Vite's client
types for it. A script that reads the whole catalogue no longer runs under `tsx`:
`models/scripts/diff-modes.test.ts` runs under Vitest, when `DIFF_MODES` is set.

**Catalogue order** comes from the suite files: by suite ID. That groups each organization's suites
(`amp-…`, `ascape-…`, `brookings-…`, `metascape-…`), and puts each mscape suite just before its coded
twin (`brookings-life`, `brookings-life-coded`). The Library shows the models of the Introductory bundle
first (below). See question Q1.

**Bundles** (2026-12-15). A bundle, `models/bundles/Name.bundle.json`, names models chosen from
suites to be offered together, by suite ID and model name, and defines nothing itself; each model
stands in its own suite, with its own provenance. `Introductory.bundle.json` is the models to start
with. The manifest generator gives each bundle its model ids and fails on a suite or model the
catalogue does not have.

```json
{
  "schemaVersion": 1,
  "id": "introductory",
  "name": "Introductory",
  "models": [{ "suite": "brookings-life", "model": "Conway's Life: ConwayLife" }]
}
```

**Coded models that have an mscape version are not listed** (2026-11-21). The manifest generator
(`apps/studio/src/catalog/manifest.test.ts`) gives a model `replacedBy`, the id of the mscape model, when
its suite is the `-coded` twin of an mscape suite and its name without " (coded)" is the name of one of
that suite's models, or is that model's name and the label of one of its runs (the paper's runs and
figures, which are run specs of an mscape model, as `Civil Violence: Model I, Run 3` or
`Emergence of Classes: Figure 2`). The Library, its search and the command palette list only models
without one, and a suite with none is not listed; the address of a replaced model still opens it, and
its menu lists it among the models of its suite. A coded suite that is only partly converted
(Sugarscape from II-4 and the chapters after II, the introductory Boids) lists what is
left. System dynamics (SIR) and the Anasazi models have no mscape version and stay listed.

## Where TypeScript remains

- **Coded models' code**: parameters, build code and, until each is converted to an mscape model,
  presentation (views, period, things to try, fields). A coded suite uses the same suite file: each
  entry names the model file (`GasII1.coded.json`, the model's ID, name and description, as at the
  head of an `.mscape.json`) and the module that exports its code (`chapter-2.ts#gasII1`, the
  engine's `ModelCode`), and gives provenance and tags, as an mscape suite's entries do. The coded
  suites have no `index.ts`. Recorded in `docs/roadmap.md`.
- **Method implementations**, in the methods folders `models/methods/<org>/<suite>/`, which mirror
  the suite folders; a method act is implemented by the export of its name (R21, `docs/methods.md`).
  The suite file names no method code.
- **Tests** (`mscape.test.ts` and the like).
- **The loader** (`models/catalog`: discovery, loading, `fromMscape`) and the catalogue's own tests.
- **Studio's own choices**: which models it introduces first, how it names a source on a card.

No mscape suite folder has a `.ts` file other than tests.

## The example: Brookings Sugarscape (mscape)

`index.ts` and `models.ts` are gone. The models' labels are now their catalogue names
(`"label": "Sugarscape II-1: Immediate growback"`), so addresses in Studio are unchanged. The suite:

```json
{
  "schemaVersion": 2,
  "id": "brookings-sugarscape",
  "name": "Sugarscape",
  "description": "Sugarscape as Ascape has it: foraging and growback (II-1 to II-3), written as mscape models.",
  "organization": "Brookings Institution",
  "collection": "Brookings Institution models (from Ascape)",
  "license": "EPL-2.0 AND BSD-3-Clause",
  "tags": ["resources", "economics", "demography"],
  "path": "book",
  "provenance": {
    "authors": "Joshua M. Epstein and Robert Axtell",
    "references": [
      {
        "citation": "Epstein, J. M., & Axtell, R. (1996). Growing Artificial Societies: ...",
        "role": "defines"
      }
    ],
    "note": "Written in mscape models and run by the interpreter; see the coded port beside it."
  },
  "mview": "Sugarscape.mview.json",
  "models": [
    {
      "file": "SugarscapeII1.mscape.json",
      "provenance": {
        "lineage": [
          {
            "platform": "Ascape 5.6.1",
            "by": "Miles Parker",
            "source": "edu.brook.sugarscape.GAS_II_1",
            "copyright": "Copyright 1998-2007 The Brookings Institution, with revisions by Metascape LLC, and others."
          }
        ]
      }
    },
    {
      "file": "SugarscapeII2.mscape.json",
      "provenance": {
        "lineage": [{ "platform": "Ascape 5.6.1", "source": "edu.brook.sugarscape.GAS_II_2" }]
      }
    },
    {
      "file": "SugarscapeII3.mscape.json",
      "mview": "SugarscapeII3.mview.json",
      "provenance": {
        "lineage": [{ "platform": "Ascape 5.6.1", "source": "edu.brook.sugarscape.GAS_II_3" }],
        "note": "Written in mscape models ... Same rules as GAS_II_2; the legacy class only adds the population chart."
      }
    }
  ]
}
```

The suite's mview, `Sugarscape.mview.json`: the charts `models.ts` gave as a curation, and a legend
for the lattice (the coded port's; the colours are those the styles draw):

```json
{
  "schemaVersion": 1,
  "id": "sugarscape",
  "label": "Sugarscape",
  "description": "How the first Sugarscape models are shown, as the coded ports show them: ...",
  "views": {
    "lattice": {
      "kind": "space",
      "description": "The lattice from above. The colours come from the styles of the model: ...",
      "space": "lattice",
      "legend": [
        { "color": "#ff0000", "label": "Agent", "mark": "agent" },
        { "color": "#ffff00", "label": "Most sugar" },
        { "color": "#808000", "label": "Some sugar" },
        { "color": "#000000", "label": "No sugar" }
      ]
    },
    "population": {
      "kind": "chart",
      "description": "How many agents are alive.",
      "title": "Population",
      "series": [{ "measure": "count", "agent": "sugarAgent", "label": "Population" }]
    },
    "means": {
      "kind": "chart",
      "description": "The means of the agents' sugar and of the traits they are born with: ...",
      "title": "Mean sugar, vision and metabolism",
      "series": [
        { "measure": "average", "agent": "sugarAgent", "attribute": "sugar", "label": "Sugar" },
        { "measure": "average", "agent": "sugarAgent", "attribute": "vision", "label": "Vision" },
        {
          "measure": "average",
          "agent": "sugarAgent",
          "attribute": "sugarMetabolism",
          "label": "Sugar metabolism"
        }
      ]
    }
  }
}
```

II-3's mview extends it, as the model II-3 extends II-2, and adds two things to try that move the
carrying capacity, the point of II-3 in the book:

```json
{
  "schemaVersion": 1,
  "id": "sugarscapeII3",
  "extends": "sugarscape",
  "label": "Sugarscape II-3",
  "description": "As the other models of the suite, with things to try that move the carrying capacity: ...",
  "add": {
    "explorations": {
      "shortSight": {
        "description": "Every agent sees only one cell. Watch the population settle lower than before: agents that cannot see far find less sugar.",
        "title": "Short-sighted agents",
        "parameters": { "maxVision": 1 }
      },
      "thrifty": {
        "description": "Agents burn at most two sugar a period. Watch the population settle higher: the same sugar keeps more of them alive.",
        "title": "Agents that burn less sugar",
        "parameters": { "maxSugarMetabolism": 2 }
      }
    }
  }
}
```

So the chains are: models II-1 ← II-2 ← II-3, and mviews `sugarscape` ← `sugarscapeII3`. The
`mscape.test.ts` of the suite loads it through its suite file, and checks that II-3 shows the same
views as II-2 plus its own things to try, and that those do what they say (over three seeds at period
150 the population is about 250; about 205 when agents see one cell; about 375 when they burn at
most two).

Two things a user sees change: the lattice now has the coded port's legend, and II-3 has things to
try. Charts, titles and the order of views are as before.

## Naming questions

The owner asked for names to be proposed, not settled. Each is used provisionally in the code.

- **N1. The mview's top type.** Proposed: `MView` in code (`mviewSchema`, `parseMView`, `checkMView`,
  `resolveMView`), "mview" in prose and file names. Alternatives: `ModelView`, `Presentation`.
  `View` alone would clash with its own parts and with Ascape's views.
- **N2. The mview's parts.** Proposed: `views`, each a `ChartView` (Ascape's name) or a `SpaceView`.
  In Ascape the lattice view was `Overhead2DView`; `SpaceView` is proposed because in mscape a view
  draws a space (lattice, continuous space, network), and spaces are their own elements. Alternatives:
  `ScapeView`, `OverheadView`. Charts and space views are in one ordered list, as in Ascape, where a
  ChartView is a view like any other.
- **N3. The engine's `ViewSpec`.** Proposed: unchanged. It is what a model asks a front end to draw,
  with functions for colours, and what an mview's views compile to. Alternative: rename it
  `ViewDescriptor` to keep "spec" for run specs.
- **N4. Things to try.** Proposed: `explorations` in the mview, as in the engine; Studio's copy says
  "Things to try". Alternative: `tryThis`, `experiments` (but AMP's "experiments" are runs).
- **N5. The loaded suite.** `@metascape/spec`'s `Suite` is the file's type. The catalogue's
  `ModelFamily` (a suite with its models compiled) needs a name: proposed `Suite` as well, as spec and
  engine both have `Model`, aliased where both are imported. Alternatives: `LoadedSuite`,
  `CatalogSuite`, and `SuiteFile` for the spec's.
- **N6. Licence field.** Proposed: `license`, the key SPDX, npm and `package.json` use, holding an SPDX
  expression. Alternative: `licence` (the spelling of the prose).
- **N7. Organization and collection.** Proposed: both. `organization` is who published the models
  ("Brookings Institution"), and Studio's card label can come from it instead of being worked out from
  the collection; `collection` is the shelf of the catalogue ("Brookings Institution models (from
  Ascape)"). Alternative: `organization` only, the shelf derived from it.

## Other questions for the owner

- **Q1. Catalogue order.** Proposed: by suite ID (above). Today the order is by hand: Metascape's
  first, then Brookings roughly as published (Sugarscape, Anasazi, Civil Violence, ...), Ascape, AMP.
  To keep a hand order without a list in TypeScript, a suite would need an `order` number, which is
  awkward for suites offered by others.
- **Q2. Colours.** Kept in the models' styles (MetaABM's place for them), so an mview cannot recolour
  a space, and a legend repeats colours a style computes. Later, a space view could name which of an
  agent's styles to draw with (`style`), and a legend could be derived from a style's constant colours.
- **Q3. Coded models' text.** As for mscape models, a coded model's name and description are in its
  model file (`Name.coded.json`) and its provenance in the suite file: the suite's, then the entry's,
  field by field. Its module gives only code.
- **Q4. Summary in a shared mview.** As decided, the summary is in the mview; a suite whose models
  need different summaries gives them per-model mviews that extend the suite's.
- **Q5. Not designed yet**: histograms (the mscape metamodel gathers no distributions), choosing a
  style for a space view, parameter groups (the engine's `group`; today a space's parameters are
  grouped under its label).
- **Q6. Run tests.** Left out of the suite (they are tests). Should a suite name its `.test.json` run
  tests, so that Studio could show and run them?

## How the conversion was checked

Before and after, every model of the catalogue was built and its name, description, summary, tags,
provenance, period, things to try, inspector fields, parameters, runs, stop conditions, views (with
their legends and series) and recorded series compared: the 141 are the same, in the same order
within their suites, except the wording of one description ("a wrapped regional map" is now "a
periodic regional map"). Studio's manifest is the same but for the order of suites and the renamed
keys (`suites`, `suiteId`), and its card pictures are unchanged. Model notes that said "the coded
family" now say "the coded suite".

What changed besides: the mscape models' labels are their catalogue names and the AMP models carry
their catalogue descriptions; the Big ABCDEF Diffusion models are overlays of the ABCDEF model
(their own files) rather than copies made in TypeScript; and the run spec labels are in the AMP run
spec files.

Which parameters apply at once is not in the mview: Studio works it out from the acts that read
each one (`iterationParameters` in `packages/spec/src/metamodel/phases.ts`). A parameter that a
rule, schedule, watch, derive or style reads applies at once; one that only the build and
initialize acts read, or that gives the model its shape (a size, how many agents a create makes,
a count the model keeps), applies at the next restart.
