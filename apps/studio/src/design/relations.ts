// SPDX-License-Identifier: EPL-2.0
//
// What each item of a model is related to, for highlighting: the elements an
// act refers to, and the acts that refer to an element.
import type { FlowNode } from '@metascape/spec';
import { actKey, parseActKey, type ActOwner, type ElementKey, type ModelOutline } from './outline';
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
