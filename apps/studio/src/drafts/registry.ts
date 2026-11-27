// SPDX-License-Identifier: EPL-2.0
//
// The open drafts of the Studio, one per suite, shared by Design and Run; each
// model of a suite is shown and run from its suite's draft.
import type { Model } from '@metascape/engine';
import { useSyncExternalStore } from 'react';
import { SuiteDraft, type Draft, type DraftState } from './draft';
import { indexedDbStorage, type DraftStorage } from './storage';

const suites = new Map<string, Promise<SuiteDraft>>();
const opened = new Map<string, Promise<Draft | undefined>>();
let storage: DraftStorage | undefined;

/** Where the Studio keeps drafts: IndexedDB, or memory where that fails. */
export const draftStorage = (): DraftStorage => (storage ??= indexedDbStorage());

/** Replaces where drafts are kept, and forgets the open ones: for tests. */
export function useDraftStorage(replacement: DraftStorage | undefined): void {
  storage = replacement;
  opened.clear();
  suites.clear();
}

/** The draft of a suite, opened once, over every file of its folder. */
function openSuiteDraft(suiteId: string, model: Model): Promise<SuiteDraft> {
  let draft = suites.get(suiteId);
  if (!draft) {
    draft = (async () => {
      const [{ suiteFolderOf }, { mscapeSourceOf }] = await Promise.all([
        import('@metascape/models/suites'),
        import('@metascape/models/mscape'),
      ]);
      const folder = await suiteFolderOf(suiteId);
      const { methods, library } = mscapeSourceOf(model)?.options ?? {};
      return SuiteDraft.open({
        id: `suite:${suiteId}`,
        suite: folder.suite,
        files: folder.files,
        options: { ...(methods && { methods }), ...(library && { library }) },
        storage: draftStorage(),
      });
    })();
    suites.set(suiteId, draft);
  }
  return draft;
}

/**
 * The draft of a catalogue model, opened once: its view of its suite's draft,
 * the one Design shows and Run runs. Undefined for a model that is not an
 * mscape model (coded models have no files to edit).
 */
export function openDraft(suiteId: string, id: string, model: Model): Promise<Draft | undefined> {
  let draft = opened.get(id);
  if (!draft) {
    draft = (async () => {
      const { mscapeSourceOf } = await import('@metascape/models/mscape');
      const source = mscapeSourceOf(model);
      const own = source?.files[0];
      if (!source || !own) return undefined;
      const suite = await openSuiteDraft(suiteId, model);
      if (!suite.has(own.path)) return undefined;
      return suite.modelDraft(own.path, source.model, id);
    })();
    opened.set(id, draft);
  }
  return draft;
}

/** The draft's state, current in the component. */
export function useDraftState(draft: Draft): DraftState {
  return useSyncExternalStore(draft.subscribe, draft.getState);
}

const noSubscription = (): (() => void) => () => undefined;
const noState = (): undefined => undefined;

/** The state of a draft that a model may not have (a coded model has none). */
export function useOptionalDraftState(draft: Draft | undefined): DraftState | undefined {
  return useSyncExternalStore(draft?.subscribe ?? noSubscription, draft?.getState ?? noState);
}

/** Keeps every open draft before the page goes away. */
if (typeof document !== 'undefined') {
  const flushAll = (): void => {
    for (const draft of suites.values()) void draft.then((d) => d.flush());
  };
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushAll();
  });
  addEventListener('pagehide', flushAll);
}
