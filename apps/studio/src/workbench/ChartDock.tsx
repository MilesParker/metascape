// SPDX-License-Identifier: EPL-2.0
import { type RootScape, type ViewSpec } from '@metascape/engine';
import {
  choiceOf,
  isCustomizable,
  isSpatial,
  measureName,
  seriesGrid,
  seriesLabel,
  shownViews,
  STATISTIC_NAMES,
  STATISTIC_SYMBOLS,
  timeUnit,
  toggled,
  ViewBody,
  ViewBoundary,
  withAddedChoice,
  withAddedTitle,
  withChange,
  withNewChart,
  withoutAdded,
  withRemoved,
  withRestored,
  withTitle,
  type ChartChoice,
  type ChartHandle,
  type SeriesGrid,
  type ShownView,
} from '@metascape/react';
import {
  BarChart3,
  ChevronDown,
  Download,
  History,
  LineChart,
  PanelBottom,
  PanelRight,
  Plus,
  Trash2,
} from 'lucide-react';
import { useMemo, useRef, useState, type ReactElement } from 'react';
import { cn } from '../lib/cn';
import { Button } from '../ui/button';
import {
  Input,
  Popover,
  PopoverClose,
  PopoverContent,
  PopoverTrigger,
  Segmented,
  Tip,
} from '../ui/primitives';
import { SectionControls } from './sections';
import type { Session } from './session';
import { useWorkbench } from './store';

/** Saves text as a file in the browser's downloads. */
export function download(name: string, content: Blob | string, type = 'text/csv'): void {
  const blob = typeof content === 'string' ? new Blob([content], { type }) : content;
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** The collected series of a chart as CSV, one line per period. */
export function chartCsv(root: RootScape, ids: readonly string[]): string {
  const unit = timeUnit(root).singular;
  const header = [unit, ...ids.map((id) => seriesLabel(root, id))];
  const quote = (text: string): string =>
    /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  const lines = [header.map(quote).join(',')];
  const columns = ids.map((id) => root.data.values(id));
  for (let i = 0; i < root.data.sampleCount; i++) {
    lines.push([root.data.periods[i]!, ...columns.map((c) => c[i])].join(','));
  }
  return `${lines.join('\n')}\n`;
}

/** Over time or latest values. */
function ChartType({
  value,
  onChange,
}: {
  readonly value: ChartChoice['type'];
  readonly onChange: (type: ChartChoice['type']) => void;
}): ReactElement {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="text-small font-medium text-muted">Show as</span>
      <Segmented
        label="Chart type"
        value={value}
        onChange={onChange}
        options={[
          {
            value: 'timeSeries',
            label: (
              <>
                <LineChart /> Time Series
              </>
            ),
          },
          {
            value: 'bars',
            label: (
              <>
                <BarChart3 /> Histogram
              </>
            ),
          },
        ]}
      />
    </div>
  );
}

