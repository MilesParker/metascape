// SPDX-License-Identifier: EPL-2.0
import { Cell, isInspectable, toCss, type Agent, type ViewSpec } from '@metascape/engine';
import {
  continuousAspect,
  historyDepth,
  latticeOf,
  inspectorRows,
  legendOf,
  shownViews,
  timeUnit,
  ViewBody,
  ViewBoundary,
  type CanvasSurfaceHandle,
  type Legend as LegendShown,
} from '@metascape/react';
import { useEffect, useMemo, useRef, useState, type ReactElement, type RefObject } from 'react';
import { cn } from '../lib/cn';
import { Button } from '../ui/button';
import { Tip } from '../ui/primitives';
import { ChartCard, splitViews } from './ChartDock';
import type { Session } from './session';
import { useWorkbench } from './store';

/** The shape (height over width) a view needs on screen. */
export function viewAspect(spec: ViewSpec): number {
  switch (spec.type) {
    case 'grid':
      return latticeOf(spec).height === 1
        ? historyDepth(latticeOf(spec).width) / latticeOf(spec).width
        : latticeOf(spec).height / latticeOf(spec).width;
    case 'continuous':
      return continuousAspect(spec);
    case 'network':
      return 1;
    default:
      return 0.6;
  }
}

/** The title over each view. */
const TILE_HEADER = 32;
/** A key beside its picture: its width, and the gap between them. */
const KEY_WIDTH = 168;
const KEY_GAP = 10;
/** A key under its picture: the height of one line of entries, and the width of one entry. */
const KEY_ROW = 20;
const KEY_ENTRY = 150;
/** Between tiles, and around them. */
const TILE_GAP = 12;
const STAGE_PAD = 10;

/** How the views tile the stage: one arrangement for all, so pictures line up. */
export interface TileLayout {
  readonly columns: number;
  /** Where the keys go, the same for every view. */
  readonly key: 'right' | 'bottom' | 'none';
  /** The size of each view's picture, in pixels. */
  readonly pictures: readonly { readonly width: number; readonly height: number }[];
  /** The smallest picture's area: how good the layout is. */
  readonly score: number;
}

/**
 * Tiles views of these shapes (height over width), with keys of these many
 * entries (0 for none), into a box: the columns and key placement that make
 * the smallest picture as large as it can be.
 */
export function tileLayout(
  aspects: readonly number[],
  keyEntries: readonly number[],
  width: number,
  height: number,
): TileLayout {
  const n = aspects.length;
  const mostEntries = Math.max(0, ...keyEntries);
  const keys: TileLayout['key'][] = mostEntries > 0 ? ['right', 'bottom'] : ['none'];
  let best: TileLayout = { columns: 1, key: keys[0]!, pictures: [], score: -1 };
  for (const key of keys) {
    for (let columns = 1; columns <= Math.max(1, n); columns++) {
      const rows = Math.ceil(n / columns);
      let cellWidth = (width - 2 * STAGE_PAD - (columns - 1) * TILE_GAP) / columns;
      let cellHeight = (height - 2 * STAGE_PAD - (rows - 1) * TILE_GAP) / rows - TILE_HEADER;
      if (key === 'right') cellWidth -= KEY_WIDTH + KEY_GAP;
      if (key === 'bottom') {
        const perLine = Math.max(1, Math.floor(cellWidth / KEY_ENTRY));
        cellHeight -= Math.ceil(mostEntries / perLine) * KEY_ROW + 8;
      }
      const pictures = aspects.map((aspect) => {
        const w = Math.max(0, Math.floor(Math.min(cellWidth, cellHeight / aspect)));
        return { width: w, height: Math.floor(w * aspect) };
      });
      const score = Math.min(...pictures.map((p) => p.width * p.height));
      if (score > best.score * 1.02) best = { columns, key, pictures, score };
    }
  }
  return best;
}

/** A readable name for an agent or cell. */
export function agentTitle(agent: Agent): string {
  // An agent that names its kind reads as "Boid 42" or "Sugar cell (8, 2)".
  if (isInspectable(agent)) {
    return agent instanceof Cell
      ? `${agent.kindLabel} (${agent.x}, ${agent.y})`
      : `${agent.kindLabel} ${agent.id}`;
  }
  let scape: string;
  try {
    scape = agent.scape.name;
  } catch {
    scape = '';
  }
  const record = agent as unknown as { x?: unknown; y?: unknown; cell?: unknown };
  const isCell =
    typeof record.x === 'number' && typeof record.y === 'number' && !('cell' in record);
  if (isCell && Number.isInteger(record.x) && Number.isInteger(record.y)) {
    return `${scape || 'Cell'} (${String(record.x)}, ${String(record.y)})`;
  }
  return `${scape || 'Agent'} #${agent.id}`;
}

