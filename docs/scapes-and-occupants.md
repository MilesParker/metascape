# Scapes, cells and occupants

Status: **spec**, 2026-12-01, from a design discussion with the owner. Part 1 (the mscape metamodel)
is decided and **built** (2026-12-01; what building it found is at the end of Part 1). Part 2 (Design
mode's layout) is **built** (2026-12-02, on the owner's word to do it); what was chosen is at the end.

## How a model is composed

Decided. The owner, 2026-12-01:

- "Every agent is contained within a Scape, whether it is an agent within a List (vector) or a cell
  within a grid. Space just defines the structure of that scape."
- "An agent can exist in its own list (vector) as well as any number of scapes with more complex
  spaces by being an occupant."
- A scape with a space can hold several types of occupant, such as Cops and Citizens. Cells that can
  hold agents are HostCells. A HostCell can hold scapes too, since scapes are simply agents.

This is the composite of the Ascape paper (Parker, 2001, Figure 1: a root scape holding Players, a
collection of Player, and Lattice, a grid of Location host cells), and MetaABM and the engine already
build it:

- **An agent type in a scape stands for its own scape**, a list named by its plural label. The AMF
  Ascape generator makes one per type (`ScapeAspect.xpt`, `agent.scape()`), and so does our interpreter
  (`interpreter.ts:934`).
- **A grid is the scape of its cell agent.** The cell agent has no list of its own (`isHost` in AMF's
  `infer.ext`). Without a cell agent, the cells are plain HostCells.
- **An occupant stands on a HostCell.** `Scape extends CellOccupant`, in Ascape and in our engine, so a
  scape can be an occupant: Epidemic Regional's Cities stand on the cells of Regional Map.

What is wrong today is where the model says it. The cell agent and the occupants of a space are
written in a build act (MetaABM's `ABuildProjection`: `fillAgent`, `agents`), so they can only be found
by reading behaviour, and Design's navigator lists agent types and spaces side by side ("City:
Individual, Place, Map") when there are really two scapes (Map, a grid of Place; Individuals, a list
of Individual, standing on Map).

## Part 1: cells and occupants are declared on the space

Decided by the owner, 2026-12-01. History: the first mscape schema put this on the agent (`agent.space`,
`as: cell | occupant`); it moved into the build acts to follow MetaABM (`metamodel-review.md`,
"Structure"); now it moves onto the space.

### The metamodel

In `packages/spec/src/metamodel/types.ts` and `schema.ts`:

- `GridSpace`: `cells?: AgentRef` (the HostCell agent type) and `occupants?: AgentRef[]`.
- `NetworkSpace`: with a `size`, `cells?` and `occupants?` as a grid has them (cells only with a size,
  as `check.ts:1055` requires of `fillAgent` now). Without a size, `occupants?` are the agents that are
  its nodes. Optional: Population's `network` has no declaration and is made by its connect acts.
