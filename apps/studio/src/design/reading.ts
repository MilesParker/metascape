// SPDX-License-Identifier: EPL-2.0
//
// How an act reads in the graph: its fields in reading order, as code would
// put them (`Status ← Exposed`, `Transmission Draw < Contact Transmission
// Probability`), each naming the element it refers to.
import type { FlowNode, Input, Value } from '@metascape/spec';
import {
  actKey,
  agentKey,
  attrKey,
  fnKey,
  spaceKey,
  type ActOwner,
  type ElementKey,
  type ModelOutline,
} from './outline';

/** What a field holds, which decides how it is marked. */
export type FieldType =
  | 'agent'
  | 'space'
  | 'attribute'
  | 'option'
  | 'evaluate'
  | 'constant'
  | 'literal'
  | 'function'
  | 'selection'
  | 'act';

export type Token =
  | {
      readonly kind: 'field';
      readonly type: FieldType;
      readonly text: string;
      /** What the field names, for selection and highlighting. */
      readonly element: ElementKey | undefined;
      /**
       * The selection the field reads from (an attribute), or names (a
       * selection), by act path: what colours it.
       */
      readonly selection: string | undefined;
      /** Whose attribute it reads, when not the act's own selection's. */
      readonly of: string | undefined;
      readonly title: string;
    }
  | { readonly kind: 'symbol'; readonly text: string; readonly title?: string }
  | { readonly kind: 'word'; readonly text: string }
  /** Ends a line. */
  | { readonly kind: 'break'; readonly text: '' }
  | { readonly kind: 'title'; readonly text: string };

export interface Reading {
  /** The act's kind, as the block shows it. */
  readonly kind: string;
  /** The selection the act works within, by act path (for a root act, itself). */
  readonly selection: string;
  readonly tokens: readonly Token[];
  /** The act's label, where it says more than its fields. */
  readonly note: string | undefined;
  /** Every element the act refers to. */
  readonly refs: readonly ElementKey[];
}

const KIND_WORDS: Readonly<Record<string, string>> = {
  buildGrid: 'build grid',
  buildSpace: 'build space',
  buildNetwork: 'build network',
  buildGeography: 'build geography',
};

const STOP = new Set([
  'a',
  'an',
  'the',
  'to',
  'of',
  'in',
  'on',
  'at',
  'is',
  'and',
  'or',
  'not',
  'for',
  'by',
  'from',
  'with',
  'copy',
  'query',
  'set',
  'select',
  'evaluate',
  'value',
  'status',
  'act',
  'rule',
  'all',
  'any',
  'none',
  'new',
  'get',
  'it',
  'as',
  'than',
  'be',
]);

/** Lower-case words of a name: `infectionDraw`, `Infection Draw` and `infection_draw` alike. */
export function wordsOf(text: string): string[] {
  return text
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word !== '');
}

const stem = (word: string): string => word.replace(/(ies|es|s|ed|ing)$/, '');

/** The label, if it has words the fields do not already say. */
function noteFor(
  label: string | undefined,
  tokens: readonly Token[],
  kind: string,
): string | undefined {
  if (!label) return undefined;
  const said = new Set([kind, ...tokens.map((token) => token.text)].flatMap(wordsOf).map(stem));
  const extra = wordsOf(label).filter((word) => !STOP.has(word) && !said.has(stem(word)));
  return extra.length > 0 ? label : undefined;
}

/** Reads the acts of one owner. */
export class ActReader {
  constructor(
    readonly outline: ModelOutline,
    readonly owner: ActOwner,
  ) {}

