// SPDX-License-Identifier: EPL-2.0
import {
  formatNumber,
  humanize,
  positionToSpeed,
  speedToPosition,
  timeUnit,
} from '@metascape/react';
import { Copy, Pause, Play, RotateCcw, StepForward } from 'lucide-react';
import { useState, type ReactElement, type ReactNode } from 'react';
import { displayKeys } from '../lib/commands';
import { cn } from '../lib/cn';
import { toast } from '../shell/toast';
import { BarDivider } from '../shell/TopBar';
import { Button } from '../ui/button';
import { Input, Popover, PopoverContent, PopoverTrigger, Slider, Tip } from '../ui/primitives';
import type { Session } from './session';

const MAX_POSITION = 100;

/** Periods per second in words: "30 periods/s", "Max". */
export function speedText(speed: number, unit: string): string {
  return Number.isFinite(speed) ? `${speed} ${unit}/s` : 'Max';
}

/** Why the run ended, or undefined while it can go on. */
function endReason(session: Session): { text: string; failed: boolean } | undefined {
  const { snapshot, root, runner } = session;
  if (runner.failed) {
    const error = runner.error;
    return {
      text: `Failed: ${error instanceof Error ? error.message : String(error)}`,
      failed: true,
    };
  }
  if (snapshot.state !== 'stopped') return undefined;
  return { text: `Ended: ${root.stopReason ?? 'the model stopped'}`, failed: false };
}

/** Runs until a period, then pauses. */
function runUntil(runner: Session['runner'], period: number): void {
  runner.pausePeriod = period;
  runner.start();
}

/** The time now; clicking it sets a time to run to. */
function Clock({
  session,
  large,
}: {
  readonly session: Session;
  readonly large: boolean;
}): ReactElement {
  const { root, runner } = session;
  const unit = timeUnit(root);
  const scale = root.model.period;
  const now = root.period;
  const [text, setText] = useState('');
  const target = Math.round(Number(text));
  const valid = text.trim() !== '' && Number.isFinite(target) && target > root.period;
  const ended = session.snapshot.state === 'stopped';
  const go = (): void => {
    if (!valid) return;
    runUntil(runner, target);
    setText('');
  };
  const readout = (
    <span className={cn('font-medium tnum', large ? 'text-title' : 'text-large')}>
      <span className="mr-1.5 font-sans text-small font-normal text-faint">
        {humanize(unit.singular)}
      </span>
      {formatNumber(now)}
    </span>
  );
  if (ended) return <div className="flex shrink-0 items-baseline gap-2 px-1">{readout}</div>;
  return (
    <Popover>
      <Tip label={`Run to a ${unit.singular}`}>
        <PopoverTrigger asChild>
          <button
            type="button"
            className="flex shrink-0 items-baseline gap-2 rounded-md px-1.5 py-0.5 hover:bg-line/50"
          >
            {readout}
            {scale && (
              <span className="hidden text-small text-faint tnum 2xl:inline">
                iteration {root.iteration}
              </span>
            )}
          </button>
        </PopoverTrigger>
      </Tip>
      <PopoverContent align="start" side="bottom" className="w-60">
        <form
          onSubmit={(event) => {
            event.preventDefault();
            go();
          }}
          className="space-y-2"
        >
          <label className="block text-small font-medium text-muted" htmlFor="run-to">
            Run to {unit.singular}
          </label>
          <div className="flex gap-2">
            <Input
              id="run-to"
              inputMode="numeric"
              value={text}
              placeholder={formatNumber(now + 100)}
              onChange={(event) => setText(event.target.value)}
              aria-invalid={text !== '' && !valid}
              className="tnum"
            />
            <Button type="submit" variant="primary" disabled={!valid}>
              Run
            </Button>
          </div>
        </form>
      </PopoverContent>
    </Popover>
  );
}

