// SPDX-License-Identifier: EPL-2.0
//
// One root act's graph, drawn: blocks and fields as positioned HTML, lines as
// SVG, at one scale. The rule's own agent and each select or create are a
// selection in a colour of their own: a block's border is in the colour of
// the selection it is in, and it names that selection in words. Every line is
// a flow's, down from the root: its arrow is at the act the flow goes on to.
import type { FlowNode } from '@metascape/spec';
import { PenLine, Plus, Undo2, X } from 'lucide-react';
import { LevelTag } from './LevelTag';
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type RefObject,
  type ReactElement,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { cn } from '../lib/cn';
import {
  ActText,
  AddActMenu,
  attempt,
  FieldPicker,
  spotOf,
  useEditor,
  type FieldEdit,
  type Spot,
} from './edit-ui';
import { markText, type Mark } from './editor';
import { choiceLeaves, Drawing, LANE_W, MARK_H, type ActLayout, type PlacedAct } from './layout';

import {
  blockHeight,
  FIELD_H,
  HEADER_H,
  LINE_H,
  linesOf,
  NOTE_H,
  ofWidth,
  PAD_X,
  PAD_Y,
} from './metrics';
import {
  actKey,
  labelOf,
  parseActKey,
  type ActOwner,
  type ElementKey,
  type ModelOutline,
} from './outline';
import { actPath, actsPath, placeOf } from './paths';
import { ActReader, type Reading, type Slot, type Token } from './reading';
import { removedWith, type ModelReadings } from './relations';
import { reachedByRoots } from './tab';

const SCOPE_COLOURS = 6;

interface Scope {
  /** The act that makes the selection: the rule (its own agent), a select or a create. */
  readonly node: FlowNode;
  readonly colour: number;
}

/** Whether an act makes a selection, which has a colour of its own. */
const makesSelection = (node: FlowNode) =>
  node.role === 'root' || node.role === 'select' || node.role === 'create';

/**
 * The selections' colours: the rule's own agent the first of the palette, each
 * select and create another, which no selection drawn near it has.
 */
function scopesOf(layout: ActLayout): Scope[] {
  const scopes: (Scope & { act: PlacedAct })[] = [];
  for (const act of layout.acts.values()) {
    const node = act.node;
    if (!makesSelection(node)) continue;
    const near = scopes.filter(
      (other) =>
        Math.abs(other.act.x - act.x) < 2 * LANE_W && Math.abs(other.act.y - act.y) < 8 * LINE_H,
    );
    const others = SCOPE_COLOURS - 1;
    const start = scopes.filter((other) => other.node.role !== 'root').length % others;
    let colour = node.role === 'root' ? 0 : 1 + start;
    for (let i = 0; i < others && node.role !== 'root'; i++) {
      const candidate = 1 + ((start + i) % others);
      if (!near.some((other) => other.colour === candidate)) {
        colour = candidate;
        break;
      }
    }
    scopes.push({ node, colour, act });
  }
  return scopes;
}

interface ChoiceMark {
  readonly x: number;
  readonly y: number;
  readonly text: string;
  readonly title: string;
  /** The select whose choice it is. */
  readonly select: FlowNode;
}

const CHOICE_TITLES = {
  one: 'One agent of the set, at random, flows on',
  all: 'Every agent of the set flows on',
  nearest: 'The nearest agent of the set flows on',
  minimize: 'The agent of the set with the least value flows on',
  maximize: 'The agent of the set with the greatest value flows on',
  draw: 'A number of draws from the set, with replacement, flow on',
  sample: 'A number of different agents of the set flow on',
} as const;

/** The choice of each select, marked once on each line where the flow leaves its queries. */
function marksOf(layout: ActLayout): ChoiceMark[] {
  const marks: ChoiceMark[] = [];
  for (const act of layout.acts.values()) {
    const node = act.node;
    if (!choiceLeaves(node)) continue;
    const region = node.region!;
    const choice =
      (['all', 'draw', 'sample', 'nearest', 'minimize', 'maximize'] as const).find((take) =>
        region.takes.has(take),
      ) ?? 'one';
    for (const target of node.targets) {
      if (!region.next.includes(target)) continue;
      const line = layout.lines.find((l) => l.from === node && l.to === target);
      if (!line) continue;
      const [x, y] = line.points[0]!;
      // Lines that leave together are marked once.
      if (marks.some((m) => m.x === x && m.y === y + MARK_H / 2)) continue;
      marks.push({
        x,
        y: y + MARK_H / 2,
        text: choice,
        title: CHOICE_TITLES[choice],
        select: region.select,
      });
    }
  }
  return marks;
}

/**
 * Every field is a faint fill: what a click changes. Its kind is in the
 * tooltip. A field that names a selection, or reads another selection's
 * attribute, names it in its region's colour.
 */
const FIELD = 'rounded-md bg-field px-1.5';

/** The selection's mark, on a field or block: one ring, in the accent. */
const RING = 'outline-2 outline-offset-1 outline-accent';
/**
 * What names the element under the pointer, the field pointed at among them:
 * a darker fill. A ring is the selection's mark alone.
 */
const OCCURRENCE = 'bg-line dark:bg-line-strong';
/** A label that a click edits: the pointer finds it as it finds a field. */
const LABEL = 'cursor-pointer rounded px-0.5 -mx-0.5 hover:bg-line/60';

