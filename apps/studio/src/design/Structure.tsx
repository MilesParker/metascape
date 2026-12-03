// SPDX-License-Identifier: EPL-2.0
//
// Structure: the model as Ascape's composite of scapes. Each row is a scape,
// named by its plural label, with what it is beside it (`list of Individual`,
// `grid of Place`); a cell agent has no row of its own, and root acts are the
// tabs of Acts. A row selected shows its scape in Details and its agent's
// rules in Acts. What a level takes from below is muted and marked with it.
import { CornerDownRight, Replace } from 'lucide-react';
import { useEffect, useRef, type ReactElement } from 'react';
import { cn } from '../lib/cn';
import { attempt, refuse, spotOf, useEditor } from './edit-ui';
import { markText } from './editor';
import { LevelTag } from './LevelTag';
import type { ElementKey, ModelOutline } from './outline';
import { AddButton, LevelControl } from './panel-ui';
import { agentPath, pathOfKey, placeOf } from './paths';
import type { ScapeRow, Scapes } from './scapes';
import { newElement } from './new-element';

const SCAPE_KINDS = ['agent', 'scape', 'grid', 'continuous', 'network'] as const;

interface StructureProps {
  readonly outline: ModelOutline;
  readonly scapes: Scapes;
  /** The row of the scape Details shows. */
  readonly subject: ElementKey;
  readonly selection: ElementKey | undefined;
  /** Rows related to the selection. */
  readonly related: ReadonlySet<ElementKey>;
  readonly reach: ReadonlyMap<ElementKey, 'reaches' | 'replaced'>;
  /** The worst problem within each row. */
  readonly problems: ReadonlyMap<ElementKey, 'error' | 'warning'>;
  readonly onPick: (key: ElementKey) => void;
  readonly onRemove: (key: ElementKey, element: Element) => void;
}

/** What a scape is, with what its agent type extends. */
function useStructureText(row: ScapeRow): string {
  const editor = useEditor();
  if (!row.key.startsWith('agent:') || row.key === 'agent:') return row.structure;
  const parent = editor?.extendsOf(row.key.slice(6));
  return parent ? `${row.structure}, extends ${parent.label}` : row.structure;
}

function Row({
  row,
  depth,
  props,
}: {
  readonly row: ScapeRow;
  readonly depth: number;
  readonly props: StructureProps;
}): ReactElement {
  const editor = useEditor();
  const { outline, subject, selection, onPick } = props;
  const path = pathOfKey(outline, row.key);
  const mark = row.key === outline.root.key ? undefined : editor?.markOf(path);
  const severity = props.problems.get(row.key);
  const messages = editor?.problems.get(row.key) ?? [];
  const reach = props.reach.get(row.key);
  const related = props.related.has(row.key);
  const selected = row.key === selection;
  const structure = useStructureText(row);
  const id = path === '' ? editor?.open.id : path?.slice(path.lastIndexOf('.') + 1);
  return (
    <li role="treeitem" aria-selected={row.key === subject}>
      <div
        data-key={row.key}
        className={cn(
          'group relative flex h-7 items-center gap-2 rounded-md pr-1 text-[13px]',
          row.key === subject ? 'bg-line' : 'hover:bg-line/50',
          selected && 'font-medium',
        )}
        style={{ paddingLeft: depth * 14 + 8 }}
      >
        {related && (
          <span
            className="absolute top-1.5 bottom-1.5 left-0 w-0.5 rounded-full bg-fg"
            aria-hidden="true"
          />
        )}
        <button
          type="button"
          className="flex min-w-0 flex-1 items-center gap-2 text-left"
          onClick={() => onPick(row.key)}
          title={[
            id && id !== row.label ? `${row.label} · ${id}` : row.label,
            mark && markText(mark),
            ...messages.map((p) => p.message),
          ]
            .filter(Boolean)
            .join('\n')}
        >
          <span
            className={cn(
              'min-w-[40%] flex-1 truncate',
              related && 'font-medium',
              mark?.from && !mark.changed && 'text-muted',
            )}
          >
            {row.label}
          </span>
          {mark && <LevelTag mark={mark} active={selected} compact />}
          {reach === 'reaches' && (
            <CornerDownRight className="size-3 shrink-0 text-accent" aria-label="Reached" />
          )}
          {reach === 'replaced' && (
            <Replace className="size-3 shrink-0 text-faint" aria-label="Has its own" />
          )}
          <span className="min-w-0 shrink truncate text-xs text-faint" title={structure}>
            {structure}
          </span>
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
        {/* Its place is kept, so that nothing moves under the pointer when the row is selected. */}
        <span className="grid w-5 shrink-0 place-items-center">
          {selected && (
            <LevelControl
              outline={outline}
              itemKey={row.key}
              label={row.label}
              onRemove={props.onRemove}
            />
          )}
        </span>
      </div>
      {row.children.length > 0 && (
        <ul role="group">
          {row.children.map((child) => (
            <Row key={child.key} row={child} depth={depth + 1} props={props} />
          ))}
        </ul>
      )}
    </li>
  );
}

export function Structure(props: StructureProps): ReactElement {
  const { outline, scapes, subject, onPick } = props;
  const editor = useEditor();
  const tree = useRef<HTMLUListElement>(null);

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      tree.current
        ?.querySelector(`[data-key="${CSS.escape(subject)}"]`)
        ?.scrollIntoView({ block: 'nearest' });
    });
    return () => cancelAnimationFrame(frame);
  }, [subject]);

  /** Adds a scape to the scape that holds the row Details shows. */
  const add = (kind: string, label: string, element: Element): boolean => {
    const holder = scapes.rows.get(subject)?.holder ?? '';
    const record = kind === 'agent' || kind === 'scape' ? 'agents' : 'spaces';
    const body = newElement(outline, record, kind, label, holder);
    if (typeof body === 'string') {
      refuse(body, spotOf(element));
      return false;
    }
    const owner = agentPath(holder);
    const parent = owner === '' ? record : `${owner}.${record}`;
    const outcome = attempt(editor, spotOf(element), { kind: 'add', parent, element: body });
    if (outcome.ok && outcome.added) onPick(placeOf(outcome.added).key);
    return outcome.ok;
  };

  return (
    <section aria-label="Structure" className="flex h-full flex-col bg-panel">
      <header className="flex h-8 shrink-0 items-center gap-1 pr-2 pl-3">
        <h2 className="caps min-w-0 flex-1 text-faint">Structure</h2>
        {editor && <AddButton label="Add a scape" kinds={SCAPE_KINDS} onAdd={add} />}
      </header>
      <nav className="min-h-0 flex-1 overflow-auto px-2 pb-2 scrollbar-thin">
        <ul ref={tree} role="tree" aria-label="Structure">
          <Row row={scapes.root} depth={0} props={props} />
        </ul>
      </nav>
    </section>
  );
}
