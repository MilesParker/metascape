// SPDX-License-Identifier: EPL-2.0
//
// The values that fit a field of an act: attributes reachable from the act's
// selection, the options of a state, the rule's evaluates, functions by their
// inputs, constants and literals; agents, spaces and selections where those
// are named.
import type { FlowNode, Input, LibraryFunction, LiteralValue } from '@metascape/spec';
import type { ActOwner, ModelOutline } from './outline';
import type { Slot } from './reading';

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

const LOGICAL = new Set(['logicalOperator', 'genericLogical']);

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

/** The values offered for a field of an act. */
export function choicesFor(
  outline: ModelOutline,
  owner: ActOwner,
  node: FlowNode,
  slot: Slot,
  evaluates: readonly FlowNode[],
): Choice[] {
  const act = node.act as unknown as Record<string, unknown>;
  const now =
    slot.index === undefined
      ? act[slot.field]
      : (act[slot.field] as unknown[] | undefined)?.[slot.index];
  const choices: Choice[] = [];
  const offer = (group: string, label: string, value: unknown, hint?: string) =>
    choices.push({ group, label, value, hint, current: same(value, now) });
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
      // The options of the states the act names.
      const states = new Set<string>();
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
        if (evaluate !== node)
          offer('Evaluates', evaluate.act.label ?? evaluate.id, { evaluate: evaluate.id });
      for (const [id, constant] of outline.constants)
        offer('Constants', constant.label ?? id, { constant: id });
      break;
    }
    case 'function': {
      const logical = node.act.kind === 'query';
      const all = [...outline.functions].filter(([, fn]) => !logical || LOGICAL.has(fn.kind));
      const operators = all.filter(
        ([, fn]) => fn.kind === 'operator' || fn.kind === 'logicalOperator',
      );
      const others = all.filter(
        ([, fn]) => fn.kind !== 'operator' && fn.kind !== 'logicalOperator',
      );
      for (const [id, fn] of operators)
        offer('Operators', fn.label ?? id, id, 'symbol' in fn ? fn.symbol : undefined);
      for (const [id, fn] of others) {
        const types = Object.values(fn.inputs ?? {}).map((input) => input.type);
        offer('Functions', fn.label ?? id, id, types.length > 0 ? types.join(', ') : undefined);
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
    case 'label':
      break;
  }
  return choices;
}
