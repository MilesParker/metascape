# Studio model editor: first version

> 2026-12-01: the next round (Structure, Details, Acts; cells and occupants declared on spaces) is
> specified in `docs/scapes-and-occupants.md`, and built (2026-12-02): it replaces the navigator, the
> detail view and the item sheet described below.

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
  line is drawn for it. The evaluate is upstream of the act that names it, in its flow (since
  2026-12-09; see "Every act in a flow" at the end).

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
- **A selection has a colour**, and the borders of the blocks in it are in that colour (D38). How
  many it takes is a field in the select (D37).
- **Our own layout code**, in Studio, with no layout library. The layout follows rules more than
  it searches: the one real choice is the order of lanes, which decides where crossings fall.
  It must be deterministic (the same model always lays out the same way when a rule is opened) and
  stable (a small change to a rule moves little else), with the model's own order of acts breaking
  ties. elkjs can be added later if this falls short. While a rule is open, edits keep its shape
  (D32).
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
  (`Transmission Draw < Contact Transmission Probability`), where `!=`, `<=` and `>=` read ≠, ≤
  and ≥ (display only: model files and the library keep them); other functions read as a name with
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
  model's first rule is shown. Coming back to Run restores the run the model was left at, and coming
  back to Design restores the act and selection.
- **A field naming an evaluate** shows the evaluate's label; its expression is in the field's
  tooltip and selecting the field highlights the evaluate's block. An evaluate's own block
  reads `name =` on its first line and the expression below.
- **The choice where a flow leaves a scope** is a pill on the line at the region's edge, in
  the scope's colour: `one`, `all`, `nearest`, `minimize`, `maximize`.
- **Whose attribute a field reads.** The field takes the colour of the selection it reads
  from (neutral for the acting agent). Where that is not the act's own selection, the field
  starts with the selection's label in small type. The tooltip names both. (Fields take no colour
  since 2026-12-03; the label still leads. See D18.)
- **Every act's selection** is in the block's header, right: the acting agent's name, or the
  scope's label (in plain text since 2026-12-03, D18). A create is a scope of its own.
- **Labels as notes** show under the header only when the label has words the fields do not
  say ("Vulnerable Neighbor" over `Neighbor`; not "Susceptible" over `Status == Susceptible`).
  Selects, evaluates and root acts always show their labels, as the scope's, the value's and
  the rule's names.
- **Fields are marked by form, not colour.** Decided by the owner on 2026-12-02, replacing pills
  for agents and dashed pills for spaces: every reference to a model element (agent, scape,
  space, attribute, parameter) takes one form, a faint fill, and its kind is in the tooltip. An
  evaluate keeps a heavy left edge, as a computed value. A named selection takes the same form
  in its scope's colour. Values (options, literals, constants) and functions are plain text. A
  dashed outline reads as empty or as somewhere to drop, so references never have one.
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

# Editing: plan

Status: **plan** (2026-11-26), written by the coordinating session while the owner was away. The
owner did not take part; every choice below is the coordinator's, to be reviewed. The questions
the coordinator was unsure of are at the end ("Open for the owner").

## What an edit changes

- **Files, not the flat model.** Design shows the flat model, but what is edited is the set of files
  the model is resolved from: its own file and the files of its bases. An edit is stated against
  the flat model (a path in it, as the hierarchy and the graph know it) and becomes a change to one
  file.
- **The file being designed.** An edit changes the file of the model open in Design, and no other.
  Other models are built on a base, so changing a base from one of them would change models the
  author is not looking at. Where the element comes from a base, the edit is written into the
  model's own file as an overlay entry: a `replace` at the finest path that holds the change (one
  field, not the whole act), or a `remove`. An element the overlay itself added is edited inside
  its `add` entry. To change a base, open the base model. A plain file (no `extends`) is edited in
  place.
- **Within the file, at the definition.** An element an agent type inherits from another type in
  the same file is edited where it is defined (the parent), since that is the sharing the author
  wrote. The hierarchy marks inherited elements with the type they come from, and an edit to one
  highlights the other types that share it. Overriding an inherited element in one child is a
  separate action, later.
- **Where each element comes from.** The resolver reports, for every path of the flat model, the
  file and the path in that file that define it (an overlay's `add` or `replace` entry, a base's
  element, a parent type's element). Edits and the "comes from" marks both use it.

## Operations

Editing is an API of `@metascape/spec` (`packages/spec/src/edit/`), with no UI in it, so that the
editor, tests and scripts that write models use the same operations instead of throwaway
generators. Each operation takes the files and an edit against the flat model, and returns the one
file changed (or a refusal that says why). Then the model is resolved and checked again.

- **Set** a field of an element; **add** an element under a parent; **remove** one.
- **Flow:** add an act as a target of another (after it, or between it and one of its targets);
  connect two acts (a join) or remove a line; remove an act, which removes the lines into it.
  Other references to a removed element are left for the checker to report where they are.
- **Order** of an agent's root acts, which is the model's rule order (`execution.rules`, or the
  order of the acts).
- **IDs.** A new element's ID is made from its label, unique among its siblings. An ID does not
  change once made: labels change freely. Renaming IDs is left out of this round (see the
  questions).

## Files on disk

- **The same text back.** Loading a file and saving it unchanged gives the same bytes. Keys keep
  their order; a new key goes in the order the schema lists the fields. Saved files are formatted
  with the repo's Prettier settings, so `npm run format:check` passes.
- **Drafts.** Edits are held as a draft of the model's files in the browser (IndexedDB), which
  survives a reload, with undo and redo. A draft is per model.
- **Saving.** From `npm run dev`, a dev-only endpoint of Studio's Vite server writes the changed
  files into the repo, only to `models/mscape/**/*.mscape.json` files that already exist, and only
  content that resolves as a model. From a built Studio (a static host) saving downloads the
  changed file. A draft with errors (checker errors, or one that does not resolve) is kept but not
  saved: files on disk always load. Warnings do not stop a save.
- **Run runs the draft.** Moving to Run keeps the model, so Run runs the draft when it has no
  errors, and says it is a draft.

## Editing in Design

- **Problems where they are.** After each edit the model is resolved and checked; each diagnostic
  shows on the field, act or hierarchy item it names.
- **Structure in the hierarchy.** Agents, scapes, attributes (including the root scape's, the
  parameters), spaces, value layers, styles and root acts are added and removed there. An
  element's own fields (an attribute's type, default, bounds, options; a space's kind and
  dimensions; labels and descriptions) are edited in place on the selected item, since nothing
  else shows them. Acts get no such sheet: their block is where they are edited.
- **Acts in the graph.** A field is where its value is changed, from the values that fit there
  (attributes reachable from the act's selection, the options of a state, the rule's evaluates,
  functions by their inputs, constants, literals). An act's selection is changed in its header.
  The layout is redone after each change; nothing is placed by hand.
- **Labels and descriptions** stay the model's own notes and are edited as text.
- **Method acts** name their method; their code is reviewed TypeScript and is not edited here.

## Levels

Decided with the owner (2026-11-27). This replaces "The file being designed" and "Within the file, at
the definition" above, where they differ.

**An element is edited only where it is defined.** A level is where elements are defined: a model
file, and within it an agent type. Design shows what a level has, its own elements and those it
takes from the levels below it, but only its own can be edited. The rest are shown as they run,
locked, marked with the level they come from (`↰ person`, "From Sugarscape II-1"); a click on one
goes to where it is defined, with it selected.

- **Agent types.** Abstract types are in the hierarchy. Design reads a resolved model that keeps
  them, marked abstract; the checker and Run get the model without them, as now. Editing a type's
  element marks the types the change reaches and those that replace it (person's `walk` reaches
  cop; citizen has its own).
