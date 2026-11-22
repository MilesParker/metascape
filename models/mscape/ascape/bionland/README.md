# Bionland (Ascape example models, mscape)

The steps of the Bionland tutorial, Steps A to M, P, Q, R, S and the full model, as mscape models written
from the coded ports in `models/coded/ascape/bionland/` (suite `ascape-bionland-coded`, which keeps
them all for reference). Each step is an overlay of the one before it,
so that each file shows what its step adds (`add`, `replace` and `remove`), as the tutorial's steps do:
A is a bare lattice with 100 bions; B walks them; C makes them three species; D gives them vision and has
them move away from the species that preys on them; E puts energy on the tiles, left by each species and
eaten by the others; F draws the bions as balls; G gives them stored energy, with fission and death; H has
them follow the gradients of tile energy; I charts their stored energy; J spreads the tile energy by
diffusion; K gives the diffusion a constant and an evaporation rate; L is a von Neumann lattice; M is Moore
again; P is a ring of 190 sites; the full model is the ring with the rules rewritten and tuned. Each step
has an mview that is an overlay of the one before it too (the legend, the shape of a bion, the chart).
`mscape.test.ts` compares every step with its port over 20 seeds: the number of bions of each species, the
energy they store and the energy on the tiles, at periods 10 and 50, and 150 from Step E.

Step Q is not an overlay: it is a model of its own, in a continuous 600 x 600 plane (periodic, with a
parameter to turn that off). Each of the three species is an agent type, as in the lattice steps, and each bion chases
the nearest bion of the species it preys on and flees the nearest of the species that preys on it, each a
move of its own speed (`velocity`, drawn from a range when it is made) along the way to or from the
one it found within its vision. A move toward goes the speed and no further than the other bion; a move
away goes the speed along the plain direction between them, as Ascape's `moveAway` does, and not the
shorter way round the edge, which is what the coded port does too. The searches leave out any bion
standing exactly where the searcher does, as Ascape's do. The chart is the mean distance to the nearest bion of
the species chased, a derived attribute of each bion worked out when it is read, and `mscape.test.ts`
compares it with the coded port's over 30 seeds at periods 1 to 150.

Steps R and S are models of their own too, on a graph of 50 nodes that the 15 bions stand on, one to a node
(the space `graph` is a network with a size, which makes its nodes itself as a grid makes its cells; the
node is the agent type `node`). A bion chases the nearest bion of the species it preys on, and flees the
nearest of the species that preys on it, within its vision in links: a move along one link, breadth-first
toward or away as Ascape's graph does, if that node is free. Step R's links are made at the start, a node
linking to each other with the probability of building a link (one way, unless Directed graph is off), and
each node now and then, with the probability of changing neighbors, drops the links it makes (not those made
to it) and builds them again. Step S's graph is a ring of two-way links, the nodes put in a random order by a
number each draws, with a few more links one way, each node with the random edge ratio as its chance of one
more, to a node it is not yet linked to. Both chart the mean number of links to the nearest prey and the
number of links, and `mscape.test.ts` compares both with the coded ports' over 40 seeds at periods 1 to 120.
A node never links to itself (the engine does not make such a link), so the nodes a node is offered to link to need not leave it out, as the legacy draws for it too and then does not link.

The three data runs of the legacy launchers are run specs (`params/`): Data Run N and Data Run O are Step M
on 10 x 10 lattices that stop at period 2000 and 500, and Data Run (Full Model) is the full model stopping
at period 50. The launchers' console output, data files and sweep of the diffusion constant are not carried
(use a sweep in a run spec).

- A species is an agent type of its own (`red`, `orange`, `blue`), with the same acts and its own prey and
  predator: the red bions eat what the orange ones leave, the orange ones what the blue ones leave and
  the blue ones what the red ones leave, and each flees the species before it in that order.
- The lattice is the space `territory`, whose cells are agents (`tile`) that hold the three energies;
  its width and height are parameters (`territory.width`), where the coded models fix them. The ring is
  a lattice one site high.
- Moving toward or away from the nearest bion or the tile with most energy is a select with `nearest` or
  `maximize`, `within` the bion's vision, and `toward` or `away`, then a move: the step is Ascape's
  `findCellToward` and `findCellAway` on a torus, which the engine's lattices now follow
  (`docs/metamodel-review.md`, "toward and away"). The rules a species follows are listed in the order the
  legacy lists give them (`execution.rules`), and each species runs its rules agent by agent.
- Consuming and leaving energy select the tile underfoot (`here`).
- Diffusion is the `diffuse` act of the tile, for each energy; Step K's has the constant and the
  rate as parameters.

## Departures from the legacy models

- **Vision in Steps G to M and P is fixed at 8**, as in the legacy steps (the vision parameters are
  listed and say they have no effect there). Steps D to F and the full model draw it from the range.
- Searches are not capped at the reach of Ascape's table of neighbour ranks (the distance sqrt(61)), and
  a vision is read as `within`, a distance at most the vision, where the legacy search on a 2D lattice
  takes those strictly nearer. With the vision at 8 the difference is slight, and the runs agree
  with the coded ones.
- The vision of a child of the full model is drawn when it is born, as the legacy `child.initialize()` does;
  in the other steps it is 8.
- Ball images, 15 px cells, the energy rings of Step M, the slider customizers and the scrolling
  one-dimensional view are not carried (the map is a space view, with the bions as circles or squares).
- Steps E and F differ only in drawing, as in the legacy models; here F is the model of E with an mview that draws the
  bions as circles.
- Random numbers are drawn in other places and orders than in the coded port, so only distributions agree.
