// SPDX-License-Identifier: EPL-2.0
//
// One root act's graph, drawn: blocks and fields as positioned HTML, lines as
// SVG, at one scale. A selection scope is a region in its colour, labelled,
// with the choice marked where the flow leaves it.
import type { FlowNode } from '@metascape/spec';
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
import { LANE_W, layoutActs, type ActLayout, type PlacedAct } from './layout';
import {
  blockHeight,
  FIELD_H,
  FIELD_W,
  HEADER_H,
  LINE_H,
  linesOf,
  NOTE_H,
  PAD_X,
  PAD_Y,
  tokenWidth,
} from './metrics';
import { actKey, type ActOwner, type ElementKey, type ModelOutline } from './outline';
import type { Reading, Token } from './reading';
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

/** How a field is marked by what it holds. Colour is kept for selection scopes. */
const FIELD_FORMS: Readonly<Record<string, string>> = {
  attribute: 'rounded-[4px] border border-line-strong bg-surface',
  evaluate: 'rounded-[4px] border border-l-[3px] border-line-strong bg-surface',
  agent: 'rounded-full border border-line-strong bg-surface px-2.5',
  space: 'rounded-full border border-dashed border-line-strong bg-surface px-2.5',
  selection: 'rounded-full border bg-surface px-2.5 font-medium',
  act: 'rounded-[4px] border border-dotted border-line-strong bg-surface',
  option: 'rounded-[4px] bg-panel italic',
  constant: 'font-mono text-muted',
  literal: 'font-mono',
  function: 'font-medium',
};

function Field({
  token,
  colours,
  selection,
  onSelect,
}: {
  readonly token: Extract<Token, { kind: 'field' }>;
  readonly colours: ReadonlyMap<string, number>;
  readonly selection: ElementKey | undefined;
  readonly onSelect: (key: ElementKey) => void;
}): ReactElement {
  const colour = token.selection === undefined ? undefined : colours.get(token.selection);
  const scoped = colour !== undefined;
  const style: CSSProperties = {
    width: tokenWidth(token),
    height: FIELD_H,
    ...(scoped && {
      borderColor: 'var(--scope-line)',
      background: 'var(--scope-field)',
      color: 'var(--scope-text)',
    }),
  };
  const className = cn(
    'flex shrink-0 items-center gap-1 overflow-hidden px-1.5 text-left text-xs whitespace-nowrap',
    FIELD_FORMS[token.type],
    scoped && `scope-${colour}`,
    token.element !== undefined &&
      token.element === selection &&
      'outline-2 outline-offset-1 outline-fg',
  );
  const content = (
    <>
      {token.of !== undefined && (
        <span className="max-w-[44px] shrink-0 truncate text-[10px] opacity-75">{token.of}</span>
      )}
      <span className="min-w-0 truncate pr-0.5">{token.text}</span>
    </>
  );
  if (token.element === undefined) {
    return (
      <span className={className} style={style} title={token.title}>
        {content}
      </span>
    );
  }
  const element = token.element;
  return (
    <button
      type="button"
      className={cn(className, 'hover:brightness-95 dark:hover:brightness-125')}
      style={style}
      title={token.title}
      onClick={(event) => {
        event.stopPropagation();
        onSelect(element);
      }}
    >
      {content}
    </button>
  );
}

function TokenView({
  token,
  colours,
  selection,
  onSelect,
}: {
  readonly token: Token;
  readonly colours: ReadonlyMap<string, number>;
  readonly selection: ElementKey | undefined;
  readonly onSelect: (key: ElementKey) => void;
}): ReactElement {
  switch (token.kind) {
    case 'field':
      return <Field token={token} colours={colours} selection={selection} onSelect={onSelect} />;
    case 'symbol':
      return (
        <span
          className="shrink-0 text-center font-mono text-xs text-muted"
          style={{ width: tokenWidth(token) }}
          title={token.title}
        >
          {token.text}
        </span>
      );
    case 'word':
      return <span className="shrink-0 text-xs whitespace-nowrap text-muted">{token.text}</span>;
    case 'title':
      return <span className="min-w-0 truncate text-sm font-semibold">{token.text}</span>;
    case 'break':
      return <></>;
  }
}

