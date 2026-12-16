# Boids redesign

The introductory Boids should read as Reynolds' three rules. It has 100 acts. Most of them work around what the metamodel cannot say:

- 40 acts are x/y pairs.
- 5 `IEEEremainder` acts wrap distances and angles across the torus by hand.
- 3 `atan2` acts work out the heading again in three places.
- 13 style acts build a colour from cosines.
- Numbers with meaning are written out as bare numbers: 0.4 of the maximum speed, 0.5 of it to start, and 0.45 in the colour.

Decided 2026-12-09: the redesign may add to the metamodel where the model cannot say something plainly.

Built 2026-12-09, as below. What had to be decided while building is under "Decided while building".

## Additions to the metamodel

### 1. Heading and velocity on agents in a continuous space

An agent in a continuous space has a `heading` (radians) and a `velocity` (distance per period), built in as its location is. These are the names of Ascape's `MomentumAgent`. Ascape's `velocity` is a speed, not a vector (decided 2026-12-09: keep the name). Either can be set, derived and read like any attribute.

- A `move` with neither a destination nor a heading moves the agent along its own heading by its own velocity, as Ascape's `MomentumAgent.movement`.
- Both Boids then lose their own heading attributes:
  - introductory: `vx`, `vy`, `unitX` and `unitY`;
  - Ascape: `heading` and `velocity`.

### 2. A vector value

A value can be a two-dimensional vector, written in models as a pair. New functions:

- `vector2D(x, y)` (built under this name: see "Decided while building");
- `vectorX` and `vectorY`;
- `add`, `sub` and `mul` (by a number), extended to vectors, and `neg`;
- `magnitude` (built under this name, for `length`);
- `angle` (the heading a vector points along);
- `along(heading, length)`, a vector pointing along a heading;
- `displacement`: from the agent to a selected one, the shorter way round on a periodic space. This replaces the hand-made `IEEEremainder` wrapping.

The aggregates `sum` and `mean` take vectors: the mean velocity of the neighbours is one act.

As built: the attribute type is `vector2D`, and the functions are a library group of their own, 2D Vectors.
`add`, `sub`, `mul`, `neg`, `sum` and `mean` have a meaning for a 2D vector (`ofVector2D` in the library), taken
when their first input is one, as `sum` already has one for a list (`ofVector`).

### 3. Turning

`turnToward(heading, target, limit)` turns from `heading` toward `target` the shorter way round, by at most `limit`. This replaces the 2π wrapping in `turn`.

### 4. Drawing

- **`shapeArrow`:** a style draws the agent as a triangle pointing along its heading. It sits with `shapeOval` and `shapeRectangle`.
- **`colorHue(angle)`:** a fully saturated colour whose hue goes once round the colour wheel per whole turn, with red at 0. Colouring a boid by its heading is then one act, with no numbers in it.

## The introductory Boids, redesigned

### Parameters

The parameters stay as they are, with these changes:

| Parameter      | Kind    | Default | Replaces                                                    |
| -------------- | ------- | ------- | ----------------------------------------------------------- |
| Minimum speed  | new     | 0.4     | 0.4 × maximum speed                                         |
| Starting speed | new     | 0.5     | the starting speed drawn from 0.5 to 1 of the maximum speed |
| Maximum turn   | changed | 20      | 0.35 radians, with π written out as its largest value       |

The colour needs no parameter, because `colorHue` has no numbers in it.

As built: Starting speed is the least speed a boid starts at; it starts at a speed drawn between it and Maximum
speed. Maximum turn is in degrees, and the steering reads it through `toRadians`; the thing to try "Nimble birds"
sets it to 70.

### Acts

- **start:** heading drawn from a whole turn; velocity drawn between the starting speed and the maximum speed.
- **steer**, for the neighbours in sight:
  - **separation:** the sum of the displacements to the neighbours closer than Minimum separation, each pointing away and weighted by how close it is;
  - **alignment:** the neighbours' mean velocity vector, less the boid's own;
  - **cohesion:** the mean displacement to the neighbours;
  - **wanted:** the boid's velocity vector, plus the three, each times its weight;
  - **next heading:** `turnToward(heading, angle(wanted), Maximum turn)`;
  - **next velocity:** `length(wanted)`, kept between Minimum speed and Maximum speed.
  - The next heading and velocity are kept until every boid has worked out its own, as now.
- **fly:** move.
- **Style:** `shapeArrow` filled with `colorHue(heading)`.
- **Polarization chart:** the length of the mean of `along(heading, 1)`. The mview's chart formula needs the vector functions too.

### Expected size

About 30 acts, down from 100.

