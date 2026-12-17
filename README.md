# Metascape

Agent-based modelling for the web: a typed, deterministic modelling engine, a strongly typed
mscape model, and React tooling for running and exploring models.

Metascape is the successor to [Ascape](https://github.com/MilesParker/ascape) and the
[Eclipse Agent Modeling Platform](https://github.com/MilesParker/amp). It is a new design in
TypeScript, not a port, and is not source-compatible with either.

**Status:** early but working end to end. Studio's Library lists 114 models: 81 written as
mscape models (data) and 33 still written in TypeScript. Among them are the Brookings Institution
models and the other examples from Ascape and Eclipse AMP, with their provenance. Open work is
listed in [docs/roadmap.md](docs/roadmap.md).

**Run it:** Studio is at [milesparker.github.io/metascape](https://milesparker.github.io/metascape/),
built from `main`. To run it locally, see [Development](#development).

## Packages

| Path              | Package             | Purpose                                                                               |
| ----------------- | ------------------- | ------------------------------------------------------------------------------------- |
| `packages/engine` | `@metascape/engine` | Headless engine: scapes and their spaces, rules, statistics, views, run control       |
| `models`          | `@metascape/models` | The model catalogue: 44 suites, 196 models (see below)                                |
| `packages/spec`   | `@metascape/spec`   | Models as data: the mscape metamodel taken from MetaABM, checker and interpreter      |
| `packages/react`  | `@metascape/react`  | Views, charts, run controls, rule and chart editing, a model runner                   |
| `apps/studio`     | `@metascape/studio` | Browser app: a Library to find models and a Workbench to run, inspect and change them |

## The model catalogue

Models are grouped in suites: a published model with its variants, a tutorial's steps or a book's
chapters. Each suite is a folder with a suite file (`Name.suite.json`) that says what the models
are, who made them and under what licence, and how each is presented (`Name.mview.json`); see
[docs/suites-and-mviews.md](docs/suites-and-mviews.md). Suites are in
`models/mscape/<organization>/<suite>/` when their models are mscape models (files named
`Name.mscape.json`, instances of the mscape metamodel in `packages/spec`) and in
`models/coded/<organization>/<suite>/` when they are written in TypeScript. A suite is one or the
other; where a coded port is kept beside an mscape version of it, the coded suite has the same id
with `-coded` added and its models' names end in "(coded)". `models/catalog/` finds the suite
files and loads them.

| Collection                              | Directory                  | Suites | Models |
| --------------------------------------- | -------------------------- | ------ | ------ |
| Metascape examples, mscape              | `models/mscape/metascape/` | 5      | 5      |
| Brookings Institution models, mscape    | `models/mscape/brookings/` | 13     | 54     |
| Brookings Institution models, coded     | `models/coded/brookings/`  | 14     | 82     |
| Ascape example models, mscape           | `models/mscape/ascape/`    | 2      | 19     |
| Ascape example models, coded            | `models/coded/ascape/`     | 3      | 23     |
| Eclipse AMP example models, mscape      | `models/mscape/amp/`       | 6      | 12     |
| Eclipse AMP example models, coded (SIR) | `models/coded/amp/`        | 1      | 1      |

The Brookings collection includes Sugarscape (every chapter II to IV variant), Artificial
Anasazi with the Long House Valley data, Civil Violence (every paper run), Norms, Retirement,
Emergence of Classes, Emergence of Firms, the demographic and spatial Prisoner's Dilemmas,
Diffusion, Conway's Life and others.

The Metascape examples (Schelling segregation, Wolf Sheep Predation, an SIR epidemic on a
small-world network, Reynolds' Boids and Foragers) are models written afresh for Metascape, each a suite of
its own. The models Studio offers first are a bundle, `models/bundles/Introductory.bundle.json`,
which names models of any suite and defines none.

Norms, the Coordination Game, the demographic Prisoner's Dilemma, Civil Violence, Emergence of Classes and Sugarscape II-1 to II-3 and II-5 to II-8 are
written as mscape models as well; their coded versions stay for reference and speed, and Studio
does not list a coded model that has an mscape version (its address still opens it). What is
still only coded, and why, is in [docs/mscape-pilot/remaining-coded.md](docs/mscape-pilot/remaining-coded.md).

Ported models are faithful to the legacy code, including its quirks and bugs: each suite's
`README.md` lists every legacy class, how it was ported, and every kept bug or deviation. The
Eclipse AMP models are not ported by hand: each was translated from its original `.metaabm` file
into an mscape model, which is now the model of record, run by the interpreter. The one exception is SIR, which is written in
MetaABM's system dynamics extension and stays a code port until that extension is ported.
Each model carries its provenance (authors, publication, the legacy class it came from, and the
original copyright), which Studio shows in each model's About panel, linked from the title bar. See [NOTICE](NOTICE) and
[LICENSES](LICENSES) for the BSD terms of the Ascape-derived files.

## Changing a model while it runs

As in Ascape, a model's behaviour can be changed in Studio without code:

- **Parameters:** those a model declares `live` change while it runs (the engine's
  `RootScape.setParameter`); the rest collect into one "restart to apply" beside the play button.
- **Rules:** for each scape, switch rules on and off, reorder them, and choose the execution
  order (by agent or by rule) and the execution style (complete tour or repeated draw) with a
  number of agents per iteration. Changes apply at once.
- **Charts:** pick which recorded series each chart shows (measures by statistics), switch
  between time series and bars, and add or remove charts.

Rule and chart choices survive restarts of the model until reset. Studio puts the seed,
parameters, rules, chart choices and arrangement in the address, so a link reproduces a run. The engine side is in
`packages/engine/src/settings.ts` (`SettingsStore`, `readScapeSettings`, `applyScapeSettings`).

## A model in code

A model is a hierarchy of scapes under a root. `build` is given the root and adds to it a scape
with a lattice space and a prototype cell, then that scape's rules, statistic and views.

```ts
import {
  Array2DMoore,
  Cell,
  colors,
  defineModel,
  gridView,
  int,
  rgb,
  Scape,
  stat,
} from '@metascape/engine';

class LifeCell extends Cell {
  on = false;
  next = false;
}

export const life = defineModel({
  name: 'Life',
  parameters: { size: int(60, { min: 3, max: 400 }) },
  build(root) {
    const size = root.parameters.size;
    const cells = root.add(
      new Scape<LifeCell>({
        name: 'cells',
        space: new Array2DMoore<LifeCell>(),
        extent: [size, size],
        prototypeAgent: () => new LifeCell(),
      }),
    );
    cells.addInitialRule('seed', (cell) => (cell.on = cell.random.chance(0.3)));
    cells.addRule({
      name: 'life',
      randomExecution: false,
      execute(cell) {
        let live = 0;
        for (const neighbor of cell.neighbors) if (neighbor.on) live++;
        cell.next = live === 3 || (cell.on && live === 2);
      },
      update: (cell) => (cell.on = cell.next),
    });
    cells.addStatCollector(stat.count('live', (cell) => cell.on));
    cells.addView(
      gridView<LifeCell>({
        title: 'Cells',
        scape: cells,
        cellColor: (c) => (c.on ? colors.green : rgb(24, 28, 34)),
      }),
    );
  },
});
```

Changing `Array2DMoore` to `Array2DVonNeumann` changes the neighbourhood and nothing else. How the
engine realises the three abstractions of Ascape is set out in
[docs/architecture.md](docs/architecture.md).

The same model can be written purely as data, as an mscape model (the `@metascape/spec`
metamodel is taken from the MetaABM metamodel of Eclipse AMP); see `packages/spec/src/metamodel/examples/life.ts`.

## Principles

- **Deterministic.** A run is fully determined by its model, parameters and seed.
- **Strongly typed.** Models are checked by the compiler; models written as data are validated
  and type-checked when loaded, with errors that point at the exact place.
- **Headless first.** The engine has no UI dependencies and runs in Node, browsers and workers.

## Development

Requires Node 24 or later.

```bash
npm install
npm run dev     # start Studio
npm run check   # format check, lint, typecheck, tests, build
```

## License

[Eclipse Public License 2.0](LICENSE). See [NOTICE](NOTICE) for attribution.
