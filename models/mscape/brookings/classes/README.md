# Emergence of Classes (mscape)

Model One of the Emergence of Classes as an mscape model (`ClassesModelOne.mscape.json`, in the suite
`EmergenceOfClasses.suite.json`): each memory is an agent held by its bargainer, and Figures 2 and 3 are its run specs (`params/`). The
coded ports are in `brookings-classes-coded`; `mscape.test.ts` compares Model One with its port. See
`docs/mscape-pilot/classes.md`.

## Model Two and Model Peyton

Model Two (`ClassesModelTwo.mscape.json`, an overlay of Model One) gives each agent a light or dark tag, and
each memory a flag saying whether the opponent it is of had the agent's own tag. An agent chooses its demand
from the memories of opponents of the kind it faces (own tag or other), which a query on the flag says. The
figures 6 to 9 are run specs of it (`params/`); their rigged starts are three boolean parameters
(`lightInterLow`, `darkInterHigh`, `lightIntraHighLow`) that Figure 7 sets one of, Figure 8 two and Figure 9 all
of. Model Peyton (an overlay of Model Two) counts, for each demand, only the memories of its complement.
The first memories are of opponents drawn once every agent has its tag; the legacy model draws them as the
agents are made, so that the tags of agents not yet made count as light. `model-two.test.ts` compares each
with its port.
