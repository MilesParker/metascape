// SPDX-License-Identifier: EPL-2.0
//
// The navigator: the model as Ascape's composite of scapes. The root scape,
// and under each scape or agent its root acts in the model's own order, then
// its spaces, value layers, agent types and scapes, and styles. A selected
// item's details, and every change to the structure, are in the detail view
// (./Detail.tsx); nothing is edited here. What a level takes from below is
// muted and marked with that level; an agent type says what it extends.
import { ChevronRight, CornerDownRight, Replace } from 'lucide-react';
import { useEffect, useRef, useState, type ReactElement } from 'react';
import { cn } from '../lib/cn';
import { useEditor } from './edit-ui';
import { markText } from './editor';
import { LevelTag } from './LevelTag';
import type { ElementKey, ModelOutline, OutlineItem } from './outline';
import { pathOfKey } from './paths';

/** The records a navigator item lists, in the order it lists them; attributes are in the detail view. */
const LISTED = ['acts', 'spaces', 'valueLayers', 'agents', 'styles'] as const;

/** An item's children in the navigator. */
export function navChildren(item: OutlineItem): OutlineItem[] {
  return LISTED.flatMap(
    (record) => item.children.find((group) => group.record === record)?.items ?? [],
  );
}

/** The item of the navigator a key is shown at: its own, or for an attribute its owner's. */
export function navKeyOf(outline: ModelOutline, key: ElementKey): ElementKey {
  let at: ElementKey | undefined = key;
  while (at !== undefined && at.startsWith('attr:')) at = outline.parents.get(at);
  return at ?? key;
}

/** What an agent type is: `abstract`, `extends Person`, or its kind. */
export function useKindText(item: OutlineItem): string {
  const editor = useEditor();
  if (!item.key.startsWith('agent:')) return item.kind;
  const parent = editor?.extendsOf(item.key.slice(6));
  if (!parent) return item.kind;
  return item.kind === 'abstract' ? `abstract, extends ${parent.label}` : `extends ${parent.label}`;
}

interface TreeProps {
  readonly outline: ModelOutline;
  readonly selection: ElementKey | undefined;
  /** The navigator item the selection is shown at. */
  readonly current: ElementKey | undefined;
  /** The root act whose graph is shown. */
  readonly shown: ElementKey | undefined;
  readonly marked: ReadonlySet<ElementKey>;
  /** Items holding a marked item, which show it while closed. */
  readonly holding: ReadonlySet<ElementKey>;
  readonly reach: ReadonlyMap<ElementKey, 'reaches' | 'replaced'>;
  readonly problems: ReadonlyMap<ElementKey, 'error' | 'warning'>;
  readonly troubled: ReadonlySet<ElementKey>;
  readonly closed: ReadonlySet<ElementKey>;
  readonly toggle: (key: ElementKey) => void;
  readonly onSelect: (key: ElementKey) => void;
}

