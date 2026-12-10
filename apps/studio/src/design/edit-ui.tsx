// SPDX-License-Identifier: EPL-2.0
//
// The pieces Design edits with: a refused edit's reason where it was tried, a
// field's values to choose from, an act's label and description as text, and
// the acts that can be added after another.
import type { Edit, FlowNode, Input } from '@metascape/spec';
import { useNavigate, useParams, useSearch } from '@tanstack/react-router';
import { Command } from 'cmdk';
import { Check } from 'lucide-react';
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactElement,
  type RefObject,
} from 'react';
import { cn } from '../lib/cn';
import { create } from 'zustand';
import { renameInRun } from '../shell/ModelMenu';
import { Popover, PopoverAnchor, PopoverContent } from '../ui/primitives';
import {
  agentOfSelection,
  attributeType,
  choicesFor,
  fits,
  fitsField,
  type EvaluateChoice,
  inputsFor,
  literalOf,
  selectionsUpstream,
  typeOfValue,
} from './choices';
import type { ModelEditor, Outcome, Step } from './editor';
import type { ActOwner, AttributeInfo, ModelOutline } from './outline';
import { actPath, actsPath, agentPath, pathOfKey, placeOf } from './paths';
import { kindWord, symbolText, type Slot } from './reading';

/** A place on screen, from an element's bounding box. */
export type Spot = Readonly<{ x: number; y: number; w: number; h: number }>;
export const spotOf = (element: Element): Spot => {
  const box = element.getBoundingClientRect();
  return { x: box.left, y: box.top, w: box.width, h: box.height };
};

/** The editor of the model shown, if its draft resolves. */
export const EditorContext = createContext<ModelEditor | undefined>(undefined);
export const useEditor = (): ModelEditor | undefined => useContext(EditorContext);

// ───────────────────────────── Refusals ─────────────────────────────

interface RefusalState {
  readonly refusal: { readonly text: string; readonly at: Spot; readonly id: number } | undefined;
  show(text: string, at: Spot): void;
  clear(): void;
}

let refusals = 0;
const useRefusal = create<RefusalState>((set) => ({
  refusal: undefined,
  show: (text, at) => set({ refusal: { text, at, id: ++refusals } }),
  clear: () => set({ refusal: undefined }),
}));

/** Says why an edit was refused, at the place it was tried. */
export function refuse(reason: string, at: Spot): void {
  useRefusal.getState().show(reason, at);
}

/** Makes edits; a refusal is shown at `at`. Gives the outcome. */
export function attempt(
  editor: ModelEditor | undefined,
  at: Spot,
  ...edits: readonly Step[]
): Outcome {
  if (!editor) {
    const outcome = {
      ok: false,
      reason: 'The draft does not resolve: undo or discard it',
    } as const;
    refuse(outcome.reason, at);
    return outcome;
  }
  const outcome = editor.apply(...edits);
  if (!outcome.ok) refuse(outcome.reason, at);
  else useRefusal.getState().clear();
  return outcome;
}

const below = (path: string, ancestor: string) =>
  path === ancestor || path.startsWith(`${ancestor}.`);

/**
 * Renames an element's ID, and moves what Design shows (the graph open and the
 * item selected) to the new ID. A refusal is shown where it was tried.
 */
