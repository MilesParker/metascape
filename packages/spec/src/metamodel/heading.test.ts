// SPDX-License-Identifier: EPL-2.0
import { RootScape } from '@metascape/engine';
import { describe, expect, it } from 'vitest';
import { checkModel } from './check';
import { compileModel, generationReport } from './interpreter';
import type { InterpAgent } from './runtime';
import type { Model } from './types';
import { upgradedModel, type V2Act } from './upgrade';

// Walkers in a continuous plane that move along a heading, or toward goals by their own speed.

const SIZE = 10;

const model = (acts: Record<string, V2Act>, borderRule: 'periodic' | 'aperiodic'): Model =>
  upgradedModel({
    schemaVersion: 2,
    id: 'test',
    language: 'typescript',
    acts: {
      build: { kind: 'build', targets: ['walkers', 'goals'] },
      walkers: { kind: 'create', selected: 'build', agent: 'walker', agentCount: { literal: 4 } },
      goals: { kind: 'create', selected: 'build', agent: 'goal', agentCount: { literal: 2 } },
    },
    spaces: {
      plane: {
        kind: 'continuous',
        label: 'Plane',
        borderRule,
        dimensions: ['width', 'height'],
        occupants: ['walker', 'goal'],
        attributes: {
          width: { type: 'real', default: SIZE },
          height: { type: 'real', default: SIZE },
        },
      },
    },
    agents: {
      goal: { kind: 'agent', label: 'Goal', pluralLabel: 'Goals' },
      walker: {
        kind: 'agent',
        label: 'Walker',
        pluralLabel: 'Walkers',
        attributes: {
          heading: { type: 'real', default: 0.5 },
          speed: { type: 'real', default: 3 },
          velocity: { type: 'real', default: 3 },
        },
        acts,
      },
    },
  });

/** Each period every walker moves its speed along its heading. */
const byHeading: Record<string, V2Act> = {
  walk: { kind: 'rule', targets: ['go'] },
  go: {
    kind: 'move',
    selected: 'walk',
    heading: { attribute: 'walker.heading' },
    distance: { attribute: 'walker.speed' },
  },
};

/** Each period every walker moves along its own heading by its own velocity. */
const onward: Record<string, V2Act> = {
  walk: { kind: 'rule', targets: ['go'] },
  go: { kind: 'move', selected: 'walk' },
};

/** Each period every walker moves its speed toward the nearest goal. */
const toward: Record<string, V2Act> = {
  walk: { kind: 'rule', targets: ['target'] },
  target: {
    kind: 'select',
    selected: 'walk',
    agent: 'goal',
    space: 'plane',
    targets: ['closest', 'there'],
  },
  closest: { kind: 'query', selected: 'target', function: 'nearest', targets: ['both'] },
  there: { kind: 'query', selected: 'target', function: 'toward', targets: ['both'] },
  both: { kind: 'all', selected: 'target', targets: ['step'] },
  step: {
    kind: 'move',
    selected: 'walk',
    destination: 'target',
    distance: { attribute: 'walker.speed' },
  },
};

const members = (root: RootScape, name: string) =>
  root.scapes.find((s) => s.name === name)!.members as unknown as InterpAgent[];

const places = (root: RootScape, name: string) =>
  members(root, name).map((a) => [a.x, a.y] as const);

/** The shortest signed distance between two coordinates of a periodic plane. */
const apart = (to: number, from: number) => ((((to - from) % SIZE) + SIZE * 1.5) % SIZE) - SIZE / 2;

