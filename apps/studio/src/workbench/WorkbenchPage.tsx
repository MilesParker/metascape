// SPDX-License-Identifier: EPL-2.0
import { useLoaderData, useNavigate } from '@tanstack/react-router';
import { LogOut, X } from 'lucide-react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { Group, Panel, type PanelImperativeHandle } from 'react-resizable-panels';
import { pathPosition, shortName } from '../catalog';
import { DraftBar } from '../drafts/DraftBar';
import type { Draft } from '../drafts/draft';
import { useOptionalDraftState } from '../drafts/registry';
import { runModelOf, type RunModel } from '../drafts/run-model';
import { useCommands, type Command } from '../lib/commands';
import { readLocal, writeLocal } from '../lib/storage';
import { AboutAside, AboutButton, toggleAbout, useAbout } from '../shell/about';
import { toast } from '../shell/toast';
import { DesignButton, ModelMenu, takePlayOnArrival } from '../shell/ModelMenu';
import { BarDivider, TopBar } from '../shell/TopBar';
import { Button } from '../ui/button';
import { ResizeHandle, SHEET, SHEETS } from '../ui/resize-handle';
import {
  Menu,
  MenuContent,
  MenuItem,
  MenuTrigger,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Tip,
} from '../ui/primitives';
import { AboutPanel } from './AboutPanel';
import { ChartDock, download, splitViews } from './ChartDock';
import { autoArrangement, type Arrangement } from './arrangement';
import { ParametersPanel } from './ParametersPanel';
import { RulesPanel } from './RulesPanel';
import { useSession, type Session } from './session';
import { HideButton, SectionControls, SectionStrip, STRIP } from './sections';
import { agentTitle, AgentFields, Stage } from './Stage';
import { useWorkbench, type RailTab } from './store';
import { Transport } from './Transport';
import { mscapeSourceOf } from '@metascape/models/mscape';
import { positionToSpeed, speedToPosition } from '@metascape/react';

function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(
    () => typeof matchMedia === 'function' && matchMedia(query).matches,
  );
  useEffect(() => {
    if (typeof matchMedia !== 'function') return;
    const list = matchMedia(query);
    const change = (): void => setMatches(list.matches);
    list.addEventListener('change', change);
    return () => list.removeEventListener('change', change);
  }, [query]);
  return matches;
}

/**
 * The picked agent or cell, at the head of the side panel, with the fields the hover
 * card shows: the live values of all of them.
 */
function Inspector({ session }: { readonly session: Session }): ReactElement | null {
  const selection = useWorkbench((state) => state.selection);
  const select = useWorkbench((state) => state.select);
  if (selection?.root !== session.root) return null;
  return (
    <section
      aria-label="Inspector"
      className="flex max-h-[40%] shrink-0 flex-col border-b border-line"
    >
      <header className="flex h-10 shrink-0 items-center gap-1 pr-1.5 pl-3">
        <h2 className="min-w-0 flex-1 truncate font-semibold">{agentTitle(selection.agent)}</h2>
        <Tip label="Clear selection" keys="Esc">
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Clear selection"
            onClick={() => select(undefined)}
          >
            <X />
          </Button>
        </Tip>
      </header>
      <div className="min-h-0 overflow-auto px-3 py-2 text-small scrollbar-thin">
        <AgentFields session={session} agent={selection.agent} />
      </div>
    </section>
  );
}

