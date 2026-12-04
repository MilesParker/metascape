// SPDX-License-Identifier: EPL-2.0
//
// The layout of one root act's graph: rows are steps along the flow, lanes
// are columns, and every block is one lane wide. Rules, not search: an act
// keeps free the lanes it fans out to, a join the lanes that feed it, and a
// line to a join runs straight down a lane kept free for it. An act that fans
// out is centred over the first and last of what it fans out to, as in a
// tree; a chain runs straight down. Deterministic, with the model's own order
// of acts (and of each act's targets) breaking ties.
import type { FlowGraph, FlowNode } from '@metascape/spec';

export const LANE_W = 320;
export const BLOCK_W = 296;
export const MARGIN = 28;
/** The least gap between rows, which holds the choice marks of selection scopes. */
const GAP_MIN = 36;
const TRACK_H = 8;
const TRACK_PAD = 12;
/** The least distance between two tracks' lines on one level. */
const TRACK_SEP = 12;
/** From a block's bottom to the first track below its choice mark. */
const MARK_H = 28;
/** A scope's box as the graph draws it: room for its label above its first block, and below its last. */
const SCOPE_TOP = 22;
const SCOPE_BOTTOM = 10;
/** A scope's box beyond its blocks at the sides, which a line passing it keeps clear of. */
const SCOPE_SIDE = 10;