- **Overlays.** In an overlay, what comes from the base is locked. To change the base, open the
  base model.
- **Override.** The one way to change, at a level, what it takes from below. In a type it copies the
  element into the type under the same ID, which the resolver already takes as the type's own
  replacement; an inherited act that leads to it then leads to the copy, so nothing else of the flow
  changes. In an overlay it writes a `replace` of the element. Removing an override brings back what
  is below. An element that is overridden is marked as such. Acts, attributes, styles, and the
  fields of a structure element (an overlay may override one attribute's `default` alone, as the
  files do now).
- **Lines.** A line from a level's own act to an act it takes from below is allowed (citizen's
  `walkAllowed` to person's `stepSite`); a line from a locked act is not, since a parent does not
  name its children's acts and a base does not name its overlay's.
- **Removing** what a level takes from below is not offered (the resolver cannot remove an
  inherited element); overriding is.
- **Existing files.** An overlay's `replace` entries written by hand, at any depth, are overrides
  and show as such; the editor keeps them as they are.

### Levels: what was built

Status: **built** (2026-11-27), on "Levels" above. In `@metascape/spec` (`metamodel/resolve.ts`,
`edit/edit.ts`) and Design (`editor.ts`, `LevelTag.tsx`, `Hierarchy.tsx`, `ActGraph.tsx`,
`ItemSheet.tsx`, `DesignPage.tsx`).

**Resolving.** `resolveModelWithOrigins(source, { bases, keepAbstract: true })` keeps abstract types,
made flat and marked `abstract: true` (the schema has no `abstract`: it is taken off to check the shape
and put back; `Agent.abstract` says it is only ever on such a model). `openModel` resolves this way, so
Design shows them; `resolveModel`, the checker, the draft's diagnostics and Run are as before. Checked
over every model file: without its abstract types the model is the one `resolveModel` gives. Origins
now also say:

- `overrides`: on an element that replaces one of the level below, that level (`{ file, type }`): a
  type's own element of an ID its parent has, or the root of an overlay's `replace` entry, at any depth.
  What a type inherits of an override is not marked.
- `reaches` and `replacedIn`: on a type's attribute, act or style, and on what types inherit of it, the
  types that take it as it is and those that have their own (person's `walk`: `['cop']`,
  `['citizen']`).
- `levelOf(path, origin)` gives an element's level (`{ file, type }`); `typeOfPath` the type a path is in.

