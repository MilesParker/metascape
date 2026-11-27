// SPDX-License-Identifier: EPL-2.0
//
// Value methods: functions a suite provides, called where a library function
// is called (an evaluate, a query, a derived attribute's evaluate). A value
// method takes values and returns one. It sees no agent, no scape, no random
// stream and keeps no state: the model's dataflow chooses the agents, reads
// their attributes into the call and sets what the call returns (R21 in
// docs/metamodel-review.md, docs/methods.md). Like a method act's
// implementation, it is the export of its own name in its suite's methods
// folder, `models/methods/<org>/<suite>/`, made with `defineValueMethod`.
import {
  declareResultType,
  type Datum,
  type FunctionImplementation,
  type Scalar,
  type Vector,
} from './functions';
import type { GenericFunction, GenericLogicalFunction, Prototype } from './types';

/** The type of an input of a value method: a boolean, a number, a symbol or a vector. */
export type ValueMethodInputType = 'boolean' | 'integer' | 'real' | 'numeric' | 'symbol' | 'vector';

/** The type of a value method's result. A `boolean` method may also be a query. */
export type ValueMethodOutputType =
  'boolean' | 'integer' | 'real' | 'symbol' | 'boolean[]' | 'integer[]' | 'real[]' | 'symbol[]';

/** The value an input of a type arrives as. */
type ArgumentOf<T extends ValueMethodInputType> = T extends 'boolean'
  ? boolean
  : T extends 'symbol'
    ? string
    : T extends 'vector'
      ? Vector
      : number;

/** The value a result of a type is returned as. */
type ResultOf<T extends ValueMethodOutputType> = T extends 'boolean'
  ? boolean
  : T extends 'symbol'
    ? string
    : T extends `${string}[]`
      ? readonly Scalar[]
      : number;

/** One input of a value method: its type, or its type with a label and description. */
export type ValueMethodInput =
  | ValueMethodInputType
  | { readonly type: ValueMethodInputType; readonly label?: string; readonly description?: string };

const typeOf = (input: ValueMethodInput): ValueMethodInputType =>
  typeof input === 'string' ? input : input.type;

/**
 * What a value method declares with its export: its inputs, in the order a
 * call gives them, and the type of its result, so that the checker can type
 * a call as it types a call of a library function.
 */
export interface ValueMethodSignature<
  I extends Readonly<Record<string, ValueMethodInput>> = Readonly<Record<string, ValueMethodInput>>,
  O extends ValueMethodOutputType = ValueMethodOutputType,
> {
  /** Display name. Default: derived from the export's name. */
  readonly label?: string;
  readonly description?: string;
  /** The inputs by ID, in order. Every input is required. */
  readonly inputs: I;
  readonly output: O;
}

type Arguments<I extends Readonly<Record<string, ValueMethodInput>>> = {
  [K in keyof I]: ArgumentOf<I[K] extends ValueMethodInput ? TypeOfInput<I[K]> : never>;
};
type TypeOfInput<T extends ValueMethodInput> = T extends ValueMethodInputType
  ? T
  : T extends { readonly type: infer U extends ValueMethodInputType }
    ? U
    : never;

/**
 * A value method: an export of a file of a suite's methods folder, made with
 * {@link defineValueMethod}, under the name calls refer to it by.
 */
export interface ValueMethod {
  readonly kind: 'valueMethod';
  readonly signature: ValueMethodSignature;
  /** Computes the result from the inputs, in the order of `signature.inputs`. */
  readonly compute: (...args: readonly Datum[]) => Datum;
}

/**
 * Makes a value method, to be exported from a file of a suite's methods
 * folder. `compute` receives the inputs in the order `inputs` lists them,
 * typed as declared, and returns the result. It must be pure: it is given
 * values only, must draw no random numbers, read no clock and keep nothing
 * between calls, so that a selection may call it for each candidate.
 */
