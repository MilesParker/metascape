# Studio model editor: first version

Status: **spec** for the first version (November 2026), from a design discussion with the owner.
Everything below marked as decided is the owner's decision. Where this spec leaves something to
the implementer, decide it on real models and say what you chose.

The first version **shows** a model, so that a reader understands what it does. It does not edit.
Editing comes next, so nothing here may rule it out: whatever shows an element is where editing
it will attach.

Studio's rules for UI work in `docs/design-changes.md` ("Rules for this pass") apply: fewer
controls, nothing for what direct manipulation already does, plain terse labels in the field's
vocabulary (Ascape's and MetaABM's terms), no explanatory sentences.

## Scope

- **Design is a mode of its own.** Studio has two modes for a model, Run and Design. Moving
  between them keeps the model. The address says which mode and what is shown, as Run's address
  does for a run.
- **mscape models only.** The editor reads the model a catalogue entry was compiled from
  (`mscapeSourceOf` in `models/catalog/mscape.ts`). Coded models have none; Design is not offered
  for them. They will be converted later.
- **The merged model.** Overlays and agent-type inheritance are resolved at load, and the editor
  shows the result (what `resolveModel` returns). Where each element comes from is worked out
  with editing (see "Later").
- **Agents and styles.** A style's acts are shown exactly as an agent's.
- **Not in the first version:** editing; method acts beyond showing that one is there; linking
  with a running model (such as selecting an agent to see its rules); mviews (decided).

## Structure is a hierarchy; acts are a graph

Decided. The structure (scapes, agents, attributes, spaces, value layers, styles) nests, and a
tree shows it well. Acts do not: an act can have several sources, so a tree has to show it, and
everything after it, more than once. AMP's tree editor did that and readers found it confusing.

- **The hierarchy** shows the model's structure, with each agent's (and style's) root acts in the
  order the model gives them. That order is the model's own rule order. (Execution order, by
  agent or by rule, is a run setting and stays in Run.)
- **Selecting a root act** (rule, schedule, build, initialize, watch, derive, diffuse, perform)
  shows its graph: always one root act, always the whole of it.
- **Selecting an item highlights what it is related to**, in the graph and in the hierarchy. For
  example, an attribute highlights the acts that read or set it, and an act's fields highlight
  their elements in the hierarchy.

## The act graph

What a reader needs from a graph is to read it at a glance, like code, with nothing important
hidden.

### Relationships

