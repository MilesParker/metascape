// SPDX-License-Identifier: EPL-2.0
//
// What each item of a model is related to, for highlighting: the elements an
// act refers to, and the acts that refer to an element.
import { analyseFlows, type Act, type FlowNode } from '@metascape/spec';
import type { ModelEditor, Step } from './editor';
import { actKey, parseActKey, type ActOwner, type ElementKey, type ModelOutline } from './outline';
import { actPath, actsPath } from './paths';
import { ActReader, type Reading } from './reading';
import { namedFrom, reachedByRoots, tabOf } from './tab';

/**
 * The acts a root act's tab shows, the root first: those its flows reach, and
 * those no flow reaches that they name.
 */
export function shownIn(owner: ActOwner, rootId: string): FlowNode[] {
  return [...(tabOf(owner.graph, rootId)?.acts ?? [])];
}

/** The readings of every act of a model, within each root act's flow. */
export class ModelReadings {
  /** The readings of the acts of each root act's graph, by the root act's key. */
  readonly #graphs = new Map<ElementKey, Map<FlowNode, Reading>>();
  /** Every element each root act's graph refers to, by the root act's key. */
  readonly refsOfRoot = new Map<ElementKey, Set<ElementKey>>();

  constructor(readonly outline: ModelOutline) {
    for (const owner of outline.owners.values()) {
      const reader = new ActReader(outline, owner);
      for (const rootId of outline.rootActs(owner)) {
        const key = actKey(owner.key, rootId);
        const readings = new Map<FlowNode, Reading>();
        const refs = new Set<ElementKey>();
        for (const node of shownIn(owner, rootId)) {
          const reading = reader.read(node, rootId);
          readings.set(node, reading);
          for (const ref of reading.refs) refs.add(ref);
          refs.add(actKey(owner.key, node.id));
        }
        this.#graphs.set(key, readings);
        this.refsOfRoot.set(key, refs);
      }
    }
  }

  /** The readings of a root act's graph. */
  graph(rootKey: ElementKey): ReadonlyMap<FlowNode, Reading> {
    return this.#graphs.get(rootKey) ?? new Map();
  }

  /** The reading of an act, as it reads in the first root act's graph that reaches it. */
  reading(key: ElementKey): Reading | undefined {
    const at = parseActKey(key);
    if (!at) return undefined;
    for (const [rootKey, readings] of this.#graphs) {
      if (parseActKey(rootKey)?.owner !== at.owner) continue;
      for (const [node, reading] of readings) if (node.id === at.path) return reading;
    }
    return undefined;
  }

  /**
   * The items of the hierarchy related to the selection: for an act (a rule's
   * own block too), what its fields refer to; for any other element, the root
   * acts whose graphs refer to it.
   */
  relatedInHierarchy(selection: ElementKey | undefined): Set<ElementKey> {
    const related = new Set<ElementKey>();
    if (!selection) return related;
    if (selection.startsWith('act:')) {
      for (const ref of this.reading(selection)?.refs ?? [])
        if (ref !== selection) related.add(ref);
      return related;
    }
    for (const [rootKey, refs] of this.refsOfRoot) if (refs.has(selection)) related.add(rootKey);
    return related;
  }
}

/**
 * The edits that remove an act. A root act takes with it the acts no other
 * root act's tab shows; another act's sources are joined to the targets
 * that only it led to, so that a chain stays a chain. Either takes with it
 * what no flow reaches that only it, or what it takes, names.
 */
export function removeActSteps(
  editor: ModelEditor | undefined,
  outline: ModelOutline,
  owner: ActOwner,
  node: FlowNode,
): Step[] {
  const acts = actsPath(owner.key);
  const path = actPath(owner.key, node.id);
  // An override is not removed: its removal brings back what is below.
  if (editor?.overridden(path)) return [{ kind: 'removeOverride', path }];
  // What the level takes from below stays.
  const own = (n: FlowNode) => n === node || !editor?.locked(actPath(owner.key, n.id));
  if (node.role === 'root') {
    const others = new Set(
      outline
        .rootActs(owner)
        .filter((id) => id !== node.id)
        .flatMap((id) => shownIn(owner, id)),
    );
    return shownIn(owner, node.id)
      .filter((n) => !others.has(n))
      .filter(own)
      .map((n) => ({ kind: 'removeAct', acts, act: n.id }));
  }
  // What only this act names, of what no flow reaches: named no more once it is gone.
  const graph = owner.graph;
  const flowing = reachedByRoots(graph);
  const before = namedFrom(graph, flowing);
  const after = namedFrom(graph, flowing, new Set([node]));
  const unnamed = graph.ordered.filter((n) => n !== node && before.has(n) && !after.has(n));
  const steps: Step[] = [
    { kind: 'removeAct', acts, act: node.id },
    ...unnamed.filter(own).map((n): Step => ({ kind: 'removeAct', acts, act: n.id })),
  ];
  for (const target of node.targets) {
    if (target.sources.length !== 1) continue;
    for (const source of node.sources)
      steps.push({ optional: { kind: 'connect', acts, from: source.id, to: target.id } });
  }
  return steps;
}

/**
 * The acts of a root act's graph that removing `node` takes out of it, `node`
 * among them: those its tab no longer shows once the removal is made, or no
 * longer in the model. Worked out on the model as the removal would leave it,
 * without making it.
 */
export function removedWith(
  editor: ModelEditor,
  outline: ModelOutline,
  owner: ActOwner,
  rootId: string,
  node: FlowNode,
): Set<string> {
  const shown = shownIn(owner, rootId);
  const model = editor.preview(...removeActSteps(editor, outline, owner, node));
  if (model === undefined) return new Set([node.id]);
  let at: unknown = model;
  for (const key of actsPath(owner.key).split('.'))
    at = typeof at === 'object' && at !== null ? (at as Record<string, unknown>)[key] : undefined;
  const acts = (typeof at === 'object' && at !== null ? at : {}) as Record<string, Act>;
  const actAt = (ref: string): Act | undefined =>
    Object.hasOwn(acts, ref) ? acts[ref] : undefined;
  // Which functions are spatial terms says nothing of what the tab shows.
  const after = new Set(
    tabOf(
      analyseFlows(acts, () => undefined),
      rootId,
    )?.acts.map((n) => n.id),
  );
  const gone = shown.filter((n) => !after.has(n.id) && (n.id !== rootId || !actAt(n.id)));
  // A rule removed takes what only it reaches; what another rule reaches stays in the model.
  if (node.id === rootId)
    return new Set(
      gone
        .filter((n) => !actAt(n.id))
        .map((n) => n.id)
        .concat(rootId),
    );
  return new Set(gone.map((n) => n.id));
}
