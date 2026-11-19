# Diffusion (mscape)

The AB, ABC and ABCDEF Diffusion models as mscape models (`ABDiffusion.mscape.json`,
`ABCDiffusion.mscape.json`, `ABCDEFDiffusion.mscape.json`), with the big ABCDEF model and its
black-and-white version as overlays of the ABCDEF model that change only its defaults
(`BigABCDEFDiffusion.mscape.json`, `BigABCDEFDiffusionBW.mscape.json`). Each model's chart is in its
mview; the ABC and ABCDEF mviews extend the AB one with a line for each further action. The coded ports are in
`brookings-diffusion-coded`; `mscape.test.ts` compares each with its port.
