// SPDX-License-Identifier: EPL-2.0
//
// The model Run runs for a draft: the catalogue's own while the files are the
// ones it was compiled from, else the draft compiled from its files.
import type { Model } from '@metascape/engine';
import { fromMscape, mscapeSourceOf } from '@metascape/models/mscape';
import type { Draft, DraftFile, DraftState } from './draft';

/** What Run runs, and what it says of it. */
export interface RunModel {
  readonly model: Model;
  /** `draft`: the draft's own files; `saved`: the saved files. */
  readonly running: 'draft' | 'saved';
  /** Why the draft is not what runs, if it is not. */
  readonly problem?: string;
}

const compiled = new WeakMap<Draft, { revision: number; result: RunModel }>();

const changedFrom = (draft: Draft, files: readonly DraftFile[]): boolean =>
  files.some((file) => JSON.stringify(file.json) !== JSON.stringify(draft.original.get(file.path)));

function compile(
  catalogue: Model,
  files: readonly DraftFile[],
  shown: DraftState['shown'] = {},
): Model {
  const source = mscapeSourceOf(catalogue);
  if (!source) throw new Error(`${catalogue.name} has no mscape model to compile`);
  const [own, ...bases] = files;
  return fromMscape(own!.json, {
    ...source.options,
    // The mview and run specs as the draft has them (a rename changes them with the model).
    ...shown,
    provenance: catalogue.provenance ?? {},
    ...(catalogue.tags && { tags: catalogue.tags }),
    bases: bases.map((file) => file.json),
    files,
  });
}

/**
 * What Run runs for a draft in its state: the draft when it has no errors,
 * else the saved files, and says so. Compiled once for each change.
 */
export function runModelOf(draft: Draft, state: DraftState, catalogue: Model): RunModel {
  const known = compiled.get(draft);
  if (known?.revision === state.revision) return known.result;
  const result = choose(draft, state, catalogue);
  compiled.set(draft, { revision: state.revision, result });
  return result;
}

function choose(draft: Draft, state: DraftState, catalogue: Model): RunModel {
  const savedFiles = draft.savedFiles();
  const saved = (): Model =>
    changedFrom(draft, savedFiles)
      ? compile(catalogue, savedFiles, state.status === 'saved' ? state.shown : {})
      : catalogue;
  if (state.status === 'saved') return { model: saved(), running: 'saved' };
  if (state.status === 'errors')
    return {
      model: saved(),
      running: 'saved',
      problem: 'The draft has errors, so the saved model runs.',
    };
  try {
    return { model: compile(catalogue, state.files, state.shown), running: 'draft' };
  } catch (error) {
    return {
      model: saved(),
      running: 'saved',
      problem: `The draft does not compile, so the saved model runs: ${(error as Error).message}`,
    };
  }
}