/** A field's problems: the diagnostics whose path is at or below its place in the act. */
const problemsAt = (
  problems: readonly ActProblem[],
  slot: Slot | undefined,
): readonly ActProblem[] => {
  if (!slot) return [];
  const at = slot.index === undefined ? slot.field : `${slot.field}[${slot.index}]`;
  return problems.filter(
    (p) => p.field === at || p.field.startsWith(`${at}.`) || p.field.startsWith(`${at}[`),
  );
};

/** A diagnostic of an act, with the field of the act it names. */
interface ActProblem {
  readonly field: string;
  readonly severity: 'error' | 'warning';
  readonly message: string;
}

const problemEdge = (problems: readonly ActProblem[]): string | undefined =>
  problems.length === 0
    ? undefined
    : `inset 0 -2px 0 var(${problems.some((p) => p.severity === 'error') ? '--danger' : '--warn'})`;

const problemShadow = (problems: readonly ActProblem[]): CSSProperties | undefined => {
  const edge = problemEdge(problems);
  return edge === undefined ? undefined : { boxShadow: edge };
};

/** What a field does when clicked: its block is selected and its values open. */
interface FieldActions {
  readonly armed: string | undefined;
  readonly onArm: (id: string | undefined) => void;
  readonly onEdit: (slot: Slot, element: Element) => void;
}

/** The element whose name is under the pointer: the others naming it are marked. */
interface Hover {
  readonly element: ElementKey | undefined;
  readonly onHover: (element: ElementKey | undefined) => void;
}

const pointerOn = (hover: Hover, element: ElementKey | undefined) =>
  element === undefined
    ? {}
    : {
        onPointerEnter: () => hover.onHover(element),
        onPointerLeave: () => hover.onHover(undefined),
      };

/** What a field, an operator and a title share: where they are and what a click does. */
interface TokenContext {
  readonly id: string;
  readonly selection: ElementKey | undefined;
  readonly hover: Hover;
  readonly actions: FieldActions | undefined;
  readonly onSelectBlock: () => void;
  readonly onTextEdit: ((element: Element) => void) | undefined;
  /** The colour of a selection's region, by act id. */
  readonly colourOf: (selection: string | undefined) => number | undefined;
}

function Field({
  token,
  width,
  problems,
  context,
}: {
  readonly token: Extract<Token, { kind: 'field' }>;
  readonly width: number;
  readonly problems: readonly ActProblem[];
  readonly context: TokenContext;
}): ReactElement {
  const { id, selection, hover, actions, onSelectBlock, colourOf } = context;
  const editable = actions !== undefined && token.slot !== undefined;
  const colour = colourOf(token.selection);
  const armed = editable && actions.armed === id;
  const ringed = armed || (token.element !== undefined && token.element === selection);
  const pointed = !ringed && token.element !== undefined && token.element === hover.element;
  const edge = problemEdge(problems);
  const style: CSSProperties = {
    width,
    height: FIELD_H,
    ...(edge && { boxShadow: edge }),
  };
  const className = cn(
    'flex shrink-0 items-center gap-1 overflow-hidden text-left text-ui whitespace-nowrap font-stretch-semi-condensed',
    FIELD,
    ringed && RING,
    pointed && OCCURRENCE,
  );
  const title = [token.title, ...problems.map((p) => p.message)].join('\n');
  const content = (
    <>
      {token.of !== undefined && (
        <span
          className={cn(
            'flex shrink-0 items-center gap-1 text-small font-semibold',
            colour === undefined ? 'opacity-80' : `scope-${colour}`,
          )}
          style={{
            maxWidth: ofWidth(token) + 5,
            ...(colour !== undefined && { color: 'var(--scope-text)' }),
          }}
        >
          <span className="min-w-0 truncate">{token.of}</span>
          <span className="h-3 w-px shrink-0 bg-current opacity-40" aria-hidden="true" />
        </span>
      )}
      {token.type === 'selection' && colour !== undefined ? (
        <span
          className={`min-w-0 truncate font-semibold scope-${colour}`}
          style={{ color: 'var(--scope-text)' }}
        >
          {token.text}
        </span>
      ) : (
        <span className="min-w-0 truncate">{token.text}</span>
      )}
    </>
  );
  // A field that cannot be changed here is part of its block: a click selects the block.
  if (!editable) {
    return (
      <span className={className} style={style} title={title} {...pointerOn(hover, token.element)}>
        {content}
      </span>
    );
  }
  return (
    <button
      type="button"
      className={cn(className, 'hover:brightness-[.96] dark:hover:brightness-125')}
      style={style}
      title={title}
      {...pointerOn(hover, token.element)}
      onClick={(event) => {
        event.stopPropagation();
        onSelectBlock();
        actions.onArm(id);
        actions.onEdit(token.slot!, event.currentTarget);
      }}
    >
      {content}
    </button>
  );
}

