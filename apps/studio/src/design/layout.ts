// SPDX-License-Identifier: EPL-2.0
//
// The layout of one root act's graph: rows are steps along the flow, lanes
// are columns, and every block is one lane wide. Rules, not search: an act
// keeps free the lanes it fans out to, a join the lanes that feed it, and a
// line to a join runs straight down a lane kept free for it. An act that fans
// out is centred over the first and last of what it fans out to, as in a
// tree; a chain runs straight down, and a join under the act whose fan-out it
// closes. Deterministic, with the model's own order
// of acts (and of each act's targets) breaking ties. While a graph is being
// edited, what is still in it stays where it was drawn.
//
// An act no flow reaches, worked out where it is named, hangs below the act
// that uses it, after that act's flow; its line goes up into the act, at the
// right of the act's foot when a flow leaves from its middle.
import type { FlowGraph, FlowNode } from '@metascape/spec';
import { tabOf } from './tab';

export const LANE_W = 320;
export const BLOCK_W = 296;
export const MARGIN = 28;
/** The least gap between rows. */
const GAP_MIN = 36;
const TRACK_H = 8;
const TRACK_PAD = 12;
/** The least distance between two tracks' lines on one level. */
const TRACK_SEP = 12;
/** How far a line passing a block keeps clear of its sides. */
const SIDE = 10;
/** Where a value enters an act whose flow leaves from the middle of its foot: this far right of it. */
export const USE_PORT = BLOCK_W / 4;

