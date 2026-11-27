// SPDX-License-Identifier: EPL-2.0
import type { Datum, MethodAgent, MethodRandom, MethodScape } from '@metascape/spec';
import { describe, expect, it } from 'vitest';
import { runTrials } from './busy-beavers';

/** An agent or scape of the given attributes, as a method sees it. */
function holder(values: Record<string, Datum>): MethodAgent & MethodScape {
  return {
    id: 0,
    period: 0,
    cell: undefined,
    get: (id) => {
      if (!(id in values)) throw new Error(`no attribute ${id}`);
      return values[id]!;
    },
    set: (id, value) => {
      values[id] = value;
    },
  };
}

/** A stream of the given numbers, again and again. */
const stream = (...xs: number[]): MethodRandom => {
  let i = 0;
  return {
    unit: () => xs[i++ % xs.length]!,
    int: () => 0,
    chance: () => false,
    pick: (items) => items[0]!,
  };
};

const bits = (s: string) => [...s].map(Number);
const RULE_3 = bits('1101' + '1010' + '1000' + '1101' + '1001' + '1111');
const sum = (xs: Datum) => (xs as number[]).reduce((a, b) => a + b, 0);

/** A beaver as the model makes it, of `states` states, with 100 rules for each algorithm. */
function beaver(kind: string, states: number, values: Record<string, Datum> = {}) {
  const ruleLength = (states < 4 ? 4 : 5) * 2 * states;
  return holder({
    kind,
    firstTime: false,
    rule: new Array(ruleLength).fill(0),
    tape: new Array(512).fill(0),
    transitions: 0,
    lastSubRule: 0,
    subRuleUsed: new Array(states * 2).fill(0),
    subRuleOnes: new Array(states * 2).fill(0),
    statusUsed: new Array(states).fill(0),
    writtenOnes: 0,
    steps: 0,
    averageOnes: 0,
    maxOnes: 0,
    rules: new Array(100 * ruleLength).fill(0),
    newRules: new Array(100 * ruleLength).fill(0),
    fitness: new Array(100 * states).fill(0),
    currentRule: new Array(states).fill(0),
    ...values,
  });
}
const scape = (states: number, subStepsPerStep = 1) =>
  holder({ states, maxTransitions: 50, subStepsPerStep });

describe('runTrials: the machine', () => {
  it('runs the static three-state rule to its halt, as worked by hand', () => {
    // 00 -> 1R1, 01 -> 1L2, 10 -> 1L0, 11 -> 1R1, 20 -> 1L1, 21 -> 1R3: 13 transitions, the
    // last in state 2 reading 1 (entry 5), leaving six ones; every state and entry is used.
    const s = beaver('s', 3, { rule: RULE_3 });
    runTrials.run(s, scape(3), stream(0));
    expect(s.get('transitions')).toBe(13);
    expect(s.get('writtenOnes')).toBe(6);
    expect(sum(s.get('tape'))).toBe(6);
    expect(s.get('lastSubRule')).toBe(5);
    expect(s.get('statusUsed')).toEqual([1, 1, 1]);
    expect(s.get('subRuleUsed')).toEqual([1, 1, 1, 1, 1, 1]);
    expect([s.get('steps'), s.get('averageOnes'), s.get('maxOnes')]).toEqual([1, 6, 6]);
  });

  it('credits the entries used, and the last the ones, when the machine halts', () => {
    // Two states: 00 -> 1R2 halts at once. Entry 0 is used and writes a 1 over a 0 (+1), then
    // gains the one on the tape.
    const s = beaver('s', 2, { rule: bits('1110' + '0000' + '0000' + '0000') });
    runTrials.run(s, scape(2), stream(0));
    expect(s.get('transitions')).toBe(1);
    expect(s.get('subRuleOnes')).toEqual([2, 0, 0, 0]);
    expect(s.get('statusUsed')).toEqual([1, 0]);
  });

  it('scores -1 for a machine that does not halt, and debits the entries used', () => {
    // 00 -> 1R0: it runs right for ever, writing a 1 each time (+50 to entry 0, then -50).
    const s = beaver('s', 2, { rule: bits('1100' + '1100' + '0000' + '0000') });
    runTrials.run(s, scape(2, 3), stream(0));
    expect(s.get('transitions')).toBe(50);
    expect(s.get('writtenOnes')).toBe(-1);
    expect(s.get('subRuleOnes')).toEqual([0, 0, 0, 0]);
    expect([s.get('steps'), s.get('averageOnes'), s.get('maxOnes')]).toEqual([3, -3, 0]);
  });

  it('tries one more machine on the static beaver’s first step', () => {
    const s = beaver('s', 3, { rule: RULE_3, firstTime: true });
    runTrials.run(s, scape(3, 100), stream(0));
    expect(s.get('steps')).toBe(101);
    expect(s.get('firstTime')).toBe(false);
    runTrials.run(s, scape(3, 100), stream(0));
    expect(s.get('steps')).toBe(201);
  });

  it('draws a fresh random table for each trial of a beaver of kind r', () => {
    const r = beaver('r', 2);
    runTrials.run(r, scape(2), stream(0.2, 0.7, 0.7, 0.2));
    expect(r.get('rule')).toEqual(bits('0110011001100110'));
  });
});

