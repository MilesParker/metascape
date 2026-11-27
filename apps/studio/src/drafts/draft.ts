// SPDX-License-Identifier: EPL-2.0
//
// The draft of one mscape model: the changed files over the saved ones, with
// undo and redo, and what resolving and checking the draft finds. It takes
// whole files (parsed JSON) by repo path; it knows nothing of how they were
// edited. Nothing here touches React or the DOM, so it is tested alone.
import {
  checkModel,
  coreLibrary,
  ModelFormatError,
  printJson,
  resolveModel,
  type CompileOptions,
  type Diagnostic,
  type Model as MscapeModel,
} from '@metascape/spec';
import type { DraftStorage, StoredDraft } from './storage';

/** A model file: where it is in the repo and its parsed JSON, unresolved. */
export interface DraftFile {
  readonly path: string;
  readonly json: unknown;
  /** The file's text as saved, if known: its layout is kept where the draft does not change it. */
  readonly text?: string | undefined;
}

/** Whether the draft differs from the saved files, and whether it can be saved. */
export type DraftStatus = 'saved' | 'draft' | 'errors';

/** What the UI shows of a draft. A new object after every change. */
export interface DraftState {
  /** Counts changes of any kind, including saves. */
  readonly revision: number;
  readonly status: DraftStatus;
  /** The draft's files, own file first then its bases, as written. */
  readonly files: readonly DraftFile[];
  /** The paths of the files that differ from the saved ones. */
  readonly changed: readonly string[];
  /** The draft resolved and checked: the model file's own diagnostics first, none when it is sound. */
  readonly diagnostics: readonly Diagnostic[];
  readonly errors: number;
  readonly warnings: number;
  /** The draft resolved, if it resolves; else the last draft that did (or the saved model). */
  readonly model: MscapeModel;
  /** Whether {@link model} is the draft as it is now. */
  readonly current: boolean;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  /** Changed files whose saved file is not the one the draft was made from: saving would overwrite changes. */
  readonly behind: readonly string[];
  /** Whether drafts survive a reload here. */
  readonly persistent: boolean;
}

interface Steps {
  past: Record<string, unknown>[];
  present: Record<string, unknown>;
  future: Record<string, unknown>[];
}

export interface DraftOptions {
  /** A key for the draft in storage: the model's ID in the Studio. */
  readonly id: string;
  /** The saved files: the model's own file first, then the bases of its chain, each with its repo path. */
  readonly files: readonly DraftFile[];
  /** The model the saved files resolve to, shown until a draft resolves. */
  readonly model: MscapeModel;
  /** What the model is checked with: the suite's methods, and a library other than the core one. */
  readonly options?: Pick<CompileOptions, 'library' | 'methods'>;
  readonly storage: DraftStorage;
  /** How long after a change it is kept (ms); changes in between are kept once. Default 300. */
  readonly keepAfter?: number;
  /** The most undo steps held. Default 100. */
  readonly depth?: number;
}

/** The text of a JSON value, which says whether two are the same file. */
const texts = new WeakMap<object, string>();
function textOf(json: unknown): string {
  if (typeof json !== 'object' || json === null) return JSON.stringify(json) ?? 'undefined';
  let text = texts.get(json);
  if (text === undefined) {
    text = JSON.stringify(json);
    texts.set(json, text);
  }
  return text;
}
const same = (a: unknown, b: unknown): boolean => a === b || textOf(a) === textOf(b);

/** A short fingerprint of a file (FNV-1a over its text). */
function fingerprint(json: unknown): string {
  const text = textOf(json);
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16);
}

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

/** The draft of one model's files. */
export class Draft {
  readonly id: string;
  /** The repo paths of the files, own file first. */
  readonly paths: readonly string[];
  /** The files as the catalogue loaded them: what the model was compiled from. */
  readonly original: ReadonlyMap<string, unknown>;
  private readonly saved: Map<string, unknown>;
  private readonly savedTexts: Map<string, string | undefined>;
  /** The text of each file the draft has had, by its JSON and the saved text it was laid out after. */
  private readonly printed = new WeakMap<object, { saved: string | undefined; text: string }>();
  private steps: Steps = { past: [], present: {}, future: [] };
  private basis: Record<string, string> = {};
  private readonly listeners = new Set<() => void>();
  private readonly options: DraftOptions;
  private revision = 0;
  private lastModel: MscapeModel;
  private pending: ReturnType<typeof setTimeout> | undefined;
  private snapshot!: DraftState;

