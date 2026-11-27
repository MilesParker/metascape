// SPDX-License-Identifier: EPL-2.0 AND BSD-3-Clause
//
// The method of the Busy Beavers suite (models/mscape/brookings/bb), ported by hand from
// Ascape 5.6.1: edu.brook.bb.Beaver (the trials and the machine), edu.brook.bb.Bga (the genetic
// algorithm) and edu.brook.bb.Brr (random rules), by way of the coded port in
// models/coded/brookings/bb (R21, docs/methods.md).
// Original: Copyright 1998-2007 The Brookings Institution, with revisions by Metascape LLC, and others.
// All rights reserved. Used under the BSD license in LICENSES/brookings-models-license.txt.
// This port: Copyright (c) 2026 Miles Parker and contributors, under EPL-2.0.
//
// The method keeps no state of its own: what lasts between steps is in the beaver's attributes,
// read at the start of a step and written back at its end.
import { defineMethod } from '@metascape/spec';
import type * as Bb from './types.generated';

/** Bits of the next state in a rule entry (legacy `mode`): 2 for fewer than four states, else 3. */
const nextStateBits = (states: number) => (states < 4 ? 2 : 3);

/** A beaver's attributes, as the trials of a step work on them. */
interface Beaver {
  readonly kind: string;
  rule: number[];
  tape: number[];
  transitions: number;
  lastSubRule: number;
  subRuleUsed: number[];
  subRuleOnes: number[];
  statusUsed: number[];
  writtenOnes: number;
  steps: number;
  averageOnes: number;
  maxOnes: number;
  rules: number[];
  newRules: number[];
  fitness: number[];
  currentRule: number[];
}

/**
 * Runs the beaver's trials for one step (legacy `Beaver.step` and `subStep`): the Trials per step,
 * and for the static beaver one more on its first step (legacy `firstTime`), which the initialize
 * makes by causing the step. Each trial:
 *
 * - takes a rule table by the beaver's kind: `s` keeps its static rule (set at the start), `r`
 *   draws a table of random bits (legacy `Brr`), and `g` and `m` take a turn of their genetic
 *   algorithms ({@link searchRules});
 * - runs the machine on a blank tape to its halt or to the Maximum transitions
 *   ({@link runMachine});
 * - counts the ones on the tape if it halted (else -1, legacy `writtenOnes`), and settles the
 *   credits of the table's entries: when it halted, the entry used last gains the ones; when it did
 *   not, each entry used loses what the entry used last had;
 * - adds the ones to the beaver's total (legacy `averageOnes`, a total despite its name), counts the
 *   trial (`steps`) and keeps the most ones (`maxOnes`, legacy: `if (maxOnes < writtenOnes)`).
 *
 * The last trial's machine is left on the beaver; its credits and states reached are what the
 * genetic algorithm records as fitness at the start of the next trial, in this step or the next.
 */
