// SPDX-License-Identifier: EPL-2.0
import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Array2D, ruleKey, type RuleSetting, type ScapeSettings } from '@metascape/engine';
import {
  isModelScape,
  needsRandomOrder,
  type RulesController,
  type ScapeRules,
} from '@metascape/react';
import { ChevronDown, GripVertical, RotateCcw } from 'lucide-react';
import { createContext, useContext, useState, type ReactElement, type ReactNode } from 'react';
import { cn } from '../lib/cn';
import { Button } from '../ui/button';
import { Badge, Input, Segmented, Tip } from '../ui/primitives';

/** What a scape's members are called: cells on a lattice, agents elsewhere. */
function nounOf(scape: ScapeRules['scape']): { one: string; many: string } {
  return scape.space instanceof Array2D
    ? { one: 'cell', many: 'cells' }
    : { one: 'agent', many: 'agents' };
}

/**
 * A scape's execution settings as terse labels: "By agent · Shuffled · Complete tour".
 * `shuffled` says whether its selected rules ask for a random order.
 */
export function summarizeExecution(
  settings: ScapeSettings,
  noun: string,
  shuffled: boolean,
): string {
  const count = settings.agentsPerIteration;
  return [
    settings.executionOrder === 'byAgent' ? 'By agent' : 'By rule',
    shuffled ? 'Shuffled' : 'In order',
    ...(count === null ? [] : [`${count} ${noun} per iteration`]),
    settings.executionStyle === 'completeTour' ? 'Complete tour' : 'Repeated draw',
  ].join(' · ');
}

/** One labelled setting, its explanation in a tooltip. */
function Setting({
  label,
  hint,
  children,
}: {
  readonly label: string;
  readonly hint: string;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
      <Tip label={hint} side="left">
        <span className="font-medium">{label}</span>
      </Tip>
      {children}
    </div>
  );
}

function RuleRow({
  rule,
  index,
  position,
  was,
  description,
  twoPhase,
  noun,
  onToggle,
  onOpen,
}: {
  readonly rule: RuleSetting;
  readonly index: number;
  /** Its place among the rules that run, or undefined when it is off. */
  readonly position: number | undefined;
  /** Its place in the model's own order, from 1, when it has moved. */
  readonly was: number | undefined;
  readonly description: string | undefined;
  readonly twoPhase: boolean;
  readonly noun: { one: string; many: string };
  readonly onToggle: (enabled: boolean) => void;
  /** Opens the rule in Design, for a model that has one. */
  readonly onOpen: (() => void) | undefined;
}): ReactElement {
  const key = ruleKey(rule);
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: key });
  const text = (
    <>
      {rule.name}
      {rule.occurrence > 0 && <span className="text-faint"> ({rule.occurrence + 1})</span>}
    </>
  );
  const name = onOpen ? (
    <button
      type="button"
      className={cn(
        'min-w-0 flex-1 truncate text-left hover:underline',
        !rule.enabled && 'text-faint',
      )}
      onClick={onOpen}
    >
      {text}
    </button>
  ) : (
    <span className={cn('min-w-0 flex-1 truncate', !rule.enabled && 'text-faint')}>{text}</span>
  );
  // The whole row drags; from the keyboard, the grip does.
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn(
        'group/rule relative flex h-8 items-center gap-2.5 border-b border-line px-1.5 text-ui select-none',
        isDragging ? 'z-10 rounded-md border-transparent bg-surface shadow-pop' : 'hover:bg-field',
      )}
      data-rule-key={key}
      {...listeners}
    >
      <input
        type="checkbox"
        checked={rule.enabled}
        onChange={(event) => onToggle(event.target.checked)}
        aria-label={rule.name}
        className="size-3.5 shrink-0 accent-accent"
      />
      <span className="w-4 shrink-0 text-right text-faint tnum" aria-hidden="true">
        {position !== undefined ? position + 1 : ''}
      </span>
      {description ? <Tip label={description}>{name}</Tip> : name}
      {was !== undefined && <span className="shrink-0 text-small text-accent tnum">was {was}</span>}
      {twoPhase && (
        <Tip
          label={`Two-phase: every ${noun.one} works out its next state, then all apply it together`}
        >
          <Badge>sync</Badge>
        </Tip>
      )}
      <button
        ref={setActivatorNodeRef}
        type="button"
        className="-mr-1 flex h-6 w-5 shrink-0 items-center justify-center rounded text-faint opacity-0 group-hover/rule:opacity-100 hover:text-fg focus-visible:opacity-100"
        aria-label={`Move ${rule.name}, now ${index + 1}`}
        {...attributes}
      >
        <GripVertical className="size-3.5" />
      </button>
    </li>
  );
}

