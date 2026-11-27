// SPDX-License-Identifier: EPL-2.0
//
// Drafts are held per suite: one draft of the changed files of a suite (its
// model files, mviews, run specs, run tests and suite file) over the saved
// ones, with undo and redo across all of it, since one change (a rename) can
// change several files at once. Each model of the suite is shown and run from
// the suite's draft: a `Draft` is one model's view of it, what resolving and
// checking that model's files finds. It takes whole files (parsed JSON) by
// repo path; it knows nothing of how they were edited. Nothing here touches
// React or the DOM, so it is tested alone.
import {
  checkModel,
  coreLibrary,
  ModelFormatError,
  parseRunSpec,
  printJson,
  resolveModel,
  resolveMView,
  suiteFileKind,
  suiteLayout,
  type CodeRename,
  type CompileOptions,
  type Diagnostic,
  type Model as MscapeModel,
  type MView,
  type RunSpec,
  type SuiteLayout,
} from '@metascape/spec';
import type { DraftStorage, StoredDraft } from './storage';

/** A file of a suite: where it is in the repo and its parsed JSON. */
export interface DraftFile {
  readonly path: string;
  readonly json: unknown;
  /** The file's text as saved, if known: its layout is kept where the draft does not change it. */
  readonly text?: string | undefined;
}

/** Whether the draft differs from the saved files, and whether it can be saved. */
export type DraftStatus = 'saved' | 'draft' | 'errors';

/** What the UI shows of a model's draft. A new object after every change. */
export interface DraftState {
  /** Counts changes of any kind, including saves. */
  readonly revision: number;
  readonly status: DraftStatus;
  /** The model's files, own file first then its bases, as written. */
  readonly files: readonly DraftFile[];
  /** The paths of the suite's files that differ from the saved ones. */
  readonly changed: readonly string[];
  /** The model resolved and checked: its file's own diagnostics first, none when it is sound. */
  readonly diagnostics: readonly Diagnostic[];
  readonly errors: number;
  readonly warnings: number;
  /** The model resolved, if it resolves; else the last that did (or the saved model). */
  readonly model: MscapeModel;
  /** Whether {@link model} is the draft as it is now. */
  readonly current: boolean;
  /** The model's mview and run specs as the draft has them, where they read; else the catalogue's. */
  readonly shown: Pick<CompileOptions, 'mview' | 'runSpecs' | 'runSpec'>;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  /** Changed files whose saved file is not the one the draft was made from: saving would overwrite changes. */
  readonly behind: readonly string[];
  /** The renames the code of the suite's methods is to be given on a save, which a built Studio cannot make. */
  readonly codeRenames: readonly CodeRename[];
  /** Whether drafts survive a reload here. */
  readonly persistent: boolean;
}

/**
 * Where a step keeps the renames of the code of the suite's methods made so far
 * in the draft, in order (as a step keeps each changed file whole). It is no
 * repo path, so no file has it.
 */
const RENAMES = '\0code-renames';

/** The reverse of a rename of method code. */
const reversed = (change: CodeRename): CodeRename => ({
  ...change,
  from: change.to,
  to: change.from,
});
const sameRename = (a: CodeRename, b: CodeRename) => JSON.stringify(a) === JSON.stringify(b);

interface Steps {
  past: Record<string, unknown>[];
  present: Record<string, unknown>;
  future: Record<string, unknown>[];
}

export interface SuiteDraftOptions {
  /** A key for the draft in storage. */
  readonly id: string;
  /** The suite file's path, if the suite has one among the files. */
  readonly suite?: string | undefined;
  /** The saved files of the suite's folder, each with its repo path. */
  readonly files: readonly DraftFile[];
  /** What the models are checked with: the suite's methods, and a library other than the core one. */
  readonly options?: Pick<CompileOptions, 'library' | 'methods'>;
  readonly storage: DraftStorage;
  /** How long after a change it is kept (ms); changes in between are kept once. Default 300. */
  readonly keepAfter?: number;
  /** The most undo steps held. Default 100. */
  readonly depth?: number;
}

