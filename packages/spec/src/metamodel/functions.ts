// SPDX-License-Identifier: EPL-2.0
//
// Implementations of the core function library (./core-library.ts), keyed by
// function ID. Meanings follow the Escape and Ascape code generators of the
// Eclipse Agent Modeling Platform (org.eclipse.amp.amf.gen.ascape and
// gen.escape, made available under the Eclipse Public License) and the Ascape
// runtime they generate code for. Where the library's descriptions, the
// generators and the runtime disagree, the choice made is recorded under
// "Ambiguities" in docs/metamodel-review.md.
import { colors, type Color, type Random } from '@metascape/engine';
import { coreLibrary } from './core-library';
import type { LibraryFunction, PrototypeType } from './types';

/** A value that flows between acts: a boolean, a number, or a symbol or state option (a string). */
export type Scalar = boolean | number | string;
/** A vector: a fixed number of scalars. It is a value, never changed in place. */
export type Vector = readonly Scalar[];

/**
 * A two-dimensional vector of reals: a velocity, a displacement or a force in a continuous
 * space. A value, never changed in place. Not a {@link Vector}, which is a list of items.
 */
export class Vector2D {
  /** The vector of length 0. */
  static readonly ZERO = new Vector2D(0, 0);

  constructor(
    readonly x: number,
    readonly y: number,
  ) {
    Object.freeze(this);
  }

  /** The vector of a length along a heading, in radians: 0 is along the first axis. */
  static along(heading: number, length: number): Vector2D {
    return new Vector2D(length * Math.cos(heading), length * Math.sin(heading));
  }

  plus(other: Vector2D): Vector2D {
    return new Vector2D(this.x + other.x, this.y + other.y);
  }

  minus(other: Vector2D): Vector2D {
    return new Vector2D(this.x - other.x, this.y - other.y);
  }

  times(by: number): Vector2D {
    return new Vector2D(this.x * by, this.y * by);
  }

  /** Its length. */
  get magnitude(): number {
    return Math.hypot(this.x, this.y);
  }

  /** The heading it points along, in radians, as `atan2(y, x)` gives it: 0 for the vector of length 0. */
  get angle(): number {
    return Math.atan2(this.y, this.x);
  }

  toString(): string {
    return `(${this.x}, ${this.y})`;
  }
}

export type Datum = Scalar | Vector | Vector2D;

/**
 * The type of a value as the interpreter works it out before a model runs: a
 * prototype type, `state:owner.attribute` for an option of a state attribute,
 * or `none` for a function without a result.
 */
export type ValueType = PrototypeType | `state:${string}` | VectorType | 'none';

/** The type of a vector: its items' type, then `[]`. */
export type VectorType = 'boolean[]' | 'integer[]' | 'real[]' | 'symbol[]';

/** Whether a type is a vector's. */
export const isVectorType = (type: ValueType): type is VectorType => type.endsWith('[]');

/** The type of the items of a vector type; any other type is its own. */
export const elementType = (type: ValueType): ValueType =>
  isVectorType(type) ? (type.slice(0, -2) as ValueType) : type;

/** The type of a vector of items of a type: a number of no more definite type is a real. */
export function vectorOf(type: ValueType): ValueType {
  if (isVectorType(type)) return type;
  if (type === 'numeric') return 'real[]';
  return type === 'boolean' || type === 'integer' || type === 'real' || type === 'symbol'
    ? `${type}[]`
    : 'generic';
}

/** What a function is told about one of its inputs before the model runs. */
export interface InputInfo {
  /** The type of the value, or, for a multi-value, the type of the attributes it lists. */
  readonly type: ValueType;
  /** For a multi-value input: the options of each attribute it lists that is a state attribute. */
  readonly options?: readonly (readonly string[] | undefined)[];
}

/** What a function is told about a call before the model runs. */
export interface CallInfo {
  readonly inputs: readonly InputInfo[];
  /** The options of a state attribute, from a `state:owner.attribute` type. */
  optionsOf(type: ValueType): readonly string[] | undefined;
}

/** The shapes a style can draw. An arrow points along the agent's heading. */
export type Shape = 'oval' | 'rectangle' | 'marker' | 'marker2' | 'marker3' | 'arrow';

/** One thing a style draws: a shape, filled or outlined, in a colour. */
export interface Mark {
  /** Undefined when the style names no shape. */
  readonly shape: Shape | undefined;
  readonly color: Color;
  readonly fill: boolean;
  /** How far the shape is shrunk, in twentieths of the agent's size (`shapeInset`). */
  readonly inset: number;
}

