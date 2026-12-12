// SPDX-License-Identifier: EPL-2.0
//
// Generates JavaScript for the flows of an agent's root acts (docs/codegen.md).
// It works from the interpreter's own analysis of the acts (../flows.ts: the
// order flows run in, the set each select describes, the gates), and emits
// what the interpreter's closures would do, so the two mean the same:
//
// - The frames of a flow become blocks of code. A selection bound on a path is
//   a local variable of the block that binds it, and a value remembered on a
//   frame a variable of that block, so the interpreter's search up the frames
//   becomes a test of the variables of the enclosing blocks, worked out here.
// - Each act reached on a path is written out where it is reached, as the
//   interpreter fires it once for each arrival.
// - The tests of a select's candidates are written out as one expression, in
//   the order of its `where` and with the interpreter's short cuts.
// - A select that stands on its own, worked out where it is named (on each
//   candidate of another select, or in a derive's value), is written out
//   there, as a function called in place. A select its aggregates gather is
//   searched by each of them, where the flow reaches it.
//
// A root act whose flow uses what is not generated yet is left to the
// interpreter, and the reason kept (`Behaviour.interpretedBecause`).
import type { Agent } from '@metascape/engine';
import type { AggregateRows, Datum, FunctionImplementation, SpatialTerm } from '../functions';
import type { Behaviour, Node, Unit } from '../flows';
import { coreFunctions, isVectorType, LAZY_FUNCTIONS } from '../functions';
import type { FlowTerm } from '../flow-graph';
import type { AgentInfo, AttributeInfo, ScapeInfo, SpaceInfo } from '../model-index';
import type { RunState } from '../runtime';
import type { ActId, CompiledSelect, Input, Value } from '../types';
import {
  boolean,
  code,
  Emitter,
  join,
  local,
  name,
  number,
  string,
  textOf,
  type Code,
  type LocalKind,
} from './emit';
import { HELPERS } from './helpers';
import { PURE_IMPLEMENTATIONS, TEMPLATES } from './templates';

type FlowAct = Node['act'];
type Run = (agent: Agent, state: RunState) => void;
type Derive = (agent: Agent, state: RunState) => Datum | undefined;

/** Why an act is not generated. */
class NotGenerated extends Error {}

/** How many acts one root act's generated flow may write out before it is left to the interpreter. */
const MAX_ACTS_WRITTEN = 5000;

/** A frame of the interpreter, as a block of generated code. */
interface Scope {
  readonly parent: Scope | undefined;
  readonly kind: 'root' | 'select' | 'create' | 'arrival' | 'candidate';
  /** The act whose selection the frame binds. */
  readonly select: ActId;
  /** The variable holding the agent it binds. */
  readonly agent: Code;
  readonly id: number;
  /** The variables of values remembered on this frame, by key. */
  readonly memo: Map<string, Code>;
  /**
   * The keys whose variables may have been set by the code written so far,
   * and those certainly set. Code is written in the order it runs, and a
   * frame's own code has no branches except gates (see #units), so this is
   * known as each piece is written.
   */
  readonly maybe: Set<string>;
  readonly surely: Set<string>;
}

/** A call of a library function: a query's or evaluate's, or a term of a select's `where`. */
interface CallSite {
  /** What the call is, for errors: the act's ID, or the select's and the term's position. */
  readonly id: string;
  /** The parts of the names of its constants. */
  readonly parts: readonly (string | number)[];
  readonly function: string;
  readonly inputs: readonly Input[];
  readonly selected: ActId;
  /** What the interpreter compiled for the call. */
  readonly info: () => ReturnType<Behaviour['callInfo']>;
  readonly call: () => ReturnType<Behaviour['compiledCall']>;
}

/**
 * Generates the root acts of a behaviour and makes them the behaviour's
 * generated runs. `file` names the generated source (model ID, then agent
 * path). Returns the source, or undefined if nothing was generated.
 */
export function generateBehaviour(
  behaviour: Behaviour,
  file: readonly string[],
): string | undefined {
  const emitter = new Emitter();
  const self = emitter.constant(behaviour, 'k', 'behaviour');
  const functions: { id: ActId; fn: Code; body: Code; derive: boolean }[] = [];
  let count = 0;
  for (const node of behaviour.nodes.values()) {
    if (node.role !== 'root') continue;
    try {
      const generator = new FlowGenerator(behaviour, emitter);
      const fn = name('r', node.id, count++);
      const derive = node.act.kind === 'derive';
      functions.push({
        id: node.id,
        fn,
        body: derive ? generator.derive(node, fn) : generator.root(node, fn),
        derive,
      });
    } catch (error) {
      if (!(error instanceof NotGenerated)) throw error;
      behaviour.interpretedBecause.set(node.id, error.message);
    }
  }
  if (functions.length === 0) return undefined;
  const body = code`const N = H.num;
const U = H.U;
const B = ${self};
${functions.map((f) => f.body)}
return new Map([
${functions.map((f) => code`  [${string(f.id)}, ${f.fn}],\n`)}]);`;
  let runs: Map<ActId, Run | Derive>;
  const source = emitter.source(body, file);
  try {
    runs = emitter.build<Map<ActId, Run | Derive>>(body, file, HELPERS);
  } catch (error) {
    // A page whose Content-Security-Policy forbids `new Function` runs the interpreter.
    for (const f of functions) {
      behaviour.interpretedBecause.set(f.id, `the code could not be made: ${String(error)}`);
    }
    return undefined;
  }
  const derives = new Set(functions.filter((f) => f.derive).map((f) => f.id));
  for (const [id, run] of runs) {
    if (derives.has(id)) behaviour.generatedDerives.set(id, run as Derive);
    else behaviour.generated.set(id, run as Run);
  }
  return source;
}