/** The picked agent, then Parameters and Rules in tabs. */
function Rail({
  session,
  onHide,
}: {
  readonly session: Session;
  readonly onHide?: () => void;
}): ReactElement {
  const tab = useWorkbench((state) => state.railTab);
  const setTab = useWorkbench((state) => state.setRailTab);
  const pending = session.parameters.pending.length;
  const changedRules = session.rules.customized;
  const body = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const { model } = useLoaderData({ from: '/models/$modelId' });
  // A rule's name opens it in Design, for a model Design shows.
  const openRule =
    mscapeSourceOf(model) === undefined
      ? undefined
      : (source: string) =>
          void navigate({
            to: '/models/$modelId/design',
            params: { modelId: session.entry.id },
            search: { act: source },
          });

  // A new model starts at the top of each tab, whatever the router restores.
  useLayoutEffect(() => {
    const reset = (): void => {
      body.current?.querySelectorAll<HTMLElement>('[data-rail-scroll]').forEach((element) => {
        element.scrollTop = 0;
      });
    };
    reset();
    const frame = requestAnimationFrame(reset);
    return () => cancelAnimationFrame(frame);
  }, [session.entry.id, tab]);

  return (
    <aside ref={body} aria-label="Model controls" className="flex h-full min-h-0 flex-col bg-bg">
      <Inspector session={session} />
      <Tabs
        value={tab}
        onValueChange={(next) => setTab(next as RailTab)}
        className="flex min-h-0 flex-1 flex-col"
      >
        <div className="flex h-10 shrink-0 items-stretch px-1.5">
          <TabsList aria-label="Model controls" className="-mb-px">
            <TabsTrigger value="parameters">
              Parameters
              {pending > 0 && (
                <span
                  className="size-1.5 rounded-full bg-warn"
                  aria-label={`${pending} waiting for a restart`}
                />
              )}
            </TabsTrigger>
            <TabsTrigger value="rules">
              Rules
              {changedRules && (
                <span className="size-1.5 rounded-full bg-accent" aria-label="changed" />
              )}
            </TabsTrigger>
          </TabsList>
          {onHide && (
            <div className="my-auto ml-auto">
              <HideButton name="Parameters and rules" edge="right" keys="B" onHide={onHide} />
            </div>
          )}
        </div>
        <TabsContent value="parameters" className="min-h-0 flex-1 outline-none">
          <ParametersPanel
            controller={session.parameters}
            runs={
              session.runs.length > 0
                ? {
                    names: session.runs.map((setup) => setup.name),
                    current: session.run,
                    choose: session.chooseRun,
                  }
                : undefined
            }
          />
        </TabsContent>
        <TabsContent value="rules" className="min-h-0 flex-1 outline-none">
          <RulesPanel controller={session.rules} onOpen={openRule} />
        </TabsContent>
      </Tabs>
    </aside>
  );
}

function copyLink(): void {
  void navigator.clipboard
    ?.writeText(window.location.href)
    .then(() => toast('Link copied'))
    .catch(() => toast('Copy failed; use the address bar', 'info'));
}

function saveImage(session: Session): void {
  // The first view shown; one shown alone when the user chose one.
  const canvas = document.querySelector<HTMLCanvasElement>('[data-stage] canvas');
  if (!canvas) {
    toast('No image to save', 'info');
    return;
  }
  const out = document.createElement('canvas');
  out.width = canvas.width;
  out.height = canvas.height;
  const context = out.getContext('2d');
  if (!context) return;
  context.fillStyle = getComputedStyle(canvas).getPropertyValue('--bg') || '#111';
  context.fillRect(0, 0, out.width, out.height);
  context.drawImage(canvas, 0, 0);
  out.toBlob((blob) => {
    if (blob) download(`${session.entry.id}-${session.root.period}.png`, blob);
  });
}

function ExportMenu({ session }: { readonly session: Session }): ReactElement {
  return (
    <Menu>
      <MenuTrigger asChild>
        <Button variant="ghost" size="sm">
          Export
        </Button>
      </MenuTrigger>
      <MenuContent align="end">
        <MenuItem onSelect={copyLink}>Copy link</MenuItem>
        <MenuItem onSelect={() => saveImage(session)}>Image (PNG)</MenuItem>
        <MenuItem
          onSelect={() => download(`${session.entry.id}-data.csv`, session.root.data.toCSV())}
        >
          Data (CSV)
        </MenuItem>
      </MenuContent>
    </Menu>
  );
}

