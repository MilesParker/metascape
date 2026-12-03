// SPDX-License-Identifier: EPL-2.0
//
// The tabs of Acts: the root acts of the agent shown, in the model's order,
// which is its rule order, then after a divider its styles'. A tab shows its
// root act's graph; dragging a rule's tab puts the rules in a new order. A
// tab taken from a level below is marked with that level.
import { useEffect, useRef, useState, type DragEvent, type ReactElement } from 'react';
import { cn } from '../lib/cn';
import { attempt, refuse, spotOf, useEditor } from './edit-ui';
import { markText } from './editor';
import { LevelTag } from './LevelTag';
import { parseActKey, type ElementKey, type ModelOutline } from './outline';
import { AddButton, LevelControl } from './panel-ui';
import { actsPath, agentPath, pathOfKey, placeOf } from './paths';
import type { ActTab } from './scapes';
import { newElement, RECORD_KINDS } from './new-element';

/** A rule's tab being dragged to a new place. */
interface Dragging {
  readonly key: ElementKey;
  readonly over?: ElementKey | undefined;
  readonly before?: boolean | undefined;
}

interface ActTabsProps {
  readonly outline: ModelOutline;
  /** The agent whose acts the tabs are. */
  readonly agent: string | undefined;
  readonly tabs: readonly ActTab[];
  /** The tab whose graph is shown. */
  readonly shown: ElementKey | undefined;
  readonly selection: ElementKey | undefined;
  readonly related: ReadonlySet<ElementKey>;
  readonly problems: ReadonlyMap<ElementKey, 'error' | 'warning'>;
  readonly onSelect: (key: ElementKey) => void;
  readonly onRemove: (key: ElementKey, element: Element) => void;
}

function Tab({
  tab,
  props,
  dragging,
  onDragging,
  onDrop,
}: {
  readonly tab: ActTab;
  readonly props: ActTabsProps;
  readonly dragging: Dragging | undefined;
  readonly onDragging: (dragging: Dragging | undefined) => void;
  readonly onDrop: (element: Element) => void;
}): ReactElement {
  const editor = useEditor();
  const { outline, shown, selection, onSelect } = props;
  const current = tab.key === shown;
  const selected = tab.key === selection;
  const path = pathOfKey(outline, tab.key);
  const mark = editor?.markOf(path);
  const severity = props.problems.get(tab.key);
  const messages = editor?.problems.get(tab.key) ?? [];
  const orderable = editor !== undefined && !tab.style;
  const dropHere = dragging?.over === tab.key && dragging.key !== tab.key;

  const onDragOver = (event: DragEvent<HTMLDivElement>) => {
    if (!orderable || !dragging) return;
    event.preventDefault();
    const box = event.currentTarget.getBoundingClientRect();
    const before = event.clientX < box.left + box.width / 2;
    if (dragging.over !== tab.key || dragging.before !== before)
      onDragging({ ...dragging, over: tab.key, before });
  };

  return (
    <div
      data-key={tab.key}
      draggable={orderable}
      onDragStart={(event) => {
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', tab.label);
        onDragging({ key: tab.key });
      }}
      onDragEnd={() => onDragging(undefined)}
      onDragOver={onDragOver}
      onDrop={(event) => {
        if (!orderable || !dragging) return;
        event.preventDefault();
        onDrop(event.currentTarget);
      }}
      className={cn(
        'relative flex h-7 max-w-60 shrink-0 items-center gap-1.5 rounded-t-md border border-b-0 pr-1.5 pl-3 text-[13px]',
        current
          ? 'z-[1] border-line bg-stage text-fg'
          : 'border-transparent text-muted hover:bg-line/40 hover:text-fg',
        dragging?.key === tab.key && 'opacity-50',
      )}
    >
      {dropHere && (
        <span
          className={cn(
            'absolute top-1 bottom-1 w-0.5 rounded-full bg-accent',
            dragging.before ? '-left-px' : '-right-px',
          )}
          aria-hidden="true"
        />
      )}
      {props.related.has(tab.key) && (
        <span
          className="absolute top-0 right-2 left-2 h-0.5 rounded-full bg-fg"
          aria-hidden="true"
        />
      )}
      <button
        type="button"
        role="tab"
        aria-selected={current}
        className={cn(
          'flex min-w-0 items-center gap-1.5 text-left',
          (current || props.related.has(tab.key)) && 'font-medium',
        )}
        onClick={() => onSelect(tab.key)}
        title={[tab.label, mark && markText(mark), ...messages.map((p) => p.message)]
          .filter(Boolean)
          .join('\n')}
      >
        <span className={cn('truncate', mark?.from && !mark.changed && !current && 'text-faint')}>
          {tab.label}
        </span>
        {mark && <LevelTag mark={mark} active={selected} compact />}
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
      <span className="grid w-5 shrink-0 place-items-center">
        {selected && (
          <LevelControl
            outline={outline}
            itemKey={tab.key}
            label={tab.label}
            onRemove={props.onRemove}
          />
        )}
      </span>
    </div>
  );
}

