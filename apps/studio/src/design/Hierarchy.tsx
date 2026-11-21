// SPDX-License-Identifier: EPL-2.0
//
// The model's structure as a tree: scapes, agents, attributes, spaces, value
// layers and styles, with each agent's (and style's) root acts in the
// model's own order.
import { ChevronRight } from 'lucide-react';
import { useEffect, useRef, useState, type ReactElement } from 'react';
import { cn } from '../lib/cn';
import type { ElementKey, ModelOutline, OutlineItem } from './outline';

interface TreeProps {
  readonly selection: ElementKey | undefined;
  /** The root act whose graph is shown. */
  readonly shown: ElementKey | undefined;
  readonly related: ReadonlySet<ElementKey>;
  /** Items holding a related item, which show it while closed. */
  readonly holding: ReadonlySet<ElementKey>;
  readonly closed: ReadonlySet<ElementKey>;
  readonly toggle: (key: ElementKey) => void;
  readonly onSelect: (key: ElementKey) => void;
}

function Item({
  item,
  depth,
  ...props
}: TreeProps & { readonly item: OutlineItem; readonly depth: number }): ReactElement {
  const { selection, shown, related, holding, closed, toggle, onSelect } = props;
  const open = !closed.has(item.key);
  const hasChildren = item.children.length > 0;
  const selected = item.key === selection;
  const marked = related.has(item.key) || (!open && holding.has(item.key));
  return (
    <li role="treeitem" aria-expanded={hasChildren ? open : undefined} aria-selected={selected}>
      <div
        data-key={item.key}
        className={cn(
          'group relative flex h-7 items-center gap-1 rounded-md pr-2 text-[13px]',
          selected ? 'bg-line font-medium' : item.key === shown ? 'bg-line/45' : 'hover:bg-line/50',
        )}
        style={{ paddingLeft: depth * 14 + 4 }}
      >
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
          title={item.label}
        >
          <span className="min-w-0 flex-1 truncate">{item.label}</span>
          <span className="shrink-0 font-mono text-2xs text-faint">{item.kind}</span>
        </button>
      </div>
      {hasChildren && open && (
        <ul role="group">
          {item.children.map((group) => (
            <li key={group.title} role="none">
              <div
                className="flex h-6 items-center text-2xs font-medium text-faint"
                style={{ paddingLeft: (depth + 1) * 14 + 28 }}
              >
                {group.title}
              </div>
              <ul role="group">
                {group.items.map((child) => (
                  <Item key={child.key} item={child} depth={depth + 1} {...props} />
                ))}
              </ul>
            </li>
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
  onSelect,
}: {
  readonly outline: ModelOutline;
  readonly selection: ElementKey | undefined;
  readonly shown: ElementKey | undefined;
  readonly related: ReadonlySet<ElementKey>;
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
  const holding = new Set([...related].flatMap(ancestors));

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
      tree.current
        ?.querySelector(`[data-key="${CSS.escape(inView)}"]`)
        ?.scrollIntoView({ block: 'nearest' });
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

  return (
    <nav aria-label="Model" className="h-full overflow-auto bg-panel px-2 py-2 scrollbar-thin">
      <ul ref={tree} role="tree" aria-label="Model">
        <Item
          item={outline.root}
          depth={0}
          selection={selection}
          shown={shown}
          related={related}
          holding={holding}
          closed={closed}
          toggle={toggle}
          onSelect={onSelect}
        />
      </ul>
    </nav>
  );
}
