# Schelling segregation (mscape)

Thomas Schelling's segregation model: residents of two groups move when too few of their neighbours are like them, and mild preferences sort the town. Written afresh for Metascape as an mscape model, in the suite `Schelling.suite.json`.

## Notes

- **Parameters** keep their names. A lattice's sizes and its border rule are attributes of the lattice, so
  the width of Schelling's town is `town.width`.
- Each resident is assessed twice a period: when it has its turn, and once more after every turn, so that the
  charts show the town as it is at the end of the period. Each resident's like share is worked out by counting
  its neighbours as they are met.
- The model stops when nobody is unhappy, which its run spec (`params/schellingSettled.run.json`) says.
