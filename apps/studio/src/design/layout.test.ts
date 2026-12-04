// SPDX-License-Identifier: EPL-2.0
import { catalog } from '@metascape/models';
import { mscapeSourceOf } from '@metascape/models/mscape';
import { describe, expect, it } from 'vitest';
import type { FlowNode } from '@metascape/spec';
import { layoutActs, type ActLayout } from './layout';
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
 * The acts a reader can follow the lines to from each act, as drawn: along
 * each line's direction, turning only where some line turns, starts or ends.
 */
function followed(layout: ActLayout): Map<FlowNode, Set<FlowNode>> {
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
  const found = new Map<FlowNode, Set<FlowNode>>();
  for (const act of layout.acts.values()) {
    const reached = new Set<FlowNode>();
    const start = layout.lines.find((line) => line.from === act.node)?.points[0];
    if (!start) continue;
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
    found.set(act.node, reached);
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
      expect(line.points[0]).toEqual([from.x + from.w / 2, from.y + from.h]);
      expect(line.points[line.points.length - 1]).toEqual([to.x + to.w / 2, to.y]);
      for (let i = 1; i < line.points.length; i++) {
        const [x0, y0] = line.points[i - 1]!;
        const [x1, y1] = line.points[i]!;
        expect(x0 === x1 || y0 === y1, `${line.from.id} → ${line.to.id}`).toBe(true);
      }
    }
  });

  it.each(graphs)('$name: lines lead from an act only to its targets', (graph) => {
    const layout = layoutOf(graph);
    for (const [node, reached] of followed(layout)) {
      const targets = new Set(node.targets);
      const stray = [...reached].filter((target) => !targets.has(target)).map((t) => t.id);
      expect(stray, `from ${node.id}`).toEqual([]);
    }
  });
});
