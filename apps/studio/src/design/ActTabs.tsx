// SPDX-License-Identifier: EPL-2.0
//
// The tabs of Acts: the root acts of the agent shown, in the model's order,
// which is its rule order, then after a divider its styles'. A tab shows its
// root act's graph and selects nothing; dragging a rule's tab puts the rules
// in a new order. A run of tabs taken from a level below is named once with that level.
// Tabs that do not fit go on to another row: every rule is always in sight.
import { Fragment, useState, type DragEvent, type ReactElement } from 'react';
import { cn } from '../lib/cn';
import { attempt, refuse, spotOf, useEditor } from './edit-ui';
import { markText } from './editor';
import { LevelTag } from './LevelTag';
import { parseActKey, type ElementKey, type ModelOutline } from './outline';
import { AddButton } from './panel-ui';
import { actsPath, agentPath, pathOfKey, placeOf } from './paths';
import type { ActTab } from './scapes';
import { newElement, RECORD_KINDS } from './new-element';
import { kindWord } from './reading';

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
  /** The tabs whose rules use the element selected. */
  readonly related: ReadonlySet<ElementKey>;
  readonly problems: ReadonlyMap<ElementKey, 'error' | 'warning'>;
  /** Shows a root act's graph. */
  readonly onShow: (key: ElementKey) => void;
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
  const { outline, shown, onShow } = props;
  const current = tab.key === shown;
  const related = props.related.has(tab.key);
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
        'relative flex h-9 max-w-60 shrink-0 items-stretch gap-1.5 px-2.5 text-ui',
        current ? 'text-fg' : 'text-muted hover:text-fg',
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
      <button
        type="button"
        role="tab"
        aria-selected={current}
        className={cn(
          "relative flex min-w-0 items-center gap-1.5 text-left after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:rounded-full after:content-['']",
          current && 'after:bg-fg',
          current && 'font-medium',
          related && 'text-accent',
        )}
        onClick={() => onShow(tab.key)}
        title={[tab.label, mark && markText(mark), ...messages.map((p) => p.message)]
          .filter(Boolean)
          .join('\n')}
      >
        <span className="truncate">{tab.label}</span>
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
    </div>
  );
}

export function ActTabs(props: ActTabsProps): ReactElement {
  const { outline, agent, tabs, onShow } = props;
  const editor = useEditor();
  const [dragging, setDragging] = useState<Dragging>();
  const rules = tabs.filter((tab) => !tab.style);
  const styles = tabs.filter((tab) => tab.style);
  const levelOf = (tab: ActTab) => editor?.markOf(pathOfKey(outline, tab.key));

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
      onShow(
        kind === 'style' ? `act:${agent}:${added.slice(added.lastIndexOf(':') + 1)}/rule` : added,
      );
    }
    return outcome.ok;
  };

  return (
    <div className="flex shrink-0 items-end bg-bg pl-1 shadow-[inset_0_-1px_0_var(--color-line)]">
      <div role="tablist" aria-label="Acts" className="flex min-w-0 flex-wrap items-stretch">
        {[rules, styles].map((group, g) =>
          group.map((tab, i) => {
            // Tabs from a level below are in rule order like the rest; a run of
            // them from one level is named once, before it, in words.
            const mark = levelOf(tab);
            const previous = i > 0 ? levelOf(group[i - 1]!) : undefined;
            const opens =
              mark !== undefined &&
              (previous === undefined || markText(previous) !== markText(mark));
            // Where a run ends at a tab of this level's own, a short line closes it.
            const closes = mark === undefined && previous !== undefined;
            return (
              <Fragment key={tab.key}>
                {g === 1 && i === 0 && rules.length > 0 && (
                  <span
                    className="mx-2 h-4 w-px shrink-0 self-center bg-line-strong"
                    aria-hidden="true"
                  />
                )}
                {closes && (
                  <span
                    className="mx-1.5 h-3 w-px shrink-0 self-center bg-line"
                    aria-hidden="true"
                  />
                )}
                {/* A run's label wraps to a new row with its first tab, never apart from it. */}
                <span className="flex shrink-0 items-stretch">
                  {opens && (
                    <span className="ml-2 flex h-9 items-center">
                      <LevelTag mark={mark} active={false} />
                    </span>
                  )}
                  <Tab
                    tab={tab}
                    props={props}
                    dragging={dragging}
                    onDragging={setDragging}
                    onDrop={drop}
                  />
                </span>
              </Fragment>
            );
          }),
        )}
      </div>
      {editor && agent !== undefined && (
        <div className="flex h-9 shrink-0 items-center">
          <AddButton
            key={agent}
            className="ml-1"
            label="Add a rule"
            kinds={[...(RECORD_KINDS['acts'] ?? []), 'style']}
            kindLabel={kindWord}
            onAdd={add}
          />
        </div>
      )}
    </div>
  );
}