- `ContinuousSpace`: `occupants?`.
- `GeographySpace`: unchanged (not supported).
- Occupants are any number of agent or scape types (Civil Violence I's lattice: citizen and cop).
- **The build-space acts go**: `buildGrid`, `buildSpace`, `buildNetwork`, `buildGeography` and
  `BuildSpaceBase` (`types.ts:716-751`). Without their cells and occupants they hold nothing: in the
  42 base models none of the 45 has targets, uses `attributes`, or has anything upstream but its
  build root. The build roots (kind `build`) stay; they also hold the 59 create acts and the setup
  evaluates and selects. Remove each build-space act from its root's `targets`.
- `cells` and `occupants` are the owner's words and replace MetaABM's `fillAgent` and `agents`.
  Record this as a departure from MetaABM in `metamodel-review.md` (the paragraph at line 91 and the
  `ABuildGrid` row at line 145).
- `MODEL_SCHEMA_VERSION` stays 2, as for earlier metamodel changes: there are no migrations, and every
  model in the repository is rewritten in the same change.

### What reads it

- `model-index.ts:292`: `SpaceInfo.fill` and `members` come from the build acts; read them from the
  space. The interpreter needs nothing else: it gives a new agent its host from the index
  (`interpreter.ts:987`), and a move sets the host itself (`flows.ts:1842`).
- `check.ts:402` (the cells of a space) and `check.ts:1041-1078` (build-act checks): check `cells`
  and `occupants` on the space instead, with the same rules.
- **A new check:** an act that selects, moves or places an agent type in a space that type neither
  occupies nor is the cells of is an error. Work out which acts name both an agent and a space. Run it
  over every model: a new error is either a model bug, which you report to the owner and do not fix
  silently, or a wrong rule.
- `edit/references.ts:98` and `edit/fields.ts:107`: references and fields for renames and deletes.
- `runspec/measure.ts:56`.
- `metaabm/translate.ts:1385-1415` writes `cells` and `occupants` onto the space from `ABuildGrid`,
  `ABuildNetwork` and `ABuildSpace`; `metaabm/selections.ts:84`. The `.metaabm` inputs do not change;
  regenerate the translations checked in under `models/mscape/amp`.
- The examples in `packages/spec/src/metamodel/examples` (`life`, `schelling`, `stupid-model-1`)
  and the Foragers suite (`models/mscape/metascape/forager`).
- Studio: `apps/studio/src/design/reading.ts:89-92` and `486-497` (the build-space acts' labels and
  fields). Studio must build and show every model as before, less those blocks. No layout work: that
  is Part 2.
- Docs: `metamodel-review.md` as above; `mscape-pilot/sugarscape.md` and
  `mscape-pilot/civil-violence.md` mention `fillAgent`.

Unchanged, and out of scope: the engine refuses an agent standing on two grids or sized networks
(`model-index.ts:328`), a cell agent that is also an occupant, and an agent on a grid and in a
continuous space at once. These are limits of the implementation (Ascape's `CellOccupant` has one
`hostScape` and `hostCell`), not of the design, which allows any number. No current model needs more.

### The models

- In the 42 base models, move each space build's `fillAgent` and `agents` onto its space as `cells`
  and `occupants`, then delete the act: 34 grids, 8 networks, 3 continuous spaces.
- Three grids have no cell agent (Epidemic, Epidemic Contact, Epidemic Plague): no `cells`.
- Three overlays change builds:
  - Coordination Game Step 5 adds `wireFriends` (`friends`, `player`);
  - Sugarscape II-5 adds `fillNetwork` (`neighbors`, `sugarAgent`);
  - Sugarscape Spice II-1 replaces `fillLattice`'s `agents` and `fillAgent` (`spiceAgent`, `spiceCell`).

  Each changes the space instead. Overlays address elements by path (`resolve.ts`); check whether one
  can add to a list or must replace it.

- Convert with a throwaway script; do not commit it.

### Done when

- Typecheck, lint and every test pass. Tests are throwaway: rewrite or delete those about build acts.
- Every mscape model, base and overlay, runs exactly as before: run each with a fixed seed for some
  periods before and after the change and compare; they must match.
- Translating the twelve AMP examples reproduces the checked-in mscape models.
- Studio builds, and Design opens Epidemic Regional and Civil Violence I.
- The docs above are updated. Committed locally on `main`, not pushed.

### Working rules

- Sessions opened on `aiscape` share the `metascape` checkout on `main`: no branch switching, `git add`
  by explicit path, linear history (rebase, never merge), commit locally, do not push.
- Do the work yourself: no subagents or further sessions.
- Vocabulary: model, scape, rule; never simulation or sim; periodic and aperiodic, never wrap.

### What building it found

- Every model, base and overlay, runs as before: the state of every agent and every series, period
  by period, for 30 periods, seeds 1 and 2, interpreted and generated, is the same in all 102
  mscape models. Translating the twelve AMP examples gives the checked-in models, apart from the
  labels and descriptions edited since, as before the change.
- The new check finds no error in any mscape model. It covers 259 acts of the base models: 171
  selects of an agent type in a space, 1 create in a space, and 87 moves to a selection in a space.
  Root acts are not checked: a root act's `space` is where queries on its own agent look, and a
  scape's root act may name a space of its own. Neither are connect acts.
- It finds one error outside them: AMF's test model `TestMovement` (`packages/spec/examples/tests`)
  selects `basicMovementStateAgent` in `grid`, which its build grid act never places there (it
  places `basicMovementAgent` and `networkAgent`). A model bug in AMF's test file, left as it is;
  the test expects it.
- Population's `network` declares neither cells nor occupants and is made by its connect acts; the
  check takes such a network to hold whatever they link.
- Not quite as counted above: seven overlays change builds, not three. Sugarscape III-2, IV-d and
  IV-e and Bionland C also replace a build act's `agents`; each now replaces the space's
  `occupants` (overlays replace an array whole, so each overlay adds or replaces the space's
  `occupants` and `cells`). And Bionland C adds an evaluate, `each`, whose targets included the
  build act `fillTerritory`: it is dropped from them. Civil Violence II only lost a build act from a
  `targets` it replaces.
- Two build acts had descriptions (Civil Violence I and Sugarscape II-1 `fillLattice`, and Sugarscape
  Spice II-1 replaced its base's). What they said that the lattice's own description did not (the
  peaks of the landscape scale with its size) is now in the lattice's description.
- Eight build roots held only build-space acts and were left with no targets (Conway's Life, three
  Diffusion models, Norms, Population). The spec keeps build roots because the others hold create
  and setup acts; it did not count these. The owner had them removed.
- Changing a space's kind in Design's detail view rebuilt the space from a fixed list of fields,
  which would have dropped `cells` and `occupants`; it keeps them now. Design does not show them
  yet (Part 2).

## Part 2: Design mode

Status: **built** (2026-12-02), from this wireframe; see "Part 2: what was built". Canvas
https://claude.ai/artifact/8DiYBrj1qw1MsQcjhkTMR4, boards J ("Structure as scapes, a rule open") and K
("A grid selected"), on Epidemic Regional.

Decided by the owner, 2026-12-01:

- Three windows: **Structure**, the hierarchy of scapes; **Details**, below it in the same left area;
  **Acts**, on the right.
- An agent's root acts are chosen by a tab strip at the top of Acts, like a window selector.
- Details shows the selected element and nothing else. It is the editing panel, and it is where a
  scape's aspects are defined.

Still holding from earlier reviews (`model-editor.md`): a fixed panel for editing, never an editor
opened inside a list; no list shown twice; in Design, state is definitions only (name and type, and a
state's options), never values or defaults; act blocks stay as they are; daytime first.

Rejected in this round: Details listing the state of the scapes above the selection ("weirdly over
complicated"), and a single "On" field on an agent (an agent can occupy any number of scapes).

Proposed in J and K, for the owner to review:

- **Structure rows** name each scape by its plural label, with its structure beside it: `Individuals`
  `list of Individual`, `Map` `grid of Place`. A cell agent has no row of its own. Root acts are not
  in Structure: they are the tabs.
- **Details for a list scape:** Label (the plural label), Agent (the agent's label), Kind. Then each
  attribute as an editable name and a type; a state's options always shown beneath it, so nothing
  opens or moves when something is selected.
- **Details for a grid:** Label, Cells, Occupants (a list), Kind, Dimensions (Width × Height, the
  space's integer attributes), Border, Neighborhood, Multiple occupants. Then the cell agent's
  attributes.
- **Acts tabs:** the selected agent's root acts in model order; dragging a tab reorders the rules;
  the level marks (`↰`, `⇄`) go on the tabs; styles after a divider.

Open:

- Whether styles share the tab strip.
- Where an abstract agent type (mscape's `extends`; it has no population) sits in a tree of scapes.
- How a scape's parameter gets into a rule's block when Details shows only the selection.

## Part 2: what was built

Built 2026-12-02 in `apps/studio/src/design`: `scapes.ts` (the scapes of a model, read from its
outline), `Structure.tsx`, `Details.tsx`, `ActTabs.tsx`, `panel-ui.tsx` (what they share) and
`DesignPage.tsx`. The navigator (`Hierarchy.tsx`), the detail view (`Detail.tsx`) and the item sheet
(`ItemSheet.tsx`) are gone; `structure.ts` is now `new-element.ts`.

**Layout.** Structure over Details on the left (one column, split by a handle), Acts on the right: the
tab strip over the graph. The column is 340 px wide to start.

**Structure.** Rows as J has them: each scape's spaces (and value layers) first, then its agent types'
lists, in the model's order; a list is named by its plural label (else its label), a space by its label,
with `list of Individual`, `grid of Place` (a grid without cells is `grid`) beside it. A cell agent has
no row: its grid's row stands for it, and its attributes and acts are the grid's. Nothing is collapsed.
The row Details shows is highlighted; the selected row has the one control (remove, override, remove
override). `+` adds a scape (`agent`, `scape`, `grid`, `continuous`, `network`, with a label) to the scape
holding the selected row, or into the row if it is a scape. Removing a grid removes its cell agent too.

**Selecting.** A row selected shows its scape in Details and its agent's rules in Acts, opening on its
first rule. Selecting in the graph (an act, an attribute, an agent) changes Details and Structure, not
the tabs, so the graph stays. The address is as before (`act`, `sel`).

**Details.** As J and K, with these choices:

- A list: Label (the plural label; emptied, the label serves), Agent (the agent's label), Kind (`list`
  or `grid`: `grid` makes the agent the cells of a new 20 by 20 grid named as the list was). An
  abstract type: Label only, then Extends. Extends shows for any type that extends another, and for an
  overlay's model; a click goes to it.
- A space: Label; Cells (the cell agent's label, edited here since it has no row, and `×` for plain
  cells; without cells, a choice of the scape's agent types); Occupants (the scapes' plural labels: a
  click shows that scape, `×` on hover removes, `+` adds one of the scape's agent types; an unsized
  network's are its Nodes); Kind (`grid`, `continuous`, `network`, and `list` where there are cells: the
  space goes and its cells get their list back); Dimensions (the labels of the size attributes, `Width
× Height`); Border; Neighborhood; Multiple occupants. A network: Size, Directed, Multiple links.
- Attributes: the name (the label) and the type; a state's options under it, `×` and `+` on hover.
  The selected attribute (an input focused selects it, and highlights its acts in the graph) has the
  row's control. `+` on Details' heading adds an attribute to the scape's agent.
- Not shown: IDs, descriptions, defaults, bounds. An ID is in the row's tooltip, and **Rename ID**
  (F2, also in the commands) opens a field at the selected element: scape, attribute, act.

**Acts.** The tabs are the agent's root acts in the model's order, then, after a divider, its styles'
(a style's tab is the style's label; one tab per root act where a style has more than one). A tab taken
from a level below is marked `↰`, an override `⇄`; problems show as a dot. Dragging a rule's tab puts
the rules in order, as do Alt+← and Alt+→. The selected tab has the one control. `+` adds a root act of
any kind, or a style, which starts with one rule.

**The open questions, as chosen:**

- Styles share the tab strip, after the divider.
- An abstract type is a row in the scape that declares it, named by its label, `abstract` beside it; a
  type that extends another says so (`list of Cop, extends Person`).
- A scape's parameter gets into a rule as before: a field's list of values offers the parameters. No
  dragging.

**Checked.** Typecheck, lint, format and Studio's tests pass, and Studio builds. `scapes.test.ts` reads
every mscape model: every agent type has a row or is a space's cells, every act's agent has a row, and
each agent's tabs are its root acts; Epidemic Regional reads as J has it. `windows.test.tsx` draws
Structure, Details and Acts for every scape of every model through its editor. **Not checked in a
browser**: Chrome could not be reached from this session.

**For the owner:** descriptions are no longer edited in Design (the owner's list of aspects has none);
an option's ID cannot be renamed, since an option is not selected on its own; value layers cannot be
added (no model has one).
