// SPDX-License-Identifier: EPL-2.0
//
// Saving a draft: in `npm run dev` the changed files are written into the
// repo by the dev server (../../dev-save.ts); in a built Studio each is
// downloaded.
import type { CodeRename } from '@metascape/spec';
import type { Draft } from './draft';
import { SAVE_ENDPOINT } from './endpoint';

/** How a file is written: two-space JSON and a final newline, as the catalogue's files are. */
export const serializeFile = (json: unknown): string => `${JSON.stringify(json, null, 2)}\n`;

export interface SaveResult {
  /** `written`: into the repo by the dev server; `downloaded`: by the browser. */
  readonly how: 'written' | 'downloaded';
  /** The repo paths of the files, the code of the suite's methods among them where the dev server changed it. */
  readonly paths: readonly string[];
  /** The renames the code of the suite's methods needed and a built Studio could not make. */
  readonly codeNotRenamed?: readonly CodeRename[];
}

export interface SaveOptions {
  /**
   * The text of a file. Default: the file laid out after its saved text
   * (`printJson`), so that what did not change keeps its layout; a file whose
   * text is not known is laid out as {@link serializeFile} does.
   */
  readonly serialize?: (json: unknown, path: string) => string;
  /** Whether the dev server is there to write files. Default: the Studio runs from `npm run dev`. */
  readonly dev?: boolean;
  readonly fetch?: typeof fetch;
  /** Hands a file to the user, in a built Studio. */
  readonly download?: (name: string, text: string) => void;
}

/** Hands text to the browser as a file to keep. */
export function downloadText(name: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const link = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Saves the changed files of the draft's suite. A draft with errors is not
 * saved, nor one where another model a changed file makes has errors. In dev
 * the files are sent together, checked together and written, and then are
 * the draft's saved files; downloaded files are not, since nothing is known
 * of where the user kept them. In dev the code of the suite's methods follows
 * the draft's renames, written with the files or not at all; a built Studio
 * cannot change code and says which renames it did not make.
 */
export async function saveDraft(draft: Draft, options: SaveOptions = {}): Promise<SaveResult> {
  const state = draft.state;
  if (state.status === 'errors')
    throw new Error('A draft with errors is not saved. Fix them or discard the draft.');
  const paths = state.changed;
  if (paths.length === 0) return { how: 'written', paths };
  const others = draft.suite.modelsWithErrors().filter((file) => file !== draft.file);
  if (others.length > 0) {
    const names = others.map((file) => file.slice(file.lastIndexOf('/') + 1)).join(', ');
    throw new Error(`The draft leaves errors in ${names}, so it is not saved.`);
  }
  const serialize =
    options.serialize ??
    ((json: unknown, path: string) =>
      draft.savedTextAt(path) === undefined ? serializeFile(json) : draft.textOf(path, json));
  const dev = options.dev ?? import.meta.env.DEV;
  if (!dev) {
    const download = options.download ?? downloadText;
    for (const path of paths)
      download(path.slice(path.lastIndexOf('/') + 1), serialize(draft.fileAt(path), path));
    const codeNotRenamed = draft.suite.pendingRenames();
    return { how: 'downloaded', paths, ...(codeNotRenamed.length > 0 && { codeNotRenamed }) };
  }
  const send = options.fetch ?? fetch;
  const files = paths.map((path) => ({ path, text: serialize(draft.fileAt(path), path) }));
  const renamed = draft.suite.pendingRenames().length > 0;
  const response = await send(SAVE_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ files, codeRenames: draft.suite.pendingRenames() }),
  });
  if (!response.ok) {
    const body = (await response.json().catch(() => undefined)) as { error?: string } | undefined;
    throw new Error(body?.error ?? `The dev server refused the files (${response.status})`);
  }
  const written = (await response.json().catch(() => undefined)) as
    { paths?: string[] } | undefined;
  for (const file of files) draft.markSaved(file.path, file.text);
  if (renamed) draft.suite.markRenamesApplied();
  await draft.flush();
  return { how: 'written', paths: written?.paths ?? paths };
}