export function useRename(outline: ModelOutline): (path: string, to: string, at: Element) => void {
  const editor = useEditor();
  const navigate = useNavigate({ from: '/models/$modelId/design' });
  const search = useSearch({ from: '/models/$modelId/design' });
  const { modelId } = useParams({ from: '/models/$modelId/design' });
  return (path, to, at) => {
    if (!editor) {
      refuse('The draft does not resolve: undo or discard it', spotOf(at));
      return;
    }
    if (to.trim() === (path === '' ? editor.open.id : path.slice(path.lastIndexOf('.') + 1)))
      return;
    let element: unknown = editor.model;
    for (const key of path.split('.'))
      element =
        typeof element === 'object' && element !== null
          ? (element as Record<string, unknown>)[key]
          : undefined;
    const labelled =
      typeof element === 'object' &&
      element !== null &&
      'label' in element &&
      element.label !== undefined;
    const outcome = editor.rename(path, to);
    if (!outcome.ok) {
      refuse(outcome.reason, spotOf(at));
      return;
    }
    useRefusal.getState().clear();
    const renamed = outcome.path;
    if (path === '' || renamed === undefined) return;
    const follow = (at: string) => (below(at, path) ? `${renamed}${at.slice(path.length)}` : at);
    // Run's parameters are named by attribute, its rules by label, else ID.
    const rootAct = /^(?:agents\.[^.]+\.)*acts\.[^.]+$/.test(path);
    const unlabelled = rootAct && !labelled;
    renameInRun(modelId, {
      parameter: (ref) => {
        const dot = ref.lastIndexOf('.');
        const owner = dot < 0 ? '' : agentPath(ref.slice(0, dot));
        const at = follow(`${owner === '' ? '' : `${owner}.`}attributes.${ref.slice(dot + 1)}`);
        return at
          .split('.')
          .filter((_, i) => i % 2 === 1)
          .join('.');
      },
      rule: (name) =>
        unlabelled && name === path.slice(path.lastIndexOf('.') + 1) ? to.trim() : name,
    });
    const move = (key: string | undefined): string | undefined => {
      const at = key === undefined ? undefined : pathOfKey(outline, key);
      if (key === undefined || at === undefined || !below(at, path)) return key;
      return placeOf(`${renamed}${at.slice(path.length)}`).key;
    };
    const act = search.act === undefined ? undefined : move(`act:${search.act}`)?.slice(4);
    void navigate({
      search: { ...search, act, sel: move(search.sel) },
      replace: true,
      resetScroll: false,
    });
  };
}

/** The last refused edit's reason, under where it was tried, until the next click. */
export function RefusalNote(): ReactElement | null {
  const refusal = useRefusal((state) => state.refusal);
  const clear = useRefusal((state) => state.clear);
  useEffect(() => {
    if (!refusal) return;
    const timer = setTimeout(clear, 8000);
    const away = () => clear();
    addEventListener('pointerdown', away, { once: true, capture: true });
    return () => {
      clearTimeout(timer);
      removeEventListener('pointerdown', away, { capture: true });
    };
  }, [refusal, clear]);
  if (!refusal) return null;
  const { at } = refusal;
  return (
    <div
      role="alert"
      className="fixed z-50 max-w-[360px] rounded-md border border-danger/50 bg-surface px-2.5 py-1.5 text-small text-fg shadow-pop"
      style={{
        left: Math.max(8, Math.min(at.x, innerWidth - 368)),
        top: at.y + at.h + 6 > innerHeight - 60 ? at.y - 40 : at.y + at.h + 6,
      }}
    >
      {refusal.text}
    </div>
  );
}

// ───────────────────────────── Popovers ─────────────────────────────

/** An item; the one under the pointer or the keys, once they have moved, is filled. */
const ITEM =
  'flex cursor-default items-center gap-2 rounded-md px-2 py-1 text-ui text-fg data-[selected=true]:data-[moved=true]:bg-accent-soft';
/** The item that is the field's value now: filled from the start. */
const CURRENT_ITEM = 'bg-accent-soft/60';
/** A group: a rule above it, and its name small, in capitals, apart from the items. */
const GROUP =
  'border-t border-line pt-1 mt-1 first:mt-0 first:border-t-0 first:pt-0 [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:pt-1.5 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:text-[10px] [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:tracking-wider [&_[cmdk-group-heading]]:text-faint [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:select-none';
/** A list long enough to need a box to find in. */
const FIND_FROM = 30;

/**
 * Whether the pointer or the keys have moved in a list: until they have, the
 * first item is not filled as if chosen.
 */
function useMoved(): {
  moved: boolean;
  props: { onKeyDown: () => void; onPointerMove: () => void };
} {
  const [moved, setMoved] = useState(false);
  return {
    moved,
    props: { onKeyDown: () => setMoved(true), onPointerMove: () => setMoved(true) },
  };
}

/** Puts the current item of a list in sight, in its middle, as the list opens. */
function useCurrentInSight(list: RefObject<HTMLDivElement | null>): void {
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const element = list.current;
      const item = element?.querySelector<HTMLElement>('[data-current=true]');
      if (!element || !item) return;
      const top = item.getBoundingClientRect().top - element.getBoundingClientRect().top;
      element.scrollTop += top - element.clientHeight / 2 + item.offsetHeight / 2;
    });
    return () => cancelAnimationFrame(frame);
  }, [list]);
}

