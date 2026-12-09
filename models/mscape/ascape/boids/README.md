# Boids (Ascape example, mscape)

Craig Reynolds' Boids (1987) as Ascape's example has it, written as an mscape model from the coded port in
`models/coded/ascape/boids/` (suite `ascape-boids-coded`). 25 red and 25 blue boids fly on a 50 by 50
plane whose edges join up. A boid steers by priority, each rule yielding once an earlier one has turned it:
avoid obstacles, avoid a team-mate too close, head for the centre of the flock if it is far, then match the
heading of the flock. Red boids only avoid obstacles, so with none they fly straight, as in the original.

- A boid has a `heading` (radians) and a `velocity`, built in for an agent in a continuous space, and each
  period moves that far along it with a `move` that names neither a destination nor a heading, as Ascape's
  `MomentumAgent` moves (`docs/boids-redesign.md`). The plane is periodic, so a boid that leaves one edge
  comes in at the other.
- The flocking rules sum over the team-mates in range: a `set` inside the selection adds each one's way
  (cohesion) or heading (alignment) to the boid's own sums, and the acts after the selection, which are
  listed after it, turn the boid. The way to a mate is the shorter way round the plane
  (`IEEEremainder` of the difference by the width). Alignment takes the angle of the sum of the mates' unit
  vectors, `atan2(sin sum, cos sum)`, and sets the heading half way to it.
- The boids run each rule in turn, boid by boid in random order, as the coded model's scape does
  (`execution.order: agent`), so a boid that has moved is where it is for the boids after it.
- Teams are one agent type with a `team`; the red boids skip the three flocking rules (a query at the start of
  each). The obstacles are another agent type.
- The charts are the coded port's: how well a team agrees on a heading (the magnitude of the mean of
  `along(heading, 1)` over the team, a formula that works out a 2D vector on each boid), and the mean distance
  to the nearest team-mate (an attribute worked out when read).

## Departures from the coded model

- **Obstacles are a parameter** (`numObstacles`, none to start with, as in the original), at random places.
  The original has you shift-click in the view; the coded port has `placeObstacle`.
- **`agentSize`** is not carried: it only sized the drawing.
- **Boids are drawn as arrows** along their heading (`shapeArrow`), in their team's colour; the obstacles are
  in a view of their own (a continuous space draws each agent type apart).
- Where a mate is exactly half the plane away along an axis, the shorter way round is a tie that Ascape
  and `IEEEremainder` may settle differently; it does not come up in a run.
- Random numbers are drawn in other places and orders, so only distributions agree: `mscape.test.ts` compares the
  heading agreement and the distance to the nearest mate of each team with the port's over 40 seeds, at periods
  20, 50 and 150, with no obstacles and with ten.
