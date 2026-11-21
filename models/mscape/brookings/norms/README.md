# Norms (mscape)

Epstein's "Learning to be thoughtless" as an mscape model (`Norms.mscape.json`, shown as `Norms.mview.json`
says), written from the coded port in `models/coded/brookings/norms/` (suite `brookings-norms-coded`).
`mscape.test.ts` compares the two over many seeds.

- The ring is a lattice one agent high, 191 wide, whose cells are the agents. The legacy number of
  agents is private; here it is the lattice's width (`ring.width`).
- Each agent samples the share holding norm 1 within its radius by counting the agents it meets, as a
  perform act (`sample`) that the update rule causes at its own radius and at one more, then again at
  the new radius.
- The second view of the ring, shaded by radius, is a space view with its own `style` (`radiusStyle`).
- The sampling radius chart has the variance and deviation of the radius, which are mview measures.
- Each agent acts once a period, in random order. The legacy model draws as many agents as there
  are, with replacement, so that some act twice and some not at all; the radii shrink a little faster
  in the first periods here, and the two agree once the model has settled.
