// SPDX-License-Identifier: EPL-2.0
//
// The values that fit a field of an act: attributes reachable from the act's
// selection, the options of a state, the rule's evaluates, functions by their
// inputs, constants and literals; agents, spaces and selections where those
// are named.
import type { FlowNode, Input, LibraryFunction, LiteralValue } from '@metascape/spec';
import type { ActOwner, ModelOutline } from './outline';
import { BY_TITLES, CARDINALITY_TITLES, type Slot } from './reading';

/** An evaluate a value may name, as a field names it: its label, or what it works out. */
export interface EvaluateChoice {
  readonly node: FlowNode;
  readonly text: string;
}

/** One value offered for a field: what it reads as, and what the act's field becomes. */
export interface Choice {
  readonly group: string;
  readonly label: string;
  /** Extra text shown faint, such as an operator's symbol. */
  readonly hint?: string | undefined;
  /** The new value of the act's field (or, for an input, of the item). */
  readonly value: unknown;
  /** Whether this is the field's value now. */
  readonly current: boolean;
}

const SELECTING: ReadonlySet<string> = new Set(['root', 'select', 'create']);
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
/** A field's tooltip without the field's name: what is offered says it as a hint. */
const afterDot = (title: string) => title.slice(title.indexOf(' · ') + ' · '.length);

/** The selections an act works within or can name: the root and the selects and creates upstream of it. */
export function selectionsUpstream(node: FlowNode): FlowNode[] {
  const found = new Set<FlowNode>();
  const visit = (at: FlowNode) => {
    for (const source of at.sources) {
      if (found.has(source)) continue;
      found.add(source);
      visit(source);
    }
  };
  visit(node);
  return [...found].filter((n) => SELECTING.has(n.role)).sort((a, b) => a.topo - b.topo);
}

/** The agent type a selection is of: the owner's agent for a root act, else the select's or create's agent. */
export function agentOfSelection(
  owner: ActOwner,
  selection: FlowNode | undefined,
): string | undefined {
  if (!selection || selection.role === 'root') return owner.agent;
  const act = selection.act as { agent?: string };
  return act.agent;
}

/** A literal from what is typed: a number, true or false, or quoted text. */
export function literalOf(text: string): { literal: LiteralValue } | undefined {
  const trimmed = text.trim();
  if (trimmed === '') return undefined;
  if (trimmed === 'true' || trimmed === 'false') return { literal: trimmed === 'true' };
  if (/^-?(\d+\.?\d*|\.\d+)(e-?\d+)?$/i.test(trimmed)) return { literal: Number(trimmed) };
  // Text is a literal only in quotes: bare words find attributes, options and the rest.
  const quoted = /^"(.*)"$/.exec(trimmed);
  return quoted ? { literal: quoted[1]! } : undefined;
}

/** A function's inputs, by count: those it needs and all it takes. */
export function inputCount(fn: LibraryFunction | undefined): { least: number; most: number } {
  const inputs = Object.values(fn?.inputs ?? {});
  return { least: inputs.filter((p) => !p.optional).length, most: inputs.length };
}

/** A placeholder input of a prototype's type. */
function placeholder(type: string | undefined): Input {
  if (type === 'boolean') return { constant: 'true' };
  if (type === 'symbol') return { literal: '' };
  return { literal: 0 };
}

/** The inputs of an act after its function becomes `fn`: as many as it needs, the old ones first. */
export function inputsFor(fn: LibraryFunction | undefined, inputs: readonly Input[]): Input[] {
  const prototypes = Object.values(fn?.inputs ?? {});
  const { least, most } = inputCount(fn);
  const kept = inputs.slice(0, most);
  for (let i = kept.length; i < least; i++) kept.push(placeholder(prototypes[i]?.type));
  return kept;
}

// ───────────────────────────── Types ─────────────────────────────

/**
 * The type of a value, as the checker works it out: an attribute type,
 * `numeric` or `generic` as for prototypes, `vector`, or `state:<attribute>`
 * for the options of a state. Unknown is `generic`, which fits anything.
 */
export type ValueType = string;

const isNumeric = (type: ValueType) => type === 'integer' || type === 'real' || type === 'numeric';