function useSize(ref: RefObject<HTMLElement | null>): { width: number; height: number } {
  const [size, setSize] = useState({ width: 0, height: 0 });
  useEffect(() => {
    const element = ref.current;
    if (!element || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setSize({ width: entry.contentRect.width, height: entry.contentRect.height });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);
  return size;
}

/** The legend a view shows: only one that names at least one colour. */
function keyOf(spec: ViewSpec): LegendShown | undefined {
  const legend = legendOf(spec);
  return legend?.entries.some((entry) => entry.label !== undefined) ? legend : undefined;
}

/**
 * What the colours of a view mean, when the model says: the legend its mview declares, or the
 * key its styles make, with the colours the key does not name.
 */
function Key({
  legend,
  placement,
  width,
  height,
}: {
  readonly legend: LegendShown;
  readonly placement: 'right' | 'bottom';
  readonly width: number;
  readonly height: number;
}): ReactElement {
  return (
    <ul
      className={cn(
        'min-w-0 overflow-auto text-small scrollbar-thin',
        placement === 'right' ? 'space-y-1' : 'flex flex-wrap gap-x-4 gap-y-0.5',
      )}
      style={placement === 'right' ? { width, maxHeight: height } : { width }}
    >
      {legend.entries.map((entry, i) => (
        <li key={i} className="flex min-h-4 items-center gap-2">
          <span
            className={cn(
              'size-3 shrink-0 border border-line-strong',
              entry.mark === 'agent' ? 'rounded-full' : 'rounded-[3px]',
            )}
            style={{ background: toCss(entry.color) }}
          />
          <span className="min-w-0 text-pretty">
            {entry.label ?? (entry.mark === 'agent' ? 'Agents' : 'Cells')}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** One view of the world: its title over the picture, and its key against the picture. */
function StageTile({
  session,
  spec,
  stageRef,
  picture,
  keyPlacement,
}: {
  readonly session: Session;
  readonly spec: ViewSpec;
  readonly stageRef: RefObject<HTMLDivElement | null>;
  readonly picture: { readonly width: number; readonly height: number };
  readonly keyPlacement: TileLayout['key'];
}): ReactElement {
  const { root, frame } = session;
  const handle = useRef<CanvasSurfaceHandle>(null);
  const pointer = useRef({ x: 0, y: 0 });
  const [zoomed, setZoomed] = useState(false);
  const selection = useWorkbench((state) => state.selection);
  const spatial = spec.type === 'grid' || spec.type === 'continuous' || spec.type === 'network';
  // Read again at each frame, since the colours the key does not name come and go.
  const legend = keyOf(spec);
  const selected = selection?.root === root ? selection.agent : undefined;

  const relative = (): { x: number; y: number } => {
    const rect = stageRef.current?.getBoundingClientRect();
    return rect
      ? { x: pointer.current.x - rect.left, y: pointer.current.y - rect.top }
      : { x: 0, y: 0 };
  };

  return (
    <section
      aria-label={spec.title}
      className="flex min-w-0 flex-col self-start justify-self-center"
      // Capture, so the position is known before the picture reports what is under it.
      onPointerMoveCapture={(event) => {
        pointer.current = { x: event.clientX, y: event.clientY };
      }}
    >
      <header className="flex h-8 shrink-0 items-center gap-1" style={{ width: picture.width }}>
        <h3
          className="min-w-0 flex-1 truncate text-small font-medium text-muted"
          title={spec.title}
        >
          {spec.title}
          {spec.type === 'grid' && latticeOf(spec).height === 1 && (
            <span className="ml-2 text-faint">· one row per {timeUnit(root).singular}</span>
          )}
        </h3>
        {zoomed && (
          <Tip label="Show the whole view (double-click)">
            <Button variant="ghost" size="sm" onClick={() => handle.current?.reset()}>
              Show all
            </Button>
          </Tip>
        )}
      </header>
      <div className={cn('flex', keyPlacement === 'right' ? 'flex-row' : 'flex-col')}>
        <div className="relative shrink-0" style={{ width: picture.width, height: picture.height }}>
          <ViewBoundary>
            {spatial ? (
              <ViewBody
                spec={spec}
                root={root}
                frame={frame}
                fit="contain"
                zoomable
                handleRef={handle}
                onCameraChange={(camera) => setZoomed(camera.zoom > 1.001)}
                selected={selected}
                onPick={(agent) => useWorkbench.getState().select({ root, agent, ...relative() })}
                onHover={(agent) =>
                  useWorkbench.getState().setHover(agent ? { agent, ...relative() } : undefined)
                }
              />
            ) : null}
          </ViewBoundary>
        </div>
        {legend && keyPlacement !== 'none' && (
          <div
            className={keyPlacement === 'right' ? 'shrink-0' : 'pt-2'}
            style={keyPlacement === 'right' ? { marginLeft: KEY_GAP } : undefined}
          >
            <Key
              legend={legend}
              placement={keyPlacement}
              width={keyPlacement === 'right' ? KEY_WIDTH : picture.width}
              height={picture.height}
            />
          </div>
        )}
      </div>
    </section>
  );
}

/** The live fields of an agent or cell, as label and value. */
export function AgentFields({
  session,
  agent,
  limit,
}: {
  readonly session: Session;
  readonly agent: Agent;
  readonly limit?: number;
}): ReactElement {
  // Whether it is still in the run shows as the note, not as a row that reads
  // like the model's own fields (a Life cell's "alive", say).
  const rows = inspectorRows(agent, session.model.fields)
    .filter((row) => row.key !== 'alive')
    .slice(0, limit);
  return (
    <>
      {!agent.alive && (
        <p className="mb-1.5 rounded bg-warn-soft px-1.5 py-0.5">Gone; last values shown.</p>
      )}
      <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-0.5" data-frame={session.frame}>
        {rows.map((row) => (
          <div key={row.key} className="contents">
            <dt className="truncate text-muted">{row.label}</dt>
            <dd className="text-right tnum">{row.value}</dd>
          </div>
        ))}
      </dl>
    </>
  );
}

const CARD = 'absolute z-20 rounded-md border bg-surface/95 text-small shadow-pop backdrop-blur';
const CARD_WIDTH = 224;

/** Beside a point, flipped near the edges so the card stays inside the box. */
function besidePoint(
  point: { x: number; y: number },
  card: { width: number; height: number },
  bounds: { width: number; height: number },
): { left: number; top: number } {
  const left = point.x + 14 + card.width > bounds.width ? point.x - 14 - card.width : point.x + 14;
  const top =
    point.y + 14 + card.height > bounds.height ? point.y - 14 - card.height : point.y + 14;
  return {
    left: Math.max(4, Math.min(left, bounds.width - card.width - 4)),
    top: Math.max(4, Math.min(top, bounds.height - card.height - 4)),
  };
}

/** A small read-out of the agent or cell under the pointer. */
function HoverCard({
  session,
  bounds,
}: {
  readonly session: Session;
  readonly bounds: { width: number; height: number };
}): ReactElement | null {
  const hover = useWorkbench((state) => state.hover);
  const selection = useWorkbench((state) => state.selection);
  // The picked one already has its card.
  if (!hover || hover.agent === selection?.agent) return null;
  const rows = Math.min(5, inspectorRows(hover.agent, session.model.fields).length);
  const place = besidePoint(hover, { width: CARD_WIDTH, height: 30 + rows * 18 }, bounds);
  return (
    <div
      className={cn(CARD, 'pointer-events-none border-line px-2.5 py-2')}
      style={{ ...place, width: CARD_WIDTH }}
    >
      <p className="mb-1 truncate font-medium">{agentTitle(hover.agent)}</p>
      <AgentFields session={session} agent={hover.agent} limit={5} />
    </div>
  );
}

/**
 * The world, as large as it can be: spatial views tiled to suit their shapes
 * (or charts, for a model with nothing spatial), with the hover card.
 */
export function Stage({ session }: { readonly session: Session }): ReactElement {
  const { root } = session;
  const stageRef = useRef<HTMLDivElement>(null);
  const size = useSize(stageRef);
  const views = useMemo(() => root.allViews, [root]);
  const { stage } = splitViews(views);
  const chartsOnly =
    stage.length > 0 &&
    !stage.some((i) => {
      const t = views[i]!.type;
      return t === 'grid' || t === 'continuous' || t === 'network';
    });
  const shown = stage;
  const layout = tileLayout(
    shown.map((i) => viewAspect(views[i]!)),
    shown.map((i) => keyOf(views[i]!)?.entries.length ?? 0),
    size.width,
    size.height,
  );
  const chartColumns = Math.max(1, Math.min(shown.length, Math.floor(size.width / 420) || 1));
  const chartViews = useMemo(
    () => (chartsOnly ? shownViews(views, session.charts, root) : []),
    [chartsOnly, views, session.charts, root],
  );

  return (
    <div
      ref={stageRef}
      data-stage
      className="relative h-full min-h-0 overflow-hidden bg-bg"
      onPointerLeave={() => useWorkbench.getState().setHover(undefined)}
    >
      {chartsOnly ? (
        <div
          className="grid h-full auto-rows-[minmax(220px,1fr)] gap-2 overflow-auto p-2 scrollbar-thin"
          style={{ gridTemplateColumns: `repeat(${chartColumns}, minmax(0, 1fr))` }}
        >
          {chartViews.map((view) => (
            <ChartCard
              key={view.position !== undefined ? `m${view.position}` : `a${view.addedIndex}`}
              session={session}
              view={view}
            />
          ))}
        </div>
      ) : (
        size.width > 0 && (
          // The tiles as one block in the middle; tiles in a row share their top edge.
          <div
            className="grid h-full content-center justify-center"
            style={{
              gridTemplateColumns: `repeat(${layout.columns}, auto)`,
              gap: TILE_GAP,
              padding: STAGE_PAD,
            }}
          >
            {shown.map((viewIndex, i) => (
              <StageTile
                key={viewIndex}
                session={session}
                spec={views[viewIndex]!}
                stageRef={stageRef}
                picture={layout.pictures[i] ?? { width: 0, height: 0 }}
                keyPlacement={layout.key}
              />
            ))}
          </div>
        )
      )}
      <HoverCard session={session} bounds={size} />
    </div>
  );
}