export const runTrials = defineMethod<Bb.Beaver, Bb.Scape>((agent, scape, random) => {
  const beaver: Beaver = {
    kind: agent.kind,
    rule: [...agent.rule],
    tape: [...agent.tape],
    subRuleUsed: [...agent.subRuleUsed],
    subRuleOnes: [...agent.subRuleOnes],
    statusUsed: [...agent.statusUsed],
    rules: [...agent.rules],
    newRules: [...agent.newRules],
    fitness: [...agent.fitness],
    currentRule: [...agent.currentRule],
    transitions: agent.transitions,
    lastSubRule: agent.lastSubRule,
    writtenOnes: agent.writtenOnes,
    steps: agent.steps,
    averageOnes: agent.averageOnes,
    maxOnes: agent.maxOnes,
  };
  const states = scape.states;
  const maxTrans = scape.maxTransitions;
  const first = agent.firstTime;
  const trials = scape.subStepsPerStep + (beaver.kind === 's' && first ? 1 : 0);
  const unit = () => random.unit();

  for (let t = 0; t < trials; t++) {
    if (beaver.kind === 'r') beaver.rule = beaver.rule.map(() => (unit() < 0.5 ? 0 : 1));
    if (beaver.kind === 'g' || beaver.kind === 'm') searchRules(beaver, unit);
    runMachine(beaver, states, maxTrans);
    const p = beaver.lastSubRule;
    if (beaver.transitions < maxTrans) {
      beaver.writtenOnes = beaver.tape.reduce((a, b) => a + b, 0);
      beaver.subRuleOnes[p]! += beaver.writtenOnes;
    } else {
      beaver.writtenOnes = -1;
      const w = beaver.subRuleOnes[p]!;
      beaver.subRuleOnes = beaver.subRuleOnes.map((x, i) => x - beaver.subRuleUsed[i]! * w);
    }
    beaver.steps++;
    beaver.averageOnes += beaver.writtenOnes;
    if (beaver.maxOnes < beaver.writtenOnes) beaver.maxOnes = beaver.writtenOnes;
    // The legacy code then calls write(), which only prints the machine to the console.
  }

  agent.rule = beaver.rule;
  agent.tape = beaver.tape;
  agent.subRuleUsed = beaver.subRuleUsed;
  agent.subRuleOnes = beaver.subRuleOnes;
  agent.statusUsed = beaver.statusUsed;
  agent.rules = beaver.rules;
  agent.newRules = beaver.newRules;
  agent.fitness = beaver.fitness;
  agent.currentRule = beaver.currentRule;
  agent.transitions = beaver.transitions;
  agent.lastSubRule = beaver.lastSubRule;
  agent.writtenOnes = beaver.writtenOnes;
  agent.steps = beaver.steps;
  agent.averageOnes = beaver.averageOnes;
  agent.maxOnes = beaver.maxOnes;
  if (first) agent.firstTime = false;
});

/**
 * Runs the Turing machine of the beaver's rule table on a blank tape, to its halt or to the
 * transition limit (legacy `Beaver.subStep`, the loop, and `setVectorRules`, the decoding).
 *
 * The machine has two symbols (0 and 1) and the States parameter's number of states. The table,
 * `rule`, has an entry for each state and symbol read (00, 01, 10, 11, 20, 21, ...): an action bit
 * (the symbol written), a move bit (1 right, 0 left) and the next state, in 2 bits, or 3 for four
 * states, the first the most significant. Moving to a state numbered States or more is halting.
 * The head starts in the middle of the tape, in state 0, and the run stops after the Maximum
 * transitions.
 *
 * As it runs, the machine credits the entries of the table it has used so far (legacy
 * `subRuleOnes`): each entry used gains one when a state is reached for the first time, one when
 * a 1 is written over a 0, and loses one when a 0 is written over a 1. It leaves the tape, the
 * transitions made, the entry used last (`lastSubRule`), which entries and states were used, and
 * the credits.
 */
function runMachine(beaver: Beaver, states: number, maxTrans: number): void {
  const rule = beaver.rule;
  const mode = nextStateBits(states);
  const n = states * 2;
  const tape = new Array<number>(beaver.tape.length).fill(0);
  const action: number[] = [];
  const moveRight: number[] = [];
  const newStatus: number[] = [];
  for (let i = 0; i < n; i++) {
    const at = (k: number) => rule[i * (mode + 2) + k]!;
    action.push(at(0));
    moveRight.push(at(1));
    let s = 0;
    for (let k = 0; k < mode; k++) s = s * 2 + at(2 + k);
    newStatus.push(s);
  }
  const subRuleOnes = new Array<number>(n).fill(0);
  const subRuleUsed = new Array<number>(n).fill(0);
  const statusUsed = new Array<number>(states).fill(0);

  let status = 0;
  let trans = 0;
  let head = Math.trunc(tape.length / 2);
  let p = 0;
  while (status < states && trans < maxTrans) {
    const v = tape[head]!;
    if (!statusUsed[status]) {
      // The first visit to a state: every entry used so far gains one.
      statusUsed[status] = 1;
      for (let i = 0; i < n; i++) if (subRuleUsed[i]) subRuleOnes[i]!++;
    }
    p = status * 2 + v;
    subRuleUsed[p] = 1;
    // Possible actions are: 0) write 0, 1) write 1.
    let w = 0;
    if (v === 0 && action[p] === 1) w = 1;
    if (v === 1 && action[p] === 0) w = -1;
    if (w !== 0) for (let i = 0; i < n; i++) if (subRuleUsed[i]) subRuleOnes[i]! += w;
    tape[head] = action[p]!;
    // Possible moves are: R) right, L) left.
    head += moveRight[p] ? 1 : -1;
    // Setting the new status.
    status = newStatus[p]!;
    trans++;
  }

  beaver.tape = tape;
  beaver.transitions = trans;
  beaver.lastSubRule = p;
  beaver.subRuleUsed = subRuleUsed;
  beaver.subRuleOnes = subRuleOnes;
  beaver.statusUsed = statusUsed;
}