/** A popover at a place on screen. */
function At({
  spot,
  onClose,
  children,
  className,
}: {
  readonly spot: Spot;
  readonly onClose: () => void;
  readonly children: ReactElement;
  readonly className?: string;
}): ReactElement {
  return (
    <Popover open onOpenChange={(open) => !open && onClose()}>
      <PopoverAnchor asChild>
        <div
          className="pointer-events-none fixed"
          style={{ left: spot.x, top: spot.y, width: spot.w, height: spot.h }}
        />
      </PopoverAnchor>
      <PopoverContent align="start" sideOffset={4} className={className ?? 'w-[280px] p-0'}>
        {children}
      </PopoverContent>
    </Popover>
  );
}

/** What a field of an act being changed is: where it is and what is there. */
export interface FieldEdit {
  readonly owner: ActOwner;
  readonly node: FlowNode;
  readonly slot: Slot;
  readonly spot: Spot;
}

/** The edits that give an act's field a new value. */
function editsFor(
  outline: ModelOutline,
  owner: ActOwner,
  node: FlowNode,
  slot: Slot,
  value: unknown,
): Edit[] {
  const path = actPath(owner.key, node.id);
  const act = node.act as unknown as Record<string, unknown>;
  if (slot.role === 'function') {
    const fn = outline.functions.get(value as string);
    const inputs = (act['inputs'] as Input[] | undefined) ?? [];
    const next = inputsFor(fn, inputs);
    const edits: Edit[] = [{ kind: 'set', path: `${path}.function`, value }];
    if (JSON.stringify(next) !== JSON.stringify(inputs))
      edits.push(
        next.length > 0
          ? { kind: 'set', path: `${path}.inputs`, value: next }
          : { kind: 'remove', path: `${path}.inputs` },
      );
    return edits;
  }
  if (slot.index !== undefined) {
    const list = [...((act[slot.field] as unknown[] | undefined) ?? [])];
    list[slot.index] = value;
    return [{ kind: 'set', path: `${path}.${slot.field}`, value: list }];
  }
  return [{ kind: 'set', path: `${path}.${slot.field}`, value }];
}

