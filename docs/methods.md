# Adding a method to an mscape model

A suite can provide two kinds of method, both bundled, reviewed Metascape code in its methods
folder, added by pull request like any other code:

- A **value method** is a function. It is called where a library function is called, in an
  evaluate or a query, takes values and returns one. It sees no agent.
- A method act runs a **method implementation** where a flow reaches it. It sees one agent, its
  scape and the random stream, and changes attributes.

Neither is named by the model as code: a call names a value method by the function's name, and a
method act is implemented by the method of its own name. The decisions behind this are R21, D1 and
D2 in [`metamodel-review.md`](metamodel-review.md).

A model can reach only its own suite's files, named plainly in the suite's folder, and its own
suite's method implementations, by name. It can reach no other folder, code path or URL.

## When a method is warranted

Write a method only for behaviour the mscape metamodel cannot express: an iterative search (a
golden-section search for the best effort), a bargain repeated until a condition holds, a Turing
machine run to its halt, a draw of random size. Everything else in the model stays acts, so that it
can be read, edited and checked like the rest.

A method is never a workaround for a missing declarative feature. If what you need is a function
the core library lacks, or a kind of act or space the metamodel lacks, propose that instead (D4):
it then serves every model, not one. Keep each method to the one hard part. The more a method does,
the less of the model is the model.

## A value method or an act method

Prefer a value method wherever the hard part is a computation. The model's acts then still choose
the agents, read their attributes, and set what the call returns, so the flow can be read and
checked, and only the computation is code. A value method is what you need when the computation
takes values from more than one agent (a method act sees only its own): an employee weighing the
firms it might work in, two traders bargaining. It is pure, so a selection may call it for each of
its candidates, to choose the firm with the best utility.

Write an act method only when the hard part is changing an agent step by step in a way acts
cannot express, such as running a Turing machine on a beaver's tape (Busy Beavers' `runTrials`).

The Sugarscape trade models (IV-a to IV-i) are another case: the bargain between two traders,
repeated until their marginal rates of substitution cross, is a computation over both traders'
stocks and metabolisms, which is a value method's shape (`models/methods/brookings/sugarscape/trade.ts`).
It returns a vector, both traders' stocks after the bargain, the trades made and their log prices, and
the trade itself, who trades with whom and the `set`s of what each ends with, stays acts.

## Where the file goes

Method code goes in `models/methods/<org>/<suite>/`, the folder that mirrors the suite's folder:
the methods of the suite in `models/mscape/amp/stupid-model/` are in
`models/methods/amp/stupid-model/`. Name the file for what its methods are about. A methods folder
may have more than one file, but no two exports in it may share a name. Its tests go beside it, in
files ending `.test.ts`.

## How the export is named and typed

Each act method's implementation is a named export made with `defineMethod`, which gives it the
method API's types:

```ts
import { defineMethod } from '@metascape/spec';
import type * as StupidModel from './types.generated';

export const consumeFood = defineMethod<StupidModel.Bug>((agent, scape, random) => {
  // ...
});
```

The export's name is the method act's name: its ID in the model, a plain identifier. Every export
of a methods file must be made with `defineMethod` or `defineValueMethod`; keep helpers and
constants unexported, or in another module. There is no list of methods to add it to: the catalogue finds the methods folders
when it is built.

## Typed attributes (decided, owner, 2026-11-27)

A method implementation reads and sets attributes as typed properties, not by name:
`agent.size += consumption`, not `agent.set('size', ...)`. A wrong or renamed ID is then a compile
error in the method file, not a failure when the model runs.

- **Underneath, the run still reads and writes.** Each property is an accessor that goes through the
  run's `read` and `write`, so derived attributes are worked out, watches run, values are coerced to
  their type and reads are traced, as with `get` and `set`. The accessors are made once per agent
  type when the model is compiled, not per agent.
- **Types are generated from the resolved model.** Each suite has a generated file of its agent
  types' attributes and their types (a real or integer a number, a boolean a boolean, a symbol a
  string, a vector an array, a state the union of its option IDs), resolved so that what comes from
  a base model or a parent type is there. `defineMethod<Suite.Bug>` names the type.
