// SPDX-License-Identifier: EPL-2.0
//
// What a root act's tab shows: its flow, every act it reaches, drawn from the
// root down. Every act is a step in a flow.
import type { FlowGraph, FlowNode } from '@metascape/spec';

export interface Tab {
  readonly root: FlowNode;
  /** Every act the flow reaches, upstream first. */
  readonly acts: readonly FlowNode[];
  /** The acts each flow goes on to: an act's targets. */
  readonly flows: ReadonlyMap<FlowNode, readonly FlowNode[]>;
}

/** The acts a flow goes on to from an act: its targets. */
const followers = (node: FlowNode): FlowNode[] => [...new Set(node.targets)];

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

/** What the tab of the root act `rootId` shows; undefined when there is no such act. */
export function tabOf(graph: FlowGraph, rootId: string): Tab | undefined {
  const root = graph.nodes.get(rootId);
  if (!root) return undefined;
  const reached = reach([root]);
  const flows = new Map<FlowNode, FlowNode[]>();
  for (const node of reached) flows.set(node, followers(node));
  const acts = graph.ordered.filter((node) => reached.has(node));
  return { root, acts, flows };
}
