// SPDX-License-Identifier: EPL-2.0
import { RootScape } from '@metascape/engine';
import { describe, expect, it } from 'vitest';
import { checkModel } from './check';
import { UnsupportedModelError } from './model-index';
import { compileModel, generationReport } from './interpreter';
import { InterpAgent } from './runtime';
import type { Attribute, Input, Model, Value } from './types';
import { upgradedModel, type V2Act } from './upgrade';

// A model of one agent type, `a`, with vector attributes, whose rule runs the acts given.

const model = (
  attributes: Record<string, Attribute>,
  acts: Record<string, V2Act>,
  count = 1,
): Model =>
  upgradedModel({
    schemaVersion: 2,
    id: 'test',
    language: 'typescript',
    attributes: { count: { type: 'integer', default: count } },
    acts: {
      build: { kind: 'build', targets: ['make'] },
      make: { kind: 'create', selected: 'build', agent: 'a', agentCount: { attribute: 'count' } },
    },
    agents: {
      a: {
        kind: 'agent',
        label: 'A',
        pluralLabel: 'As',
        attributes,
        acts: { step: { kind: 'rule', targets: ['first'] }, ...acts },
      },
    },
  });

const read = (root: RootScape, id: string, which = 0) => {
  const agent = root.scapes.find((s) => s.name === 'As')!.members[which] as InterpAgent;
  return agent.values[agent.info.attribute.get(id)!.index];
};

const modes = ['generated', 'interpreted'] as const;

const total = (items: readonly number[]) => items.reduce((a, b) => a + b, 0);

/** An act that sets an attribute of `a` to an evaluate, after it. */
const setting = (
  evaluate: string,
  attribute: string,
  call: { function: string; inputs: Input[] },
  targets: string[] = [],
): Record<string, V2Act> => ({
  [evaluate]: {
    kind: 'evaluate',
    selected: 'step',
    function: call.function,
    inputs: call.inputs,
    targets: [`${evaluate}Set`],
  },
  [`${evaluate}Set`]: {
    kind: 'set',
    selected: 'step',
    attribute: `a.${attribute}`,
    parameter: { evaluate },
    ...(targets.length > 0 && { targets }),
  },
});

