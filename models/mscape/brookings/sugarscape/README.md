# Sugarscape (mscape)

Sugarscape II-1, II-2 and II-3 as mscape models (`SugarscapeII1.mscape.json`, `SugarscapeII2.mscape.json`,
`SugarscapeII3.mscape.json`, wired in by `models.ts`) and run by the interpreter. II-1 is a whole model;
II-2 is an overlay of it (the growback rule differs) and II-3 an overlay of II-2, as the Java classes
extended each other. The rest of the book is in the coded family, `brookings-sugarscape-coded`.

They keep the coded ports' rules (movement to the best cell in line of sight, free or not, and only if
that cell is free), not the numbers or the random draw order; `mscape.test.ts` compares each with its
port statistically. What it took, and what the mscape metamodel lacks for the rest of the family, is in
`docs/mscape-pilot/sugarscape.md`.