/** One model's files as a draft of their own: for tests and for a model outside any suite file. */
export interface DraftOptions {
  readonly id: string;
  /** The saved files: the model's own file first, then the bases of its chain, each with its repo path. */
  readonly files: readonly DraftFile[];
  /** The model the saved files resolve to, shown until a draft resolves. */
  readonly model: MscapeModel;
  readonly options?: Pick<CompileOptions, 'library' | 'methods'>;
  readonly storage: DraftStorage;
  readonly keepAfter?: number;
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
const isPlain = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** What resolving and checking a model's files finds. */
interface Checked {
  readonly model: MscapeModel | undefined;
  readonly diagnostics: Diagnostic[];
}

/** The draft of a suite's files. */
export class SuiteDraft {
  readonly id: string;
  readonly suite: string | undefined;
  /** The repo paths of the files. */
  readonly paths: readonly string[];
  /** The files as the catalogue loaded them: what the models were compiled from. */
  readonly original: ReadonlyMap<string, unknown>;
  readonly options: SuiteDraftOptions;
  private readonly saved: Map<string, unknown>;
  private readonly savedTexts: Map<string, string | undefined>;
  /** The text of each file the draft has had, by its JSON and the saved text it was laid out after. */
  private readonly printed = new WeakMap<object, { saved: string | undefined; text: string }>();
  private steps: Steps = { past: [], present: {}, future: [] };
  private basis: Record<string, string> = {};
  /** The renames the code of the suite's methods has been given: the saved code is as these leave it. */
  private applied: CodeRename[] = [];
  private readonly listeners = new Set<() => void>();
  private revisionCount = 0;
  private pending: ReturnType<typeof setTimeout> | undefined;
  private known:
    { revision: number; layout: SuiteLayout; checked: Map<string, Checked> } | undefined;
  private readonly views = new Map<string, Draft>();

  private constructor(options: SuiteDraftOptions) {
    if (options.files.length === 0) throw new Error('A draft has at least one file');
    this.options = options;
    this.id = options.id;
    this.suite = options.suite;
    this.paths = options.files.map((file) => file.path);
    this.saved = new Map(options.files.map((file) => [file.path, file.json]));
    this.savedTexts = new Map(options.files.map((file) => [file.path, file.text]));
    this.original = new Map(this.saved);
  }

  /** Opens the draft kept for a suite, if one is, over the saved files. */
  static async open(options: SuiteDraftOptions): Promise<SuiteDraft> {
    const draft = new SuiteDraft(options);
    let stored: StoredDraft | undefined;
    try {
      stored = await options.storage.load(options.id);
    } catch {
      // A store that cannot be read has no draft.
    }
    if (stored?.version === 1) draft.restore(stored);
    return draft;
  }

  private restore(stored: StoredDraft): void {
    const known = (changes: Record<string, unknown>): Record<string, unknown> => {
      const files = Object.entries(changes).filter(
        ([path, json]) => this.saved.has(path) && !same(this.saved.get(path), json),
      );
      // The renames of code are kept with a changed file, which they came with.
      const renames = Object.hasOwn(changes, RENAMES) && files.length > 0;
      return Object.fromEntries(renames ? [...files, [RENAMES, changes[RENAMES]]] : files);
    };
    const keep = (changes: Record<string, unknown>): Record<string, unknown> =>
      Object.fromEntries(
        Object.entries(changes).filter(([path]) => path === RENAMES || this.saved.has(path)),
      );
    this.applied = Array.isArray(stored.applied) ? (stored.applied as CodeRename[]) : [];
    this.steps = {
      past: stored.past.map(keep),
      present: known(stored.present),
      future: stored.future.map(keep),
    };
    this.basis = { ...stored.basis };
  }

  /** The view of one model of the suite, by its file, made once. */
  modelDraft(file: string, model: MscapeModel, key = file): Draft {
    let view = this.views.get(key);
    if (!view) {
      if (!this.saved.has(file)) throw new Error(`${file} is not a file of this suite`);
      view = new Draft(this, file, model, key);
      this.views.set(key, view);
    }
    return view;
  }

  // ───────────────────────────── reading ─────────────────────────────

  get revision(): number {
    return this.revisionCount;
  }

  has(path: string): boolean {
    return this.saved.has(path);
  }