/** Whether a value of one type fits where another is expected (the checker's rule, less vectors' items). */
export function fits(value: ValueType, expected: ValueType): boolean {
  if (value === 'generic' || expected === 'generic' || expected === 'element') return true;
  if (value === 'element') return true;
  switch (expected) {
    case 'numeric':
    case 'real':
      return isNumeric(value);
    case 'integer':
      return value === 'integer' || value === 'numeric';
    default:
      return value === expected;
  }
}

/** The type of an attribute's values. */
function attributeType(outline: ModelOutline, ref: string): ValueType {
  const decl = outline.attributes.get(ref)?.decl;
  if (!decl) return 'generic';
  if (decl.type === 'state') return `state:${ref}`;
  if (decl.size !== undefined) return 'vector';
  return decl.type;
}

/** The type of a value an act's field holds. */
export function typeOfValue(
  outline: ModelOutline,
  owner: ActOwner,
  value: unknown,
  seen: ReadonlySet<string> = new Set(),
): ValueType {
  if (typeof value !== 'object' || value === null) return 'generic';
  const v = value as Record<string, unknown>;
  if (typeof v['attribute'] === 'string') return attributeType(outline, v['attribute']);
  if (typeof v['option'] === 'string')
    return `state:${v['option'].slice(0, v['option'].lastIndexOf('.'))}`;
  if (typeof v['constant'] === 'string')
    return outline.constants.get(v['constant'])?.type ?? 'generic';
  if ('literal' in v) {
    const literal = v['literal'];
    if (typeof literal === 'boolean') return 'boolean';
    if (typeof literal === 'number') return Number.isInteger(literal) ? 'numeric' : 'real';
    return 'symbol';
  }
  if (Array.isArray(v['multiValue'])) return 'vector';
  if (typeof v['evaluate'] === 'string' && !seen.has(v['evaluate'])) {
    const act = owner.graph.nodes.get(v['evaluate'])?.act;
    if (act?.kind !== 'evaluate') return 'generic';
    const named = outline.functions.get(act.function);
    const firstInput = act.inputs?.[0];
    const firstType =
      firstInput === undefined
        ? undefined
        : typeOfValue(outline, owner, firstInput, new Set([...seen, v['evaluate'] as string]));
    const fn =
      named?.ofVector !== undefined && firstType === 'vector'
        ? named.ofVector
        : named?.ofVector2D !== undefined && firstType === 'vector2D'
          ? named.ofVector2D
          : named;
    const output = fn?.output?.type ?? 'generic';
    if (output !== 'numeric' && output !== 'generic' && output !== 'same') return output;
    const types = (act.inputs ?? []).map((input) =>
      typeOfValue(outline, owner, input, new Set([...seen, v['evaluate'] as string])),
    );
    if (output === 'same') return types[0] ?? 'generic';
    // As the checker combines an operator's inputs.
    const first = types[0];
    if (first?.startsWith('state:') && types.every((t) => t === first)) return first;
    if (types.includes('vector2D'))
      return types.every((t) => t === 'vector2D') ? 'vector2D' : 'generic';
    if (output === 'generic') return 'generic';
    if (types.includes('real')) return 'real';
    if (types.length > 0 && types.every((t) => t === 'integer')) return 'integer';
    return 'numeric';
  }
  return 'generic';
}

/**
 * The types a field of an act takes, from what the act already holds: an
 * input's prototype, or, where that takes any value, the type of the first
 * input (`Status == …` takes an option of Status); a set's value the
 * attribute's type. The first input of an aggregate that has a meaning for a
 * vector (`sum`) takes either. Undefined where anything goes.
 */