describe('a move along a heading', () => {
  for (const execution of ['generated', 'interpreted'] as const) {
    it(`goes the distance along the heading, round the edge of a periodic plane (${execution})`, () => {
      const root = new RootScape(compileModel(model(byHeading, 'periodic'), { execution }), {
        seed: 3,
      });
      const before = places(root, 'Walkers');
      root.iterate();
      const after = places(root, 'Walkers');
      after.forEach(([x, y], i) => {
        expect(apart(x, before[i]![0] + 3 * Math.cos(0.5))).toBeCloseTo(0, 9);
        expect(apart(y, before[i]![1] + 3 * Math.sin(0.5))).toBeCloseTo(0, 9);
        expect(x).toBeGreaterThanOrEqual(0);
        expect(x).toBeLessThan(SIZE);
      });
    });

    it(`stops at the edge of an aperiodic plane (${execution})`, () => {
      const root = new RootScape(compileModel(model(byHeading, 'aperiodic'), { execution }), {
        seed: 3,
      });
      root.run(8);
      for (const [x, y] of places(root, 'Walkers')) {
        expect(x).toBeGreaterThan(SIZE - 1e-6);
        expect(y).toBeGreaterThan(SIZE - 1e-6);
        expect(x).toBeLessThanOrEqual(SIZE);
      }
    });
  }

  it('is generated, not left to the interpreter', () => {
    expect(generationReport(compileModel(model(byHeading, 'periodic')))?.interpreted).toEqual([]);
    expect(generationReport(compileModel(model(toward, 'periodic')))?.interpreted).toEqual([]);
  });

  it('must have a destination or a heading, and not both', () => {
    const errors = (acts: Record<string, V2Act>) =>
      checkModel(model(acts, 'periodic'))
        .filter((d) => d.severity === 'error')
        .map((d) => d.message);
    const both = { ...byHeading, go: { ...byHeading['go']!, destination: 'walk' } } as Record<
      string,
      V2Act
    >;
    const neither = { ...byHeading, go: { kind: 'move', selected: 'walk' } } as Record<
      string,
      V2Act
    >;
    const message =
      'A move has a destination to move to, or a heading to move along, and not both.';
    expect(errors(byHeading)).toEqual([]);
    expect(errors(both)).toEqual([message]);
    expect(errors(neither)).toEqual([]);
  });

  it('with neither, goes as far as the velocity, not a distance', () => {
    const far = { ...onward, go: { ...onward['go']!, distance: { literal: 2 } } } as Record<
      string,
      V2Act
    >;
    expect(
      checkModel(model(far, 'periodic'))
        .filter((d) => d.severity === 'error')
        .map((d) => d.path),
    ).toEqual(['agents.walker.acts.go.distance']);
  });
});

describe("a move along the agent's own heading", () => {
  for (const execution of ['generated', 'interpreted'] as const) {
    it(`goes its velocity along its heading (${execution})`, () => {
      const root = new RootScape(compileModel(model(onward, 'periodic'), { execution }), {
        seed: 3,
      });
      const before = places(root, 'Walkers');
      root.iterate();
      places(root, 'Walkers').forEach(([x, y], i) => {
        expect(apart(x, before[i]![0] + 3 * Math.cos(0.5))).toBeCloseTo(0, 9);
        expect(apart(y, before[i]![1] + 3 * Math.sin(0.5))).toBeCloseTo(0, 9);
      });
    });
  }

  it('is generated', () => {
    expect(generationReport(compileModel(model(onward, 'periodic')))?.interpreted).toEqual([]);
  });
});

describe('a move toward a goal by a distance', () => {
  for (const execution of ['generated', 'interpreted'] as const) {
    it(`covers the distance, and never goes past the goal (${execution})`, () => {
      const root = new RootScape(compileModel(model(toward, 'periodic'), { execution }), {
        seed: 5,
      });
      const goals = places(root, 'Goals');
      const nearest = (x: number, y: number) =>
        Math.min(...goals.map(([gx, gy]) => Math.hypot(apart(gx, x), apart(gy, y))));
      let before = places(root, 'Walkers').map(([x, y]) => nearest(x, y));
      for (let period = 0; period < 4; period++) {
        root.iterate();
        const after = places(root, 'Walkers').map(([x, y]) => nearest(x, y));
        after.forEach((d, i) => expect(d).toBeCloseTo(Math.max(0, before[i]! - 3), 6));
        before = after;
      }
    });
  }
});

describe('the place of an agent in a continuous plane', () => {
  for (const execution of ['generated', 'interpreted'] as const) {
    it(`is a real number, not a whole one (${execution})`, () => {
      const acts: Record<string, V2Act> = {
        look: { kind: 'rule', space: 'plane', targets: ['here'] },
        here: { kind: 'evaluate', selected: 'look', function: 'locationX', targets: ['plusZero'] },
        plusZero: {
          kind: 'evaluate',
          selected: 'look',
          function: 'add',
          inputs: [{ evaluate: 'here' }, { literal: 0 }],
          targets: ['keep'],
        },
        keep: {
          kind: 'set',
          selected: 'look',
          attribute: 'walker.speed',
          parameter: { evaluate: 'plusZero' },
        },
      };
      const root = new RootScape(compileModel(model(acts, 'periodic'), { execution }), { seed: 3 });
      root.iterate();
      for (const walker of members(root, 'Walkers')) {
        const speed = walker.values[walker.info.attribute.get('speed')!.index];
        expect(speed).toBe(walker.x);
        expect(Number.isInteger(walker.x)).toBe(false);
      }
    });
  }
});