- **Flow is drawn as lines.** Flow (an act's `targets`) is the main relationship, and the graph is
  laid out along it.
- **Every act shows its selection** (`selected`), so a reader can tell at a glance what it acts
  on. No line is drawn to the select.
- **Evaluate results come in through fields.** A field naming an evaluate is the reference; no
  line is drawn for it. An evaluate need not be upstream of the act that names it: its
  expression stands wherever it is named.

### Selection scopes

Decided: a select and the queries attached to it are shown as one **selection scope**, because
together they describe a set. Where the flow leaves the scope, agents are chosen from that set:
one by default, or as a query says (`all`, `nearest`, `minimize`, `maximize`). A scope can be left
at more than one place, each with its own choice, so the choice belongs where the flow leaves,
not on the select. Queries after the choice are conditions on the flow, not part of the set.

Take scopes, their members and their exits from the interpreter's own analysis in
`packages/spec/src/metamodel/flows.ts` (`Region`, `Exit`, `Cardinality`), not from a second
reading of the model. Today that analysis is private to `Behaviour`; factor out what the editor
needs so that both use one analysis, without changing what the interpreter does. The editor must
never disagree with what runs.

An example to check against, Epidemic's Transmission rule (`models/mscape/amp/epidemic`): two
conditions on the acting agent's status join in an `any`; the select of a neighbour and its
Neighbor query form the scope; one neighbour is chosen where the flow leaves it. Susceptible and
the draw-below-probability query after the Transmission Draw evaluate are conditions on that
neighbour, not part of the set: the infected agent does not know who is susceptible and is not
trying to infect anyone, so it meets a neighbour, and only then does susceptibility count. The
probability read there is the chosen neighbour's.

### Colour

Decided: **colour means selection scope, and nothing else.** A scope's region, its label and the
fields that read from it share a colour. The acting agent (the root act's own selection) is the
neutral case. Colours must work in light and dark themes and must not be the only way to tell
scopes apart (the label says which).

## Layout

Decided: a rule is not an open-ended flowchart, and its layout is not a packed graph layout.
Across the 175 root acts in the mscape models, the median is a chain of 6 acts with no branches;
at the 90th percentile a rule has 17 acts, 9 steps and 5 branches; the largest (ABCDEF
Diffusion's cell `decide`) has 98 acts, 52 steps and 18 branches. 51 rules have joins. About half
of the joins are siblings that rejoin; the rest are overlapping conditions (Epidemic's exposure
rules, where each condition feeds two neighbouring joins) or a crossed grid (Prisoner's
Dilemma's cooperate/defect pairs), where at least one line must cross.

- **Rows and lanes.** Rows are steps along the flow; lanes are columns. A chain runs straight
  down one lane.
- **Spans.** An act spans the lanes it fans out to, and a join spans the lanes that feed it.
- **Gaps as needed.** A lane is left empty at a row where a join needs acts to line up.
- **Lines on set paths.** Within a lane a line runs straight down. A line that changes lanes runs
  across in the gap between rows, in a track of its own, so lines sharing a gap stay apart.
  Crossing lines are told apart by their tracks, not by colour.
- **A selection scope is a region** over the rows and lanes it covers, in its colour. The choice is
  marked where the flow leaves it.
- **Our own layout code**, in Studio, with no layout library. The layout follows rules more than
  it searches: the one real choice is the order of lanes, which decides where crossings fall.
  It must be deterministic (the same model always lays out the same way) and stable (a small
  change to a rule moves little else), with the model's own order of acts breaking ties. elkjs
  can be added later if this falls short.
- **No hand placement.** No dragging, and no positions stored anywhere.

## Drawing

- **Our own drawing**, with no graph library. Blocks and fields are positioned HTML, so each field
  is an ordinary component to select, highlight and later edit. Lines are SVG.
- **One scale.** A rule is read and worked on at one scale, so there is no zoom. A large rule
  scrolls, and a thumbnail of the whole rule shows where the view is and moves it.

## Reading an act

- **An act is a block of fields.** Its agents, spaces, attributes, functions, evaluates and values
  each sit in a field of their own, marked by type. The block also shows the act's kind and its
  selection.
- **Fields are in reading order**, as code would put them, not a row of captioned slots. A set
  reads `Status ← Exposed`. An operator reads infix with its `symbol` from the function library
  (`Transmission Draw < Contact Transmission Probability`); other functions read as a name with
  arguments. Work out the form for each act kind from the schema (`packages/spec/src/metamodel`).
- **The model's content, not generated text.** Labels such as "Set Vulnerable Status to Exposed"
  repeat the fields. An act's label is closer to internal documentation: a short note that
  stands in for the complexity, as a comment does in code. Show it only where it adds something;
  decide on real models.
- **Fixed sizes.** Blocks and fields have fixed sizes, and a long name ends in an ellipsis. Do not
  rename attributes to make them fit; long names are partly a naming question for later.
- **No properties sheet.** It would repeat what the blocks show.

## Settled on the first version

The owner will settle these on seeing the first version. Make a reasonable choice and say what it
is.

- Whether a field naming an evaluate also shows the evaluate's expression.
- How the choice is marked where the flow leaves a selection scope.
- How a field shows whose attribute it reads (the act's selection).

## Later

- **Editing**, starting from the fields.
- **Levels of specialization.** Editing must change the file that owns an element, and a reader
  must be able to move to a given level of an overlay chain or an agent type's parents. That
  needs the resolver to report where each element comes from.
- **mviews**, **method acts**, and **linking with a running model**.

## Checking

Look at these in Studio, in both themes, in a narrow and a wide desktop window:

- Epidemic's Transmission rule (scopes, a join, conditions after a choice).
- Epidemic's exposure rules (overlapping conditions).
- Demographic Prisoner's Dilemma (a crossed grid).
- ABCDEF Diffusion's cell `decide` (the largest rule: 98 acts, 52 steps, 18 branches).
- Life's `setUp` (a long chain).
- A style's acts.

`npm run check` must pass.

## First version: what was chosen

Built in `apps/studio/src/design/`, at `#/models/<id>/design`. The analysis is
`analyseFlows` in `packages/spec/src/metamodel/flow-graph.ts`, which `Behaviour` now compiles
from.

- **Address.** `?act=<owner>/<act>` is the root act shown (the owner is an agent path, empty
  for the root scape, or `<agent>:<style>`); `?sel=` is the item selected. Without `act`, the
  model's first rule is shown. Coming back to Run restores the run the model was left at.
- **A field naming an evaluate** shows the evaluate's label; its expression is in the field's
  tooltip and selecting the field highlights the evaluate's block. An evaluate's own block
  reads `name =` on its first line and the expression below.
- **The choice where a flow leaves a scope** is a pill on the line at the region's edge, in
  the scope's colour: `one`, `all`, `nearest`, `minimize`, `maximize`.
- **Whose attribute a field reads.** The field takes the colour of the selection it reads
  from (neutral for the acting agent). Where that is not the act's own selection, the field
  starts with the selection's label in small type. The tooltip names both.
- **Every act's selection** is in the block's header, right: the acting agent's name, or the
  scope's label in its colour. A create is a scope of its own.
- **Labels as notes** show under the header only when the label has words the fields do not
  say ("Vulnerable Neighbor" over `Neighbor`; not "Susceptible" over `Status == Susceptible`).
  Selects, evaluates and root acts always show their labels, as the scope's, the value's and
  the rule's names.
- **Fields are marked by form, not colour:** attribute a box; evaluate a box with a heavy left
  edge; agent a pill; space a dashed pill; a named selection a pill in its scope's colour;
  option italic; literal and constant monospace; function plain.
- **Layout.** Rows by longest path. Lanes over the dominator tree: a chain runs down one lane,
  a fan-out spans its targets' lanes, and an act whose line goes to a join keeps a lane free
  down to it, so the join spans the lanes that feed it and the lines run straight. Where a
  join cannot span its feeders, lines cross in the gap above it, each in its own track. Lane
  order is the order of each act's targets. Scope colours are chosen so that neighbouring
  scopes differ.
- **Highlighting.** Selecting an act outlines it and the acts it names or that name it and dims
  the rest; selecting an element (attribute, agent, space, function) outlines the acts and
  fields that refer to it. In the hierarchy a bar marks related items (on a closed item, one
  inside it).

- **Desktop only.** Studio is a desktop application: Design keeps the hierarchy beside the
  graph at every window width.
