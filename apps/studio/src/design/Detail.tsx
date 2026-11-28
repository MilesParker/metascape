// SPDX-License-Identifier: EPL-2.0
//
// The detail view: the element selected, and where the structure is changed.
// For a scape or agent: its own fields, what it extends, its attributes (the
// root scape's are the parameters) with their type and default, its root acts
// in the model's order, and what it holds. A selected attribute's fields open
// under its row. Elements are added to a section and removed from their row;
// root acts are put in order by dragging them, or with Alt+↑ and Alt+↓. An
// act selected in the graph shows its owner, the rule it is in marked: its
// block is where it is edited. What the level takes from below is locked and
// marked with the level, which a click on it goes to.
import { PenLine, Plus, Undo2, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type DragEvent, type ReactElement } from 'react';
import { cn } from '../lib/cn';
import { attempt, refuse, spotOf, TextField, useEditor } from './edit-ui';
import { markText } from './editor';
import { useKindText } from './Hierarchy';
import { ItemSheet } from './ItemSheet';
import { LevelTag } from './LevelTag';
import {
  agentKey,
  parseActKey,
  spaceKey,
  type ElementKey,
  type ModelOutline,
  type OutlineItem,
} from './outline';
import { agentPath, pathOfKey, placeOf } from './paths';
import { newElement, RECORD_KINDS } from './structure';

/** The element the detail view shows for a selection: an attribute's owner, an act's owner, else itself. */
export function subjectOf(
  outline: ModelOutline,
  selection: ElementKey | undefined,
  shown: ElementKey | undefined,
): ElementKey {
  const ownerOfAct = (key: ElementKey | undefined): ElementKey | undefined => {
    const at = key ? parseActKey(key) : undefined;
    if (!at) return undefined;
    return at.owner.includes(':') ? `style:${at.owner}` : agentKey(at.owner);
  };
  if (selection?.startsWith('attr:')) {
    const info = outline.attributes.get(selection.slice(5));
    if (info)
      return info.ownerKind === 'space' ? spaceKey(info.ownerPath) : agentKey(info.ownerPath);
  }
  if (selection?.startsWith('act:')) return ownerOfAct(selection) ?? outline.root.key;
  if (selection && /^(agent|space|layer|style):/.test(selection) && outline.labels.has(selection))
    return selection;
  if (selection === outline.root.key) return selection;
  // A function, or nothing: the owner of the rule shown.
  return ownerOfAct(shown) ?? outline.root.key;
}

function findItem(item: OutlineItem, key: ElementKey): OutlineItem | undefined {
  if (item.key === key) return item;
  for (const group of item.children)
    for (const child of group.items) {
      const found = findItem(child, key);
      if (found) return found;
    }
  return undefined;
}

/** The agent path an element added to an item belongs to: an agent's, a style's agent's. */
function agentOfItem(key: ElementKey): string {
  if (key.startsWith('agent:')) return key.slice(6);
  if (key.startsWith('style:')) return key.slice(6, key.indexOf(':', 6));
  return '';
}

/** An attribute's default, as it reads: an option by its label. */
function defaultText(outline: ModelOutline, ref: string): string {
  const decl = outline.attributes.get(ref)?.decl;
  if (!decl) return '';
  if (decl.type === 'state') {
    const id = decl.defaultOption ?? Object.keys(decl.options)[0];
    return id === undefined ? '' : (decl.options[id]?.label ?? id);
  }
  if (decl.default === undefined) return '';
  return Array.isArray(decl.default) ? JSON.stringify(decl.default) : String(decl.default);
}

interface DetailProps {
  readonly outline: ModelOutline;
  readonly selection: ElementKey | undefined;
  readonly shown: ElementKey | undefined;
  readonly related: ReadonlySet<ElementKey>;
  readonly problems: ReadonlyMap<ElementKey, 'error' | 'warning'>;
  readonly onSelect: (key: ElementKey) => void;
  readonly onRemove: (key: ElementKey, element: Element) => void;
}

