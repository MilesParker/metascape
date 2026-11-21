# Sugarscape (mscape)

Sugarscape II-1, II-2 and II-3 (and II-5 to II-8, below) as mscape models (`SugarscapeII1.mscape.json`, `SugarscapeII2.mscape.json`,
`SugarscapeII3.mscape.json`) and run by the interpreter. II-1 is a whole model; II-2 is an overlay of it
(the growback rule differs) and II-3 an overlay of II-2, as the Java classes extended each other. The coded ports,
and the rest of the book, are in `brookings-sugarscape-coded`.

`Sugarscape.suite.json` is the suite: the catalogue names, provenance and which mview each model is shown
with. `Sugarscape.mview.json` is how II-1 and II-2 are shown (the lattice and its legend, the population and
the agents' mean traits); `SugarscapeII3.mview.json` extends it with things to try that move the carrying
capacity. See `docs/suites-and-mviews.md`.

They keep the coded ports' rules (movement to the best cell in line of sight, free or not, and only if
that cell is free), not the numbers or the random draw order; `mscape.test.ts` compares each with its
port statistically. What it took, and what the mscape metamodel lacks for the rest of the suite, is in
`docs/mscape-pilot/sugarscape.md`.

## Chapter II, continued

II-5 (neighbour networks), II-6 (migration from a corner), II-7 (seasons) and II-8 (pollution) are overlays of
II-2 (`SugarscapeII5.mscape.json` ... `SugarscapeII8.mscape.json`), as `GAS_II_5` to `GAS_II_8` extend `GAS_II_2`
in the Java. `chapters.test.ts` compares each with its port.

- II-5 keeps the network in a space of its own (`neighbors`), whose links an agent drops and makes again
  after each turn; the number of links is the sum of a `links` attribute, so that it can be charted.
- II-6 places agents with a select of the 20 by 20 corner (two queries on the cell's coordinates, joined by an
  `all`); the run stops after 50 periods, which the suite's `runSpec` says.
- II-7's growback reads the period, the length of a season and the row of the cell; the winter rate and the
  length are live parameters.
- II-8's agents value a cell by its sugar over one plus its pollution (an evaluate on the candidate that the
  `maximize` takes the best of), and pollute as they harvest and metabolise; pollution diffuses as an mscape
  `diffuse` (Ascape's mean of the neighbours). The second view of the lattice is a style of the cells.

Still coded (`docs/roadmap.md`, the gaps list): II-4 and the sexual reproduction of III-2 and III-3 (a mate
chosen among the neighbours, offspring that inherit from two parents), III-6 (cultural tags), the Spice models
and chapter IV (trade).
