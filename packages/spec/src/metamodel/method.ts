// SPDX-License-Identifier: EPL-2.0
//
// Method acts (MetaABM's AMethod): code run where a flow reaches the act. The
// code is a method implementation, bundled with Metascape in the methods
// folder of the model's suite (`models/methods/<org>/<suite>/`) and exported
// under the act's own name; or a body held as text in the model, which is
// evaluated only when `compileModel` is told to allow it (R21 in
// docs/metamodel-review.md, docs/methods.md). Both see the same API.
import { CellOccupant, type Agent, type Random } from '@metascape/engine';
import type { Datum } from './functions';
import { InterpScape, isHolder, type Holder, type RunState } from './runtime';
import { isValueMethod, type ValueMethod } from './value-method';

/** An agent or scape as a method sees it: its attributes, by ID. */
export interface MethodAgent {
  /** The agent's number in the run. */
  readonly id: number;
  /** The value of one of the agent's attributes. */
  get(attribute: string): Datum;
  /** Sets one of the agent's attributes. Its watches run, as for a set act. */
  set(attribute: string, value: Datum): void;
  /** The grid cell the agent stands on, if it stands on one whose cells are agents of the model. */
  readonly cell: MethodAgent | undefined;
}

/** The scape an agent is in, as a method sees it. */
export interface MethodScape extends MethodAgent {
  /** The current period. */
  readonly period: number;
}

/** The model's random stream, seeded, as a method sees it. Use it for every random choice. */
export interface MethodRandom {
  /** A number from 0 (inclusive) to 1 (exclusive). */
  unit(): number;
  /** An integer from `min` to `max`, both inclusive. */
  int(min: number, max: number): number;
  /** True with probability `p` (default one half). */
  chance(p?: number): boolean;
  /** One of the items, chosen uniformly. */
  pick<T>(items: readonly T[]): T;
}

/**
 * What a method does for the agent its flow binds (the agent of the act's
 * `selected`, else the agent whose flow it is). `agent` is that agent, `scape`
 * the scape it is in (the root scape's own for the root), and `random` the
 * model's seeded stream, as the agent draws from it.
 */
export type MethodFunction = (agent: MethodAgent, scape: MethodScape, random: MethodRandom) => void;

/**
 * A method implementation: an export of a file of a suite's methods folder,
 * made with {@link defineMethod}, under the name of the method acts it
 * implements (R21).
 */
export interface MethodImplementation {
  readonly kind: 'methodImplementation';
  readonly run: MethodFunction;
}

/** Makes a method implementation, to be exported from a file of a suite's methods folder. */
export function defineMethod(run: MethodFunction): MethodImplementation {
  return Object.freeze({ kind: 'methodImplementation', run });
}

/** Whether a value is a method implementation, made with {@link defineMethod}. */
export function isMethodImplementation(value: unknown): value is MethodImplementation {
  return (
    typeof value === 'object' &&
    value !== null &&
    (value as { kind?: unknown }).kind === 'methodImplementation' &&
    typeof (value as { run?: unknown }).run === 'function'
  );
}

/** One of a suite's methods: an act method's implementation, or a value method. */
export type SuiteMethod = MethodImplementation | ValueMethod;

/**
 * The methods of a suite, by name: a method act is implemented by the act
 * method of its own name (its ID, `consumeFood`), and a call of a function the
 * library does not have is a call of the value method of that name. A `Map`,
 * so that a name such as `constructor` finds nothing it was not given.
 */
export type MethodImplementations = ReadonlyMap<string, SuiteMethod>;

/** The form of a method's name: an act ID, which is a plain identifier. */
export const METHOD_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;

/** Files of a suite's methods folder, by path, each loaded on demand (as `import.meta.glob` gives them). */
export type MethodFiles = Readonly<Record<string, () => Promise<Record<string, unknown>>>>;

/**
 * Loads the files of one suite's methods folder and gathers their exports by
 * name. Throws one error listing each export that is neither a method
 * implementation nor a value method, or whose name is not a plain identifier,
 * and each name two exports share.
 */
