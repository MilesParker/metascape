// SPDX-License-Identifier: EPL-2.0
//
// The model's structure as a tree: scapes, agents, attributes, spaces, value
// layers and styles, with each agent's (and style's) root acts in the
// model's own order. Elements are added to a group, removed from their row,
// and the selected one's own fields are edited under it; an agent's rules are
// put in order by dragging them. What the level takes from below is marked
// with that level and locked; the selected one's row overrides it, and an
// override's row removes the override.
import { ChevronRight, CornerDownRight, PenLine, Plus, Replace, Undo2, X } from 'lucide-react';
import { useEffect, useRef, useState, type DragEvent, type ReactElement } from 'react';
import { cn } from '../lib/cn';
import { attempt, refuse, spotOf, TextField, useEditor } from './edit-ui';
import { markText } from './editor';
import { LevelTag } from './LevelTag';
import { ItemSheet } from './ItemSheet';
import {
  parseActKey,
  type ElementKey,
  type ModelOutline,
  type OutlineGroup,
  type OutlineItem,
} from './outline';
import { agentPath, pathOfKey, placeOf } from './paths';
import { newElement, RECORD_KINDS } from './structure';

/** Where an element is being added: the item, and the record of it. */
interface Adding {
  readonly item: ElementKey;
  readonly record: string;
}

/** A root act being dragged to a new place among its agent's root acts. */
interface Dragging {
  readonly key: ElementKey;
  readonly over?: ElementKey | undefined;
  readonly before?: boolean | undefined;
}

interface TreeProps {
  readonly outline: ModelOutline;
  readonly selection: ElementKey | undefined;
  /** The root act whose graph is shown. */
  readonly shown: ElementKey | undefined;
  readonly related: ReadonlySet<ElementKey>;
  /** For an agent type's element selected: the types a change of it reaches, and those that have their own. */
  readonly reach: ReadonlyMap<ElementKey, 'reaches' | 'replaced'>;
  /** Items holding a related item, which show it while closed. */
  readonly holding: ReadonlySet<ElementKey>;
  /** The worst problem of each item, an act's being its root act's. */
  readonly problems: ReadonlyMap<ElementKey, 'error' | 'warning'>;
  /** Items holding an item with problems, which show it while closed. */
  readonly troubled: ReadonlySet<ElementKey>;
  readonly closed: ReadonlySet<ElementKey>;
  readonly adding: Adding | undefined;
  readonly dragging: Dragging | undefined;
  readonly toggle: (key: ElementKey) => void;
  readonly onSelect: (key: ElementKey) => void;
  readonly onRemove: (key: ElementKey, element: Element) => void;
  readonly onAdding: (adding: Adding | undefined) => void;
  readonly onDragging: (dragging: Dragging | undefined) => void;
  readonly onOrder: (group: readonly OutlineItem[], agent: string, element: Element) => void;
}

/** The agent path an item's elements belong to: an agent's, a style's agent's. */
function agentOfItem(key: ElementKey): string {
  if (key.startsWith('agent:')) return key.slice(6);
  if (key.startsWith('style:')) return key.slice(6, key.indexOf(':', 6));
  return '';
}

function AddRow({
  outline,
  adding,
  depth,
  onAdding,
  onSelect,
}: {
  readonly outline: ModelOutline;
  readonly adding: Adding;
  readonly depth: number;
  readonly onAdding: (adding: Adding | undefined) => void;
  readonly onSelect: (key: ElementKey) => void;
}): ReactElement {
  const editor = useEditor();
  const kinds = RECORD_KINDS[adding.record] ?? [];
  const [kind, setKind] = useState(kinds[0] ?? '');
  const add = (label: string, element: Element) => {
    if (label.trim() === '') return;
    const owner = pathOfKey(outline, adding.item);
    if (owner === undefined) return;
    const body = newElement(outline, adding.record, kind, label.trim(), agentOfItem(adding.item));
    if (typeof body === 'string') {
      refuse(body, spotOf(element));
      return;
    }
    const parent = owner === '' ? adding.record : `${owner}.${adding.record}`;
    const outcome = attempt(editor, spotOf(element), { kind: 'add', parent, element: body });
    if (outcome.ok) {
      onAdding(undefined);
      if (outcome.added) onSelect(placeOf(outcome.added).key);
    }
  };
  return (
    <li
      role="none"
      className="flex h-7 items-center gap-1 pr-2"
      style={{ paddingLeft: depth * 14 + 28 }}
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
      <div
        className="min-w-0 flex-1"
        onKeyDown={(event) => {
          if (event.key === 'Escape') onAdding(undefined);
        }}
        onBlur={(event) => {
          if (!event.currentTarget.parentElement?.contains(event.relatedTarget))
            onAdding(undefined);
        }}
      >
        <TextField
          label="Label"
          placeholder="Label"
          autoFocus
          className="h-6 w-full rounded border border-line bg-surface px-1.5 text-xs text-fg placeholder:text-faint focus:border-accent focus:outline-none"
          value=""
          onCommit={add}
        />
      </div>
    </li>
  );
}