function TokenView({
  token,
  width,
  problems,
  context,
}: {
  readonly token: Token;
  readonly width: number;
  readonly problems: readonly ActProblem[];
  readonly context: TokenContext;
}): ReactElement {
  const { id, actions, onSelectBlock, onTextEdit } = context;
  switch (token.kind) {
    case 'field':
      return (
        <Field
          token={token}
          width={width}
          problems={problemsAt(problems, token.slot)}
          context={context}
        />
      );
    case 'symbol': {
      const editable = actions !== undefined && token.slot !== undefined;
      const here = problemsAt(problems, token.slot);
      const className = cn(
        'shrink-0 text-center text-ui text-muted',
        editable && 'rounded hover:bg-line/60 hover:text-fg',
        editable && actions.armed === id && RING,
      );
      const style = { width, ...problemShadow(here) };
      const title = [token.title, ...here.map((p) => p.message)].filter(Boolean).join('\n');
      if (!editable)
        return (
          <span className={className} style={style} title={title || undefined}>
            {token.text}
          </span>
        );
      return (
        <button
          type="button"
          className={className}
          style={style}
          title={title || undefined}
          onClick={(event) => {
            event.stopPropagation();
            onSelectBlock();
            actions.onArm(id);
            actions.onEdit(token.slot!, event.currentTarget);
          }}
        >
          {token.text}
        </button>
      );
    }
    case 'word':
      return (
        <span className="shrink-0 text-ui whitespace-nowrap text-muted font-stretch-semi-condensed">
          {token.text}
        </span>
      );
    case 'title':
      // The rule's name is its label: a click edits it, as it does every label shown.
      if (!onTextEdit)
        return (
          <span className="min-w-0 truncate text-large font-semibold tracking-tight">
            {token.text}
          </span>
        );
      return (
        <button
          type="button"
          className={cn(
            'min-w-0 truncate text-left text-large font-semibold tracking-tight',
            LABEL,
          )}
          title="Label"
          onClick={(event) => {
            event.stopPropagation();
            onSelectBlock();
            onTextEdit(event.currentTarget);
          }}
        >
          {token.text}
        </button>
      );
    case 'break':
      return <></>;
  }
}