/** Every recorded series under its agent, measures down and statistics across, each with a checkbox. */
function SeriesTable({
  grid,
  caption,
  checked,
  onToggle,
  locked,
}: {
  readonly grid: SeriesGrid;
  readonly caption: string;
  readonly checked: ReadonlySet<string>;
  readonly onToggle: (id: string, on: boolean) => void;
  /** A series that cannot be switched off. */
  readonly locked?: (id: string) => boolean;
}): ReactElement {
  // Rows under their agent, agents in order of first appearance.
  const groups = new Map<string, { row: SeriesGrid['rows'][number]; name: string }[]>();
  for (const row of grid.rows) {
    const { group, name } = measureName(row.measure);
    const key = group ?? '';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push({ row, name });
  }
  const columns = grid.statistics.length + 1;
  return (
    <div className="max-h-80 overflow-auto rounded-md border border-line scrollbar-thin">
      <table className="w-full text-small">
        <caption className="sr-only">{caption}</caption>
        <thead className="sticky top-0 z-10 bg-surface">
          <tr className="border-b border-line">
            <th scope="col" className="px-2 py-1.5 text-left font-medium text-muted">
              Measure
            </th>
            {grid.statistics.map((statistic) => (
              <th
                key={statistic}
                scope="col"
                className="w-10 px-1 py-1.5 text-center font-medium text-muted"
              >
                <Tip label={STATISTIC_NAMES[statistic] ?? statistic}>
                  <abbr title={STATISTIC_NAMES[statistic]} className="no-underline">
                    {STATISTIC_SYMBOLS[statistic] ?? statistic}
                  </abbr>
                </Tip>
              </th>
            ))}
          </tr>
        </thead>
        {[...groups].map(([group, rows]) => (
          <tbody key={group}>
            {group && (
              <tr>
                <th
                  scope="colgroup"
                  colSpan={columns}
                  className="px-2 pt-2 pb-0.5 text-left font-semibold"
                >
                  {group}
                </th>
              </tr>
            )}
            {rows.map(({ row, name }) => (
              <tr key={row.measure} className="hover:bg-field">
                <th
                  scope="row"
                  className={cn('py-1 pr-2 text-left font-normal', group ? 'pl-5' : 'pl-2')}
                >
                  {name}
                </th>
                {grid.statistics.map((statistic) => {
                  const series = row.byStatistic.get(statistic);
                  return (
                    <td key={statistic} className="text-center">
                      {series && (
                        <input
                          type="checkbox"
                          className="size-3.5 accent-[var(--accent)]"
                          aria-label={`${STATISTIC_NAMES[statistic] ?? statistic} ${name}${group ? ` (${group})` : ''}`}
                          checked={checked.has(series.id)}
                          disabled={locked?.(series.id) ?? false}
                          onChange={(event) => onToggle(series.id, event.target.checked)}
                        />
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        ))}
      </table>
    </div>
  );
}

/** A chart's name, changed in place: Enter or leaving the field keeps it, Escape puts it back. */
function ChartTitle({
  session,
  view,
}: {
  readonly session: Session;
  readonly view: ShownView;
}): ReactElement {
  const { charts, setCharts } = session;
  const title = view.spec.title;
  const [text, setText] = useState(title);
  const [editing, setEditing] = useState(false);
  const cancelled = useRef(false);
  const shown = editing ? text : title;
  const commit = (): void => {
    setEditing(false);
    if (cancelled.current || text === title) return;
    setCharts(
      view.position !== undefined
        ? withTitle(charts, view.position, text)
        : withAddedTitle(charts, view.addedIndex ?? 0, text),
    );
  };
  return (
    <Input
      quiet
      aria-label="Chart name"
      title={title}
      value={shown}
      className="h-6 min-w-0 flex-1 truncate px-1.5 text-small font-medium"
      onFocus={() => {
        cancelled.current = false;
        setText(title);
        setEditing(true);
      }}
      onChange={(event) => setText(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === 'Enter') event.currentTarget.blur();
        if (event.key === 'Escape') {
          // Leave without keeping the change.
          cancelled.current = true;
          event.currentTarget.blur();
        }
      }}
    />
  );
}

/** A chart's controls: what it shows (its type and series, and its data as CSV), and removing it. */
function ChartControls({
  session,
  view,
}: {
  readonly session: Session;
  readonly view: ShownView;
}): ReactElement {
  const { root, charts, setCharts, entry } = session;
  const spec = view.spec;
  const ids = 'series' in spec ? spec.series : [];
  const saveCsv = (): void =>
    download(
      `${entry.id}-${spec.title.replace(/\W+/g, '-').toLowerCase()}.csv`,
      chartCsv(root, ids),
    );
  const remove = (): void =>
    setCharts(
      view.position !== undefined
        ? withRemoved(charts, view.position)
        : withoutAdded(charts, view.addedIndex ?? 0),
    );
  const removeButton = (
    <Tip label="Remove chart">
      <Button variant="ghost" size="icon-sm" aria-label={`Remove ${spec.title}`} onClick={remove}>
        <Trash2 />
      </Button>
    </Tip>
  );
  if (!isCustomizable(spec)) {
    return (
      <>
        {ids.length > 0 && (
          <Tip label="Download as CSV">
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={`Download ${spec.title} as CSV`}
              onClick={saveCsv}
            >
              <Download />
            </Button>
          </Tip>
        )}
        {removeButton}
      </>
    );
  }
  const choice = choiceOf(spec);
  const grid = seriesGrid(root.data.series);
  const shown = new Set(choice.series);
  const change = (next: ChartChoice): void =>
    setCharts(
      view.position !== undefined
        ? withChange(charts, view.position, next)
        : withAddedChoice(charts, view.addedIndex ?? 0, next),
    );
  return (
    <>
      <Popover>
        <PopoverTrigger asChild>
          <Button
            variant="ghost"
            size="sm"
            className="h-6 gap-0.5 px-1.5"
            aria-label={`Series of ${spec.title}`}
          >
            Series <ChevronDown />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-[min(92vw,420px)] space-y-3">
          <ChartType value={choice.type} onChange={(type) => change({ ...choice, type })} />
          <SeriesTable
            grid={grid}
            caption={`Series shown in ${spec.title}`}
            checked={shown}
            onToggle={(id, on) => change(toggled(choice, id, on))}
            // A chart always keeps at least one series.
            locked={(id) => shown.has(id) && shown.size === 1}
          />
          <div className="flex flex-wrap gap-2">
            {ids.length > 0 && (
              <Button size="sm" onClick={saveCsv}>
                <Download /> CSV
              </Button>
            )}
            {view.customized && view.position !== undefined && (
              <Button
                size="sm"
                onClick={() => setCharts(withChange(charts, view.position!, undefined))}
              >
                Reset
              </Button>
            )}
          </div>
        </PopoverContent>
      </Popover>
      {removeButton}
    </>
  );
}

/** One chart in a card: its title, its one control, and the chart filling the card. */
export function ChartCard({
  session,
  view,
  className,
}: {
  readonly session: Session;
  readonly view: ShownView;
  readonly className?: string;
}): ReactElement {
  const { root, frame, entry } = session;
  const interventions = useWorkbench((state) => state.interventions);
  const ghost = useWorkbench((state) => state.ghost);
  const showGhost = useWorkbench((state) => state.showGhost);
  const spec = view.spec;
  const handle = useRef<ChartHandle>(null);
  const [zoomed, setZoomed] = useState(false);
  const marks = useMemo(
    () => interventions.map((i) => ({ period: i.period, label: i.label })),
    [interventions],
  );
  return (
    <section
      aria-label={spec.title}
      className={cn(
        'flex min-h-0 min-w-0 flex-col rounded-lg bg-ground',
        className,
      )}
    >
      <header className="flex h-8 shrink-0 items-center gap-1 pr-1 pl-1.5">
        <h3 className="flex min-w-0 flex-1">
          <ChartTitle session={session} view={view} />
        </h3>
        {zoomed && (
          <Tip label={`Show every ${timeUnit(root).singular} (double-click)`}>
            <Button
              variant="ghost"
              size="sm"
              className="h-6 px-2"
              onClick={() => handle.current?.showAll()}
            >
              Show all
            </Button>
          </Tip>
        )}
        <ChartControls session={session} view={view} />
      </header>
      <div className={cn('min-h-0 flex-1 px-2 pb-2', spec.type === 'bars' && 'overflow-auto')}>
        <ViewBoundary>
          <ViewBody
            spec={spec}
            root={root}
            frame={frame}
            fit={isSpatial(spec) ? 'contain' : undefined}
            chart={{
              fill: true,
              syncKey: `charts:${entry.id}`,
              ghost: showGhost ? ghost : undefined,
              marks,
              handleRef: handle,
              onZoomedChange: setZoomed,
            }}
          />
        </ViewBoundary>
      </div>
    </section>
  );
}

/** The views a model gives, split into those for the stage and the charts beside it. */
export function splitViews(views: readonly ViewSpec[]): { stage: number[]; charts: number[] } {
  const stage: number[] = [];
  const charts: number[] = [];
  views.forEach((view, i) => {
    if (view.role === 'stage' || (view.role !== 'aside' && isSpatial(view))) stage.push(i);
    else charts.push(i);
  });
  // A model with nothing spatial puts its charts on the stage.
  if (stage.length === 0) return { stage: charts, charts: [] };
  return { stage, charts };
}

/** Adds a chart of chosen series, or puts back a removed chart of the model's own. */
export function AddChart({ session }: { readonly session: Session }): ReactElement {
  const { root, charts, setCharts } = session;
  const grid = seriesGrid(root.data.series);
  const [type, setType] = useState<ChartChoice['type']>('timeSeries');
  const [chosen, setChosen] = useState<readonly string[]>([]);
  const removed = (charts.removed ?? []).filter((p) => root.allViews[p] !== undefined);
  const reset = (open: boolean): void => {
    if (!open) {
      setChosen([]);
      setType('timeSeries');
    }
  };
  return (
    <Popover onOpenChange={reset}>
      <PopoverTrigger asChild>
        <Button size="sm" variant="ghost" aria-label="Add chart">
          <Plus />
          {/* Only the + when the Charts section is too narrow for the words. */}
          <span className="@max-[300px]:hidden">Add chart</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[min(92vw,420px)] space-y-3">
        {removed.length > 0 && (
          <div className="space-y-1">
            <h3 className="text-small font-medium text-muted">Removed</h3>
            <ul>
              {removed.map((position) => (
                <li key={position} className="flex items-center gap-2">
                  <span className="min-w-0 flex-1 truncate text-small">
                    {root.allViews[position]!.title}
                  </span>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-6 px-2"
                    onClick={() => setCharts(withRestored(charts, position))}
                  >
                    Put back
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        )}
        {grid.rows.length > 0 && (
          <>
            <ChartType value={type} onChange={setType} />
            <SeriesTable
              grid={grid}
              caption="Series for the new chart"
              checked={new Set(chosen)}
              onToggle={(id, on) =>
                setChosen(on ? [...chosen, id] : chosen.filter((c) => c !== id))
              }
            />
            <div className="flex justify-end">
              <PopoverClose asChild>
                <Button
                  size="sm"
                  disabled={chosen.length === 0}
                  onClick={() => setCharts(withNewChart(charts, chosen, type))}
                >
                  Add
                </Button>
              </PopoverClose>
            </div>
          </>
        )}
      </PopoverContent>
    </Popover>
  );
}

/** Where the charts sit, and the ways to change it. */
export interface DockPlace {
  /** Beside the views or below them. */
  readonly arrangement: 'beside' | 'below';
  /** Moves the charts to the other side. */
  readonly onArrange: () => void;
  /** The charts take the whole main area; the views are hidden. */
  readonly alone: boolean;
  readonly onAlone: (alone: boolean) => void;
  readonly onHide: () => void;
}

/** The charts beside the stage, in a grid of cards that fills the dock. */
export function ChartDock({
  session,
  place,
}: {
  readonly session: Session;
  readonly place?: DockPlace;
}): ReactElement {
  const { root, charts } = session;
  const ghost = useWorkbench((state) => state.ghost);
  const showGhost = useWorkbench((state) => state.showGhost);
  const setShowGhost = useWorkbench((state) => state.setShowGhost);
  const views = useMemo(() => root.allViews, [root]);
  const { charts: chartIndexes } = splitViews(views);
  const shown = useMemo(
    () =>
      shownViews(views, charts, root).filter(
        (v) => v.position === undefined || chartIndexes.includes(v.position),
      ),
    [views, charts, root, chartIndexes],
  );
  return (
    <div className="flex h-full min-h-0 flex-col bg-bg">
      <div className="@container flex h-10 shrink-0 items-center gap-2 pr-1.5 pl-3">
        <h2 className="font-semibold">Charts</h2>
        <div className="ml-auto flex items-center gap-1">
          {ghost && (
            <Tip label={showGhost ? 'Hide the previous run' : 'Show the previous run'}>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Previous run"
                aria-pressed={showGhost}
                className={cn(
                  'text-muted',
                  showGhost && 'bg-accent-soft text-accent hover:text-accent',
                )}
                onClick={() => setShowGhost(!showGhost)}
              >
                <History />
              </Button>
            </Tip>
          )}
          <AddChart session={session} />
          {place && (
            <div className="flex items-center">
              {!place.alone && (
                <Tip label={place.arrangement === 'beside' ? 'Charts below' : 'Charts beside'}>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={
                      place.arrangement === 'beside'
                        ? 'Put the charts below the views'
                        : 'Put the charts beside the views'
                    }
                    onClick={place.onArrange}
                  >
                    {place.arrangement === 'beside' ? <PanelBottom /> : <PanelRight />}
                  </Button>
                </Tip>
              )}
              <SectionControls
                name="Charts"
                other="Views"
                edge={place.arrangement === 'beside' ? 'right' : 'bottom'}
                alone={place.alone}
                onAlone={place.onAlone}
                onHide={place.onHide}
              />
            </div>
          )}
        </div>
      </div>
      {shown.length === 0 ? (
        <p className="p-6 text-muted">No charts.</p>
      ) : (
        <div className="grid min-h-0 flex-1 auto-rows-[minmax(190px,1fr)] grid-cols-[repeat(auto-fit,minmax(min(100%,340px),1fr))] gap-2 overflow-auto p-2 scrollbar-thin">
          {shown.map((view) => (
            <ChartCard
              key={view.position !== undefined ? `m${view.position}` : `a${view.addedIndex}`}
              session={session}
              view={view}
            />
          ))}
        </div>
      )}
    </div>
  );
}