function Block({
  act,
  reading,
  owner,
  outline,
  colours,
  selection,
  state,
  onSelect,
}: {
  readonly act: PlacedAct;
  readonly reading: Reading;
  readonly owner: ActOwner;
  readonly outline: ModelOutline;
  readonly colours: ReadonlyMap<string, number>;
  readonly selection: ElementKey | undefined;
  readonly state: 'selected' | 'related' | 'dim' | 'plain';
  readonly onSelect: (key: ElementKey) => void;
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
  const lines = linesOf(reading);
  return (
    <div
      role="group"
      aria-label={`${reading.kind} ${node.act.label ?? node.id}`}
      className={cn(
        'absolute flex flex-col rounded-md border bg-surface shadow-[0_1px_1px_oklch(0_0_0/0.04)] transition-opacity',
        isRoot ? 'border-line-strong' : 'border-line',
        state === 'selected' && 'outline-2 outline-offset-1 outline-fg',
        state === 'related' && 'outline-1 outline-offset-1 outline-fg',
        state === 'dim' && 'opacity-40',
      )}
      style={{
        left: act.x,
        top: act.y,
        width: act.w,
        height: act.h,
        padding: `${PAD_Y}px ${PAD_X}px`,
      }}
      onClick={(event) => {
        event.stopPropagation();
        onSelect(key);
      }}
    >
      <button
        type="button"
        className="flex w-full items-center gap-2 text-left text-2xs"
        style={{ height: HEADER_H }}
        onClick={(event) => {
          event.stopPropagation();
          onSelect(key);
        }}
        title={node.act.description ?? node.act.label ?? node.id}
      >
        <span className="shrink-0 font-mono text-faint">{reading.kind}</span>
        <span className="min-w-0 flex-1" />
        <span
          className={cn(
            'min-w-0 truncate',
            selectionColour !== undefined ? `scope-${selectionColour} font-medium` : 'text-muted',
          )}
          style={selectionColour !== undefined ? { color: 'var(--scope-text)' } : undefined}
          title={acting ? `Acting agent · ${selectionLabel}` : `Selection · ${selectionLabel}`}
        >
          {selectionLabel}
        </span>
      </button>
      {reading.note && (
        <div className="truncate text-2xs text-muted italic" style={{ height: NOTE_H }}>
          {reading.note}
        </div>
      )}
      {lines.map((line, i) => (
        <div key={i} className="flex items-center gap-1" style={{ height: LINE_H }}>
          {line.map((token, j) => (
            <TokenView
              key={j}
              token={token}
              colours={colours}
              selection={selection}
              onSelect={onSelect}
            />
          ))}
        </div>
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

export function ActGraph({
  outline,
  readings,
  owner,
  rootId,
  selection,
  onSelect,
}: {
  readonly outline: ModelOutline;
  readonly readings: ModelReadings;
  readonly owner: ActOwner;
  readonly rootId: string;
  readonly selection: ElementKey | undefined;
  readonly onSelect: (key: ElementKey | undefined) => void;
}): ReactElement {
  const rootKey = actKey(owner.key, rootId);
  const graphReadings = readings.graph(rootKey);
  const layout = useMemo(
    () => layoutActs(owner.graph, rootId, (node) => blockHeight(graphReadings.get(node)!)),
    [owner, rootId, graphReadings],
  );
  const { scopes, colours, marks } = useMemo(() => scopesOf(layout), [layout]);
  const shownSelection = selection === rootKey ? undefined : selection;
  const related = useMemo(
    () => relatedInGraph(owner, graphReadings, shownSelection),
    [owner, graphReadings, shownSelection],
  );
  const selectedNode = shownSelection?.startsWith('act:')
    ? [...related].find((node) => actKey(owner.key, node.id) === shownSelection)
    : undefined;
  const scroller = useRef<HTMLDivElement>(null);

  // A newly shown graph starts at its root.
  useLayoutEffect(() => {
    scroller.current?.scrollTo({ left: 0, top: 0 });
  }, [rootKey]);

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

  return (
    <div className="relative h-full min-h-0">
      <div
        ref={scroller}
        className="h-full overflow-auto bg-stage scrollbar-thin"
        onClick={() => onSelect(undefined)}
      >
        <div className="relative" style={{ width: layout.width, height: layout.height }}>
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
                <path d="M0,0 L8,4 L0,8 z" className="fill-fg" />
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
                  rx={10}
                  style={{ fill: 'var(--scope-fill)', stroke: 'var(--scope-line)' }}
                  strokeWidth={1}
                />
              )),
            )}
            {layout.lines.map((line) => {
              const strong =
                selectedNode !== undefined &&
                (line.from === selectedNode || line.to === selectedNode);
              return (
                <path
                  key={`${line.from.id}>${line.to.id}`}
                  d={corners(line.points)}
                  fill="none"
                  className={strong ? 'stroke-fg' : 'stroke-line-strong'}
                  strokeWidth={strong ? 2 : 1.5}
                  markerEnd={`url(#${strong ? 'act-arrow-strong' : 'act-arrow'})`}
                />
              );
            })}
          </svg>
          {scopes.map((scope) => {
            const box = scope.boxes[0]!;
            return (
              <div
                key={scope.node.id}
                className={cn(
                  `scope-${scope.colour}`,
                  'pointer-events-none absolute truncate text-2xs font-semibold',
                )}
                style={{
                  left: box.x + 10,
                  top: box.y + 3,
                  maxWidth: Math.max(FIELD_W, box.w - 20),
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
              owner={owner}
              outline={outline}
              colours={colours}
              selection={shownSelection}
              state={stateOf(act.node)}
              onSelect={onSelect}
            />
          ))}
          {marks.map((mark, i) => (
            <span
              key={i}
              title={mark.title}
              className={cn(
                `scope-${mark.colour}`,
                'pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 rounded-full border bg-surface px-1.5 text-[10px] leading-[14px] font-semibold',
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
        </div>
      </div>
      <Thumbnail layout={layout} scopes={scopes} scroller={scroller} />
    </div>
  );
}
