// SPDX-License-Identifier: EPL-2.0
//
// Design: how a model is made, and where it is changed. The scape hierarchy
// as a navigator, the graph of the root act chosen in it, and the detail view
// of what is selected, where the structure is edited. Every edit goes through
// the editing core into the model's draft (../drafts).
import type { FlowNode } from '@metascape/spec';
import { useLoaderData, useNavigate, useSearch } from '@tanstack/react-router';
import { useEffect, useMemo, useState, type ReactElement } from 'react';
import { Group, Panel, Separator } from 'react-resizable-panels';
import type { ManifestModel } from '../catalog';
import { DraftBar } from '../drafts/DraftBar';
import type { Draft } from '../drafts/draft';
import { useDraftState } from '../drafts/registry';
import { useCommands } from '../lib/commands';
import { ModelMenu, ModeSwitch } from '../shell/ModelMenu';
import { TopBar } from '../shell/TopBar';
import { ActGraph, type LineKey } from './ActGraph';
import { Detail } from './Detail';
import { attempt, EditorContext, RefusalNote, useEditor, type Spot } from './edit-ui';
import { ModelEditor, type Step, type Where } from './editor';
import { Hierarchy } from './Hierarchy';
import { GoToContext } from './LevelTag';
import { agentKey, ModelOutline, parseActKey, type ActOwner, type ElementKey } from './outline';
import { actPath, actsPath, agentPath, pathOfKey, placeOf } from './paths';
import { ModelReadings, reachedFrom } from './relations';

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
  // An element below goes to where it is defined: a type of this model, or a base model's Design.
  const goTo = (where: Where): void => {
    const sel = placeOf(where.path).key;
    if (where.kind === 'type' || where.file === editor?.open.id) {
      void navigate({ search: { sel } });
      return;
    }
    const modelId = modelOfFile.get(where.file);
    if (modelId)
      void navigate({ to: '/models/$modelId/design', params: { modelId }, search: { sel } });
  };
  return (
    <EditorContext.Provider value={editor}>
      <GoToContext.Provider value={goTo}>
        <Design key={entry.id} entry={entry} outline={outline} readings={readings} draft={draft} />
      </GoToContext.Provider>
      <RefusalNote />
    </EditorContext.Provider>
  );
}

/**
 * The edits that remove an act. A root act takes with it the acts no other
 * root act's flow reaches; another act's sources are joined to the targets
 * that only it led to, so that a chain stays a chain.
 */
function removeActSteps(
  editor: ModelEditor | undefined,
  outline: ModelOutline,
  owner: ActOwner,
  node: FlowNode,
): Step[] {
  const acts = actsPath(owner.key);
  const path = actPath(owner.key, node.id);
  // An override is not removed: its removal brings back what is below.
  if (editor?.overridden(path)) return [{ kind: 'removeOverride', path }];
  if (node.role === 'root') {
    const others = new Set(
      outline
        .rootActs(owner)
        .filter((id) => id !== node.id)
        .flatMap((id) => reachedFrom(owner, id)),
    );
    // What the level takes from below stays.
    return reachedFrom(owner, node.id)
      .filter((n) => !others.has(n))
      .filter((n) => n === node || !editor?.locked(actPath(owner.key, n.id)))
      .map((n) => ({ kind: 'removeAct', acts, act: n.id }));
  }
  const steps: Step[] = [{ kind: 'removeAct', acts, act: node.id }];
  for (const target of node.targets) {
    if (target.sources.length !== 1) continue;
    for (const source of node.sources)
      steps.push({ optional: { kind: 'connect', acts, from: source.id, to: target.id } });
  }
  return steps;
}

