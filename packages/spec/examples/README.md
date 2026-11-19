# AMP example models

The `.metaabm` files here and in `models/legacy` are models of the Eclipse Agent Modeling Platform (AMP), copied unchanged
from the AMP repository (https://github.com/MilesParker/amp, commit 7b675a9e, 2013-01-28), where
they were made available under the Eclipse Public License. They are distributed under EPL-2.0
(see `NOTICE` at the root of this repository). Their names are the original names.

- The Escape examples (the twelve examples of the AMP project and their run files) are in `models/legacy/amp/`; see `models/legacy/README.md`.
- `parameters/`: the files of `org.eclipse.amp.amf/tests/org.eclipse.amp.amf.parameters.test`,
  which test the translation of `.apar` files.
- `tests/`: the models of `org.eclipse.amp.amf/tests/org.eclipse.amp.amf.gen.test`, which test the
  translation (`TestBasics`, `TestMovement` and `TestSpatial`).
- `sd/SIR.metaabm`: from `org.eclipse.amp.amf/examples/org.eclipse.amp.amf.examples.sd`. It uses the
  system dynamics extension, which is not ported, so the translation reports it as unsupported.
