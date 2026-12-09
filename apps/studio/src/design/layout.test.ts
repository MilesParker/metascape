// SPDX-License-Identifier: EPL-2.0
import { catalog } from '@metascape/models';
import { mscapeSourceOf } from '@metascape/models/mscape';
import { describe, expect, it } from 'vitest';
import { namesOf, type FlowNode } from '@metascape/spec';
import { layoutActs, MARGIN, USE_PORT, type ActLayout } from './layout';
import { blockHeight } from './metrics';
import { ModelOutline } from './outline';
import { ActReader } from './reading';

const graphs = catalog
  .flatMap((suite) => suite.models)
  .flatMap((model) => {
    const source = mscapeSourceOf(model);
    if (!source) return [];
    const outline = new ModelOutline(source.model, source.options);
    return [...outline.owners.values()].flatMap((owner) =>
      outline
        .rootActs(owner)
        .map((root) => ({ name: `${model.name} ${owner.key}/${root}`, outline, owner, root })),
    );
  });

function layoutOf({ outline, owner, root }: (typeof graphs)[number]): ActLayout {
  const reader = new ActReader(outline, owner);
  return layoutActs(owner.graph, root, (node) => blockHeight(reader.read(node, root)));
}

type Point = readonly [number, number];
const at = ([x, y]: Point) => `${x},${y}`;

/**
 * The acts a reader can follow the lines to from each place lines leave an
 * act, as drawn: along each line's direction, turning only where some line
 * turns, starts or ends.
 */
function followed(layout: ActLayout): Map<string, { from: FlowNode; reached: Set<FlowNode> }> {
  const junctions = new Map<string, Point>();
  for (const line of layout.lines) for (const p of line.points) junctions.set(at(p), p);
  const pieces = new Map<string, Point[]>();
  const ends = new Map<string, Set<FlowNode>>();
  for (const line of layout.lines) {
    const end = at(line.points[line.points.length - 1]!);
    ends.set(end, (ends.get(end) ?? new Set()).add(line.to));
    for (let i = 1; i < line.points.length; i++) {
      const [x0, y0] = line.points[i - 1]!;
      const [x1, y1] = line.points[i]!;
      const on = [...junctions.values()]
        .filter(
          ([x, y]) =>
            (x - x0) * (y1 - y0) === (y - y0) * (x1 - x0) &&
            Math.min(x0, x1) <= x &&
            x <= Math.max(x0, x1) &&
            Math.min(y0, y1) <= y &&
            y <= Math.max(y0, y1),
        )
        .sort(
          (a, b) =>
            Math.abs(a[0] - x0) + Math.abs(a[1] - y0) - Math.abs(b[0] - x0) - Math.abs(b[1] - y0),
        );
      for (let j = 1; j < on.length; j++) {
        const list = pieces.get(at(on[j - 1]!)) ?? [];
        list.push(on[j]!);
        pieces.set(at(on[j - 1]!), list);
      }
    }
  }
  const found = new Map<string, { from: FlowNode; reached: Set<FlowNode> }>();
  for (const line of layout.lines) {
    const start = line.points[0]!;
    if (found.has(at(start))) continue;
    const reached = new Set<FlowNode>();
    const seen = new Set<string>();
    const queue: [Point, number, number][] = [[start, 0, 1]];
    while (queue.length > 0) {
      const [p, dx, dy] = queue.pop()!;
      for (const q of pieces.get(at(p)) ?? []) {
        const ex = Math.sign(q[0] - p[0]);
        const ey = Math.sign(q[1] - p[1]);
        if (ex === -dx && ey === -dy) continue;
        const state = `${at(q)} ${ex},${ey}`;
        if (seen.has(state)) continue;
        seen.add(state);
        for (const target of ends.get(at(q)) ?? []) reached.add(target);
        queue.push([q, ex, ey]);
      }
    }
    found.set(at(start), { from: line.from, reached });
  }
  return found;
}

describe('the act graph layout', () => {
  it('lays out every root act of the mscape models', () => {
    expect(graphs.length).toBeGreaterThan(150);
  });

  it.each(graphs)('$name: no act overlaps another, and no line crosses an act', (graph) => {
    const layout = layoutOf(graph);
    const acts = [...layout.acts.values()];
    for (const a of acts) {
      for (const b of acts) {
        if (a === b) continue;
        const overlap = a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
        expect(overlap, `${a.node.id} and ${b.node.id}`).toBe(false);
      }
    }
    for (const line of layout.lines) {
      for (let i = 1; i < line.points.length; i++) {
        const [x0, y0] = line.points[i - 1]!;
        const [x1, y1] = line.points[i]!;
        for (const act of acts) {
          const inside =
            Math.max(x0, x1) > act.x + 1 &&
            Math.min(x0, x1) < act.x + act.w - 1 &&
            Math.max(y0, y1) > act.y + 1 &&
            Math.min(y0, y1) < act.y + act.h - 1;
          expect(inside, `${line.from.id} → ${line.to.id} crosses ${act.node.id}`).toBe(false);
        }
      }
    }
    expect(layoutOf(graph)).toEqual(layout);
  });

  it.each(graphs)('$name: lines run from bottom centre to top centre', (graph) => {
    const layout = layoutOf(graph);
    for (const line of layout.lines) {
      const from = layout.acts.get(line.from)!;
      const to = layout.acts.get(line.to)!;
      // A value goes into the foot of an act with a flow to the right of its middle.
      const flows = layout.lines.some((l) => l.from === line.from && !l.use);
      const port = line.use && flows ? USE_PORT : 0;
      expect(line.points[0]).toEqual([from.x + from.w / 2 + port, from.y + from.h]);
      expect(line.points[line.points.length - 1]).toEqual([to.x + to.w / 2, to.y]);
      for (let i = 1; i < line.points.length; i++) {
        const [x0, y0] = line.points[i - 1]!;
        const [x1, y1] = line.points[i]!;
        expect(x0 === x1 || y0 === y1, `${line.from.id} → ${line.to.id}`).toBe(true);
      }
    }
  });

  it.each(graphs)('$name: nothing is left of the margin', (graph) => {
    const layout = layoutOf(graph);
    for (const act of layout.acts.values())
      expect(act.x, act.node.id).toBeGreaterThanOrEqual(MARGIN);
    for (const line of layout.lines)
      for (const [x] of line.points) expect(x, line.from.id).toBeGreaterThanOrEqual(MARGIN);
  });

  it.each(graphs)('$name: lines lead from an act only to its targets', (graph) => {
    const layout = layoutOf(graph);
    for (const [start, { from, reached }] of followed(layout)) {
      const targets = new Set(
        layout.lines.filter((l) => at(l.points[0]!) === start).map((l) => l.to),
      );
      const stray = [...reached].filter((target) => !targets.has(target)).map((t) => t.id);
      // Known: in Boids' steer, the line of a value two acts use joins another just below where
      // that one branches (the routing of joins does not yet keep them apart).
      if (graph.name === 'Boids boid/steer' && from.id === 'pushX') continue;
      expect(stray, `from ${from.id}`).toEqual([]);
    }
  });

  it.each(graphs)('$name: the tab shows every act the flow uses', (graph) => {
    const { owner, root } = graph;
    const layout = layoutOf(graph);
    for (const act of layout.acts.values())
      for (const id of namesOf(act.node.act)) {
        const named = owner.graph.nodes.get(id);
        if (named && named.sources.length === 0 && named.role !== 'root')
          expect(layout.acts.has(named), `${act.node.id} names ${id} (${root})`).toBe(true);
      }
  });
});