  /** The draft's file at a path: the changed one, or the saved one. */
  fileAt(path: string): unknown {
    if (!this.saved.has(path)) throw new Error(`${path} is not a file of this suite`);
    return Object.hasOwn(this.steps.present, path)
      ? this.steps.present[path]
      : this.saved.get(path);
  }

  /** The saved file at a path. */
  savedAt(path: string): unknown {
    if (!this.saved.has(path)) throw new Error(`${path} is not a file of this suite`);
    return this.saved.get(path);
  }

  /** The saved text of the file at a path, if it is known. */
  savedTextAt(path: string): string | undefined {
    if (!this.saved.has(path)) throw new Error(`${path} is not a file of this suite`);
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

  /** The draft's files, with their saved text (for a rename, which keeps their layout). */
  currentFiles(): DraftFile[] {
    return this.paths.map((path) => ({
      path,
      json: this.fileAt(path),
      text: this.textAt(path),
    }));
  }

  /** Whether the suite has methods: its code follows renames, and its agents' attributes have names a method's agent does not. */
  get hasMethods(): boolean {
    return (this.options.options?.methods?.size ?? 0) > 0;
  }

  /** The renames of the code of the suite's methods the draft has made, in order, since it was started. */
  private renamesOf(step: Record<string, unknown>): CodeRename[] {
    const found = step[RENAMES];
    return Array.isArray(found) ? (found as CodeRename[]) : [];
  }

  /**
   * What the code of the suite's methods is to be given when the draft is saved,
   * in order: the renames the draft has made, less those the code has had already;
   * and the reverse of those the code has had that undo has since taken back.
   */
  pendingRenames(): CodeRename[] {
    const now = this.renamesOf(this.steps.present);
    let common = 0;
    while (
      common < now.length &&
      common < this.applied.length &&
      sameRename(now[common]!, this.applied[common]!)
    )
      common++;
    return [...this.applied.slice(common).reverse().map(reversed), ...now.slice(common)];
  }

  /** Records that the code has been given the pending renames, as the draft is saved. */
  markRenamesApplied(): void {
    this.applied = this.renamesOf(this.steps.present);
    this.changed();
  }

  /** The paths of the files that differ from the saved ones. */
  changedPaths(): string[] {
    return this.paths.filter((path) => !same(this.saved.get(path), this.fileAt(path)));
  }

  get canUndo(): boolean {
    return this.steps.past.length > 0;
  }

  get canRedo(): boolean {
    return this.steps.future.length > 0;
  }

  /** Changed files whose saved file is not the one the draft was made from. */
  behind(): string[] {
    return this.changedPaths().filter(
      (path) =>
        this.basis[path] !== undefined && this.basis[path] !== fingerprint(this.saved.get(path)),
    );
  }

  /** The suite's files read as the draft has them now: which make and show each model. */
  layout(): SuiteLayout {
    return this.current().layout;
  }

  private current(): { revision: number; layout: SuiteLayout; checked: Map<string, Checked> } {
    if (this.known?.revision !== this.revisionCount) {
      const files = this.paths.map((path) => ({ path, json: this.fileAt(path) }));
      const folder = this.paths[0]!.slice(0, this.paths[0]!.lastIndexOf('/'));
      this.known = {
        revision: this.revisionCount,
        layout: suiteLayout(this.suite ?? `${folder}/(no suite file)`, files),
        checked: new Map(),
      };
    }
    return this.known;
  }

  /** The files a model is resolved from, own first, as the draft has them. */
  chainOf(file: string): string[] {
    return [...(this.layout().chains.get(file) ?? [file])];
  }

  /** A model's files resolved and checked, once for each change. */
  check(file: string): Checked {
    const known = this.current();
    let checked = known.checked.get(file);
    if (!checked) {
      const [own, ...bases] = this.chainOf(file).map((path) => this.fileAt(path));
      try {
        const model = resolveModel(own, { bases });
        checked = {
          model,
          diagnostics: checkModel(
            model,
            this.options.options?.library ?? coreLibrary,
            this.options.options?.methods ?? new Map(),
          ),
        };
      } catch (error) {
        checked = {
          model: undefined,
          diagnostics:
            error instanceof ModelFormatError
              ? [...error.diagnostics]
              : [{ path: '', severity: 'error', message: messageOf(error) }],
        };
      }
      known.checked.set(file, checked);
    }
    return checked;
  }

  /**
   * The models a changed file makes or shows that have errors, by file: what
   * stops a save. The model files of the suite among them are checked.
   */
  modelsWithErrors(): string[] {
    const changed = new Set(this.changedPaths());
    const layout = this.layout();
    const models = [...layout.chains.keys()].filter((file) =>
      [file, ...(layout.chains.get(file) ?? [])].some((path) => changed.has(path)),
    );
    return models.filter((file) =>
      this.check(file).diagnostics.some((d) => d.severity === 'error'),
    );
  }

  /** For `useSyncExternalStore`. */
  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  // ───────────────────────────── changing ─────────────────────────────

  /**
   * Makes whole new files the draft's files at their paths: one step of undo. A
   * file the same as the draft's is no change; one the same as the saved file
   * takes its path out of the changed files.
   */
  setFiles(
    changes: Readonly<Record<string, unknown>>,
    codeRenames: readonly CodeRename[] = [],
  ): void {
    const present = { ...this.steps.present };
    let changed = codeRenames.length > 0;
    if (changed) present[RENAMES] = [...this.renamesOf(present), ...codeRenames];
    for (const [path, json] of Object.entries(changes)) {
      if (same(this.fileAt(path), json)) continue;
      changed = true;
      if (same(this.saved.get(path), json)) delete present[path];
      else present[path] = json;
    }
    if (changed) this.step(present);
  }

  /** Makes a whole new file the draft's file at a path: one step of undo. */
  set(path: string, json: unknown): void {
    this.setFiles({ [path]: json });
  }

  /** Puts the draft back to the saved files. It is a step: undo brings the draft back. */
  discard(): void {
    if (Object.keys(this.steps.present).length === 0) return;
    // The code keeps the renames it has had: they were saved with the files.
    this.step(this.applied.length > 0 ? { [RENAMES]: this.applied } : {});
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
    this.revisionCount++;
    this.keep();
    for (const listener of [...this.listeners]) listener();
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
      await storage.save(this.id, {
        version: 1,
        past,
        present,
        future,
        basis: this.basis,
        applied: this.applied,
      });
    } catch {
      // A draft that cannot be kept is still the draft of this visit.
    }
  }
}

/** One model's view of its suite's draft: what Design shows and Run runs. */
export class Draft {
  /** The model's key in the Studio. */
  readonly id: string;
  private lastModel: MscapeModel;
  private snapshot: DraftState | undefined;