/**
 * What a style's flow has declared so far: the current colour and shape, and
 * the marks made. A style's acts declare how an agent looks; the graphic
 * functions record into this as the flow reaches them.
 */
export class StyleAccumulator {
  color: Color = 0x000000;
  shape: Shape | undefined = undefined;
  inset = 0;
  readonly marks: Mark[] = [];

  draw(fill: boolean): void {
    this.marks.push({ shape: this.shape, color: this.color, fill, inset: this.inset });
  }
}

/** What a function can use while the model runs. */
export interface CallContext {
  /** The random stream of the acting agent. */
  readonly random: Random;
  /** The current period. */
  readonly period: number;
  /** Present while a style is being worked out. */
  readonly style: StyleAccumulator | undefined;
}

/** An argument: a value, or for a multi-value input, the values of the attributes it lists. */
export type Argument = Datum | readonly Datum[];

/** A function, ready to call with its arguments. */
export type Call = (args: readonly Argument[], context: CallContext) => Datum | undefined;

/**
 * The spatial functions. They are not called like other functions: a select
 * works out the terms of its `where` together, and they say where to look (see
 * the interpreter). Used after a select, a condition tests the agent it took.
 * `distance`, `locationX`, `locationY` and `links` have values.
 */
export type SpatialTerm =
  | 'within'
  | 'lineOfSight'
  | 'neighbor'
  | 'here'
  | 'available'
  | 'distance'
  | 'locationX'
  | 'locationY'
  | 'links'
  | 'location2D'
  | 'withinExtents'
  | 'displacement';

/** The queries of a select's region that say which agents of its set are taken. */
export const TAKE_FUNCTIONS = [
  'all',
  'nearest',
  'minimize',
  'maximize',
  'draw',
  'sample',
  'includeSelf',
] as const;
export type TakeFunction = (typeof TAKE_FUNCTIONS)[number];

/** The rows an aggregate reduces: for each agent the selection takes, its inputs worked out on it. */
export type AggregateRows = readonly (readonly Argument[])[];

/** The implementation of a library function. */
export type FunctionImplementation =
  | {
      readonly kind: 'value';
      compile(call: CallInfo): Call;
      /**
       * Whether the value depends on the arguments alone, so that a selection
       * may work it out for each candidate as often as it likes (a value
       * method's is). The core functions say so in the generator's own lists.
       */
      readonly pure?: boolean;
      /** What the function is given a 2D vector (the library function's `ofVector2D`). */
      readonly ofVector2D?: FunctionImplementation | undefined;
    }
  | { readonly kind: 'spatial'; readonly term: SpatialTerm }
  /**
   * A query of a select's region that says which agents of the set are taken
   * (`all`, `nearest`, `minimize`, `maximize`, `draw`, `sample`), or that the
   * agent searched from may be among them (`includeSelf`). Not called: the
   * select's compiled fields say it (`compileActs`).
   */
  | { readonly kind: 'take'; readonly take: TakeFunction }
  | {
      readonly kind: 'aggregate';
      /** One value from the rows; of no rows, a fixed answer (the mean of nothing is 0). */
      reduce(rows: AggregateRows): Datum;
      /** What the aggregate is given a vector (the library function's `ofVector`). */
      readonly ofVector?: FunctionImplementation | undefined;
      /** What the aggregate is given a 2D vector (the library function's `ofVector2D`). */
      readonly ofVector2D?: FunctionImplementation | undefined;
    };

// ───────────────────────────── Types ─────────────────────────────

const isInteger = (type: ValueType | undefined) => type === 'integer';

/**
 * Whether a call works in integers: every input is an integer, or a numeric
 * constant (such as `unit`) beside integers, which takes the type of where it
 * is used.
 */
const integerCall = (inputs: readonly InputInfo[]) =>
  inputs.some((input) => isInteger(input.type)) &&
  inputs.every((input) => isInteger(input.type) || input.type === 'numeric');

/**
 * Whether a function applies to each item of a vector given in place of a
 * single value, giving a vector: every function whose inputs are single
 * values and that has a value (so not a graphic function, nor one that takes
 * or gives a vector itself).
 */
/**
 * Functions whose result has a declared type of its own, whatever their
 * inputs: the value methods of a suite (./value-method.ts), which are never
 * applied to each item of a vector either.
 */
const declaredResults = new WeakMap<LibraryFunction, ValueType>();

/** Declares the type of a function's result, which then does not follow its inputs. */
export function declareResultType(fn: LibraryFunction, type: ValueType): void {
  declaredResults.set(fn, type);
}

/** The declared type of a function's result, if it has one (a value method's). */
export const declaredResultType = (fn: LibraryFunction): ValueType | undefined =>
  declaredResults.get(fn);

