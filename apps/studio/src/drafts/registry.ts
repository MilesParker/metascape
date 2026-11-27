// SPDX-License-Identifier: EPL-2.0
//
// The open drafts of the Studio, one per model, shared by Design and Run.
import type { Model } from '@metascape/engine';
import { useSyncExternalStore } from 'react';
import { Draft, type DraftState } from './draft';
import { indexedDbStorage, type DraftStorage } from './storage';

const opened = new Map<string, Promise<Draft | undefined>>();
let storage: DraftStorage | undefined;

/** Where the Studio keeps drafts: IndexedDB, or memory where that fails. */
export const draftStorage = (): DraftStorage => (storage ??= indexedDbStorage());

/** Replaces where drafts are kept, and forgets the open ones: for tests. */
export function useDraftStorage(replacement: DraftStorage | undefined): void {
  storage = replacement;
  opened.clear();
}

/**
 * The draft of a catalogue model, opened once: the one Design shows and Run
 * runs. Undefined for a model that is not an mscape model (coded models have
 * no files to edit).
 */
export function openDraft(id: string, model: Model): Promise<Draft | undefined> {
  let draft = opened.get(id);
  if (!draft) {
    draft = (async () => {
      const { mscapeSourceOf } = await import('@metascape/models/mscape');
      const source = mscapeSourceOf(model);
      if (!source || source.files.length === 0) return undefined;
      const { methods, library } = source.options;
      // The text of each file, which saving keeps the layout of.
      const files = await Promise.all(
        source.files.map(async (file) => ({
          path: file.path,
          json: file.json,
          text: await file.loadText?.().catch(() => undefined),
        })),
      );
      return Draft.open({
        id,
        files,
        model: source.model,
        options: { ...(methods && { methods }), ...(library && { library }) },
        storage: draftStorage(),
      });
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
    for (const draft of opened.values()) void draft.then((d) => d?.flush());
  };
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushAll();
  });
  addEventListener('pagehide', flushAll);
}
