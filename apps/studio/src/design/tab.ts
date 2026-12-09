// SPDX-License-Identifier: EPL-2.0
//
// What a root act's tab shows: every act its flow uses. That is the acts its
// flows reach (by targets and by a select's `else`), and the acts no flow
// reaches that those acts name (by `evaluate`, by `selected`, in a select's
// `where` or `by`, in a derive's `value`), and what those name in turn. An act
// no flow reaches is worked out where it is named, so it is drawn in the tab
// of the root that names it, linked to each act that uses it.
import { namesOf, type FlowGraph, type FlowNode } from '@metascape/spec';

export interface Tab {
  readonly root: FlowNode;
  /** Every act the tab shows, upstream first: the flow's acts, then what they name. */
  readonly acts: readonly FlowNode[];
  /** The acts each flow goes on to: an act's targets, then a select's `else`. */
  readonly flows: ReadonlyMap<FlowNode, readonly FlowNode[]>;
  /** The acts no flow reaches that each act names, in the order it names them. */
  readonly uses: ReadonlyMap<FlowNode, readonly FlowNode[]>;
}

/** The acts a flow goes on to from an act: its targets, then a select's `else`. */
const followers = (node: FlowNode): FlowNode[] => [
  ...new Set([...node.targets, ...node.otherwise]),
];

/** The acts the flows from `starts` reach. */
function reach(starts: Iterable<FlowNode>): Set<FlowNode> {
  const reached = new Set<FlowNode>();
  const pending = [...starts];
  while (pending.length > 0) {
    const node = pending.pop()!;
    if (reached.has(node)) continue;
    reached.add(node);
    pending.push(...followers(node));
  }
  return reached;
}

/** The acts the flows of every root act reach. */
export const reachedByRoots = (graph: FlowGraph): Set<FlowNode> =>
  reach(graph.ordered.filter((node) => node.role === 'root'));

/** The acts no flow reaches that an act names. */
function usedBy(graph: FlowGraph, flowing: ReadonlySet<FlowNode>, node: FlowNode): FlowNode[] {
  const used: FlowNode[] = [];
  for (const id of namesOf(node.act)) {
    const named = graph.nodes.get(id);
    if (named && named !== node && !flowing.has(named) && !used.includes(named)) used.push(named);
  }
  return used;
}

/**
 * The acts `from` name that no flow reaches, and what those name in turn,
 * leaving out `without`.
 */
export function namedFrom(
  graph: FlowGraph,
  from: Iterable<FlowNode>,
  without: ReadonlySet<FlowNode> = new Set(),
): Set<FlowNode> {
  const flowing = reachedByRoots(graph);
  const named = new Set<FlowNode>();
  const pending = [...from].filter((node) => !without.has(node));
  while (pending.length > 0) {
    for (const used of usedBy(graph, flowing, pending.pop()!)) {
      if (named.has(used) || without.has(used)) continue;
      named.add(used);
      pending.push(used);
    }
  }
  return named;
}

/** What the tab of the root act `rootId` shows; undefined when there is no such act. */
export function tabOf(graph: FlowGraph, rootId: string): Tab | undefined {
  const root = graph.nodes.get(rootId);
  if (!root) return undefined;
  const flowing = reachedByRoots(graph);
  const reached = reach([root]);
  const shown = new Set(reached);
  const flows = new Map<FlowNode, FlowNode[]>();
  const uses = new Map<FlowNode, FlowNode[]>();
  const pending = [...reached];
  for (const node of reached) flows.set(node, followers(node));
  while (pending.length > 0) {
    const node = pending.shift()!;
    const used = usedBy(graph, flowing, node);
    if (used.length > 0) uses.set(node, used);
    for (const named of used) {
      if (shown.has(named)) continue;
      shown.add(named);
      pending.push(named);
    }
  }
  // An act may name one that names it: a select's `where` names an evaluate worked out on each
  // agent of the set, whose selection is the select. The tab keeps the first of the two, from
  // the root: the other is named in words, as each block names its selection.
  const outs = (node: FlowNode) => [...(flows.get(node) ?? []), ...(uses.get(node) ?? [])];
  const state = new Map<FlowNode, 'open' | 'done'>();
  const visit = (node: FlowNode) => {
    state.set(node, 'open');
    for (const [map, list] of [
      [flows, flows.get(node)],
      [uses, uses.get(node)],
    ] as const) {
      if (!list) continue;
      const kept = list.filter((to) => state.get(to) !== 'open');
      if (kept.length < list.length) map.set(node, kept);
      for (const to of kept) if (!state.has(to)) visit(to);
    }
    state.set(node, 'done');
  };
  visit(root);
  // Upstream first: an act after every act whose flow reaches it or that names it.
  const waiting = new Map<FlowNode, number>([...shown].map((node) => [node, 0]));
  for (const node of shown) for (const to of outs(node)) waiting.set(to, waiting.get(to)! + 1);
  const rank = (node: FlowNode) =>
    reached.has(node) ? node.topo : graph.ordered.length + node.order;
  const ready = [...shown].filter((node) => waiting.get(node) === 0);
  const acts: FlowNode[] = [];
  while (ready.length > 0) {
    ready.sort((a, b) => rank(a) - rank(b));
    const node = ready.shift()!;
    acts.push(node);
    for (const to of outs(node)) {
      const left = waiting.get(to)! - 1;
      waiting.set(to, left);
      if (left === 0) ready.push(to);
    }
  }
  return { root, acts, flows, uses };
}