/** Opens a rule in Design, by its source (`<agent>/<act>`); none for a model Design does not show. */
const OpenRule = createContext<((source: string) => void) | undefined>(undefined);

/** A scape's rules in the order they run, to reorder and switch on and off. */
function RuleList({
  entry,
  controller,
  label,
}: {
  readonly entry: ScapeRules;
  readonly controller: RulesController;
  readonly label: string;
}): ReactElement {
  const { scape, settings, defaults } = entry;
  const onOpen = useContext(OpenRule);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const noun = nounOf(scape);
  const keys = settings.rules.map(ruleKey);
  const originalKeys = defaults?.rules.map(ruleKey);
  const entries = new Map(
    scape.rules.map((r) => [ruleKey({ name: r.rule.name, occurrence: r.occurrence }), r.rule]),
  );
  let running = 0;
  const positions = settings.rules.map((rule) => (rule.enabled ? running++ : undefined));
  const onDragEnd = (event: DragEndEvent): void => {
    const from = keys.indexOf(String(event.active.id));
    const to = event.over ? keys.indexOf(String(event.over.id)) : -1;
    if (from >= 0 && to >= 0 && from !== to) controller.move(scape.name, from, to);
  };
  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
      <SortableContext items={keys} strategy={verticalListSortingStrategy}>
        <ol aria-label={label}>
          {settings.rules.map((rule, index) => {
            const definition = entries.get(ruleKey(rule));
            const original = originalKeys?.indexOf(ruleKey(rule)) ?? -1;
            return (
              <RuleRow
                key={ruleKey(rule)}
                rule={rule}
                index={index}
                position={positions[index]}
                was={original >= 0 && original !== index ? original + 1 : undefined}
                description={definition?.description}
                twoPhase={definition?.update !== undefined}
                noun={noun}
                onToggle={(enabled) => controller.toggle(scape.name, index, enabled)}
                onOpen={
                  onOpen && definition?.source !== undefined
                    ? () => onOpen(definition.source!)
                    : undefined
                }
              />
            );
          })}
        </ol>
      </SortableContext>
    </DndContext>
  );
}

function ScapeSection({
  entry,
  controller,
}: {
  readonly entry: ScapeRules;
  readonly controller: RulesController;
}): ReactElement {
  const { scape, settings } = entry;
  const [open, setOpen] = useState(false);
  const [countText, setCountText] = useState<string | undefined>(undefined);
  const noun = nounOf(scape);
  const count = settings.agentsPerIteration;

  return (
    <section aria-label={`Rules of ${scape.name}`}>
      <header className="flex items-baseline gap-2 px-1.5 pb-1">
        <h3 className="min-w-0 flex-1 truncate text-ui font-semibold">{scape.name}</h3>
        <span className="text-small text-faint tnum">
          {scape.size} {scape.size === 1 ? noun.one : noun.many}
        </span>
      </header>
      <RuleList
        entry={entry}
        controller={controller}
        label={`Rules of ${scape.name}, in the order they run`}
      />
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex w-full items-center gap-1.5 px-1 py-2 text-left text-small text-muted hover:text-fg"
      >
        <ChevronDown
          className={cn('size-3.5 shrink-0 transition-transform', !open && '-rotate-90')}
        />
        <span className="min-w-0 truncate">
          {summarizeExecution(settings, noun.many, needsRandomOrder(scape))}
        </span>
      </button>
      {open && (
        <div className="space-y-2.5 pt-1 pr-1.5 pb-2 pl-6 text-small">
          <Setting
            label="Execution order"
            hint={`By agent: each ${noun.one} runs all its rules before the next starts. By rule: each rule runs for every ${noun.one} before the next rule.`}
          >
            <Segmented
              label="Execution order"
              value={settings.executionOrder}
              onChange={(executionOrder) => controller.change(scape.name, { executionOrder })}
              options={[
                { value: 'byAgent', label: 'By agent' },
                { value: 'byRule', label: 'By rule' },
              ]}
            />
          </Setting>
          <Setting
            label={`${noun.many[0]!.toUpperCase()}${noun.many.slice(1)} per iteration`}
            hint={`How many ${noun.many} act each iteration. Empty: all of them.`}
          >
            <Input
              aria-label={`${noun.many} per iteration`}
              inputMode="numeric"
              placeholder="All"
              value={countText ?? (count === null ? '' : String(count))}
              onChange={(event) => {
                const text = event.target.value;
                setCountText(text);
                if (text.trim() === '') controller.change(scape.name, { agentsPerIteration: null });
                const n = Number(text);
                if (Number.isInteger(n) && n >= 1)
                  controller.change(scape.name, { agentsPerIteration: n });
              }}
              onBlur={() => setCountText(undefined)}
              className="h-6 w-20 text-right text-small tnum"
            />
          </Setting>
          <Setting
            label="Execution style"
            hint={`Complete tour: each ${noun.one} acts at most once an iteration. Repeated draw: ${noun.many} are drawn at random, so one may act several times and another not at all.`}
          >
            <Segmented
              label="Execution style"
              value={settings.executionStyle}
              onChange={(executionStyle) => controller.change(scape.name, { executionStyle })}
              options={[
                { value: 'completeTour', label: 'Complete tour' },
                { value: 'repeatedDraw', label: 'Repeated draw' },
              ]}
            />
          </Setting>
        </div>
      )}
    </section>
  );
}