/** The one control of an element's row: remove it, override it, or remove its override. */
function LevelControl({
  outline,
  itemKey,
  label,
  onRemove,
}: {
  readonly outline: ModelOutline;
  readonly itemKey: ElementKey;
  readonly label: string;
  readonly onRemove: (key: ElementKey, element: Element) => void;
}): ReactElement | null {
  const editor = useEditor();
  const path = pathOfKey(outline, itemKey);
  if (!editor || path === undefined || itemKey === outline.root.key) return null;
  const button = (name: string, icon: ReactElement, run: (element: Element) => void) => (
    <button
      type="button"
      aria-label={`${name} ${label}`}
      title={name}
      className="grid size-5 shrink-0 place-items-center rounded text-faint hover:text-fg"
      onClick={(event) => {
        event.stopPropagation();
        run(event.currentTarget);
      }}
    >
      {icon}
    </button>
  );
  if (editor.overridden(path))
    return button('Remove override', <Undo2 className="size-3.5" />, (element) =>
      attempt(editor, spotOf(element), { kind: 'removeOverride', path }),
    );
  // Attributes, acts, styles, spaces and value layers are overridden whole.
  if (!itemKey.startsWith('agent:') && editor.locked(path))
    return button('Override', <PenLine className="size-3.5" />, (element) =>
      attempt(editor, spotOf(element), { kind: 'override', path }),
    );
  return button('Remove', <X className="size-3.5" />, (element) => onRemove(itemKey, element));
}

/** A row of a section: an attribute, a root act, or an element the subject holds. */
function Row({
  item,
  props,
  trailing,
  order,
  dragging,
  onDragging,
  onOrder,
}: {
  readonly item: OutlineItem;
  readonly props: DetailProps;
  readonly trailing: ReactElement;
  /** For a root act of an agent: its section, which dragging puts in a new order. */
  readonly order?: readonly OutlineItem[] | undefined;
  readonly dragging?: Dragging | undefined;
  readonly onDragging?: (dragging: Dragging | undefined) => void;
  readonly onOrder?: (order: readonly OutlineItem[], element: Element) => void;
}): ReactElement {
  const editor = useEditor();
  const { outline, selection, shown, related, problems, onSelect } = props;
  const selected = item.key === selection;
  const path = pathOfKey(outline, item.key);
  const mark = editor?.markOf(path);
  const severity = problems.get(item.key);
  const messages = editor?.problems.get(item.key) ?? [];
  const holdsChildren = !item.key.startsWith('attr:') && !item.key.startsWith('act:');
  const dropHere = dragging?.over === item.key && dragging.key !== item.key;

  const onDragOver = (event: DragEvent<HTMLDivElement>) => {
    if (!order || !dragging || !order.some((i) => i.key === dragging.key)) return;
    event.preventDefault();
    const box = event.currentTarget.getBoundingClientRect();
    const before = event.clientY < box.top + box.height / 2;
    if (dragging.over !== item.key || dragging.before !== before)
      onDragging?.({ ...dragging, over: item.key, before });
  };
  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    if (!order || !dragging || dragging.over === undefined) return;
    event.preventDefault();
    const keys = order.map((i) => i.key).filter((key) => key !== dragging.key);
    const at = keys.indexOf(dragging.over);
    keys.splice(dragging.before ? at : at + 1, 0, dragging.key);
    const next = keys.map((key) => order.find((i) => i.key === key)!);
    onDragging?.(undefined);
    if (next.some((i, n) => i !== order[n])) onOrder?.(next, event.currentTarget);
  };

  return (
    <div
      data-key={item.key}
      draggable={order !== undefined}
      onDragStart={(event) => {
        if (!order) return;
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', item.label);
        onDragging?.({ key: item.key });
      }}
      onDragEnd={() => onDragging?.(undefined)}
      onDragOver={onDragOver}
      onDrop={onDrop}
      className={cn(
        'group relative flex h-7 items-center gap-2 rounded-md pr-1 pl-2 text-[13px]',
        selected ? 'bg-line font-medium' : item.key === shown ? 'bg-line/45' : 'hover:bg-line/50',
        dragging?.key === item.key && 'opacity-50',
      )}
    >
      {dropHere && (
        <span
          className={cn(
            'absolute right-1 left-1 h-0.5 rounded-full bg-accent',
            dragging.before ? '-top-px' : '-bottom-px',
          )}
          aria-hidden="true"
        />
      )}
      {related.has(item.key) && (
        <span
          className="absolute top-1.5 bottom-1.5 left-0 w-0.5 rounded-full bg-fg"
          aria-hidden="true"
        />
      )}
      <button
        type="button"
        className={cn(
          'flex min-w-0 flex-1 items-center gap-2 text-left',
          related.has(item.key) && 'font-medium',
        )}
        onClick={() => onSelect(item.key)}
        title={[item.label, mark && markText(mark), ...messages.map((p) => p.message)]
          .filter(Boolean)
          .join('\n')}
      >
        <span
          className={cn('min-w-0 flex-1 truncate', mark?.from && !mark.changed && 'text-muted')}
        >
          {item.label}
        </span>
        {mark && <LevelTag mark={mark} active={selected} compact={!selected} />}
        {trailing}
        {severity !== undefined && (
          <span
            className={cn(
              'size-1.5 shrink-0 rounded-full',
              severity === 'warning' ? 'bg-warn' : 'bg-danger',
            )}
            aria-label="Problems"
          />
        )}
      </button>
      {selected && !holdsChildren && (
        <LevelControl
          outline={outline}
          itemKey={item.key}
          label={item.label}
          onRemove={props.onRemove}
        />
      )}
    </div>
  );
}