/** Keyboard and palette commands of the Workbench. */
function useWorkbenchCommands(session: Session, toggleRail: () => void): void {
  const { runner, entry } = session;
  const navigate = useNavigate();
  const position = pathPosition(entry);
  const running = session.snapshot.state === 'running';
  const speedBy = (steps: number): void => {
    const next = Math.max(0, Math.min(100, speedToPosition(runner.iterationsPerSecond) + steps));
    runner.setSpeed(positionToSpeed(next));
  };
  const commands: Command[] = [
    {
      id: 'play',
      label: running ? 'Pause' : 'Play',
      group: 'Run',
      keys: 'space',
      enabled: session.snapshot.state !== 'stopped',
      run: () => (running ? runner.pause() : runner.start()),
    },
    { id: 'step', label: 'Step', group: 'Run', keys: '.', run: () => runner.step() },
    {
      id: 'step-arrow',
      label: 'Step',
      group: 'Run',
      keys: 'arrowright',
      hidden: true,
      run: () => runner.step(),
    },
    { id: 'restart', label: 'Restart', group: 'Run', keys: 'r', run: session.restart },
    {
      id: 'reseed',
      label: 'Restart with a new seed',
      group: 'Run',
      keys: 'shift+r',
      run: () => session.reseed(),
    },
    { id: 'slower', label: 'Slower', group: 'Run', keys: '[', run: () => speedBy(-10) },
    { id: 'faster', label: 'Faster', group: 'Run', keys: ']', run: () => speedBy(10) },
    {
      id: 'present',
      label: session.present ? 'Stop presenting' : 'Present',
      group: 'View',
      keys: 'shift+p',
      keywords: 'projector teach',
      run: () => session.setPresent(!session.present),
    },
    { id: 'rail', label: 'Side panel', group: 'View', keys: 'b', run: toggleRail },
    {
      id: 'fullscreen',
      label: 'Full screen',
      group: 'View',
      keys: 'f',
      run: () => void document.querySelector<HTMLElement>('[data-stage]')?.requestFullscreen?.(),
    },
    {
      id: 'escape',
      label: 'Clear selection',
      group: 'View',
      keys: 'escape',
      hidden: true,
      run: () => {
        const state = useWorkbench.getState();
        if (state.selection) state.select(undefined);
        else if (session.present) session.setPresent(false);
      },
    },
    {
      id: 'about',
      label: 'About',
      group: 'View',
      keys: 'i',
      run: toggleAbout,
    },
    {
      id: 'tab-parameters',
      label: 'Parameters',
      group: 'View',
      keys: 'p',
      run: () => useWorkbench.getState().setRailTab('parameters'),
    },
    {
      id: 'tab-rules',
      label: 'Rules',
      group: 'View',
      keys: 'u',
      run: () => useWorkbench.getState().setRailTab('rules'),
    },
    { id: 'share', label: 'Copy link', group: 'Export', keys: 'shift+c', run: copyLink },
    { id: 'export-image', label: 'Image (PNG)', group: 'Export', run: () => saveImage(session) },
    {
      id: 'export-csv',
      label: 'Data (CSV)',
      group: 'Export',
      run: () => download(`${entry.id}-data.csv`, session.root.data.toCSV()),
    },
  ];
  if (position?.previous) {
    const id = position.previous.id;
    commands.push({
      id: 'previous',
      label: `Previous: ${shortName(position.previous)}`,
      group: 'Models',
      keys: 'shift+arrowleft',
      run: () => void navigate({ to: '/models/$modelId', params: { modelId: id }, search: {} }),
    });
  }
  if (position?.next) {
    const id = position.next.id;
    commands.push({
      id: 'next',
      label: `Next: ${shortName(position.next)}`,
      group: 'Models',
      keys: 'shift+arrowright',
      run: () => void navigate({ to: '/models/$modelId', params: { modelId: id }, search: {} }),
    });
  }
  useCommands(commands);
}