export interface PlacedAct {
  readonly node: FlowNode;
  readonly row: number;
  /** The first and last lanes the act keeps free; its block is within them. */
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
  /** The line's corners, from the source's bottom centre to the target's top centre. */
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
  /** An act: the lanes it keeps free, and where its block is, in lanes (a half lane when centred). */
  | { kind: 'act'; node: FlowNode; row: number; lo: number; hi: number; at: number }
  /** A lane kept free below `from` for its line to `to`, over rows r0 to r1. */
  | { kind: 'exit'; from: FlowNode; to: FlowNode; lane: number; r0: number; r1: number };

interface Block {
  readonly items: Item[];
  readonly width: number;
}

const shift = (items: readonly Item[], by: number): Item[] =>
  items.map((item) =>
    item.kind === 'act'
      ? { ...item, lo: item.lo + by, hi: item.hi + by, at: item.at + by }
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
 * height at a width.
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
    // What this act fans out to: each direct target's own span and place, or the lane kept for a line.
    const fanned: { lo: number; hi: number; at: number }[] = [];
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
        fanned.push({ lo: cursor, hi: cursor, at: cursor });
        cursor += 1;
      }
    }
    // A chain runs straight down, over what it goes on to, and keeps free the lanes its block is in;
    // a fan-out is centred over the first and last of what it fans out to, and keeps free their lanes.
    let lo = 0;
    let hi = 0;
    let at = 0;
    if (fanned.length === 1) {
      at = fanned[0]!.at;
      lo = Math.floor(at);
      hi = Math.ceil(at);
    } else if (fanned.length > 1) {
      at = (fanned[0]!.at + fanned[fanned.length - 1]!.at) / 2;
      lo = Math.min(...fanned.map((f) => f.lo));
      hi = Math.max(...fanned.map((f) => f.hi));
    }
    items.push({ kind: 'act', node, row: row.get(node)!, lo, hi, at });
    let width = Math.max(1, cursor);

    // Joins closed below this act, upstream first: each keeps free the lanes that feed it.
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

  // Rows and gaps in pixels. Every block is one lane wide, where its act was
  // placed; lines leave it at its bottom centre and enter at its top centre.
  const spans = new Map<FlowNode, { lo: number; hi: number; at: number }>();
  for (const item of items) if (item.kind === 'act') spans.set(item.node, item);
  const exitLane = new Map<string, number>();
  for (const item of items)
    if (item.kind === 'exit') exitLane.set(`${item.from.id}>${item.to.id}`, item.lane);
  const center = (lane: number) => MARGIN + lane * LANE_W + BLOCK_W / 2;
  const heights = new Map<FlowNode, number>();
  for (const node of ordered) heights.set(node, heightOf(node, BLOCK_W));
  const rows = Math.max(...[...row.values()]) + 1;

  // Where each line changes lanes. A line to the next row turns once, in the
  // gap between. A line past rows between runs down straight into its target,
  // or straight on from its source, where no block or scope is in the way, and
  // turns once; otherwise it turns in the gap below its source, to the lane
  // kept free for it, and in the gap above its target, from it.
  // The turns below one act share a track (a fan-out), and so do the turns
  // above one join, the lines from the row just above it among them.
  interface Turn {
    readonly gap: number;
    /** Whether the turn is in the fan-out below `act` or in the join above it. */
    readonly kind: 'out' | 'in';
    readonly act: FlowNode;
    readonly x0: number;
    readonly x1: number;
  }
  interface Route {
    readonly from: FlowNode;
    readonly to: FlowNode;
    readonly x0: number;
    readonly x1: number;
    readonly turns: Turn[];
  }
  const left = (node: FlowNode) => MARGIN + spans.get(node)!.at * LANE_W;
  const scopes = ordered.flatMap((node) => {
    if (!node.region) return [];
    const members = ordered.filter((other) => node.region!.members.has(other));
    if (members.length === 0 || members[0] !== node) return [];
    return [
      {
        r0: Math.min(...members.map((m) => row.get(m)!)),
        r1: Math.max(...members.map((m) => row.get(m)!)),
        x0: Math.min(...members.map(left)) - SCOPE_SIDE,
        x1: Math.max(...members.map(left)) + BLOCK_W + SCOPE_SIDE,
      },
    ];
  });
  // The lines down through rows between, each at its x over rows r0 to r1: kept apart.
  const runs = [...exitLane.entries()].map(([key, lane]) => {
    const [fromId, toId] = key.split('>');
    const from = ordered.find((node) => node.id === fromId)!;
    const to = ordered.find((node) => node.id === toId)!;
    return { key, x: center(lane), r0: row.get(from)!, r1: row.get(to)! };
  });
  /** Whether a line at `x` from row r0 down to row r1 passes no block or scope in the rows between. */
  const clear = (key: string, x: number, r0: number, r1: number): boolean =>
    ordered.every((node) => {
      const r = row.get(node)!;
      return (
        r <= r0 || r >= r1 || x <= left(node) - SCOPE_SIDE || x >= left(node) + BLOCK_W + SCOPE_SIDE
      );
    }) &&
    scopes.every((scope) => scope.r1 <= r0 || scope.r0 >= r1 || x <= scope.x0 || x >= scope.x1) &&
    runs.every((run) => run.key === key || run.x !== x || run.r1 <= r0 || run.r0 >= r1);
  const routes: Route[] = [];
  for (const from of ordered) {
    for (const to of targetsOf(from)) {
      const x0 = center(spans.get(from)!.at);
      const x1 = center(spans.get(to)!.at);
      const r0 = row.get(from)!;
      const r1 = row.get(to)!;
      const lane = exitLane.get(`${from.id}>${to.id}`);
      const turns: Turn[] = [];
      if (r1 === r0 + 1 || lane === undefined) {
        if (x0 !== x1)
          turns.push(
            lane === undefined
              ? { gap: r0, kind: 'out', act: from, x0, x1 }
              : { gap: r0, kind: 'in', act: to, x0, x1 },
          );
      } else {
        const key = `${from.id}>${to.id}`;
        const x = [x1, x0].find((candidate) => clear(key, candidate, r0, r1)) ?? center(lane);
        const run = runs.find((other) => other.key === key)!;
        run.x = x;
        if (x0 !== x) turns.push({ gap: r0, kind: 'out', act: from, x0, x1: x });
        if (x !== x1) turns.push({ gap: r1 - 1, kind: 'in', act: to, x0: x, x1 });
      }
      routes.push({ from, to, x0, x1, turns });
    }
  }

  // Tracks in each gap, top down. Where one group's lines come down at a
  // lane and another's go on down from it, the first is above, so that the
  // two never share a stretch of line. Where an act's lines come down into
  // two groups, a group other lines cross there is below: a line from above
  // must end on it, not pass down through it.
  interface Group {
    readonly kind: 'out' | 'in';
    readonly turns: Turn[];
    readonly first: number;
    l: number;
    r: number;
    readonly ups: Set<number>;
    readonly downs: Set<number>;
    track: number;
  }
  const trackOf = new Map<Turn, Group>();
  const trackCount = new Array<number>(rows).fill(0);
  for (let gap = 0; gap < rows; gap++) {
    const byAct = { out: new Map<FlowNode, Group>(), in: new Map<FlowNode, Group>() };
    routes.forEach((route, index) => {
      for (const turn of route.turns) {
        if (turn.gap !== gap) continue;
        let group = byAct[turn.kind].get(turn.act);
        if (!group) {
          group = {
            kind: turn.kind,
            turns: [],
            first: index,
            l: Infinity,
            r: -Infinity,
            ups: new Set(),
            downs: new Set(),
            track: -1,
          };
          byAct[turn.kind].set(turn.act, group);
        }
        group.turns.push(turn);
        group.l = Math.min(group.l, turn.x0, turn.x1);
        group.r = Math.max(group.r, turn.x0, turn.x1);
        group.ups.add(turn.x0);
        group.downs.add(turn.x1);
        trackOf.set(turn, group);
      }
    });
    const groups = [...byAct.out.values(), ...byAct.in.values()].sort(
      (a, b) =>
        (a.kind === b.kind ? 0 : a.kind === 'out' ? -1 : 1) || a.l - b.l || a.first - b.first,
    );
    const shares = (a: ReadonlySet<number>, b: ReadonlySet<number>) => [...a].some((x) => b.has(x));
    const crossed = (g: Group, x: number) =>
      g.turns.some((t) => t.x0 !== x && Math.min(t.x0, t.x1) <= x && x <= Math.max(t.x0, t.x1));
    const above = (a: Group, b: Group) => {
      if (shares(a.ups, b.downs)) return true;
      return [...a.ups].some(
        (x) =>
          b.ups.has(x) &&
          (crossed(a, x) !== crossed(b, x) ? crossed(b, x) : a.kind === 'out' && b.kind === 'in'),
      );
    };
    const near = (a: Group, b: Group) => !(a.r + TRACK_SEP < b.l || b.r + TRACK_SEP < a.l);
    const done: Group[] = [];
    while (done.length < groups.length) {
      const open = groups.filter((g) => !done.includes(g));
      const next =
        open.find((g) => open.every((other) => other === g || !above(other, g))) ?? open[0]!;
      let track = Math.max(0, ...done.filter((g) => above(g, next)).map((g) => g.track + 1));
      while (done.some((g) => g.track === track && near(g, next))) track++;
      next.track = track;
      done.push(next);
    }
    trackCount[gap] = Math.max(0, ...groups.map((g) => g.track + 1));
  }

  const rowHeight = new Array<number>(rows).fill(0);
  for (const node of ordered) {
    const r = row.get(node)!;
    rowHeight[r] = Math.max(rowHeight[r]!, heights.get(node)!);
  }
  // Tracks keep clear of scope boxes and of the choice marks on lines leaving a region.
  const scoped = (node: FlowNode) => node.role === 'select' || node.role === 'create';
  const marked = (node: FlowNode) =>
    node.region !== undefined &&
    node.region.exits.some((exit) => exit.node === node) &&
    targetsOf(node).some((target) => !node.region!.members.has(target));
  const trackTop = new Array<number>(rows).fill(TRACK_PAD);
  const trackBottom = new Array<number>(rows).fill(TRACK_PAD);
  for (const node of ordered) {
    const r = row.get(node)!;
    const below = marked(node)
      ? MARK_H
      : scoped(node) || node.region !== undefined
        ? SCOPE_BOTTOM + TRACK_PAD
        : TRACK_PAD;
    trackTop[r] = Math.max(trackTop[r]!, heights.get(node)! - rowHeight[r]! + below);
    if (r > 0 && scoped(node)) trackBottom[r - 1] = SCOPE_TOP + TRACK_PAD;
  }
  // A gap without tracks keeps the same room above and below.
  const gapHeight = trackCount.map((count, r) =>
    Math.max(
      GAP_MIN,
      trackTop[r]! + trackBottom[r]! + (count === 0 ? -TRACK_PAD : (count - 1) * TRACK_H),
    ),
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
      x: MARGIN + span.at * LANE_W,
      y: rowTop[r]!,
      w: BLOCK_W,
      h: heights.get(node)!,
    });
  }
  const lines: Line[] = routes.map((route) => {
    const from = acts.get(route.from)!;
    const to = acts.get(route.to)!;
    const points: (readonly [number, number])[] = [[route.x0, from.y + from.h]];
    for (const turn of route.turns) {
      const ty = rowTop[turn.gap]! + rowHeight[turn.gap]! + trackTop[turn.gap]!;
      const at = ty + trackOf.get(turn)!.track * TRACK_H;
      points.push([turn.x0, at], [turn.x1, at]);
    }
    points.push([route.x1, to.y]);
    return { from: route.from, to: route.to, points };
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