function AttributeTrailing({
  outline,
  item,
}: {
  readonly outline: ModelOutline;
  readonly item: OutlineItem;
}): ReactElement {
  const text = defaultText(outline, item.key.slice(5));
  return (
    <>
      <span className="max-w-[40%] shrink-0 truncate font-mono text-xs" title={text}>
        {text}
      </span>
      <span className="w-12 shrink-0 truncate text-right font-mono text-2xs text-faint">
        {item.kind}
      </span>
    </>
  );
}

function KindTrailing({ item }: { readonly item: OutlineItem }): ReactElement {
  const kind = useKindText(item);
  return (
    <span className="max-w-[45%] shrink-0 truncate font-mono text-2xs text-faint">{kind}</span>
  );
}

/** A root act being dragged to a new place among its agent's root acts. */
interface Dragging {
  readonly key: ElementKey;
  readonly over?: ElementKey | undefined;
  readonly before?: boolean | undefined;
}

/** A new element's kind and label; Enter adds it. */
function AddRow({
  outline,
  subject,
  record,
  onDone,
  onSelect,
}: {
  readonly outline: ModelOutline;
  readonly subject: ElementKey;
  readonly record: string;
  readonly onDone: () => void;
  readonly onSelect: (key: ElementKey) => void;
}): ReactElement {
  const editor = useEditor();
  const kinds = RECORD_KINDS[record] ?? [];
  const [kind, setKind] = useState(kinds[0] ?? '');
  const add = (label: string, element: Element) => {
    if (label.trim() === '') return;
    const owner = pathOfKey(outline, subject);
    if (owner === undefined) return;
    const body = newElement(outline, record, kind, label.trim(), agentOfItem(subject));
    if (typeof body === 'string') {
      refuse(body, spotOf(element));
      return;
    }
    const parent = owner === '' ? record : `${owner}.${record}`;
    const outcome = attempt(editor, spotOf(element), { kind: 'add', parent, element: body });
    if (outcome.ok) {
      onDone();
      if (outcome.added) onSelect(placeOf(outcome.added).key);
    }
  };
  return (
    <div
      className="flex h-7 items-center gap-1 pr-1 pl-2"
      onKeyDown={(event) => {
        if (event.key === 'Escape') onDone();
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) onDone();
      }}
    >
      {kinds.length > 0 && (
        <select
          aria-label="Kind"
          className="h-6 shrink-0 rounded border border-line bg-surface px-1 font-mono text-2xs text-fg"
          value={kind}
          onChange={(event) => setKind(event.target.value)}
        >
          {kinds.map((k) => (
            <option key={k} value={k}>
              {k}
            </option>
          ))}
        </select>
      )}
      <div className="min-w-0 flex-1">
        <TextField
          label="Label"
          placeholder="Label"
          autoFocus
          className="h-6 w-full rounded border border-line bg-surface px-1.5 text-xs text-fg placeholder:text-faint focus:border-accent focus:outline-none"
          value=""
          onCommit={add}
        />
      </div>
    </div>
  );
}