- **They are kept current.** The generator runs from a script; Studio's dev save endpoint runs it
  after saving a model, and `npm run check` fails when a generated file is out of date. A rename in
  the editor is made in the method code too, when the files are saved, so the type check goes on
  passing; where it is not (a rename by hand), it breaks the type check where the method names the
  old ID, which replaces the editor's search of method code for quoted IDs.

**What was built (2026-11-27).**

- **Accessors.** `prepareViews` in `packages/spec/src/metamodel/method.ts` makes, once for each agent,
  scape and cell type when a model with methods is compiled, a class whose prototype has a getter and a
  setter for each attribute, going through `RunState.read` and `write`, and `id`, `period` (a scape)
  and `cell` (an agent standing on cells that are agents of the model). A method call makes one small
  sealed object per agent, so a property that is no attribute cannot be set in a method body. The
  generated execution calls the same runner, so both modes read and set the same way: the traces of the
  StupidModel and Busy Beavers models, three seeds each, are the same as before, in both. `get` and `set`
  are gone from the method API: nothing needed a name chosen at run time (Busy Beavers' lists of
  attribute IDs became plain statements).
- **Types.** `defineMethod<Agent, Scape>` takes the types, `MethodFunction<Agent, Scape>` is the
  function. `packages/spec/src/suite/method-types.ts` writes the text of a suite's file from its
  resolved models; `packages/spec/scripts/method-types.ts` finds the suites that have methods and
  writes `models/methods/<org>/<suite>/types.generated.ts`. A method imports it as a namespace and names
  a type: `import type * as StupidModel from './types.generated'`, `defineMethod<StupidModel.Bug>`. Each
  agent type is an interface named for its path in PascalCase (`region.farmer` is `RegionFarmer`); the
  root scape is `Scape`. A derived attribute is `readonly`; a vector is a `readonly` array, which is a
  value to replace, as the run has it. An agent type that stands on cells that are agents of the model
  has `readonly cell`, of the cell's type, and reading it where the agent stands on none is an error.
- **Where the models of a suite differ,** an agent type is one interface for the suite with every
  attribute any of its models gives it, as a property that is always there; its comment says `Only in`
  the models that have it, and a type the models give differently is the union (a state's options, a
  number and a vector). A method runs only in a model that has what it reads (its method act is there),
  so the suite's types need not say which; the cost is that a method run in a model without an
  attribute reads `undefined` instead of failing.
- **Kept current.** `npm run method-types` writes the files that are out of date; `npm run check` runs
  `npm run method-types:check` first and fails if one is; the dev save endpoint
  (`apps/studio/dev-save.ts`) writes them after it saves a model of a suite with methods. The files are
  not formatted or linted (`*.generated.ts`).
- **Rename.** The editor no longer searches method code for quoted IDs, and no longer refuses to
  rename a method act whose code exports its name. See "Renames follow into the code" below.

## Renames follow into the code (decided, owner, 2026-11-27)

A rename in the editor also renames the ID in the suite's method code, with no prompt.

- **What follows.** `renameElement` gives, besides the changed files, `codeRenames`: the changes of
  ID that the code of the suite's methods follows, in order: an attribute (the property of its agent
  type's generated interface, in every type that has it, subtypes included), an agent or scape type
  (the generated interface, and those of the types in it), and a method act (the export of its name).
  Elements the code cannot name (acts that are not method acts, options, spaces, a model's own ID) have
  none. The draft keeps them with each step, so undo before saving takes them back, and redo brings them
  again; after a save, undo takes the rename back in the code on the next save, as it does in the files.
- **Type-aware, at the save.** The dev save endpoint (`apps/studio/dev-save.ts`) gives the renames to
  `planMethodFiles` (`packages/spec/scripts/method-code.ts`), which makes each one with the TypeScript
  language service's rename locations of the property, interface or export, over the suite's methods
  folder and the project's modules as they are. A name that is only text (a string, a comment, a local
  variable of the same name) is not touched. It then makes the suite's types file again from the models
  as they will be saved and type checks the methods folder. All of it is done in memory before anything
  is written, and then the model files and the code are written all or none (each is written beside its
  target, and put in place when every one is; if one cannot be, those already placed are put back).
