// SPDX-License-Identifier: EPL-2.0
//
// One root act's graph, drawn: blocks and fields as positioned HTML, lines as
// SVG, at one scale. A selection scope is a region in its colour, labelled,
// with the choice marked where the flow leaves it.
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
import { BLOCK_W, LANE_W, layoutActs, type ActLayout, type PlacedAct } from './layout';
import {
  blockHeight,
  FIELD_H,
  HEADER_H,
  isReference,
  LINE_H,
  linesOf,
  NOTE_H,
  ofWidth,
  PAD_X,
  PAD_Y,
} from './metrics';
import { actKey, type ActOwner, type ElementKey, type ModelOutline } from './outline';
import { actPath, actsPath, placeOf } from './paths';
import type { FieldType, Reading, Slot, Token } from './reading';
import { relatedInGraph, type ModelReadings } from './relations';

const SCOPE_COLOURS = 6;
const REGION_PAD = { x: 10, top: 22, bottom: 10 };

interface Scope {
  readonly node: FlowNode;
  readonly colour: number;
  readonly label: string;
  /** The region's outline: one box, or a box per member where another act sits inside the hull. */
  readonly boxes: readonly { x: number; y: number; w: number; h: number }[];
}

interface ChoiceMark {
  readonly x: number;
  readonly y: number;
  readonly text: string;
  readonly colour: number;
  readonly title: string;
}

const CHOICE_WORDS = {
  one: 'one',
  all: 'all',
  nearest: 'nearest',
  minimize: 'minimize',
  maximize: 'maximize',
  draw: 'draw',
  sample: 'sample',
} as const;

const CHOICE_TITLES = {
  one: 'One agent is chosen from the set',
  all: 'Every agent of the set is chosen',
  nearest: 'The nearest agent of the set is chosen',
  minimize: 'The agent of the set with the least value is chosen',
  maximize: 'The agent of the set with the greatest value is chosen',
  draw: 'A number of draws from the set, with replacement',
  sample: 'A number of different agents of the set',
} as const;

function scopesOf(layout: ActLayout): {
  scopes: Scope[];
  colours: Map<string, number>;
  marks: ChoiceMark[];
} {
  const colours = new Map<string, number>();
  const scopes: Scope[] = [];
  const marks: ChoiceMark[] = [];
  const placed = [...layout.acts.values()];
  for (const act of placed) {
    const node = act.node;
    if (node.role !== 'select' && node.role !== 'create') continue;
    const members = node.region
      ? placed.filter((other) => node.region!.members.has(other.node))
      : [act];
    const box = (list: readonly PlacedAct[]) => {
      const x = Math.min(...list.map((m) => m.x)) - REGION_PAD.x;
      const y = Math.min(...list.map((m) => m.y)) - REGION_PAD.top;
      const right = Math.max(...list.map((m) => m.x + m.w)) + REGION_PAD.x;
      const bottom = Math.max(...list.map((m) => m.y + m.h)) + REGION_PAD.bottom;
      return { x, y, w: right - x, h: bottom - y };
    };
    const hull = box(members);
    // A colour no scope near this one has, so that neighbours never look alike.
    const near = scopes.filter((other) =>
      other.boxes.some(
        (b) =>
          b.x < hull.x + hull.w + LANE_W &&
          hull.x < b.x + b.w + LANE_W &&
          b.y < hull.y + hull.h + 4 * LINE_H &&
          hull.y < b.y + b.h + 4 * LINE_H,
      ),
    );
    const start = scopes.length % SCOPE_COLOURS;
    let colour = start;
    for (let i = 0; i < SCOPE_COLOURS; i++) {
      const candidate = (start + i) % SCOPE_COLOURS;
      if (!near.some((other) => other.colour === candidate)) {
        colour = candidate;
        break;
      }
    }
    colours.set(node.id, colour);
    const intruded = placed.some(
      (other) =>
        !members.includes(other) &&
        other.x < hull.x + hull.w &&
        hull.x < other.x + other.w &&
        other.y < hull.y + hull.h &&
        hull.y < other.y + other.h,
    );
    scopes.push({
      node,
      colour,
      label: node.act.label ?? node.id,
      boxes: intruded ? members.map((member) => box([member])) : [hull],
    });
    for (const exit of node.region?.exits ?? []) {
      for (const target of exit.node.targets) {
        if (node.region!.members.has(target)) continue;
        const line = layout.lines.find((l) => l.from === exit.node && l.to === target);
        if (!line) continue;
        const [x, y] = line.points[0]!;
        marks.push({
          x,
          y: y + REGION_PAD.bottom,
          text: CHOICE_WORDS[exit.cardinality],
          colour,
          title: CHOICE_TITLES[exit.cardinality],
        });
      }
    }
  }
  return { scopes, colours, marks };
}