export function isLiftable(fn: LibraryFunction): boolean {
  if (declaredResults.has(fn) || fn.aggregate) return false;
  const output = fn.output?.type;
  if (output === undefined || output === 'vector' || output === 'element' || output === 'same')
    return false;
  return Object.values(fn.inputs ?? {}).every(
    (input) => input.type !== 'vector' && input.multiple !== true,
  );
}

/**
 * The type of a function's result, as the generators work it out (`types.ext`,
 * `resultType`): a logical function gives a boolean; a function with a
 * concrete output type gives that; otherwise the inputs decide. A vector
 * where a single value is taken gives a vector of the result for each item.
 */
export function resultType(fn: LibraryFunction, inputs: readonly ValueType[]): ValueType {
  const declared = declaredResults.get(fn);
  if (declared) return declared;
  // `choose` gives one of the inputs after its condition.
  if (fn === CHOOSE) return combineTypes(inputs.slice(1));
  const first = inputs.find(isVectorType);
  const output = fn.output;
  if (output?.type === 'vector') return first ?? vectorOf(combineTypes(inputs));
  if (output?.type === 'element') return first ? elementType(first) : 'generic';
  if (output?.type === 'same') return inputs[0] ?? 'generic';
  const single = resultTypeOfItems(fn, inputs.map(elementType));
  return first && isLiftable(fn) ? vectorOf(single) : single;
}

function resultTypeOfItems(fn: LibraryFunction, inputs: readonly ValueType[]): ValueType {
  const output = fn.output?.type;
  if (output === undefined) return 'none';
  if (output !== 'numeric' && output !== 'generic') return output;
  return combineTypes(inputs);
}

/** Whether a function is a condition: its output is a boolean. */
export const isCondition = (fn: LibraryFunction): boolean => fn.output?.type === 'boolean';

/**
 * The core functions whose inputs are worked out only as far as needed, left
 * to right: `and` and `or` stop at the first input that settles them, and
 * `choose` works out its condition and then only the input it gives.
 */
export const LAZY_FUNCTIONS: ReadonlySet<string> = new Set(['and', 'or', 'choose']);

const CHOOSE = coreLibrary.subs!['operators']!.subs!['logicalOperators']!.functions!['choose']!;

/**
 * The type of a combination of values: symbol if any is a symbol; boolean if
 * all are booleans; real if any is real; integer if all are integers;
 * otherwise numeric. Values of one state keep that state.
 */
export function combineTypes(types: readonly ValueType[]): ValueType {
  const first = types[0];
  if (first?.startsWith('state:') && types.every((t) => t === first)) return first;
  if (types.includes('vector2D'))
    return types.every((t) => t === 'vector2D') ? 'vector2D' : 'generic';
  if (types.includes('symbol')) return 'symbol';
  if (types.includes('boolean')) return types.every((t) => t === 'boolean') ? 'boolean' : 'generic';
  if (types.includes('real')) return 'real';
  if (types.length > 0 && types.every((t) => t === 'integer')) return 'integer';
  return 'numeric';
}

/**
 * Makes the function that calls a library function's implementation. Where
 * the implementation takes a single value and a vector is given, it is called
 * for each item, the other inputs staying as they are (a vector must be as
 * long as any other), and the results are a vector.
 */
export function compileCall(
  fn: LibraryFunction,
  implementation: Extract<FunctionImplementation, { kind: 'value' }>,
  info: CallInfo,
): Call {
  const vectors = info.inputs.map((input) => isVectorType(input.type));
  if (!vectors.some(Boolean) || !isLiftable(fn)) return implementation.compile(info);
  const call = implementation.compile({
    ...info,
    inputs: info.inputs.map((input) => ({ ...input, type: elementType(input.type) })),
  });
  return (args, context) => {
    let length = -1;
    args.forEach((arg, i) => {
      if (!vectors[i] || !Array.isArray(arg)) return;
      if (length >= 0 && arg.length !== length) {
        throw new RangeError(
          `Vectors of ${length} and ${arg.length} items cannot be taken together`,
        );
      }
      length = arg.length;
    });
    if (length < 0) return call(args, context);
    return Array.from(
      { length },
      (_, item) =>
        call(
          args.map((arg, i) => (vectors[i] && Array.isArray(arg) ? arg[item]! : arg)),
          context,
        ) as Scalar,
    );
  };
}

// ───────────────────────────── Helpers ─────────────────────────────

const num = (value: Argument | undefined): number => {
  if (typeof value === 'number') return value;
  if (typeof value === 'boolean') return value ? 1 : 0;
  throw new TypeError(`Expected a number, found ${JSON.stringify(value)}`);
};