function Group({
  item,
  group,
  depth,
  ...props
}: TreeProps & {
  readonly item: OutlineItem;
  readonly group: OutlineGroup;
  readonly depth: number;
}): ReactElement | null {
  const editor = useEditor();
  const { adding, onAdding, selection } = props;
  const addingHere = adding?.item === item.key && adding.record === group.record;
  const addable = editor !== undefined && group.record !== undefined;
  // An empty group is shown only on the selected item, to add to.
  if (group.items.length === 0 && !addingHere && !(addable && selection === item.key)) return null;
  // An agent's root acts are the model's rule order, and are put in order here.
  const orderable =
    editor !== undefined && group.record === 'acts' && item.key.startsWith('agent:');
  return (
    <li role="none">
      <div
        className="group/heading flex h-6 items-center gap-1 pr-2 text-2xs font-medium text-faint"
        style={{ paddingLeft: depth * 14 + 28 }}
      >
        <span className="min-w-0 flex-1 truncate">{group.title}</span>
        {addable && (
          <button
            type="button"
            aria-label={`Add to ${group.title}`}
            title="Add"
            className="grid size-5 place-items-center rounded opacity-0 group-hover/heading:opacity-100 hover:text-fg focus-visible:opacity-100"
            onClick={() => onAdding({ item: item.key, record: group.record! })}
          >
            <Plus className="size-3.5" />
          </button>
        )}
      </div>
      <ul role="group">
        {group.items.map((child) => (
          <Item
            key={child.key}
            item={child}
            depth={depth}
            order={orderable ? { group: group.items, agent: item.key.slice(6) } : undefined}
            {...props}
          />
        ))}
        {addingHere && (
          <AddRow
            outline={props.outline}
            adding={adding}
            depth={depth}
            onAdding={onAdding}
            onSelect={props.onSelect}
          />
        )}
      </ul>
    </li>
  );
}

