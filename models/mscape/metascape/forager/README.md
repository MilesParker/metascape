# Foragers (mscape)

Foragers on a landscape whose patches regrow food. Each period a forager moves to the free neighbouring patch
with the most food if that beats its own, eats everything there, pays its metabolism, splits its energy with a
child on a free neighbouring patch once it has enough, and dies with no energy left. Now and then a newcomer
arrives on an empty patch. Written for Metascape as an mscape model, in the suite `Forager.suite.json`.

## Notes

- The model stops when no forager is left, which its run spec (`params/foragersGone.run.json`) says.
