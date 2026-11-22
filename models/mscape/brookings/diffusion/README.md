# Diffusion (mscape)

The AB, ABC and ABCDEF Diffusion models as mscape models (`ABDiffusion.mscape.json`,
`ABCDiffusion.mscape.json`, `ABCDEFDiffusion.mscape.json`), with the big ABCDEF model and its
black-and-white version as overlays of the ABCDEF model that change only its defaults
(`BigABCDEFDiffusion.mscape.json`, `BigABCDEFDiffusionBW.mscape.json`). Each model's chart is in its
mview; the ABC and ABCDEF mviews extend the AB one with a line for each further action. The coded ports are in
`brookings-diffusion-coded`; `mscape.test.ts` compares each with its port.

The ABC and ABCDEF models keep the payoffs, weights and neighbour counts of their actions, and the
colours the actions are drawn in, as vectors with an item for each action (A first), as the legacy arrays
are; see `docs/mscape-pilot/arrays.md`. The AB model, with two actions, still has an attribute for each.
The payoff matrix is three vector parameters, `matrixH`, `matrixM` and `matrixL`, with an item for each action,
which Studio shows as a table; the legacy model has a static for each (`matrixHA` to `matrixLF`).
