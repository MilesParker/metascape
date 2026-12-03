// SPDX-License-Identifier: EPL-2.0
//
// The layout of one root act's graph: rows are steps along the flow, lanes
// are columns. Rules, not search: an act spans the lanes it fans out to, a
// join spans the lanes that feed it, and a line to a join runs straight down
// a lane kept free for it. Deterministic, with the model's own order of acts
// (and of each act's targets) breaking ties.
import type { FlowGraph, FlowNode } from '@metascape/spec';

export const LANE_W = 272;
export const BLOCK_W = 248;
export const MARGIN = 28;
/** The least gap between rows, which holds the choice marks of selection scopes. */
const GAP_MIN = 36;
const TRACK_H = 8;
const TRACK_PAD = 12;

export interface PlacedAct {
  readonly node: FlowNode;
  readonly row: number;
  /** The first and last lanes the act spans. */
  readonly lo: number;
  readonly hi: number;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export interface Line {
  readonly from: FlowNode;
  readonly to: FlowNode;
  /** The line's corners, from the source's bottom edge to the target's top edge. */
  readonly points: readonly (readonly [number, number])[];
}

export interface ActLayout {
  readonly acts: ReadonlyMap<FlowNode, PlacedAct>;
  readonly lines: readonly Line[];
  readonly width: number;
  readonly height: number;
  readonly rows: number;
  readonly lanes: number;
}

type Item =
  | { kind: 'act'; node: FlowNode; row: number; lo: number; hi: number }
  /** A lane kept free below `from` for its line to `to`, over rows r0 to r1. */
  | { kind: 'exit'; from: FlowNode; to: FlowNode; lane: number; r0: number; r1: number };

interface Block {
  readonly items: Item[];
  readonly width: number;
}

const shift = (items: readonly Item[], by: number): Item[] =>
  items.map((item) =>
    item.kind === 'act'
      ? { ...item, lo: item.lo + by, hi: item.hi + by }
      : { ...item, lane: item.lane + by },
  );

function cells(item: Item): string[] {
  const found: string[] = [];
  if (item.kind === 'act') {
    for (let lane = item.lo; lane <= item.hi; lane++) found.push(`${item.row},${lane}`);
  } else {
    for (let row = item.r0; row <= item.r1; row++) found.push(`${row},${item.lane}`);
  }
  return found;
}

/**
 * Lays out the graph of the root act `rootId`; `heightOf` gives an act's block
 * height at the width its lanes give it.
 */
export function layoutActs(
  graph: FlowGraph,
  rootId: string,
  heightOf: (node: FlowNode, width: number) => number,
): ActLayout {
  const root = graph.nodes.get(rootId);
  if (!root) return { acts: new Map(), lines: [], width: 0, height: 0, rows: 0, lanes: 0 };

  // The acts the root's flows reach, in the order flows run.
  const reached = new Set<FlowNode>();
  const visit = (node: FlowNode) => {
    if (reached.has(node)) return;
    reached.add(node);
    for (const target of node.targets) visit(target);
  };
  visit(root);
  const ordered = graph.ordered.filter((node) => reached.has(node));
  const sourcesOf = (node: FlowNode) => [...new Set(node.sources.filter((s) => reached.has(s)))];
  const targetsOf = (node: FlowNode) => [...new Set(node.targets)];

  // Rows: the longest path from the root.
  const row = new Map<FlowNode, number>();
  for (const node of ordered) {
    const sources = sourcesOf(node);
    row.set(node, sources.length === 0 ? 0 : Math.max(...sources.map((s) => row.get(s)! + 1)));
  }

  // Immediate dominators: every act after a fan-out and before the joins that close it.
  const idom = new Map<FlowNode, FlowNode>();
  const depth = new Map<FlowNode, number>([[root, 0]]);
  const lca = (a: FlowNode, b: FlowNode): FlowNode => {
    while (a !== b) {
      if (depth.get(a)! >= depth.get(b)!) a = idom.get(a) ?? root;
      else b = idom.get(b) ?? root;
      if (a === root || b === root) return root;
    }
    return a;
  };
  const children = new Map<FlowNode, FlowNode[]>();
  for (const node of ordered) {
    if (node === root) continue;
    const dom = sourcesOf(node).reduce(lca);
    idom.set(node, dom);
    depth.set(node, depth.get(dom)! + 1);
    const list = children.get(dom) ?? [];
    list.push(node);
    children.set(dom, list);
  }
  const direct = (target: FlowNode, from: FlowNode) => {
    const sources = sourcesOf(target);
    return sources.length === 1 && sources[0] === from;
  };

  const place = (node: FlowNode): Block => {
    const items: Item[] = [];
    let cursor = 0;
    // The lanes of what this act fans out to: each direct target's own span, or the lane kept for a line.
    const fanned: { lo: number; hi: number }[] = [];
    for (const target of targetsOf(node)) {
      if (direct(target, node)) {
        const block = place(target);
        const shifted = shift(block.items, cursor);
        const own = shifted.find(
          (item): item is Extract<Item, { kind: 'act' }> =>
            item.kind === 'act' && item.node === target,
        )!;
        fanned.push(own);
        items.push(...shifted);
        cursor += block.width;
      } else {
        const r0 = row.get(node)! + 1;
        items.push({
          kind: 'exit',
          from: node,
          to: target,
          lane: cursor,
          r0,
          r1: row.get(target)! - 1,
        });
        fanned.push({ lo: cursor, hi: cursor });
        cursor += 1;
      }
    }
    // A chain runs straight down one lane; a fan-out spans the lanes it fans out to.
    const lo = fanned.length === 0 ? 0 : Math.min(...fanned.map((f) => f.lo));
    const hi =
      fanned.length === 0 ? 0 : fanned.length === 1 ? lo : Math.max(...fanned.map((f) => f.hi));
    items.push({ kind: 'act', node, row: row.get(node)!, lo, hi });
    let width = Math.max(1, cursor);

    // Joins closed below this act, upstream first: each spans the lanes that feed it.
    const joins = (children.get(node) ?? [])
      .filter((child) => !direct(child, node))
      .sort((a, b) => row.get(a)! - row.get(b)! || a.order - b.order);
    for (const join of joins) {
      const taken = new Set(items.flatMap(cells));
      const fits = (candidate: readonly Item[]) =>
        candidate.every((item) => cells(item).every((cell) => !taken.has(cell)));
      const block = place(join);
      const feeders = items.filter(
        (item): item is Extract<Item, { kind: 'exit' }> => item.kind === 'exit' && item.to === join,
      );
      const hullLo = feeders.length > 0 ? Math.min(...feeders.map((item) => item.lane)) : width;
      const hullHi = feeders.length > 0 ? Math.max(...feeders.map((item) => item.lane)) : width;
      const at = (x: number, widen: boolean): Item[] =>
        shift(block.items, x).map((item) =>
          widen && item.kind === 'act' && item.node === join
            ? { ...item, lo: Math.min(item.lo, hullLo), hi: Math.max(item.hi, hullHi) }
            : item,
        );
      let chosen: Item[] | undefined;
      for (const widen of [true, false]) {
        for (let x = hullLo; x <= width + block.width && !chosen; x++) {
          const candidate = at(x, widen);
          if (fits(candidate)) chosen = candidate;
        }
        if (chosen) break;
      }
      chosen ??= at(width, false);
      items.push(...chosen);
      for (const item of chosen) {
        width = Math.max(width, (item.kind === 'act' ? item.hi : item.lane) + 1);
      }
    }
    return { items, width };
  };

  const { items, width: lanes } = place(root);

  // Rows and gaps in pixels. Lines that change lanes run across the gap
  // above the act they go to, each in a track of its own.
  const spans = new Map<FlowNode, { lo: number; hi: number }>();
  for (const item of items) if (item.kind === 'act') spans.set(item.node, item);
  const exitLane = new Map<string, number>();
  for (const item of items)
    if (item.kind === 'exit') exitLane.set(`${item.from.id}>${item.to.id}`, item.lane);
  const center = (lane: number) => MARGIN + lane * LANE_W + BLOCK_W / 2;
  const widthOf = (node: FlowNode) => {
    const span = spans.get(node)!;
    return (span.hi - span.lo) * LANE_W + BLOCK_W;
  };
  const heights = new Map<FlowNode, number>();
  for (const node of ordered) heights.set(node, heightOf(node, widthOf(node)));
  const rows = Math.max(...[...row.values()]) + 1;

  interface Pending {
    from: FlowNode;
    to: FlowNode;
    x0: number;
    x1: number;
  }
  const pending: Pending[] = [];
  const entries = new Map<FlowNode, number[]>();
  const enter = (node: FlowNode, x: number) => {
    const list = entries.get(node) ?? [];
    list.push(x);
    entries.set(node, list);
  };
  // Straight lines first, so the lines that change lanes enter where none does.
  const hopping: { from: FlowNode; to: FlowNode; lane: number }[] = [];
  for (const from of ordered) {
    const fromSpan = spans.get(from)!;
    for (const to of targetsOf(from)) {
      const toSpan = spans.get(to)!;
      const lane = exitLane.get(`${from.id}>${to.id}`);
      if (lane === undefined) {
        const lo = Math.max(fromSpan.lo, toSpan.lo);
        const hi = Math.min(fromSpan.hi, toSpan.hi);
        if (lo <= hi) {
          const x = (center(lo) + center(hi)) / 2;
          pending.push({ from, to, x0: x, x1: x });
          enter(to, x);
        } else hopping.push({ from, to, lane: fromSpan.lo });
      } else if (lane >= toSpan.lo && lane <= toSpan.hi) {
        pending.push({ from, to, x0: center(lane), x1: center(lane) });
        enter(to, center(lane));
      } else hopping.push({ from, to, lane });
    }
  }
  for (const { from, to, lane } of hopping) {
    const span = spans.get(to)!;
    const used = entries.get(to) ?? [];
    let best: number | undefined;
    let distance = Infinity;
    for (let l = span.lo; l <= span.hi; l++) {
      const x = center(l);
      if (used.some((u) => Math.abs(u - x) < 1) || Math.abs(l - lane) >= distance) continue;
      best = x;
      distance = Math.abs(l - lane);
    }
    if (best === undefined) {
      const nearest = Math.min(Math.max(lane, span.lo), span.hi);
      best = center(nearest) + (lane < nearest ? -1 : 1) * 10 * used.length;
    }
    pending.push({ from, to, x0: center(lane), x1: best });
    enter(to, best);
  }

  // Tracks in each gap.
  const tracks = new Map<Pending, number>();
  const trackCount = new Array<number>(rows).fill(0);
  for (let gap = 0; gap < rows; gap++) {
    const segments = pending
      .filter((line) => line.x0 !== line.x1 && row.get(line.to)! - 1 === gap)
      .sort((a, b) => Math.min(a.x0, a.x1) - Math.min(b.x0, b.x1) || a.from.order - b.from.order);
    const ends: number[] = [];
    for (const segment of segments) {
      const left = Math.min(segment.x0, segment.x1);
      const right = Math.max(segment.x0, segment.x1);
      let track = ends.findIndex((end) => end + 12 < left);
      if (track < 0) track = ends.length;
      ends[track] = right;
      tracks.set(segment, track);
    }
    trackCount[gap] = ends.length;
  }

  const rowHeight = new Array<number>(rows).fill(0);
  for (const node of ordered) {
    const r = row.get(node)!;
    rowHeight[r] = Math.max(rowHeight[r]!, heights.get(node)!);
  }
  const gapHeight = trackCount.map((count) =>
    Math.max(GAP_MIN, count === 0 ? 0 : 2 * TRACK_PAD + (count - 1) * TRACK_H),
  );
  const rowTop: number[] = [];
  let y = MARGIN + 20;
  for (let r = 0; r < rows; r++) {
    rowTop.push(y);
    y += rowHeight[r]! + gapHeight[r]!;
  }
  const height = y - gapHeight[rows - 1]! + MARGIN;

  const acts = new Map<FlowNode, PlacedAct>();
  for (const node of ordered) {
    const span = spans.get(node)!;
    const r = row.get(node)!;
    acts.set(node, {
      node,
      row: r,
      lo: span.lo,
      hi: span.hi,
      x: MARGIN + span.lo * LANE_W,
      y: rowTop[r]!,
      w: widthOf(node),
      h: heights.get(node)!,
    });
  }
  const lines: Line[] = pending.map((line) => {
    const from = acts.get(line.from)!;
    const to = acts.get(line.to)!;
    const y0 = from.y + from.h;
    const y1 = to.y;
    if (line.x0 === line.x1) {
      return {
        from: line.from,
        to: line.to,
        points: [
          [line.x0, y0],
          [line.x1, y1],
        ],
      };
    }
    const gap = to.row - 1;
    const gapTop = rowTop[gap]! + rowHeight[gap]!;
    const ty = gapTop + TRACK_PAD + tracks.get(line)! * TRACK_H;
    return {
      from: line.from,
      to: line.to,
      points: [
        [line.x0, y0],
        [line.x0, ty],
        [line.x1, ty],
        [line.x1, y1],
      ],
    };
  });

  return {
    acts,
    lines,
    width: MARGIN * 2 + (lanes - 1) * LANE_W + BLOCK_W,
    height,
    rows,
    lanes,
  };
}