const bool = (value: Argument | undefined): boolean => {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value !== 0;
  throw new TypeError(`Expected a boolean, found ${JSON.stringify(value)}`);
};

/** A 2D vector argument. */
const vec = (value: Argument | undefined): Vector2D => {
  if (value instanceof Vector2D) return value;
  throw new TypeError(`Expected a 2D vector, found ${JSON.stringify(value)}`);
};

/** A whole turn, in radians. */
const WHOLE_TURN = 2 * Math.PI;

/**
 * An angle in radians, as the same direction between −π and π: as Java's
 * `Math.IEEEremainder(angle, 2π)`, the shorter way round from 0.
 */
export const direction = (angle: number): number => angle - WHOLE_TURN * rint(angle / WHOLE_TURN);

/** Turns from a heading toward a target heading, the shorter way round, by at most a limit. */
export function turnToward(heading: number, target: number, limit: number): number {
  const turn = direction(target - heading);
  return direction(heading + Math.max(-limit, Math.min(limit, turn)));
}

/**
 * The colour `colorHue` draws: fully saturated and bright, its hue going once round the
 * colour wheel per whole turn of the angle, red at 0, green a third of a turn on, blue two thirds.
 */
export function hueColor(angle: number): Color {
  const turns = angle / WHOLE_TURN;
  const hue = (turns - Math.floor(turns)) * 6;
  const channel = (offset: number) => {
    const k = (offset + hue) % 6;
    return Math.round(255 * (1 - Math.max(0, Math.min(k, 4 - k, 1))));
  };
  return (channel(5) << 16) | (channel(3) << 8) | channel(1);
}

/** The items of a vector argument. */
const items = (value: Argument | undefined): readonly Scalar[] => {
  if (Array.isArray(value)) return value as readonly Scalar[];
  throw new TypeError(`Expected a vector, found ${JSON.stringify(value)}`);
};

/** A whole number: an index. */
const whole = (value: Argument | undefined): number => Math.trunc(num(value));

const list = (value: Argument | undefined): readonly Datum[] =>
  Array.isArray(value) ? value : value === undefined ? [] : [value as Datum];

/** A function of its arguments alone. */
const pure = (fn: (args: readonly Argument[]) => Datum): FunctionImplementation => ({
  kind: 'value',
  compile: () => (args) => fn(args),
});

/** A function of one real number. */
const math1 = (fn: (a: number) => number) => pure((args) => fn(num(args[0])));
/** A function of two real numbers. */
const math2 = (fn: (a: number, b: number) => number) =>
  pure((args) => fn(num(args[0]), num(args[1])));

/** A numeric operator: integer arithmetic when every input is an integer, as in Java. */
const arithmetic = (
  real: (a: number, b: number) => number,
  integer: (a: number, b: number) => number = (a, b) => Math.trunc(real(a, b)),
): FunctionImplementation => ({
  kind: 'value',
  compile: (call) => {
    return integerCall(call.inputs)
      ? (args) => integer(num(args[0]), num(args[1]))
      : (args) => real(num(args[0]), num(args[1]));
  },
});

const spatial = (term: SpatialTerm): FunctionImplementation => ({ kind: 'spatial', term });
const take = (which: TakeFunction): FunctionImplementation => ({ kind: 'take', take: which });

const aggregate = (
  reduce: (rows: AggregateRows) => Datum,
  ofVector?: FunctionImplementation,
  ofVector2D?: FunctionImplementation,
): FunctionImplementation => ({ kind: 'aggregate', reduce, ofVector, ofVector2D });

/** A function of its arguments alone that may be worked out as often as a selection likes. */
const pureValue = (fn: (args: readonly Argument[]) => Datum): FunctionImplementation => ({
  kind: 'value',
  pure: true,
  compile: () => (args) => fn(args),
});

/** The total of the 2D vectors of the rows. */
const vectorTotal = (rows: AggregateRows): Vector2D =>
  rows.reduce<Vector2D>((total, row) => total.plus(vec(row[0])), Vector2D.ZERO);

/** An arithmetic operator that also takes 2D vectors (`ofVector2D`). */
const withVectors = (
  numbers: FunctionImplementation,
  vectors: (args: readonly Argument[]) => Vector2D,
): FunctionImplementation =>
  numbers.kind === 'value' ? { ...numbers, ofVector2D: pureValue(vectors) } : numbers;

/** A drawing function: it records into the style being worked out, and has no value. */
const graphic = (draw: (style: StyleAccumulator, args: readonly Argument[]) => void) =>
  ({
    kind: 'value',
    compile: () => (args, context) => {
      if (context.style) draw(context.style, args);
      return undefined;
    },
  }) satisfies FunctionImplementation;