function Block({
  act,
  reading,
  owner,
  outline,
  selection,
  hover,
  selected,
  problems,
  mark,
  actions,
  onSelect,
  onSelectionEdit,
  onTextEdit,
  onHandle,
  control,
  scopeColour,
  colourOf,
  doomed,
  onDoomed,
}: {
  readonly act: PlacedAct;
  readonly reading: Reading;
  readonly owner: ActOwner;
  readonly outline: ModelOutline;
  readonly selection: ElementKey | undefined;
  readonly hover: Hover;
  readonly selected: boolean;
  readonly problems: readonly ActProblem[];
  readonly mark: Mark | undefined;
  readonly actions: FieldActions | undefined;
  readonly onSelect: (key: ElementKey) => void;
  readonly onSelectionEdit: (element: Element) => void;
  readonly onTextEdit: (element: Element) => void;
  /** The port under the block, where a flow leaves. */
  readonly onHandle: ((event: ReactPointerEvent<HTMLButtonElement>) => void) | undefined;
  /** The selected block's one control: remove, override, or remove the override. */
  readonly control: BlockControl | undefined;
  /** The colour of the region of the selection the block acts on. */
  readonly scopeColour: number | undefined;
  /** The colour of a selection's region, by act id. */
  readonly colourOf: (selection: string | undefined) => number | undefined;
  /** Whether removing the act the pointer is on would take this one too. */
  readonly doomed: boolean;
  /** The pointer is on the block's remove control, or has left it. */
  readonly onDoomed: (on: boolean) => void;
}): ReactElement {
  const node = act.node;
  const key = actKey(owner.key, node.id);
  const isRoot = node.role === 'root';
  const ownColour = makesSelection(node) ? colourOf(node.id) : undefined;
  const borderColour = ownColour ?? scopeColour;
  const selectionNode = owner.graph.nodes.get(reading.selection);
  const acting = isRoot || selectionNode?.role === 'root';
  const selectionLabel = acting
    ? (outline.agents.get(owner.agent)?.label ?? owner.agent)
    : selectionNode
      ? labelOf(selectionNode.act, selectionNode.id)
      : reading.selection;
  const selectionKey =
    acting || selectionNode === undefined ? undefined : actKey(owner.key, selectionNode.id);
  const lines = linesOf(reading, act.w);
  // What no field shows: the act's own problems, and those of fields not drawn.
  const slots = reading.tokens.flatMap((token) =>
    (token.kind === 'field' || token.kind === 'symbol') && token.slot ? [token.slot] : [],
  );
  const own = problems.filter((p) => !slots.some((slot) => problemsAt([p], slot).length > 0));
  const selectionEditable = actions !== undefined && !isRoot && 'selected' in node.act;
  const armedSelection = actions?.armed === `${node.id}/selected`;
  const dashed = mark?.from !== undefined && !mark.changed;
  const select = () => {
    actions?.onArm(undefined);
    onSelect(key);
  };
  const editText = actions
    ? (event: ReactMouseEvent<HTMLElement>) => {
        event.stopPropagation();
        onTextEdit(event.currentTarget);
      }
    : undefined;
  const selectionRinged =
    armedSelection || (selectionKey !== undefined && selectionKey === selection);
  const selectionPointed =
    !selectionRinged && selectionKey !== undefined && selectionKey === hover.element;
  const context = (id: string): TokenContext => ({
    id,
    // A selected act's ring already marks it: its own name is not marked again.
    selection: selection === key ? undefined : selection,
    hover,
    actions,
    onSelectBlock: () => onSelect(key),
    onTextEdit: actions ? onTextEdit : undefined,
    colourOf,
  });
  // The select a block acts on names it in its region's colour.
  const selectionClass = cn(
    // As the region's label is set.
    'min-w-0 truncate rounded px-0.5 text-small font-semibold tracking-wide font-stretch-semi-condensed',
    scopeColour === undefined ? 'text-muted' : `scope-${scopeColour}`,
    selectionRinged && RING,
    selectionPointed && OCCURRENCE,
  );
  const selectionStyle = scopeColour === undefined ? undefined : { color: 'var(--scope-text)' };
  const selectionTitle = acting
    ? `Acting agent · ${selectionLabel}`
    : `Selection · ${selectionLabel}`;
  return (
    <div
      role="group"
      data-act={node.id}
      aria-label={`${reading.kind} ${labelOf(node.act, node.id)}`}
      className={cn(
        'group/block absolute flex flex-col rounded-md border bg-surface',
        // Its border is in the colour of the selection it is in: the one it makes, or acts on.
        borderColour === undefined
          ? 'border-line hover:border-line-strong'
          : `scope-${borderColour} border-(--scope-line)`,
        dashed && 'border-dashed',
        selected && RING,
        doomed && 'border-danger! bg-danger/10!',
      )}
      style={{
        left: act.x,
        top: act.y,
        width: act.w,
        height: act.h,
        // The selection is the ring alone; a dashed border still says where the act comes from.
        ...(selected && !dashed && { borderColor: 'transparent' }),
        padding: `${PAD_Y}px ${PAD_X}px`,
      }}
      onClick={(event) => {
        event.stopPropagation();
        select();
      }}
    >
      <div className="flex w-full items-center gap-2" style={{ height: HEADER_H }}>
        <button
          type="button"
          className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
          // A click selects the block; on the selected block, it edits its label.
          onClick={(event) => {
            if (selected && editText) editText(event);
            else {
              event.stopPropagation();
              select();
            }
          }}
          title={[
            node.act.description ?? labelOf(node.act, node.id),
            mark && markText(mark),
            ...own.map((p) => p.message),
          ]
            .filter(Boolean)
            .join('\n')}
        >
          {own.length > 0 && (
            <span
              className={cn(
                'size-1.5 shrink-0 rounded-full',
                own.some((p) => p.severity === 'error') ? 'bg-danger' : 'bg-warn',
              )}
              aria-label={own.map((p) => p.message).join('; ')}
            />
          )}
          <span className="shrink-0 text-small font-medium text-muted">{reading.kind}</span>
          {mark && <LevelTag mark={mark} active={selected} />}
        </button>
        {/* Every block names the agent it acts on. */}
        {selectionEditable ? (
          <button
            type="button"
            className={cn(selectionClass, 'hover:bg-line/50')}
            style={selectionStyle}
            title={selectionTitle}
            {...pointerOn(hover, selectionKey)}
            onClick={(event) => {
              event.stopPropagation();
              onSelect(key);
              actions.onArm(`${node.id}/selected`);
              onSelectionEdit(event.currentTarget);
            }}
          >
            {selectionLabel}
          </button>
        ) : (
          <span
            className={selectionClass}
            style={selectionStyle}
            title={selectionTitle}
            {...pointerOn(hover, selectionKey)}
          >
            {selectionLabel}
          </span>
        )}
      </div>
      {reading.note && (
        <div
          className={cn(
            'max-w-full self-start truncate text-small leading-4 font-stretch-semi-condensed',
            // A selection's name, in its colour, set as the selection labels are.
            ownColour === undefined
              ? 'text-muted italic'
              : `scope-${ownColour} font-semibold tracking-wide`,
            editText && LABEL,
          )}
          style={{
            height: NOTE_H,
            ...(ownColour !== undefined && { color: 'var(--scope-text)' }),
          }}
          title={editText && 'Label'}
          onClick={
            editText &&
            ((event) => {
              onSelect(key);
              editText(event);
            })
          }
        >
          {reading.note}
        </div>
      )}
      {lines.map((line, i) => (
        <div key={i} className="flex items-center gap-1" style={{ height: LINE_H }}>
          {line.map(({ token, width }, j) => (
            <TokenView
              key={j}
              token={token}
              width={width}
              problems={problems}
              context={context(`${node.id}/${i}/${j}`)}
            />
          ))}
        </div>
      ))}
      {control && (
        <button
          type="button"
          aria-label={control.label}
          title={control.label}
          className={cn(
            'absolute -top-2.5 -right-2.5 grid size-5 place-items-center rounded-full border border-line-strong bg-surface text-muted shadow-pop',
            // Shown with the port, on the block under the pointer, and on the selected block.
            !selected && 'opacity-0 group-hover/block:opacity-100 focus-visible:opacity-100',
            control.kind === 'remove' ? 'hover:border-danger hover:text-danger' : 'hover:text-fg',
          )}
          // What a removal takes with it is marked while the pointer is on the control.
          {...(control.kind === 'remove' && {
            onPointerEnter: () => onDoomed(true),
            onPointerLeave: () => onDoomed(false),
            onFocus: () => onDoomed(true),
            onBlur: () => onDoomed(false),
          })}
          onClick={(event) => {
            event.stopPropagation();
            onDoomed(false);
            control.run(event.currentTarget);
          }}
        >
          {control.kind === 'removeOverride' ? (
            <Undo2 className="size-3" />
          ) : control.kind === 'override' ? (
            <PenLine className="size-3" />
          ) : (
            <X className="size-3" />
          )}
        </button>
      )}
      {/* The port where the flow leaves: a click adds an act after this one, a drag connects it to another. */}
      {actions && onHandle && (
        <button
          type="button"
          aria-label="Add or connect"
          title="Add an act · drag to connect"
          className={cn(
            'absolute grid size-5 -translate-x-1/2 cursor-crosshair touch-none place-items-center rounded-full border border-line-strong bg-surface text-muted shadow-pop hover:border-accent hover:bg-accent hover:text-accent-fg',
            !selected && 'opacity-0 group-hover/block:opacity-100 focus-visible:opacity-100',
          )}
          // Centred on the bottom edge, outside the block's 1 px border.
          style={{ left: act.w / 2 - 1, bottom: -11 }}
          onClick={(event) => event.stopPropagation()}
          onPointerDown={onHandle}
        >
          <Plus className="size-3" />
        </button>
      )}
    </div>
  );
}

