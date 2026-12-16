# Epidemic (SIR on a small-world network) (mscape)

A susceptible-infected-recovered epidemic spreading over a small-world network of contacts. Written afresh for Metascape as an mscape model, in the suite `Epidemic.suite.json`.

## Notes

- There is no network generator to call, so the network is made by flows. The people stand on a ring of sites
  (the ring's length, `ring.population`, is the population) and each person is linked to the k people after
  it; each of those links, with the rewiring probability, goes to a person chosen at random instead. The first
  people infected are those with the lowest of numbers drawn at random, which is a random set of the size
  asked for. Each period every person counts its infected contacts, then decides what it becomes, then
  everybody changes, so the order people act in does not matter.
- The model stops when no one is infected, which its run spec (`params/epidemicOver.run.json`) says.