/**
 * The colours the named colour functions draw: the engine's tuned set, not the pure colours of
 * `java.awt.Color` the generators wrote (owner decision, 2026-12-02). Black and white are the same
 * in both.
 */
export const NAMED_COLORS = {
  colorRed: colors.red,
  colorYellow: colors.yellow,
  colorBlue: colors.blue,
  colorOrange: colors.orange,
  colorGreen: colors.green,
  colorPurple: colors.purple,
  colorBlack: colors.black,
  colorWhite: colors.white,
  colorGray: colors.gray,
} as const satisfies Record<string, Color>;

/** The colour `colorRGB` draws for red, green and blue in 0..1 (clamped), as the generators wrote it. */
export function unitRgb(red: number, green: number, blue: number): Color {
  const channel = (value: number) => Math.round(Math.max(0, Math.min(1, value)) * 255);
  return (channel(red) << 16) | (channel(green) << 8) | channel(blue);
}

const named = (color: Color) =>
  graphic((style) => {
    style.color = color;
  });

const shape = (value: Shape) =>
  graphic((style) => {
    style.shape = value;
    style.inset = 0;
  });

/** Java's `Math.rint`: the nearest integer, ties to even. */
function rint(a: number): number {
  if (!Number.isFinite(a)) return a;
  const floor = Math.floor(a);
  const diff = a - floor;
  if (diff < 0.5) return floor;
  if (diff > 0.5) return floor + 1;
  return floor % 2 === 0 ? floor : floor + 1;
}

/** Java's `Math.ulp` for doubles. */
function ulp(a: number): number {
  if (!Number.isFinite(a)) return Number.isNaN(a) ? Number.NaN : Number.POSITIVE_INFINITY;
  const x = Math.abs(a);
  if (x === Number.MAX_VALUE) return 2 ** 971;
  const view = new DataView(new ArrayBuffer(8));
  view.setFloat64(0, x);
  view.setBigUint64(0, view.getBigUint64(0) + 1n);
  return view.getFloat64(0) - x;
}

/** The position of each state's current option, counted across all the states' options, after a first base slot. */
function additiveSlots(
  states: readonly Datum[],
  options: readonly (readonly string[] | undefined)[],
): number[] {
  const slots: number[] = [];
  let offset = 1;
  states.forEach((value, index) => {
    const choices = options[index] ?? [];
    const position = choices.indexOf(String(value));
    if (position >= 0) slots.push(offset + position);
    offset += choices.length;
  });
  return slots;
}

/** The position of the states' current options in the cross of all their options, the first state varying slowest. */
function crossSlot(
  states: readonly Datum[],
  options: readonly (readonly string[] | undefined)[],
): number {
  let slot = 0;
  states.forEach((value, index) => {
    const choices = options[index] ?? [];
    slot = slot * Math.max(choices.length, 1) + Math.max(choices.indexOf(String(value)), 0);
  });
  return slot;
}

/**
 * A distribution: its first input lists the state attributes its parameters
 * vary by, and each further input lists the attributes holding a parameter
 * (R22). An additive parameter is its first attribute plus one attribute per
 * option of each state, in order; a cross parameter has one attribute per
 * combination of options. A parameter given as a single attribute does not
 * vary.
 */
function distribution(
  additive: boolean,
  draw: (parameters: readonly number[], random: Random) => number,
): FunctionImplementation {
  return {
    kind: 'value',
    compile: (call) => {
      const options = call.inputs[0]?.options ?? [];
      const parameter = (values: readonly Datum[], states: readonly Datum[]): number => {
        if (values.length <= 1) return num(values[0] ?? 0);
        if (additive) {
          let total = num(values[0]);
          for (const slot of additiveSlots(states, options)) total += num(values[slot] ?? 0);
          return total;
        }
        return num(values[crossSlot(states, options)] ?? 0);
      };
      return (args, context) => {
        const states = list(args[0]);
        const parameters = args.slice(1).map((values) => parameter(list(values), states));
        return draw(parameters, context.random);
      };
    },
  };
}

const uniform = ([min = 0, max = 0]: readonly number[], random: Random) =>
  min + random.float() * (max - min);

// ───────────────────────────── The library ─────────────────────────────

/**
 * The implementations of the core library's functions, keyed by function ID.
 * Every function in {@link coreLibrary} has one.
 */
