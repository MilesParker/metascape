# Demographic Prisoner's Dilemma (Brookings, mscape)

Epstein's demographic Prisoner's Dilemma as mscape models, written from the coded ports in
`models/coded/brookings/prisoners-dilemma/` (suite `brookings-prisoners-dilemma-coded`). `PD2D` is
the model (`PD2D.mscape.json`); `PD2DSmallWorld`, `PD2DCellular` and `PD2DDemo` are overlays of it that
change what the legacy classes change (the lattice, and its size). `mscape.test.ts` compares each with
its port over many seeds.

- The lattice's width and height are attributes of the lattice (`environment.width`), where the
  coded models have `latticeWidth` and `latticeHeight`.
- The wealth and age of cooperators and of defectors, which the coded models record, are mview
  measures over only the players with a strategy (`where` in a measurement). `PD2DDemo` records only
  the wealth ones, as the legacy class does.
- The legacy "Die at death age" flag is never read, and is kept as a parameter that does nothing.