/** The values that fit a field, to choose one; for a value, what is typed is a literal. */
export function FieldPicker({
  edit,
  outline,
  evaluates,
  onClose,
}: {
  readonly edit: FieldEdit;
  readonly outline: ModelOutline;
  readonly evaluates: readonly EvaluateChoice[];
  readonly onClose: () => void;
}): ReactElement {
  const editor = useEditor();
  const { owner, node, slot, spot } = edit;
  const [search, setSearch] = useState('');
  const moved = useMoved();
  const root = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  useCurrentInSight(list);
  // With no box to type in, the list itself takes the keys.
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      if (!root.current?.querySelector('[cmdk-input]')) root.current?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, []);
  if (slot.role === 'label') return <ActText edit={edit} outline={outline} onClose={onClose} />;
  const choices = choicesFor(outline, owner, node, slot, evaluates);
  const groups = [...new Set(choices.map((choice) => choice.group))];
  const typed = slot.role === 'value' ? literalOf(search) : undefined;
  const literal = typed && fitsField(outline, owner, node, slot, typed) ? typed : undefined;
  const itemValue = (choice: (typeof choices)[number], i: number) =>
    `${choice.group} ${choice.label} ${choice.hint ?? ''} ${i}`;
  const currentIndex = choices.findIndex((choice) => choice.current);
  // A box to type a value in where one fits; otherwise to find in, only for a long list.
  const typable =
    slot.role === 'value' &&
    [0, 0.5, true, ''].some((value) => fitsField(outline, owner, node, slot, { literal: value }));
  const input = typable || choices.length > FIND_FROM;
  const choose = (value: unknown) => {
    onClose();
    attempt(editor, spot, ...editsFor(outline, owner, node, slot, value));
  };
  // A new evaluate for a value: a step just before the act in its flow. It starts from what the
  // field holds.
  const now =
    slot.index === undefined
      ? (node.act as unknown as Record<string, unknown>)[slot.field]
      : ((node.act as unknown as Record<string, unknown[] | undefined>)[slot.field] ?? [])[
          slot.index
        ];
  const addEvaluate = () => {
    onClose();
    attempt(editor, spot, {
      kind: 'addValue',
      acts: actsPath(owner.key),
      act: node.id,
      field: slot.field,
      index: slot.index,
      evaluate: {
        function: 'add',
        inputs: [
          now !== undefined && !('multiValue' in (now as object)) ? now : { literal: 0 },
          { literal: 0 },
        ],
      },
      inFlow: true,
    });
  };
  return (
    <At spot={spot} onClose={onClose}>
      <Command
        label="Values"
        loop
        ref={root}
        className="outline-none"
        {...(currentIndex >= 0 && {
          defaultValue: itemValue(choices[currentIndex]!, currentIndex),
        })}
        {...moved.props}
      >
        {input && (
          <Command.Input
            autoFocus
            value={search}
            onValueChange={setSearch}
            placeholder={typable ? 'Type a value' : 'Find'}
            className="h-9 w-full border-b border-line bg-transparent px-3 text-ui outline-none placeholder:text-faint"
          />
        )}
        <Command.List ref={list} className="max-h-[320px] overflow-auto p-1 scrollbar-thin">
          {literal && (
            <Command.Group heading="Value" className={GROUP} forceMount>
              <Command.Item
                forceMount
                value={`literal ${search}`}
                onSelect={() => choose(literal)}
                className={ITEM}
                data-moved
              >
                <span className="font-mono">
                  {typeof literal.literal === 'string'
                    ? `"${literal.literal}"`
                    : String(literal.literal)}
                </span>
              </Command.Item>
            </Command.Group>
          )}
          <Command.Empty className="px-3 py-4 text-center text-small text-muted">
            None
          </Command.Empty>
          {slot.role === 'value' && editor && (
            <Command.Group heading="New" className={GROUP}>
              <Command.Item
                value="new evaluate"
                onSelect={addEvaluate}
                className={ITEM}
                data-moved={moved.moved || search !== ''}
              >
                <span className="min-w-0 flex-1 truncate">Evaluate</span>
              </Command.Item>
            </Command.Group>
          )}
          {groups.map((group) => (
            <Command.Group key={group} heading={group} className={GROUP}>
              {choices.map((choice, i) =>
                choice.group !== group ? null : (
                  <Command.Item
                    key={i}
                    value={itemValue(choice, i)}
                    onSelect={() => choose(choice.value)}
                    className={cn(ITEM, choice.current && CURRENT_ITEM)}
                    data-moved={moved.moved || search !== ''}
                    data-current={choice.current}
                  >
                    <span className="min-w-0 flex-1 truncate">{choice.label}</span>
                    {choice.hint && (
                      <span className="shrink-0 font-mono text-small text-faint">
                        {symbolText(choice.hint)}
                      </span>
                    )}
                    {choice.current && <Check className="size-3.5 shrink-0 text-muted" />}
                  </Command.Item>
                ),
              )}
            </Command.Group>
          ))}
        </Command.List>
      </Command>
    </At>
  );
}