- **Refused, with a plain reason, and nothing written:** the methods would not type check after the
  rename; or the code uses a renamed attribute while a model of the suite still has the old ID that the
  rename does not reach (`The code of the suite's methods uses girth, but a model of the suite still has
size ... Rename it there too.`).
- **A built Studio cannot change code.** Download saves the model files and the toast says `Method code is
not renamed here.`; the Download button's tooltip says so while a draft has renames of code. The
  renames are in the result of `saveDraft` (`codeNotRenamed`).
- **Shown on StupidModel (2026-11-27):** with `npm run dev` running, the files of the editor's rename of
  `size` (to `girth`) and then of the method act `consumeFood` (to `eat`) were sent to the dev save
  endpoint as the draft sends them; `consume-food.ts` followed (`agent.girth += consumption`,
  `export const eat`), `types.generated.ts` was made again, and `npm run check` passed its generated-file
  check, formatting, lint and type check on the renamed files. Its tests did not: seventeen of them name
  the original IDs (`consumeFood`, `size`; the suite's methods-folder test, the AMP model test, the
  translation of StupidModel 5, and the new tests of this section), as tests of a model do. Every file was
  then put back (`git diff models/` is empty).

## Names a method's agent has itself (decided, owner, 2026-11-27)

A save whose models would make a suite's types impossible is refused: in a suite with methods an
attribute of an agent or scape cannot be named `id`, `cell` or `period`, which a method's agent and
scape have themselves. The dev save endpoint refuses it with `The models would have no types for the
suite's methods: bug.id: ...` and writes nothing, and the editor refuses such an ID when it is chosen,
in a rename and in an added attribute (whose ID is made from its label).

## Method bodies (decided, owner, 2026-11-27)

A method body held as text in a model stays as it is: JavaScript, checked by no types; setting a
property that is no attribute fails when it runs.

## How a value method is declared

A value method is a named export made with `defineValueMethod`, which declares its inputs, in the
order a call gives them, each with its type (`boolean`, `integer`, `real`, `numeric`, `symbol` or
`vector`), and the type of its result (`boolean`, `integer`, `real`, `symbol`, or a vector of one of
those, `real[]`). The function receives the inputs as an object, typed as declared:

```ts
import { defineValueMethod } from '@metascape/spec';

export const bestEffort = defineValueMethod(
  {
    label: 'Best effort',
    description:
      'The effort in [0, 1] with the highest utility in a firm, by golden-section search.',
    inputs: {
      theta: 'real',
      othersEffort: 'real',
      othersSize: 'integer',
      sigma: 'real',
      beta: 'real',
    },
    output: 'real',
  },
  ({ theta, othersEffort, othersSize, sigma, beta }) => {
    // ... the search ...
  },
);
```

A call names it as it names a library function:

```json
"theirEffort": {
  "kind": "evaluate",
  "selected": "best",
  "function": "bestEffort",
  "inputs": [
    { "attribute": "employee.theta", "selected": "choose" },
    { "attribute": "firm.effort" },
    { "attribute": "firm.size" },
    { "attribute": "sigma" },
    { "attribute": "beta" }
  ]
}
```

This is Emergence of Firms (`models/mscape/brookings/firms/`, methods in
`models/methods/brookings/firms/effort.ts`): the select `best` calls `bestEffort` for each firm it
weighs, reading the employee's preference (`selected: "choose"`) and the candidate firm's effort and
number of members, and maximizes the utility at that effort, another value method. The acts then
set the employee's effort to the best firm's `theirEffort` and move its link of employment there.