function expectedTypes(
  outline: ModelOutline,
  owner: ActOwner,
  act: Record<string, unknown>,
  slot: Slot,
): readonly ValueType[] | undefined {
  // A set's parameter and a derive's value are of its attribute's type.
  if (
    (slot.field === 'parameter' || (slot.field === 'value' && act['kind'] === 'derive')) &&
    typeof act['attribute'] === 'string'
  )
    return [attributeType(outline, act['attribute'])];
  if (slot.field === 'agentCount' || slot.field === 'heading' || slot.field === 'distance')
    return ['numeric'];
  if (slot.field !== 'inputs' || slot.index === undefined) return undefined;
  const named = outline.functions.get(act['function'] as string);
  const first = (act['inputs'] as unknown[] | undefined)?.[0];
  // A function given a 2D vector first is its meaning for one (`add` of two 2D vectors).
  const fn =
    named?.ofVector2D !== undefined &&
    first !== undefined &&
    typeOfValue(outline, owner, first) === 'vector2D'
      ? named.ofVector2D
      : named;
  const prototypes = Object.values(fn?.inputs ?? {});
  const own = prototypes[slot.index]?.type;
  if (own !== undefined && own !== 'generic' && own !== 'same') {
    const others =
      slot.index === 0
        ? [named?.ofVector, named?.ofVector2D].flatMap((meaning) => {
            const type = Object.values(meaning?.inputs ?? {})[0]?.type;
            return type === undefined || type === own ? [] : [type];
          })
        : [];
    return [own, ...others];
  }
  if (slot.index === 0) return undefined;
  const type = first === undefined ? 'generic' : typeOfValue(outline, owner, first);
  return type === 'generic' ? undefined : [type];
}

/** Whether a type fits one of the types a field takes (any, if undefined). */
const fitsOne = (type: ValueType, expected: readonly ValueType[] | undefined) =>
  expected === undefined || expected.some((one) => fits(type, one));

/** Whether a value fits a field of an act, by the type the field takes. */
export function fitsField(
  outline: ModelOutline,
  owner: ActOwner,
  node: FlowNode,
  slot: Slot,
  value: unknown,
): boolean {
  const expected = expectedTypes(
    outline,
    owner,
    node.act as unknown as Record<string, unknown>,
    slot,
  );
  return fitsOne(typeOfValue(outline, owner, value), expected);
}

/** Whether a function takes the act's first input as it is: one that takes no input would drop it. */
function takesFirst(
  outline: ModelOutline,
  owner: ActOwner,
  fn: LibraryFunction,
  first: unknown,
): boolean {
  if (first === undefined) return true;
  const prototype = Object.values(fn.inputs ?? {})[0];
  if (prototype === undefined) return false;
  const type = typeOfValue(outline, owner, first);
  return [fn, fn.ofVector, fn.ofVector2D].some((meaning) => {
    const input = Object.values(meaning?.inputs ?? {})[0];
    return input !== undefined && fits(type, input.type);
  });
}