/**
 * What the model does as a whole, such as stopping or setting up: the rules of its
 * scapes with a singleton space, shown as the model's own rather than as scapes of
 * agents. There is nothing to execute across, so no execution settings.
 */
function ModelSection({
  entries,
  controller,
}: {
  readonly entries: readonly ScapeRules[];
  readonly controller: RulesController;
}): ReactElement {
  return (
    <section aria-label="Rules of the model">
      <header className="px-1.5 pb-1">
        <h3 className="text-ui font-semibold">Model</h3>
      </header>
      <div className="space-y-3">
        {entries.map((entry) => (
          <div key={entry.scape.name}>
            {entries.length > 1 && (
              <h4 className="px-1.5 pt-1 pb-0.5 text-small text-muted">{entry.scape.name}</h4>
            )}
            <RuleList
              entry={entry}
              controller={controller}
              label={`Rules of the model${entries.length > 1 ? `, ${entry.scape.name},` : ''} in the order they run`}
            />
          </div>
        ))}
      </div>
    </section>
  );
}

/**
 * Every scape's rules in the order they run, with its execution settings, then the
 * model's own rules.
 * Drag (or use the keyboard) to reorder and switch rules on and off; changes
 * apply at once and are kept for restarts until reset.
 */
export function RulesPanel({
  controller,
  onOpen,
}: {
  readonly controller: RulesController;
  /** Opens a rule in Design, by its source; none for a model Design does not show. */
  readonly onOpen?: ((source: string) => void) | undefined;
}): ReactElement {
  if (controller.scapes.length === 0) {
    return <p className="p-4 text-muted">No rules.</p>;
  }
  const ofModel = controller.scapes.filter((entry) => isModelScape(entry.scape));
  // Reset and refusals come after the lists, so that the rows stay where they were.
  return (
    <OpenRule.Provider value={onOpen}>
      <div data-rail-scroll className="h-full min-h-0 space-y-5 overflow-y-auto p-3 scrollbar-thin">
        {controller.scapes
          .filter((entry) => !isModelScape(entry.scape))
          .map((entry) => (
            <ScapeSection key={entry.scape.name} entry={entry} controller={controller} />
          ))}
        {ofModel.length > 0 && <ModelSection entries={ofModel} controller={controller} />}
        {controller.error && (
          <p role="alert" className="text-small text-danger">
            {controller.error}
          </p>
        )}
        {controller.customized && (
          <Button size="sm" variant="ghost" onClick={controller.reset}>
            <RotateCcw /> Reset
          </Button>
        )}
      </div>
    </OpenRule.Provider>
  );
}