  private constructor(options: DraftOptions) {
    if (options.files.length === 0) throw new Error('A draft has at least the model’s own file');
    this.options = options;
    this.id = options.id;
    this.paths = options.files.map((file) => file.path);
    this.saved = new Map(options.files.map((file) => [file.path, file.json]));
    this.savedTexts = new Map(options.files.map((file) => [file.path, file.text]));
    this.original = new Map(this.saved);
    this.lastModel = options.model;
  }

  /** Opens the draft kept for a model, if one is, over the saved files. */
  static async open(options: DraftOptions): Promise<Draft> {
    const draft = new Draft(options);
    let stored: StoredDraft | undefined;
    try {
      stored = await options.storage.load(options.id);
    } catch {
      // A store that cannot be read has no draft.
    }
    if (stored?.version === 1) draft.restore(stored);
    draft.refresh();
    return draft;
  }

  private restore(stored: StoredDraft): void {
    const known = (changes: Record<string, unknown>): Record<string, unknown> =>
      Object.fromEntries(
        Object.entries(changes).filter(
          ([path, json]) => this.saved.has(path) && !same(this.saved.get(path), json),
        ),
      );
    const keep = (changes: Record<string, unknown>): Record<string, unknown> =>
      Object.fromEntries(Object.entries(changes).filter(([path]) => this.saved.has(path)));
    this.steps = {
      past: stored.past.map(keep),
      present: known(stored.present),
      future: stored.future.map(keep),
    };
    this.basis = { ...stored.basis };
  }

  // ───────────────────────────── reading ─────────────────────────────

  /** The draft's file at a path: the changed one, or the saved one. */
  fileAt(path: string): unknown {
    if (!this.saved.has(path)) throw new Error(`${path} is not a file of this model`);
    return Object.hasOwn(this.steps.present, path)
      ? this.steps.present[path]
      : this.saved.get(path);
  }

  /** The saved file at a path. */
  savedAt(path: string): unknown {
    if (!this.saved.has(path)) throw new Error(`${path} is not a file of this model`);
    return this.saved.get(path);
  }

  /** The saved text of the file at a path, if it is known. */
  savedTextAt(path: string): string | undefined {
    if (!this.saved.has(path)) throw new Error(`${path} is not a file of this model`);
    return this.savedTexts.get(path);
  }

  /**
   * The text of the draft's file at a path, as saving writes it: the saved text
   * where the file is unchanged, else the file laid out after the saved text
   * (`printJson`), which keeps the layout of what did not change.
   */
  textAt(path: string): string {
    return this.textOf(path, this.fileAt(path));
  }

  /** The text of a file of this draft at a path, laid out after the saved file's text. */
  textOf(path: string, json: unknown): string {
    const saved = this.savedTextAt(path);
    if (saved !== undefined && same(this.saved.get(path), json)) return saved;
    if (typeof json !== 'object' || json === null) return printJson(json, saved);
    const known = this.printed.get(json);
    if (known && known.saved === saved) return known.text;
    const text = printJson(json, saved);
    this.printed.set(json, { saved, text });
    return text;
  }

  /** The draft's files, own first. */
  currentFiles(): DraftFile[] {
    return this.paths.map((path) => ({ path, json: this.fileAt(path) }));
  }

  /** The saved files, own first. */
  savedFiles(): DraftFile[] {
    return this.paths.map((path) => ({ path, json: this.saved.get(path) }));
  }

  get state(): DraftState {
    return this.snapshot;
  }

  /** For `useSyncExternalStore`. */
  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  readonly getState = (): DraftState => this.snapshot;

  // ───────────────────────────── changing ─────────────────────────────

  /**
   * Makes a whole new file the draft's file at a path: one step of undo. A file
   * the same as the draft's is no step; one the same as the saved file takes
   * the path out of the changed files.
   */
  set(path: string, json: unknown): void {
    if (same(this.fileAt(path), json)) return;
    const present = { ...this.steps.present };
    if (same(this.saved.get(path), json)) delete present[path];
    else present[path] = json;
    this.step(present);
  }

