# Sugarscape (mscape)

Sugarscape II-1, II-2 and II-3 as mscape models (`SugarscapeII1.mscape.json`, `SugarscapeII2.mscape.json`,
`SugarscapeII3.mscape.json`) and run by the interpreter. II-1 is a whole model; II-2 is an overlay of it
(the growback rule differs) and II-3 an overlay of II-2, as the Java classes extended each other. The rest
of the book is in the coded suite, `brookings-sugarscape-coded`.

`Sugarscape.suite.json` is the suite: the catalogue names, provenance and which mview each model is shown
with. `Sugarscape.mview.json` is how II-1 and II-2 are shown (the lattice and its legend, the population and
the agents' mean traits); `SugarscapeII3.mview.json` extends it with things to try that move the carrying
capacity. See `docs/suites-and-mviews.md`.

They keep the coded ports' rules (movement to the best cell in line of sight, free or not, and only if
that cell is free), not the numbers or the random draw order; `mscape.test.ts` compares each with its
port statistically. What it took, and what the mscape metamodel lacks for the rest of the suite, is in
`docs/mscape-pilot/sugarscape.md`.
