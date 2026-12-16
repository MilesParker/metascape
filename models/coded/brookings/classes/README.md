# Emergence of Classes

A bargaining model: agents divide a pie by demanding a low, medium or high share, and demand what would have paid best against their memory of past opponents. Conventions emerge and persist. Ported from Ascape 5.6.1 (`edu.brook.classes`).

Provenance (who made the model, its publications, its earlier implementations and their copyright notices) and the licence are in the suite file.

| legacy class          | new model or shared file                  | status                  |
| --------------------- | ----------------------------------------- | ----------------------- |
| Bargainer             | `bargaining.ts` (`Bargainer`)             | folded into shared code |
| BargainerTagged       | `bargaining.ts` (`BargainerTagged`)       | folded into shared code |
| PeytonBargainer       | `bargaining.ts` (`PeytonBargainer`)       | folded into shared code |
| Strategy              | `bargaining.ts` (`LOW`, `MEDIUM`, `HIGH`) | folded into shared code |
| BargainingModelBase   | `bargaining.ts` (`bargainingModel`)       | folded into shared code |
| BargainingModelOne    | Emergence of Classes: Model One           | ported                  |
| BargainingModelTwo    | Emergence of Classes: Model Two           | ported                  |
| BargainingModelPeyton | Emergence of Classes: Model Peyton        | ported                  |
| Figure2               | Emergence of Classes: Figure 2            | ported                  |
| Figure3               | Emergence of Classes: Figure 3            | ported                  |
| Figure6               | Emergence of Classes: Figure 6            | ported                  |
| Figure7               | Emergence of Classes: Figure 7            | ported                  |
| Figure8               | Emergence of Classes: Figure 8            | ported                  |
| Figure9               | Emergence of Classes: Figure 9            | ported                  |

## Mapping of the views

The legacy `SimplexView` plots each agent in a triangle by the proportions of high, medium and low demands in its memory. Each model has a `continuousView` of a bounded 2D space holding one dot per agent, placed at those proportions inside the outline of the triangle, whose corners are labelled (high bottom left, medium bottom right, low on top; light and dark agents in light and dark grey, on white). Tagged models have a second view for the intergroup memory. Dots are moved after each period and take no part in the dynamics. The legacy view's second argument (the low demand, apparently used for guide lines) is not drawn. Agents whose counts are not yet defined (the legacy view divides by zero) sit at the centre. The commented-out legacy chart (counts of agents whose last demand was low, medium, high) is the time series `low`, `medium`, `high`.

## Deviations and kept legacy behaviour

- Each period, `population / 2` agents are drawn independently at random with replacement (legacy `REPEATED_DRAW`), each plays one random other agent (`PLAY_OTHER`).
- `population` (100) is a parameter here; the legacy field was private and fixed.
- The payoffs were static fields in Java, so `BargainingModelPeyton` setting 0.1/0.3/0.5 leaked into every model later run in the same JVM. Here they are ordinary parameters per model. Defaults: 0.3, 0.5 and 0.7 (high is `1 - low` in the legacy code but is not updated if low changes; kept independent).
- Estimated payoffs are computed in 32-bit float arithmetic (`Math.fround`), as in the Java `float`, so exact ties break the same way.
- Kept: a memory of 0 counts (before the first play of tagged agents) gives all-equal estimates, so the first demand is a uniform random pick.
- Kept: in the legacy `Figure6` suite the counts are calculated once at start (rule "Intra High/Low", the fourth, always active); `Figure7` selects the first rule of that name by name lookup, which is the high/low start, not the count rule. The Peyton, Two and One models do not calculate counts at start.
- `initializeMemoryRandom(tag)` exists in the legacy code and is ported but unused.
- Random streams differ from Java; runs are deterministic per seed.
- `BargainingModelBase` itself (no views) is not exposed as a model.