function useWindowSize(): { width: number; height: number } {
  const read = (): { width: number; height: number } =>
    typeof window === 'undefined'
      ? { width: 1440, height: 900 }
      : { width: window.innerWidth, height: window.innerHeight };
  const [size, setSize] = useState(read);
  useEffect(() => {
    const resize = (): void => setSize(read());
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, []);
  return size;
}

function Workbench({
  session,
  draft,
  run,
}: {
  readonly session: Session;
  readonly draft: Draft | undefined;
  readonly run: RunModel | undefined;
}): ReactElement {
  const { entry, present, root } = session;
  const { model } = useLoaderData({ from: '/models/$modelId' });
  // Design shows mscape models; coded models have no model to show.
  const designable = mscapeSourceOf(model) !== undefined;
  const wide = useMediaQuery('(min-width: 900px)');
  const screen = useWindowSize();
  const railRef = useRef<PanelImperativeHandle | null>(null);
  const dockRef = useRef<PanelImperativeHandle | null>(null);
  const stageRef = useRef<PanelImperativeHandle | null>(null);
  const aboutOpen = useAbout((state) => state.open);
  const [railOpen, setRailOpen] = useState(true);
  const [dockOpen, setDockOpen] = useState(true);
  const [stageOpen, setStageOpen] = useState(true);
  const selection = useWorkbench((state) => state.selection);
  // A pick shows at the head of the side panel, so open it.
  useEffect(() => {
    if (selection && railRef.current?.isCollapsed()) railRef.current.expand();
  }, [selection]);
  // Kept while any chart is removed, so Add chart can put it back.
  const hasDock =
    splitViews(root.allViews).charts.length > 0 ||
    session.charts.added.length > 0 ||
    (session.charts.removed?.length ?? 0) > 0;

  // Charts beside the views or below them: whichever gives the views more room, unless the user chose.
  const overrideKey = `arrangement:${entry.id}`;
  const [override, setOverride] = useState(() =>
    readLocal<Arrangement | undefined>(overrideKey, undefined),
  );
  const layoutKey = (arrangement: Arrangement): string => `layout:${entry.id}:${arrangement}`;
  // Saved sizes are read once: read on every render, a running model's frames would feed
  // a drag's own sizes back to the panels as starting sizes and cut the drag short.
  const [railWidth] = useState(
    () => readLocal<{ rail?: number }>(layoutKey('beside'), {}).rail ?? 340,
  );
  // From the window alone, so showing or hiding a panel does not move the charts.
  const auto = useMemo(() => {
    const views = root.allViews;
    const { stage } = splitViews(views);
    return autoArrangement(
      stage.map((i) => views[i]!),
      { width: screen.width - railWidth, height: screen.height - 48 },
      override,
    );
  }, [root, screen, railWidth, override]);
  const arrangement = override ?? auto.arrangement;
  const sideBySide = arrangement === 'beside';
  const saved = useMemo(
    () => readLocal<{ dock?: number } | undefined>(layoutKey(arrangement), undefined),
    // Read again only when the arrangement changes, which lays the panels out afresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [arrangement, entry.id],
  );
  const arrange = (): void => {
    const next: Arrangement = sideBySide ? 'below' : 'beside';
    // Back to the automatic choice, the choice is forgotten.
    const kept = next === auto.arrangement ? undefined : next;
    writeLocal(overrideKey, kept);
    setOverride(kept);
    setDockOpen(true);
    setStageOpen(true);
  };

  const toggleRail = (): void => {
    if (!wide) return;
    if (railRef.current?.isCollapsed()) railRef.current.expand();
    else railRef.current?.collapse();
  };
  useWorkbenchCommands(session, toggleRail);

  // The rail's width is one for both arrangements; the charts' share is kept for each.
  const remember = (key: 'dock' | 'rail', value: number): void => {
    const name = layoutKey(key === 'rail' ? 'beside' : arrangement);
    writeLocal(name, { ...readLocal<Record<string, number>>(name, {}), [key]: value });
  };

  const header = present ? (
    <header className="flex h-16 shrink-0 items-center gap-3 border-b border-line bg-bg px-4">
      <h1 className="max-w-[40%] shrink-0 truncate text-large font-semibold">{entry.name}</h1>
      <Transport session={session} large />
      <Button size="sm" onClick={() => session.setPresent(false)}>
        <LogOut /> Stop presenting <span className="text-faint">Esc</span>
      </Button>
    </header>
  ) : (
    <TopBar
      actions={
        <>
          <ExportMenu session={session} />
          {wide && (
            <Tip label="Hide everything but the model" keys="⇧P">
              <Button variant="ghost" size="sm" onClick={() => session.setPresent(true)}>
                Present
              </Button>
            </Tip>
          )}
        </>
      }
    >
      <div className="flex shrink-0 items-center">
        <ModelMenu entry={entry} mode="run" />
        <AboutButton />
      </div>
      {designable && <DesignButton entry={entry} mode="run" />}
      <BarDivider />
      <Transport
        session={session}
        status={draft && run && <DraftBar draft={draft} mode="run" run={run} />}
      />
    </TopBar>
  );

  const stageColumn = <Stage session={session} />;

  if (!wide) {
    // Narrow windows: the world, then charts and the panel below.
    return (
      <div className="flex min-h-full flex-col">
        {header}
        {aboutOpen && (
          <div className="h-[60vh] shrink-0 border-b border-line">
            <AboutPanel session={session} />
          </div>
        )}
        <div className="h-[min(100vw+40px,70vh)] min-h-[320px] shrink-0">{stageColumn}</div>
        {hasDock && (
          <div className="h-[420px] shrink-0 border-t border-line">
            <ChartDock session={session} />
          </div>
        )}
        <div className="h-[80vh] shrink-0">
          <Rail session={session} />
        </div>
      </div>
    );
  }

  if (present) {
    // Presenting shows the world alone; leaving brings the rest back.
    return (
      <div className="flex h-full flex-col text-large">
        {header}
        <div className="min-h-0 flex-1">{stageColumn}</div>
      </div>
    );
  }

  const strip = `${STRIP}px`;
  // One section alone hides the other; showing it alone again brings the other back.
  const viewsAlone = (alone: boolean): void => {
    if (alone) {
      stageRef.current?.expand();
      dockRef.current?.collapse();
    } else dockRef.current?.expand();
  };
  const chartsAlone = (alone: boolean): void => {
    if (alone) {
      dockRef.current?.expand();
      stageRef.current?.collapse();
    } else stageRef.current?.expand();
  };
  const views = hasDock ? (
    <div className="flex h-full flex-col">
      <div className="flex h-10 shrink-0 items-center pr-1.5 pl-3">
        <h2 className="flex-1 font-semibold">Views</h2>
        <SectionControls
          name="Views"
          other="Charts"
          edge={sideBySide ? 'left' : 'top'}
          alone={!dockOpen}
          onAlone={viewsAlone}
          onHide={() => chartsAlone(true)}
        />
      </div>
      <div className="min-h-0 flex-1">{stageColumn}</div>
    </div>
  ) : (
    stageColumn
  );

  return (
    <div className="flex h-full flex-col">
      {header}
      <div className={`flex min-h-0 flex-1 ${SHEETS}`}>
        <AboutAside>
          <AboutPanel session={session} />
        </AboutAside>
        <Group orientation="horizontal" className="min-h-0 flex-1" id={`wb-h-${entry.id}`}>
          <Panel id="main" minSize="45%" className={hasDock ? undefined : SHEET}>
            {hasDock ? (
              <Group
                key={arrangement}
                orientation={sideBySide ? 'horizontal' : 'vertical'}
                id={`wb-main-${entry.id}-${arrangement}`}
              >
                <Panel
                  id="stage"
                  className={SHEET}
                  panelRef={stageRef}
                  collapsible
                  collapsedSize={strip}
                  minSize="25%"
                  onResize={(size) => setStageOpen(size.inPixels > STRIP + 1)}
                >
                  {stageOpen ? (
                    views
                  ) : (
                    <SectionStrip
                      label="Views"
                      edge={sideBySide ? 'left' : 'top'}
                      onOpen={() => chartsAlone(false)}
                    />
                  )}
                </Panel>
                <ResizeHandle orientation={sideBySide ? 'vertical' : 'horizontal'} />
                <Panel
                  id="dock"
                  className={SHEET}
                  panelRef={dockRef}
                  collapsible
                  collapsedSize={strip}
                  defaultSize={`${saved?.dock ?? 100 - auto.share}%`}
                  minSize="15%"
                  onResize={(size) => {
                    const open = size.inPixels > STRIP + 1;
                    setDockOpen(open);
                    if (open && stageOpen) remember('dock', Math.round(size.asPercentage));
                  }}
                >
                  {dockOpen ? (
                    <ChartDock
                      session={session}
                      place={{
                        arrangement,
                        onArrange: arrange,
                        alone: !stageOpen,
                        onAlone: chartsAlone,
                        onHide: () => viewsAlone(true),
                      }}
                    />
                  ) : (
                    <SectionStrip
                      label="Charts"
                      edge={sideBySide ? 'right' : 'bottom'}
                      onOpen={() => viewsAlone(false)}
                    />
                  )}
                </Panel>
              </Group>
            ) : (
              views
            )}
          </Panel>
          <ResizeHandle orientation="vertical" />
          <Panel
            id="rail"
            className={SHEET}
            panelRef={railRef}
            collapsible
            collapsedSize={strip}
            defaultSize={`${railWidth}px`}
            minSize="260px"
            maxSize="45%"
            onResize={(size) => {
              const open = size.inPixels > STRIP + 1;
              setRailOpen(open);
              if (open) remember('rail', Math.round(size.inPixels));
            }}
          >
            {railOpen ? (
              <Rail session={session} onHide={() => railRef.current?.collapse()} />
            ) : (
              <SectionStrip
                label="Parameters and rules"
                edge="right"
                keys="B"
                onOpen={() => railRef.current?.expand()}
              />
            )}
          </Panel>
        </Group>
      </div>
    </div>
  );
}

/** The Workbench for one model: loaded by the route, run by a session. */
export function WorkbenchPage(): ReactElement {
  const { entry, model, draft } = useLoaderData({ from: '/models/$modelId' });
  const state = useOptionalDraftState(draft);
  // A fresh session for each model, and for each change of its draft.
  return (
    <WorkbenchFor
      key={`${entry.id}:${state?.revision ?? 0}`}
      entry={entry}
      model={model}
      draft={draft}
    />
  );
}

function WorkbenchFor({
  entry,
  model,
  draft,
}: {
  readonly entry: Parameters<typeof useSession>[0];
  readonly model: Parameters<typeof useSession>[1];
  readonly draft: Draft | undefined;
}): ReactElement {
  const reset = useWorkbench((state) => state.reset);
  useEffect(() => {
    reset();
    document.title = `${entry.name} · Metascape Studio`;
    return () => {
      document.title = 'Metascape Studio';
    };
  }, [entry, reset]);
  // Run runs the draft when it has no errors: the model compiled from its files.
  const state = useOptionalDraftState(draft);
  const run = useMemo(
    () => (draft && state ? runModelOf(draft, state, model) : undefined),
    [draft, state, model],
  );
  const session = useSession(entry, run?.model ?? model);
  // Run from Design: play as soon as the model is here.
  const runner = session.runner;
  useEffect(() => {
    if (takePlayOnArrival(entry.id)) runner.start();
  }, [entry.id, runner]);
  return <Workbench session={session} draft={draft} run={run} />;
}