  constructor(
    readonly suite: SuiteDraft,
    /** The model's own file. */
    readonly file: string,
    model: MscapeModel,
    id: string,
  ) {
    this.id = id;
    this.lastModel = model;
  }

  /** Opens one model's files as a draft of their own (kept by the model's ID). */
  static async open(options: DraftOptions): Promise<Draft> {
    const suite = await SuiteDraft.open({
      id: options.id,
      files: options.files,
      storage: options.storage,
      ...(options.options && { options: options.options }),
      ...(options.keepAfter !== undefined && { keepAfter: options.keepAfter }),
      ...(options.depth !== undefined && { depth: options.depth }),
    });
    return suite.modelDraft(options.files[0]!.path, options.model, options.id);
  }

  /** The repo paths of the model's files, own file first. */
  get paths(): readonly string[] {
    return this.suite.chainOf(this.file);
  }

  /** The files as the catalogue loaded them. */
  get original(): ReadonlyMap<string, unknown> {
    return this.suite.original;
  }

  fileAt(path: string): unknown {
    return this.suite.fileAt(path);
  }

  savedAt(path: string): unknown {
    return this.suite.savedAt(path);
  }

  savedTextAt(path: string): string | undefined {
    return this.suite.savedTextAt(path);
  }

  textAt(path: string): string {
    return this.suite.textAt(path);
  }

  textOf(path: string, json: unknown): string {
    return this.suite.textOf(path, json);
  }