export function Detail(props: DetailProps): ReactElement {
  const { outline, selection, shown, onSelect } = props;
  const editor = useEditor();
  const subject = subjectOf(outline, selection, shown);
  const item = useMemo(() => findItem(outline.root, subject), [outline, subject]);
  const [adding, setAdding] = useState<string>();
  const [dragging, setDragging] = useState<Dragging>();
  const scroller = useRef<HTMLDivElement>(null);
  const mark =
    subject === outline.root.key ? undefined : editor?.markOf(pathOfKey(outline, subject));
  const kind = item ? item.kind : '';

  // A new subject starts at its top, with nothing being added.
  const [was, setWas] = useState(subject);
  if (was !== subject) {
    setWas(subject);
    setAdding(undefined);
  }
  useEffect(() => {
    scroller.current?.scrollTo({ top: 0 });
  }, [subject]);
  // The selected row, and an attribute's fields under it, come into view.
  useEffect(() => {
    if (!selection) return;
    const frame = requestAnimationFrame(() => {
      const row = scroller.current?.querySelector(`[data-key="${CSS.escape(selection)}"]`);
      const sheet = row?.nextElementSibling;
      if (sheet?.hasAttribute('data-sheet')) sheet.scrollIntoView({ block: 'nearest' });
      row?.scrollIntoView({ block: 'nearest' });
    });
    return () => cancelAnimationFrame(frame);
  }, [selection]);

  if (!item) return <aside className="h-full bg-panel" aria-label="Detail" />;

  const onOrder = (order: readonly OutlineItem[], element: Element) =>
    attempt(editor, spotOf(element), {
      kind: 'orderRootActs',
      agent: agentPath(subject.slice(6)),
      order: order.map((row) => parseActKey(row.key)!.path),
    });

  return (
    <aside
      ref={scroller}
      aria-label="Detail"
      className="h-full overflow-auto bg-panel px-3 py-2 scrollbar-thin"
    >
      <div className="mb-2 flex h-7 items-center gap-2">
        <span className="caps text-fg/75">{kind}</span>
        <span className="min-w-0 flex-1" />
        {mark && <LevelTag mark={mark} active />}
        {selection === subject && (
          <LevelControl
            outline={outline}
            itemKey={subject}
            label={item.label}
            onRemove={props.onRemove}
          />
        )}
      </div>
      {editor ? (
        <ItemSheet itemKey={subject} outline={outline} />
      ) : (
        <div className="text-[13px] font-medium">{item.label}</div>
      )}
      {item.children.map((group) => {
        const record = group.record;
        const addingHere = adding !== undefined && adding === record;
        const orderable = editor !== undefined && record === 'acts' && subject.startsWith('agent:');
        return (
          <section key={group.title} className="mt-4">
            <div className="group/heading caps flex h-6 items-center gap-1 pr-1 pl-2 text-faint">
              <h3 className="min-w-0 flex-1 truncate">{group.title}</h3>
              {editor && record && (
                <button
                  type="button"
                  aria-label={`Add to ${group.title}`}
                  title="Add"
                  className="grid size-5 place-items-center rounded hover:text-fg"
                  onClick={() => setAdding(record)}
                >
                  <Plus className="size-3.5" />
                </button>
              )}
            </div>
            {group.items.map((row) => (
              <div key={row.key}>
                <Row
                  item={row}
                  props={props}
                  trailing={
                    row.key.startsWith('attr:') ? (
                      <AttributeTrailing outline={outline} item={row} />
                    ) : (
                      <KindTrailing item={row} />
                    )
                  }
                  order={orderable ? group.items : undefined}
                  dragging={dragging}
                  onDragging={setDragging}
                  onOrder={onOrder}
                />
                {row.key === selection && row.key.startsWith('attr:') && editor && (
                  <ItemSheet itemKey={row.key} outline={outline} boxed />
                )}
              </div>
            ))}
            {addingHere && (
              <AddRow
                outline={outline}
                subject={subject}
                record={record}
                onDone={() => setAdding(undefined)}
                onSelect={onSelect}
              />
            )}
          </section>
        );
      })}
    </aside>
  );
}