describe('vector attributes', () => {
  it('start as the default: one value fills, a list gives each item', () => {
    const attributes: Record<string, Attribute> = {
      zeros: { type: 'integer', size: 3 },
      ones: { type: 'real', size: 2, default: 1 },
      each: { type: 'symbol', size: 2, default: ['x', 'y'] },
      flags: { type: 'boolean', size: 2 },
    };
    const root = new RootScape(
      compileModel(
        model(attributes, { first: { kind: 'evaluate', selected: 'step', function: 'timeNow' } }),
      ),
      { seed: 1 },
    );
    expect(read(root, 'zeros')).toEqual([0, 0, 0]);
    expect(read(root, 'ones')).toEqual([1, 1]);
    expect(read(root, 'each')).toEqual(['x', 'y']);
    expect(read(root, 'flags')).toEqual([false, false]);
  });

  it('are checked: a list as long as the size, of the type, and a size to have one', () => {
    const messages = (attributes: Record<string, Attribute>) =>
      checkModel(
        model(attributes, { first: { kind: 'evaluate', selected: 'step', function: 'timeNow' } }),
      )
        .filter((d) => d.severity === 'error')
        .map((d) => d.message);
    expect(messages({ v: { type: 'integer', size: 3, default: [1, 2] } })).toEqual([
      'The vector has 3 items, and 2 defaults are given.',
    ]);
    expect(messages({ v: { type: 'integer', default: [1, 2] } })).toEqual([
      'A list of defaults is for a vector: give the attribute a `size`.',
    ]);
    expect(messages({ v: { type: 'integer', size: 2, default: [1, 0.5] } })[0]).toMatch(
      /default must be an integer/,
    );
    expect(messages({ v: { type: 'integer', size: 2, default: [1, 2], min: 0, max: 5 } })).toEqual(
      [],
    );
  });

  it('do not gather data, and a vector of numbers of the model is a vector parameter', () => {
    const noop: Record<string, V2Act> = {
      first: { kind: 'evaluate', selected: 'step', function: 'timeNow' },
    };
    expect(
      checkModel(model({ v: { type: 'integer', size: 2, gatherData: true } }, noop))
        .filter((d) => d.severity === 'error')
        .map((d) => d.message),
    ).toEqual([
      'A vector does not gather data: gather data on the single values worked out from it.',
    ]);
    expect(
      checkModel(model({ v: { type: 'integer', size: 2, itemLabels: ['a'] } }, noop))
        .filter((d) => d.severity === 'error')
        .map((d) => d.message),
    ).toEqual(['The vector has 2 items, and 1 labels are given.']);

    const copying: Record<string, V2Act> = {
      first: {
        kind: 'set',
        selected: 'step',
        attribute: 'a.copy',
        parameter: { attribute: 'weights' },
      },
    };
    const withParameter = model({ copy: { type: 'real', size: 2 } }, copying);
    withParameter.attributes = {
      ...withParameter.attributes,
      weights: { type: 'real', size: 2, default: [1, 2], min: 0, itemLabels: ['x', 'y'] },
    };
    for (const execution of modes) {
      const compiled = compileModel(withParameter, { execution });
      expect(compiled.parameters['weights']).toMatchObject({
        type: 'vector',
        items: 'real',
        size: 2,
        default: [1, 2],
        min: 0,
        labels: ['x', 'y'],
      });
      const root = new RootScape(compiled, { seed: 1, parameters: { weights: [3, 4] } });
      root.run(1);
      expect(read(root, 'copy')).toEqual([3, 4]);
      expect(() => new RootScape(compiled, { seed: 1, parameters: { weights: [1] } })).toThrow(
        /expected 2 numbers/,
      );
      expect(() => new RootScape(compiled, { seed: 1, parameters: { weights: [-1, 1] } })).toThrow(
        /at least 0/,
      );
    }

    const ofBooleans = model({ v: { type: 'integer' } }, noop);
    ofBooleans.attributes = { ...ofBooleans.attributes, flags: { type: 'boolean', size: 2 } };
    expect(() => compileModel(ofBooleans)).toThrow(UnsupportedModelError);
  });

  it('may be sized by an integer attribute of the model, a parameter or one derived from them', () => {
    const noop: Record<string, V2Act> = {
      first: {
        kind: 'set',
        selected: 'step',
        attribute: 'a.copy',
        parameter: { attribute: 'a.chromosome' },
      },
    };
    const sized = (size: string) => {
      const sizedModel = model(
        { chromosome: { type: 'integer', size, default: 7 }, copy: { type: 'integer', size } },
        noop,
      );
      sizedModel.attributes = {
        ...sizedModel.attributes,
        bits: { type: 'integer', default: 3, min: 0, max: 10 },
        twice: { type: 'integer', derived: true },
      };
      sizedModel.acts = {
        ...sizedModel.acts,
        derive: { kind: 'derive', attribute: 'twice', value: { evaluate: 'double' } },
        double: {
          kind: 'evaluate',
          selected: 'derive',
          function: 'mul',
          inputs: [{ attribute: 'bits' }, { literal: 2 }],
        },
      };
      return sizedModel;
    };
    for (const execution of modes) {
      for (const [size, expected] of [
        ['bits', 3],
        ['twice', 6],
      ] as const) {
        const compiled = compileModel(sized(size), { execution });
        const root = new RootScape(compiled, { seed: 1 });
        root.run(1);
        expect(read(root, 'chromosome')).toEqual(Array.from({ length: expected }, () => 7));
        expect(read(root, 'copy')).toEqual(Array.from({ length: expected }, () => 7));
        const longer = new RootScape(compiled, { seed: 1, parameters: { bits: 4 } });
        longer.run(1);
        expect(read(longer, 'chromosome')).toHaveLength(expected === 3 ? 4 : 8);
        expect(Object.keys(compiled.parameters)).not.toContain('twice');
        expect(() => new RootScape(compiled, { seed: 1, parameters: { bits: 0 } })).toThrow(
          /a whole number, 1 or more/,
        );
      }
    }
    const messages = (model: Model) =>
      checkModel(model)
        .filter((d) => d.severity === 'error')
        .map((d) => d.message);
    const wrong = sized('bits');
    wrong.agents!['a']!.attributes!['nowhere'] = { type: 'integer', size: 'missing' };
    wrong.agents!['a']!.attributes!['dotted'] = { type: 'integer', size: 'a.copy' };
    wrong.attributes!['real'] = { type: 'real' };
    wrong.agents!['a']!.attributes!['real'] = { type: 'integer', size: 'real' };
    wrong.agents!['a']!.attributes!['labelled'] = {
      type: 'integer',
      size: 'bits',
      itemLabels: ['a'],
    };
    expect(messages(wrong)).toEqual([
      expect.stringMatching(/missing/),
      expect.stringMatching(/not of the model/),
      expect.stringMatching(/`real` is a real number/),
      expect.stringMatching(/no item labels/),
    ]);
    const asParameter = sized('bits');
    asParameter.attributes = {
      ...asParameter.attributes,
      parameterVector: { type: 'real', size: 'bits' },
    };
    expect(() => compileModel(asParameter)).toThrow(UnsupportedModelError);
  });

  it('are typed: a vector is set only to a vector, or a value that fills it', () => {
    const attributes: Record<string, Attribute> = {
      v: { type: 'integer', size: 2 },
      r: { type: 'real', size: 2 },
      n: { type: 'integer' },
    };
    const check = (acts: Record<string, V2Act>) =>
      checkModel(model(attributes, acts))
        .filter((d) => d.severity === 'error')
        .map((d) => d.message);
    const set = (attribute: string, parameter: Value) => ({
      first: { kind: 'set' as const, selected: 'step', attribute: `a.${attribute}`, parameter },
    });
    expect(check(set('v', { attribute: 'a.v' }))).toEqual([]);
    expect(check(set('r', { attribute: 'a.v' }))).toEqual([]);
    expect(check(set('v', { literal: 0 }))).toEqual([]);
    expect(check(set('n', { attribute: 'a.v' }))[0]).toMatch(/is a vector of integers/);
    expect(check(set('v', { attribute: 'a.r' }))[0]).toMatch(/is a vector of real numbers/);
  });

  for (const execution of modes) {
    describe(`with ${execution} execution`, () => {
      const run = (
        attributes: Record<string, Attribute>,
        acts: Record<string, V2Act>,
        periods = 1,
        seed = 1,
      ) => {
        const root = new RootScape(compileModel(model(attributes, acts), { execution }), { seed });
        root.run(periods);
        return root;
      };

      it('are changed by functions that give a new vector: shift, setItem, vector', () => {
        const root = run(
          {
            memory: { type: 'integer', size: 3 },
            counts: { type: 'integer', size: 3 },
            made: { type: 'integer', size: 2 },
            two: { type: 'integer' },
            three: { type: 'integer' },
          },
          {
            first: {
              kind: 'evaluate',
              selected: 'step',
              function: 'timeNow',
              targets: ['shifted', 'upped', 'listed'],
            },
            ...setting('shifted', 'memory', {
              function: 'shift',
              inputs: [{ attribute: 'a.memory' }, { evaluate: 'first' }],
            }),
            ...setting('upped', 'counts', {
              function: 'setItem',
              inputs: [{ attribute: 'a.counts' }, { literal: 1 }, { evaluate: 'first' }],
            }),
            ...setting('listed', 'made', {
              function: 'vector',
              inputs: [{ multiValue: ['a.two', 'a.three'] }],
            }),
          },
          3,
        );
        expect(read(root, 'memory')).toEqual([1, 2, 3]);
        expect(read(root, 'counts')).toEqual([0, 3, 0]);
        expect(read(root, 'made')).toEqual([0, 0]);
      });

      it('give an item, the length, a sum and an item at random', () => {
        const root = run(
          {
            v: { type: 'integer', size: 4, default: [5, 6, 7, 8] },
            picked: { type: 'integer' },
            size: { type: 'integer' },
            total: { type: 'integer' },
            any: { type: 'integer' },
          },
          {
            first: {
              kind: 'evaluate',
              selected: 'step',
              function: 'item',
              inputs: [{ attribute: 'a.v' }, { literal: 2 }],
              targets: ['pickedSet', 'length', 'total', 'any'],
            },
            pickedSet: {
              kind: 'set',
              selected: 'step',
              attribute: 'a.picked',
              parameter: { evaluate: 'first' },
            },
            ...setting('length', 'size', { function: 'length', inputs: [{ attribute: 'a.v' }] }),
            ...setting('total', 'total', { function: 'sum', inputs: [{ attribute: 'a.v' }] }),
            ...setting('any', 'any', { function: 'randomMember', inputs: [{ attribute: 'a.v' }] }),
          },
        );
        expect(read(root, 'picked')).toBe(7);
        expect(read(root, 'size')).toBe(4);
        expect(read(root, 'total')).toBe(26);
        expect([5, 6, 7, 8]).toContain(read(root, 'any'));
      });

      it('apply a function of single values to each item, and a single value beside a vector to all', () => {
        const root = run(
          {
            v: { type: 'real', size: 3, default: [1, 2, 3] },
            w: { type: 'real', size: 3, default: [10, 20, 30] },
            plus: { type: 'real', size: 3 },
            scaled: { type: 'real', size: 3 },
            positive: { type: 'boolean', size: 3 },
            counted: { type: 'integer', size: 3 },
          },
          {
            first: {
              kind: 'evaluate',
              selected: 'step',
              function: 'add',
              inputs: [{ attribute: 'a.v' }, { attribute: 'a.w' }],
              targets: ['plusSet', 'twice', 'greaterThan'],
            },
            plusSet: {
              kind: 'set',
              selected: 'step',
              attribute: 'a.plus',
              parameter: { evaluate: 'first' },
            },
            ...setting('twice', 'scaled', {
              function: 'mul',
              inputs: [{ attribute: 'a.v' }, { literal: 2 }],
            }),
            ...setting('greaterThan', 'positive', {
              function: 'greater',
              inputs: [{ attribute: 'a.v' }, { literal: 1.5 }],
            }),
          },
        );
        expect(read(root, 'plus')).toEqual([11, 22, 33]);
        expect(read(root, 'scaled')).toEqual([2, 4, 6]);
        expect(read(root, 'positive')).toEqual([false, true, true]);
      });

      it('take integer arithmetic of integer vectors, as for integers', () => {
        const root = run(
          {
            v: { type: 'integer', size: 2, default: [7, 9] },
            halves: { type: 'integer', size: 2 },
          },
          {
            first: {
              kind: 'evaluate',
              selected: 'step',
              function: 'div',
              inputs: [{ attribute: 'a.v' }, { literal: 2 }],
              targets: ['halvesSet'],
            },
            halvesSet: {
              kind: 'set',
              selected: 'step',
              attribute: 'a.halves',
              parameter: { evaluate: 'first' },
            },
          },
        );
        expect(read(root, 'halves')).toEqual([3, 4]);
      });

      it('draw an index by weights, the last when all are none', () => {
        const draws = (weights: number[], seeds: number) => {
          const counts = weights.map(() => 0);
          for (let seed = 1; seed <= seeds; seed++) {
            const root = run(
              {
                w: { type: 'real', size: weights.length, default: weights },
                drawn: { type: 'integer' },
              },
              {
                first: {
                  kind: 'evaluate',
                  selected: 'step',
                  function: 'randomWeighted',
                  inputs: [{ attribute: 'a.w' }],
                  targets: ['drawnSet'],
                },
                drawnSet: {
                  kind: 'set',
                  selected: 'step',
                  attribute: 'a.drawn',
                  parameter: { evaluate: 'first' },
                },
              },
              1,
              seed,
            );
            counts[read(root, 'drawn') as number]!++;
          }
          return counts;
        };
        const [none, all, other] = draws([0, 3, 0], 50);
        expect([none, all, other]).toEqual([0, 50, 0]);
        expect(draws([0, 0, 0], 20)).toEqual([0, 0, 20]);
        const split = draws([1, 3], 2000);
        expect(split[1]! / 2000).toBeGreaterThan(0.72);
        expect(split[1]! / 2000).toBeLessThan(0.78);
      });

      it('draw bits, mutate them, measure the distance between them and cross them over', () => {
        const bits = (n: number): Attribute => ({ type: 'integer', size: n });
        const root = run(
          {
            a: { type: 'integer', size: 4, default: [0, 0, 0, 0] },
            b: { type: 'integer', size: 4, default: [1, 1, 0, 1] },
            drawn: bits(4),
            same: bits(4),
            flipped: bits(4),
            crossed: bits(4),
            swapped: bits(4),
            none: bits(4),
            all: bits(4),
            far: { type: 'real' },
            field: { type: 'integer' },
          },
          {
            first: {
              kind: 'evaluate',
              selected: 'step',
              function: 'randomBits',
              inputs: [{ attribute: 'a.a' }],
              targets: [
                'drawnSet',
                'same',
                'flipped',
                'crossed',
                'swapped',
                'none',
                'all',
                'far',
                'field',
              ],
            },
            drawnSet: {
              kind: 'set',
              selected: 'step',
              attribute: 'a.drawn',
              parameter: { evaluate: 'first' },
            },
            ...setting('same', 'same', {
              function: 'mutate',
              inputs: [{ attribute: 'a.b' }, { literal: 0 }],
            }),
            ...setting('flipped', 'flipped', {
              function: 'mutate',
              inputs: [{ attribute: 'a.b' }, { literal: 1 }],
            }),
            ...setting('crossed', 'crossed', {
              function: 'crossover',
              inputs: [{ attribute: 'a.a' }, { attribute: 'a.b' }, { literal: 2 }],
            }),
            ...setting('swapped', 'swapped', {
              function: 'crossover',
              inputs: [{ attribute: 'a.b' }, { attribute: 'a.a' }, { literal: 2 }],
            }),
            ...setting('none', 'none', {
              function: 'crossover',
              inputs: [{ attribute: 'a.a' }, { attribute: 'a.b' }, { literal: 0 }],
            }),
            ...setting('all', 'all', {
              function: 'crossover',
              inputs: [{ attribute: 'a.a' }, { attribute: 'a.b' }, { literal: 9 }],
            }),
            ...setting('field', 'field', {
              function: 'binary',
              inputs: [{ attribute: 'a.b' }, { literal: 1 }, { literal: 3 }],
            }),
            ...setting('far', 'far', {
              function: 'hamming',
              inputs: [{ attribute: 'a.a' }, { attribute: 'a.b' }],
            }),
          },
        );
        expect(read(root, 'same')).toEqual([1, 1, 0, 1]);
        expect(read(root, 'flipped')).toEqual([0, 0, 1, 0]);
        expect(read(root, 'crossed')).toEqual([1, 1, 0, 0]);
        expect(read(root, 'swapped')).toEqual([0, 0, 0, 1]);
        expect(read(root, 'none')).toEqual([0, 0, 0, 0]);
        expect(read(root, 'all')).toEqual([1, 1, 0, 1]);
        expect(read(root, 'far')).toBe(0.75);
        // The bits 1 to 3 of 1,1,0,1 are 1,0,1: 1 + 0 + 4.
        expect(read(root, 'field')).toBe(5);
        const drawn = read(root, 'drawn') as number[];
        expect(drawn).toHaveLength(4);
        expect(drawn.every((bit) => bit === 0 || bit === 1)).toBe(true);
      });

      it('draw bits evenly, and flip them at the chance given', () => {
        let ones = 0;
        let flips = 0;
        const seeds = 300;
        for (let seed = 1; seed <= seeds; seed++) {
          const root = run(
            {
              w: { type: 'integer', size: 10 },
              bits: { type: 'integer', size: 10 },
              mutant: { type: 'integer', size: 10 },
            },
            {
              first: {
                kind: 'evaluate',
                selected: 'step',
                function: 'randomBits',
                inputs: [{ attribute: 'a.w' }],
                targets: ['bitsSet', 'mutate'],
              },
              bitsSet: {
                kind: 'set',
                selected: 'step',
                attribute: 'a.bits',
                parameter: { evaluate: 'first' },
              },
              ...setting('mutate', 'mutant', {
                function: 'mutate',
                inputs: [{ attribute: 'a.w' }, { literal: 0.25 }],
              }),
            },
            1,
            seed,
          );
          ones += total(read(root, 'bits') as number[]);
          flips += total(read(root, 'mutant') as number[]);
        }
        expect(ones / (seeds * 10)).toBeGreaterThan(0.46);
        expect(ones / (seeds * 10)).toBeLessThan(0.54);
        expect(flips / (seeds * 10)).toBeGreaterThan(0.21);
        expect(flips / (seeds * 10)).toBeLessThan(0.29);
      });

      it('refuse an item that is not there, vectors of unlike lengths, and a vector of the wrong size', () => {
        const attributes: Record<string, Attribute> = {
          v: { type: 'integer', size: 2 },
          w: { type: 'integer', size: 3 },
          x: { type: 'integer' },
        };
        expect(() =>
          run(attributes, {
            first: {
              kind: 'evaluate',
              selected: 'step',
              function: 'item',
              inputs: [{ attribute: 'a.v' }, { literal: 2 }],
            },
          }),
        ).toThrow(/no item 2 in a vector of 2/);
        expect(() =>
          run(attributes, {
            first: {
              kind: 'evaluate',
              selected: 'step',
              function: 'add',
              inputs: [{ attribute: 'a.v' }, { attribute: 'a.w' }],
            },
          }),
        ).toThrow(/Vectors of 2 and 3 items/);
        expect(() =>
          run(attributes, {
            first: {
              kind: 'evaluate',
              selected: 'step',
              function: 'vector',
              inputs: [{ multiValue: ['a.x', 'a.x', 'a.x'] }],
              targets: ['into'],
            },
            into: {
              kind: 'set',
              selected: 'step',
              attribute: 'a.v',
              parameter: { evaluate: 'first' },
            },
          }),
        ).toThrow(/holds 2 items, and 3 were given/);
      });
    });
  }

  it('run the same generated as interpreted, period by period', () => {
    const attributes: Record<string, Attribute> = {
      w: { type: 'real', size: 4, default: [1, 2, 3, 4] },
      memory: { type: 'integer', size: 3 },
      drawn: { type: 'integer' },
    };
    const acts: Record<string, V2Act> = {
      first: {
        kind: 'evaluate',
        selected: 'step',
        function: 'randomWeighted',
        inputs: [{ attribute: 'a.w' }],
        targets: ['remember', 'bump'],
      },
      ...setting('remember', 'memory', {
        function: 'shift',
        inputs: [{ attribute: 'a.memory' }, { evaluate: 'first' }],
      }),
      ...setting('bump', 'w', { function: 'add', inputs: [{ attribute: 'a.w' }, { literal: 1 }] }),
    };
    const states = (execution: 'generated' | 'interpreted') => {
      const root = new RootScape(compileModel(model(attributes, acts, 3), { execution }), {
        seed: 5,
      });
      const seen: unknown[] = [];
      for (let period = 0; period < 6; period++) {
        root.iterate();
        seen.push([0, 1, 2].map((i) => [read(root, 'w', i), read(root, 'memory', i)]));
      }
      return seen;
    };
    expect(states('generated')).toEqual(states('interpreted'));
    // Nothing about vectors is left to the interpreter by the generator.
    expect(generationReport(compileModel(model(attributes, acts)))?.interpreted).toEqual([]);
  });
});