The checker types the call from the declaration: an unknown name, the wrong number of inputs, an
input of the wrong type, and a result used where its type does not fit are errors at the call, as
for a library function. A vector given for a single value is an error: a value method is not
applied to each item of a vector, as a library function is. A value method whose result is a
boolean may also be a query. A value method may not have the name of a library function (`max`,
`sum`): the checker says so at each call. A value method that no model of the suite calls gets a
warning.

A value method must be pure. It is given values only, so it cannot reach an agent; it must also draw
no random numbers, read no clock and keep nothing between calls. A selection calls it once for each
candidate, as often as it likes, and generated code relies on that. A result of the wrong type is an
error naming the method.

## How the act names it

It doesn't. The method act has the same ID as the export, and its place in the flow like any act:
`selected` says which agent it runs for, and `targets` what comes after it.

```json
"consumeFood": {
  "kind": "method",
  "label": "ConsumeFood",
  "selected": "grow"
}
```

Every model of the suite with a method act of that name runs the same implementation. A method act whose suite has no method
of its name, and which holds no body, is an error that names the act
(`agents.bug.acts.consumeFood`), and the model does not load. A method act that holds a body when
its suite has a method of its name is an error too. An export whose name is that of no method act
of any model in the suite gets a warning.

## What the implementation may see and change

An implementation receives three arguments, and nothing else (D1):

- `agent`: the agent the act's `selected` binds (by default the agent whose flow it is).
  `agent.size` reads an attribute and `agent.size = 3` changes one (and runs its watches, as a set
  act does), `agent.id` is its number in the run, and `agent.cell` is the grid cell it stands on,
  seen the same way, if its type stands on cells that are agents of the model.
- `scape`: the scape the agent is in, with its attributes (the model's parameters among them) as
  properties in the same way, and `scape.period`.
- `random`: the model's seeded stream: `unit()`, `int(min, max)` (both inclusive), `chance(p)` and
  `pick(items)`.

Attributes are named by their IDs in the model, so every model that shares a method must use the
same IDs for what it reads and sets; the type check of the methods says where one does not. A method sees no other agents of its flow; it reaches another
agent only through the agent's cell. Draw every random number from `random`, never from
`Math.random`, and read no clock, so that a run stays the same for the same seed. Keep no state of
your own between calls: what must last belongs in an attribute.

## How it is tested

A method comes with tests, as for any mscape model. When the model replaces a coded port, test the
two against each other over many seeds with `expectSameModels` from `models/catalog/compare.ts`,
comparing the statistics the charts show. The runs are not the same run, since the draws are made
in other orders, so the means and spreads are compared. Test the method alone where its result can
be worked out by hand.

## Review

A methods file is code, and is reviewed as code: open a pull request with the methods file, the
models that use it, and their tests. The reviewer checks that a method is warranted, that it keeps
to the method API, and that the models pass their tests.

## Worked example: StupidModel 5

In StupidModel 5 a bug eats what food its habitat has, up to its maximum consumption, and grows by
what it eats. In the original this was a method written in Java. It is now
`models/methods/amp/stupid-model/consume-food.ts`:

```ts
import { defineMethod } from '@metascape/spec';
import type * as StupidModel from './types.generated';

export const consumeFood = defineMethod<StupidModel.Bug>((agent) => {
  const habitat = agent.cell;
  const availability = habitat.foodAvailability;
  const consumption = Math.min(availability, agent.maxConsumption);
  agent.size += consumption;
  habitat.foodAvailability = availability - consumption;
});
```

The bug's method act `consumeFood` in `models/mscape/amp/stupid-model/StupidModel5.mscape.json`
holds no body, so it runs this, for each bug its rule `grow` selects. The bug reads its habitat
through `agent.cell`, typed by the suite's generated types, and changes the habitat's food. The tests in
`packages/spec/src/metamodel/escape-examples.test.ts` and `models/mscape/amp/amp.test.ts` run the
model and check that bugs grow by what they eat, and by no more than their maximum consumption.
StupidModel 5 is translated from its `.metaabm` original; the translation reads the suite's methods
folder and leaves out the Java of any method that has an implementation there (see
`models/legacy/README.md`).