function Seed({ session }: { readonly session: Session }): ReactElement {
  const [draft, setDraft] = useState<string | undefined>(undefined);
  const seed = String(session.root.seed);
  return (
    <Popover onOpenChange={() => setDraft(undefined)}>
      <Tip label="The same seed and settings give the same run">
        <PopoverTrigger asChild>
          <button
            type="button"
            className="hidden h-7 items-center gap-1.5 rounded-md px-2 text-small text-muted hover:bg-field hover:text-fg xl:inline-flex"
          >
            <span className="text-faint">Seed</span>
            <span className="max-w-[10ch] truncate tnum text-fg">{seed}</span>
          </button>
        </PopoverTrigger>
      </Tip>
      <PopoverContent side="bottom" align="end" className="w-72 space-y-3">
        <form
          onSubmit={(event) => {
            event.preventDefault();
            const text = (draft ?? seed).trim();
            if (text === '') return;
            session.reseed(Number.isFinite(Number(text)) ? Number(text) : text);
          }}
          className="space-y-2"
        >
          <label htmlFor="seed" className="block text-small font-medium text-muted">
            Seed
          </label>
          <div className="flex gap-2">
            <Input
              id="seed"
              value={draft ?? seed}
              onChange={(event) => setDraft(event.target.value)}
              className="tnum"
            />
            <Button type="submit" disabled={draft === undefined || draft.trim() === seed}>
              Use
            </Button>
          </div>
        </form>
        <div className="flex gap-2">
          <Button
            size="sm"
            onClick={() => {
              void navigator.clipboard?.writeText(seed).then(() => toast('Seed copied'));
            }}
          >
            <Copy /> Copy
          </Button>
          <Button size="sm" onClick={() => session.reseed()}>
            New seed
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

/**
 * The run controls, in the top bar beside the Run/Design switch: play, step,
 * restart (marked, and named in full, while values wait for it), speed, the
 * time (click it to run to a time), what runs (`status`), why the run ended,
 * and the seed.
 */
export function Transport({
  session,
  status,
  large = false,
}: {
  readonly session: Session;
  /** What runs, beside the time: the draft or the saved model. */
  readonly status?: ReactNode;
  readonly large?: boolean;
}): ReactElement {
  const { runner, root, snapshot, parameters } = session;
  const [position, setPosition] = useState(() => speedToPosition(runner.iterationsPerSecond));
  const unit = timeUnit(root);
  const running = snapshot.state === 'running';
  const ended = snapshot.state === 'stopped';
  const canStep = snapshot.state === 'ready' || snapshot.state === 'paused';
  const reason = endReason(session);
  // Until the slider moves, the runner's own speed (30, not the 31 its slider position rounds to).
  const speed =
    position === speedToPosition(runner.iterationsPerSecond)
      ? runner.iterationsPerSecond
      : positionToSpeed(position);
  const iconSize = large ? 'icon-lg' : 'icon-sm';
  const pending = parameters.pending;
  const restartLabel =
    pending.length === 0
      ? 'Restart'
      : `Restart with ${pending
          .map((name) => {
            const label = parameters.schema[name]?.label ?? humanize(name);
            return `${label} ${String(parameters.applied[name])} → ${String(parameters.values[name])}`;
          })
          .join(', ')}`;

  return (
    <div role="group" aria-label="Run controls" className="flex min-w-0 flex-1 items-center gap-2">
      <div className="flex shrink-0 items-center gap-0.5">
        <Tip label={running ? 'Pause' : 'Play'} keys={displayKeys('space')}>
          <Button
            variant="ghost"
            size={iconSize}
            className={cn('text-accent hover:text-accent', running && 'bg-accent-soft')}
            aria-label={running ? 'Pause' : 'Play'}
            disabled={ended}
            onClick={() => (running ? runner.pause() : runner.start())}
          >
            {running ? (
              <Pause className="fill-current" />
            ) : (
              <Play className="translate-x-px fill-current" />
            )}
          </Button>
        </Tip>
        <Tip label="Step" keys=".">
          <Button
            variant="ghost"
            size={iconSize}
            aria-label="Step"
            disabled={!canStep}
            onClick={() => runner.step()}
          >
            <StepForward />
          </Button>
        </Tip>
        <Tip label={restartLabel} keys="R">
          <Button
            variant="ghost"
            size={iconSize}
            className={cn(
              'relative',
              ended && 'text-accent hover:text-accent',
              pending.length > 0 && 'text-warn hover:text-warn',
            )}
            aria-label={restartLabel}
            onClick={session.restart}
          >
            <RotateCcw />
            {pending.length > 0 && (
              <span
                aria-hidden="true"
                className="absolute -top-0.5 -right-0.5 grid h-3.5 min-w-3.5 place-items-center rounded-full bg-warn px-0.5 text-[10px] leading-none font-semibold text-bg tnum"
              >
                {pending.length}
              </span>
            )}
          </Button>
        </Tip>
      </div>

      <BarDivider />

      <div className="flex shrink-0 items-center gap-2 px-1">
        <Slider
          className="w-20 lg:w-24"
          min={0}
          max={MAX_POSITION}
          step={1}
          value={[position]}
          thumbLabels={['Speed']}
          aria-valuetext={speedText(speed, unit.plural)}
          onValueChange={([next]) => {
            if (next === undefined) return;
            setPosition(next);
            runner.setSpeed(positionToSpeed(next));
          }}
        />
        <span
          className="hidden w-[13ch] truncate text-small text-muted tnum xl:inline"
          aria-hidden="true"
        >
          {speedText(speed, unit.plural)}
        </span>
      </div>

      <BarDivider />

      <Clock session={session} large={large} />

      {status}

      {reason && (
        <span
          role="status"
          className={cn('min-w-0 truncate text-small', reason.failed ? 'text-danger' : 'text-fg')}
          title={reason.text}
          data-testid="run-ended"
        >
          {reason.text}
        </span>
      )}

      <div className="ml-auto flex shrink-0 items-center gap-1">
        <Seed session={session} />
      </div>
    </div>
  );
}

/**
 * The run controls where nothing runs (Design), in the same places as
 * {@link Transport}: `play` goes to the run; step, restart, speed and the time
 * show as they were left, dimmed.
 */
export function IdleTransport({
  play,
  unit,
  period,
  speed,
}: {
  readonly play: ReactNode;
  readonly unit: { readonly singular: string; readonly plural: string };
  readonly period: number;
  readonly speed: number;
}): ReactElement {
  return (
    <div role="group" aria-label="Run controls" className="flex min-w-0 flex-1 items-center gap-2">
      <div className="flex shrink-0 items-center gap-0.5">
        {play}
        <Button variant="ghost" size="icon-sm" aria-label="Step" disabled>
          <StepForward />
        </Button>
        <Button variant="ghost" size="icon-sm" aria-label="Restart" disabled>
          <RotateCcw />
        </Button>
      </div>

      <BarDivider />

      <div className="flex shrink-0 items-center gap-2 px-1">
        <Slider
          className="w-20 lg:w-24"
          min={0}
          max={MAX_POSITION}
          step={1}
          value={[speedToPosition(speed)]}
          thumbLabels={['Speed']}
          disabled
        />
        <span
          className="hidden w-[13ch] truncate text-small text-muted tnum opacity-40 xl:inline"
          aria-hidden="true"
        >
          {speedText(speed, unit.plural)}
        </span>
      </div>

      <BarDivider />

      <span className="flex shrink-0 items-baseline gap-2 px-1.5 py-0.5 opacity-40">
        <span className="text-large font-medium tnum">
          <span className="mr-1.5 font-sans text-small font-normal text-faint">
            {humanize(unit.singular)}
          </span>
          {formatNumber(period)}
        </span>
      </span>
    </div>
  );
}