export async function collectMethods(files: MethodFiles): Promise<MethodImplementations> {
  const found = new Map<string, SuiteMethod>();
  const from = new Map<string, string>();
  const problems: string[] = [];
  const loaded = await Promise.all(
    Object.entries(files)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(async ([file, load]) => [file, await load()] as const),
  );
  for (const [file, module] of loaded) {
    for (const name of Object.keys(module)) {
      const value = module[name];
      if (!METHOD_NAME.test(name)) {
        problems.push(`${file} exports \`${name}\`, which is not a plain identifier.`);
      } else if (!isMethodImplementation(value) && !isValueMethod(value)) {
        problems.push(
          `${file} exports \`${name}\`, which is neither a method implementation (defineMethod) nor a value method (defineValueMethod).`,
        );
      } else if (found.has(name)) {
        problems.push(`${from.get(name)} and ${file} both export \`${name}\`.`);
      } else {
        found.set(name, value);
        from.set(name, file);
      }
    }
  }
  if (problems.length > 0) throw new Error(problems.join('\n'));
  return found;
}

/** Runs a method for the agent bound by the act's selection, with the acting agent's random stream. */
export type MethodRunner = (agent: Agent, state: RunState, random: Random) => void;

/** Names a body cannot reach, so that it uses `random` and leaves the page alone. */
const HIDDEN = [
  'globalThis',
  'window',
  'document',
  'fetch',
  'XMLHttpRequest',
  'setTimeout',
  'setInterval',
  'crypto',
  'performance',
  'Date',
] as const;

/** `Math` without `Math.random`, whose draws would not follow the seed. */
const SEEDED_MATH: Readonly<Partial<Math>> = Object.freeze(
  Object.fromEntries(
    Object.getOwnPropertyNames(Math)
      .filter((name) => name !== 'random')
      .map((name) => [name, (Math as unknown as Record<string, unknown>)[name]]),
  ),
);

function view(holder: Holder & Agent, state: RunState): MethodAgent {
  const attribute = (id: string) => {
    const found = holder.info.attribute.get(id);
    if (!found) throw new Error(`${holder.info.label} has no attribute \`${id}\``);
    return found;
  };
  return {
    id: holder.id,
    get: (id) => state.read(holder, attribute(id)),
    set: (id, value) => state.write(holder, attribute(id), value),
    get cell() {
      const cell = holder instanceof CellOccupant ? holder.hostCell : undefined;
      return cell && isHolder(cell) ? view(cell as Holder & Agent, state) : undefined;
    },
  };
}

/**
 * Compiles a method body held as text in a model, once. Only `compileModel`
 * with `allowMethodBodies` calls this (R21): the body is code from the model
 * file, and there is no reliable way to keep such code from doing harm, so it
 * is never evaluated by default. The body is the statements of a function of
 * `(agent, scape, random)`, written in TypeScript without type annotations
 * (that is, the JavaScript subset of TypeScript), so that it can run without a
 * compiler. `this` is undefined and a return value is ignored. Hiding
 * `Math.random`, `Date` and the like keeps a run determined by its seed.
 */
export function compileMethodBody(body: string, actId: string): MethodFunction {
  let compiled: (...args: unknown[]) => unknown;
  try {
    compiled = new Function(
      'agent',
      'scape',
      'random',
      'Math',
      ...HIDDEN,
      `'use strict';\n${body}`,
    ) as (...args: unknown[]) => unknown;
  } catch (error) {
    throw new Error(
      `The body of method \`${actId}\` does not compile: ${(error as Error).message}`,
      { cause: error },
    );
  }
  return (agent, scape, random) => {
    compiled.call(undefined, agent, scape, random, SEEDED_MATH, ...HIDDEN.map(() => undefined));
  };
}

/** Runs a method's implementation for the agent its flow binds. */
export function createMethod(implementation: MethodFunction, actId: string): MethodRunner {
  return (agent, state, random) => {
    if (!isHolder(agent))
      throw new Error(`Method \`${actId}\` runs on an agent with no attributes`);
    // The scape the agent is in; the root scape is its own.
    const scapeHolder = agent instanceof InterpScape ? (agent.context ?? agent) : agent.context;
    if (!scapeHolder) throw new Error(`Method \`${actId}\` runs on an agent outside any scape`);
    const api: MethodRandom = {
      unit: () => random.float(),
      int: (min, max) => random.int(min, max + 1),
      chance: (p = 0.5) => random.chance(p),
      pick: (items) => random.pick(items),
    };
    const scapeView: MethodScape = {
      ...view(scapeHolder, state),
      get period() {
        return state.period;
      },
    };
    try {
      implementation(view(agent as Holder & Agent, state), scapeView, api);
    } catch (error) {
      throw new Error(`Method \`${actId}\` failed: ${(error as Error).message}`, {
        cause: error,
      });
    }
  };
}
