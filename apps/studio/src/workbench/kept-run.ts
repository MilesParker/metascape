// SPDX-License-Identifier: EPL-2.0
//
// The run Run leaves when it closes, kept paused, so that coming back from
// Design finds it where it was. A run never mixes two designs: it is taken up
// again only for the model it ran; for any other (the draft changed), it is
// put away, and becomes the charts' previous run.
import type { Model, Runner, SettingsStore } from '@metascape/engine';
import { useSyncExternalStore } from 'react';
import type { WorkbenchState } from './store';

/** A run Run left, with what its views showed. */
export interface KeptRun {
  readonly entryId: string;
  readonly model: Model;
  readonly runner: Runner;
  readonly settings: SettingsStore;
  readonly view: Pick<WorkbenchState, 'ghost' | 'interventions' | 'showGhost'>;
}

/** At most one run is kept: the last one left. */
let kept: KeptRun | undefined;
const listeners = new Set<() => void>();
const changed = (): void => {
  for (const listener of listeners) listener();
};

/** Keeps a run Run is leaving; it pauses unless Run takes it straight back (React's StrictMode). */
export function keepRun(run: KeptRun): void {
  if (kept && kept.runner !== run.runner) kept.runner.dispose();
  kept = run;
  queueMicrotask(() => {
    if (kept?.runner === run.runner) {
      run.runner.pause();
      changed();
    }
  });
}

/** The run kept for a model, if any, without taking it. */
export function keptRunOf(entryId: string): KeptRun | undefined {
  return kept?.entryId === entryId ? kept : undefined;
}

/** The run kept for a model, as it comes to be kept: Run keeps it after Design has opened. */
export function useKeptRun(entryId: string): KeptRun | undefined {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => keptRunOf(entryId),
  );
}

/** The run kept for this very model, to take up again. */
export function keptRunFor(entryId: string, model: Model): KeptRun | undefined {
  const run = keptRunOf(entryId);
  return run?.model === model ? run : undefined;
}

/**
 * Takes the kept run out of keeping, now Run runs `runner` for a model. The
 * kept run is that runner, or else it is put away; one of the same model,
 * whose design has since changed, is returned to show as the previous run.
 */
export function takeKeptRun(entryId: string, runner: Runner): Runner | undefined {
  const run = kept;
  kept = undefined;
  if (!run || run.runner === runner) return undefined;
  if (run.entryId === entryId) return run.runner;
  run.runner.dispose();
  return undefined;
}