describe('runTrials: the genetic algorithm', () => {
  /** Rules of 16 bits, each all of one bit: rule i is all (i mod 2). */
  const alternating = () => Array.from({ length: 100 * 16 }, (_, i) => Math.trunc(i / 16) % 2);

  it('hands out the first rule before any trial, and records nothing', () => {
    const g = beaver('g', 2, { rules: alternating() });
    runTrials.run(g, scape(2), stream(0.5));
    expect(g.get('currentRule')).toEqual([0, 0]);
    expect(g.get('rule')).toEqual(new Array(16).fill(0));
    expect(sum(g.get('fitness'))).toBe(0);
  });

  it('records the sum of the last trial’s credits for a whole table, and moves on', () => {
    const g = beaver('g', 2, {
      rules: alternating(),
      currentRule: [4, 0],
      statusUsed: [1, 0],
      subRuleOnes: [3, 1, 2, 0],
    });
    runTrials.run(g, scape(2), stream(0.5));
    expect((g.get('fitness') as number[])[4]).toBe(6);
    expect(g.get('currentRule')).toEqual([5, 0]);
    expect(g.get('rule')).toEqual(new Array(16).fill(1));
  });

  it("records each reached state's two credits for a beaver of kind m", () => {
    // Each algorithm's rules are of 8 bits: state 1's rule 8 starts at bit 100 * 8 + 8 * 8.
    const rules = Array.from({ length: 1600 }, (_, i) => ((i * 7) % 3 === 0 ? 1 : 0));
    const m = beaver('m', 2, {
      rules,
      currentRule: [2, 7],
      statusUsed: [0, 1],
      subRuleOnes: [3, 1, 2, 0],
    });
    runTrials.run(m, scape(2), stream(0.5));
    const fitness = m.get('fitness') as number[];
    expect(fitness[2]).toBe(0);
    expect(fitness[100 + 7]).toBe(2);
    // State 0 was not reached by the last trial, so its algorithm keeps its rule.
    expect(m.get('currentRule')).toEqual([2, 8]);
    expect(m.get('rule')).toEqual([...rules.slice(16, 24), ...rules.slice(864, 872)]);
  });

  it('breeds a new generation after the last rule', () => {
    const g = beaver('g', 2, {
      rules: alternating(),
      currentRule: [99, 0],
      statusUsed: [1, 0],
      subRuleOnes: [3, 1, 2, 0],
    });
    const before = [...(g.get('rules') as number[])];
    runTrials.run(g, scape(2), stream(0.3, 0.7, 0.9, 0.1));
    expect(g.get('currentRule')).toEqual([0, 0]);
    const after = g.get('rules') as number[];
    expect(after).not.toEqual(before);
    expect(after).toHaveLength(before.length);
    expect(after.every((b) => b === 0 || b === 1)).toBe(true);
    expect(g.get('rule')).toEqual(after.slice(0, 16));
  });
});
