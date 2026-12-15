// SPDX-License-Identifier: EPL-2.0
//
// Design: how a model is made, and where it is changed. Three windows:
// Structure, the hierarchy of scapes; Details under it, where the scape
// selected is edited; and Acts, its agent's root acts as tabs over the graph
// of the one chosen. Every edit goes through the editing core into the
// model's draft (../drafts).
import { useLoaderData, useNavigate, useSearch } from '@tanstack/react-router';
import { useEffect, useMemo, useState, type ReactElement } from 'react';
import { Group, Panel, type Layout } from 'react-resizable-panels';
import { readLocal, writeLocal } from '../lib/storage';
import type { ManifestModel } from '../catalog';
import { DraftBar } from '../drafts/DraftBar';
import type { Draft } from '../drafts/draft';
import { useDraftState } from '../drafts/registry';
import { useCommands } from '../lib/commands';
import { DesignButton, DesignTransport, ModelMenu } from '../shell/ModelMenu';
import { AboutAside, AboutButton, toggleAbout } from '../shell/about';
import { BarDivider, TopBar } from '../shell/TopBar';
import { ResizeHandle, SHEET, SHEETS } from '../ui/resize-handle';
import { AboutEditor } from './AboutEditor';
import { ActGraph, type LineKey } from './ActGraph';
import { ActTabs } from './ActTabs';
import { Details } from './Details';
import {
  attempt,
  EditorContext,
  RefusalNote,
  TextField,
  useEditor,
  useRename,
  type Spot,
} from './edit-ui';
import { ModelEditor, type Step, type Where } from './editor';
import { GoToContext } from './LevelTag';
import { agentKey, ModelOutline, parseActKey, type ElementKey } from './outline';
import { actPath, actsPath, agentPath, pathOfKey, placeOf } from './paths';
import { ModelReadings, removeActSteps } from './relations';
import { agentOfAct, firstTab, Scapes } from './scapes';
import { Structure } from './Structure';

export function DesignPage(): ReactElement {
  const { entry, source, draft, modelOfFile } = useLoaderData({
    from: '/models/$modelId/design',
  });
  const navigate = useNavigate({ from: '/models/$modelId/design' });
  // Design shows the draft: the model its files resolve to now (the last that did, if they do not).
  const state = useDraftState(draft);
  const editor = useMemo(() => ModelEditor.of(draft, state), [draft, state]);
  const model = editor?.model ?? state.model;
  const outline = useMemo(() => new ModelOutline(model, source.options), [model, source]);
  const readings = useMemo(() => new ModelReadings(outline), [outline]);
  const scapes = useMemo(() => new Scapes(outline), [outline]);
  // An element below goes to where it is defined: a type of this model, or a base model's Design.
  const goTo = (where: Where): void => {
    const sel = placeOf(where.path).key;
    if (where.kind === 'type' || where.file === editor?.open.id) {
      void navigate({ search: { sel }, resetScroll: false });
      return;
    }
    const modelId = modelOfFile.get(where.file);
    if (modelId)
      void navigate({ to: '/models/$modelId/design', params: { modelId }, search: { sel } });
  };
  return (
    <EditorContext.Provider value={editor}>
      <GoToContext.Provider value={goTo}>
        <Design
          key={entry.id}
          entry={entry}
          outline={outline}
          readings={readings}
          scapes={scapes}
          draft={draft}
        />
      </GoToContext.Provider>
      <RefusalNote />
    </EditorContext.Provider>
  );
}

const NO_KEYS: ReadonlySet<ElementKey> = new Set();

/** Where the width of Design's left column is kept, for every model. */
const WIDTHS_KEY = 'layout:design';
/** Structure's header and padding, and each of its rows, in pixels. */
const STRUCTURE_HEAD = 48;
const STRUCTURE_ROW = 28;

const ID_INPUT =
  'h-6 w-full min-w-0 rounded border border-line bg-surface px-1.5 font-mono text-small text-fg focus:border-accent focus:outline-none';

