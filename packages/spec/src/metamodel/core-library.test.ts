// SPDX-License-Identifier: EPL-2.0
import { describe, expect, it } from 'vitest';
import { checkLibrary } from './check';
import { coreLibrary } from './core-library';
import type { Library, LibraryFunction } from './types';

function allFunctions(library: Library): Map<string, LibraryFunction> {
  const found = new Map<string, LibraryFunction>();
  const visit = (lib: Library) => {
    for (const [id, fn] of Object.entries(lib.functions ?? {})) found.set(id, fn);
    for (const sub of Object.values(lib.subs ?? {})) visit(sub);
  };
  visit(library);
  return found;
}

const functions = allFunctions(coreLibrary);

describe('the core library', () => {
  it('checks clean: valid structure, unique IDs, optional inputs last', () => {
    expect(checkLibrary(coreLibrary)).toEqual([]);
  });

  it('has the constants of the original, numeric ones taking the type of where they are used', () => {
    expect(coreLibrary.constants).toMatchObject({
      true: { type: 'boolean', value: true },
      false: { type: 'boolean', value: false },
      zero: { type: 'numeric', value: 0 },
      unit: { type: 'numeric', value: 1 },
    });
  });

  it('reports duplicate function IDs across sub-libraries', () => {
    const library: Library = {
      subs: {
        operators: { functions: { pow: { symbol: '^' } } },
        math: { functions: { pow: {} } },
      },
    };
    expect(checkLibrary(library)).toEqual([
      {
        path: 'subs.math.functions.pow',
        severity: 'error',
        message: expect.stringContaining('already used at subs.operators.functions.pow'),
      },
    ]);
  });

  it('has every function the AMP examples use', () => {
    // But for the query terms that are now a select's own: all, includeSelf, nearest, minimize,
    // maximize (`take` and `includeSelf`) and toward (`step` of a move).
    const used = [
      'identical',
      'available',
      'add',
      'neighbor',
      'lesser',
      'graphicFill',
      'randomUnit',
      'randomInRange',
      'shapeOval',
      'different',
      'sub',
      'timeNow',
      'colorBlue',
      'colorRed',
      'colorGreen',
      'shapeRectangle',
      'colorBlack',
      'uniformAdditiveDistribution',
      'within',
      'increment',
      'colorYellow',
      'colorOrange',
      'colorRGB',
      'div',
      'greater',
      'identity',
      'not',
      'colorGray',
      'mul',
      'min',
      'randomToLimit',
      'randomIs',
      'graphicOutline',
      'here',
      'greaterorEqual',
      'randomState',
      'abs',
      'lesserorEqual',
    ];
    expect(used.filter((id) => !functions.has(id))).toEqual([]);
  });

  it('leaves out withinBoundaries and boundary2D (R11)', () => {
    for (const id of ['withinBoundaries', 'boundary2D']) {
      expect(functions.has(id), id).toBe(false);
    }
  });

  it('has the array functions back with vectors (R3 reversed)', () => {
    for (const id of ['item', 'length', 'randomMember', 'randomWeighted', 'setItem', 'shift']) {
      expect(functions.has(id), id).toBe(true);
    }
  });

  it('keeps the sub-libraries of the original, with 2D vectors added', () => {
    expect(Object.keys(coreLibrary.subs ?? {})).toEqual([
      'operators',
      'aggregates',
      'spatial',
      'random',
      'graphic',
      'time',
      'math',
      'vectors2D',
      'list',
      'distribution',
    ]);
    expect(Object.keys(coreLibrary.subs?.operators?.subs ?? {})).toEqual([
      'logicalOperators',
      'numericOperators',
    ]);
  });

  it('types prototypes', () => {
    expect(functions.get('within')).toMatchObject({
      output: { type: 'boolean' },
      inputs: { distance: { type: 'numeric', label: 'Distance' } },
    });
    expect(functions.get('randomUnit')).toMatchObject({
      output: { type: 'real' },
    });
    expect(functions.get('add')).toMatchObject({ symbol: '+', output: { type: 'numeric' } });
    expect(functions.get('uniformAdditiveDistribution')?.inputs?.states).toMatchObject({
      type: 'generic',
      multiple: true,
    });
  });

  it('gives `not` a boolean input and `randomState` the type of its state', () => {
    expect(functions.get('not')?.inputs?.arg0?.type).toBe('boolean');
    const randomState = functions.get('randomState');
    expect(randomState?.output?.type).toBe('generic');
  });

  it('makes `and`, `or`, `not` and `choose` functions, and conditions of the comparisons', () => {
    for (const id of ['and', 'or', 'not', 'lesser', 'equal']) {
      expect(functions.get(id)?.output?.type, id).toBe('boolean');
    }
    expect(functions.get('choose')?.output?.type).toBe('generic');
  });
});