class FlowGenerator {
  #scopes = 0;
  #locals = 0;
  #written = 0;

  constructor(
    readonly behaviour: Behaviour,
    readonly emitter: Emitter,
  ) {}

  // ─────────────────────────────── Roots ───────────────────────────────

  root(node: Node, fn: Code): Code {
    const scope = this.#scope(undefined, 'root', node.id, code`Self`);
    const body = this.#units(node.units, scope);
    return code`function ${fn}(Self, S) {
  const R = Self.random;
${this.#declarations(scope)}${body}}
`;
  }

  /** A derive's value, worked out on a frame of its own, as the interpreter's `derive`. */
  derive(node: Node, fn: Code): Code {
    const act = node.act as Extract<FlowAct, { kind: 'derive' }>;
    const scope = this.#scope(undefined, 'root', node.id, code`Self`);
    const value = this.#input(act.value!, node.id, scope);
    return code`function ${fn}(Self, S) {
  const R = Self.random;
${this.#declarations(scope)}return ${value};
}
`;
  }

  // ─────────────────────────────── Scopes ───────────────────────────────

  #scope(parent: Scope | undefined, kind: Scope['kind'], select: ActId, agent: Code): Scope {
    return {
      parent,
      kind,
      select,
      agent,
      id: this.#scopes++,
      memo: new Map(),
      maybe: new Set(),
      surely: new Set(),
    };
  }

  #local(kind: LocalKind): Code {
    return local(kind, this.#locals++);
  }

  /** The declarations of the values remembered on a frame, unset. */
  #declarations(scope: Scope): Code {
    const names = [...scope.memo.values()];
    return names.length === 0 ? code`` : code`let ${join(names, code` = U, `)} = U;\n`;
  }

  /** The variable of a value remembered on a frame. */
  #memo(scope: Scope, key: 'e' | 'q' | 'c', id: ActId): Code {
    const at = `${key}:${id}`;
    let found = scope.memo.get(at);
    if (!found) {
      found = name(key === 'e' ? 'm' : key, id, scope.id);
      scope.memo.set(at, found);
    }
    return found;
  }

  /** The nearest frame binding a selection. */
  #find(scope: Scope, select: ActId): Scope | undefined {
    for (let at: Scope | undefined = scope; at; at = at.parent) {
      if (at.select === select) return at;
    }
    return undefined;
  }

  /**
   * The agent a selection is bound to on this path: the variable of the block
   * that binds it, or, for a select that stands on its own, the first agent it
   * takes where it is named.
   */
  #agentOf(scope: Scope, select: ActId): Code {
    const bound = this.#find(scope, select);
    if (bound) return bound.agent;
    const standing = this.behaviour.standing(select);
    if (standing) return code`H.first(${this.#choiceOf(standing, scope)}, ${string(select)})`;
    return code`H.unbound(${string(select)})`;
  }

  #rootOf(scope: Scope): Scope {
    let at = scope;
    while (at.parent) at = at.parent;
    return at;
  }

  // ─────────────────────────────── Constants ───────────────────────────────

  #agentType(info: AgentInfo): Code {
    return this.emitter.constant(info, 't', info.path);
  }

  #space(info: SpaceInfo): Code {
    return this.emitter.constant(info, 's', info.path);
  }

  #attribute(info: AttributeInfo): Code {
    return this.emitter.constant(info, 'a', info.ref);
  }

  #owner(info: AttributeInfo): Code {
    return info.owner.kind === 'space'
      ? this.#space(info.owner as SpaceInfo)
      : this.#agentType(info.owner as AgentInfo);
  }

  // ─────────────────────────────── Units ───────────────────────────────

  /** What a flow goes on to from one arrival, as the interpreter's `runUnits`. */
  #units(units: readonly Unit[], scope: Scope): Code {
    let arrival: Scope | undefined;
    const parts = units.map((unit) => {
      if (unit.kind === 'fire') return this.#fire(unit.target, scope);
      arrival ??= this.#scope(scope, 'arrival', scope.select, scope.agent);
      const predicate = this.#predicate(unit.gate, arrival);
      // What the acts after a gate set is not surely set past the gate.
      const surely = new Set(arrival.surely);
      const after = unit.after.map((target) => this.#fire(target, arrival!));
      arrival.surely.clear();
      for (const key of surely) arrival.surely.add(key);
      return code`if (${predicate}) {\n${after}}\n`;
    });
    if (!arrival) return code`${parts}`;
    return code`{\n${this.#declarations(arrival)}${parts}}\n`;
  }

  #fire(node: Node, scope: Scope): Code {
    if (++this.#written > MAX_ACTS_WRITTEN) {
      throw new NotGenerated(`its flow reaches more than ${MAX_ACTS_WRITTEN} acts`);
    }
    switch (node.role) {
      case 'select':
        // A select its aggregates gather: they search it, and the flow goes on from them, here.
        if (node.gathers.length > 0) return this.#units(node.units, scope);
        return this.#select(node, scope);
      case 'create':
        return this.#create(node, scope);
      case 'statement':
        return this.#statement(node, scope);
      default:
        throw new NotGenerated(`a flow reaches a ${node.act.kind} act as a statement`);
    }
  }

  // ─────────────────────────────── Values ───────────────────────────────

  #read(attribute: AttributeInfo, bound: Code): Code {
    const a = this.#attribute(attribute);
    const owner = this.#owner(attribute);
    if (attribute.owner.kind === 'agent') {
      if (attribute.decl.derived) return code`S.read(H.self(${bound}, ${owner}), ${a})`;
      return code`H.readOwn(S, ${bound}, ${owner}, ${a}, ${number(attribute.index)})`;
    }
    const holder = code`H.holderFor(${bound}, ${owner}, S)`;
    if (attribute.decl.derived && attribute.owner.kind !== 'space') {
      return code`S.read(${holder}, ${a})`;
    }
    return code`H.read(S, ${holder}, ${a}, ${number(attribute.index)})`;
  }

  #holder(attribute: AttributeInfo, bound: Code): Code {
    const owner = this.#owner(attribute);
    return attribute.owner.kind === 'agent'
      ? code`H.self(${bound}, ${owner})`
      : code`H.holderFor(${bound}, ${owner}, S)`;
  }

  /** A value read on a path, as the interpreter's `#value`. */
  #value(value: Value, selected: ActId, scope: Scope): Code {
    const index = this.behaviour.index;
    if ('attribute' in value) {
      const attribute = index.attribute(value.attribute);
      return this.#read(attribute, this.#agentOf(scope, value.selected ?? selected));
    }
    if ('option' in value) return string(value.option.slice(value.option.lastIndexOf('.') + 1));
    if ('evaluate' in value) {
      const node = this.behaviour.nodes.get(value.evaluate);
      if (!node) throw new NotGenerated(`no act \`${value.evaluate}\``);
      return this.#evaluated(node, scope);
    }
    if ('constant' in value) {
      const constant = this.behaviour.constants.get(value.constant);
      if (!constant) throw new NotGenerated(`no constant \`${value.constant}\``);
      return this.emitter.datum(constant.value);
    }
    return this.emitter.datum(value.literal);
  }

  #input(input: Input, selected: ActId, scope: Scope): Code {
    if (!('multiValue' in input)) return this.#value(input, selected, scope);
    const bound = this.#agentOf(scope, selected);
    const index = this.behaviour.index;
    return code`[${join(
      input.multiValue.map((ref) => this.#read(index.attribute(ref), bound)),
      code`, `,
    )}]`;
  }

  /**
   * A value remembered on a path: the variable of the nearest frame that holds
   * it, else worked out now and remembered on this frame. A candidate's frame
   * is the candidate's alone, and what is worked out on it is pure (see
   * #callOf), so it need not be remembered there.
   */
  #remembered(scope: Scope, key: 'e' | 'c', id: ActId, compute: () => Code): Code {
    const at = `${key}:${id}`;
    // The frames up the path that may hold the value, nearest first, up to one that surely does.
    const chain: Code[] = [];
    const wrap = (inner: Code) => {
      let expression = inner;
      for (let i = chain.length - 1; i >= 0; i--) {
        expression = code`(${chain[i]!} !== U ? ${chain[i]!} : ${expression})`;
      }
      return expression;
    };
    for (let s: Scope | undefined = scope; s; s = s.parent) {
      if (s.kind === 'candidate') continue;
      if (s.surely.has(at)) return wrap(this.#memo(s, key, id));
      if (s.maybe.has(at)) chain.push(this.#memo(s, key, id));
    }
    const value = compute();
    if (scope.kind === 'candidate') return wrap(value);
    const expression = wrap(code`(${this.#memo(scope, key, id)} = ${value})`);
    scope.maybe.add(at);
    return expression;
  }

  /** The value of an evaluate on a path: remembered if it has fired, else worked out now (and remembered). */
  #evaluated(node: Node, scope: Scope): Code {
    return this.#remembered(scope, 'e', node.id, () => this.#call(node, scope));
  }

  /**
   * The agents a select that stands on its own takes where it is named,
   * remembered on the path, as the interpreter's `choiceOf`.
   */
  #choiceOf(standing: Node, scope: Scope): Code {
    if (scope.kind === 'candidate') {
      // The interpreter remembers the choice on each candidate's frame; a test here is not written out.
      throw new NotGenerated(
        `a select's candidates are tested with \`${standing.id}\`, which stands on its own`,
      );
    }
    return this.#remembered(scope, 'c', standing.id, () => {
      const chosen = this.#local('Chosen');
      return code`(() => {\n${this.#search(standing, scope, chosen)}return ${chosen};\n})()`;
    });
  }

  /** A query's or evaluate's call on a path. */
  #call(node: Node, scope: Scope): Code {
    const act = node.act as Extract<FlowAct, { kind: 'query' | 'evaluate' }>;
    return this.#callOf(
      {
        id: node.id,
        parts: [node.id],
        function: act.function,
        inputs: act.inputs ?? [],
        selected: act.selected,
        info: () => this.behaviour.callInfo(node),
        call: () => this.behaviour.compiledCall(node),
      },
      scope,
    );
  }

  /** A call of a library function on a path, as the interpreter's `#callOf`. */
  #callOf(site: CallSite, scope: Scope): Code {
    const entry = this.behaviour.entryOf(site.function, site.inputs);
    if (!entry) throw new NotGenerated(`no implementation of function \`${site.function}\``);
    const { inputs, selected } = site;
    if (entry.impl.kind === 'spatial') {
      return this.#spatialValue(entry.impl.term, inputs, selected, scope);
    }
    if (entry.impl.kind === 'aggregate') return this.#aggregate(site, entry.impl.reduce, scope);
    if (site.function === 'original' && entry.impl === coreFunctions.original) {
      return this.#original(inputs[0], selected, scope);
    }
    const named = Object.hasOwn(coreFunctions, site.function)
      ? coreFunctions[site.function]
      : undefined;
    // `sum` of a vector is the core `sum`'s meaning for a vector, `add` of 2D vectors its meaning for them.
    const core =
      named?.kind === 'aggregate' && entry.impl === named.ofVector
        ? entry.impl
        : (named?.kind === 'value' || named?.kind === 'aggregate') &&
            named.ofVector2D !== undefined &&
            entry.impl === named.ofVector2D
          ? entry.impl
          : named;
    const isCore = core !== undefined && entry.impl === core;
    if (isCore && LAZY_FUNCTIONS.has(site.function)) {
      // Left to right, only as far as needed, as the interpreter's `lazyCall`.
      const args = inputs.map((input) => this.#input(input, selected, scope));
      const truth = (arg: Code) => code`H.bool(${arg})`;
      if (site.function === 'choose') {
        const [condition, then, otherwise] = args;
        return code`(${truth(condition ?? code`U`)} ? ${then ?? code`undefined`} : ${otherwise ?? code`undefined`})`;
      }
      if (args.length === 0) return boolean(site.function === 'and');
      return code`(${join(args.map(truth), site.function === 'and' ? code` && ` : code` || `)})`;
    }
    const template = isCore && core === named ? TEMPLATES.get(site.function) : undefined;
    // A suite's value method says it is pure; a core function is pure if the generator's lists say so.
    const pure = isCore
      ? template
        ? !template.random
        : PURE_IMPLEMENTATIONS.has(site.function) || isPure(entry.impl)
      : isPure(entry.impl);
    if (scope.kind === 'candidate' && !pure) {
      throw new NotGenerated(
        `a selection tests its candidates with \`${site.function}\`, which is not pure`,
      );
    }
    let info;
    try {
      info = site.info();
    } catch (error) {
      throw new NotGenerated(String(error));
    }
    const args = inputs.map((input) => this.#input(input, selected, scope));
    // A template writes the call for single values: a vector goes through the implementation.
    if (
      template &&
      template.arity === args.length &&
      !info.inputs.some((i) => isVectorType(i.type))
    ) {
      return template.emit(args, info);
    }
    if (isCore && site.function === 'randomState' && args.length <= 1) {
      const options = info.optionsOf(info.inputs[0]?.type ?? 'none');
      if (options && options.length > 0) {
        const pick = code`R.pick(${this.emitter.constant(options, 'k', ...site.parts, 'options')})`;
        return args.length === 0 ? pick : code`(${args[0]!}, ${pick})`;
      }
    }
    const call = this.emitter.constant(site.call(), 'f', ...site.parts);
    return code`${call}([${join(args, code`, `)}], { random: R, period: S.period, style: S.style })`;
  }

  /**
   * An aggregate: the select it reduces worked out afresh where it is named,
   * its inputs worked out on each agent taken, there, and reduced, as the
   * interpreter's `#aggregate`.
   */
  #aggregate(site: CallSite, reduce: (rows: AggregateRows) => Datum, scope: Scope): Code {
    const select = this.behaviour.nodes.get(site.selected);
    if (!select?.selection) {
      throw new NotGenerated(
        `an aggregate reduces over \`${site.selected}\`, which is not a select`,
      );
    }
    if (scope.kind === 'candidate' && select.selection.cardinality !== 'all') {
      throw new NotGenerated(
        `a select's candidates are tested with an aggregate over \`${select.id}\`, which takes at random`,
      );
    }
    const chosen = this.#local('Chosen');
    const search = this.#search(select, scope, chosen);
    const member = name('x', select.id, this.#scopes);
    const memberScope = this.#scope(scope, 'select', select.id, member);
    const inputs = site.inputs.map((input) => this.#input(input, select.id, memberScope));
    const core = Object.hasOwn(coreFunctions, site.function)
      ? coreFunctions[site.function]
      : undefined;
    const isCore = core !== undefined && core.kind === 'aggregate' && core.reduce === reduce;
    if (isCore && site.function === 'count' && inputs.length === 0) {
      return code`(() => {\n${search}return ${chosen}.length;\n})()`;
    }
    const total = this.#local('Value');
    if (isCore && site.function === 'sum' && inputs.length === 1) {
      return code`(() => {
${search}let ${total} = 0;
for (const ${member} of ${chosen}) {
${this.#declarations(memberScope)}${total} += N(${inputs[0]!});
}
return ${total};
})()`;
    }
    const reducer = this.emitter.constant(reduce, 'f', ...site.parts, 'reduce');
    return code`(() => {
${search}const ${total} = [];
for (const ${member} of ${chosen}) {
${this.#declarations(memberScope)}${total}.push([${join(inputs, code`, `)}]);
}
return ${reducer}(${total});
})()`;
  }

  /** `original`: the value an attribute had when its agent started. */
  #original(input: Input | undefined, selected: ActId, scope: Scope): Code {
    if (!input) return code`0`;
    if (!('attribute' in input)) return this.#input(input, selected, scope);
    const attribute = this.behaviour.index.attribute(input.attribute);
    const holder = this.#holder(attribute, this.#agentOf(scope, input.selected ?? selected));
    return code`H.original(S, ${holder}, ${this.#attribute(attribute)})`;
  }

  /** A spatial function used for its value, outside a select's `where`, as the interpreter's `#spatialValue`. */
  #spatialValue(term: SpatialTerm, inputs: readonly Input[], selected: ActId, scope: Scope): Code {
    const selection = this.behaviour.nodes.get(selected);
    if (!selection) throw new NotGenerated(`no act \`${selected}\``);
    const selectAct = selection.act.kind === 'select' ? selection.act : undefined;
    const spaceId = 'space' in selection.act ? selection.act.space : undefined;
    const spaceInfo =
      spaceId !== undefined
        ? (this.behaviour.index.owners.get(spaceId) as SpaceInfo | undefined)
        : undefined;
    const bound = this.#agentOf(scope, selection.id);
    const origin = selectAct ? this.#agentOf(scope, selectAct.selected) : code`undefined`;
    const used =
      term === 'within' || term === 'lineOfSight'
        ? 1
        : term === 'location2D' || term === 'withinExtents'
          ? 2
          : 0;
    const args: Code[] = [];
    for (let i = 0; i < 2; i++) {
      const input = inputs[i];
      args.push(i < used && input ? this.#input(input, selected, scope) : code`undefined`);
    }
    const space = spaceInfo ? this.#space(spaceInfo) : code`undefined`;
    return code`H.spatialValue(${string(term)}, S, ${bound}, ${origin}, ${space}, ${args[0]!}, ${args[1]!})`;
  }

  /**
   * A set's parameter, as the interpreter's `#setParameter`: an attribute of
   * an agent with no selection named is read from the root act's agent if it
   * holds the attribute.
   */
  #setParameter(value: Value, selected: ActId, scope: Scope): Code {
    const getter = this.#value(value, selected, scope);
    if (!('attribute' in value) || value.selected !== undefined) return getter;
    const attribute = this.behaviour.index.attribute(value.attribute);
    if (attribute.owner.kind !== 'agent') return getter;
    const root = this.#rootOf(scope).agent;
    const owner = this.#owner(attribute);
    return code`(H.isHolder(${root}) && ${root}.info === ${owner} ? S.read(${root}, ${this.#attribute(attribute)}) : ${getter})`;
  }

  // ─────────────────────────────── Gates ───────────────────────────────

  /** Whether a frame reaches a query or logic act, as the interpreter's `#framePredicate`. */
  #predicate(node: Node, scope: Scope): Code {
    const sources = node.sources.map((source) => this.#sourcePredicate(source, node, scope));
    const reached = sources.length === 0 ? code`false` : code`(${join(sources, code` || `)})`;
    switch (node.act.kind) {
      case 'query': {
        const key = `q:${node.id}`;
        const q = this.#memo(scope, 'q', node.id);
        const call = this.#call(node, scope);
        const known = scope.maybe.has(key);
        scope.maybe.add(key);
        return known
          ? code`(${reached} && (${q} !== U ? ${q} : (${q} = ${call})) === true)`
          : code`(${reached} && (${q} = ${call}) === true)`;
      }
      case 'and':
        return sources.length === 0 ? code`true` : code`(${join(sources, code` && `)})`;
      case 'or':
        return reached;
      default:
        return code`!${reached}`;
    }
  }

  #sourcePredicate(source: Node, target: Node, scope: Scope): Code {
    if (source.role === 'select') {
      // A select's else is reached when it took nothing, so is bound to nothing.
      const bound = this.#find(scope, source.id) !== undefined;
      return boolean(source.otherwise.includes(target) ? !bound : bound);
    }
    if (source.role === 'control') return this.#predicate(source, scope);
    return code`true`;
  }

  // ─────────────────────────────── Selections ───────────────────────────────

  /** A select fired on a path: the agents it takes, and its flow for each, or its else. */
  #select(node: Node, scope: Scope): Code {
    const chosen = this.#local('Chosen');
    const search = this.#search(node, scope, chosen);
    const agent = name('x', node.id, this.#scopes);
    const child = this.#scope(scope, 'select', node.id, agent);
    const body = this.#units(node.units, child);
    const each = code`for (const ${agent} of ${chosen}) {
if (!${agent}.alive) continue;
${this.#declarations(child)}${body}}
`;
    if (node.elseUnits.length === 0) return code`{\n${search}${each}}\n`;
    // The select's else, as the interpreter's: on an arrival of its own, when nothing is taken.
    const arrival = this.#scope(scope, 'arrival', scope.select, scope.agent);
    const otherwise = this.#units(node.elseUnits, arrival);
    return code`{
${search}if (${chosen}.length === 0) {
${this.#declarations(arrival)}${otherwise}} else {
${each}}
}
`;
  }

  /**
   * Declares `chosen`, the agents a select takes when worked out on a path, as
   * the interpreter's `Selection.choose`.
   */
  #search(node: Node, scope: Scope, chosen: Code): Code {
    const selection = node.selection!;
    const act = node.act as CompiledSelect;
    const s = this.emitter.constant(selection, 'e', node.id);
    const origin = this.#local('O');
    const space = this.#local('Sp');
    const from = this.#local('From');
    const onGrid = this.#local('H');
    const found = this.#local('Found');
    const candidate = this.#local('C');
    const select = node.id;
    const spaceInfo =
      act.space !== undefined
        ? (this.behaviour.index.owners.get(act.space) as SpaceInfo | undefined)
        : undefined;
    const type = selection.type;
    const thunk = (input: Input | undefined) =>
      input ? code`() => N(${this.#input(input, select, scope)})` : code`undefined`;
    const pair = (inputs: readonly [Input, Input] | undefined) =>
      inputs
        ? code`() => [N(${this.#input(inputs[0], select, scope)}), N(${this.#input(inputs[1], select, scope)})]`
        : code`undefined`;
    const candidates = code`H.candidatesOf(${s}, ${space}, ${origin}, ${from}, ${this.#rootOf(scope).agent}, S, ${thunk(selection.radius)}, ${thunk(selection.sight)}, ${pair(selection.at)}, ${pair(selection.extents)})`;
    const testScope = this.#scope(scope, 'candidate', select, candidate);
    const tests: Code[] = selection.tests.map(({ term, implied }) => {
      const test = this.#termOnCandidate(node, term, testScope, origin, space, from);
      return implied ? code`(${onGrid} || ${test})` : test;
    });
    const passes = tests.length === 0 ? code`true` : join(tests, code` && `);
    const gridTest = selection.tests.some((test) => test.implied)
      ? code`const ${onGrid} = H.searchesGrid(${s}, ${space}, ${origin}, ${from});\n`
      : code``;
    const excluded = (skip: Code) =>
      selection.locating && !selection.includeSelf
        ? code`if (${origin} !== undefined) {
  if (${candidate} === ${origin}) ${skip};
${selection.here ? code`` : code`  if (${candidate} === ${from}) ${skip};\n`}}
`
        : code``;
    const scan = code`for (const ${candidate} of ${candidates}) {
if (!${candidate}.alive) continue;
${excluded(code`continue`)}if (${passes}) ${found}.push(${candidate});
}
`;
    // The nearest of a grid's cells: searched outward by rank, as the interpreter's `choose`.
    const gather = selection.ranked
      ? code`let ${found};
if (H.searchesRanks(${s}, ${space}, ${from})) {
${found} = H.nearestCells(${space}, ${from}, (${candidate}) => {
if (!${candidate}.alive) return false;
${excluded(code`return false`)}return ${passes};
});
} else {
${found} = [];
${scan}}
`
      : code`const ${found} = [];
${scan}`;
    const originOf = this.#agentOf(scope, act.selected);
    return code`let ${chosen};
{
S.looked();
const ${origin} = ${type?.kind === 'scape' ? code`H.searchOrigin(${originOf}, ${this.#agentType(type)}, S)` : originOf};
const ${space} = ${spaceInfo ? code`H.spaceAround(${origin}, ${this.#space(spaceInfo)}, S)` : code`undefined`};
const ${from} = H.locate(${space}, ${origin});
${gridTest}${gather}${chosen} = ${found}.length === 0 ? ${found} : ${this.#take(node, scope, found, origin, space)};
}
`;
  }

  /** What a select takes of the candidates found (some), as the interpreter's `choose`. */
  #take(node: Node, scope: Scope, found: Code, origin: Code, space: Code): Code {
    const selection = node.selection!;
    const { cardinality, by } = selection;
    if (cardinality === 'all') return found;
    if (cardinality === 'draw' || cardinality === 'sample') {
      // As the interpreter's: the count is worked out on the selection's frame.
      const count = selection.count ? this.#input(selection.count, node.id, scope) : code`1`;
      const helper = cardinality === 'draw' ? code`H.drawFrom` : code`H.sampleFrom`;
      return code`${helper}(${found}, Math.trunc(N(${count})), R)`;
    }
    if (by === undefined) return code`[R.pick(${found})]`;
    const candidate = this.#local('C');
    const testScope = this.#scope(scope, 'candidate', node.id, candidate);
    let score: Code;
    if (by === 'nearest') {
      score = code`(${space} && ${origin} ? (${space}.distance(${origin}, ${candidate}) ?? Infinity) : Infinity)`;
    } else {
      const sign = by === 'minimize' ? code`1` : code`-1`;
      const value = selection.score
        ? this.#input(selection.score, node.id, testScope)
        : code`undefined`;
      score = code`(${sign} * N((${value}) ?? 0))`;
    }
    const best = this.#local('Best');
    const ties = this.#local('Ties');
    const value = this.#local('Value');
    const pick = code`(${ties}.length === 0 ? ${ties} : [R.pick(${ties})])`;
    return code`(() => {
let ${best} = Infinity;
let ${ties} = [];
for (const ${candidate} of ${found}) {
const ${value} = ${score};
if (${value} < ${best}) {
${best} = ${value};
${ties} = [${candidate}];
} else if (${value} === ${best}) ${ties}.push(${candidate});
}
return ${pick};
})()`;
  }

  /** What a term of a select's `where` asks of a candidate, as the interpreter's `#termOnCandidate`. */
  #termOnCandidate(
    select: Node,
    term: FlowTerm,
    scope: Scope,
    origin: Code,
    space: Code,
    from: Code,
  ): Code {
    const inputs = term.term.inputs ?? [];
    if (term.spatial === undefined) {
      const site: CallSite = {
        id: `${select.id}#${term.index}`,
        parts: [select.id, 'where', term.index],
        function: term.term.function,
        inputs,
        selected: select.id,
        info: () => this.behaviour.termCallInfo(select, term.index),
        call: () => this.behaviour.termCall(select, term.index),
      };
      return code`(${this.#callOf(site, scope)} === true)`;
    }
    const candidate = scope.agent;
    const input = (i: number) => {
      const found = inputs[i];
      return code`N(${found ? this.#input(found, select.id, scope) : code`undefined`})`;
    };
    const includeSelf = boolean(select.selection!.includeSelf);
    switch (term.spatial) {
      case 'neighbor':
        return code`H.isNeighbor(${space}, ${origin}, ${from}, ${includeSelf}, ${candidate})`;
      case 'within':
        return code`H.isWithin(${space}, ${origin}, ${candidate}, ${input(0)})`;
      case 'withinExtents':
        return code`H.isInExtents(${space}, ${origin}, ${candidate}, ${input(0)}, ${input(1)})`;
      case 'lineOfSight':
        return code`H.isInLine(${space}, ${origin}, ${from}, ${includeSelf}, ${candidate}, ${input(0)})`;
      case 'here':
        return code`H.isHere(${space}, ${origin}, ${from}, ${candidate})`;
      case 'available':
        return code`H.isAvailable(${candidate})`;
      case 'location2D':
        return code`H.isAt(${space}, ${candidate}, ${input(0)}, ${input(1)})`;
      default:
        return code`true`;
    }
  }

  #create(node: Node, scope: Scope): Code {
    const act = node.act as Extract<FlowAct, { kind: 'create' }>;
    const type = this.behaviour.index.owners.get(act.agent) as AgentInfo | undefined;
    if (!type) throw new NotGenerated(`no agent \`${act.agent}\``);
    const n = this.#local('N');
    const count = act.agentCount
      ? code`Math.trunc(N(${this.#value(act.agentCount, act.selected, scope)}))`
      : code`1`;
    if (!type.context) return code`${count};\n`;
    const t = this.#agentType(type);
    const context = this.emitter.constant(type.context as ScapeInfo, 't', type.context.path);
    const where = this.#local('Sp');
    const i = this.#local('I');
    const agent = name('x', node.id, this.#scopes);
    const child = this.#scope(scope, 'create', node.id, agent);
    const body = this.#units(node.units, child);
    return code`{
const ${n} = ${count};
if (${n} > 0) {
const ${where} = H.instancesOf(${this.#agentOf(scope, act.selected)}, ${context}, S)[0];
if (${where}) for (let ${i} = 0; ${i} < ${n}; ${i}++) {
const ${agent} = S.create(${t}, ${where});
if (!${agent}) break;
{
${this.#declarations(child)}${body}}
if (H.isHolder(${agent}) && S.keepsOriginals) ${agent}.originals = [...${agent}.values];
}
}
}
`;
  }

  // ─────────────────────────────── Statements ───────────────────────────────

  #statement(node: Node, scope: Scope): Code {
    const act = node.act;
    const index = this.behaviour.index;
    const after = () => this.#units(node.units, scope);
    switch (act.kind) {
      case 'evaluate': {
        const call = this.#call(node, scope);
        const memo = this.#memo(scope, 'e', node.id);
        scope.maybe.add(`e:${node.id}`);
        scope.surely.add(`e:${node.id}`);
        return code`${memo} = ${call};\n${after()}`;
      }
      case 'set': {
        const attribute = index.attribute(act.attribute);
        const value = this.#local('Value');
        const holder = this.#local('H');
        const parameter = this.#setParameter(act.parameter, act.selected, scope);
        return code`{
const ${value} = ${parameter};
const ${holder} = ${this.#holder(attribute, this.#agentOf(scope, act.selected))};
S.write(${holder}, ${this.#attribute(attribute)}, ${value});
${after()}}
`;
      }
      case 'move': {
        const destination = act.destination ? this.#find(scope, act.destination) : undefined;
        const heading = act.heading
          ? code`N(${this.#value(act.heading, act.selected, scope)})`
          : code`undefined`;
        const distance = act.distance
          ? code`N(${this.#value(act.distance, act.selected, scope)})`
          : code`undefined`;
        const move =
          destination || act.heading
            ? code`H.move(${this.#agentOf(scope, act.selected)}, ${destination ? destination.agent : code`undefined`}, ${boolean(act.step === 'toward')}, ${boolean(act.step === 'away')}, S, ${heading}, ${distance});\n`
            : act.destination === undefined
              ? code`H.moveOn(${this.#agentOf(scope, act.selected)}, S);\n`
              : code``;
        return code`${move}${after()}`;
      }
      case 'leave': {
        const space = this.behaviour.leaveSpace(node);
        return code`H.leave(${this.#agentOf(scope, act.selected)}, ${space ? this.#space(space) : code`undefined`}, S);\n${after()}`;
      }
      case 'die':
        return code`H.die(${this.#agentOf(scope, act.selected)}, S);\n${after()}`;
      case 'connect':
      case 'replace':
      case 'disconnect': {
        const network = index.owners.get(act.within) as SpaceInfo | undefined;
        if (!network) throw new NotGenerated(`no network \`${act.within}\``);
        const directed = act.kind === 'disconnect' ? true : (act.directed ?? true);
        const destination =
          act.destination === undefined
            ? code`undefined`
            : code`() => ${this.#agentOf(scope, act.destination)}`;
        return code`H.link(${string(act.kind)}, ${this.#agentOf(scope, act.selected)}, ${this.#space(network)}, ${boolean(directed)}, S, ${destination});\n${after()}`;
      }
      case 'cause': {
        const agent = this.#local('C');
        const acts = this.behaviour.causeBehaviour(act);
        const runner =
          acts === this.behaviour ? code`B` : this.emitter.constant(acts, 'k', node.id);
        return code`{
const ${agent} = ${this.#agentOf(scope, act.selected)};
S.trigger(${string(`\`${node.id}\``)}, () => ${runner}.run(${string(act.result)}, ${agent}, S));
${after()}}
`;
      }
      case 'method': {
        const runner = this.behaviour.methodRunner(node);
        const agent =
          act.selected !== undefined
            ? this.#agentOf(scope, act.selected)
            : this.#rootOf(scope).agent;
        const call = runner
          ? code`${this.emitter.constant(runner, 'p', node.id)}(${agent}, S, R);\n`
          : code``;
        return code`${call}${after()}`;
      }
      default:
        // Builders: the spaces are made before the build acts run.
        return after();
    }
  }
}

/** The text of generated code, for tests. */
export { textOf };

/** Whether a function's implementation says it is pure. */
function isPure(impl: FunctionImplementation): boolean {
  return impl.kind === 'value' && impl.pure === true;
}