function Item({
  item,
  depth,
  order,
  ...props
}: TreeProps & {
  readonly item: OutlineItem;
  readonly depth: number;
  /** For a root act of an agent: its group, which dragging puts in a new order. */
  readonly order?: { readonly group: readonly OutlineItem[]; readonly agent: string } | undefined;
}): ReactElement {
  const editor = useEditor();
  const { outline, selection, shown, related, holding, troubled, closed, toggle, onSelect } = props;
  const severity = props.problems.get(item.key);
  const { dragging, onDragging, onOrder } = props;
  const open = !closed.has(item.key);
  const hasChildren = item.children.some((group) => group.items.length > 0 || group.record);
  const selected = item.key === selection;
  const marked = related.has(item.key) || (!open && holding.has(item.key));
  // The model's own item is the file being designed, whatever it builds on.
  const mark =
    item.key === outline.root.key ? undefined : editor?.markOf(pathOfKey(outline, item.key));
  const problems = editor?.problems.get(item.key) ?? [];
  const hidden = !open && severity === undefined && troubled.has(item.key);
  const path = pathOfKey(outline, item.key);
  const overridden = path !== undefined && editor?.overridden(path) === true;
  // Attributes, acts, styles, spaces and value layers are overridden whole from their row.
  const overridable =
    path !== undefined && !item.key.startsWith('agent:') && editor?.locked(path) === true;
  const removable =
    editor !== undefined && item.key !== outline.root.key && !overridden && !overridable;
  const reach = props.reach.get(item.key);
  const dropHere = dragging?.over === item.key && dragging.key !== item.key;

  const onDragOver = (event: DragEvent<HTMLDivElement>) => {
    if (!order || !dragging || !order.group.some((i) => i.key === dragging.key)) return;
    event.preventDefault();
    const box = event.currentTarget.getBoundingClientRect();
    const before = event.clientY < box.top + box.height / 2;
    if (dragging.over !== item.key || dragging.before !== before)
      onDragging({ ...dragging, over: item.key, before });
  };
  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    if (!order || !dragging || dragging.over === undefined) return;
    event.preventDefault();
    const keys = order.group.map((i) => i.key).filter((key) => key !== dragging.key);
    const at = keys.indexOf(dragging.over);
    keys.splice(dragging.before ? at : at + 1, 0, dragging.key);
    const next = keys.map((key) => order.group.find((i) => i.key === key)!);
    onDragging(undefined);
    if (next.some((i, n) => i !== order.group[n])) onOrder(next, order.agent, event.currentTarget);
  };

  return (
    <li role="treeitem" aria-expanded={hasChildren ? open : undefined} aria-selected={selected}>
      <div
        data-key={item.key}
        draggable={order !== undefined}
        onDragStart={(event) => {
          if (!order) return;
          event.dataTransfer.effectAllowed = 'move';
          event.dataTransfer.setData('text/plain', item.label);
          onDragging({ key: item.key });
        }}
        onDragEnd={() => onDragging(undefined)}
        onDragOver={onDragOver}
        onDrop={onDrop}
        className={cn(
          'group relative flex h-7 items-center gap-1 rounded-md pr-1 text-[13px]',
          selected ? 'bg-line font-medium' : item.key === shown ? 'bg-line/45' : 'hover:bg-line/50',
          dragging?.key === item.key && 'opacity-50',
        )}
        style={{ paddingLeft: depth * 14 + 4 }}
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
        {marked && (
          <span
            className="absolute top-1.5 bottom-1.5 left-0 w-0.5 rounded-full bg-fg"
            aria-hidden="true"
          />
        )}
        {hasChildren ? (
          <button
            type="button"
            aria-label={open ? 'Close' : 'Open'}
            className="grid size-5 shrink-0 place-items-center rounded text-faint hover:text-fg"
            onClick={() => toggle(item.key)}
          >
            <ChevronRight className={cn('size-3.5 transition-transform', open && 'rotate-90')} />
          </button>
        ) : (
          <span className="size-5 shrink-0" />
        )}
        <button
          type="button"
          className={cn(
            'flex min-w-0 flex-1 items-center gap-2 text-left',
            marked && 'font-medium',
          )}
          onClick={() => onSelect(item.key)}
          title={[item.label, mark && markText(mark), ...problems.map((p) => p.message)]
            .filter(Boolean)
            .join('\n')}
        >
          <span
            className={cn('min-w-0 flex-1 truncate', mark?.from && !mark.changed && 'text-muted')}
          >
            {item.label}
          </span>
          {mark && <LevelTag mark={mark} active={selected} />}
          {reach === 'reaches' && (
            <CornerDownRight className="size-3 shrink-0 text-accent" aria-label="Reached" />
          )}
          {reach === 'replaced' && (
            <Replace className="size-3 shrink-0 text-faint" aria-label="Has its own" />
          )}
          <span className="shrink-0 font-mono text-2xs text-faint">{item.kind}</span>
          {(severity !== undefined || hidden) && (
            <span
              className={cn(
                'size-1.5 shrink-0 rounded-full',
                severity === 'warning' ? 'bg-warn' : 'bg-danger',
                hidden && 'opacity-60',
              )}
              aria-label={hidden ? 'Problems inside' : 'Problems'}
            />
          )}
        </button>
        {editor && selected && overridden && (
          <button
            type="button"
            aria-label={`Remove override of ${item.label}`}
            title="Remove override"
            className="grid size-5 shrink-0 place-items-center rounded text-faint hover:text-fg"
            onClick={(event) =>
              attempt(editor, spotOf(event.currentTarget), { kind: 'removeOverride', path: path! })
            }
          >
            <Undo2 className="size-3.5" />
          </button>
        )}
        {editor && selected && overridable && (
          <button
            type="button"
            aria-label={`Override ${item.label}`}
            title="Override"
            className="grid size-5 shrink-0 place-items-center rounded text-faint hover:text-fg"
            onClick={(event) =>
              attempt(editor, spotOf(event.currentTarget), { kind: 'override', path: path! })
            }
          >
            <PenLine className="size-3.5" />
          </button>
        )}
        {removable && selected && (
          <button
            type="button"
            aria-label={`Remove ${item.label}`}
            title="Remove"
            className="grid size-5 shrink-0 place-items-center rounded text-faint hover:text-fg"
            onClick={(event) => props.onRemove(item.key, event.currentTarget)}
          >
            <X className="size-3.5" />
          </button>
        )}
      </div>
      {selected && editor && <ItemSheet itemKey={item.key} outline={outline} />}
      {hasChildren && open && (
        <ul role="group">
          {item.children.map((group) => (
            <Group key={group.title} item={item} group={group} depth={depth + 1} {...props} />
          ))}
        </ul>
      )}
    </li>
  );
}