function Item({
  item,
  depth,
  ...props
}: TreeProps & { readonly item: OutlineItem; readonly depth: number }): ReactElement {
  const editor = useEditor();
  const { outline, selection, current, shown, closed, toggle, onSelect } = props;
  const children = navChildren(item);
  const open = !closed.has(item.key);
  const selected = item.key === selection;
  const severity = props.problems.get(item.key);
  const hidden = !open && severity === undefined && props.troubled.has(item.key);
  const marked = props.marked.has(item.key) || (!open && props.holding.has(item.key));
  // The model's own item is the file being designed, whatever it builds on.
  const mark =
    item.key === outline.root.key ? undefined : editor?.markOf(pathOfKey(outline, item.key));
  const problems = editor?.problems.get(item.key) ?? [];
  const reach = props.reach.get(item.key);
  const kind = useKindText(item);

  return (
    <li
      role="treeitem"
      aria-expanded={children.length > 0 ? open : undefined}
      aria-selected={selected}
    >
      <div
        data-key={item.key}
        className={cn(
          'group relative flex h-7 items-center gap-1 rounded-md pr-1 text-[13px]',
          selected
            ? 'bg-line font-medium'
            : item.key === current || item.key === shown
              ? 'bg-line/45'
              : 'hover:bg-line/50',
        )}
        style={{ paddingLeft: depth * 14 + 4 }}
      >
        {marked && (
          <span
            className="absolute top-1.5 bottom-1.5 left-0 w-0.5 rounded-full bg-fg"
            aria-hidden="true"
          />
        )}
        {children.length > 0 ? (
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
            className={cn(
              'min-w-[45%] flex-1 truncate',
              mark?.from && !mark.changed && 'text-muted',
            )}
          >
            {item.label}
          </span>
          {mark && <LevelTag mark={mark} active={selected} compact />}
          {reach === 'reaches' && (
            <CornerDownRight className="size-3 shrink-0 text-accent" aria-label="Reached" />
          )}
          {reach === 'replaced' && (
            <Replace className="size-3 shrink-0 text-faint" aria-label="Has its own" />
          )}
          <span className="min-w-0 shrink truncate font-mono text-2xs text-faint" title={kind}>
            {kind}
          </span>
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
      </div>
      {children.length > 0 && open && (
        <ul role="group">
          {children.map((child) => (
            <Item key={child.key} item={child} depth={depth + 1} {...props} />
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
}: {
  readonly outline: ModelOutline;
  readonly selection: ElementKey | undefined;
  readonly shown: ElementKey | undefined;
  readonly related: ReadonlySet<ElementKey>;
  readonly reach: ReadonlyMap<ElementKey, 'reaches' | 'replaced'>;
  /** The worst problem of each element, an act's being its root act's. */
  readonly problems: ReadonlyMap<ElementKey, 'error' | 'warning'>;
  readonly onSelect: (key: ElementKey) => void;
}): ReactElement {
  const [closed, setClosed] = useState<ReadonlySet<ElementKey>>(new Set());
  const tree = useRef<HTMLUListElement>(null);
  const ancestors = (key: ElementKey): ElementKey[] => {
    const found: ElementKey[] = [];
    for (let at = outline.parents.get(key); at !== undefined; at = outline.parents.get(at)) {
      found.push(at);
    }
    return found;
  };
  // An attribute is not in the navigator: what is said of it is said of its owner.
  const marked = new Set([...related].map((key) => navKeyOf(outline, key)));
  const holding = new Set([...marked].flatMap(ancestors));
  const shownProblems = new Map<ElementKey, 'error' | 'warning'>();
  for (const [key, severity] of problems) {
    const at = navKeyOf(outline, key);
    if (shownProblems.get(at) !== 'error') shownProblems.set(at, severity);
  }
  const troubled = new Set([...shownProblems.keys()].flatMap(ancestors));
  const current = selection === undefined ? undefined : navKeyOf(outline, selection);

  // Open the way to a newly selected item, and bring it into view.
  const [opened, setOpened] = useState(current);
  if (opened !== current) {
    setOpened(current);
    const path = current ? ancestors(current) : [];
    if (path.some((key) => closed.has(key))) {
      setClosed(new Set([...closed].filter((key) => !path.includes(key))));
    }
  }
  const inView = current ?? shown;
  useEffect(() => {
    if (!inView) return;
    const frame = requestAnimationFrame(() => {
      tree.current
        ?.querySelector(`[data-key="${CSS.escape(inView)}"]`)
        ?.scrollIntoView({ block: 'nearest' });
    });
    return () => cancelAnimationFrame(frame);
  }, [inView]);

  const toggle = (key: ElementKey) =>
    setClosed((now) => {
      const next = new Set(now);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  return (
    <nav aria-label="Model" className="h-full overflow-auto bg-panel px-2 py-2 scrollbar-thin">
      <ul ref={tree} role="tree" aria-label="Model">
        <Item
          item={outline.root}
          depth={0}
          outline={outline}
          selection={selection}
          current={current}
          shown={shown}
          marked={marked}
          holding={holding}
          reach={reach}
          problems={shownProblems}
          troubled={troubled}
          closed={closed}
          toggle={toggle}
          onSelect={onSelect}
        />
      </ul>
    </nav>
  );
}