export function defineValueMethod<
  const I extends Readonly<Record<string, ValueMethodInput>>,
  const O extends ValueMethodOutputType,
>(
  signature: ValueMethodSignature<I, O>,
  compute: (args: Arguments<I>) => ResultOf<O>,
): ValueMethod {
  const ids = Object.keys(signature.inputs);
  return Object.freeze({
    kind: 'valueMethod',
    signature: Object.freeze({ ...signature, inputs: Object.freeze({ ...signature.inputs }) }),
    compute: (...args: readonly Datum[]) =>
      compute(Object.fromEntries(ids.map((id, i) => [id, args[i]])) as Arguments<I>) as Datum,
  });
}

/** Whether a value is a value method, made with {@link defineValueMethod}. */
export function isValueMethod(value: unknown): value is ValueMethod {
  return (
    typeof value === 'object' &&
    value !== null &&
    (value as { kind?: unknown }).kind === 'valueMethod' &&
    typeof (value as { compute?: unknown }).compute === 'function' &&
    typeof (value as { signature?: unknown }).signature === 'object'
  );
}

/**
 * A value method as a function of the library, so that a call of it is typed
 * and checked as a call of a library function is: a generic logical function
 * if it returns a boolean (it may then be a query), else a generic function.
 */
export function valueMethodFunction(method: ValueMethod): GenericFunction | GenericLogicalFunction {
  const { label, description, inputs, output } = method.signature;
  const prototypes: Record<string, Prototype> = Object.fromEntries(
    Object.entries(inputs).map(([id, input]) => {
      const prototype: Prototype = { type: typeOf(input) };
      if (typeof input !== 'string') {
        if (input.label !== undefined) prototype.label = input.label;
        if (input.description !== undefined) prototype.description = input.description;
      }
      return [id, prototype];
    }),
  );
  const named = {
    ...(label !== undefined && { label }),
    ...(description !== undefined && { description }),
    inputs: prototypes,
  };
  const fn: GenericFunction | GenericLogicalFunction =
    output === 'boolean'
      ? { kind: 'genericLogical', ...named }
      : {
          kind: 'genericFunction',
          ...named,
          output: { type: output.endsWith('[]') ? 'vector' : (output as Prototype['type']) },
        };
  // The result is of the declared type whatever the inputs, and the method is
  // not applied to each item of a vector given for a single value.
  declareResultType(fn, output);
  return fn;
}

function fitsOutput(value: Datum, type: ValueMethodOutputType): boolean {
  const scalar = (item: unknown, itemType: string) => {
    switch (itemType) {
      case 'boolean':
        return typeof item === 'boolean';
      case 'symbol':
        return typeof item === 'string';
      case 'integer':
        return typeof item === 'number' && Number.isInteger(item);
      default:
        return typeof item === 'number';
    }
  };
  if (type.endsWith('[]')) {
    const item = type.slice(0, -2);
    return Array.isArray(value) && value.every((v) => scalar(v, item));
  }
  return scalar(value, type);
}

/**
 * The implementation of a value method, as the interpreter and generated code
 * call a library function's: pure, so that a selection may call it for each
 * candidate. A result of the wrong type is an error naming the method.
 */
export function valueMethodImplementation(
  name: string,
  method: ValueMethod,
): FunctionImplementation {
  const output = method.signature.output;
  return {
    kind: 'value',
    pure: true,
    compile: () => (args) => {
      let result: Datum;
      try {
        result = method.compute(...(args as readonly Datum[]));
      } catch (error) {
        throw new Error(`Value method \`${name}\` failed: ${(error as Error).message}`, {
          cause: error,
        });
      }
      if (!fitsOutput(result, output)) {
        throw new TypeError(
          `Value method \`${name}\` returned ${JSON.stringify(result)}, which is not ${output === 'integer' ? 'an' : 'a'} ${output}.`,
        );
      }
      return result;
    },
  };
}