export function Hierarchy({
  outline,
  selection,
  shown,
  related,
  reach,
  problems,
  onSelect,
  onRemove,
}: {
  readonly outline: ModelOutline;
  readonly selection: ElementKey | undefined;
  readonly shown: ElementKey | undefined;
  readonly related: ReadonlySet<ElementKey>;
  readonly reach: ReadonlyMap<ElementKey, 'reaches' | 'replaced'>;
  /** The worst problem of each item, an act's being its root act's. */
  readonly problems: ReadonlyMap<ElementKey, 'error' | 'warning'>;
  readonly onSelect: (key: ElementKey) => void;
  readonly onRemove: (key: ElementKey, element: Element) => void;
}): ReactElement {
  const editor = useEditor();
  const [closed, setClosed] = useState<ReadonlySet<ElementKey>>(new Set());
  const [adding, setAdding] = useState<Adding>();
  const [dragging, setDragging] = useState<Dragging>();
  const tree = useRef<HTMLUListElement>(null);
  const ancestors = (key: ElementKey): ElementKey[] => {
    const found: ElementKey[] = [];
    for (let at = outline.parents.get(key); at !== undefined; at = outline.parents.get(at)) {
      found.push(at);
    }
    return found;
  };
  const holding = new Set([...related].flatMap(ancestors));
  const troubled = new Set([...problems.keys()].flatMap(ancestors));

  // Open the way to a newly selected item, and bring it into view.
  const [opened, setOpened] = useState(selection);
  if (opened !== selection) {
    setOpened(selection);
    const path = selection ? ancestors(selection) : [];
    if (path.some((key) => closed.has(key))) {
      setClosed(new Set([...closed].filter((key) => !path.includes(key))));
    }
  }
  const inView = selection ?? shown;
  useEffect(() => {
    if (!inView) return;
    const frame = requestAnimationFrame(() => {
      const row = tree.current?.querySelector(`[data-key="${CSS.escape(inView)}"]`);
      // The selected item's fields, under it, come into view with it.
      const sheet = row?.nextElementSibling;
      if (sheet?.hasAttribute('data-sheet')) sheet.scrollIntoView({ block: 'nearest' });
      row?.scrollIntoView({ block: 'nearest' });
    });
    return () => cancelAnimationFrame(frame);
  }, [inView]);

  const toggle = (key: ElementKey) =>
    setClosed((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const onAdding = (next: Adding | undefined) => {
    setAdding(next);
    if (next && closed.has(next.item)) toggle(next.item);
  };

  const onOrder = (group: readonly OutlineItem[], agent: string, element: Element) => {
    attempt(editor, spotOf(element), {
      kind: 'orderRootActs',
      agent: agentPath(agent),
      order: group.map((item) => parseActKey(item.key)!.path),
    });
  };

  return (
    <nav aria-label="Model" className="h-full overflow-auto bg-panel px-2 py-2 scrollbar-thin">
      <ul ref={tree} role="tree" aria-label="Model">
        <Item
          item={outline.root}
          depth={0}
          outline={outline}
          selection={selection}
          shown={shown}
          related={related}
          reach={reach}
          holding={holding}
          problems={problems}
          troubled={troubled}
          closed={closed}
          adding={adding}
          dragging={dragging}
          toggle={toggle}
          onSelect={onSelect}
          onRemove={onRemove}
          onAdding={onAdding}
          onDragging={setDragging}
          onOrder={onOrder}
        />
      </ul>
    </nav>
  );
}