  #node(path: string): FlowNode | undefined {
    return this.owner.graph.nodes.get(path);
  }

  /** The label of an act of this owner. */
  label(path: string): string {
    const act = this.#node(path)?.act;
    return act?.label ?? path;
  }

  #field(
    type: FieldType,
    text: string,
    element: ElementKey | undefined,
    title: string,
    selection?: string,
    of?: string,
  ): Token {
    return { kind: 'field', type, text, element, selection, of, title };
  }

  #agent(path: string): Token {
    const label = this.outline.agents.get(path)?.label ?? path;
    return this.#field('agent', label, agentKey(path), `Agent · ${label}`);
  }

  #space(path: string): Token {
    const label = this.outline.spaces.get(path)?.label ?? path;
    return this.#field('space', label, spaceKey(path), `Space · ${label}`);
  }

  #actRef(type: 'selection' | 'act' | 'evaluate', path: string, what: string): Token {
    return this.#field(
      type,
      this.label(path),
      actKey(this.owner.key, path),
      `${what} · ${this.label(path)}`,
      type === 'selection' ? path : undefined,
    );
  }

  /**
   * The selection an attribute is read from: the one the value names, else
   * the act's own. A set's parameter that names none is read from the agent
   * the flow runs for when that agent holds the attribute, as the
   * interpreter reads it.
   */
  #readFrom(
    value: Extract<Value, { attribute: string }>,
    selected: string,
    root: string,
    isSetParameter: boolean,
  ): string {
    if (value.selected !== undefined) return value.selected;
    const attribute = this.outline.attributes.get(value.attribute);
    if (
      isSetParameter &&
      attribute?.ownerKind === 'agent' &&
      attribute.ownerPath === this.owner.agent
    ) {
      return root;
    }
    return selected;
  }

  #value(value: Input, selected: string, root: string, isSetParameter = false): Token[] {
    if ('multiValue' in value) {
      return [
        { kind: 'symbol', text: '[' },
        ...value.multiValue.flatMap((ref, i) => [
          ...(i > 0 ? [{ kind: 'symbol', text: ',' } as const] : []),
          ...this.#value({ attribute: ref }, selected, root),
        ]),
        { kind: 'symbol', text: ']' },
      ];
    }
    if ('attribute' in value) {
      const info = this.outline.attributes.get(value.attribute);
      const label = info?.label ?? value.attribute;
      if (info && info.ownerKind !== 'agent') {
        return [this.#field('attribute', label, attrKey(value.attribute), `Attribute · ${label}`)];
      }
      const from = this.#readFrom(value, selected, root, isSetParameter);
      const fromLabel = this.label(from);
      return [
        this.#field(
          'attribute',
          label,
          attrKey(value.attribute),
          `Attribute · ${label} of ${fromLabel}`,
          from,
          from === selected ? undefined : fromLabel,
        ),
      ];
    }
    if ('option' in value) {
      const attribute = value.option.slice(0, value.option.lastIndexOf('.'));
      const label = this.outline.optionLabel(value.option);
      return [this.#field('option', label, attrKey(attribute), `Option · ${label}`)];
    }
    if ('evaluate' in value) {
      const node = this.#node(value.evaluate);
      const expression = node ? this.#expressionText(node) : '';
      const token = this.#actRef('evaluate', value.evaluate, 'Evaluate');
      return [
        { ...token, title: `Evaluate · ${this.label(value.evaluate)} = ${expression}` } as Token,
      ];
    }
    if ('constant' in value) {
      const constant = this.outline.constants.get(value.constant);
      const label = constant?.label ?? value.constant;
      return [this.#field('constant', label, undefined, `Constant · ${label}`)];
    }
    const text = typeof value.literal === 'string' ? `"${value.literal}"` : String(value.literal);
    return [this.#field('literal', text, undefined, `Value · ${text}`)];
  }

  /** A function applied to its inputs: infix for an operator, else its name and arguments. */
  #call(fnId: string, inputs: readonly Input[], selected: string, root: string): Token[] {
    const fn = this.outline.functions.get(fnId);
    const label = fn?.label ?? fnId;
    const symbol =
      fn && (fn.kind === 'operator' || fn.kind === 'logicalOperator') ? fn.symbol : undefined;
    const args = inputs.map((input) => this.#value(input, selected, root));
    const fnTitle = `Function · ${label}`;
    if (symbol !== undefined && args.length === 2) {
      return [...args[0]!, { kind: 'symbol', text: symbol, title: fnTitle }, ...args[1]!];
    }
    if (symbol !== undefined && args.length === 1) {
      return [{ kind: 'symbol', text: symbol, title: fnTitle }, ...args[0]!];
    }
    const name = this.#field('function', label, fnKey(fnId), fnTitle);
    if (args.length === 0) return [name];
    return [
      name,
      { kind: 'symbol', text: '(' },
      ...args.flatMap((arg, i) => [
        ...(i > 0 ? [{ kind: 'symbol', text: ',' } as const] : []),
        ...arg,
      ]),
      { kind: 'symbol', text: ')' },
    ];
  }

  #expressionText(node: FlowNode): string {
    const act = node.act;
    if (act.kind !== 'evaluate' && act.kind !== 'query') return '';
    return this.#call(act.function, act.inputs ?? [], act.selected, '')
      .map((token) => token.text)
      .join(' ')
      .replace(/ ([,)\]])/g, '$1')
      .replace(/([([]) /g, '$1');
  }

  /** How an act of this owner reads, within the flow of the root act `root`. */
  read(node: FlowNode, root: string): Reading {
    const act = node.act;
    const tokens: Token[] = [];
    const word = (text: string) => tokens.push({ kind: 'word', text });
    const push = (...more: Token[]) => tokens.push(...more);
    const selected = 'selected' in act && act.selected !== undefined ? act.selected : root;
    let note: string | undefined;
    let noteChecked = true;
    switch (act.kind) {
      case 'rule':
      case 'build':
      case 'initialize':
      case 'perform':
      case 'schedule':
      case 'watch':
      case 'derive':
      case 'diffuse':
        noteChecked = false;
        tokens.push({ kind: 'title', text: act.label ?? node.id });
        if (act.kind === 'watch' || act.kind === 'derive')
          push(...this.#value({ attribute: act.attribute }, node.id, node.id));
        if (act.kind === 'diffuse') {
          push(...this.#value({ attribute: act.diffused }, node.id, node.id));
          if (act.diffusionRate) {
            word('rate');
            push(...this.#value({ attribute: act.diffusionRate }, node.id, node.id));
          }
          if (act.evaporationRate) {
            word('evaporation');
            push(...this.#value({ attribute: act.evaporationRate }, node.id, node.id));
          }
        }
        if (act.space) {
          word('in');
          push(this.#space(act.space));
        }
        if (act.kind === 'schedule') {
          if (act.start !== undefined) word(`from ${act.start}`);
          if (act.interval !== undefined) word(`every ${act.interval}`);
          if (act.priority !== undefined) word(`priority ${act.priority}`);
          if (act.pick !== undefined) word(`pick ${act.pick}`);
        }
        break;
      case 'select':
        noteChecked = false;
        if (act.agent) push(this.#agent(act.agent));
        else word('location');
        if (act.space) {
          word('in');
          push(this.#space(act.space));
        }
        break;
      case 'create':
      case 'load':
        if (act.agentCount) push(...this.#value(act.agentCount, selected, root));
        push(this.#agent(act.agent));
        if (act.space) {
          word('in');
          push(this.#space(act.space));
        }
        if (act.kind === 'load') word(`from ${act.sourceURL}`);
        break;
      case 'query':
        push(...this.#call(act.function, act.inputs ?? [], selected, root));
        break;
      case 'evaluate':
        noteChecked = false;
        push(
          { ...this.#actRef('evaluate', node.id, 'Evaluate'), selection: undefined } as Token,
          { kind: 'symbol', text: '=' },
          { kind: 'break', text: '' },
          ...this.#call(act.function, act.inputs ?? [], selected, root),
        );
        break;
      case 'all':
      case 'any':
      case 'none':
        break;
      case 'set':
        push(
          ...this.#value({ attribute: act.attribute }, selected, root),
          { kind: 'symbol', text: '←' },
          ...this.#value(act.parameter, selected, root, true),
        );
        break;
      case 'move':
        if (act.destination !== undefined) {
          word('to');
          push(this.#actRef('selection', act.destination, 'Selection'));
        } else if (act.heading) {
          word('along');
          push(...this.#value(act.heading, selected, root));
        }
        if (act.distance) {
          word('by');
          push(...this.#value(act.distance, selected, root));
        }
        break;
      case 'connect':
      case 'replace':
        word(act.kind === 'connect' ? 'to' : 'with');
        push(this.#actRef('selection', act.destination, 'Selection'));
        word('in');
        push(this.#space(act.within));
        break;
      case 'disconnect':
        if (act.destination !== undefined) {
          word('from');
          push(this.#actRef('selection', act.destination, 'Selection'));
        }
        word('in');
        push(this.#space(act.within));
        break;
      case 'cause':
        push(this.#actRef('act', act.result, 'Act'));
        break;
      case 'method':
        word(act.provided ? 'code, provided' : 'code');
        break;
      case 'buildGrid':
      case 'buildSpace':
      case 'buildNetwork':
      case 'buildGeography':
        push(this.#space(act.space));
        if (act.agents && act.agents.length > 0) {
          word('of');
          for (const agent of act.agents) push(this.#agent(agent));
        }
        if ((act.kind === 'buildGrid' || act.kind === 'buildNetwork') && act.fillAgent) {
          word('filled with');
          push(this.#agent(act.fillAgent));
        }
        break;
      default:
        break;
    }
    const kind = KIND_WORDS[act.kind] ?? act.kind;
    if (noteChecked) note = noteFor(act.label, tokens, kind);
    const refs = new Set<ElementKey>();
    for (const token of tokens)
      if (token.kind === 'field' && token.element) refs.add(token.element);
    if (selected !== node.id) refs.add(actKey(this.owner.key, selected));
    if ((act.kind === 'query' || act.kind === 'evaluate') && act.function)
      refs.add(fnKey(act.function));
    return {
      kind,
      selection: node.id === root || !('selected' in act) ? root : selected,
      tokens,
      note,
      refs: [...refs],
    };
  }
}