/**
 * One turn of the genetic algorithm that gives a genetic beaver its rule tables (legacy `Bga`:
 * `setReward`, `step` and `evolve`, as `Beaver.subStep` calls them).
 *
 * A beaver of kind `g` has one algorithm over whole tables; one of kind `m` has one for each
 * state, over the two entries of that state, and its table is their current entries, state by
 * state. Each algorithm has 100 rules (the beaver's `rules`, one algorithm after the other), a
 * fitness for each and the place of the one being tried (`currentRule`).
 *
 * First the fitness of the rules just tried is recorded, from the credits the machine left: for
 * `g` the sum of all of them; for `m`, for each state the machine reached, the sum of its two
 * entries' credits. (Before the first trial no state has been reached, and nothing is recorded.)
 * An algorithm whose rule was rewarded moves on to the next; one that has tried all of its rules
 * breeds a new generation. Then the current rules are written into the beaver's `rule`.
 *
 * For kind `m` the legacy beaver steps a state's algorithm when the machine first reaches the
 * state; here every algorithm whose state was reached moves on before the next trial, which tries
 * the same rules, and one that has tried all of its rules breeds then.
 */
function searchRules(beaver: Beaver, unit: () => number): void {
  const genetic = beaver.kind === 'g';
  const { rule, rules, newRules, fitness, currentRule, subRuleOnes, statusUsed } = beaver;
  const algorithms = genetic ? 1 : statusUsed.length;
  const ruleLength = rule.length / algorithms;
  const numberOfRules = rules.length / rule.length;

  for (let a = 0; a < algorithms; a++) {
    if (statusUsed[a]) {
      const reward = genetic
        ? subRuleOnes.reduce((sum, w) => sum + w, 0)
        : subRuleOnes[a * 2]! + subRuleOnes[a * 2 + 1]!;
      fitness[a * numberOfRules + currentRule[a]!] = reward;
      currentRule[a]!++;
    }
    if (currentRule[a] === numberOfRules) {
      evolve(
        {
          rules,
          newRules,
          fitness,
          ruleAt: a * numberOfRules * ruleLength,
          fitnessAt: a * numberOfRules,
          numberOfRules,
          ruleLength,
        },
        unit,
      );
      currentRule[a] = 0;
    }
    const from = (a * numberOfRules + currentRule[a]!) * ruleLength;
    for (let k = 0; k < ruleLength; k++) rule[a * ruleLength + k] = rules[from + k]!;
  }
}

/** One algorithm's part of the beaver's vectors, which `evolve` changes in place. */
interface Population {
  readonly rules: number[];
  readonly newRules: number[];
  readonly fitness: number[];
  /** Where the algorithm's rules start in `rules` and `newRules`. */
  readonly ruleAt: number;
  /** Where its fitnesses start in `fitness`. */
  readonly fitnessAt: number;
  readonly numberOfRules: number;
  readonly ruleLength: number;
}

const TURNOVER_RATE = 0.5;
const CROSSOVER_RATE = 0.5;
const MUTATION_RATE = 0.001;

