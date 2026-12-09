// SPDX-License-Identifier: EPL-2.0
//
// The functions of the core library a chart's formula may call, and how a formula's
// own parts (functions of values and means over agents) are typed and worked out. The
// measurements a formula is made of are recorded by the run's statistics; a mean is
// worked out over the agents directly, so that it may be of a 2D vector.
import { coreLibrary } from '../metamodel/core-library';
import { coreFunctions, Vector2D, type Call, type Datum } from '../metamodel/functions';
import type { Attribute, LibraryFunction, Model } from '../metamodel/types';
import { agentAt } from '../runspec/measure';
import type { EachValue, Formula } from './types';

/** The libraries whose functions a formula may call: numbers and 2D vectors, worked out from their inputs alone. */
const FORMULA_LIBRARIES = ['numericOperators', 'math', 'vectors2D'] as const;

/** The functions of those libraries that are not of their inputs alone. */
const NOT_OF_INPUTS: ReadonlySet<string> = new Set(['original']);

/** The functions a formula may call, by ID. */
export const FORMULA_FUNCTIONS: ReadonlyMap<string, LibraryFunction> = (() => {
  const found = new Map<string, LibraryFunction>();
  const visit = (library: typeof coreLibrary, within: boolean) => {
    if (within) {
      for (const [id, fn] of Object.entries(library.functions ?? {})) {
        if (!NOT_OF_INPUTS.has(id)) found.set(id, fn);
      }
    }
    for (const [id, sub] of Object.entries(library.subs ?? {})) {
      visit(sub, within || (FORMULA_LIBRARIES as readonly string[]).includes(id));
    }
  };
  visit(coreLibrary, false);
  return found;
})();

/** What a formula, or a value worked out on each agent, is: a number or a 2D vector. */
export type FormulaType = 'number' | 'vector2D';

/** What a value of an attribute is in a formula, or undefined if it cannot be one. */
export function attributeFormulaType(attribute: Attribute): FormulaType | undefined {
  if (attribute.type === 'state' || attribute.size !== undefined) return undefined;
  if (attribute.type === 'vector2D') return 'vector2D';
  return attribute.type === 'integer' || attribute.type === 'real' ? 'number' : undefined;
}

/**
 * The function a formula calls, given what its inputs are: its meaning for a 2D vector when its
 * first input is one (`add` of two 2D vectors).
 */
export function formulaMeaning(
  fn: LibraryFunction,
  inputs: readonly (FormulaType | undefined)[],
): LibraryFunction {
  return inputs[0] === 'vector2D' && fn.ofVector2D !== undefined ? fn.ofVector2D : fn;
}

/** What a function's input or output of a prototype type is in a formula. */
export const prototypeFormulaType = (type: string): FormulaType =>
  type === 'vector2D' ? 'vector2D' : 'number';

/** A value a formula works out: a number, or a 2D vector. */
export type FormulaValue = number | Vector2D;

const compiled = new Map<string, Call>();

/** Calls a function a formula may call with the values given. */
export function callFormulaFunction(id: string, args: readonly FormulaValue[]): FormulaValue {
  const vectorFirst = args[0] instanceof Vector2D;
  const key = `${id}:${args.map((arg) => (arg instanceof Vector2D ? 'v' : 'n')).join('')}`;
  let call = compiled.get(key);
  if (!call) {
    const named = coreFunctions[id];
    const impl =
      named?.kind === 'value' && vectorFirst && named.ofVector2D ? named.ofVector2D : named;
    if (impl?.kind !== 'value' || !FORMULA_FUNCTIONS.has(id)) {
      throw new Error(`A formula cannot call \`${id}\``);
    }
    call = impl.compile({
      inputs: args.map((arg) => ({ type: arg instanceof Vector2D ? 'vector2D' : 'real' })),
      optionsOf: () => undefined,
    });
    compiled.set(key, call);
  }
  const result = call(args, { random: NO_RANDOM, period: 0, style: undefined });
  return result instanceof Vector2D ? result : Number(result);
}

/** The functions a formula calls are of their inputs alone, and never draw. */
const NO_RANDOM = new Proxy({} as Parameters<Call>[1]['random'], {
  get: () => {
    throw new Error('A formula does not draw at random');
  },
});

/**
 * What a value worked out on each agent of a type is, given the type's attributes; undefined if
 * it is not a number or a 2D vector (the checker says why).
 */
export function eachValueType(
  value: EachValue,
  attributes: Record<string, Attribute>,
): FormulaType | undefined {
  if ('literal' in value) return 'number';
  if ('attribute' in value) {
    const attribute = attributes[value.attribute];
    return attribute && attributeFormulaType(attribute);
  }
  const fn = FORMULA_FUNCTIONS.get(value.function);
  if (!fn) return undefined;
  const inputs = value.inputs.map((input) => eachValueType(input, attributes));
  const output = formulaMeaning(fn, inputs).output;
  return output && prototypeFormulaType(output.type);
}

/** The agents a mean of a formula is over, with how to read an attribute of each. */
export interface FormulaAgents {
  /** The agents of a type of the root scape, by the type's ID. */
  of(agent: string): readonly unknown[];
  /** An attribute of an agent, by its ID. */
  read(agent: unknown, attribute: string): Datum | undefined;
  /** The model the agents are of. */
  readonly model: Model;
}

/** A value worked out on one agent. */
function eachValue(value: EachValue, agent: unknown, agents: FormulaAgents): FormulaValue {
  if ('literal' in value) return value.literal;
  if ('attribute' in value) {
    const read = agents.read(agent, value.attribute);
    return read instanceof Vector2D ? read : Number(read ?? 0);
  }
  return callFormulaFunction(
    value.function,
    value.inputs.map((input) => eachValue(input, agent, agents)),
  );
}

/** The mean of a value over the agents of a type (only those a `where` chooses): 0 of none. */
export function formulaMean(
  formula: Extract<Formula, { mean: EachValue }>,
  agents: FormulaAgents,
): FormulaValue {
  const where = formula.where;
  const members = agents.of(formula.agent).filter((agent) => {
    if (!where) return true;
    const matches = agents.read(agent, where.attribute) === where.value;
    return where.not ? !matches : matches;
  });
  const values = members.map((agent) => eachValue(formula.mean, agent, agents));
  const type = eachValueType(formula.mean, attributesOf(agents.model, formula.agent) ?? {});
  if (type === 'vector2D') {
    const total = values.reduce<Vector2D>(
      (sum, value) => sum.plus(value instanceof Vector2D ? value : Vector2D.ZERO),
      Vector2D.ZERO,
    );
    return values.length === 0 ? Vector2D.ZERO : total.times(1 / values.length);
  }
  return values.length === 0
    ? 0
    : (values as number[]).reduce((sum, value) => sum + value, 0) / values.length;
}

/** The attributes of an agent type of a model, by ID; undefined if there is no such type. */
export function attributesOf(model: Model, agent: string): Record<string, Attribute> | undefined {
  return agentAt(model, agent)?.attributes ?? (agentAt(model, agent) ? {} : undefined);
}
