# Wolf Sheep Predation (mscape)

Wolves and sheep on a grassy grid: sheep eat grass that regrows, wolves eat sheep, and animals breed and starve, so the populations rise and fall. Written afresh for Metascape as an mscape model, in the suite `WolfSheep.suite.json`.

## Notes

- The model stops when there are no sheep and no wolves, which its run spec
  (`params/wolfSheepExtinct.run.json`) says as `{ "all": [...] }`.