/**
 * How a field is marked by what it holds. Colour is kept for selection
 * scopes: every reference to a model element is a faint fill, its kind in
 * the tooltip; an evaluate adds a heavy left edge, as a computed value.
 * Values and functions are plain text.
 */
const REFERENCE = 'rounded-md bg-field px-1.5';
const VALUE = 'rounded-md px-0.5';
const FIELD_FORMS: Readonly<Record<FieldType, string>> = {
  attribute: REFERENCE,
  evaluate: `${REFERENCE} border-l-[3px] border-muted/70`,
  agent: REFERENCE,
  space: REFERENCE,
  selection: REFERENCE,
  act: REFERENCE,
  option: VALUE,
  constant: VALUE,
  literal: VALUE,
  function: VALUE,
};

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

/** What a field does when clicked: select what it names and open its values. */
interface FieldActions {
  readonly armed: string | undefined;
  readonly onArm: (id: string | undefined) => void;
  readonly onEdit: (slot: Slot, element: Element) => void;
}

function Field({
  token,
  width,
  id,
  colours,
  selection,
  problems,
  actions,
  onSelect,
}: {
  readonly token: Extract<Token, { kind: 'field' }>;
  readonly width: number;
  readonly id: string;
  readonly colours: ReadonlyMap<string, number>;
  readonly selection: ElementKey | undefined;
  readonly problems: readonly ActProblem[];
  readonly actions: FieldActions | undefined;
  readonly onSelect: (key: ElementKey) => void;
}): ReactElement {
  const colour = token.selection === undefined ? undefined : colours.get(token.selection);
  const scoped = colour !== undefined;
  const editable = actions !== undefined && token.slot !== undefined;
  const armed = editable && actions.armed === id;
  const edge = problemEdge(problems);
  const style: CSSProperties = {
    width,
    height: FIELD_H,
    // A reference read from a scope, or naming one, takes the same form in the scope's colour.
    ...(scoped && { background: 'var(--scope-field)', color: 'var(--scope-text)' }),
    ...(edge && { boxShadow: edge }),
  };
  const className = cn(
    'flex shrink-0 items-center gap-1 overflow-hidden text-left text-ui whitespace-nowrap font-stretch-semi-condensed',
    FIELD_FORMS[token.type],
    scoped && `scope-${colour}`,
    ((token.element !== undefined && token.element === selection) || armed) &&
      'outline-2 outline-offset-1 outline-accent',
  );
  const title = [token.title, ...problems.map((p) => p.message)].join('\n');
  const content = (
    <>
      {token.of !== undefined && (
        <span
          className="flex shrink-0 items-center gap-1 text-small font-semibold opacity-80"
          style={{ maxWidth: ofWidth(token) + 5 }}
        >
          <span className="min-w-0 truncate">{token.of}</span>
          <span className="h-3 w-px shrink-0 bg-current opacity-40" aria-hidden="true" />
        </span>
      )}
      <span className="min-w-0 truncate">{token.text}</span>
    </>
  );
  if (token.element === undefined && !editable) {
    return (
      <span className={className} style={style} title={title}>
        {content}
      </span>
    );
  }
  const element = token.element;
  return (
    <button
      type="button"
      className={cn(
        className,
        isReference(token.type)
          ? 'hover:brightness-[.96] dark:hover:brightness-125'
          : 'hover:bg-line/60',
      )}
      style={style}
      title={title}
      onClick={(event) => {
        event.stopPropagation();
        if (element !== undefined) onSelect(element);
        if (editable) {
          actions.onArm(id);
          actions.onEdit(token.slot!, event.currentTarget);
        }
      }}
    >
      {content}
    </button>
  );
}

