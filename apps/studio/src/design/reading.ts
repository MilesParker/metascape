// SPDX-License-Identifier: EPL-2.0
//
// How an act reads in the graph: its fields in reading order, as code would
// put them (`Status ← Exposed`, `Transmission Draw < Contact Transmission
// Probability`), each naming the element it refers to.
import {
  cardinalityOf,
  choiceOf,
  type CardinalityKind,
  type ChoiceKind,
  type FlowNode,
  type Input,
  type Value,
} from '@metascape/spec';
import {
  actKey,
  agentKey,
  attrKey,
  fnKey,
  labelOf,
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

/** What a field holds, which decides the values offered for it. */
export type SlotRole =
  | 'attribute'
  | 'value'
  | 'function'
  | 'agent'
  | 'space'
  | 'selection'
  | 'cardinality'
  | 'by'
  | 'label';

/** Where a field is in its act: the act's field (and the item of a list), and what fits there. */
export interface Slot {
  readonly field: string;
  readonly index?: number | undefined;
  readonly role: SlotRole;
}

const slot = (field: string, role: SlotRole, index?: number): Slot => ({ field, role, index });

/** What a select's `cardinality` says, as its field's tooltip. */
export const CARDINALITY_TITLES: Readonly<Record<CardinalityKind, string>> = {
  one: 'Cardinality · one agent of the set',
  all: 'Cardinality · every agent of the set',
  draw: 'Cardinality · a number of draws from the set, with replacement',
  sample: 'Cardinality · a number of different agents of the set',
};

/** What a select's `by` says, as its field's tooltip; `random` when it has none. */
export const BY_TITLES: Readonly<Record<ChoiceKind | 'random', string>> = {
  random: 'By · at random',
  nearest: 'By · the nearest agent of the set',
  minimize: 'By · the agent of the set with the least value',
  maximize: 'By · the agent of the set with the greatest value',
};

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
      /** Where in the act the field is, if it can be changed there. */
      readonly slot?: Slot | undefined;
    }
  | {
      readonly kind: 'symbol';
      readonly text: string;
      readonly title?: string;
      /** For an operator, its function's place in the act. */
      readonly slot?: Slot | undefined;
    }
  | { readonly kind: 'word'; readonly text: string }
  /** Ends a line. */
  | { readonly kind: 'break'; readonly text: '' }
  | { readonly kind: 'title'; readonly text: string; readonly slot?: Slot | undefined };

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

/** An act's kind as Studio shows it, in sentence case. */
export const kindWord = (kind: string): string => kind.charAt(0).toUpperCase() + kind.slice(1);

/** How deep a field shows the expressions of the unnamed evaluates in an expression. */
const NESTING = 2;

const SYMBOLS: Readonly<Record<string, string>> = {
  '!=': '≠',
  '<=': '≤',
  '>=': '≥',
};

/** An operator's symbol as Studio shows it: `!=`, `<=` and `>=` read ≠, ≤ and ≥. */
export const symbolText = (symbol: string): string => SYMBOLS[symbol] ?? symbol;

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

/** The tokens, as read only: none placed at a slot of the act. */
const fixed = (tokens: readonly Token[]): Token[] =>
  tokens.map((token) =>
    (token.kind === 'field' || token.kind === 'symbol') && token.slot !== undefined
      ? { ...token, slot: undefined }
      : token,
  );

/** The tokens, with the fields (and operators) among them placed at a slot of the act. */
const at = (where: Slot | undefined, tokens: readonly Token[]): Token[] =>
  where === undefined
    ? [...tokens]
    : tokens.map((token) =>
        token.kind === 'field' || (token.kind === 'symbol' && token.title !== undefined)
          ? { ...token, slot: where }
          : token,
      );

/** Reads the acts of one owner. */
export class ActReader {
  /** How deep in the expressions of unnamed evaluates the text being read is. */
  #nesting = 0;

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