/** A text field that commits on Enter or when left, and puts back what was there on Escape. */
export function TextField({
  value,
  placeholder,
  onCommit,
  multiline,
  autoFocus,
  className,
  label,
  disabled,
}: {
  readonly value: string;
  readonly placeholder?: string;
  readonly onCommit: (value: string, element: Element) => void;
  readonly multiline?: boolean;
  readonly autoFocus?: boolean;
  readonly className?: string;
  readonly label: string;
  readonly disabled?: boolean;
}): ReactElement {
  const [text, setText] = useState(value);
  const [shown, setShown] = useState(value);
  if (shown !== value) {
    setShown(value);
    setText(value);
  }
  const commit = (element: Element) => {
    if (text !== value) onCommit(text, element);
  };
  const props = {
    'aria-label': label,
    value: text,
    placeholder,
    autoFocus,
    disabled,
    className:
      className ??
      'w-full rounded-md border border-line bg-surface px-2 py-1 text-ui text-fg placeholder:text-faint focus:border-accent focus:outline-none',
    onChange: (event: { target: { value: string } }) => setText(event.target.value),
    onBlur: (event: { currentTarget: Element }) => commit(event.currentTarget),
    onKeyDown: (event: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      if (event.key === 'Escape') {
        setText(value);
        event.currentTarget.blur();
        event.stopPropagation();
      } else if (event.key === 'Enter' && (!multiline || event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        commit(event.currentTarget);
        event.currentTarget.blur();
      }
    },
  };
  return multiline ? <textarea rows={3} {...props} /> : <input {...props} />;
}

/** The edit that sets a text field of an element, or takes it away when it is emptied. */
export function textEdit(
  path: string,
  field: string,
  text: string,
  had: boolean,
): Edit | undefined {
  const value = text.trim();
  const at = path === '' ? field : `${path}.${field}`;
  if (value === '') return had ? { kind: 'remove', path: at } : undefined;
  return { kind: 'set', path: at, value };
}

const ID_INPUT =
  'w-full rounded-md border border-line bg-surface px-2 py-1 font-mono text-small text-muted placeholder:text-faint focus:border-accent focus:text-fg focus:outline-none';

/** An act's label, description and ID, as text. */
export function ActText({
  edit,
  outline,
  onClose,
}: {
  readonly edit: Omit<FieldEdit, 'slot'>;
  readonly outline: ModelOutline;
  readonly onClose: () => void;
}): ReactElement {
  const editor = useEditor();
  const rename = useRename(outline);
  const { owner, node, spot } = edit;
  const path = actPath(owner.key, node.id);
  const id = node.id.slice(node.id.lastIndexOf('.') + 1);
  const commit = (field: 'label' | 'description', text: string, element: Element) => {
    const change = textEdit(path, field, text, node.act[field] !== undefined);
    if (change) attempt(editor, spotOf(element), change);
  };
  return (
    <At spot={spot} onClose={onClose} className="w-[300px] space-y-2 p-2">
      <div className="space-y-2">
        <TextField
          label="Label"
          placeholder="Label"
          autoFocus
          value={node.act.label ?? ''}
          onCommit={(text, element) => commit('label', text, element)}
        />
        <TextField
          label="Description"
          placeholder="Description"
          multiline
          value={node.act.description ?? ''}
          onCommit={(text, element) => commit('description', text, element)}
        />
        {editor?.renamable(path) && (
          <TextField
            label="ID"
            placeholder="ID"
            className={ID_INPUT}
            value={id}
            onCommit={(text, element) => {
              rename(path, text, element);
              onClose();
            }}
          />
        )}
      </div>
    </At>
  );
}

// ───────────────────────────── Adding acts ─────────────────────────────

/** The acts that can be added after another, in the order offered. */
const ADDABLE = [
  'query',
  'evaluate',
  'set',
  'select',
  'create',
  'and',
  'or',
  'not',
  'move',
  'die',
  'leave',
] as const;

/**
 * A new act of a kind, to follow `after`, with fields to start from; or why
 * there can be none. After an evaluate, the act uses it in its first value
 * field: a set's parameter (on an attribute it fits, if one does), a query's
 * or evaluate's first input. After an aggregate the flow is where it reached
 * the select the aggregate gathers, so the act is on that select's selection.
 */
function newAct(
  kind: (typeof ADDABLE)[number],
  outline: ModelOutline,
  owner: ActOwner,
  after: FlowNode,
): Record<string, unknown> | string {
  const selecting = after.role === 'root' || after.role === 'select' || after.role === 'create';
  const nodeOf = (id: string | undefined) => owner.graph.nodes.get(id ?? '');
  let selection = selecting ? after : nodeOf((after.act as { selected?: string }).selected);
  const evaluate = after.act.kind === 'evaluate' ? after.act : undefined;
  const gathering =
    evaluate !== undefined &&
    outline.functions.get(evaluate.function)?.aggregate === true &&
    selection?.role === 'select';
  if (gathering) selection = nodeOf((selection!.act as { selected?: string }).selected);
  const agent = agentOfSelection(owner, selection);
  const attributes = [...outline.attributes.values()].filter(
    (info) => info.ownerKind !== 'space' && info.ownerPath === agent,
  );
  const used = evaluate ? { evaluate: after.id } : undefined;
  const usedType = used ? typeOfValue(outline, owner, used) : undefined;
  const first =
    (usedType !== undefined
      ? attributes.find((info) => fits(usedType, attributeType(outline, info.ref)))
      : undefined) ?? attributes[0];
  const withSelection = (act: Record<string, unknown>) =>
    gathering && selection ? { ...act, selected: selection.id } : act;
  const made = madeAct(kind, outline, owner, after, selecting, attributes, first, used);
  return typeof made === 'string' ? made : withSelection(made);
}

function madeAct(
  kind: (typeof ADDABLE)[number],
  outline: ModelOutline,
  owner: ActOwner,
  after: FlowNode,
  selecting: boolean,
  attributes: readonly AttributeInfo[],
  first: AttributeInfo | undefined,
  used: Input | undefined,
): Record<string, unknown> | string {
  const valueFor = (info: typeof first): Input => {
    if (!info) return { literal: 0 };
    const decl = info.decl;
    if (decl.type === 'state') return { option: `${info.ref}.${Object.keys(decl.options)[0]}` };
    if (decl.type === 'boolean') return { constant: 'true' };
    if (decl.type === 'symbol') return { literal: '' };
    return { literal: 0 };
  };
  const someAgent = owner.agent !== '' ? owner.agent : [...outline.agents.keys()].find((p) => p);
  switch (kind) {
    case 'query':
      return {
        kind,
        function: 'equal',
        inputs: [used ?? (first ? { attribute: first.ref } : { literal: 0 }), valueFor(first)],
      };
    case 'evaluate': {
      const numeric = attributes.find(
        (info) => info.decl.type === 'integer' || info.decl.type === 'real',
      );
      return {
        kind,
        function: 'add',
        inputs: [used ?? (numeric ? { attribute: numeric.ref } : { literal: 0 }), { literal: 0 }],
      };
    }
    case 'set':
      if (!first) return 'The selection has no attributes to set';
      return { kind, attribute: first.ref, parameter: used ?? valueFor(first) };
    case 'select':
    case 'create':
      if (!someAgent) return 'The model has no agents';
      return kind === 'select'
        ? { kind, agent: someAgent }
        : { kind, agent: someAgent, agentCount: { literal: 1 } };
    case 'move': {
      const destination = [...selectionsUpstream(after), ...(selecting ? [after] : [])].find(
        (n) => n.role === 'select',
      );
      if (!destination) return 'A move goes to a selection: add a select first';
      return { kind, destination: destination.id };
    }
    default:
      return { kind };
  }
}

/** The kinds of act to add after an act, or between it and one of its targets. */
export function AddActMenu({
  owner,
  outline,
  after,
  before,
  spot,
  onAdded,
  onClose,
}: {
  readonly owner: ActOwner;
  readonly outline: ModelOutline;
  readonly after: FlowNode;
  readonly before?: FlowNode | undefined;
  readonly spot: Spot;
  readonly onAdded: (path: string) => void;
  readonly onClose: () => void;
}): ReactElement {
  const editor = useEditor();
  const moved = useMoved();
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const frame = requestAnimationFrame(() => root.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, []);
  const add = (kind: (typeof ADDABLE)[number]) => {
    onClose();
    const act = newAct(kind, outline, owner, after);
    if (typeof act === 'string') {
      refuse(act, spot);
      return;
    }
    const outcome = attempt(editor, spot, {
      kind: 'addAct',
      acts: actsPath(owner.key),
      after: after.id,
      before: before?.id,
      act,
    });
    if (outcome.ok && outcome.added) onAdded(outcome.added);
  };
  return (
    <At spot={spot} onClose={onClose} className="w-[180px] p-0">
      <Command label="Add an act" loop ref={root} className="outline-none" {...moved.props}>
        <Command.List className="max-h-[300px] overflow-auto p-1 scrollbar-thin">
          {ADDABLE.map((kind) => (
            <Command.Item
              key={kind}
              value={`${kindWord(kind)} ${kind}`}
              onSelect={() => add(kind)}
              className={ITEM}
              data-moved={moved.moved}
            >
              <span className="text-small">{kindWord(kind)}</span>
            </Command.Item>
          ))}
        </Command.List>
      </Command>
    </At>
  );
}
