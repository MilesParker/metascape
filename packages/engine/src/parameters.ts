// SPDX-License-Identifier: EPL-2.0

interface ParameterBase {
  /** Display name; defaults to the parameter's key. */
  readonly label?: string;
  readonly description?: string;
  /** Heading that tools group the parameter under, such as "Agents" or "Environment". */
  readonly group?: string;
  /** Unit shown beside the value, such as "years" or "%". */
  readonly unit?: string;
  /**
   * Whether the model reads this parameter afresh as it runs, so that a change
   * takes effect without a restart. It is information for tools: any
   * parameter can be set at any time, but one that is not live shapes the
   * model when it is built. Only set it where it is true.
   */
  readonly live?: boolean;
}

export interface IntParameter extends ParameterBase {
  readonly type: 'int';
  readonly default: number;
  readonly min?: number;
  readonly max?: number;
  /** Suggested increment for sliders and steppers. */
  readonly step?: number;
}

export interface RealParameter extends ParameterBase {
  readonly type: 'real';
  readonly default: number;
  readonly min?: number;
  readonly max?: number;
  /** Suggested increment for sliders and steppers. */
  readonly step?: number;
}

export interface BooleanParameter extends ParameterBase {
  readonly type: 'boolean';
  readonly default: boolean;
}

export interface ChoiceParameter<Option extends string = string> extends ParameterBase {
  readonly type: 'choice';
  readonly options: readonly Option[];
  readonly default: Option;
}

export interface TextParameter extends ParameterBase {
  readonly type: 'text';
  readonly default: string;
}

/**
 * A fixed number of numbers, such as the payoff of each action: one
 * parameter that tools show as a row of fields (a table, for several of the
 * same size and labels).
 */
export interface VectorParameter extends ParameterBase {
  readonly type: 'vector';
  /** Whether each item is a whole number or a real. */
  readonly items: 'int' | 'real';
  /** The number of items. */
  readonly size: number;
  readonly default: readonly number[];
  /** Smallest and largest value of each item. */
  readonly min?: number;
  readonly max?: number;
  /** Names of the items, in order, such as the actions A to F. */
  readonly labels?: readonly string[];
}

export type Parameter =
  | IntParameter
  | RealParameter
  | BooleanParameter
  | ChoiceParameter
  | TextParameter
  | VectorParameter;

/** A parameter value as a tool passes it: a number, text, a flag, or the numbers of a vector. */
export type ParameterInput = number | string | boolean | readonly number[];

/** The declared, typed parameters of a model, keyed by name. */
export type ParameterSchema = Readonly<Record<string, Parameter>>;

/** The value type a single parameter declaration resolves to. */
export type ParameterValue<P extends Parameter> =
  P extends ChoiceParameter<infer Option>
    ? Option
    : P extends BooleanParameter
      ? boolean
      : P extends TextParameter
        ? string
        : P extends VectorParameter
          ? readonly number[]
          : number;

/** The resolved values for a schema: what a model reads while it runs. */
export type ParameterValues<S extends ParameterSchema> = {
  readonly [K in keyof S]: ParameterValue<S[K]>;
};

type NumericOptions = Omit<IntParameter, 'type' | 'default'>;

/** An integer parameter. */
export const int = (defaultValue: number, options: NumericOptions = {}): IntParameter => ({
  type: 'int',
  default: defaultValue,
  ...options,
});

/** A real-valued parameter. */
export const real = (defaultValue: number, options: NumericOptions = {}): RealParameter => ({
  type: 'real',
  default: defaultValue,
  ...options,
});

/** A true/false parameter. */
export const bool = (defaultValue: boolean, options: ParameterBase = {}): BooleanParameter => ({
  type: 'boolean',
  default: defaultValue,
  ...options,
});

/** A parameter taking one of a fixed list of names. */
export const choice = <const Options extends readonly string[]>(
  options: Options,
  defaultValue: Options[number],
  extra: ParameterBase = {},
): ChoiceParameter<Options[number]> => ({
  type: 'choice',
  options,
  default: defaultValue,
  ...extra,
});

/** A free-text parameter. */
export const text = (defaultValue: string, options: ParameterBase = {}): TextParameter => ({
  type: 'text',
  default: defaultValue,
  ...options,
});

/** A parameter of a fixed number of numbers. */
export const vector = (
  defaultValue: readonly number[],
  options: Omit<VectorParameter, 'type' | 'default' | 'size' | 'items'> & {
    readonly items?: 'int' | 'real';
  } = {},
): VectorParameter => ({
  type: 'vector',
  items: 'real',
  size: defaultValue.length,
  default: Object.freeze([...defaultValue]),
  ...options,
});

/** Whether two parameter values are the same: equal, or vectors of equal items. */
export function sameValue(a: unknown, b: unknown): boolean {
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((item, i) => item === b[i]);
  }
  return a === b;
}

/** Thrown when supplied parameter values do not fit a model's schema. */
export class ParameterError extends Error {
  override readonly name = 'ParameterError';
}

function check(name: string, parameter: Parameter, value: unknown): void {
  const fail = (expected: string): never => {
    throw new ParameterError(`Parameter "${name}": expected ${expected}, got ${String(value)}`);
  };
  switch (parameter.type) {
    case 'int':
    case 'real': {
      if (typeof value !== 'number' || !Number.isFinite(value)) return fail('a finite number');
      if (parameter.type === 'int' && !Number.isInteger(value)) return fail('an integer');
      if (parameter.min !== undefined && value < parameter.min) fail(`at least ${parameter.min}`);
      if (parameter.max !== undefined && value > parameter.max) fail(`at most ${parameter.max}`);
      return;
    }
    case 'boolean':
      if (typeof value !== 'boolean') fail('true or false');
      return;
    case 'choice':
      if (typeof value !== 'string' || !parameter.options.includes(value)) {
        fail(`one of ${parameter.options.join(', ')}`);
      }
      return;
    case 'text':
      if (typeof value !== 'string') fail('text');
      return;
    case 'vector': {
      if (!Array.isArray(value) || value.length !== parameter.size) {
        return fail(`${parameter.size} numbers`);
      }
      for (const item of value) {
        if (typeof item !== 'number' || !Number.isFinite(item)) return fail('finite numbers');
        if (parameter.items === 'int' && !Number.isInteger(item)) return fail('whole numbers');
        if (parameter.min !== undefined && item < parameter.min) fail(`at least ${parameter.min}`);
        if (parameter.max !== undefined && item > parameter.max) fail(`at most ${parameter.max}`);
      }
      return;
    }
  }
}

/**
 * Combines a schema's defaults with supplied overrides and validates the result.
 * Unknown names, wrong types and out-of-range values throw a {@link ParameterError}.
 */
export function resolveParameters<S extends ParameterSchema>(
  schema: S,
  supplied: Partial<ParameterValues<S>> = {},
): ParameterValues<S> {
  for (const name of Object.keys(supplied)) {
    if (!Object.hasOwn(schema, name)) {
      throw new ParameterError(`Unknown parameter "${name}"`);
    }
  }
  const values: Record<string, unknown> = {};
  for (const [name, parameter] of Object.entries(schema)) {
    const given = (supplied as Record<string, unknown>)[name];
    const value = given === undefined ? parameter.default : given;
    check(name, parameter, value);
    values[name] = Array.isArray(value) ? Object.freeze([...value]) : value;
  }
  return Object.freeze(values) as ParameterValues<S>;
}
