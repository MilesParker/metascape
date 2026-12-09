// SPDX-License-Identifier: EPL-2.0
//
// What each item of a model is related to, for highlighting: the elements an
// act refers to, and the acts that refer to an element.
import type { FlowNode } from '@metascape/spec';
import type { ModelEditor, Step } from './editor';
import { actKey, parseActKey, type ActOwner, type ElementKey, type ModelOutline } from './outline';
import { actPath, actsPath } from './paths';
import { ActReader, type Reading } from './reading';

/** The acts a root act's flows reach, the root first. */
export function reachedFrom(owner: ActOwner, rootId: string): FlowNode[] {
  const root = owner.graph.nodes.get(rootId);
  if (!root) return [];
  const reached = new Set<FlowNode>();
  const visit = (node: FlowNode) => {
    if (reached.has(node)) return;
    reached.add(node);
    for (const target of node.targets) visit(target);
  };
  visit(root);
  return owner.graph.ordered.filter((node) => reached.has(node));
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
        for (const node of reachedFrom(owner, rootId)) {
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
 * root act's flow reaches; another act's sources are joined to the targets
 * that only it led to, so that a chain stays a chain.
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

/**
 * The acts of a root act's graph that removing `node` takes out of it, `node`
 * among them: those no longer reached from the root once the removal is made,
 * or no longer in the model. Worked out on the model as the removal would leave
 * it, without making it.
 */
export function removedWith(
  editor: ModelEditor,
  outline: ModelOutline,
  owner: ActOwner,
  rootId: string,
  node: FlowNode,
): Set<string> {
  const shown = reachedFrom(owner, rootId);
  const model = editor.preview(...removeActSteps(editor, outline, owner, node));
  if (model === undefined) return new Set([node.id]);
  const actAt = (ref: string): Record<string, unknown> | undefined => {
    let at: unknown = model;
    for (const key of actPath(owner.key, ref).split('.'))
      at = typeof at === 'object' && at !== null ? (at as Record<string, unknown>)[key] : undefined;
    return typeof at === 'object' && at !== null ? (at as Record<string, unknown>) : undefined;
  };
  const reached = new Set<string>();
  const visit = (ref: string) => {
    if (reached.has(ref)) return;
    const act = actAt(ref);
    if (!act) return;
    reached.add(ref);
    const targets = act['targets'];
    if (Array.isArray(targets)) for (const target of targets) visit(String(target));
  };
  visit(rootId);
  const gone = shown.filter((n) => !reached.has(n.id) && (n.id !== rootId || !actAt(n.id)));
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