export function ActTabs(props: ActTabsProps): ReactElement {
  const { outline, agent, tabs, onSelect } = props;
  const editor = useEditor();
  const [dragging, setDragging] = useState<Dragging>();
  const strip = useRef<HTMLDivElement>(null);
  const rules = tabs.filter((tab) => !tab.style);
  const styles = tabs.filter((tab) => tab.style);

  // The tab shown comes into view.
  useEffect(() => {
    if (props.shown === undefined) return;
    strip.current
      ?.querySelector(`[data-key="${CSS.escape(props.shown)}"]`)
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [props.shown]);

  const drop = (element: Element) => {
    // A tab let go over itself, as a click that moved a little does, stays where it is.
    if (!dragging?.over || dragging.over === dragging.key || agent === undefined) {
      setDragging(undefined);
      return;
    }
    const keys = rules.map((tab) => tab.key).filter((key) => key !== dragging.key);
    const at = keys.indexOf(dragging.over);
    keys.splice(dragging.before ? at : at + 1, 0, dragging.key);
    setDragging(undefined);
    if (keys.every((key, i) => key === rules[i]?.key)) return;
    attempt(editor, spotOf(element), {
      kind: 'orderRootActs',
      agent: agentPath(agent),
      order: keys.map((key) => parseActKey(key)!.path),
    });
  };

  /** Adds a root act to the agent, or a style that draws it with one rule. */
  const add = (kind: string, label: string, element: Element): boolean => {
    if (agent === undefined) return false;
    const owner = agentPath(agent);
    let parent: string;
    let body: Record<string, unknown> | string;
    if (kind === 'style') {
      parent = owner === '' ? 'styles' : `${owner}.styles`;
      body = { kind: '2d', label, acts: { rule: { kind: 'rule', label } } };
    } else {
      parent = actsPath(agent);
      body = newElement(outline, 'acts', kind, label, agent);
    }
    if (typeof body === 'string') {
      refuse(body, spotOf(element));
      return false;
    }
    const outcome = attempt(editor, spotOf(element), { kind: 'add', parent, element: body });
    if (outcome.ok && outcome.added) {
      const added = placeOf(outcome.added).key;
      onSelect(
        kind === 'style' ? `act:${agent}:${added.slice(added.lastIndexOf(':') + 1)}/rule` : added,
      );
    }
    return outcome.ok;
  };

  return (
    <div className="flex h-9 shrink-0 items-end bg-panel pl-3 shadow-[inset_0_-1px_0_var(--color-line)]">
      <h2 className="caps mr-3 shrink-0 self-center text-faint">Acts</h2>
      <div
        ref={strip}
        role="tablist"
        aria-label="Acts"
        className="flex min-w-0 items-end overflow-x-auto overflow-y-hidden [scrollbar-width:none]"
      >
        {rules.map((tab) => (
          <Tab
            key={tab.key}
            tab={tab}
            props={props}
            dragging={dragging}
            onDragging={setDragging}
            onDrop={drop}
          />
        ))}
        {styles.length > 0 && (
          <span
            className="mx-2 mb-1.5 h-4 w-px shrink-0 self-end bg-line-strong"
            aria-hidden="true"
          />
        )}
        {styles.map((tab) => (
          <Tab
            key={tab.key}
            tab={tab}
            props={props}
            dragging={dragging}
            onDragging={setDragging}
            onDrop={drop}
          />
        ))}
      </div>
      {editor && agent !== undefined && (
        <AddButton
          key={agent}
          className="mb-1 ml-1"
          label="Add a rule"
          kinds={[...(RECORD_KINDS['acts'] ?? []), 'style']}
          onAdd={add}
        />
      )}
    </div>
  );
}
