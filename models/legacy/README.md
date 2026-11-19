# Legacy models

The `.metaabm` files here are models of the Eclipse Agent Modeling Platform (AMP), copied unchanged
from the AMP repository (https://github.com/MilesParker/amp, commit 7b675a9e, 2013-01-28), where
they were made available under the Eclipse Public License. They are distributed under EPL-2.0
(see `NOTICE` at the root of this repository). Their names are the original names.

`amp/<family>/` holds the twelve examples of `org.eclipse.amp.amf/examples/org.eclipse.amp.amf.examples.escape`
(Epidemic and its variants, Heatbugs, Markets, the Demographic Prisoner's Dilemma, StupidModel
1, 2, 3 and 5, and the Wiki example), by the family of the catalogue each belongs to. The Escape copies
are the source of truth: the Ascape and Repast copies of the same examples differ a little and are not
used. `params/` and `tests/` beside them hold the examples' run files, `.apar` (run specs) and `.atest`
(run tests).

Beside each file is `Name.diagnostics.json`, the diagnostics of its translation (each with the XMI
path of the element concerned): everything the translation dropped, defaulted, moved or could not
translate. The mscape models translated from the files are in `models/mscape/amp/<family>/`
(`Name.mscape.json`, with `Name.run.json` in `params/` and `Name.test.json` in `tests/`). The diagnostics
and the translations are generated; do not edit them. To translate again after changing the translation,
run

```bash
npm run translate-examples
```

`npm run translate-examples:check` (which the tests also do) fails if the committed files are out of
date. A method whose body is Java in the original is ported by hand to a TypeScript function in
`models/mscape/amp/<family>/Name.methods.ts`, keyed by its agent and act, and given to `compileModel`
as the method's implementation (`models/mscape/amp/methods.ts` lists them). The translation marks such
a method as provided and holds no code for it. StupidModel 5's `ConsumeFood` is the one there is.
