# Legacy models

The `.metaabm` files here are models of the Eclipse Agent Modeling Platform (AMP), copied unchanged
from the AMP repository (https://github.com/MilesParker/amp, commit 7b675a9e, 2013-01-28), where
they were made available under the Eclipse Public License. They are distributed under EPL-2.0
(see `NOTICE` at the root of this repository). Their names are the original names.

`amp/<suite>/` holds the twelve examples of `org.eclipse.amp.amf/examples/org.eclipse.amp.amf.examples.escape`
(Epidemic and its variants, Heatbugs, Markets, the Demographic Prisoner's Dilemma, StupidModel
1, 2, 3 and 5, and the Wiki example), by the suite of the catalogue each belongs to. The Escape copies
are the source of truth: the Ascape and Repast copies of the same examples differ a little and are not
used. `params/` and `tests/` beside them hold the examples' run files, `.apar` (run specs) and `.atest`
(run tests).

Beside each file is `Name.diagnostics.json`, the diagnostics of its translation (each with the XMI
path of the element concerned): everything the translation dropped, defaulted, moved or could not
translate. The mscape models translated from the files are in `models/mscape/amp/<suite>/`
(`Name.mscape.json`, with `Name.run.json` in `params/` and `Name.test.json` in `tests/`). Those are
the models of record (owner, 2026-11-19): they are edited like any other model, and the files here
are kept as the originals they came from. To add a newly imported example, run

```bash
npm run translate-examples
```

which writes the translation of any `.metaabm`, `.apar` or `.atest` file that has none yet, never
over one that exists, and rewrites the diagnostics. A method whose body is Java in the original is
ported by hand to a TypeScript function in `models/mscape/amp/<suite>/Name.methods.ts` (its
`methods` export), keyed by its agent and act; the suite names it, and the translation marks the
method as provided and holds no code for it. StupidModel 5's `ConsumeFood` is the one there is.
