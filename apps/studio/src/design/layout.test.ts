// SPDX-License-Identifier: EPL-2.0
import { catalog } from '@metascape/models';
import { mscapeSourceOf } from '@metascape/models/mscape';
import { describe, expect, it } from 'vitest';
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
});