export interface PlacedAct {
  readonly node: FlowNode;
  readonly row: number;
  /** The first and last lanes the act keeps free; its block is within them. */
  readonly lo: number;
  readonly hi: number;
  /** Its block's lane: a half lane when centred. */
  readonly at: number;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export interface Line {
  readonly from: FlowNode;
  readonly to: FlowNode;
  /**
   * Whether `from` uses the value of `to`, which no flow reaches, rather than
   * its flow going on to it: the value goes up the line into `from`.
   */
  readonly use: boolean;
  /** The line's corners, from the source's foot to the target's top centre. */
  readonly points: readonly (readonly [number, number])[];
}

export interface ActLayout {
  readonly acts: ReadonlyMap<FlowNode, PlacedAct>;
  readonly lines: readonly Line[];
  readonly width: number;
  readonly height: number;
  readonly rows: number;
  readonly lanes: number;
  /** The lane kept for each line past rows between, by `from>to` act ids. */
  readonly exits: ReadonlyMap<string, number>;
}

/** Where a graph was drawn: each act's row and lane, and each long line's lane, by act ids. */
export interface LayoutMemory {
  readonly acts: ReadonlyMap<string, { readonly row: number; readonly at: number }>;
  readonly exits: ReadonlyMap<string, number>;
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
  // A block or line half a lane over takes both lanes it is between.
  if (item.kind === 'act') {
    for (let lane = Math.floor(item.lo); lane <= Math.ceil(item.hi); lane++)
      found.push(`${item.row},${lane}`);
  } else {
    for (let row = item.r0; row <= item.r1; row++)
      for (let lane = Math.floor(item.lane); lane <= Math.ceil(item.lane); lane++)
        found.push(`${row},${lane}`);
  }
  return found;
}

/**
 * Lays out the graph of the root act `rootId`; `heightOf` gives an act's block
 * height at a width. Given where the graph was drawn before, `memory`, what is
 * still in it stays where it was.
 */
export function layoutActs(
  graph: FlowGraph,
  rootId: string,
  heightOf: (node: FlowNode, width: number) => number,
  memory?: LayoutMemory,
): ActLayout {
  const tab = tabOf(graph, rootId);
  if (!tab)
    return { acts: new Map(), lines: [], width: 0, height: 0, rows: 0, lanes: 0, exits: new Map() };
  const root = tab.root;

  // The acts the tab shows, upstream first; what each act's flow goes on to, then what it uses.
  const ordered = tab.acts;
  const flowsOf = (node: FlowNode) => tab.flows.get(node) ?? [];
  const targetsOf = (node: FlowNode) => [
    ...new Set([...flowsOf(node), ...(tab.uses.get(node) ?? [])]),
  ];
  const isUse = (from: FlowNode, to: FlowNode) => !flowsOf(from).includes(to);
  const sources = new Map<FlowNode, FlowNode[]>();
  for (const node of ordered)
    for (const target of targetsOf(node))
      sources.set(target, [...(sources.get(target) ?? []), node]);
  const sourcesOf = (node: FlowNode) => sources.get(node) ?? [];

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
    const fanned: { lo: number; hi: number; at: number; flow: boolean }[] = [];
    for (const target of targetsOf(node)) {
      const flow = !isUse(node, target);
      if (direct(target, node)) {
        const block = place(target);
        const shifted = shift(block.items, cursor);
        const own = shifted.find(
          (item): item is Extract<Item, { kind: 'act' }> =>
            item.kind === 'act' && item.node === target,
        )!;
        fanned.push({ ...own, flow });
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
        fanned.push({ lo: cursor, hi: cursor, at: cursor, flow });
        cursor += 1;
      }
    }
    // A chain runs straight down, over what it goes on to, and keeps free the lanes its block is in;
    // a fan-out is centred over the first and last of what it fans out to, and keeps free their lanes.
    // An act with a flow is over its flow; what it uses is beside it.
    const over = fanned.some((f) => f.flow) ? fanned.filter((f) => f.flow) : fanned;
    let lo = 0;
    let hi = 0;
    let at = 0;
    if (over.length === 1) {
      at = over[0]!.at;
      lo = Math.floor(at);
      hi = Math.ceil(at);
    } else if (over.length > 1) {
      at = (over[0]!.at + over[over.length - 1]!.at) / 2;
      lo = Math.min(...over.map((f) => f.lo));
      hi = Math.max(...over.map((f) => f.hi));
    }
    items.push({ kind: 'act', node, row: row.get(node)!, lo, hi, at });
    const at0 = at;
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
      // A join lines up under the act whose fan-out it closes, where nothing is in the way.
      const joinAt = block.items.find(
        (item): item is Extract<Item, { kind: 'act' }> => item.kind === 'act' && item.node === join,
      )!.at;
      let chosen: Item[] | undefined;
      for (const widen of [true, false]) {
        const candidate = at(at0 - joinAt, widen);
        if (!chosen && fits(candidate)) chosen = candidate;
      }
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
        width = Math.max(width, Math.ceil(item.kind === 'act' ? item.hi : item.lane) + 1);
      }
    }
    // A join lined up under this act may reach left of its first lane: the block starts there.
    const least = Math.min(
      0,
      ...items.map((item) => Math.floor(item.kind === 'act' ? item.lo : item.lane)),
    );
    if (least < 0) return { items: shift(items, -least), width: width - least };
    return { items, width };
  };

  const placed = place(root);
  let lanes = placed.width;
  const spans = new Map<FlowNode, { lo: number; hi: number; at: number }>();
  for (const item of placed.items) if (item.kind === 'act') spans.set(item.node, item);
  const exitLane = new Map<string, number>();
  for (const item of placed.items)
    if (item.kind === 'exit') exitLane.set(`${item.from.id}>${item.to.id}`, item.lane);

  // Where the graph was drawn before, the acts still in it stay where they
  // were: an act moves down only when an act now above it is at or below it,
  // and aside only when another block is in its place. A new act goes where
  // this layout would put it beside its first source, or the nearest free place.
  if (memory && ordered.some((node) => memory.acts.has(node.id))) {
    const fresh = new Map([...spans].map(([node, span]) => [node, span.at]));
    for (const node of ordered) {
      const sources = sourcesOf(node);
      const least = sources.length === 0 ? 0 : Math.max(...sources.map((s) => row.get(s)! + 1));
      row.set(node, Math.max(least, memory.acts.get(node.id)?.row ?? 0));
    }
    // Blocks in a row a lane apart do not touch; a line keeps half a lane from a block's lane.
    const blocks = new Map<number, number[]>();
    const inRow = (r: number) => blocks.get(r) ?? [];
    const moved = (node: FlowNode) => memory.acts.get(node.id)?.row !== row.get(node);
    const rowCount = Math.max(...ordered.map((node) => row.get(node)!)) + 1;
    for (let r = 0; r < rowCount; r++) {
      const here = ordered.filter((node) => row.get(node) === r);
      const kept = here
        .filter((node) => memory.acts.has(node.id))
        .sort(
          (a, b) =>
            Number(moved(a)) - Number(moved(b)) ||
            memory.acts.get(a.id)!.at - memory.acts.get(b.id)!.at,
        );
      for (const node of [...kept, ...here.filter((node) => !memory.acts.has(node.id))]) {
        const source = sourcesOf(node)[0];
        const want = Math.max(
          0,
          memory.acts.get(node.id)?.at ??
            (source
              ? spans.get(source)!.at + fresh.get(node)! - fresh.get(source)!
              : fresh.get(node)!),
        );
        const free = (at: number) =>
          at >= 0 && inRow(r).every((other) => Math.abs(other - at) >= 1);
        let at = want;
        for (let k = 1; !free(at); k++) at = free(want + k / 2) ? want + k / 2 : want - k / 2;
        blocks.set(r, [...inRow(r), at]);
        spans.set(node, { lo: Math.floor(at), hi: Math.ceil(at), at });
      }
    }
    // A line past rows between keeps the lane it had where that is still clear, or takes the nearest clear one.
    exitLane.clear();
    const runsAt = new Map<number, { r0: number; r1: number }[]>();
    const long = ordered.flatMap((from) =>
      targetsOf(from)
        .filter((to) => row.get(to)! > row.get(from)! + 1)
        .map((to) => ({ from, to, key: `${from.id}>${to.id}` })),
    );
    long.sort((a, b) => Number(!memory.exits.has(a.key)) - Number(!memory.exits.has(b.key)));
    const maxLane = () =>
      Math.max(...[...spans.values()].map((span) => Math.ceil(span.at)), ...exitLane.values());
    for (const { from, to, key } of long) {
      const r0 = row.get(from)! + 1;
      const r1 = row.get(to)! - 1;
      const clear = (lane: number) => {
        if (lane < 0) return false;
        for (let r = r0; r <= r1; r++)
          if (inRow(r).some((at) => Math.abs(at - lane) <= 0.5)) return false;
        return (runsAt.get(lane) ?? []).every((run) => run.r1 < r0 || run.r0 > r1);
      };
      const near = Math.round(spans.get(to)!.at);
      const candidates = [memory.exits.get(key) ?? near, near];
      for (let k = 1; k <= maxLane() + 2; k++) candidates.push(near + k, near - k);
      const lane = candidates.find(clear) ?? maxLane() + 1;
      runsAt.set(lane, [...(runsAt.get(lane) ?? []), { r0, r1 }]);
      exitLane.set(key, lane);
    }
    lanes = maxLane() + 1;
  }

  // Rows and gaps in pixels. Every block is one lane wide, where its act was
  // placed; lines leave it at its bottom centre and enter at its top centre.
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
    /**
     * Whether the turn is in the fan-out below `act`, in the lines below it of
     * the values it uses, or in the join above it.
     */
    readonly kind: 'out' | 'use' | 'in';
    readonly act: FlowNode;
    readonly x0: number;
    readonly x1: number;
  }
  interface Route {
    readonly from: FlowNode;
    readonly to: FlowNode;
    readonly use: boolean;
    readonly x0: number;
    readonly x1: number;
    readonly turns: Turn[];
  }
  const left = (node: FlowNode) => MARGIN + spans.get(node)!.at * LANE_W;
  // The lines down through rows between, each at its x over rows r0 to r1: kept apart.
  const runs = [...exitLane.entries()].map(([key, lane]) => {
    const [fromId, toId] = key.split('>');
    const from = ordered.find((node) => node.id === fromId)!;
    const to = ordered.find((node) => node.id === toId)!;
    return { key, x: center(lane), r0: row.get(from)!, r1: row.get(to)! };
  });
  /** Whether a line at `x` from row r0 down to row r1 passes no block in the rows between. */
  const clear = (key: string, x: number, r0: number, r1: number): boolean =>
    ordered.every((node) => {
      const r = row.get(node)!;
      return r <= r0 || r >= r1 || x <= left(node) - SIDE || x >= left(node) + BLOCK_W + SIDE;
    }) && runs.every((run) => run.key === key || run.x !== x || run.r1 <= r0 || run.r0 >= r1);
  const routes: Route[] = [];
  for (const from of ordered) {
    for (const to of targetsOf(from)) {
      const use = isUse(from, to);
      // A value enters the foot of an act whose flow leaves from its middle to the right of it.
      const x0 = center(spans.get(from)!.at) + (use && flowsOf(from).length > 0 ? USE_PORT : 0);
      const outKind = use ? 'use' : 'out';
      const x1 = center(spans.get(to)!.at);
      const r0 = row.get(from)!;
      const r1 = row.get(to)!;
      const lane = exitLane.get(`${from.id}>${to.id}`);
      const turns: Turn[] = [];
      if (r1 === r0 + 1 || lane === undefined) {
        if (x0 !== x1)
          turns.push(
            lane === undefined
              ? { gap: r0, kind: outKind, act: from, x0, x1 }
              : { gap: r0, kind: 'in', act: to, x0, x1 },
          );
      } else {
        const key = `${from.id}>${to.id}`;
        const x = [x1, x0].find((candidate) => clear(key, candidate, r0, r1)) ?? center(lane);
        const run = runs.find((other) => other.key === key)!;
        run.x = x;
        if (x0 !== x) turns.push({ gap: r0, kind: outKind, act: from, x0, x1: x });
        if (x !== x1) turns.push({ gap: r1 - 1, kind: 'in', act: to, x0: x, x1 });
      }
      routes.push({ from, to, use, x0, x1, turns });
    }
  }

  // Tracks in each gap, top down. Where one group's lines come down at a
  // lane and another's go on down from it, the first is above, so that the
  // two never share a stretch of line. Where an act's lines come down into
  // two groups, a group other lines cross there is below: a line from above
  // must end on it, not pass down through it.
  interface Group {
    readonly kind: Turn['kind'];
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
    const byAct = {
      out: new Map<FlowNode, Group>(),
      use: new Map<FlowNode, Group>(),
      in: new Map<FlowNode, Group>(),
    };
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
    const kindRank = { out: 0, use: 1, in: 2 } as const;
    const groups = [...byAct.out.values(), ...byAct.use.values(), ...byAct.in.values()].sort(
      (a, b) => kindRank[a.kind] - kindRank[b.kind] || a.l - b.l || a.first - b.first,
    );
    const shares = (a: ReadonlySet<number>, b: ReadonlySet<number>) => [...a].some((x) => b.has(x));
    const crossed = (g: Group, x: number) =>
      g.turns.some((t) => t.x0 !== x && Math.min(t.x0, t.x1) <= x && x <= Math.max(t.x0, t.x1));
    const above = (a: Group, b: Group) => {
      if (shares(a.ups, b.downs)) return true;
      return [...a.ups].some(
        (x) =>
          b.ups.has(x) &&
          (crossed(a, x) !== crossed(b, x) ? crossed(b, x) : a.kind !== 'in' && b.kind === 'in'),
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
  const trackTop = new Array<number>(rows).fill(TRACK_PAD);
  const trackBottom = new Array<number>(rows).fill(TRACK_PAD);
  for (const node of ordered) {
    const r = row.get(node)!;
    trackTop[r] = Math.max(trackTop[r]!, heights.get(node)! - rowHeight[r]! + TRACK_PAD);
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
      at: span.at,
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
    return { from: route.from, to: route.to, use: route.use, points };
  });

  return {
    acts,
    lines,
    width: MARGIN * 2 + (lanes - 1) * LANE_W + BLOCK_W,
    height,
    rows,
    lanes,
    exits: exitLane,
  };
}

/**
 * A rule's graph as drawn since it was opened: each layout starts from where
 * the last left its acts, so an edit keeps the graph's shape, and an act taken
 * out and put back returns to its place. Another rule starts afresh.
 */
export class Drawing {
  #key: string | undefined;
  #acts = new Map<string, { readonly row: number; readonly at: number }>();
  #exits = new Map<string, number>();

  lay(
    graph: FlowGraph,
    key: string,
    rootId: string,
    heightOf: (node: FlowNode, width: number) => number,
  ): ActLayout {
    if (key !== this.#key) {
      this.#key = key;
      this.#acts = new Map();
      this.#exits = new Map();
    }
    const laid = layoutActs(graph, rootId, heightOf, { acts: this.#acts, exits: this.#exits });
    for (const placed of laid.acts.values())
      this.#acts.set(placed.node.id, { row: placed.row, at: placed.at });
    for (const [line, lane] of laid.exits) this.#exits.set(line, lane);
    return laid;
  }
}