  #value(
    value: Input,
    selected: string,
    root: string,
    isSetParameter = false,
    where?: Slot,
  ): Token[] {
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
    return at(where, this.#plainValue(value, selected, root, isSetParameter));
  }

  #plainValue(value: Value, selected: string, root: string, isSetParameter: boolean): Token[] {
    if ('attribute' in value) {
      const info = this.outline.attributes.get(value.attribute);
      const label = info?.label ?? value.attribute;
      if (info && info.ownerKind !== 'agent') {
        return [this.#field('attribute', label, attrKey(value.attribute), `Attribute · ${label}`)];
      }
      const from = this.#readFrom(value, selected, root, isSetParameter);
      // What a root act reads is of the agent it acts for.
      const fromLabel =
        this.#node(from)?.role === 'root'
          ? (this.outline.agents.get(this.owner.agent)?.label ?? this.label(from))
          : this.label(from);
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
      // An evaluate is named by its label; one without reads as what it works out.
      const node = this.#node(value.evaluate);
      const label = node?.act.label;
      const expression = node ? this.#expressionText(node) : value.evaluate;
      const token = this.#actRef('evaluate', value.evaluate, 'Evaluate');
      return [
        {
          ...token,
          text: label ?? expression,
          title: `Evaluate · ${label === undefined ? expression : `${label} = ${expression}`}`,
        } as Token,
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
    const symbol = fn?.symbol !== undefined ? symbolText(fn.symbol) : undefined;
    const args = inputs.map((input, i) =>
      this.#value(input, selected, root, false, slot('inputs', 'value', i)),
    );
    const fnTitle = `Function · ${label}`;
    const fnSlot = slot('function', 'function');
    if (symbol !== undefined && args.length === 2) {
      return [
        ...args[0]!,
        { kind: 'symbol', text: symbol, title: fnTitle, slot: fnSlot },
        ...args[1]!,
      ];
    }
    if (symbol !== undefined && args.length === 1) {
      return [{ kind: 'symbol', text: symbol, title: fnTitle, slot: fnSlot }, ...args[0]!];
    }
    const name = { ...this.#field('function', label, fnKey(fnId), fnTitle), slot: fnSlot };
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

  /**
   * What an evaluate or query works out, as text: its function applied to its
   * inputs, and for an aggregate the select it reduces.
   */
  #expressionText(node: FlowNode): string {
    const act = node.act;
    if (act.kind !== 'evaluate' && act.kind !== 'query') return '';
    if (this.#nesting >= NESTING) return '…';
    this.#nesting++;
    try {
      const text = this.#call(act.function, act.inputs ?? [], act.selected, '')
        .map((token) => token.text)
        .join(' ')
        .replace(/ ([,)\]])/g, '$1')
        .replace(/ \(/g, '(')
        .replace(/([([]) /g, '$1');
      return this.#reduces(act.function) ? `${text} of ${this.label(act.selected)}` : text;
    } finally {
      this.#nesting--;
    }
  }

  /** Whether a function, given its inputs, reduces a select: an aggregate. */
  #reduces(fnId: string): boolean {
    return this.outline.functions.get(fnId)?.aggregate === true;
  }

  /** How a field names an evaluate: its label, or, without one, what it works out. */
  evaluateText(node: FlowNode): string {
    return node.act.label ?? this.#expressionText(node);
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
    const attribute = (field: string, ref: string, from: string): Token[] =>
      this.#value({ attribute: ref }, from, from, false, slot(field, 'attribute'));
    const value = (field: string, input: Input, setParameter = false): Token[] =>
      this.#value(input, selected, root, setParameter, slot(field, 'value'));
    const space = (field: string, ref: string): Token[] =>
      at(slot(field, 'space'), [this.#space(ref)]);
    const agent = (field: string, ref: string): Token[] =>
      at(slot(field, 'agent'), [this.#agent(ref)]);
    const destination = (field: string, ref: string): Token[] =>
      at(slot(field, 'selection'), [this.#actRef('selection', ref, 'Selection')]);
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
        tokens.push({ kind: 'title', text: labelOf(act, node.id), slot: slot('label', 'label') });
        if (act.kind === 'watch' || act.kind === 'derive')
          push(...attribute('attribute', act.attribute, node.id));
        if (act.kind === 'diffuse') {
          push(...attribute('diffused', act.diffused, node.id));
          if (act.diffusionRate) {
            word('rate');
            push(...attribute('diffusionRate', act.diffusionRate, node.id));
          }
          if (act.evaporationRate) {
            word('evaporation');
            push(...attribute('evaporationRate', act.evaporationRate, node.id));
          }
        }
        if (act.space) {
          word('in');
          push(...space('space', act.space));
        }
        // A derive's value, worked out on the agent the attribute is of, on a line of its own.
        if (act.kind === 'derive')
          push(
            { kind: 'break', text: '' },
            { kind: 'symbol', text: '=' },
            ...value('value', act.value),
          );
        if (act.kind === 'schedule') {
          if (act.start !== undefined) word(`from ${act.start}`);
          if (act.interval !== undefined) word(`every ${act.interval}`);
          if (act.priority !== undefined) word(`priority ${act.priority}`);
          if (act.pick !== undefined) word(`pick ${act.pick}`);
        }
        break;
      case 'select': {
        noteChecked = false;
        // A select is named in its block, in its colour.
        note = labelOf(act, node.id);
        // How many of the set flow on, and with one which, first: "one at random Individual in City".
        const option = (text: string, title: string): Token => ({
          kind: 'field',
          type: 'option',
          text,
          element: undefined,
          selection: undefined,
          of: undefined,
          title,
        });
        // How many draws or samples, and the value the choice ranks by, follow their kinds.
        const { kind: cardinality, count } = cardinalityOf(act.cardinality ?? 'one');
        push(
          ...at(slot('cardinality', 'cardinality'), [
            option(cardinality, CARDINALITY_TITLES[cardinality]),
          ]),
        );
        if (count !== undefined)
          push({ kind: 'symbol', text: '(' }, ...fixed(this.#value(count, selected, root)), {
            kind: 'symbol',
            text: ')',
          });
        if (cardinality === 'one') {
          const by = choiceOf(act.by);
          push(
            ...at(slot('by', 'by'), [
              option(by.kind ?? 'at random', BY_TITLES[by.kind ?? 'random']),
            ]),
          );
          // Worked out on each agent of the set.
          if (by.value !== undefined)
            push({ kind: 'symbol', text: '(' }, ...fixed(this.#value(by.value, node.id, root)), {
              kind: 'symbol',
              text: ')',
            });
        }
        if (act.agent) push(...agent('agent', act.agent));
        else word('location');
        if (act.space) {
          word('in');
          push(...space('space', act.space));
        }
        // Each term of its `where` on a line of its own, tested on each agent of the set, in order.
        (act.where ?? []).forEach((term, i) => {
          push({ kind: 'break', text: '' });
          word(i === 0 ? 'where' : 'and');
          push(...fixed(this.#call(term.function, term.inputs ?? [], node.id, root)));
        });
        if (act.else !== undefined && act.else.length > 0) {
          push({ kind: 'break', text: '' });
          word('else');
          act.else.forEach((id, i) => {
            if (i > 0) push({ kind: 'symbol', text: ',' });
            push(this.#actRef('act', id, 'Else'));
          });
        }
        break;
      }
      case 'create':
      case 'load':
        // What it makes is a selection: named in its block, in its colour.
        noteChecked = false;
        note = labelOf(act, node.id);
        if (act.agentCount) push(...value('agentCount', act.agentCount));
        push(...agent('agent', act.agent));
        if (act.space) {
          word('in');
          push(...space('space', act.space));
        }
        if (act.kind === 'load') word(`from ${act.sourceURL}`);
        break;
      case 'query':
        push(...this.#call(act.function, act.inputs ?? [], selected, root));
        break;
      case 'evaluate':
        noteChecked = false;
        // What it works out; named by its label when it has one.
        if (act.label !== undefined)
          push(
            {
              ...this.#actRef('evaluate', node.id, 'Evaluate'),
              selection: undefined,
              slot: slot('label', 'label'),
            } as Token,
            { kind: 'symbol', text: '=' },
          );
        push(...this.#call(act.function, act.inputs ?? [], selected, root));
        break;
      case 'and':
      case 'or':
      case 'not':
        break;
      case 'set':
        push(
          ...this.#value(
            { attribute: act.attribute },
            selected,
            root,
            false,
            slot('attribute', 'attribute'),
          ),
          { kind: 'symbol', text: '←' },
          ...value('parameter', act.parameter, true),
        );
        break;
      case 'move':
        if (act.destination !== undefined) {
          word('to');
          push(...destination('destination', act.destination));
        } else if (act.heading) {
          word('along');
          push(...value('heading', act.heading));
        }
        if (act.distance) {
          word('by');
          push(...value('distance', act.distance));
        }
        break;
      case 'connect':
      case 'replace':
        word(act.kind === 'connect' ? 'to' : 'with');
        push(...destination('destination', act.destination));
        word('in');
        push(...space('within', act.within));
        break;
      case 'disconnect':
        if (act.destination !== undefined) {
          word('from');
          push(...destination('destination', act.destination));
        }
        word('in');
        push(...space('within', act.within));
        break;
      case 'cause':
        push(this.#actRef('act', act.result, 'Act'));
        break;
      case 'method':
        word('code');
        break;
      default:
        break;
    }
    const kind = kindWord(act.kind);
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