/** The selected block's one control. */
interface BlockControl {
  readonly kind: 'remove' | 'override' | 'removeOverride';
  readonly label: string;
  readonly run: (element: Element) => void;
}

/** The whole graph at a glance; shows where the view is and moves it. */
function Thumbnail({
  layout,
  scroller,
}: {
  readonly layout: ActLayout;
  readonly scroller: RefObject<HTMLDivElement | null>;
}): ReactElement | null {
  const [view, setView] = useState({ left: 0, top: 0, width: 0, height: 0 });
  useEffect(() => {
    const element = scroller.current;
    if (!element) return;
    const update = () =>
      setView({
        left: element.scrollLeft,
        top: element.scrollTop,
        width: element.clientWidth,
        height: element.clientHeight,
      });
    update();
    element.addEventListener('scroll', update, { passive: true });
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => {
      element.removeEventListener('scroll', update);
      observer.disconnect();
    };
  }, [scroller, layout]);
  // Only for a graph well beyond the view, so that it does not cover one that nearly fits.
  if (
    view.width === 0 ||
    (layout.width <= view.width * 1.25 && layout.height <= view.height * 1.25)
  )
    return null;
  // Small on a narrow window, where it would cover the graph.
  const box = Math.min(180, view.width * 0.3);
  const scale = Math.min(box / layout.width, (box * 0.9) / layout.height);
  const w = layout.width * scale;
  const h = layout.height * scale;
  const moveTo = (event: ReactPointerEvent<SVGSVGElement>) => {
    const element = scroller.current;
    if (!element) return;
    const box = event.currentTarget.getBoundingClientRect();
    element.scrollTo({
      left: (event.clientX - box.left) / scale - view.width / 2,
      top: (event.clientY - box.top) / scale - view.height / 2,
    });
  };
  return (
    <svg
      role="img"
      aria-label="Whole graph"
      width={w}
      height={h}
      className="absolute right-3 bottom-3 cursor-pointer touch-none rounded-md border border-line bg-surface/90 shadow-pop"
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        moveTo(event);
      }}
      onPointerMove={(event) => {
        if (event.buttons !== 0) moveTo(event);
      }}
    >
      {[...layout.acts.values()].map((act) => (
        <rect
          key={act.node.id}
          x={act.x * scale}
          y={act.y * scale}
          width={act.w * scale}
          height={act.h * scale}
          rx={1}
          className="fill-line-strong"
        />
      ))}
      <rect
        x={view.left * scale}
        y={view.top * scale}
        width={Math.min(view.width, layout.width) * scale}
        height={Math.min(view.height, layout.height) * scale}
        className="fill-none stroke-fg"
        strokeWidth={1}
      />
    </svg>
  );
}

const corners = (points: readonly (readonly [number, number])[]): string => {
  // Orthogonal lines with small rounded corners.
  const r = 5;
  let d = `M${points[0]![0]},${points[0]![1]}`;
  for (let i = 1; i < points.length; i++) {
    const [x, y] = points[i]!;
    const next = points[i + 1];
    if (!next) {
      d += ` L${x},${y}`;
      break;
    }
    const [px, py] = points[i - 1]!;
    const inX = Math.sign(x - px);
    const inY = Math.sign(y - py);
    const outX = Math.sign(next[0] - x);
    const outY = Math.sign(next[1] - y);
    const rr = Math.min(
      r,
      Math.abs(x - px) / 2 || r,
      Math.abs(y - py) / 2 || r,
      Math.abs(next[0] - x) / 2 || r,
    );
    d += ` L${x - inX * rr},${y - inY * rr} Q${x},${y} ${x + outX * rr},${y + outY * rr}`;
  }
  return d;
};

/** A line of the flow, by its acts. */
export interface LineKey {
  readonly owner: string;
  readonly from: string;
  readonly to: string;
}

/** The point halfway along a line. */
function halfway(points: readonly (readonly [number, number])[]): [number, number] {
  const lengths = points
    .slice(1)
    .map((p, i) => Math.hypot(p[0] - points[i]![0], p[1] - points[i]![1]));
  let left = lengths.reduce((a, b) => a + b, 0) / 2;
  for (const [i, length] of lengths.entries()) {
    if (left <= length) {
      const [x0, y0] = points[i]!;
      const [x1, y1] = points[i + 1]!;
      const t = length === 0 ? 0 : left / length;
      return [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t];
    }
    left -= length;
  }
  return [points[0]![0], points[0]![1]];
}

