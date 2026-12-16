// SPDX-License-Identifier: EPL-2.0
import { useLoaderData, useNavigate, useSearch } from '@tanstack/react-router';
import { timeUnit } from '@metascape/react';
import { ChevronDown, Play } from 'lucide-react';
import type { ReactElement } from 'react';
import { shortName, siblingsOf, suiteOf, type ManifestModel } from '../catalog';
import type { DraftState } from '../drafts/draft';
import { useDraftState } from '../drafts/registry';
import { cn } from '../lib/cn';
import { IdleTransport } from '../workbench/Transport';
import { useKeptRun } from '../workbench/kept-run';
import { displayKeys, useCommands } from '../lib/commands';
import type { DesignSearch, WorkbenchSearch } from '../lib/url-state';
import { Button } from '../ui/button';
import { Menu, MenuContent, MenuItem, MenuTrigger, Tip } from '../ui/primitives';

/** Run shows a model running; Design shows how it is made. */
export type Mode = 'run' | 'design';

/** The run each model was left at, so that coming back from Design finds it again. */
const lastRun = new Map<string, WorkbenchSearch>();

/**
 * Makes the run a model was left at name what a rename in Design renamed: its
 * parameters (by attribute) and its rules (by name).
 */
export function renameInRun(
  modelId: string,
  rename: { readonly parameter: (ref: string) => string; readonly rule: (name: string) => string },
): void {
  const search = lastRun.get(modelId);
  if (!search) return;
  const p =
    search.p &&
    Object.fromEntries(
      Object.entries(search.p).map(([ref, value]) => [rename.parameter(ref), value]),
    );
  const r =
    search.r &&
    Object.fromEntries(
      Object.entries(search.r).map(([scape, settings]) => [
        scape,
        {
          ...settings,
          rules: settings.rules.map((rule) => {
            const off = rule.startsWith('!');
            const [name = '', occurrence] = (off ? rule.slice(1) : rule).split('#');
            const renamed = rename.rule(name);
            return `${off ? '!' : ''}${renamed}${occurrence === undefined ? '' : `#${occurrence}`}`;
          }),
        },
      ]),
    );
  lastRun.set(modelId, { ...search, ...(p && { p }), ...(r && { r }) });
}

/** Where each model was left in Design (its act and selection), for coming back. */
const lastDesign = new Map<string, DesignSearch>();

/** Models to play as soon as Run opens them: those run from Design. */
const playOnArrival = new Set<string>();

/** Whether Run should play this model now it has opened it; asks once. */
export function takePlayOnArrival(modelId: string): boolean {
  return playOnArrival.delete(modelId);
}

/**
 * Moves a model between Run and Design, each coming back to where it was left:
 * Run to its run (seed, parameters, rules), Design to its act and selection.
 * `play` starts the run on arrival.
 */
function useSwitchMode(
  entry: ManifestModel,
  mode: Mode,
): (next: Mode, options?: { play?: boolean }) => void {
  const navigate = useNavigate();
  const search = useSearch({ strict: false }) as WorkbenchSearch & DesignSearch;
  return (next, options) => {
    if (next === mode) return;
    if (next === 'design') {
      lastRun.set(entry.id, search);
      void navigate({
        to: '/models/$modelId/design',
        params: { modelId: entry.id },
        search: lastDesign.get(entry.id) ?? {},
      });
    } else {
      lastDesign.set(entry.id, { act: search.act, sel: search.sel });
      if (options?.play) playOnArrival.add(entry.id);
      void navigate({
        to: '/models/$modelId',
        params: { modelId: entry.id },
        search: lastRun.get(entry.id) ?? {},
      });
    }
  };
}

/** Design's play: runs the model with the draft's changes, in Run. */
function PlayDraft({
  status,
  onPlay,
}: {
  readonly status: DraftState['status'];
  readonly onPlay: () => void;
}): ReactElement {
  const blocked = status === 'errors';
  const label = blocked ? 'Draft has errors' : status === 'draft' ? 'Play the draft' : 'Play';
  useCommands([{ id: 'play', label, group: 'Run', keys: 'space', enabled: !blocked, run: onPlay }]);
  return (
    <Tip label={label} keys={blocked ? undefined : displayKeys('space')}>
      <Button
        variant="ghost"
        size="icon-sm"
        className={cn('text-accent hover:text-accent', blocked && 'cursor-not-allowed opacity-45')}
        aria-label={label}
        aria-disabled={blocked}
        onClick={() => {
          if (!blocked) onPlay();
        }}
      >
        <Play className="translate-x-px fill-current" />
      </Button>
    </Tip>
  );
}