function Design({
  entry,
  outline,
  readings,
  draft,
}: {
  readonly entry: ManifestModel;
  readonly outline: ModelOutline;
  readonly readings: ModelReadings;
  readonly draft: Draft;
}): ReactElement {
  const search = useSearch({ from: '/models/$modelId/design' });
  const navigate = useNavigate({ from: '/models/$modelId/design' });
  const editor = useEditor();
  const [line, setLine] = useState<LineKey>();

  const requested = search.act ? `act:${search.act}` : undefined;
  const selection = search.sel;
  // An act selected with no graph asked for (from where another level shows it) shows its root's.
  const holding =
    selection?.startsWith('act:') && !(requested && readings.refsOfRoot.has(requested))
      ? [...readings.refsOfRoot].find(([, refs]) => refs.has(selection))?.[0]
      : undefined;
  const shownKey =
    requested && readings.refsOfRoot.has(requested)
      ? requested
      : (holding ?? outline.firstRootAct());
  const shown = shownKey ? parseActKey(shownKey) : undefined;
  const owner = shown ? outline.owners.get(shown.owner) : undefined;

  useEffect(() => {
    document.title = `${entry.name} · Design · Metascape Studio`;
    return () => {
      document.title = 'Metascape Studio';
    };
  }, [entry]);

  const select = (key: ElementKey | undefined): void => {
    setLine(undefined);
    if (key && readings.refsOfRoot.has(key)) {
      // A root act: show its graph.
      void navigate({ search: { act: key.slice(4), sel: key } });
    } else {
      void navigate({ search: { ...search, sel: key }, replace: true });
    }
  };

  /** Removes an element, an act (with what follows from that) or the line selected. */
  const remove = (key: ElementKey | undefined, spot: Spot): void => {
    if (line && owner) {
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
      if (outcome.ok && !overridden) select(node.role === 'root' ? undefined : shownKey);
      return;
    }
    const path = pathOfKey(outline, key);
    if (path === undefined) return;
    if (editor?.overridden(path)) {
      attempt(editor, spot, { kind: 'removeOverride', path });
      return;
    }
    const outcome = attempt(editor, spot, { kind: 'remove', path });
    // What held it stays in view.
    if (outcome.ok) select(outline.parents.get(key));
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

  /** The root act selected, moved up or down among its agent's root acts. */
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
  useCommands([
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
      label: 'Move rule up',
      group: 'Draft',
      keys: 'alt+arrowup',
      enabled: rootSelected,
      run: () => move(-1),
    },
    {
      id: 'design-move-down',
      label: 'Move rule down',
      group: 'Draft',
      keys: 'alt+arrowdown',
      enabled: rootSelected,
      run: () => move(1),
    },
  ]);

  const related = useMemo(() => readings.relatedInHierarchy(selection), [readings, selection]);
  // The types a change of the selected element reaches, and those that have their own.
  const reach = useMemo(() => {
    const found = new Map<ElementKey, 'reaches' | 'replaced'>();
    const path = selection ? pathOfKey(outline, selection) : undefined;
    const types = editor?.reachOf(path);
    for (const type of types?.reaches ?? []) found.set(agentKey(type), 'reaches');
    for (const type of types?.replacedIn ?? []) found.set(agentKey(type), 'replaced');
    return found;
  }, [editor, outline, selection]);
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

  const hierarchy = (
    <Hierarchy
      outline={outline}
      selection={selection}
      shown={shownKey}
      related={related}
      reach={reach}
      problems={problems}
      onSelect={select}
    />
  );
  const detail = (
    <Detail
      outline={outline}
      selection={selection}
      shown={shownKey}
      related={related}
      problems={problems}
      onSelect={select}
      onRemove={(key, element) => {
        const box = element.getBoundingClientRect();
        remove(key, { x: box.left, y: box.top, w: box.width, h: box.height });
      }}
    />
  );
  const graph =
    owner && shown ? (
      <ActGraph
        outline={outline}
        readings={readings}
        owner={owner}
        rootId={shown.path}
        selection={selection}
        onSelect={select}
        line={line}
        onLine={(next) => {
          setLine(next);
          if (next) void navigate({ search: { ...search, sel: undefined }, replace: true });
        }}
      />
    ) : (
      <div className="grid h-full place-items-center bg-stage text-muted">No acts</div>
    );

  return (
    <div className="flex h-full flex-col">
      <TopBar actions={<DraftBar draft={draft} mode="design" />}>
        <ModelMenu entry={entry} mode="design" />
        <ModeSwitch entry={entry} mode="design" />
      </TopBar>
      <Group orientation="horizontal" className="min-h-0 flex-1" id="design">
        <Panel id="hierarchy" defaultSize="260px" minSize="180px" maxSize="40%">
          <div className="h-full border-r border-line">{hierarchy}</div>
        </Panel>
        <Separator className="w-1 bg-line transition-colors hover:bg-accent data-[separator=active]:bg-accent" />
        <Panel id="graph" minSize="30%">
          {graph}
        </Panel>
        <Separator className="w-1 bg-line transition-colors hover:bg-accent data-[separator=active]:bg-accent" />
        <Panel id="detail" defaultSize="340px" minSize="240px" maxSize="45%">
          <div className="h-full border-l border-line">{detail}</div>
        </Panel>
      </Group>
    </div>
  );
}