function TokenView({
  token,
  width,
  id,
  colours,
  selection,
  problems,
  actions,
  onSelect,
}: {
  readonly token: Token;
  readonly width: number;
  readonly id: string;
  readonly colours: ReadonlyMap<string, number>;
  readonly selection: ElementKey | undefined;
  readonly problems: readonly ActProblem[];
  readonly actions: FieldActions | undefined;
  readonly onSelect: (key: ElementKey) => void;
}): ReactElement {
  switch (token.kind) {
    case 'field':
      return (
        <Field
          token={token}
          width={width}
          id={id}
          colours={colours}
          selection={selection}
          problems={problemsAt(problems, token.slot)}
          actions={actions}
          onSelect={onSelect}
        />
      );
    case 'symbol': {
      const editable = actions !== undefined && token.slot !== undefined;
      const here = problemsAt(problems, token.slot);
      const className = cn(
        'shrink-0 text-center text-ui text-muted',
        editable && 'rounded hover:bg-line/60 hover:text-fg',
        editable && actions.armed === id && 'outline-2 outline-offset-1 outline-accent',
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
      if (actions !== undefined && token.slot !== undefined)
        return (
          <button
            type="button"
            className="min-w-0 truncate rounded text-left text-large font-semibold tracking-tight hover:bg-line/50"
            onClick={(event) => {
              event.stopPropagation();
              actions.onArm(id);
              actions.onEdit(token.slot!, event.currentTarget);
            }}
          >
            {token.text}
          </button>
        );
      return (
        <span className="min-w-0 truncate text-large font-semibold tracking-tight">
          {token.text}
        </span>
      );
    case 'break':
      return <></>;
  }
}

function Block({
  act,
  reading,
  readingOf,
  owner,
  outline,
  colours,
  selection,
  state,
  problems,
  mark,
  actions,
  onSelect,
  onSelectionEdit,
  onTextEdit,
  onHandle,
  ports,
  onLevel,
}: {
  readonly act: PlacedAct;
  readonly reading: Reading;
  /** The reading of another act of the graph. */
  readonly readingOf: (node: FlowNode) => Reading | undefined;
  readonly owner: ActOwner;
  readonly outline: ModelOutline;
  readonly colours: ReadonlyMap<string, number>;
  readonly selection: ElementKey | undefined;
  readonly state: 'selected' | 'related' | 'dim' | 'plain';
  readonly problems: readonly ActProblem[];
  readonly mark: Mark | undefined;
  readonly actions: FieldActions | undefined;
  readonly onSelect: (key: ElementKey) => void;
  readonly onSelectionEdit: (element: Element) => void;
  readonly onTextEdit: (element: Element) => void;
  readonly onHandle: (event: ReactPointerEvent<HTMLButtonElement>) => void;
  /** Where the act's flows leave its bottom edge, from its left. */
  readonly ports: readonly number[];
  /** Overrides the act, or removes its override; undefined where neither is open. */
  readonly onLevel: ((element: Element) => void) | undefined;
}): ReactElement {
  const node = act.node;
  const key = actKey(owner.key, node.id);
  const isRoot = node.role === 'root';
  const selectionColour = colours.get(reading.selection);
  // The acting agent (the root act's own selection) is the neutral case.
  const selectionNode = owner.graph.nodes.get(reading.selection);
  const acting = isRoot || selectionNode?.role === 'root';
  const selectionLabel = acting
    ? (outline.agents.get(owner.agent)?.label ?? owner.agent)
    : (selectionNode?.act.label ?? reading.selection);
  const lines = linesOf(reading, act.w);
  // What no field shows: the act's own problems, and those of fields not drawn.
  const slots = reading.tokens.flatMap((token) =>
    (token.kind === 'field' || token.kind === 'symbol') && token.slot ? [token.slot] : [],
  );
  const own = problems.filter((p) => !slots.some((slot) => problemsAt([p], slot).length > 0));
  const selectionEditable = actions !== undefined && !isRoot && 'selected' in node.act;
  const armedSelection = actions?.armed === `${node.id}/selected`;
  const dashed = mark?.from !== undefined && !mark.changed;
  // The acting agent is named once, on the root. A scope is named by its region's
  // label, and outside it where the flow comes to it from another selection.
  const selectionShown =
    isRoot ||
    (selectionColour !== undefined &&
      node.region?.select.id !== reading.selection &&
      !node.sources.some(
        (source) =>
          readingOf(source)?.selection === reading.selection &&
          source.region?.select.id !== reading.selection,
      ));
  return (
    <div
      role="group"
      data-act={node.id}
      aria-label={`${reading.kind} ${node.act.label ?? node.id}`}
      className={cn(
        'group/block absolute flex flex-col rounded-md border bg-surface transition-opacity duration-150',
        isRoot ? 'border-line-strong' : 'border-line hover:border-line-strong',
        dashed && 'border-dashed',
        selectionColour !== undefined && `scope-${selectionColour}`,
        state === 'selected' && 'outline-2 outline-offset-1 outline-accent',
        state === 'related' && 'outline-[1.5px] outline-offset-1 outline-fg',
        state === 'dim' && 'opacity-65',
      )}
      style={{
        left: act.x,
        top: act.y,
        width: act.w,
        height: act.h,
        // The selection is the ring alone; a dashed border still says where the act comes from.
        ...(state === 'selected' && !dashed && { borderColor: 'transparent' }),
        padding: `${PAD_Y}px ${PAD_X}px ${PAD_Y}px ${PAD_X + 4}px`,
      }}
      onClick={(event) => {
        event.stopPropagation();
        actions?.onArm(undefined);
        onSelect(key);
      }}
    >
      {/* The edge says which selection the act works on: its scope's colour, or none for the acting agent. */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-[-1px] bottom-[-1px] left-[-1px] w-[4px] rounded-l-md"
        style={{
          background: selectionColour !== undefined ? 'var(--scope-line)' : undefined,
        }}
      />
      <div className="flex w-full items-center gap-2" style={{ height: HEADER_H }}>
        <button
          type="button"
          className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
          onClick={(event) => {
            event.stopPropagation();
            actions?.onArm(undefined);
            onSelect(key);
          }}
          onDoubleClick={(event) => {
            event.stopPropagation();
            if (actions) onTextEdit(event.currentTarget);
          }}
          title={[
            node.act.description ?? node.act.label ?? node.id,
            acting && !isRoot ? `Acting agent · ${selectionLabel}` : undefined,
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
          {mark && <LevelTag mark={mark} active={state === 'selected'} />}
        </button>
        {(selectionShown || selectionEditable) && (
          <button
            type="button"
            className={cn(
              'min-w-0 truncate rounded px-0.5 text-small font-stretch-semi-condensed',
              selectionColour !== undefined ? 'font-semibold' : 'text-muted',
              !selectionShown &&
                state !== 'selected' &&
                'opacity-0 group-hover/block:opacity-100 focus-visible:opacity-100',
              selectionEditable && 'hover:bg-line/50',
              armedSelection && 'opacity-100 outline-2 outline-offset-1 outline-accent',
            )}
            style={selectionColour !== undefined ? { color: 'var(--scope-text)' } : undefined}
            title={acting ? `Acting agent · ${selectionLabel}` : `Selection · ${selectionLabel}`}
            onClick={(event) => {
              event.stopPropagation();
              onSelect(key);
              if (selectionEditable) {
                actions.onArm(`${node.id}/selected`);
                onSelectionEdit(event.currentTarget);
              }
            }}
          >
            {selectionLabel}
          </button>
        )}
      </div>
      {reading.note && (
        <div
          className="truncate text-small leading-4 text-muted italic font-stretch-semi-condensed"
          style={{ height: NOTE_H }}
        >
          {reading.note}
        </div>
      )}
      {lines.map((line, i) => (
        <div key={i} className="flex items-center gap-1" style={{ height: LINE_H }}>
          {line.map(({ token, width }, j) => (
            <TokenView
              key={j}
              id={`${node.id}/${i}/${j}`}
              token={token}
              width={width}
              colours={colours}
              // A selected act's ring already marks it: its own name is not marked again.
              selection={selection === key ? undefined : selection}
              problems={problems}
              actions={actions}
              onSelect={onSelect}
            />
          ))}
        </div>
      ))}
      {onLevel && state === 'selected' && (
        <button
          type="button"
          aria-label={mark?.overrides ? 'Remove override' : 'Override'}
          title={mark?.overrides ? 'Remove override' : 'Override'}
          className="absolute -top-2.5 -right-2.5 grid size-5 place-items-center rounded-full border border-line-strong bg-surface text-muted shadow-pop hover:text-fg"
          onClick={(event) => {
            event.stopPropagation();
            onLevel(event.currentTarget);
          }}
        >
          {mark?.overrides ? <Undo2 className="size-3" /> : <PenLine className="size-3" />}
        </button>
      )}
      {/* Ports where the flows leave: a click adds an act after this one, a drag connects it to another. */}
      {actions &&
        ports.map((x) => (
          <button
            key={x}
            type="button"
            aria-label="Add or connect"
            title="Add an act · drag to connect"
            className={cn(
              'group/port absolute grid size-[17px] -translate-x-1/2 cursor-crosshair touch-none place-items-center',
              state !== 'selected' &&
                'opacity-0 group-hover/block:opacity-100 focus-visible:opacity-100',
            )}
            // Centred on the bottom edge, outside the block's 1 px border.
            style={{ left: x - 1, bottom: -9.5 }}
            onClick={(event) => event.stopPropagation()}
            onPointerDown={onHandle}
          >
            <span
              className={cn(
                'size-[9px] rounded-full border-[1.5px] bg-surface group-hover/port:scale-125 group-hover/port:border-accent group-hover/port:bg-accent',
                state === 'selected' ? 'border-accent' : 'border-line-strong',
              )}
            />
          </button>
        ))}
    </div>
  );
}

/** The whole graph at a glance; shows where the view is and moves it. */
function Thumbnail({
  layout,
  scopes,
  scroller,
}: {
  readonly layout: ActLayout;
  readonly scopes: readonly Scope[];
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
  if (view.width === 0 || (layout.width <= view.width && layout.height <= view.height)) return null;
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
      {scopes.flatMap((scope) =>
        scope.boxes.map((box, i) => (
          <rect
            key={`${scope.node.id}-${i}`}
            className={`scope-${scope.colour}`}
            x={box.x * scale}
            y={box.y * scale}
            width={box.w * scale}
            height={box.h * scale}
            style={{ fill: 'var(--scope-field)' }}
          />
        )),
      )}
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

/**
 * Where each act's flows leave its bottom edge, from its left: each line's
 * start, or the centres of its lanes where it has none.
 */
function portsOf(layout: ActLayout): Map<FlowNode, number[]> {
  const ports = new Map<FlowNode, number[]>();
  for (const act of layout.acts.values()) {
    const starts = layout.lines
      .filter((l) => l.from === act.node)
      .map((l) => l.points[0]![0] - act.x);
    const xs =
      starts.length > 0
        ? starts
        : Array.from({ length: act.hi - act.lo + 1 }, (_, i) => i * LANE_W + BLOCK_W / 2);
    ports.set(
      act.node,
      [...new Set(xs)].sort((a, b) => a - b),
    );
  }
  return ports;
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
  line,
  onLine,
}: {
  readonly outline: ModelOutline;
  readonly readings: ModelReadings;
  readonly owner: ActOwner;
  readonly rootId: string;
  readonly selection: ElementKey | undefined;
  readonly onSelect: (key: ElementKey | undefined) => void;
  /** The line selected, if one is. */
  readonly line: LineKey | undefined;
  readonly onLine: (line: LineKey | undefined) => void;
}): ReactElement {
  const editor = useEditor();
  const rootKey = actKey(owner.key, rootId);
  const graphReadings = readings.graph(rootKey);
  const layout = useMemo(
    () =>
      layoutActs(owner.graph, rootId, (node, width) =>
        blockHeight(graphReadings.get(node)!, width),
      ),
    [owner, rootId, graphReadings],
  );
  const { scopes, colours, marks } = useMemo(() => scopesOf(layout), [layout]);
  const ports = useMemo(() => portsOf(layout), [layout]);
  const shownSelection = selection === rootKey ? undefined : selection;
  const related = useMemo(
    () => relatedInGraph(owner, graphReadings, shownSelection),
    [owner, graphReadings, shownSelection],
  );
  const selectedNode = shownSelection?.startsWith('act:')
    ? [...related].find((node) => actKey(owner.key, node.id) === shownSelection)
    : undefined;
  // The scope the selected act works on, or is: its region is drawn heavier.
  const focusScope = (() => {
    if (!selectedNode) return undefined;
    if (selectedNode.role === 'select' || selectedNode.role === 'create') return selectedNode;
    const reading = graphReadings.get(selectedNode);
    return reading ? owner.graph.nodes.get(reading.selection) : undefined;
  })();
  const scroller = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const [armed, setArmed] = useState<string>();
  const [editing, setEditing] = useState<Editing>();
  const [drag, setDrag] = useState<{ x0: number; y0: number; x: number; y: number }>();
  const evaluates = useMemo(
    () => [...graphReadings.keys()].filter((node) => node.act.kind === 'evaluate'),
    [graphReadings],
  );
  const shownLine = line?.owner === owner.key ? line : undefined;

  // A newly shown graph starts at its root.
  useLayoutEffect(() => {
    scroller.current?.scrollTo({ left: 0, top: 0 });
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

  const stateOf = (node: FlowNode): 'selected' | 'related' | 'dim' | 'plain' => {
    if (!shownSelection) return 'plain';
    if (actKey(owner.key, node.id) === shownSelection) return 'selected';
    if (related.has(node)) return 'related';
    return related.size > 0 ? 'dim' : 'plain';
  };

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

  /** Overrides a locked act, or removes an act's override. */
  const levelAction = (node: FlowNode): ((element: Element) => void) | undefined => {
    const path = actPath(owner.key, node.id);
    if (!editor || !(editor.overridden(path) || editor.locked(path))) return undefined;
    const kind = editor.overridden(path) ? 'removeOverride' : 'override';
    return (element) => attempt(editor, spotOf(element), { kind, path });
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
            </defs>
            {scopes.flatMap((scope) =>
              scope.boxes.map((box, i) => (
                <rect
                  key={`${scope.node.id}-${i}`}
                  className={`scope-${scope.colour}`}
                  x={box.x}
                  y={box.y}
                  width={box.w}
                  height={box.h}
                  rx={8}
                  style={{ fill: 'var(--scope-fill)', stroke: 'var(--scope-line)' }}
                  strokeWidth={focusScope === scope.node ? 2 : 1}
                />
              )),
            )}
            {layout.lines.map((l) => {
              // The selected line, and the flows of the selected act, are in the accent.
              const chosen = shownLine?.from === l.from.id && shownLine.to === l.to.id;
              const strong =
                chosen ||
                (selectedNode !== undefined && (l.from === selectedNode || l.to === selectedNode));
              const d = corners(l.points);
              return (
                <g key={`${l.from.id}>${l.to.id}`}>
                  <path
                    d={d}
                    fill="none"
                    className={strong ? 'stroke-accent' : 'stroke-line-strong'}
                    strokeWidth={chosen ? 2.5 : 1.5}
                    markerEnd={`url(#${strong ? 'act-arrow-strong' : 'act-arrow'})`}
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
          {scopes.map((scope) => {
            const box = scope.boxes[0]!;
            return (
              <div
                key={scope.node.id}
                className={cn(
                  `scope-${scope.colour}`,
                  'pointer-events-none absolute truncate text-small font-semibold tracking-wide font-stretch-semi-condensed',
                )}
                style={{
                  left: box.x + 10,
                  top: box.y + 3,
                  maxWidth: Math.max(100, box.w - 20),
                  color: 'var(--scope-text)',
                }}
              >
                {scope.label}
              </div>
            );
          })}
          {[...layout.acts.values()].map((act) => (
            <Block
              key={act.node.id}
              act={act}
              reading={graphReadings.get(act.node)!}
              readingOf={(node) => graphReadings.get(node)}
              owner={owner}
              outline={outline}
              colours={colours}
              selection={shownSelection}
              state={stateOf(act.node)}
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
              onHandle={onHandle(act.node)}
              ports={ports.get(act.node) ?? []}
              onLevel={levelAction(act.node)}
            />
          ))}
          {marks.map((mark, i) => (
            <span
              key={i}
              title={mark.title}
              className={cn(
                `scope-${mark.colour}`,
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
      <Thumbnail layout={layout} scopes={scopes} scroller={scroller} />
      {editing?.kind === 'field' && (
        <FieldPicker
          edit={editing.edit}
          outline={outline}
          evaluates={evaluates}
          onClose={() => setEditing(undefined)}
        />
      )}
      {editing?.kind === 'text' && (
        <ActText
          outline={outline}
          edit={{ owner, node: editing.node, spot: editing.spot }}
          onClose={() => setEditing(undefined)}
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
          onClose={() => setEditing(undefined)}
        />
      )}
    </div>
  );
}