**Editing core.** `lockOf(open, path)` gives the level a path is taken from, or nothing for what the
level has of its own (overrides included; a path not there is judged by the nearest above it; an
overlay's own label and description are its own). `overrideAt(open, path)` gives the override a path is
or is within. Refused, with a sentence naming the element and its level (`stepGo comes from Person.
Override it to change it here.`): `set` of a locked path; `add` within a locked element (not to an
agent's, scape's or space's records, whose new elements are the level's own); `remove` and `removeAct`
of a locked element, and of an override (`Remove the override to bring that back.`); `addAct`, `connect`
and `disconnect` from a locked act (a line from the level's own act to one it takes from below is
allowed). New edits:

- `override` (a path): in a type, copies the inherited attribute, act or style (the whole one the path is
  in) into the type under its ID, as it runs there (in the type's terms); in the flat model it keeps its
  place and what leads to it leads to the copy. In an overlay, writes a `replace` of the act or style the
  path is in, or of the element or field at the path (`…capacity.default` alone), dropping finer entries.
  A type that is itself from the base gets the element as an `add` on the type.
- `removeOverride` (a path): takes away the override the path is, or is within, or else every override
  within it (II-7's `growBack.description` and `growBack.targets`), and the agent's record if only the
  override was in it. Override then remove gives the same bytes.
- `orderRootActs` is unchanged: it writes the level's own rule order (see the questions).

**Design.**

- Abstract types are in the hierarchy, of kind `abstract`. Design opens on a non-abstract type's rule.
- Locked elements are shown as they run: muted in the hierarchy, a dashed border on a block, dashed
  read-only fields in the sheet, no field picker and no add handle. Each is marked `↰ <level>`: the type's
  label, or the base's name shortened to what tells it apart (`Sugarscape II-1`, `Model I`), the whole
  name in the tooltip. A click on the mark of the selected element goes to where it is defined: the type's
  element in this model, or the element in the base's Design; on another element it selects that element.
- Overrides are marked `⇄ <level>` in the accent colour, which goes to what they replace.
- The selected row has one control: × for the level's own element, Override (pen) for a locked attribute,
  act, style, space or value layer, Remove override (undo arrow) for an override. A selected locked or
  overridden block has the same control on its corner. Backspace on an override removes the override. In
  an overlay, a field of a base element in the sheet has its own Override on hover, and an overridden field
  its label in the accent colour and Remove override.
- With an element of a type selected, the types its change reaches are marked `↳` and those with their
  own `⇄`, on their rows.
- `analyseFlows` leaves out a target that is not there: an abstract type's flow may lead to an act only
  the types that extend it have (Sugarscape Spice II-1's `sugarAgent`).

**Checked** in `npm run dev`, light and dark: Civil Violence I (person `abstract`; person's Random Walk
reaches Cop, Citizen has its own; overriding it in Cop, run, override removed: Saved); Sugarscape II-2
(base's `harvest` overridden, Max vision's default overridden alone and set to 8, run, both removed:
Saved; a mark's click opened II-1's Design with the element selected); Sugarscape IV-e (Negotiating
Agent's `movement` overridden, which Sexual Spice Agent then takes from it, run, undone). `git diff
models/` is empty. A draft left in the browser from an earlier check (II-2's label "drafted") was undone.

**Not built.** Overriding a whole agent or scape from a base (its fields are overridden one by one), and
overriding a field that has no value in the base.

## Not in this round

New models (from nothing, or as an overlay of an open one), suite files and mviews, renaming IDs,
coded models, and linking with a running model.

## Work

1. **Editing core** (`@metascape/spec`): where each element comes from, the operations, the file
   text. Session `edit-core`.
2. **Drafts and saving** (Studio and the catalogue): the source files of each mscape model and
   their repo paths, the draft store with undo, the dev save endpoint, Run running the draft.
   Session `drafts-saving`. Independent of 1: it takes whole files.
3. **Editing UI** in Design, on 1 and 2. Started when both are in.

## Open for the owner

Filled in as the work goes; see the end of this file's history for the round's report.

Decided by the owner (2026-11-27):

- **Files are Prettier's.** `models/mscape` is formatted with Prettier and no longer in `.prettierignore`;
  the editor's `printJson` and the `.metaabm` translation lay files out as Prettier does.
- **One click** on a field selects it and opens its values.
- **IDs can be renamed** (the owner asked why not; there was no reason beyond the work of updating what
  refers to an ID in other files).
- **Inherited elements are edited in the type that defines them**, not from a type that inherits them; the
  approach is "Levels", below, and overlays follow the same rule (owner, 2026-11-27).

- A label is a model's name, and the address is made from the name, so a saved label change is a new name but the old address until the manifest is rebuilt (`UPDATE_CATALOG=1`). Should addresses come from the file's `id`?
- A built Studio downloads the changed file and leaves the draft as it is, since it cannot know where the file went. Is that enough, or should the draft be dropped after a download?
- Two models built on one base each have their own draft; a saved change to the base shows in the other model only after Vite's reload. Is a draft per model enough?
- Removing an inherited element removes it where it is defined, from every type that has it, as editing it does. Or should removing from one type wait for overriding?
- An act added after an inherited act goes into the parent type's acts, so every type that inherits gets it; a line from an inherited act to a type's own act is refused. Right until overriding exists?
- Removing a rule also takes it out of `execution.rules`, though the plan leaves other references for the checker. Right?
- An edit whose file would not resolve is refused, not kept as a draft with errors, since Design cannot show a model that does not resolve. Right?
- New fields go in the order the files use (`kind` or `type`, the names, the fields as `types.ts` lists them, `targets` last), not the Zod schema's order, which puts `targets` before `kind`. Right?
- Removing an act joins its sources to the targets only it led to, so a chain stays a chain; removing a rule removes the acts only its flow reaches. Right?
- A new act starts with fields to change (a query `0 == 0`, a set of its selection's first attribute). Or should adding ask for its fields first?
- In a value's list, typed words find; a number, `true`, `false` or quoted text is a literal. Should bare text be a symbol literal too?
- In an overlay, what comes from the base is muted and named in a tooltip, so most of an overlay is muted. Enough, or should the base's elements be hidden or grouped?
- Refusals are the editing core's sentences, which name paths (`agents.person.acts`). Name elements by their labels instead?
- Rules are put in order for an agent, not for a style (`orderRootActs` takes an agent). Should a style's acts be ordered too?
- Levels: putting rules in order writes the level's own rule order, in an overlay a `replace` of the base's, with no override first. Right?
- Levels: overriding a rule copies the rule alone; the acts of its flow stay locked until each is overridden. Should a rule's override take its flow?
- Levels: removing an override leaves the level's own acts that only it led to unconnected (the checker says so). Should they go with it?
- Levels: a base's agent or scape is not overridden whole, only field by field; and a field the base has no value for is not overridden alone. Enough?
- Levels: an overlay's hand-written field overrides of an act leave the act locked in the graph except through Override, which replaces the act whole. Right?
- Levels: a mark goes below only when its element is selected, so that a click on a row's mark selects the row. Right?
- Levels: every row of an overlay carries its base's mark (`↰ Sugarscape II-1`); is that too much, or should a level with nothing of its own on a row go unmarked?
- Renames: an mview or run spec shared by models not built on one another (Epidemic's three variants) renames the element in each of them that has it. Right, or refuse and ask for a model's own mview?
- Renames: renaming a model's own ID leaves its address and the base marks of other open models as they were until a reload. Enough?
- Renames: Run's address after a rename follows parameters and a rule known by its ID; the charts chosen there (`c`) are not followed. Enough?
- Suite drafts: saving is refused while any model a changed file makes has errors, though only the model shown says so before Save. Should the bar name them sooner?

# Renames and suite drafts: what was built

Status: **built** (2026-11-27), on the owner's decision that IDs can be renamed (see "Open for the owner").
This replaces "An ID does not change once made" under "Operations" and "A draft is per model" under "Files on
disk". In `@metascape/spec` (`edit/rename.ts`, `edit/suite.ts`), the catalogue (`suiteFolderOf`), Studio's
drafts (`drafts/draft.ts`, `registry.ts`, `save.ts`, `run-model.ts`, `dev-save.ts`) and Design (`editor.ts`,
`edit-ui.tsx`, `ItemSheet.tsx`).

**A suite's files.** `suiteLayout(suite, files)` reads which files make and show each mscape model of a suite:
its chain of model files, its mview and the mviews that one builds on, its run spec files and those they
incorporate (a run spec file no entry names goes with the models of its `model`), and the run tests of those
run specs (by `runSpec`, and the tests they contain); `modelsOf` gives, for each file, the models it makes or
shows, and `chains` the chain of every model file of the folder.

**Renaming.** `renameElement({ suite, files, model, path, to, hasMethods })` takes every file of the suite's
folder (JSON and saved text), the model file designed, the element's flat path (`''` for the model itself)
and the new ID (and whether the suite has methods); it gives the changed files (text laid out after the saved
text, and JSON), the element's new path and what the code of the suite's methods is to follow
(`codeRenames`, see docs/methods.md, "Typed attributes"), or a refusal. An attribute (of an agent, a scape, the root scape or a space), an option, an act (a
group's member, a style's act), an agent or scape, a style, a space, a value layer, or the model.

- **Where it is defined.** Refused from a level that takes the element from below (`Vision comes from
Sugarscape II-1. Rename it there.`) or overrides it (`Random Walk overrides Person. Rename it there; the
override follows.`). From where it is defined, the element is renamed with its copies in the types that
  extend its type, inherited or overridden (citizen's own `walk` when person's is renamed), in its file and in
  every model file built on it.
- **Model files.** The element's key keeps its place; every field that names it or anything in it
  (`indexReferences` on each model's flat model, written back where `origins` says the field is written, in
  the defining type's terms), an agent type's `extends`, an overlay's `add` and `replace` paths and what they
  hold, and its `remove` paths.
- **Other files.** Measurements (agent, attribute, option, `where`) in mviews' charts and measures, run tests'
  constraints and run specs' stop conditions; histograms and space views (agent, attribute, space, style);
  an mview's period parameter, explorations (parameters and rule switches), fields and live parameters, and
  an mview overlay's entries; run specs' parameters, in files and written in the suite file. The model's own
  ID: its `id`, the overlays built on it, and its run specs' `model`.
- **Shared files.** A file several models are shown or run with (Epidemic's mview, shown with Epidemic,
  Epidemic Contact and Epidemic Plague) names the element of each at once. Where it names the element and
  another of its models has the element too, the element is renamed in that model as well, where that model
  defines it.
- **Refused:** a new ID that is not an ID, or that is taken beside the element (in any model the rename
  reaches, the types that extend its type included); in a suite with methods, an
  attribute named `id`, `cell` or `period`, which a method's agent has itself (adding one is refused as
  well); a method act that a model the rename does not reach also has; and a rename that
  would leave a model, its mview, run specs or run tests with more errors than before (each reached model is
  resolved and checked, before and after).

**Suite drafts.** `SuiteDraft` holds the changed files of a whole suite's folder over the saved ones, with
undo and redo across all of it; `setFiles` changes several files as one step. It is kept in IndexedDB under
`suite:<suite ID>` (drafts kept per model before are no longer read). Each model's `Draft` is its view of the
suite's draft, with the API Design and Run used before: its own chain resolved and checked, `changed` the
suite's changed files, and `shown`, the model's mview and run specs as the draft has them, which Run compiles
with. `openDraft(suiteId, modelId, model)` opens the suite's draft once, over `suiteFolderOf(suiteId)`: every
file of the folder with its text. Saving sends every changed file in one
request; it is refused while the model shown, or another model a changed file makes, has errors (`The draft
leaves errors in SugarscapeIVa.mscape.json`).

**Saving.** The dev endpoint takes `{ files: [{ path, text }] }` (or one `{ path, text }`), and writes only
files that already exist below `models/mscape` and end `.mscape.json`, `.mview.json`, `.run.json`,
`.test.json` or `.suite.json`. Each must parse: a run spec, run test or suite file as one, an mview or model
file by resolving, an overlay with the folder's other files of its kind as bases, those sent with it as they
are sent. All are checked before any is written, so a base and its overlays renamed together are saved
together.

**Design.** The selected item's sheet has an ID field under its label (the model's own ID on the root scape),
and each option of a state attribute its ID beside its label; an act's ID is under its label and description
(double click its header). A field takes a new ID on Enter or leaving it; where the element is not defined at
this level the field is disabled. After a rename the address's `act` and `sel` name the new IDs, and the run
the model was left at in Run has its parameters, and a rule known by its ID, renamed.

**Checked.** Tests on the real suites: Sugarscape II-1's `vision` (the overlays' acts and types that inherit
it, `Sugarscape.mview.json`, `SugarscapeIII2.mview.json`; refused from II-2), Civil Violence I's `walk` (with
citizen's override and Civil Violence II's rule orders; refused from citizen), the agent type `person`
(`extends`), Epidemic's parameters (its run specs), `status` and `individual` (the mview and run test, and
Epidemic Contact and Plague with it), Epidemic Regional's option `dead` and its own ID (its run spec), Stupid
Model 5's method act (an attribute its code names is no longer refused: the methods' type check fails there, docs/methods.md, "Typed attributes"). Through Design's editor and a suite draft, each of the
four renames named in the brief runs in Run's compile with the same trace as the saved model, the new ID for
the old, and undo leaves no changed file. The dev endpoint, live, refused a file that is not a run spec.
**Not checked in a browser**: Chrome could not be reached from this session, so the ID fields were not
tried by hand. `git diff models/` is empty.

**Not built.** Renaming a mview's own views, a run spec's or run test's ID, or a suite's; the code of a suite's
methods follows a rename only where the dev server saves (docs/methods.md); a built Studio says so. The draft of a model outside any suite file
cannot rename.

# Drafts and saving: what was built

Status: **built** (2026-11-26), by session `drafts-saving`, on the "Files on disk" section above.

**Catalogue** (`models/catalog`). `mscapeSourceOf(model).files` gives a model's source files as written,
unresolved: its own file first, then each base along its chain of `extends`, each as
`{ path, json }` with `path` from the repo's root (`models/mscape/brookings/sugarscape/SugarscapeII2.mscape.json`).
The chain is looked up among the model files of the suite's own folder only, as before. The JSON is shared
with the catalogue: never change it.

**Draft store** (`apps/studio/src/drafts`). One `Draft` per model (`openDraft(modelId, model)`, in the route
loaders, so Design and Run share it; `undefined` for a coded model). The UI reads `useDraftState(draft)`:

- `status`: `saved`, `draft` or `errors` (a draft with errors, or that does not resolve); `changed`: the paths
  that differ from the saved files; `files`: the draft's files, own first;
- `diagnostics`, `errors`, `warnings`: from `resolveModel` and `checkModel` after each change (with the
  suite's methods; a file that does not resolve gives the resolver's diagnostics);
- `model`: the draft resolved, or the last that resolved (`current` says which): Design shows it;
- `canUndo`, `canRedo`, `behind` (the saved file changed since the draft was started), `persistent`.

Changes: `draft.set(path, json)` takes a whole new file (parsed JSON) for a path of the model's files, as one
step; `undo()`, `redo()`, `discard()` (a step too, so it can be undone), `markSaved(path)`. Drafts are kept in
IndexedDB (`metascape`/`drafts`, one record per model, written 300 ms after a change and when the page is
hidden), with their undo and redo steps, up to 100. Where IndexedDB is missing or fails they are kept in
memory. `DraftBar` shows the status, its problems, Save and Discard, and registers Undo, Redo, Save and
Discard as commands (Design only); it is the one control added.

**Saving** (`saveDraft(draft)`). A draft with errors is refused. In `npm run dev` each changed file is sent to
`dev-save.ts`, a Vite plugin with `apply: 'serve'`, which writes only to a `.mscape.json` file that already
exists below `models/mscape` (no new files, no links, no `..`), only content that parses as a JSON object and
resolves with the other model files of its suite's folder as bases, only from a JSON `POST` whose origin is the
dev server's, and writes the whole file or none. After a write the file is the draft's saved file. Vite then
reloads the page, as it does for any change to a model file; the address and the draft are kept, so Design
shows the same. In a built Studio each changed file is downloaded. The text is `serializeFile(json)` (two-space
JSON and a newline, as most files are); `saveDraft` takes another `serialize`, for the editing core's.

**Run runs the draft** (`runModelOf`). With no errors the draft is compiled from its files and run, and the top
bar says "Running the draft"; with errors the saved model runs and says so. A change of the draft restarts Run.

**Moving between Design and Run** (2026-11-27, from the owner's review: no live run panel inside Design, too
cluttered; instead put the run controls by the Run/Design switch and give a quick way to run with changes).

- **The run controls are in the top bar,** after the Run/Design switch: play, step, restart, speed, the time,
  why the run ended, "Restart to apply" and the seed. The row under the world is gone, so the controls are in
  one place in both modes. Present keeps them in its own header, larger.
- **Design shows one play button** in the same place as Run's. It opens Run with the draft and plays it; Space
  does the same. While the draft has errors it is dimmed and says "Draft has errors". The Run segment still
  opens Run paused.
- **What runs is beside the time in Run:** "Running the draft", or "Saved model · draft has 2 errors" (or
  "· draft does not compile") in red, which opens the list of problems. Nothing shows while there is no draft.
  The sentence that said the saved model runs is now only in that status's tooltip.
- **Each mode comes back to where it was left:** Run to its run (seed, parameters, rules, as before), Design to
  its act and selection (`lastDesign` in `shell/ModelMenu.tsx`). Run restarts when the draft changed, as before;
  the run's period is not kept across a switch.
- **Narrow windows:** below 1280 px the "Library" word, the suite name, the speed read-out and the seed are
  hidden (the logo still goes home, the slider still sets the speed, the seed is still in the address), so the
  controls and the status fit at 1000 px.

**Choices.** Files are not formatted with Prettier (see the questions above). Saved files not saved by an
editor's serializer may differ in layout from the original. The Library and addresses now find a model by its
place in its suite, not by its name, so that a saved label does not lose the model.

# Editing core: what was built

Status: **built** (2026-11-26), by session `edit-core`, on "What an edit changes", "Operations" and "Files
on disk" above. In `@metascape/spec`: `packages/spec/src/edit/`, and origins in `metamodel/resolve.ts`.

**Origins.** `resolveModelWithOrigins(source, { bases })` gives the same model as `resolveModel` and
`origins`: for every path of the flat model (each key of each object, down to arrays and values, which are
not divided), the `file` (model ID), the `keys` in that file (`['replace', 'agents.sugarCell.acts.growBack',
'targets']`), the path it is `defined` at before agent types are made flat (an overlay's paths), and, for an
inherited element, `inheritedFrom` (the type's path, `person`). Checked over every model in the repo.

**Editing.** `openModel({ text, bases })` resolves the model being designed (bases as text or JSON) and gives
`model` and `origins`; `applyEdit(open, edit)` gives `{ ok: true, text, file, added? }` (the changed file as
text and JSON, and the path of an added element) or `{ ok: false, reason }`. The caller opens the result again
and checks it. Edits, all by flat paths: `set` (a field, or a whole element that is there), `add` (to a record,
the ID made from the label), `remove` (an element or a field), `addAct` (after an act, or between it and one
of its targets), `connect`, `disconnect`, `removeAct` (with the lines into it), `orderRootActs`.

- Plain files are edited in place; in an overlay a base's element becomes a `replace` (or `add`, for a field
  the base lacks) at the path of what changed, or a `remove`; what the overlay adds or replaces is edited in
  its entry. Removing an overlay's `replace` entry removes the base's element too.
- What a type inherits is edited where it is defined, and what it names of the type it is seen in
  (`citizen.calm`) is written in the defining type's terms (`person.calm`). What is added to a type is its own.
- A new act's `selected`, if not given, is the selection of the act it follows (that act, if it is a root
  act, select or create; else its `selected`). A new ID is unique among the record and the records of the
  types that extend its type (`walk2` on a cop, whose `walk` is inherited).
- `connect` refuses a loop, a line into a root act, and a line between acts defined in different types.
- `orderRootActs` in a plain file moves each root act with the acts written after it (and rewrites
  `execution.rules` if there is one); where root acts come from a base or a parent type, only the rules can be
  ordered, by the agent's own `execution.rules`.
- An edit whose file would not resolve is refused with the resolver's message.

**Text.** `printJson(json, text?)` lays a file out. With the file's text, an unchanged file is the same bytes
(checked over every `*.mscape.json`), keys keep their order, and what did not change keeps its line breaks;
what is new is laid out as Prettier lays out JSON with the repo's `.prettierrc.json`, and a file Prettier laid
out stays Prettier's. The layout is Prettier's JSON printer redone (fits, propagated breaks, filled numbers,
kept blank lines), so it is the same in the browser with no formatter; the tests check it against Prettier
on every model file. New keys go in the order the files use (see the questions). `saveDraft` can take
`(json) => printJson(json, savedText)` as its `serialize`, which needs the saved text of each file: the
catalogue gives JSON only.

**References.** `referencesTo(model, path)` lists the fields (`agents.individual.acts.transmitted.inputs[0]
.evaluate`) that name an element or anything within it, from outside it: targets, selections, attributes,
options, evaluates, agents, spaces, the rule order, a default option, a space's dimensions.
`indexReferences(model)` builds the index once. Studio's `relations.ts` stays as it is: it relates acts to
what their fields show, for highlighting; this is every field that names an element, for removing.

**Not built.** Renaming IDs, overriding an inherited element in one type, and moving an element to another
record (an act added after a group's member goes into the agent's acts, not the group).

# Editing UI: what was built

Status: **built** (2026-11-26), on "Editing in Design" above, the editing core and the drafts. In
`apps/studio/src/design`: `editor.ts` (`ModelEditor`), `edit-ui.tsx` (the picker, label text, adding acts,
refusals), `ItemSheet.tsx`, `Hierarchy.tsx`, `ActGraph.tsx`, `choices.ts`, `paths.ts`, `structure.ts`.

**One way in.** Design opens the draft's own file with `openModel` after each change (`ModelEditor.of`); every
control makes `applyEdit` edits on it, chained when one gesture is several edits, and the result goes into the
draft with one `draft.set`, so each gesture is one undo step. A draft that does not resolve is shown as the last
model that did, and nothing is edited until it is undone or discarded. A refused edit says why in a note under
where it was tried, until the next click.

**File text.** The catalogue gives each source file a `loadText` (a `?raw` glob, `modelTexts`, looked up by the
same path as the file's JSON, so a suite still reads only its own folder). A draft holds each file's saved text;
`draft.textAt(path)` is `printJson(json, savedText)`, which both editing and `saveDraft` use, and a save makes the
written text the saved text. Checked: an edit saves as a one-line diff, and undoing it and saving again gives the
same bytes. The dev endpoint gave a plain file the other files of its folder as bases, and refused Epidemic,
whose variants share its ID; it now gives bases to an overlay only, as the catalogue does.

**Acts in the graph.**

- A field (or an operator's symbol) is changed by clicking it (owner, 2026-11-27: one click): a
  list of what fits there, filtered by typing. For a value: the options of the states the act names, the
  attributes of the act's selection and of each selection upstream (choosing another selection's attribute
  names it), parameters, the rule's evaluates and the library's constants; a typed number, `true`, `false` or
  quoted text is a literal. For an attribute: the selection's attributes and the parameters. For a function:
  logical ones for a query, all for an evaluate; its inputs are kept, and padded where it needs more. Agents,
  spaces, and the selections upstream where those are named.
- An act's selection is changed the same way, by a click, in its header. A double click on the header edits its label and
  description; the rule's title and an evaluate's name are its label.
- A block has ports, small dots on its bottom edge where its flows leave (at its lane centres where none
  does), shown on hover and on the selected block: a click on one adds an act after it (query, evaluate,
  set, select, create, all, any, none, move, die, leave), a drag to another block connects them. A selected line has `+` (an act
  between) and `×` (remove the line). Backspace or Delete removes the selection.
- The layout is redone after each change; nothing is placed by hand.

**Structure in the hierarchy.** Each group of an agent, scape, space or style has `+` on its heading (an empty
group shows on the selected item): a row with the kind and a label, Enter adds. The selected item has `×`, and
its own fields under it: label and description; an attribute's type, default, min and max, or options and
default option; a space's kind, dimensions, border and neighborhood. An agent's rules are put in order by
dragging them, or with Alt+↑ and Alt+↓.

**Where elements come from.** From `origins`: an element from a base is muted in the hierarchy and its block's
border is dashed, with "From <base>" (or "Changed here, from <base>") in the tooltip; an inherited one has
`↰ <type>` beside its kind in both places.

**Problems.** Each diagnostic is placed by its path (`placeOf`): on the field it names (an underline, red or
amber, the message in its tooltip), else as a dot in the block's header; in the hierarchy as a dot on the item,
an act's on the rule whose graph holds it, and a faint dot on a closed item holding one.

**Checked** in `npm run dev`, dark and light, at 1728 px and at 900 px (the browser was fullscreen, so the narrow
window was the page held to 900 px): Epidemic's Transmission (a set's option), Sugarscape II-2 (the growback's
function and an input, written into the overlay's `add` entry), Civil Violence I's `person` (a query added to
the inherited walk, which the cop's walk shows too) and citizenStyle's `look` (a colour). Each ran in Run as the
draft and was undone; `git diff models/` is empty.

**Not built.** Editing a schedule's start, interval, priority and pick, a cause's result, a build act's agents,
multi-values, vectors (shown, not edited), a border that follows an attribute, a style's kind, an agent's
`extends` and `abstract`, groups, and the number of a space's dimensions. Method acts show as before.

# Navigator and detail view: what was built

Status: **built** (2026-11-27). In `apps/studio/src/design`: `Hierarchy.tsx` (the navigator),
`Detail.tsx` (new), `ItemSheet.tsx`, `LevelTag.tsx`, `editor.ts` (`extendsOf`), `DesignPage.tsx`. This
replaces "Structure in the hierarchy" under "Editing UI: what was built", and the hierarchy's part in
"Levels: what was built", where they differ.

The owner (2026-11-27): "The hierarchical nature of Scapes is paramount. (See paper if this isn't clear.)
So this structure must be preserved. But the attributes should not show in the left hand view, but instead
in the detail view. Make the left hand view purely a navigator, no in place editing. Rules will be
selectable as children of scapes." On `extends`: "Models are strictly hierarchical. The only question is
what to do about extends. I think we can just indicate that clearly in the structure view."

The paper (Parker, "Ascape: Abstracting complexity", 2001) has a model as a composite: every scape is an
agent of the scape above it, the root is just another scape, and rules belong to scapes and run across
their members.

**Three panels.** The navigator on the left, the graph in the middle, the detail view in a fixed panel on
the right. All three are resizable, as before.

**Navigator.** The root scape, and under each scape or agent, in this order: its root acts in rule order,
its spaces, value layers, agent types and scapes, and styles (a style's acts under it). No group headings,
no attributes, no `+`, `×`, sheets or dragging. Each row is a label and its kind; an abstract type's kind
is `abstract`, a type that extends another says `extends Person`, and an overlay's model `extends
Sugarscape II-1`. What a level takes from below is muted with `↰`, an override is marked `⇄` in the accent
colour, both as the mark alone, the level's name in the tooltip (the type's row already names it). So
under Citizen, Place and Random Walk are `⇄` and Grievance is its own; under Cop, Random Walk is `↰`. The
types a change reaches (`↳`, `⇄`) are marked as before. An attribute is not in the navigator, so what is
said of one (related to the selection, a problem) is shown on its owner's row.

**Detail view.** It shows a scape, agent, space, value layer or style, chosen by the selection:

- the element itself when it is selected;
- for an attribute, its owner, with the attribute's fields open under its row;
- for an act, from the navigator or the graph, its owner, with the rule it is in marked: its block is where
  it is edited, so the detail view shows what it belongs to and, marked, the attributes it reads and sets;
- for a function, or nothing selected, the owner of the rule shown.

At its head: the kind, the level mark in full (a click goes where the element is defined), and, when the
element itself is selected, its one control (×, Override, Remove override). Then its fields: label, ID,
`Extends` (a link to the parent type or the base model; not editable, as before), a space's kind,
dimensions, border and neighborhood, and the description. Then its records, each with `+`: Parameters (the
root scape's attributes) or Attributes, a row each with its default and type; Acts, in rule order, put in
order by dragging or with Alt+↑ and Alt+↓; and Spaces, Value layers, Agents and Styles, whose rows select
the element. A selected attribute or act row has the one control. Rows of what is taken from below are
muted and carry the mark alone; the selected row shows the level's name.

An option list shows the options' labels; an option's ID is in its tooltip, and option IDs are no longer
renamed here (the old field showed the ID in place of the label at the sheet's width). Removing an element
leaves what held it selected.

**Highlighting.** Unchanged in `relations.ts`: what is related to the selection is marked in the navigator
(an attribute on its owner's row), in the detail view's rows, and in the graph.

**Checked** in Studio at 960 × 617 px, light and dark: Civil Violence Model I (State's default set, Check
Jail moved down with Alt+↓, an act selected in the graph showing Citizen with Jail periods left marked,
Cop's Random Walk overridden and run as the draft, an attribute added, given a default and removed),
Epidemic (rules reordered by dragging; City's border, neighborhood and label), Sugarscape II-2 (base
parameters locked; Max vision's default overridden alone and set; a locked space's mark opened II-1's Design
with it selected), ABCDEF Diffusion (vector defaults, a style). Each was undone; `git diff models/` is empty.

# Look and feel: what was built

Status: **built** (2026-11-27). Tokens and type in `apps/studio/src/styles.css`; the act graph in
`design/ActGraph.tsx` and `design/metrics.ts`; the Library in `library/`.

The owner (2026-11-27), on the whole of Studio: "There is something sterile and unwelcoming about the
whole design. Note that we should design for daytime mode as primary." On the act graph, rejecting a
redraw of acts as one-line rows: "I think it's overly complicated feeling. They should stay as draggable,
selectable components. One thing to consider is the semantics of Any and All. I think we might as well
just say OR and AND. And I don't think we need full width. But we do need to make selection relationships
much more clear. And fields should be in the same vertical lanes as they are now. Really, I just wanted to
make the existing structure look better."

**Palette, daytime first.** Neutrals are a stone grey with a slight warmth (hue about 100, low chroma), not
Tailwind's blue-greys and not cream. Text is a blue-black ink; secondary text is a warm graphite. The one
accent is an ink blue, darker and quieter than the violet it replaces, used for play, focus and the current
choice. The dark theme is the same desk at night: warm charcoal surfaces and paper-coloured text. The act
graph and the world sit on a slightly darker `stage`, so blocks and pictures read as sheets on a desk.

**Type.** IBM Plex Sans and IBM Plex Mono replace Geist: a humanist grotesque with a technical lineage
reads warmer at 12–13 px and has a real italic, which the act notes use. Plex Sans has a width axis; the act
graph's fields, notes and scope labels are set semi-condensed, so more of a name fits. Headings that name a
kind or a section (an act's kind, the detail view's Attributes and Acts, chart and parameter groups, menu
groups) share one small-capitals style, `caps`.

**Surfaces.** Borders, not shadows; a shadow only on what floats (menus, popovers).
Corners are smaller everywhere (2–8 px) through the theme's radius tokens.

**Library.** A suite is a plate, not a card: the picture framed on the stage colour, and its name, summary
and source beneath it on the page. Hover outlines the plate and underlines the name.

**Act blocks.** The same blocks, rows and lanes, laid out by the same code.

- The kind is the block's heading, in sentence case at the small size: `Query`, `Set`, `Evaluate`; `And`,
  `Or` and `Not` by their names, here and in the add menu.
- The acting agent is named once, on the root block. A block acting on a selection scope has an edge in
  the scope's colour, and names the scope where the flow comes to it from another selection; inside the
  region, the region's label names it. A block on the acting agent has no edge. Its selection control
  still appears on hover and on the selected block, for editing. (Superseded: every block names its
  agent, and no block has an edge; D17, D18 below.)
- A field is as wide as its name, up to the width of a block one lane wide, so "Movement Drift
  Probability" is no longer cut. A block's fields fill its own width, so a block spanning two lanes
  reads `Movement Draw < Movement Probability` on one line. A closing bracket or comma stays on the line
  of what it follows. Widths are estimated from the text, not measured, so a rule always lays out the
  same way; the estimate uses Plex Sans's advance widths, measured once (2026-12-02).
- References take one form (2026-12-02, replacing shapes and pills): every reference to a model element
  (agent, scape, space, attribute, parameter, act) is a faint fill, its kind in the tooltip; an evaluate
  adds a heavy left edge. Options, literals, constants and functions are plain text, without italics or
  monospace. No reference has a dashed outline.
- A field read from a scope, or naming one, takes the same fill in the scope's colour; where that is not
  the block's own selection, the scope's name leads the field, set off by a rule. (Superseded in part:
  the name still leads, but fields take no scope colour; D18 below.)
- Selecting (2026-12-02): the selected block has a 2 px ring in the accent, offset 1 px, with no shadow,
  and its flows are drawn in the accent at normal weight; fields naming the selected element are ringed in
  the accent too, except the selected act's own name. Related blocks have an ink outline; the rest stay
  readable at 65% (was 40%). The region of the scope the selected act works on is drawn heavier.
- Regions are an opaque pale tint of their colour, so they read clearly on the stage in both themes.

# Act graph: second pass

Status: **built**, 2026-12-02 (commits 0cb0edb, selection; fe9c005, layout); D6 and the scope colours
changed on the owner's first review, 2026-12-03 (see "Owner review" below). The owner, on the act graph after the look pass: "still seems very complex
and fiddly. There are some strange and counter-intuitive decisions about when to show selections." He
asked for a full review and a spec, built without waiting for him, with each judgement noted for review
together, and said not to treat earlier notes on the graph's UX as settled. Every decision below is
numbered and is the coordinator's, not the owner's; where one reverses an earlier note, it says so.

Reviewed in Studio, light theme, 1500 px: Epidemic (Movement, Transmission), Demographic Prisoner's
Dilemma (Random Walk, Play Neighbor), ABCDEF Diffusion (Decide).

## What the review found

1. **Opening a rule selects it, out of sight.** A tab selects its root act, but the graph draws no ring on
   the root block, while Structure, Details and the tabs mark everything the rule refers to. The
   selection shows everywhere but where the reader is looking.
2. **A click on a field does three things.** It opens the field's picker, moves the selection from the
   act to the element the field names, and marks that element's uses in the graph, the tabs, Structure
   and Details. The block being edited loses its ring while its picker is open.
3. **Five marks at once.** The selected block (accent ring), related blocks (ink outline), the rest
   dimmed, fields ringed in the accent, and one region drawn heavier. With Status selected, Status,
   Susceptible and Exposed are all ringed.
4. **Selection labels follow a rule the reader cannot see.** The acting agent is never named; a scope is
   named on the first block after its region and not again; inside the region, not at all. Elsewhere
   the label appears on hover, as a hidden control: a click on the empty right of a header opens the
   selection menu instead of selecting the block.
5. **Fan-outs make wide, empty blocks.** An act spans the lanes it fans out to: Play Neighbor's rule
   block is three lanes wide for one line, and its queries two lanes each. A block's width says nothing
   about what it holds.
6. **Evaluates always break after `=`.** `sites =` / `Width * Height` takes two lines that fit on one.
   A long name pushes `=` onto a line of its own (Play Neighbor: four lines for `a = b + c`).
7. **Related tabs look current.** A tab whose rule uses the selection gets a bar like the current tab's
   underline: with Status selected, five tabs look open.
8. **A tab's × removes the rule.** On a tab, × reads as close.
9. **The rule's title is edited with one click**, every other label with a double click.
10. **The thumbnail covers blocks** whenever the graph is a little larger than the view.
11. **A selected select names the acting agent** ("Individual") beside its own fields, `Individual in City`.

## Decisions

### Selection

- **D1. Showing a rule is not selecting it.** A tab shows its rule and nothing is selected. The root
  block is selected like any other block, by a click, and ringed like any other. (Reverses: a tab
  selected its root act, and the root block was never ringed.)
- **D2. One mark for the selection.** The selected block or line has the accent ring; its own lines are
  in the accent. No ink outlines, no dimming, no heavier region. (Reverses the look pass.)
- **D3. A click on a field edits it, and selects its block.** The picker opens and the block keeps or
  takes the ring. The element the field names is not selected. (Keeps the owner's one click to edit,
  2026-11-27; reverses: a field's click selected the element it names.)
- **D4. Uses are asked from the definition.** Selecting an attribute, agent or space in Structure or
  Details rings each field naming it in the graph and marks the tabs whose rules use it. A selected
  act rings the fields that name it (where an evaluate's value is used, a selection named).
- **D5. Hover shows occurrences, in the graph only.** Pointing at a field darkens the fill of every
  field naming the same element, itself included; an evaluate's own name is one of them. Hover
  changes nothing else, in the graph or outside it. (As built on 2026-12-02 a ring in ink, and an
  outline on the evaluate's block; changed on the owner's review, D20.)

### What a block shows

- **D6. Every block names the agent it acts on, always.** In its header, right, in plain text: the
  acting agent's name ("Individual") or the select's label ("Potential Exposure"), inside the region
  and out. Nothing appears on hover. (The owner's first rule, "every act shows its selection". As
  built on 2026-12-02 a block on the acting agent named nothing; the owner reversed that, D17.)
- **D7. Controls are on the selected block.** Its selection label is the control that changes it, and
  its one control sits at its top right (D8). A block's port shows only while the pointer is over the
  block (the owner's decision, D19).
- **D8. The selected block has one control**, as a selected row in Details does: × removes it; for an
  act taken from below, Override or Remove override. Delete and Backspace still remove.
- **D9. No × on tabs.** A rule is removed from its block. (Reverses: the selected rule's tab had ×.)
- **D10. Labels are edited with a double click**: a block's header or note, and the rule's title.
  (Reverses: one click on the rule's title.)

### Layout

- **D11. Every block is one lane wide.** A fan-out leaves its block at one port, bottom centre, and
  divides in the gap below; lines into a join meet in the gap above it and enter at its top centre.
  Rows and lanes are found as before; a block sits in the first lane of what was its span, and the
  rest of that span stays free. (Reverses: an act spans the lanes it fans out to, a join the lanes
  that feed it. The block's place within its span changed on the owner's review, D23.)
- **D12. Lanes a little wider**, so that a comparison of two names fits on a line more often.
- **D13. An evaluate reads `name = expression`**, on one line when it fits. `=` and a set's `←` stay on
  the line of what they follow, so a long name is cut to leave room for them. (Reverses: a line break
  after `=` always.)
- **D14. The choice is marked once per exit**, on the line where it leaves the region.
- **D15. The thumbnail shows only when the graph is a quarter larger than the view**, in either
  direction.

### Tabs

- **D16. A tab whose rule uses the selection** has its label in the accent colour, not a bar.

## Not changed

One form for references; scope colours, regions and their labels; `OR` and `AND`; ≠ ≤ ≥; a port's
click adds an act and its drag connects; a selected line's `+` and `×`; one scale; automatic layout.

## What was built

- **Selection** (`ActGraph.tsx`, `DesignPage.tsx`, `ActTabs.tsx`, `relations.ts`). A tab's address has
  `act` and no `sel`. A rule's own block selected relates to what its fields name, as any act does,
  not to everything its graph names. A picker closed lets go of its field's mark. Selecting a select rings the scope name on
  every block that acts on it. An option field is ringed with its attribute, since it names it.
- **Layout** (`layout.ts`, `metrics.ts`, `reading.ts`; built by a second session). Blocks 296 px wide,
  lanes 320 (were 248 and 272). The lines from one act share a track in the gap below it, the lines
  into a join a track in the gap above it, and tracks keep clear of scope regions and choice marks.
  The layout test follows the lines as drawn from each act and checks they lead only to its targets.
- **Checked** in Studio at 1500 px, light and dark: Epidemic's Transmission and Progression, Demographic
  Prisoner's Dilemma's Play Neighbor, ABCDEF Diffusion's Decide. Design tests, typecheck and lint pass.

## Owner review

2026-12-03. On D6 as built: "I don't like visual rules that silently obscure or hide things. It's
really confusing." And on scope colour: the select's region was coloured, the blocks acting on its
selection were coloured too (their selection name and the fields reading it), and each of those blocks
had a bar on its left in the colour as well.

- **D17. Every block names its agent** (the owner's decision). A block shows what it acts on in words;
  no mark stands for it by being absent. A select names the agent that makes it ("Player"), since that
  is its selection; what it selects is its first field ("Player in Game Space").
- **D18. Colour marks the region and nothing else.** The select and its queries are a region in its
  colour, with its label and the choice pill. Blocks have no coloured bar; a block's selection name is
  plain text like any other; fields are not filled in the colour. A field reading another agent than
  its block's says so in words, its prefix ("Other Player | Cooperate"), as before. (Reverses the look
  pass's edge in the scope's colour and the scope fill on fields.)

Then, on the open questions: ports "Hover only"; on the hover marks, "You ring the button when you're
over it, that makes no sense it looks like it turned into a button"; and "Obviously fix the tab strip".

- **D19. A port shows on hover only** (the owner's decision), the selected block's too, in the same
  neutral form as every other.
- **D20. A ring is the selection's mark alone.** What points at the element under the pointer is a
  darker fill (`line` in light, `line-strong` in dark) on every field naming it, the one under the
  pointer included, as an editor marks a symbol's occurrences. No block is outlined on hover.
- **D21. The tab strip wraps.** Tabs that do not fit go on to another row, so every rule is in sight;
  the add button follows the last row. (Reverses a strip that scrolled sideways with no scrollbar.)

Then: of a field's click selecting the element it names, "why the heck would you want to do that…
don't do that"; and to centring a block over what it fans out to, yes.

- **D22. A field's click edits the field** (the owner's decision): it selects the field's block and
  opens its values, as built (D3). An element's uses are seen by selecting it in Details or Structure.
- **D23. A fan-out is centred over what it fans out to**, the first and last of its targets (or of the
  lanes kept for lines to joins), as in a drawn tree; a chain runs straight down over what it goes on
  to, so a block can sit half a lane over. A join stays over what follows it. A line that passes rows
  between its ends runs straight down into its target, or straight on from its source, where no block
  or scope is in that column over those rows, and turns once; otherwise it keeps to the lane kept free
  for it, as before. A graph opens scrolled to its root, which may now be well to the right.
  (Reverses D11's "first lane of its span".) Navigations within Design keep every panel's scroll, so
  the router no longer carries one rule's scroll over to the next.

## Open for the owner

- A selected select rings its name on every block of its scope: informative, but five or six rings
  at once in a long scope.
- A join sits over what follows it, not centred under what feeds it (Transmission's OR sits under
  the first of its two queries).

## Owner review: details

2026-12-07. The owner listed oddities the review had missed. Each is decided by him unless marked.

- **D24. A click edits a label shown** (reverses D10). The rule's title, a block's note and a
  region's label open the act's label on one click, with a hover fill as a field has; a click on the
  header of the selected block does too. A new select's region label is how it is named.
- **D25. A block's selection name is in its region's colour** where it acts on a select or create
  (reverses D18 for the name only). The acting agent stays plain.
- **D26. A join lines up under the act whose fan-out it closes**, and what follows it runs straight
  down under it, unless a block or line is in the way (amends D23's "a join stays over what follows
  it").
- **D27. The selected act's flow is in the accent**: the lines from the root to it, and on from it to
  what nothing else leads to. (Was: only the lines into and out of the selected act, which looked
  like a rule about joins.)
- **D28. No bar on an evaluate's name.** Its tooltip says what it is. (The coordinator's reading of
  "I don't understand what the bar is for".)
- **D29. Pickers offer what fits.** A value fits the type the field takes: the input's prototype or,
  where that takes anything, the first input's type (`Status == …` offers Status's options), a set's
  value the attribute's. An operator or function must take the first input as it is; one taking no
  input is not offered.
- **D30. Popups.** The current value is filled and scrolled into sight; no other item is filled until
  the pointer or keys move. A box to find in shows only past 30 items, or to type a value where one
  fits. Group names are small capitals under a rule.
- **D31. Removal shows what it takes.** With the pointer on a block's ×, every block the removal would
  take out of the graph is red, worked out by making the removal on a copy of the model.
- **D32. Edits keep the graph's shape** (2026-12-08). Removing Epidemic's Exposure Ends moved the
  Ands it shared to their other inputs, and every lane after them shifted: the whole graph looked
  redrawn. Animation alone would not fix that. While a rule is open, each layout starts from where the
  last left its acts: an act still in the graph keeps its row and lane, moving down only when an act
  above it now reaches its row, and aside only when another block is in its place. A removal leaves a
  gap. A new act goes where the layout would put it beside its first input, or the nearest free place.
  A line past rows keeps its lane where that is still clear. An act taken out and put back (undo)
  returns to its place. Opening a rule lays it out afresh, and nothing is stored: a reload redraws it.
  This narrows "the same model always lays out the same way" to when a rule is opened.
- **D33. Block controls on hover** (2026-12-08). A block's × (or override control) and its port show
  together, on the block under the pointer and on the selected one; the port is a circle with `+`,
  matching the ×. Reverses D8's "the selected block has one control".
- **D34. The rule's own agent is a region too**, in the first colour of the palette, labelled with the
  agent ("Individual"); selects and creates take the other colours. Every block's selection label is
  in its region's colour, set as the region labels are (small, semibold, tracked).
- **D35. A selection named in a field is in its region's colour**: a Move's destination, and the
  selection an attribute is read from.
- **D36. Every field is a fill.** Before, references to model elements were filled and values, options
  and functions were plain text, a rule nobody could see. Now the fill means a field; its kind is in the
  tooltip. Operators (`==`, `<`, `=`, `←`) and words (`in`, `to`) stay plain.
- **D37. A select's take is its first field** ("one Individual in City"), chosen from one, all and
  nearest; a take that needs a value (minimize, maximize, draw, sample) is shown and kept but not yet
  set here. It replaces the mark on the line leaving the region, which could not be changed and sat on
  the port.
- **D38. Borders, not regions.** The box drawn around the rule block and each select added nothing a
  block could not say itself. Each block's border is now in the colour of the selection it is in: the
  one it makes (the rule, a select, a create) or the one it acts on. A select or create names itself
  on the line under its kind, in its colour; a click edits it. The room the layout kept for region
  boxes and their labels is gone. Supersedes D34's region for the rule's agent.

# Every act in a flow: what was built

Status: **built** (2026-12-09), on the owner's reversal in `docs/dataflow-review.md` ("Reversed
(owner, 2026-12-09): every act is in a flow"). Replaces the parts of "Studio, built" there that hung
named acts below their users.

- **A tab draws its root's flows** (`tab.ts`, `layout.ts`). The acts are those its root reaches by
  targets and by a select's `else`; every line goes down from the root. No act hangs below the act
  that uses it, and no line goes up. Boids' Steer is one DAG: Steer, the boid's own velocity,
  Crowding and what is worked out on each boid in it, Separation, Neighbours and theirs, Alignment
  and Cohesion, and down to the sets of next heading and next velocity.
- **What stays a reference** is shown as text in the field that names it, as every evaluate is: an
  evaluate worked out on each candidate of a select's `where` or `by` (Boids' `flockGap`), and what
  a derive's value names (`closestDistance`). Removing an act removes the references only it names
  (`relations.ts`).
- **A port on every act** but a derive, evaluates included; it adds any kind of act after it. An act
  added after an evaluate uses it in its first value field: a set's value (on an attribute whose
  type fits it), a query's or evaluate's first input. After an aggregate, the new act is on the
  agent that made the select.
- **New › Evaluate** in a value field's picker adds an evaluate (`add` of the field's value and 0)
  just before the act in its flow, and puts it in the field. In a derive's value it is added
  outside any flow. An act with no single act before it refuses, and says so.
- **Checked** in `npm run dev` on Boids' Steer: the graph is one DAG from Steer down; a Set added
  after Angle(Wanted) sets Heading from it; New › Evaluate on Minimum's second input puts
  `Maximum speed + 0` into the flow above Minimum. Both were left as drafts.
- **Not built.** A select's `where` terms are still text, not edited by pickers. The upgrade made
  chains (`docs/dataflow-review.md`, departure 16); a modeller who wants side-by-side steps
  reconnects them by hand.

# Queries back: what was built

Status: **built** (2026-12-09), on the owner's rulings in `docs/dataflow-review.md` ("Queries back",
"Derives back to AMF's form"). Replaces "Every act in a flow" above where they differ.

- **D39. Queries are blocks again.** A select's block names what it selects ("Boid in Flock");
  each query after it is a block, take queries too (`All`, `Nearest`). (Reverses D37's take as a
  field.)
- **D40. The choice is marked once where the flow leaves the queries** (D14 again): one, all,
  nearest, minimize, maximize, draw or sample, in the select's colour, on the line from the last
  query or `and` of the region, with room kept for it in the gap below. A select with no queries
  is marked on its own line out.
- **D41. A derive has a flow and a port.** Its blocks are its flow; its value is the last evaluate
  the flow reaches. New › Evaluate adds to the flow, in a derive as anywhere.
- **D40 reversed (owner, 2026-12-11): no choice mark.** The take query blocks (`All`, `Nearest`, …)
  already say what the mark said, so the mark and the room the layout kept for it are gone. A select
  with no take query takes one agent at random, as before; nothing marks it.
- **Nothing stays a reference.** A tab shows every act its root reaches; the cardinality and `by`
  pickers are gone.
- **Checked** in `npm run dev`: Boids' Steer (Crowding and Neighbours, each Within and All into an
  And, marked `all`); Ascape Boids' Alignment Rule, where `flock`'s Distance evaluate comes before
  the query `Distance > 0`, then Within, Team and All meet in an And marked `all`; Epidemic's
  Transmission, which reads as the example above (Neighbor, marked `one`, then Susceptible and the
  draw); Boids' Derive nearest (Select Closest, Nearest, marked `nearest`, then Distance).