  /** Puts the draft back to the saved files. It is a step: undo brings the draft back. */
  discard(): void {
    if (Object.keys(this.steps.present).length === 0) return;
    this.step({});
  }

  undo(): void {
    const previous = this.steps.past.pop();
    if (!previous) return;
    this.steps.future.unshift(this.steps.present);
    this.steps.present = previous;
    this.changed();
  }

  redo(): void {
    const next = this.steps.future.shift();
    if (!next) return;
    this.steps.past.push(this.steps.present);
    this.steps.present = next;
    this.changed();
  }

  /**
   * Records that the file at a path was saved as it is in the draft, so the
   * saved file is now the draft's. Undo and redo go on from here: a step that
   * left the file as it was saved now states that file, which it no longer is.
   * `text` is the text written, which later saves keep the layout of.
   */
  markSaved(path: string, text?: string): void {
    const before = this.savedAt(path);
    const now = this.fileAt(path);
    if (same(before, now)) return;
    if (text !== undefined) this.savedTexts.set(path, text);
    const { past, present, future } = this.steps;
    for (const step of [...past, present, ...future]) {
      if (!Object.hasOwn(step, path)) step[path] = before;
    }
    present[path] = now;
    this.saved.set(path, now);
    this.changed();
  }

  private step(present: Record<string, unknown>): void {
    const { past } = this.steps;
    past.push(this.steps.present);
    const depth = this.options.depth ?? 100;
    if (past.length > depth) past.splice(0, past.length - depth);
    this.steps.present = present;
    this.steps.future = [];
    this.changed();
  }

  private changed(): void {
    this.revision++;
    this.refresh();
    this.keep();
    for (const listener of [...this.listeners]) listener();
  }

  // ─────────────────────── resolving and checking ───────────────────────

  /** Resolves and checks the draft, and makes the state the UI reads. */
  private refresh(): void {
    const files = this.currentFiles();
    const changed = this.paths.filter((path) => !same(this.saved.get(path), this.fileAt(path)));
    let diagnostics: Diagnostic[];
    let current = true;
    try {
      const [own, ...bases] = files;
      const model = resolveModel(own!.json, { bases: bases.map((file) => file.json) });
      this.lastModel = model;
      diagnostics = checkModel(
        model,
        this.options.options?.library ?? coreLibrary,
        this.options.options?.methods ?? new Map(),
      );
    } catch (error) {
      current = false;
      diagnostics =
        error instanceof ModelFormatError
          ? [...error.diagnostics]
          : [{ path: '', severity: 'error', message: messageOf(error) }];
    }
    const errors = diagnostics.filter((d) => d.severity === 'error').length;
    const status: DraftStatus = changed.length === 0 ? 'saved' : errors > 0 ? 'errors' : 'draft';
    const behind = changed.filter(
      (path) =>
        this.basis[path] !== undefined && this.basis[path] !== fingerprint(this.saved.get(path)),
    );
    this.snapshot = {
      revision: this.revision,
      status,
      files,
      changed,
      diagnostics,
      errors,
      warnings: diagnostics.length - errors,
      model: this.lastModel,
      current,
      canUndo: this.steps.past.length > 0,
      canRedo: this.steps.future.length > 0,
      behind,
      persistent: this.options.storage.persistent,
    };
  }

  // ───────────────────────────── keeping ─────────────────────────────

  private keep(): void {
    clearTimeout(this.pending);
    this.pending = setTimeout(() => void this.flush(), this.options.keepAfter ?? 300);
  }

  /** Keeps the draft now, without waiting out the delay. */
  async flush(): Promise<void> {
    clearTimeout(this.pending);
    this.pending = undefined;
    const { past, present, future } = this.steps;
    const storage = this.options.storage;
    try {
      if (past.length === 0 && future.length === 0 && Object.keys(present).length === 0) {
        await storage.remove(this.id);
        return;
      }
      this.basis = Object.fromEntries(
        Object.keys(present).map((path) => [path, fingerprint(this.saved.get(path))]),
      );
      await storage.save(this.id, { version: 1, past, present, future, basis: this.basis });
    } catch {
      // A draft that cannot be kept is still the draft of this visit.
    }
  }
}
