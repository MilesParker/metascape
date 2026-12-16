# Civil Violence (mscape)

The civil violence models of Epstein, Steinbruner and Parker as mscape models, in the suite `CivilViolence.suite.json`:

- Model I (`CivilViolenceI.mscape.json`), with Runs 1 to 5 of the paper as run specs of the one model
  (`params/`), and `CivilViolenceModelI.mscape.json`, the legacy `CVModel`, which has Model I's settings.
- Model II (`CivilViolenceII.mscape.json`, an overlay of Model I), with its Runs 1, 2 and 3, and 4a and 4b as
  run specs; `CivilViolenceInterGroup.mscape.json`, the legacy `CVModelInterGroup`; and
  `CivilViolenceInterGroupRetr.mscape.json`, Model II with retaliation, an overlay of Model II.

The coded ports, with every run of the paper as a model of its own, are in `brookings-civil-violence-coded`;
`mscape.test.ts` (Model I) and `model-ii.test.ts` compare the two statistically. See
`docs/mscape-pilot/civil-violence.md` for Model I.

Model II:

- Citizens have a group, an age and the walk and decision of Model I. They are active only if a citizen of the
  other group is in view, split, age and die, and an active citizen attacks the nearest citizen of the other
  group in view and takes its place. Their whole turn comes before the next citizen's, as the legacy scape runs.
- The kills of each group, the distrust they cause and the legitimacy each group gives the other are kept as
  attributes of the model, by the one agent of a `history`, whose turn is last in each period. The recorded
  legitimacies start at the initial values and are worked out from the second period, as in the legacy model.
- Model I's Measures chart (the means for the free, the share of the free who are quiescent, the tension) is
  made of mview measures with `where`, and of formulas; its second view of the lattice shades each citizen
  by its grievance, as a second style of the citizens and cops.