/** An element's ID, to be renamed: a field at the element until Enter, Escape or leaving it. */
function RenameBox({
  outline,
  path,
  spot,
  onClose,
}: {
  readonly outline: ModelOutline;
  readonly path: string;
  readonly spot: Spot;
  readonly onClose: () => void;
}): ReactElement {
  const editor = useEditor();
  const rename = useRename(outline);
  const id = path === '' ? (editor?.open.id ?? '') : path.slice(path.lastIndexOf('.') + 1);
  return (
    <div
      className="fixed z-50 w-60 rounded-lg border border-line bg-surface p-2 shadow-pop"
      style={{ left: Math.max(8, Math.min(spot.x, innerWidth - 248)), top: spot.y + spot.h + 4 }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) onClose();
      }}
    >
      <TextField
        label="ID"
        autoFocus
        className={ID_INPUT}
        value={id}
        onCommit={(to, element) => {
          rename(path, to, element);
          onClose();
        }}
      />
    </div>
  );
}

function Design({
  entry,
  outline,
  readings,
  scapes,
  draft,
}: {
  readonly entry: ManifestModel;
  readonly outline: ModelOutline;
  readonly readings: ModelReadings;
  readonly scapes: Scapes;
  readonly draft: Draft;
}): ReactElement {
  const search = useSearch({ from: '/models/$modelId/design' });
  const navigate = useNavigate({ from: '/models/$modelId/design' });
  const editor = useEditor();
  const [line, setLine] = useState<LineKey>();
  const [renaming, setRenaming] = useState<{ readonly path: string; readonly spot: Spot }>();

  const selection = search.sel;
  const requested = search.act ? `act:${search.act}` : undefined;
  const asked =
    requested !== undefined && readings.refsOfRoot.has(requested) ? requested : undefined;
  // An act that is not a root act shows the graph of a root act that holds it: the one asked for, if it does.
  const holding =
    selection?.startsWith('act:') && !readings.refsOfRoot.has(selection)
      ? asked && readings.refsOfRoot.get(asked)!.has(selection)
        ? asked
        : [...readings.refsOfRoot].find(([, refs]) => refs.has(selection))?.[0]
      : undefined;
  const graphKey = holding ?? asked;
  const selectedRow = scapes.rowOf(selection);
  // Acts has the agent of the graph asked for; else the selected scape's; else the first rule's.
  // A row with no rules of its own (a space) shows those of the nearest row above it that has some.
  const actsAgent = (() => {
    if (graphKey !== undefined) return agentOfAct(graphKey);
    for (let row = selectedRow; row !== undefined; row = scapes.parentOf(row)) {
      const agent = scapes.rows.get(row)?.agent;
      if (agent !== undefined && scapes.tabsOf(agent).length > 0) return agent;
    }
    const first = outline.firstRootAct();
    return first === undefined ? '' : agentOfAct(first);
  })();
  const tabs = scapes.tabsOf(actsAgent);
  const inTabs = (key: ElementKey | undefined) =>
    key !== undefined && tabs.some((tab) => tab.key === key);
  const shownKey = inTabs(selection) ? selection : inTabs(graphKey) ? graphKey : firstTab(tabs);
  const shownTab = tabs.find((tab) => tab.key === shownKey);
  // Details has the selected scape, else the one whose acts are shown.
  const subject =
    selectedRow ??
    scapes.rowOf(shownKey) ??
    (actsAgent === undefined ? undefined : scapes.rowOf(agentKey(actsAgent))) ??
    scapes.root.key;
  const subjectRow = scapes.rows.get(subject) ?? scapes.root;

  useEffect(() => {
    document.title = `${entry.name} · Design · Metascape Studio`;
    return () => {
      document.title = 'Metascape Studio';
    };
  }, [entry]);

  // Navigations within Design keep every panel's scroll: the router would otherwise carry the
  // last graph's scroll over to the next, which starts at its own root.
  /** Shows a root act's graph, with nothing selected. */
  const show = (key: ElementKey): void => {
    setLine(undefined);
    void navigate({ search: { act: key.slice(4) }, resetScroll: false });
  };
  /** Selects an element; a root act selected (its block) has its graph shown. */
  const select = (key: ElementKey | undefined): void => {
    setLine(undefined);
    if (key && readings.refsOfRoot.has(key)) {
      void navigate({
        search: { act: key.slice(4), sel: key },
        replace: search.act === key.slice(4),
        resetScroll: false,
      });
    } else {
      void navigate({ search: { ...search, sel: key }, replace: true, resetScroll: false });
    }
  };
  /** Shows a scape: it is selected, and Acts has its agent's rules. */
  const pick = (key: ElementKey): void => {
    setLine(undefined);
    void navigate({ search: { sel: key }, resetScroll: false });
  };

  /** Removes an element, an act (with what follows from that) or the line selected. */
  const remove = (key: ElementKey | undefined, spot: Spot): void => {
    if (line) {
      const outcome = attempt(editor, spot, {
        kind: 'disconnect',
        acts: actsPath(line.owner),
        from: line.from,
        to: line.to,
      });
      if (outcome.ok) setLine(undefined);
      return;
    }
    if (!key || key === outline.root.key) return;
    const at = parseActKey(key);
    if (at) {
      const actOwner = outline.owners.get(at.owner);
      const node = actOwner?.graph.nodes.get(at.path);
      if (!actOwner || !node) return;
      const overridden = editor?.overridden(actPath(actOwner.key, node.id)) === true;
      const outcome = attempt(editor, spot, ...removeActSteps(editor, outline, actOwner, node));
      if (!outcome.ok || overridden) return;
      // A rule removed leaves its agent's scape in view.
      if (node.role === 'root') pick(scapes.rowOf(key) ?? scapes.root.key);
      else if (shownKey !== undefined) show(shownKey);
      return;
    }
    const path = pathOfKey(outline, key);
    if (path === undefined) return;
    if (editor?.overridden(path)) {
      attempt(editor, spot, { kind: 'removeOverride', path });
      return;
    }
    // A space goes with its cell agent: the row stood for both.
    const cells = key.startsWith('space:') ? scapes.rows.get(key)?.agent : undefined;
    const steps: Step[] = [{ kind: 'remove', path }];
    if (cells !== undefined) steps.push({ optional: { kind: 'remove', path: agentPath(cells) } });
    const outcome = attempt(editor, spot, ...steps);
    if (!outcome.ok) return;
    // What held it stays in view.
    const parent = scapes.rows.has(key) ? scapes.parentOf(key) : outline.parents.get(key);
    if (parent !== undefined && scapes.rows.has(parent)) pick(parent);
    else select(parent);
  };

  /** Where a refusal of a key's edit is shown: at the selected item, or the middle of the window. */
  const spotOfSelection = (): Spot => {
    const element =
      (selection && document.querySelector(`[data-key="${CSS.escape(selection)}"]`)) ||
      (selection?.startsWith('act:') &&
        document.querySelector(`[data-act="${CSS.escape(parseActKey(selection)!.path)}"]`));
    if (element) {
      const box = element.getBoundingClientRect();
      return { x: box.left, y: box.top, w: box.width, h: box.height };
    }
    return { x: innerWidth / 2 - 120, y: innerHeight / 3, w: 0, h: 0 };
  };

  /** The root act selected, moved earlier or later among its agent's root acts. */
  const move = (by: -1 | 1): void => {
    const at = selection ? parseActKey(selection) : undefined;
    const actOwner = at ? outline.owners.get(at.owner) : undefined;
    if (!at || !actOwner || actOwner.key.includes(':')) return;
    const order = outline.rootActs(actOwner);
    const i = order.indexOf(at.path);
    if (i < 0 || i + by < 0 || i + by >= order.length) return;
    [order[i], order[i + by]] = [order[i + by]!, order[i]!];
    attempt(editor, spotOfSelection(), {
      kind: 'orderRootActs',
      agent: agentPath(actOwner.agent),
      order,
    });
  };

  const removable =
    editor !== undefined &&
    (line !== undefined || (selection !== undefined && selection !== outline.root.key));
  const rootSelected =
    editor !== undefined && selection !== undefined && readings.refsOfRoot.has(selection);
  const renamePath = selection === undefined ? undefined : pathOfKey(outline, selection);
  const renamable =
    editor !== undefined && renamePath !== undefined && editor.renamable(renamePath);
  useCommands([
    { id: 'about', label: 'About', group: 'View', keys: 'i', run: toggleAbout },
    {
      id: 'escape',
      label: 'Clear selection',
      group: 'View',
      keys: 'escape',
      hidden: true,
      run: () => select(undefined),
    },
    {
      id: 'design-remove',
      label: 'Remove',
      group: 'Draft',
      keys: 'backspace',
      enabled: removable,
      run: () => remove(selection, spotOfSelection()),
    },
    {
      id: 'design-remove-forward',
      label: 'Remove',
      group: 'Draft',
      keys: 'delete',
      hidden: true,
      enabled: removable,
      run: () => remove(selection, spotOfSelection()),
    },
    {
      id: 'design-move-up',
      label: 'Move rule earlier',
      group: 'Draft',
      keys: 'alt+arrowleft',
      enabled: rootSelected,
      run: () => move(-1),
    },
    {
      id: 'design-move-down',
      label: 'Move rule later',
      group: 'Draft',
      keys: 'alt+arrowright',
      enabled: rootSelected,
      run: () => move(1),
    },
    {
      id: 'design-rename',
      label: 'Rename ID',
      group: 'Draft',
      keys: 'f2',
      enabled: renamable,
      run: () => {
        if (renamePath !== undefined) setRenaming({ path: renamePath, spot: spotOfSelection() });
      },
    },
  ]);

  const related = useMemo(() => readings.relatedInHierarchy(selection), [readings, selection]);
  // The rules that use the element selected; an act's own rule is not marked.
  const tabsRelated = selection?.startsWith('act:') ? NO_KEYS : related;
  const usedIn = useMemo(
    () => [...tabsRelated].filter((key) => readings.refsOfRoot.has(key)),
    [tabsRelated, readings],
  );
  const relatedRows = useMemo(() => {
    const rows = new Set<ElementKey>();
    for (const key of related) {
      const row = scapes.rowOf(key);
      if (row !== undefined && row !== subject) rows.add(row);
    }
    return rows;
  }, [related, scapes, subject]);
  // The types a change of the selected element reaches, and those that have their own.
  const reach = useMemo(() => {
    const found = new Map<ElementKey, 'reaches' | 'replaced'>();
    const path = selection ? pathOfKey(outline, selection) : undefined;
    const types = editor?.reachOf(path);
    const note = (type: string, how: 'reaches' | 'replaced') => {
      const row = scapes.rowOf(agentKey(type));
      if (row !== undefined) found.set(row, how);
    };
    for (const type of types?.reaches ?? []) note(type, 'reaches');
    for (const type of types?.replacedIn ?? []) note(type, 'replaced');
    return found;
  }, [editor, outline, scapes, selection]);
  // Each problem on the item it names; an act's on the root acts whose graphs hold it.
  const problems = useMemo(() => {
    const found = new Map<ElementKey, 'error' | 'warning'>();
    const note = (key: ElementKey, severity: 'error' | 'warning') => {
      if (found.get(key) !== 'error') found.set(key, severity);
    };
    for (const [key, list] of editor?.problems ?? []) {
      const severity = list.some((d) => d.severity === 'error') ? 'error' : 'warning';
      if (!key.startsWith('act:') || readings.refsOfRoot.has(key)) note(key, severity);
      else for (const [root, refs] of readings.refsOfRoot) if (refs.has(key)) note(root, severity);
    }
    return found;
  }, [editor, readings]);
  // Each row's worst problem, of its own or of what its scape has.
  const rowProblems = useMemo(() => {
    const found = new Map<ElementKey, 'error' | 'warning'>();
    for (const [key, severity] of problems) {
      const row = scapes.rowOf(key);
      if (row !== undefined && found.get(row) !== 'error') found.set(row, severity);
    }
    return found;
  }, [problems, scapes]);

  const onRemove = (key: ElementKey, element: Element) => {
    const box = element.getBoundingClientRect();
    remove(key, { x: box.left, y: box.top, w: box.width, h: box.height });
  };
  const graph =
    shownTab?.act !== undefined ? (
      <ActGraph
        outline={outline}
        readings={readings}
        owner={shownTab.owner}
        rootId={shownTab.act}
        selection={selection}
        onSelect={select}
        onRemove={onRemove}
        line={line}
        onLine={(next) => {
          setLine(next);
          if (next)
            void navigate({
              search: { ...search, sel: undefined },
              replace: true,
              resetScroll: false,
            });
        }}
      />
    ) : (
      <div className="grid h-full place-items-center bg-bg text-muted">No acts</div>
    );
  // A hairline; the group keeps a wider area to drag, and the line shows it under the pointer.
  // Structure is as tall as its rows, up to most of the column, until a drag sets the split for this model.
  const splitKey = `layout:design:${entry.id}`;
  const structureShare = Math.min(
    60,
    Math.max(
      12,
      ((STRUCTURE_HEAD + scapes.rows.size * STRUCTURE_ROW) / Math.max(300, innerHeight - 48)) * 100,
    ),
  );
  const split = readLocal<Layout | undefined>(splitKey, undefined) ?? {
    structure: structureShare,
    details: 100 - structureShare,
  };

  return (
    <div className="flex h-full flex-col">
      <TopBar actions={<DraftBar draft={draft} mode="design" />}>
        <div className="flex shrink-0 items-center">
          <ModelMenu entry={entry} mode="design" />
          <AboutButton />
        </div>
        <DesignButton entry={entry} mode="design" />
        <BarDivider />
        <DesignTransport entry={entry} />
      </TopBar>
      <div className={`flex min-h-0 flex-1 ${SHEETS}`}>
        <AboutAside>
          <AboutEditor draft={draft} />
        </AboutAside>
        <Group
          orientation="horizontal"
          className="min-h-0 flex-1"
          id="design-windows"
          defaultLayout={readLocal<Layout | undefined>(WIDTHS_KEY, undefined)}
          onLayoutChanged={(layout, meta) => {
            if (meta.isUserInteraction) writeLocal(WIDTHS_KEY, layout);
          }}
        >
          <Panel id="left" defaultSize="340px" minSize="240px" maxSize="50%">
            <Group
              orientation="vertical"
              className="h-full"
              id="design-left"
              defaultLayout={split}
              onLayoutChanged={(layout, meta) => {
                if (meta.isUserInteraction) writeLocal(splitKey, layout);
              }}
            >
              <Panel id="structure" minSize="12%" className={SHEET}>
                <Structure
                  outline={outline}
                  scapes={scapes}
                  subject={subject}
                  selection={selection}
                  related={relatedRows}
                  reach={reach}
                  problems={rowProblems}
                  onPick={pick}
                  onRemove={onRemove}
                />
              </Panel>
              <ResizeHandle orientation="horizontal" />
              <Panel id="details" minSize="20%" className={SHEET}>
                <Details
                  key={subjectRow.key}
                  outline={outline}
                  scapes={scapes}
                  row={subjectRow}
                  selection={selection}
                  related={related}
                  usedIn={usedIn}
                  problems={problems}
                  onSelect={select}
                  onPick={pick}
                  onRemove={onRemove}
                />
              </Panel>
            </Group>
          </Panel>
          <ResizeHandle orientation="vertical" />
          <Panel id="acts" minSize="30%" className={SHEET}>
            <div className="flex h-full flex-col">
              <ActTabs
                outline={outline}
                agent={actsAgent}
                tabs={tabs}
                shown={shownKey}
                selection={selection}
                related={tabsRelated}
                problems={problems}
                onShow={show}
              />
              <div className="min-h-0 flex-1">{graph}</div>
            </div>
          </Panel>
        </Group>
      </div>
      {renaming && (
        <RenameBox
          outline={outline}
          path={renaming.path}
          spot={renaming.spot}
          onClose={() => setRenaming(undefined)}
        />
      )}
    </div>
  );
}
