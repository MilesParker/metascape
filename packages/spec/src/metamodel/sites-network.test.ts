// SPDX-License-Identifier: EPL-2.0
import { RootScape } from '@metascape/engine';
import { describe, expect, it } from 'vitest';
import { checkModel } from './check';
import { compileModel, generationReport } from './interpreter';
import type { InterpAgent } from './runtime';
import type { Model, NetworkSpace } from './types';
import { upgradedModel } from './upgrade';

// Walkers standing on the nodes of a network that makes its own, as they would on the cells of a grid.

const model = (route: Partial<NetworkSpace>): Model =>
  upgradedModel({
    schemaVersion: 2,
    id: 'test',
    language: 'typescript',
    acts: {
      build: { kind: 'build', targets: ['walkers'] },
      walkers: { kind: 'create', selected: 'build', agent: 'walker', agentCount: { literal: 2 } },
    },
    spaces: {
      route: {
        kind: 'network',
        label: 'Route',
        directed: true,
        size: 'count',
        cells: 'stop',
        occupants: ['walker'],
        attributes: { count: { type: 'integer', default: 1 } },
        ...route,
      },
    },
    agents: {
      stop: { kind: 'agent', label: 'Stop', pluralLabel: 'Stops' },
      walker: {
        kind: 'agent',
        label: 'Walker',
        pluralLabel: 'Walkers',
        acts: {
          start: { kind: 'initialize', space: 'route', targets: ['pick'] },
          pick: {
            kind: 'select',
            selected: 'start',
            agent: 'stop',
            space: 'route',
            targets: ['go'],
          },
          go: { kind: 'move', selected: 'start', destination: 'pick' },
        },
      },
    },
  });

const errors = (m: Model) =>
  checkModel(m)
    .filter((d) => d.severity === 'error')
    .map((d) => d.message);

describe('a network with nodes of its own', () => {
  for (const execution of ['generated', 'interpreted'] as const) {
    it(`holds one walker to a node, and as many as stand there if it allows several (${execution})`, () => {
      const stand = (multiOccupant: boolean) => {
        const root = new RootScape(compileModel(model({ multiOccupant }), { execution }), {
          seed: 3,
        });
        const nodes = root.scapes.find((s) => s.name === 'Route')!;
        return [
          nodes.size,
          ...[...nodes.members].map(
            (n) => (n as never as { occupants: unknown[] }).occupants.length,
          ),
        ];
      };
      expect(stand(false)).toEqual([1, 1]);
      expect(stand(true)).toEqual([1, 2]);
    });
  }

  it('is generated, not left to the interpreter', () => {
    expect(generationReport(compileModel(model({})))?.interpreted).toEqual([]);
  });

  it('puts each walker on a node, and the nodes are as many as the size says', () => {
    const root = new RootScape(compileModel(model({}), { execution: 'generated' }), {
      seed: 3,
      parameters: { 'route.count': 5 } as never,
    });
    const nodes = root.scapes.find((s) => s.name === 'Route')!;
    expect(nodes.size).toBe(5);
    const walkers = root.scapes.find((s) => s.name === 'Walkers')!
      .members as unknown as InterpAgent[];
    expect(walkers.every((w) => w.hostCell !== undefined)).toBe(true);
    expect(new Set(walkers.map((w) => w.hostCell)).size).toBe(2);
  });

  it('is checked: a size is an integer attribute of the network; nodes to fill, and several to a node, need one', () => {
    expect(errors(model({}))).toEqual([]);
    expect(errors(model({ size: 'missing' }))[0]).toMatch(/is not an attribute of this space/);
    expect(
      errors(model({ attributes: { count: { type: 'real', default: 1 } } })).join(' '),
    ).toMatch(/must be an integer/);
    const without = { ...(model({}).spaces!['route'] as NetworkSpace) };
    delete without.size;
    const bare = { ...model({}), spaces: { route: without } } as Model;
    expect(errors(bare).join(' ')).toMatch(
      /Only a network with a size has nodes of its own to fill/,
    );
    expect(
      errors({ ...bare, spaces: { route: { ...without, multiOccupant: true } } } as Model).join(
        ' ',
      ),
    ).toMatch(/Only a network with a size has nodes of its own for agents to stand on/);
  });
});