/** The values offered for a field of an act. */
export function choicesFor(
  outline: ModelOutline,
  owner: ActOwner,
  node: FlowNode,
  slot: Slot,
  evaluates: readonly EvaluateChoice[],
): Choice[] {
  const act = node.act as unknown as Record<string, unknown>;
  const now =
    slot.index === undefined
      ? act[slot.field]
      : (act[slot.field] as unknown[] | undefined)?.[slot.index];
  const choices: Choice[] = [];
  // A value is offered only where it fits what the act already holds.
  const expected = slot.role === 'value' ? expectedTypes(outline, owner, act, slot) : undefined;
  const offer = (group: string, label: string, value: unknown, hint?: string) => {
    if (!fitsOne(typeOfValue(outline, owner, value), expected)) return;
    choices.push({ group, label, value, hint, current: same(value, now) });
  };
  const ownSelection =
    node.role === 'root'
      ? node
      : owner.graph.nodes.get((act['selected'] as string | undefined) ?? '');
  const upstream = selectionsUpstream(node);
  const selectionLabel = (n: FlowNode) =>
    n.role === 'root'
      ? (outline.agents.get(owner.agent)?.label ?? owner.agent)
      : (n.act.label ?? n.id);
  const attributesOf = (agent: string | undefined) =>
    [...outline.attributes.values()].filter(
      (info) => info.ownerKind !== 'space' && info.ownerPath === agent,
    );
  const parameters = () =>
    [...outline.attributes.values()].filter(
      (info) => info.ownerKind === 'scape' && info.ownerPath !== owner.agent,
    );

  switch (slot.role) {
    case 'attribute': {
      const from = node.role === 'root' ? node : ownSelection;
      for (const info of attributesOf(agentOfSelection(owner, from)))
        offer(from ? selectionLabel(from) : 'Attributes', info.label, info.ref);
      for (const info of parameters()) offer('Parameters', info.label, info.ref);
      break;
    }
    case 'value': {
      // The options of the state the field takes, else of the states the act names.
      const states = new Set<string>();
      for (const type of expected ?? [])
        if (type.startsWith('state:')) states.add(type.slice('state:'.length));
      const named = JSON.stringify(act).match(/"(?:attribute|option)":"([^"]+)"/g) ?? [];
      for (const match of named) {
        const ref = match.slice(match.indexOf(':') + 2, -1);
        for (const candidate of [ref, ref.slice(0, ref.lastIndexOf('.'))])
          if (outline.attributes.get(candidate)?.decl.type === 'state') states.add(candidate);
      }
      for (const ref of states) {
        const decl = outline.attributes.get(ref)!.decl;
        if (decl.type !== 'state') continue;
        for (const [id, option] of Object.entries(decl.options))
          offer(outline.attributes.get(ref)!.label, option.label ?? id, { option: `${ref}.${id}` });
      }
      const selections = [ownSelection, ...upstream.filter((n) => n !== ownSelection)].filter(
        (n): n is FlowNode => n !== undefined,
      );
      for (const selection of selections) {
        const own = selection === ownSelection;
        for (const info of attributesOf(agentOfSelection(owner, selection)))
          offer(
            selectionLabel(selection),
            info.label,
            own ? { attribute: info.ref } : { attribute: info.ref, selected: selection.id },
          );
      }
      for (const info of parameters()) offer('Parameters', info.label, { attribute: info.ref });
      for (const evaluate of evaluates)
        if (evaluate.node !== node)
          offer('Evaluates', evaluate.text, { evaluate: evaluate.node.id });
      for (const [id, constant] of outline.constants)
        offer('Constants', constant.label ?? id, { constant: id });
      break;
    }
    case 'function': {
      // A query's function is a condition; any function takes the first input as it is.
      const logical = node.act.kind === 'query';
      const first = (act['inputs'] as unknown[] | undefined)?.[0];
      const all = [...outline.functions].filter(
        ([id, fn]) =>
          id === now ||
          ((!logical || fn.output?.type === 'boolean') && takesFirst(outline, owner, fn, first)),
      );
      // Under their library groups (Logical Operators, Math, 2D Vectors…), in the library's order.
      for (const [id, fn] of all) {
        const group = outline.functionGroups.get(id) ?? 'Functions';
        const types = Object.values(fn.inputs ?? {}).map((input) => input.type);
        const hint = fn.symbol ?? (types.length > 0 ? types.join(', ') : undefined);
        offer(group, fn.label ?? id, id, hint);
      }
      break;
    }
    case 'agent':
      for (const [path, agent] of outline.agents)
        if (path !== '') offer('Agents', agent.label, path);
      break;
    case 'space':
      for (const [path, space] of outline.spaces) offer('Spaces', space.label, path);
      break;
    case 'selection':
      for (const selection of upstream)
        // An act's own selection may be the acting agent; what it names elsewhere is a select or create.
        if (selection.role !== 'root' || slot.field === 'selected')
          offer('Selections', selectionLabel(selection), selection.id);
      break;
    // The values that need no other value; one that does is kept while it is the act's.
    case 'cardinality': {
      const hint = (kind: keyof typeof CARDINALITY_TITLES) => afterDot(CARDINALITY_TITLES[kind]);
      for (const cardinality of ['one', 'all'] as const)
        choices.push({
          group: 'Cardinality',
          label: cardinality,
          value: cardinality,
          hint: hint(cardinality),
          current: same(cardinality, now),
        });
      if (typeof now === 'object' && now !== null) {
        const kind = Object.keys(now)[0] as 'draw' | 'sample';
        choices.push({
          group: 'Cardinality',
          label: kind,
          value: now,
          hint: hint(kind),
          current: true,
        });
      }
      break;
    }
    case 'by': {
      // No `by` takes one at random.
      choices.push({
        group: 'By',
        label: 'at random',
        value: null,
        hint: afterDot(BY_TITLES.random),
        current: now === undefined,
      });
      choices.push({
        group: 'By',
        label: 'nearest',
        value: 'nearest',
        hint: afterDot(BY_TITLES.nearest),
        current: now === 'nearest',
      });
      if (typeof now === 'object' && now !== null) {
        const kind = Object.keys(now)[0] as 'minimize' | 'maximize';
        choices.push({
          group: 'By',
          label: kind,
          value: now,
          hint: afterDot(BY_TITLES[kind]),
          current: true,
        });
      }
      break;
    }
    case 'label':
      break;
  }
  return choices;
}
