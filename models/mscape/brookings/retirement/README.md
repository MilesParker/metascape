# Retirement (mscape)

Axtell and Epstein's coordination in transient social networks as mscape models (`Population.mscape.json`
and two overlays of it, shown as `Retirement.mview.json` says), written from the coded port in
`models/coded/brookings/retirement/` (suite `brookings-retirement-coded`). `retirement.test.ts` compares
them with the port over 16 seeds. No method acts.

- The lattice is 100 people in each of 51 rows. A row is a cohort, and a person's age is its own
  attribute, 50 plus its row at the start. The legacy model keeps age by row, moving the row of the
  youngest age up one row each period; that ring is not kept, so in the view the ages move through the
  rows.
- A person's network is a select of people with `withinExtents` (every column, and the rows within a
  random age difference of 0 to 5) and `draw` (10 to 25 draws, with replacement), each draw linked in a
  network whose links may repeat (`multipleLinks`), so a person drawn twice counts twice. The lattice is
  periodic, so a newborn's network takes in the cohorts just younger than it, as the legacy rows do. That
  changes the result: over 24 seeds of the port the retired share of the eligible at period 60 is 0.86
  (deviation 0.18) with it, and 0.99 (0.003) with a plain age difference.
- Birth is a perform act (`beBorn`) that the initialize and the rebirth at 100 cause; an imitator counts
  its poll and sample afresh, then decides, in the order of the acts.
- Execution is by rule, as in the legacy model.
- Not carried: the legacy double rebirth at 100 (re-initialized with its row's age, still 100, and dead,
  then at 50 a period later), which gives the legacy model an extra row of the dead in its first 51
  periods; the errors for fractions that add up to more than 1 and for a maximum network size below the
  minimum; the bars of the retired by strategy and the histogram of their ages (an mview cannot count
  agents by two attributes, and a histogram has no where), for which the mview has the mean age of the
  retired.
- Coupled Populations changes only the name: the legacy coupling never runs. Small World Population's
  imitators poll the 24 people within two sites, as Ascape's small-world lattice of radius 2 with no
  random edges.
