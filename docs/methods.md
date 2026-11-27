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

export const consumeFood = defineMethod((agent, scape, random) => {
  // ...
});
```

The export's name is the method act's name: its ID in the model, a plain identifier. Every export
of a methods file must be made with `defineMethod` or `defineValueMethod`; keep helpers and
constants unexported, or in another module. There is no list of methods to add it to: the catalogue finds the methods folders
when it is built.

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
  `agent.get(id)` reads an attribute, `agent.set(id, value)` changes one (and runs its watches,
  as a set act does), `agent.id` is its number in the run, and `agent.cell` is the grid cell it
  stands on, seen the same way, if there is one.
- `scape`: the scape the agent is in, with the same `get` and `set` for the scape's attributes
  (the model's parameters among them), and `scape.period`.
- `random`: the model's seeded stream: `unit()`, `int(min, max)` (both inclusive), `chance(p)` and
  `pick(items)`.

Attributes are named by their IDs in the model, so every model that shares a method must use the
same IDs for what it reads and sets. A method sees no other agents of its flow; it reaches another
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

export const consumeFood = defineMethod((agent) => {
  const habitat = agent.cell;
  if (!habitat) throw new Error('The bug stands on no habitat');
  const availability = habitat.get('foodAvailability') as number;
  const consumption = Math.min(availability, agent.get('maxConsumption') as number);
  agent.set('size', (agent.get('size') as number) + consumption);
  habitat.set('foodAvailability', availability - consumption);
});
```

The bug's method act `consumeFood` in `models/mscape/amp/stupid-model/StupidModel5.mscape.json`
holds no body, so it runs this, for each bug its rule `grow` selects. The bug reads its habitat
through `agent.cell` and changes the habitat's food. The tests in
`packages/spec/src/metamodel/escape-examples.test.ts` and `models/mscape/amp/amp.test.ts` run the
model and check that bugs grow by what they eat, and by no more than their maximum consumption.
StupidModel 5 is translated from its `.metaabm` original; the translation reads the suite's methods
folder and leaves out the Java of any method that has an implementation there (see
`models/legacy/README.md`).
