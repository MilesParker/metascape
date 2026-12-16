# Traffic (Ascape example, mscape)

Miles Parker's Traffic model (2002) as Ascape's example has it, written as an mscape model from the coded
port in `models/coded/ascape/traffic/` (suite `ascape-traffic-coded`). Cars on a road of 80 tiles and 6
lanes, whose ends join up, speed up, slow down and change lanes; rolling backups emerge. Cars fill 45% of
the tiles (216), each on a random free tile, all defectors by default (`portionCooperator` is 0).

- A car has a `location` inside its tile, 0 to `tileLength` (160, the legacy `Car.movement`'s number). Each
  period it brakes if a car is ahead within its safe distance, else speeds up to its desired speed; its
  location grows by its speed, and at `tileLength` it steps to the next tile if that is free (location back
  to 0), else it waits at `tileLength`.
- Then it changes lanes by its behavior. A cooperator held up moves left if the left lane is open; one not
  held up but followed moves right if the right lane is open. A defector held up tosses a coin for which
  side to try first and moves to the other side if the first is shut.
- The four tests the rules ask are derived attributes of a car, worked out when read: `carAhead`,
  `carBehind`, `leftOpen` and `rightOpen`. Each search is a select over the cars of the highway within the
  distance (`withinExtents`), counting tiles ahead or behind by column arithmetic (the lanes are reached by
  number, so they do not join), that keeps the farthest car in range (`maximize`) and then compares
  locations, as the legacy test does. `leftOpen` is the tile beside being free and no car ahead or behind
  in that lane.
- The road is periodic: a car that leaves the last column comes in at the first.
- Each car runs Movement then Lane Changing before the next car runs, in random order each period, as
  Ascape's scape does (`execution.order: agent`).
- The charts are the legacy ones: average speed and average frustration (desired speed less speed).
- In the Helicopter View a car is a square about 0.8 of a tile long, shorter than the legacy's tile-long
  bar, by the owner's choice. It is drawn shifted along its tile by `location` / 160 of a tile, so toward
  the end of its tile it runs into the next, as the legacy view draws it (an mview `occupantShift`). Each
  car has its own random colour, with a red block at its back while it brakes (an mview `occupantMark` of
  the derived attribute `braking`).

## Kept oddities

These are the legacy model's, kept as the coded port keeps them.

- **The car ahead is the farthest in range, not the nearest.** The legacy search loops over the tiles in
  range and keeps the last car it finds, then tests the gap from the two cars' locations within their tiles
  against the safe distance. Its loop always ends with the tiles searched at the floor of the distance,
  so the test reads `"Tiles searched"` as that floor.
- **`carBehind` uses the same formula as `carAhead`**, unmirrored, over twice the safe distance.
- **A blocked car waits at `tileLength`** with its speed unchanged; when it advances, what is past
  `tileLength` is lost.
- **A defector's second-choice lane** is only checked for being open, not for a car ahead.
- Starting speed is the desired speed.

## Departures from the coded model

- **The coin is tossed by every car**, at the start of Lane Changing, not only by a defector held up. A
  move is decided once, after every act that leads to it, so the moves to the left and to the right are
  each one `or` of the branches that reach them; an `or` placed after a coin tossed only on the defector's
  branch would never move a cooperator. Only the random numbers differ.
- **The drawing divides the location by 160, the tile length, not by the legacy's 120.** With 120 a car
  near the end of its tile was drawn up to a third of a tile into the next, and when it moved on to that
  tile at location 0 it was drawn jumping backward: on most tile changes (79% over 50 periods). With 160
  a car is never drawn moving backward. The 160 is written in the mview, which cannot name a parameter,
  so the drawing does not follow a changed `tileLength`.
- **Drawing.** The legacy view's overhang on the last column is lost; here it is drawn at the first
  column, as the road is periodic. A braking car has one red block at the middle of its back rather than
  the legacy's two small marks at its back corners, and lane markings are not drawn.
- **The extra search for a car ahead after `isOpen`** in the legacy lane change is dropped: `isOpen`
  already searches it.
- **The road's length and lanes and `tileLength` are parameters** (80, 6 and 160).
- **`trafficDensity` starts at 0.45**, by the owner's choice; the legacy default is 0.5. 0.45 is near where
  jams begin: over 16 seeds, traffic at 0.4 keeps an average speed of 70 for 1000 periods, while at 0.45
  most runs jam sooner or later (38 on average at period 1000). The mview runs the
  model at 80 periods a second to start with.
- **Moving within a tile caps the location** at `tileLength` with a `min`, rather than a branch, which
  gives the same location.
- Random numbers are drawn in other places and orders, so only distributions agree: `mscape.test.ts` compares
  the average speed and frustration with the port's over 40 seeds, at periods 5, 20 and 100, at the legacy
  density of 0.5 with no cooperators, half and all, and in heavy traffic (density 0.8), and checks the four derived tests against
  the legacy logic worked by hand for every car.