/**
 * The run controls in Design, where Run has them: play goes to the run and
 * plays it; the rest show the run as it was left, dimmed.
 */
export function DesignTransport({ entry }: { readonly entry: ManifestModel }): ReactElement {
  const { draft, model } = useLoaderData({ from: '/models/$modelId/design' });
  const state = useDraftState(draft);
  const switchTo = useSwitchMode(entry, 'design');
  const kept = useKeptRun(entry.id);
  const root = kept?.runner.root;
  const scale = model.period;
  const unit = root
    ? timeUnit(root)
    : scale
      ? { singular: scale.name, plural: scale.plural ?? `${scale.name}s` }
      : { singular: 'period', plural: 'periods' };
  return (
    <IdleTransport
      play={<PlayDraft status={state.status} onPlay={() => switchTo('run', { play: true })} />}
      unit={unit}
      period={root?.period ?? scale?.start ?? 0}
      speed={kept?.runner.iterationsPerSecond ?? model.iterationsPerSecond ?? 30}
    />
  );
}

/**
 * Design, as a button that stays pressed while the model is in Design; pressed
 * again (or play) it goes back to the model running.
 */
export function DesignButton({
  entry,
  mode,
}: {
  readonly entry: ManifestModel;
  readonly mode: Mode;
}): ReactElement {
  const switchTo = useSwitchMode(entry, mode);
  const designing = mode === 'design';
  const label = designing ? 'Back to the model running' : 'How the model is made';
  return (
    <Tip label={label}>
      <Button
        variant="ghost"
        size="sm"
        aria-pressed={designing}
        className={cn(designing && 'bg-accent-soft text-accent hover:text-accent')}
        onClick={() => switchTo(designing ? 'run' : 'design')}
      >
        Design
      </Button>
    </Tip>
  );
}

/** A name without its source in brackets: "Epidemic" for "Epidemic (AMP)". */
const bare = (name: string): string => name.replace(/\s*\(.*\)$/, '');

/**
 * The model's name, as a menu of the other models in its suite: the suite's
 * name before it, unless the two are the same. Its place in the suite shows
 * in the menu.
 */
export function ModelMenu({
  entry,
  mode,
}: {
  readonly entry: ManifestModel;
  /** Which mode the models open in. */
  readonly mode: Mode;
}): ReactElement {
  const suite = suiteOf(entry);
  const siblings = siblingsOf(entry);
  const short = shortName(entry);
  const withSuite = siblings.length > 1 && bare(short) !== bare(suite.name);
  const navigate = useNavigate();
  // A model alone in its suite has no others to choose: its name only.
  if (siblings.length <= 1) {
    return (
      <div className="flex min-w-0 items-center gap-1">
        <span className="h-5 w-px bg-line" aria-hidden="true" />
        <h1 className="min-w-0 truncate px-2 py-1 text-ui font-semibold">{entry.name}</h1>
      </div>
    );
  }
  return (
    <div className="flex min-w-0 items-center gap-1">
      <span className="h-5 w-px bg-line" aria-hidden="true" />
      <Menu>
        <MenuTrigger asChild>
          <button
            type="button"
            className="flex min-w-0 items-center gap-1.5 rounded-md px-2 py-1 text-ui hover:bg-field"
          >
            {withSuite && (
              <span className="hidden max-w-[18ch] truncate text-muted xl:inline">
                {suite.name}
                <span className="text-faint"> /</span>
              </span>
            )}
            <h1 className="min-w-0 truncate font-semibold">{withSuite ? short : entry.name}</h1>
            <ChevronDown className="size-3.5 shrink-0 text-faint" />
          </button>
        </MenuTrigger>
        <MenuContent align="start" className="max-h-[70vh] w-[min(92vw,380px)] overflow-auto">
          {siblings.map((model, i) => {
            const id = model.id;
            const current = id === entry.id;
            return (
              <MenuItem
                key={id}
                aria-current={current ? 'page' : undefined}
                className={cn('items-start', current && 'bg-accent-soft')}
                onSelect={() =>
                  void navigate(
                    mode === 'design'
                      ? { to: '/models/$modelId/design', params: { modelId: id }, search: {} }
                      : { to: '/models/$modelId', params: { modelId: id }, search: {} },
                  )
                }
              >
                {suite.path && (
                  <span className="w-5 shrink-0 pt-px text-right text-small text-faint tnum">
                    {i + 1}
                  </span>
                )}
                <span className="min-w-0">
                  <span className="block truncate font-medium">{shortName(model)}</span>
                  <span className="line-clamp-2 text-small text-muted">{model.summary}</span>
                </span>
              </MenuItem>
            );
          })}
        </MenuContent>
      </Menu>
    </div>
  );
}