As built: 43 acts of the boid and 4 of its style, 47 in all, down from 100. Every function called is an act of its
own, so a rule such as the separation (the way to a crowding neighbour, the way away from it, the heading of that,
its distance, how far inside the minimum separation it is, the push, and their sum) is seven acts. No act works
around the metamodel: none is an x/y pair, a hand-made wrap or a heading worked out again.

- **separation:** each push points away from the crowding neighbour and is as long as how far inside Minimum
  separation the neighbour is: `along(angle(neg(displacement)), minSeparation − distance)`.
- **alignment:** the mean, over the neighbours, of how each one's velocity differs from the boid's own. That is
  their mean velocity less its own, as above, and nothing when it sees none; the mean velocity less its own would
  be minus its own velocity then, which slows a lone boid.
- **cohesion:** the mean displacement to the neighbours, nothing when it sees none.
- **Style:** `paint` → `shapeArrow` → `colorHue(heading)` → `graphicFill`.
- **Polarization chart:** `magnitude` of the `mean` over the boids of `along(heading, 1)`.

The model no longer follows the coded model's run (that first draft has since been removed): its rules are Reynolds',
said plainly, and its test checks what the rules do (the turn and speed limits, moving along the heading, and
that the boids flock), not that it matches the coded model.

## The Ascape Boids

The Ascape Boids switches to the built-in heading and velocity, and its team style draws arrows. `headingCos` and `headingSin` and their derives go, once the charts can read vectors. Its rules stay Ascape's.

As built: its `move` names neither a destination nor a heading; the heading agreement of each team is the
`magnitude` of the `mean` of `along(heading, 1)` over the team (the formula's `where`). It still matches the coded
port over 40 seeds. Its obstacles, which are in the continuous space too, have a heading and velocity they never
use.

## Studio changes implied

- **Details:** an agent in a continuous space lists heading and velocity as built in. They can't be removed, and they're not hidden.
- **Attributes:** an attribute can have the vector type, and a vector is edited as a pair.
- **Add menu:** offers the new functions under their library groups.
- **Space view:** draws `shapeArrow` as the coded view drew headings.

As built:

- **Details:** heading and velocity are listed first among the agent's attributes, with "built in" beside them.
  Their name and type can't be changed, and they have no remove button.
- **Attributes:** the type menu has "2D vector". Details holds definitions only, so a new 2D vector attribute starts
  at `[0, 0]`; a 2D vector parameter is set in the Parameters panel as a pair, labelled x and y.
- **Add menu:** the function menu of an act lists every function under its library group (Logical Operators,
  Numeric Operators, Math, 2D Vectors, Graphic…), where it had Operators and Functions. Values offered for an input
  follow the 2D-vector meaning of `add` and the rest.
- **Space view:** an agent whose style's mark is `shapeArrow` is drawn as the triangle the coded view drew along a
  heading, pointing along its own `heading`.

## Decided while building

1. **`vector2D` and `magnitude`, not `vector` and `length`.** `vector` and `length` are already list functions
   (a list of attribute values, and how many items a list has), and function IDs are unique across the library.
   The type and its constructor are `vector2D`, as `location2D` and `Style2D` are named, and a 2D vector's length is
   its `magnitude`. In prose and in Studio it is a "2D vector"; a "vector" of the list functions stays a list of
   items.
2. **`neg` takes a 2D vector too:** the separation needs the way away from a neighbour.
3. **A declared `heading` or `velocity` stands for the built-in one.** The built-ins are added where a model is
   resolved, checked and compiled, never written to its file. An agent type that declares an attribute of either ID
   keeps its own. (Bionland Q declared an integer `velocity` of its own; it now uses the built-in one.)
4. **A `move` along the agent's own heading has no `distance`:** it goes as far as the velocity. The checker says
   so, and says when the agent is in no continuous space.
5. **`turnToward` gives a heading from −π to π,** as `angle` and `atan2` do, so that headings do not grow without
   end.
6. **Chart formulas** (mview) gain `function` (a function of the numeric operators, math or 2D vectors, of
   formulas), `mean` (of a value worked out on each agent of a type of the root scape, with a `where` as a
   measurement has, which may be a 2D vector) and `literal`. A formula a chart shows must be a number.

## Open

1. ~~`velocity` or `speed`?~~ Decided: keep `velocity`, as Ascape.
2. ~~`colorHue` or a gradient through named colours?~~ Decided: `colorHue`.
3. ~~Bionland Q could move to the built-in `velocity`.~~ Done 2026-12-09: its three bion types use the built-in velocity; its moves are unchanged.
4. The Ascape Boids' rules still work out the way to a mate with `locationX`, `locationY` and `IEEEremainder`, and
   the way to an obstacle without the wrap, as the coded port does. `displacement` and `angle` would say them
   plainly, and differ only at the edge of the plane for obstacles.
