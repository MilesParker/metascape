// SPDX-License-Identifier: EPL-2.0
import { catalog } from '@metascape/models';
import { mscapeSourceOf } from '@metascape/models/mscape';
import { describe, expect, it } from 'vitest';
import { actKey, ModelOutline } from './outline';
import { pathOfKey, placeOf } from './paths';

const outlines = catalog
  .flatMap((suite) => suite.models)
  .flatMap((model) => {
    const source = mscapeSourceOf(model);
    return source
      ? [{ name: model.name, outline: new ModelOutline(source.model, source.options) }]
      : [];
  });

const at = (root: unknown, path: string): unknown =>
  path === ''
    ? root
    : path
        .split('.')
        .reduce<unknown>((value, key) => (value as Record<string, unknown>)?.[key], root);

describe('element keys and paths of the flat model', () => {
  it('name every item of the hierarchy and every act, and come back from the path', () => {
    expect(outlines.length).toBeGreaterThan(50);
    for (const { name, outline } of outlines) {
      const keys = [
        ...outline.labels.keys(),
        ...[...outline.owners.values()].flatMap((owner) =>
          [...owner.graph.nodes.keys()].map((id) => actKey(owner.key, id)),
        ),
      ];
      for (const key of keys) {
        const path = pathOfKey(outline, key);
        expect(path, `${name} ${key}`).toBeDefined();
        expect(at(outline.model, path!), `${name} ${key}`).toBeDefined();
        expect(placeOf(path!), `${name} ${key}`).toEqual({ key, field: '' });
      }
    }
  });

  it('read a diagnostic path as the element and its field', () => {
    expect(placeOf('agents.individual.acts.transmitted.inputs[0].evaluate')).toEqual({
      key: 'act:individual/transmitted',
      field: 'inputs[0].evaluate',
    });
    expect(
      placeOf('agents.world.agents.person.styles.look.acts.moves.members.step.selected'),
    ).toEqual({ key: 'act:world.person:look/moves.step', field: 'selected' });
    expect(placeOf('spaces.lattice.attributes.width.default')).toEqual({
      key: 'attr:lattice.width',
      field: 'default',
    });
    expect(placeOf('execution.rules[1]')).toEqual({ key: 'agent:', field: 'execution.rules[1]' });
  });
});
