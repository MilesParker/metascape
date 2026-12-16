# Boids (mscape)

Craig Reynolds' boids: each bird steers by separation, alignment and cohesion with its neighbours, and the group flocks. Written afresh for Metascape as an mscape model, in the suite `Boids.suite.json`.

## Notes

- **Boids** says Reynolds' three rules with 2D vectors (`docs/boids-redesign.md`). A boid has the `heading` and
  `velocity` built in for an agent in a continuous space. It works in two phases, so that no boid sees another's
  new heading: a rule `steer` works out every boid's next heading and velocity from the others' old ones (in
  `nextHeading` and `nextVelocity`), and a rule `fly` then takes them and moves the boid along its own heading by
  its own velocity. Separation adds up pushes away from the boids closer than the minimum separation, each as
  strong as how far inside it the other is; alignment is the mean of how the neighbors' velocities differ from the
  boid's own; cohesion is the mean way to them (`displacement`, the shorter way round the plane). The boid turns
  toward the velocity it wants by at most the maximum turn (`turnToward`) and keeps its speed between the
  minimum and maximum. It is drawn as an arrow coloured by its heading (`shapeArrow`, `colorHue`). Polarization is
  the magnitude of the mean of `along(heading, 1)`; the nearest-neighbor distance is an attribute worked out when
  read.