/**
 * Breeds a new generation (legacy `Bga.evolve`, with its defaults: turnover 0.5, crossover 0.5,
 * mutation 0.001, fitness normalized). Half the rules, chosen by roulette wheel on fitness, are
 * parents; the other half, chosen the same way, survive. Pairs of parents cross over at a random
 * point, with chance one half, and each bit mutates with chance 0.001. The children replace the
 * rules that do not survive. Legacy quirks kept: a rule already chosen can be drawn again, so
 * there can be fewer parents than places, and then the places left take what `newRules` held
 * from an earlier generation.
 */
function evolve(pop: Population, unit: () => number): void {
  const { rules, newRules, fitness, ruleAt, fitnessAt, numberOfRules: n, ruleLength } = pop;
  const f = (i: number) => fitness[fitnessAt + i]!;

  // Prepare: the number of parents, and the fitness normalized to just above the least.
  let parents = Math.trunc(n * TURNOVER_RATE);
  parents -= parents % 2;
  if (parents < 2) parents = 2;
  if (n < 2) parents = 0;
  let minFitness = f(0);
  let maxFitness = f(0);
  for (let i = 1; i < n; i++) {
    minFitness = Math.min(minFitness, f(i));
    maxFitness = Math.max(maxFitness, f(i));
  }
  let w = maxFitness;
  for (let i = 0; i < n; i++) if (f(i) < w && f(i) > minFitness) w = f(i);
  w = minFitness - (w - minFitness) / 1000;
  let sumFitness = 0;
  const willReproduce = new Array<boolean>(n).fill(false);
  const willDie = new Array<boolean>(n).fill(true);
  for (let i = 0; i < n; i++) {
    fitness[fitnessAt + i] = f(i) - w;
    sumFitness += f(i);
  }

  // Roulette-wheel selection over the rules whose flag in `eligible` equals `wanted`.
  const select = (count: number, eligible: boolean[], wanted: boolean, flag: boolean) => {
    let total = sumFitness;
    for (let i = 0; i < count; i++) {
      const r = unit() * total;
      let s = 0;
      let j = 0;
      while (s < r && j < n) {
        if (eligible[j] === wanted) s += f(j);
        j++;
      }
      if (j < 1) j = 1;
      eligible[j - 1] = flag;
      total -= f(j - 1);
    }
  };
  select(parents, willReproduce, false, true);
  select(n - parents, willDie, true, false);

  // Copy the parents, in order, to the first places of `newRules`.
  const ruleOf = (i: number) => ruleAt + i * ruleLength;
  let children = 0;
  for (let i = 0; i < n; i++) {
    if (!willReproduce[i]) continue;
    const to = ruleOf(children++);
    const from = ruleOf(i);
    for (let k = 0; k < ruleLength; k++) newRules[to + k] = rules[from + k]!;
  }

  // Cross over and mutate the pairs.
  for (let i = 0; i < Math.trunc(children / 2); i++) {
    const g0 = ruleOf(i * 2);
    const g1 = ruleOf(i * 2 + 1);
    let xp = 0;
    if (unit() < CROSSOVER_RATE) xp = Math.trunc(unit() * (ruleLength - 1)) + 1;
    for (let k = 0; k < ruleLength; k++) {
      if (unit() < MUTATION_RATE) newRules[g0 + k] = 1 - newRules[g0 + k]!;
      if (unit() < MUTATION_RATE) newRules[g1 + k] = 1 - newRules[g1 + k]!;
      if (k < xp) {
        const work = newRules[g0 + k]!;
        newRules[g0 + k] = newRules[g1 + k]!;
        newRules[g1 + k] = work;
      }
    }
  }

  // Replace the rules that die, in order, by the first of `newRules`.
  let j = 0;
  for (let i = 0; i < n; i++) {
    if (!willDie[i]) continue;
    const to = ruleOf(i);
    const from = ruleOf(j++);
    for (let k = 0; k < ruleLength; k++) rules[to + k] = newRules[from + k]!;
  }
}