export const coreFunctions: Readonly<Record<string, FunctionImplementation>> = {
  // Logical operators.
  not: pure((args) => !bool(args[0])),
  // Worked out lazily by the interpreter and generated code (LAZY_FUNCTIONS); these give the same
  // for inputs already worked out.
  and: pure((args) => args.every((arg) => bool(arg))),
  or: pure((args) => args.some((arg) => bool(arg))),
  choose: pure((args) => (bool(args[0]) ? (args[1] as Datum) : (args[2] as Datum))),
  equal: pure((args) => args[0] === args[1]),
  identical: pure((args) => args[0] === args[1]),
  different: pure((args) => args[0] !== args[1]),
  greater: pure((args) => num(args[0]) > num(args[1])),
  lesser: pure((args) => num(args[0]) < num(args[1])),
  greaterorEqual: pure((args) => num(args[0]) >= num(args[1])),
  lesserorEqual: pure((args) => num(args[0]) <= num(args[1])),
  true: pure(() => true),
  false: pure(() => false),
  identity: pure((args) => bool(args[0])),

  // Numeric operators. Integer division and remainder truncate, as in Java.
  neg: withVectors(
    pure((args) => -num(args[0])),
    (args) => vec(args[0]).times(-1),
  ),
  add: withVectors(
    arithmetic((a, b) => a + b),
    (args) => vec(args[0]).plus(vec(args[1])),
  ),
  sub: withVectors(
    arithmetic((a, b) => a - b),
    (args) => vec(args[0]).minus(vec(args[1])),
  ),
  mul: withVectors(
    arithmetic(
      (a, b) => a * b,
      (a, b) => Math.trunc(a * b),
    ),
    (args) => vec(args[0]).times(num(args[1])),
  ),
  div: arithmetic(
    (a, b) => a / b,
    (a, b) => {
      if (b === 0) throw new RangeError('Integer division by zero');
      return Math.trunc(a / b);
    },
  ),
  pow: arithmetic(
    (a, b) => a ** b,
    (a, b) => Math.trunc(a ** b),
  ),
  mod: arithmetic(
    (a, b) => a % b,
    (a, b) => {
      if (b === 0) throw new RangeError('Integer remainder by zero');
      return a % b;
    },
  ),
  increment: pure((args) => num(args[0]) + 1),
  decrement: pure((args) => num(args[0]) - 1),
  unit: pure(() => 1),
  zero: pure(() => 0),
  // The interpreter gives `original` the value its input had when the agent started.
  original: pure((args) => num(args[0])),

  // Aggregates, worked out over the agents a selection takes.
  count: aggregate((rows) => rows.length),
  sum: aggregate(
    (rows) => rows.reduce<number>((total, row) => total + num(row[0]), 0),
    pure((args) => items(args[0]).reduce<number>((total, item) => total + num(item), 0)),
    aggregate(vectorTotal),
  ),
  // Of no agents: a mean of 0 (the 2D vector of length 0), a minimum of +Infinity and a maximum
  // of -Infinity.
  mean: aggregate(
    (rows) =>
      rows.length === 0
        ? 0
        : rows.reduce<number>((total, row) => total + num(row[0]), 0) / rows.length,
    undefined,
    aggregate((rows) =>
      rows.length === 0 ? Vector2D.ZERO : vectorTotal(rows).times(1 / rows.length),
    ),
  ),
  minimum: aggregate((rows) =>
    rows.reduce<number>((least, row) => Math.min(least, num(row[0])), Infinity),
  ),
  maximum: aggregate((rows) =>
    rows.reduce<number>((most, row) => Math.max(most, num(row[0])), -Infinity),
  ),
  any: aggregate((rows) => rows.some((row) => row.length === 0 || bool(row[0]))),

  // Spatial functions: terms of a select's `where`, worked out by the select.
  within: spatial('within'),
  lineOfSight: spatial('lineOfSight'),
  neighbor: spatial('neighbor'),
  here: spatial('here'),
  available: spatial('available'),
  distance: spatial('distance'),
  locationX: spatial('locationX'),
  locationY: spatial('locationY'),
  links: spatial('links'),
  location2D: spatial('location2D'),
  withinExtents: spatial('withinExtents'),
  displacement: spatial('displacement'),

  // The queries of a select's region that say which agents are taken.
  all: take('all'),
  nearest: take('nearest'),
  minimize: take('minimize'),
  maximize: take('maximize'),
  draw: take('draw'),
  sample: take('sample'),
  includeSelf: take('includeSelf'),

  // Random functions, as Ascape's `RandomFunctions`.
  randomInRange: {
    kind: 'value',
    compile: (call) => {
      // Integers: both ends inclusive. Reals: the upper end exclusive.
      return integerCall(call.inputs)
        ? (args, { random }) => {
            const low = num(args[0]);
            const high = num(args[1]);
            return high < low ? low : random.int(low, high + 1);
          }
        : (args, { random }) => {
            const low = num(args[0]);
            return low + random.float() * (num(args[1]) - low);
          };
    },
  },
  randomToLimit: {
    kind: 'value',
    compile: (call) =>
      // As Ascape's `randomToLimit`, `nextInt(limit)`: 0 inclusive to the limit exclusive.
      isInteger(call.inputs[0]?.type)
        ? (args, { random }) => {
            const limit = num(args[0]);
            if (limit <= 0)
              throw new RangeError(`randomToLimit needs a positive limit, got ${limit}`);
            return random.int(0, limit);
          }
        : (args, { random }) => random.float() * num(args[0]),
  },
  randomUnit: {
    kind: 'value',
    compile:
      () =>
      (_args, { random }) =>
        random.float(),
  },
  randomIs: {
    kind: 'value',
    compile:
      () =>
      (_args, { random }) =>
        random.chance(0.5),
  },
  randomState: {
    kind: 'value',
    compile: (call) => {
      const options = call.optionsOf(call.inputs[0]?.type ?? 'none');
      if (!options || options.length === 0) {
        throw new TypeError('randomState takes the value of a state attribute');
      }
      return (_args, { random }) => random.pick(options);
    },
  },

  // Graphics. Named colours are the engine's tuned set; RGB values are as given.
  shapeOval: shape('oval'),
  shapeRectangle: shape('rectangle'),
  shapeMarker: shape('marker'),
  shapeMarker2: shape('marker2'),
  shapeMarker3: shape('marker3'),
  shapeArrow: shape('arrow'),
  shapeInset: graphic((style, args) => {
    style.inset += num(args[0]);
  }),
  colorRGB: graphic((style, args) => {
    style.color = unitRgb(num(args[0]), num(args[1]), num(args[2]));
  }),
  colorHue: graphic((style, args) => {
    style.color = hueColor(num(args[0]));
  }),
  colorRed: named(NAMED_COLORS.colorRed),
  colorYellow: named(NAMED_COLORS.colorYellow),
  colorBlue: named(NAMED_COLORS.colorBlue),
  colorOrange: named(NAMED_COLORS.colorOrange),
  colorGreen: named(NAMED_COLORS.colorGreen),
  colorPurple: named(NAMED_COLORS.colorPurple),
  colorBlack: named(NAMED_COLORS.colorBlack),
  colorWhite: named(NAMED_COLORS.colorWhite),
  colorGray: named(NAMED_COLORS.colorGray),
  graphicOutline: graphic((style) => style.draw(false)),
  graphicFill: graphic((style) => style.draw(true)),

  // Time.
  timeNow: {
    kind: 'value',
    compile:
      () =>
      (_args, { period }) =>
        period,
  },

  // Math, as java.lang.Math.
  sin: math1(Math.sin),
  cos: math1(Math.cos),
  tan: math1(Math.tan),
  asin: math1(Math.asin),
  acos: math1(Math.acos),
  atan: math1(Math.atan),
  toRadians: math1((a) => (a * Math.PI) / 180),
  toDegrees: math1((a) => (a * 180) / Math.PI),
  exp: math1(Math.exp),
  log: math1(Math.log),
  log10: math1(Math.log10),
  squareRoot: math1(Math.sqrt),
  cbrt: math1(Math.cbrt),
  IEEEremainder: math2((a, b) => a - b * rint(a / b)),
  ceil: math1(Math.ceil),
  floor: math1(Math.floor),
  rint: math1(rint),
  atan2: math2(Math.atan2),
  abs: math1(Math.abs),
  max: math2(Math.max),
  min: math2(Math.min),
  ulp: math1(ulp),
  signum: math1((a) => (Number.isNaN(a) || a === 0 ? a : Math.sign(a))),
  sinh: math1(Math.sinh),
  cosh: math1(Math.cosh),
  tanh: math1(Math.tanh),
  hypotuneuse: math2(Math.hypot),
  expm1: math1(Math.expm1),
  log1p: math1(Math.log1p),

  // 2D vectors (docs/boids-redesign.md): values, as numbers are.
  vector2D: pureValue((args) => new Vector2D(num(args[0]), num(args[1]))),
  vectorX: pureValue((args) => vec(args[0]).x),
  vectorY: pureValue((args) => vec(args[0]).y),
  magnitude: pureValue((args) => vec(args[0]).magnitude),
  angle: pureValue((args) => vec(args[0]).angle),
  along: pureValue((args) => Vector2D.along(num(args[0]), num(args[1]))),
  turnToward: pureValue((args) => turnToward(num(args[0]), num(args[1]), num(args[2]))),

  // Vectors (docs/mscape-pilot/arrays.md). A vector is a value: these give a new one.
  vector: {
    kind: 'value',
    compile: () => (args) => [
      ...(Array.isArray(args[0]) ? (args[0] as Vector) : [args[0] as Scalar]),
    ],
  },
  length: pure((args) => items(args[0]).length),
  item: pure((args) => {
    const list = items(args[0]);
    const index = whole(args[1]);
    if (index < 0 || index >= list.length) {
      throw new RangeError(`There is no item ${index} in a vector of ${list.length}`);
    }
    return list[index]!;
  }),
  setItem: pure((args) => {
    const list = items(args[0]);
    const index = whole(args[1]);
    if (index < 0 || index >= list.length) {
      throw new RangeError(`There is no item ${index} in a vector of ${list.length}`);
    }
    return list.map((item, at) => (at === index ? (args[2] as Scalar) : item));
  }),
  shift: pure((args) => [...items(args[0]).slice(1), args[1] as Scalar]),
  randomMember: {
    kind: 'value',
    compile:
      () =>
      (args, { random }) => {
        const list = items(args[0]);
        if (list.length === 0) throw new RangeError('There is no member of an empty vector');
        return random.pick(list);
      },
  },
  // Bit strings, the vectors of 0 and 1 of the genetic models (a chromosome).
  randomBits: {
    kind: 'value',
    compile:
      () =>
      (args, { random }) =>
        items(args[0]).map(() => (random.chance() ? 0 : 1)),
  },
  mutate: {
    kind: 'value',
    compile:
      () =>
      (args, { random }) => {
        const chance = num(args[1]);
        return items(args[0]).map((bit) =>
          random.float() < chance ? (num(bit) === 1 ? 0 : 1) : bit,
        );
      },
  },
  binary: pure((args) => {
    const bits = items(args[0]);
    const start = whole(args[1]);
    const count = whole(args[2]);
    if (start < 0 || count < 0 || start + count > bits.length) {
      throw new RangeError(`There are no bits ${start} to ${start + count} of ${bits.length}`);
    }
    let value = 0;
    for (let at = 0; at < count; at++) value += num(bits[start + at]) * 2 ** at;
    return value;
  }),
  hamming: pure((args) => {
    const a = items(args[0]);
    const b = items(args[1]);
    if (a.length !== b.length) {
      throw new RangeError(`Bit strings of ${a.length} and ${b.length} items have no distance`);
    }
    let differing = 0;
    a.forEach((bit, at) => {
      if (bit !== b[at]) differing++;
    });
    return a.length === 0 ? 0 : differing / a.length;
  }),
  crossover: pure((args) => {
    const a = items(args[0]);
    const b = items(args[1]);
    if (a.length !== b.length) {
      throw new RangeError(`Bit strings of ${a.length} and ${b.length} items cannot cross over`);
    }
    const locus = Math.max(0, Math.min(a.length, whole(args[2])));
    return a.map((bit, at) => (at < locus ? b[at]! : bit));
  }),
  optionIndex: {
    kind: 'value',
    compile: (call) => {
      const options = call.optionsOf(call.inputs[0]?.type ?? 'none');
      if (!options) throw new TypeError('optionIndex takes the value of a state attribute');
      return (args) => options.indexOf(String(args[0]));
    },
  },
  optionAt: {
    kind: 'value',
    compile: (call) => {
      const options = call.optionsOf(call.inputs[0]?.type ?? 'none');
      if (!options) throw new TypeError('optionAt takes the value of a state attribute');
      return (args) => {
        const index = whole(args[1]);
        const option = options[index];
        if (option === undefined) {
          throw new RangeError(`There is no option ${index} among ${options.length}`);
        }
        return option;
      };
    },
  },
  randomWeighted: {
    kind: 'value',
    compile:
      () =>
      (args, { random }) => {
        const weights = items(args[0]).map(num);
        if (weights.length === 0)
          throw new RangeError('There is no weighted draw from an empty vector');
        const total = weights.reduce((a, b) => a + b, 0);
        const draw = random.float() * total;
        let reached = 0;
        for (let index = 0; index < weights.length - 1; index++) {
          reached += weights[index]!;
          if (draw < reached) return index;
        }
        return weights.length - 1;
      },
  },

  // Distributions (R22).
  uniformCrossDistribution: distribution(false, uniform),
  uniformAdditiveDistribution: distribution(true, uniform),
  crossDistribution: distribution(false, ([value = 0]) => value),
  additiveDistribution: distribution(true, ([factor = 0]) => factor),
};