type Editing =
  | { readonly kind: 'field'; readonly edit: FieldEdit }
  | { readonly kind: 'text'; readonly node: FlowNode; readonly spot: Spot }
  | {
      readonly kind: 'add';
      readonly after: FlowNode;
      readonly before?: FlowNode | undefined;
      readonly spot: Spot;
    };

export function ActGraph({
  outline,
  readings,
  owner,
  rootId,
  selection,
  onSelect,
  onRemove,
  line,
  onLine,
}: {
  readonly outline: ModelOutline;
  readonly readings: ModelReadings;
  readonly owner: ActOwner;
  readonly rootId: string;
  readonly selection: ElementKey | undefined;
  readonly onSelect: (key: ElementKey | undefined) => void;
  readonly onRemove: (key: ElementKey, element: Element) => void;
  /** The line selected, if one is. */
  readonly line: LineKey | undefined;
  readonly onLine: (line: LineKey | undefined) => void;
}): ReactElement {
  const editor = useEditor();
  const rootKey = actKey(owner.key, rootId);
  const graphReadings = readings.graph(rootKey);
  // Where this rule was drawn since it was opened: edits keep that shape.
  const [drawing] = useState(() => new Drawing());
  const layout = useMemo(
    () =>
      drawing.lay(owner.graph, rootKey, rootId, (node, width) =>
        blockHeight(graphReadings.get(node)!, width),
      ),
    [drawing, owner, rootId, rootKey, graphReadings],
  );
  const scopes = useMemo(() => scopesOf(layout), [layout]);
  const marks = useMemo(() => marksOf(layout), [layout]);
  /** The acts a flow reaches: only those have a port to go on from. */
  const flowing = useMemo(() => reachedByRoots(owner.graph), [owner]);
  /** The act of this graph a key names, if it is one. */
  const nodeOf = (key: ElementKey | undefined): FlowNode | undefined => {
    const at = key === undefined ? undefined : parseActKey(key);
    const node = at?.owner === owner.key ? owner.graph.nodes.get(at.path) : undefined;
    return node && layout.acts.has(node) ? node : undefined;
  };
  const selectedNode = nodeOf(selection);
  const scopeColours = useMemo(
    () => new Map(scopes.map((scope) => [scope.node.id, scope.colour])),
    [scopes],
  );
  const colourOf = (selection: string | undefined) =>
    selection === undefined ? undefined : scopeColours.get(selection);
  /**
   * The flow through the selected act: what leads to it from the root, and
   * what follows it that nothing else leads to. Its lines are in the accent.
   */
  const flow = useMemo(() => {
    const found = new Set<FlowNode>();
    if (!selectedNode) return found;
    const up = (node: FlowNode) => {
      if (found.has(node) || !layout.acts.has(node)) return;
      found.add(node);
      for (const source of node.sources) up(source);
    };
    up(selectedNode);
    const ancestors = new Set(found);
    for (const node of owner.graph.ordered) {
      if (!layout.acts.has(node) || found.has(node)) continue;
      const sources = node.sources.filter((source) => layout.acts.has(source));
      if (
        sources.length > 0 &&
        sources.every(
          (source) => found.has(source) && (source === selectedNode || !ancestors.has(source)),
        )
      )
        found.add(node);
    }
    return found;
  }, [selectedNode, layout, owner]);
  const [doomed, setDoomed] = useState<ReadonlySet<string>>();
  const [hovered, setHovered] = useState<ElementKey>();
  const hover: Hover = { element: hovered, onHover: setHovered };
  const scroller = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const [armed, setArmed] = useState<string>();
  const [editing, setEditing] = useState<Editing>();
  const [drag, setDrag] = useState<{ x0: number; y0: number; x: number; y: number }>();
  const evaluates = useMemo(() => {
    const reader = new ActReader(outline, owner);
    return [...graphReadings.keys()]
      .filter((node) => node.act.kind === 'evaluate')
      .map((node) => ({ node, text: reader.evaluateText(node) }));
  }, [graphReadings, outline, owner]);
  const shownLine = line?.owner === owner.key ? line : undefined;
  /** A picker closed: the field it was open for is no longer marked. */
  const closeEditing = () => {
    setEditing(undefined);
    setArmed(undefined);
  };

  // A newly shown graph starts at its root, which a fan-out centres over what it leads to.
  useLayoutEffect(() => {
    const element = scroller.current;
    const root = [...layout.acts.values()].find((act) => act.row === 0);
    if (!element) return;
    const left = root ? root.x + root.w / 2 - element.clientWidth / 2 : 0;
    element.scrollTo({ left: Math.max(0, left), top: 0 });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once for each graph shown, not on each edit
  }, [rootKey]);

  // A field armed for editing is let go when the graph changes, since fields move.
  const [armedIn, setArmedIn] = useState(owner);
  if (armedIn !== owner) {
    setArmedIn(owner);
    setArmed(undefined);
  }

  // Bring a selected act into view.
  useEffect(() => {
    if (!selectedNode) return;
    const act = layout.acts.get(selectedNode);
    const element = scroller.current;
    if (!act || !element) return;
    const outside =
      act.x < element.scrollLeft ||
      act.y < element.scrollTop ||
      act.x + act.w > element.scrollLeft + element.clientWidth ||
      act.y + act.h > element.scrollTop + element.clientHeight;
    if (outside) {
      element.scrollTo({
        left: act.x + act.w / 2 - element.clientWidth / 2,
        top: act.y + act.h / 2 - element.clientHeight / 2,
        behavior: 'smooth',
      });
    }
  }, [selectedNode, layout]);

  const problemsOf = (node: FlowNode): ActProblem[] =>
    (editor?.problems.get(actKey(owner.key, node.id)) ?? []).map((diagnostic) => ({
      field: placeOf(diagnostic.path).field,
      severity: diagnostic.severity,
      message: diagnostic.message,
    }));

  // What the level takes from below is shown as it runs, and not edited here.
  const lockedNode = (node: FlowNode) => editor?.locked(actPath(owner.key, node.id)) !== false;
  const actionsFor = (node: FlowNode): FieldActions | undefined =>
    editor && !lockedNode(node)
      ? {
          armed,
          onArm: setArmed,
          onEdit: (slot, element) =>
            setEditing({ kind: 'field', edit: { owner, node, slot, spot: spotOf(element) } }),
        }
      : undefined;

  /** The selected block's one control: remove it, override it, or remove its override. */
  const controlOf = (node: FlowNode): BlockControl | undefined => {
    if (!editor) return undefined;
    const path = actPath(owner.key, node.id);
    if (editor.overridden(path) || editor.locked(path)) {
      const kind = editor.overridden(path) ? 'removeOverride' : 'override';
      return {
        kind,
        label: kind === 'override' ? 'Override' : 'Remove override',
        run: (element) => attempt(editor, spotOf(element), { kind, path }),
      };
    }
    return {
      kind: 'remove',
      label: 'Remove',
      run: (element) => onRemove(actKey(owner.key, node.id), element),
    };
  };

  /** The handle under a selected block: a click adds an act after it, a drag connects it to another. */
  const onHandle = (node: FlowNode) => (event: ReactPointerEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    event.preventDefault();
    const handle = event.currentTarget;
    const box = content.current?.getBoundingClientRect();
    if (!box) return;
    const start = { x: event.clientX, y: event.clientY };
    // The new line leaves from the port's centre.
    const port = handle.getBoundingClientRect();
    const x0 = port.left + port.width / 2 - box.left;
    const y0 = port.top + port.height / 2 - box.top;
    let moved = false;
    const move = (e: PointerEvent) => {
      if (!moved && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 4) moved = true;
      if (moved)
        setDrag({
          x0,
          y0,
          x: e.clientX - box.left,
          y: e.clientY - box.top,
        });
    };
    const up = (e: PointerEvent) => {
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', up);
      setDrag(undefined);
      if (!moved) {
        setEditing({ kind: 'add', after: node, spot: spotOf(handle) });
        return;
      }
      const to = document
        .elementFromPoint(e.clientX, e.clientY)
        ?.closest('[data-act]')
        ?.getAttribute('data-act');
      if (!to || to === node.id) return;
      attempt(
        editor,
        { x: e.clientX, y: e.clientY, w: 0, h: 0 },
        { kind: 'connect', acts: actsPath(owner.key), from: node.id, to },
      );
    };
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
  };

  const lineControls = (() => {
    if (!shownLine || !editor) return undefined;
    const found = layout.lines.find(
      (l) => l.from.id === shownLine.from && l.to.id === shownLine.to,
    );
    if (!found) return undefined;
    const [x, y] = halfway(found.points);
    return { found, x, y };
  })();

  return (
    <div className="relative h-full min-h-0">
      <div
        ref={scroller}
        className="h-full overflow-auto bg-bg scrollbar-thin"
        onClick={() => {
          setArmed(undefined);
          onLine(undefined);
          onSelect(undefined);
        }}
      >
        <div
          ref={content}
          className="relative"
          style={{ width: layout.width, height: layout.height }}
        >
          <svg
            className="pointer-events-none absolute inset-0"
            width={layout.width}
            height={layout.height}
            aria-hidden="true"
          >
            <defs>
              <marker
                id="act-arrow"
                viewBox="0 0 8 8"
                refX="7"
                refY="4"
                markerWidth="7"
                markerHeight="7"
                orient="auto-start-reverse"
              >
                <path d="M0,0 L8,4 L0,8 z" className="fill-line-strong" />
              </marker>
              <marker
                id="act-arrow-strong"
                viewBox="0 0 8 8"
                refX="7"
                refY="4"
                markerWidth="7"
                markerHeight="7"
                orient="auto-start-reverse"
              >
                <path d="M0,0 L8,4 L0,8 z" className="fill-accent" />
              </marker>
              <marker
                id="act-arrow-gone"
                viewBox="0 0 8 8"
                refX="7"
                refY="4"
                markerWidth="7"
                markerHeight="7"
                orient="auto-start-reverse"
              >
                <path d="M0,0 L8,4 L0,8 z" className="fill-danger" />
              </marker>
            </defs>
            {layout.lines.map((l) => {
              // The selected line, and the flow through the selected act, are in the accent;
              // what a removal would take, in red.
              const chosen = shownLine?.from === l.from.id && shownLine.to === l.to.id;
              const gone = doomed !== undefined && (doomed.has(l.from.id) || doomed.has(l.to.id));
              const strong = chosen || (flow.has(l.from) && flow.has(l.to));
              const d = corners(l.points);
              const arrow = `url(#${gone ? 'act-arrow-gone' : strong ? 'act-arrow-strong' : 'act-arrow'})`;
              return (
                <g key={`${l.from.id}>${l.to.id}`}>
                  <path
                    d={d}
                    fill="none"
                    className={
                      gone ? 'stroke-danger' : strong ? 'stroke-accent' : 'stroke-line-strong'
                    }
                    strokeWidth={chosen ? 2.5 : 1.5}
                    markerEnd={arrow}
                  />
                  {editor && (
                    <path
                      d={d}
                      fill="none"
                      stroke="transparent"
                      strokeWidth={12}
                      className="cursor-pointer"
                      style={{ pointerEvents: 'stroke' }}
                      onClick={(event) => {
                        event.stopPropagation();
                        setArmed(undefined);
                        onLine({ owner: owner.key, from: l.from.id, to: l.to.id });
                      }}
                    />
                  )}
                </g>
              );
            })}
            {drag && (
              <line
                x1={drag.x0}
                y1={drag.y0}
                x2={drag.x}
                y2={drag.y}
                className="stroke-accent"
                strokeWidth={1.5}
                strokeDasharray="4 3"
              />
            )}
          </svg>
          {[...layout.acts.values()].map((act) => (
            <Block
              key={act.node.id}
              act={act}
              reading={graphReadings.get(act.node)!}
              owner={owner}
              outline={outline}
              selection={selection}
              hover={hover}
              selected={act.node === selectedNode}
              problems={problemsOf(act.node)}
              mark={editor?.markOf(actPath(owner.key, act.node.id))}
              actions={actionsFor(act.node)}
              onSelect={onSelect}
              onSelectionEdit={(element) =>
                setEditing({
                  kind: 'field',
                  edit: {
                    owner,
                    node: act.node,
                    slot: { field: 'selected', role: 'selection' },
                    spot: spotOf(element),
                  },
                })
              }
              onTextEdit={(element) =>
                setEditing({ kind: 'text', node: act.node, spot: spotOf(element) })
              }
              onHandle={flowing.has(act.node) ? onHandle(act.node) : undefined}
              control={controlOf(act.node)}
              scopeColour={scopeColours.get(graphReadings.get(act.node)!.selection)}
              colourOf={colourOf}
              doomed={doomed?.has(act.node.id) ?? false}
              onDoomed={(on) =>
                setDoomed(
                  on && editor ? removedWith(editor, outline, owner, rootId, act.node) : undefined,
                )
              }
            />
          ))}
          {marks.map((mark, i) => (
            <span
              key={i}
              title={mark.title}
              className={cn(
                `scope-${scopeColours.get(mark.select.id) ?? 0}`,
                'pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 rounded-full border bg-surface px-2 text-small leading-[15px] font-semibold',
              )}
              style={{
                left: mark.x,
                top: mark.y,
                borderColor: 'var(--scope-line)',
                color: 'var(--scope-text)',
              }}
            >
              {mark.text}
            </span>
          ))}
          {lineControls && (
            <div
              className="absolute flex -translate-y-1/2 overflow-hidden rounded-full border border-line-strong bg-surface shadow-pop"
              style={{ left: lineControls.x + 8, top: lineControls.y }}
            >
              <button
                type="button"
                aria-label="Add an act between"
                title="Add an act between"
                className="grid size-5 place-items-center text-muted hover:bg-field hover:text-fg"
                onClick={(event) => {
                  event.stopPropagation();
                  setEditing({
                    kind: 'add',
                    after: lineControls.found.from,
                    before: lineControls.found.to,
                    spot: spotOf(event.currentTarget),
                  });
                }}
              >
                <Plus className="size-3" />
              </button>
              <button
                type="button"
                aria-label="Remove the line"
                title="Remove the line"
                className="grid size-5 place-items-center border-l border-line text-muted hover:bg-field hover:text-fg"
                onClick={(event) => {
                  event.stopPropagation();
                  const outcome = attempt(editor, spotOf(event.currentTarget), {
                    kind: 'disconnect',
                    acts: actsPath(owner.key),
                    from: lineControls.found.from.id,
                    to: lineControls.found.to.id,
                  });
                  if (outcome.ok) onLine(undefined);
                }}
              >
                <X className="size-3" />
              </button>
            </div>
          )}
        </div>
      </div>
      <Thumbnail layout={layout} scroller={scroller} />
      {editing?.kind === 'field' && (
        <FieldPicker
          edit={editing.edit}
          outline={outline}
          evaluates={evaluates}
          onClose={closeEditing}
        />
      )}
      {editing?.kind === 'text' && (
        <ActText
          outline={outline}
          edit={{ owner, node: editing.node, spot: editing.spot }}
          onClose={closeEditing}
        />
      )}
      {editing?.kind === 'add' && (
        <AddActMenu
          owner={owner}
          outline={outline}
          after={editing.after}
          before={editing.before}
          spot={editing.spot}
          onAdded={(path) => {
            onLine(undefined);
            onSelect(placeOf(path).key);
          }}
          onClose={closeEditing}
        />
      )}
    </div>
  );
}