  /** The model's files as the draft has them, own first. */
  currentFiles(): DraftFile[] {
    return this.paths.map((path) => ({ path, json: this.fileAt(path) }));
  }

  /** The model's saved files, own first. */
  savedFiles(): DraftFile[] {
    return this.paths.map((path) => ({ path, json: this.savedAt(path) }));
  }

  set(path: string, json: unknown): void {
    this.suite.set(path, json);
  }

  setFiles(
    changes: Readonly<Record<string, unknown>>,
    codeRenames: readonly CodeRename[] = [],
  ): void {
    this.suite.setFiles(changes, codeRenames);
  }

  undo(): void {
    this.suite.undo();
  }

  redo(): void {
    this.suite.redo();
  }

  discard(): void {
    this.suite.discard();
  }

  markSaved(path: string, text?: string): void {
    this.suite.markSaved(path, text);
  }

  flush(): Promise<void> {
    return this.suite.flush();
  }

  readonly subscribe = (listener: () => void): (() => void) => this.suite.subscribe(listener);
  readonly getState = (): DraftState => this.state;

  get state(): DraftState {
    if (this.snapshot?.revision !== this.suite.revision) this.snapshot = this.refresh();
    return this.snapshot;
  }

  /** Resolves and checks the model's files, and makes the state the UI reads. */
  private refresh(): DraftState {
    const suite = this.suite;
    const files = this.currentFiles();
    const checked = suite.check(this.file);
    if (checked.model) this.lastModel = checked.model;
    const diagnostics = checked.diagnostics;
    const changed = suite.changedPaths();
    const errors = diagnostics.filter((d) => d.severity === 'error').length;
    const status: DraftStatus = changed.length === 0 ? 'saved' : errors > 0 ? 'errors' : 'draft';
    return {
      revision: suite.revision,
      status,
      files,
      changed,
      diagnostics,
      errors,
      warnings: diagnostics.length - errors,
      model: this.lastModel,
      current: checked.model !== undefined,
      shown: this.shown(),
      canUndo: suite.canUndo,
      canRedo: suite.canRedo,
      behind: suite.behind(),
      codeRenames: suite.pendingRenames(),
      persistent: suite.options.storage.persistent,
    };
  }

  /** The model's mview and run specs from the draft's files, each where it reads. */
  private shown(): DraftState['shown'] {
    const suite = this.suite;
    const layout = suite.layout();
    const entryOf = layout.models.find((model) => model.file === this.file);
    const suiteJson = suite.suite && suite.has(suite.suite) ? suite.fileAt(suite.suite) : undefined;
    const entries =
      isPlain(suiteJson) && Array.isArray(suiteJson['models']) ? suiteJson['models'] : [];
    const entry: unknown = entryOf ? entries[entryOf.entry] : undefined;
    if (!isPlain(entry) || !isPlain(suiteJson)) return {};
    const folder = layout.folder;
    const at = (name: string) => `${folder}/${name}`;
    const shown: { mview?: MView; runSpecs?: RunSpec[]; runSpec?: RunSpec } = {};
    const mviewName = typeof entry['mview'] === 'string' ? entry['mview'] : suiteJson['mview'];
    if (typeof mviewName === 'string' && suite.has(at(mviewName))) {
      try {
        const bases = suite.paths
          .filter((path) => suiteFileKind(path) === 'mview')
          .map((path) => suite.fileAt(path));
        shown.mview = resolveMView(suite.fileAt(at(mviewName)), { bases });
      } catch {
        // The catalogue's mview is shown.
      }
    }
    const spec = (value: unknown): RunSpec | undefined => {
      try {
        if (typeof value === 'string')
          return suite.has(at(value)) ? parseRunSpec(suite.fileAt(at(value))) : undefined;
        return isPlain(value) ? parseRunSpec(value) : undefined;
      } catch {
        return undefined;
      }
    };
    if (Array.isArray(entry['runSpecs'])) {
      const specs = entry['runSpecs'].map(spec);
      if (specs.every((s) => s !== undefined)) shown.runSpecs = specs as RunSpec[];
    }
    if (entry['runSpec'] !== undefined) {
      const one = spec(entry['runSpec']);
      if (one) shown.runSpec = one;
    }
    return shown;
  }
}
