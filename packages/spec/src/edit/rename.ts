// SPDX-License-Identifier: EPL-2.0
//
// Renaming an element's ID across a suite (docs/model-editor.md, "Renames and
// suite drafts: what was built"). An element is renamed where it is defined,
// and every file of the suite that names it changes with it, in one step: the
// model files (the definition, the overrides of it in other agent types and
// in overlays, the references in acts and in overlays' entries and paths), the
// mviews, run specs and run tests the models are shown and run with, and the
// run specs written in the suite file.
//
// A file several models share (an mview, a run spec) names an element of each
// of them at once, so where it names the element, the element is renamed in
// each model that has it too, where that model defines it.
import { checkModel } from '../metamodel/check';
import { ModelFormatError } from '../metamodel/schema';
import {
  MODEL_OVERLAY,
  resolveModelWithOrigins,
  resolveOverlays,
  typeOfPath,
  type Level,
  type Origins,
} from '../metamodel/resolve';
import type { Model } from '../metamodel/types';
import { checkMView } from '../mview/check';
import { resolveMView } from '../mview/schema';
import { checkRunSpec, checkRunTest } from '../runspec/check';
import { lookupIn } from '../runspec/runs';
import { parseRunSpec, parseRunTest } from '../runspec/schema';
import type { RunSpec } from '../runspec/types';
import { lockOf, overrideAt, subtypesOf } from './edit';
import { printJson } from './json-text';
import { indexReferences } from './references';
import { suiteFileKind, suiteLayout, type SuiteFile, type SuiteLayout } from './suite';
import { methodNamesOf } from '../metamodel/check';
import { reservedIdReason, type CodeRename } from '../suite/method-types';

type Plain = Record<string, unknown>;
const isPlain = (value: unknown): value is Plain =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const join = (path: string, key: string) => (path === '' ? key : `${path}.${key}`);
const parentOf = (path: string) => path.slice(0, Math.max(0, path.lastIndexOf('.')));
const lastOf = (path: string) => path.slice(path.lastIndexOf('.') + 1);
const below = (path: string, ancestor: string) =>
  path === ancestor || path.startsWith(`${ancestor}.`);
const code = (text: string) => `\`${text}\``;
const ID = /^[A-Za-z_][A-Za-z0-9_]*$/;

/** A file of the suite, with its text as saved where it is known (its layout is kept). */
export interface RenameFile extends SuiteFile {
  readonly text?: string | undefined;
}

/** A rename of an element's ID. */
export interface Rename {
  /** The suite file's path. */
  readonly suite: string;
  /** Every file of the suite's folder: model files, mviews, run specs, run tests and the suite file. */
  readonly files: readonly RenameFile[];
  /** The model file being designed. */
  readonly model: string;
  /** The element, by its path in that model (`agents.person.attributes.calm`); `''` for the model itself. */
  readonly path: string;
  /** The new ID. */
  readonly to: string;
  /**
   * Whether the suite has methods (a methods folder with code). Their code follows a rename
   * (`codeRenames` of the result), and the attributes of its agents may not be named as a method's
   * agent is (`id`, `cell`, `period`).
   */
  readonly hasMethods?: boolean | undefined;
}

/** What a rename gives: the files it changes, or why it was not made. */
export type RenameResult =
  | {
      readonly ok: true;
      /** The changed files, as text (laid out after their saved text) and JSON. */
      readonly files: readonly {
        readonly path: string;
        readonly text: string;
        readonly json: Plain;
      }[];
      /** The element's new path in the model designed. */
      readonly path: string;
      /**
       * What the code of the suite's methods follows, in order: the properties and types
       * generated for the models, and the exports that implement method acts, that the rename
       * changes. Empty where the suite has no methods.
       */
      readonly codeRenames: readonly CodeRename[];
    }
  | { readonly ok: false; readonly reason: string };

/** Thrown inside a rename to refuse it. */
class Refusal extends Error {}
const refuse = (reason: string): never => {
  throw new Refusal(reason);
};

/** The sections whose elements are renamed, by the key of the record that holds them. */
const RENAMED: ReadonlySet<string> = new Set([
  'attributes',
  'options',
  'acts',
  'members',
  'styles',
  'agents',
  'spaces',
  'valueLayers',
]);
/** What a type passes to the types that extend it. */
const INHERITED: ReadonlySet<string> = new Set(['attributes', 'acts', 'styles']);

/** Renames an element's ID in every file of its suite that names it. */
export function renameElement(rename: Rename): RenameResult {
  try {
    return new Renaming(rename).run();
  } catch (error) {
    if (error instanceof Refusal) return { ok: false, reason: error.message };
    if (error instanceof ModelFormatError) {
      const problems = error.diagnostics.map((d) => `${d.path || '(model)'}: ${d.message}`);
      return { ok: false, reason: `A model of the suite does not resolve: ${problems.join('; ')}` };
    }
    throw error;
  }
}

/** A model file opened: its flat model with abstract types, where each part comes from, and the merged file. */
interface Opened {
  readonly file: string;
  readonly id: string;
  readonly source: Plain;
  readonly chain: readonly string[];
  readonly model: Model;
  readonly origins: Origins;
  readonly merged: Plain;
  /** Agents, scapes and spaces by reference (`region.farmer`), to their paths; the root scape `''`. */
  readonly owners: ReadonlyMap<string, string>;
}

/** An element where it is defined: the model file and its path there. */
interface Root {
  readonly file: string;
  readonly path: string;
}

/** The ids of a path of the flat model: the keys at odd places (`agents.region.agents.farmer` → region, farmer). */
const idsOf = (path: string) => (path === '' ? [] : path.split('.').filter((_, i) => i % 2 === 1));
/** The path of an agent type (`region.farmer` → `agents.region.agents.farmer`). */
const typeAt = (type: string) =>
  type === ''
    ? ''
    : type
        .split('.')
        .map((id) => `agents.${id}`)
        .join('.');

class Renaming {
  readonly #files: Map<string, RenameFile>;
  readonly #layout: SuiteLayout;
  readonly #opened = new Map<string, Opened>();
  readonly #from: string;
  /** The model files the rename changes. */
  readonly #renamedModels = new Set<string>();

  constructor(readonly rename: Rename) {
    this.#files = new Map(rename.files.map((file) => [file.path, file]));
    this.#layout = suiteLayout(rename.suite, rename.files);
    this.#from = rename.path === '' ? '' : lastOf(rename.path);
  }

  run(): RenameResult {
    const { model, path, to } = this.rename;
    if (!this.#files.has(model) || suiteFileKind(model) !== 'model')
      refuse(`${model} is not a model file of the suite`);
    if (!ID.test(to)) {
      refuse(`${code(to)} is not an ID: letters, digits and _, not starting with a digit`);
    }
    const designed = this.open(model);
    if (path === '') return this.renameModel(designed);
    if (to === this.#from) refuse(`It is ${code(to)} already.`);
    const keys = path.split('.');
    if (keys.length < 2 || !RENAMED.has(keys[keys.length - 2]!))
      refuse(`${code(path)} is not an element with an ID`);
    if (!designed.origins.has(path)) refuse(`There is no ${code(path)}`);
    this.ensureDefinedHere(designed, path);
    if (this.rename.hasMethods && keys[keys.length - 2] === 'attributes') {
      const owner = pathIn(designed.model, parentOf(parentOf(path)));
      if (!(isPlain(owner) && owner['kind'] === 'space')) {
        const reason = reservedIdReason(to);
        if (reason) refuse(reason);
      }
    }

    // The elements renamed, where each is defined; a file shared with another model that has the
    // element too brings that model's definition in.
    const roots: Root[] = [{ file: model, path }];
    for (let round = 0; ; round++) {
      if (round > this.#layout.models.length + 1) refuse('The rename does not settle');
      const outcome = this.renameRoots(roots);
      if (outcome.more.length === 0) {
        this.ensureNoNewErrors(outcome.files, outcome.affected);
        for (const file of outcome.renamed.keys()) this.#renamedModels.add(file);
        for (const [file, paths] of outcome.renamed)
          this.ensureMethodsStillRun(this.open(file), paths);
        const codeRenames = this.rename.hasMethods ? this.codeRenames(outcome.renamed) : [];
        return {
          ok: true,
          files: [...outcome.files].map(([file, json]) => ({
            path: file,
            json,
            text: printJson(json, this.#files.get(file)?.text),
          })),
          path: this.renamedPath(outcome.renamed.get(model) ?? [path], path),
          codeRenames,
        };
      }
      roots.push(...outcome.more);
    }
  }

  // ───────────────────────────── models ─────────────────────────────

  json(file: string): unknown {
    return this.#files.get(file)?.json;
  }

  open(file: string): Opened {
    let opened = this.#opened.get(file);
    if (opened) return opened;
    const source = this.json(file);
    if (!isPlain(source)) refuse(`${file} is not a model file`);
    const chain = this.#layout.chains.get(file) ?? [file];
    const bases = chain.slice(1).map((base) => this.json(base));
    const { model, origins } = resolveModelWithOrigins(source, {
      bases,
      keepAbstract: true,
      unchecked: true,
    });
    const merged = resolveOverlays(source, { bases }, MODEL_OVERLAY);
    opened = {
      file,
      id: model.id,
      source: source as Plain,
      chain,
      model,
      origins,
      merged,
      owners: ownersOf(model as unknown as Plain),
    };
    this.#opened.set(file, opened);
    return opened;
  }

  /** The label of a model file, or its ID. */
  modelLabel(file: string): string {
    const json = this.json(file);
    return isPlain(json) && typeof json['label'] === 'string'
      ? json['label']
      : isPlain(json) && typeof json['id'] === 'string'
        ? json['id']
        : file;
  }

  /** The label of the element at a path of an opened model, or its ID. */
  labelAt(opened: Opened, path: string): string {
    let value: unknown = opened.model;
    for (const key of path === '' ? [] : path.split('.'))
      value = isPlain(value) ? value[key] : undefined;
    return isPlain(value) && typeof value['label'] === 'string' ? value['label'] : lastOf(path);
  }

  /** A level's name: the base's label, or the agent type's. */
  levelName(opened: Opened, level: Level): string {
    if (level.file !== opened.id) {
      const base = opened.chain.find((file) => this.open(file).id === level.file);
      return base ? this.modelLabel(base) : level.file;
    }
    return this.labelAt(opened, typeAt(level.type ?? ''));
  }

  /** Refuses a rename from anywhere but where the element is defined. */
  ensureDefinedHere(opened: Opened, path: string): void {
    const label = this.labelAt(opened, path);
    const lock = lockOf(opened, path);
    if (lock) refuse(`${label} comes from ${this.levelName(opened, lock)}. Rename it there.`);
    if (overrideAt(opened, path) === path) {
      const level = opened.origins.get(path)!.overrides!;
      refuse(
        `${label} overrides ${this.levelName(opened, level)}. Rename it there; the override follows.`,
      );
    }
  }

  /** Where an element of a model is defined, past what inherits and what overrides it. */
  definitionOf(opened: Opened, path: string): Root | undefined {
    let model = opened;
    let at = path;
    for (let steps = 0; steps < 64; steps++) {
      const origin = model.origins.get(at);
      if (!origin) return undefined;
      if (origin.inheritedFrom !== undefined) {
        at = origin.defined;
        if (!model.origins.has(at)) return undefined;
        continue;
      }
      const overrides = origin.overrides;
      if (overrides) {
        if (overrides.type !== undefined && overrides.file === model.id) {
          const type = typeOfPath(at) ?? '';
          at = `${typeAt(overrides.type)}${at.slice(typeAt(type).length)}`;
        } else {
          const base = model.chain.slice(1).find((file) => this.open(file).id === overrides.file);
          if (!base) return undefined;
          model = this.open(base);
        }
        continue;
      }
      const file = model.chain.find((candidate) => this.open(candidate).id === origin.file);
      return file === undefined ? undefined : { file, path: at };
    }
    return undefined;
  }

  /** The paths a model has of the roots: each root and its copies in the types that extend its type. */
  pathsIn(opened: Opened, roots: readonly Root[]): string[] {
    const found = new Set<string>();
    for (const root of roots) {
      if (!opened.chain.includes(root.file)) continue;
      const type = typeOfPath(root.path) ?? '';
      const rest = root.path.slice(typeAt(type).length);
      const section = rest.split('.')[1];
      const candidates = [root.path];
      if (type !== '' && section !== undefined && INHERITED.has(section)) {
        for (const subtype of subtypesOf(opened.merged, type)) candidates.push(`${subtype}${rest}`);
      }
      for (const candidate of candidates) {
        if (opened.origins.has(candidate) || hasPath(opened.merged, candidate))
          found.add(candidate);
      }
    }
    return [...found];
  }

  renamedPath(paths: readonly string[], path: string): string {
    for (const at of paths)
      if (below(path, at)) return `${join(parentOf(at), this.rename.to)}${path.slice(at.length)}`;
    return path;
  }

  // ───────────────────────────── renaming ─────────────────────────────

  renameRoots(roots: readonly Root[]): {
    files: Map<string, Plain>;
    affected: string[];
    renamed: Map<string, string[]>;
    more: Root[];
  } {
    const files = new Map<string, Plain>();
    const renamed = new Map<string, string[]>();
    const rootFiles = new Set(roots.map((root) => root.file));
    const affected = [...this.#layout.chains]
      .filter(([, chain]) => chain.some((file) => rootFiles.has(file)))
      .map(([file]) => file);
    for (const file of affected) {
      const opened = this.open(file);
      const paths = this.pathsIn(opened, roots);
      renamed.set(file, paths);
      for (const path of paths) this.ensureFree(opened, path);
      const json = this.renameInModel(opened, paths);
      if (json) files.set(file, json);
    }

    // The files the models are shown and run with.
    const more: Root[] = [];
    const known = new Set(roots.map((root) => `${root.file}#${root.path}`));
    for (const [file, models] of this.#layout.modelsOf) {
      const kind = suiteFileKind(file);
      if (kind === 'model' || kind === undefined) continue;
      const mine = models.filter((model) => renamed.has(model));
      if (mine.length === 0) continue;
      const paths = [...new Set(mine.flatMap((model) => renamed.get(model)!))];
      const renamer = this.renamer(paths, mine);
      let json: Plain | undefined;
      if (kind === 'suite') json = this.renameInSuite(file, renamed);
      else json = renameInFile(kind, this.json(file), renamer);
      if (!json) continue;
      files.set(file, json);
      if (kind === 'suite') continue;
      // Another model shown or run with the file that has the element too renames it as well.
      for (const other of models) {
        if (renamed.has(other)) continue;
        let opened: Opened;
        try {
          opened = this.open(other);
        } catch {
          continue;
        }
        for (const path of paths) {
          const root = opened.origins.has(path) ? this.definitionOf(opened, path) : undefined;
          if (root && !known.has(`${root.file}#${root.path}`)) {
            known.add(`${root.file}#${root.path}`);
            more.push(root);
          }
        }
      }
    }
    return { files, affected, renamed, more };
  }

  /** Refuses a new ID that is taken beside the element. */
  ensureFree(opened: Opened, path: string): void {
    const beside = join(parentOf(path), this.rename.to);
    if (opened.origins.has(beside) || hasPath(opened.merged, beside)) {
      const owner = parentOf(parentOf(path));
      const where = owner === '' ? this.modelLabel(opened.file) : this.labelAt(opened, owner);
      refuse(`${code(this.rename.to)} is taken in ${where}.`);
    }
  }

  /**
   * Refuses to rename a method act that a model of the suite the rename does not reach also has:
   * the suite's one implementation runs both, under its name, and would stop running there.
   */
  ensureMethodsStillRun(opened: Opened, paths: readonly string[]): void {
    const from = this.#from;
    if (!this.rename.hasMethods) return;
    if (!paths.some((path) => this.isMethod(opened, path))) return;
    for (const { file } of this.#layout.models) {
      if (this.#renamedModels.has(file)) continue;
      let other: Opened;
      try {
        other = this.open(file);
      } catch {
        continue;
      }
      if (!methodNamesOf(other.model).has(from)) continue;
      refuse(
        `${code(from)} is also a method act of ${this.modelLabel(file)}, which the rename does not reach, and a suite's methods are run by the name of the act.`,
      );
    }
  }

  isMethod(opened: Opened, path: string): boolean {
    const element = pathIn(opened.model, path);
    return isPlain(element) && element['kind'] === 'method';
  }

  /** What the code of the suite's methods follows of a rename: its changes of IDs, by property, type and export. */
  codeRenames(renamed: ReadonlyMap<string, readonly string[]>): CodeRename[] {
    const to = this.rename.to;
    const found = new Map<string, CodeRename>();
    const note = (change: CodeRename) =>
      found.set(`${change.kind}:${'agent' in change ? change.agent : ''}:${change.from}`, change);
    for (const [file, paths] of renamed) {
      const opened = this.open(file);
      for (const path of paths) {
        const keys = path.split('.');
        const section = keys.at(-2);
        if (section === 'attributes') {
          const owner = parentOf(parentOf(path));
          const ownerElement = pathIn(opened.model, owner);
          if (isPlain(ownerElement) && ownerElement['kind'] === 'space') continue;
          note({ kind: 'attribute', agent: idsOf(owner).join('.'), from: this.#from, to });
        } else if ((section === 'acts' || section === 'members') && this.isMethod(opened, path)) {
          note({ kind: 'method', from: this.#from, to });
        } else if (section === 'agents') {
          const ids = idsOf(path);
          const depth = ids.length - 1;
          for (const [ref, at] of opened.owners) {
            if (ref === '' || !(at === path || at.startsWith(`${path}.`))) continue;
            if (at.split('.').includes('spaces')) continue;
            const before = ref.split('.');
            const after = [...before];
            after[depth] = to;
            note({ kind: 'type', from: before.join('.'), to: after.join('.') });
          }
        }
      }
    }
    return [...found.values()];
  }

  /** A model's own file with the element renamed in it, or undefined where it does not change. */
  renameInModel(opened: Opened, paths: readonly string[]): Plain | undefined {
    const json = clone(opened.source);
    const to = this.rename.to;
    const renamePath = (path: string) => this.renamedPath(paths, path);

    // References, where the model's own file writes them.
    const index = indexReferences(opened.model);
    const done = new Set<string>();
    for (const [target, references] of index) {
      const at = paths.find((path) => below(target, path));
      if (at === undefined) continue;
      // The ids of the target after the element's: the element is that many from the end of a reference.
      const after = idsOf(target).length - idsOf(at).length;
      for (const reference of references) {
        const location = locate(opened, reference.from);
        if (!location || location.file !== opened.id) continue;
        const key = JSON.stringify(location.keys);
        if (done.has(key)) continue;
        done.add(key);
        const value = valueAt(json, location.keys);
        if (typeof value !== 'string') continue;
        const parts = value.split('.');
        const i = parts.length - 1 - after;
        if (parts[i] !== this.#from) continue;
        parts[i] = to;
        setAt(json, location.keys, parts.join('.'));
      }
    }

    // An agent type's parent, by `extends`.
    if (paths.some((path) => path.split('.').at(-2) === 'agents')) {
      const visit = (scape: unknown, at: string) => {
        const agents = isPlain(scape) ? scape['agents'] : undefined;
        if (!isPlain(agents)) return;
        for (const [id, agent] of Object.entries(agents)) {
          if (!isPlain(agent)) continue;
          const path = join(at, `agents.${id}`);
          const parent = agent['extends'];
          if (typeof parent === 'string') {
            const renamed = idsOf(renamePath(typeAt(parent))).join('.');
            if (renamed !== parent) {
              const keys = keysInFile(json, `${path}.extends`);
              if (keys) setAt(json, keys, renamed);
            }
          }
          visit(agent, path);
        }
      };
      visit(opened.merged, '');
    }

    // The element's key, and the overlay's paths.
    if (!('extends' in json)) {
      for (const path of paths)
        if (hasPath(json, path)) renameKey(pathIn(json, parentOf(path)) as Plain, lastOf(path), to);
    } else {
      for (const section of ['add', 'replace']) {
        const entries = json[section];
        if (!isPlain(entries)) continue;
        const renamed: Plain = {};
        for (const [entry, value] of Object.entries(entries)) {
          for (const path of paths) {
            if (path.startsWith(`${entry}.`)) {
              const rest = path.slice(entry.length + 1);
              if (hasPath(value, rest))
                renameKey(pathIn(value, parentOf(rest)) as Plain, lastOf(rest), to);
            }
          }
          renamed[renamePath(entry)] = value;
        }
        json[section] = renamed;
      }
      if (Array.isArray(json['remove'])) {
        json['remove'] = json['remove'].map((path) =>
          typeof path === 'string' ? renamePath(path) : path,
        );
      }
    }
    return JSON.stringify(json) === JSON.stringify(opened.source) ? undefined : json;
  }

  /** How references outside the model files are renamed, for the models a file shows or runs. */
  renamer(paths: readonly string[], models: readonly string[]): Renamer {
    const owners = new Map<string, string>();
    for (const model of models)
      for (const [ref, path] of this.open(model).owners)
        if (!owners.has(ref)) owners.set(ref, path);
    const renamePath = (path: string) => this.renamedPath(paths, path);
    const to = this.rename.to;
    return {
      path: renamePath,
      owner: (ref) => owners.get(ref) ?? (ref === '' ? '' : typeAt(ref)),
      style: (id) =>
        paths.some((path) => path.split('.').at(-2) === 'styles' && lastOf(path) === id) ? to : id,
    };
  }

  /** The suite file with the run specs it holds renamed, each for its own model. */
  renameInSuite(file: string, renamed: ReadonlyMap<string, readonly string[]>): Plain | undefined {
    const source = this.json(file);
    if (!isPlain(source) || !Array.isArray(source['models'])) return undefined;
    const json = clone(source);
    const entries = json['models'] as unknown[];
    for (const model of this.#layout.models) {
      const paths = renamed.get(model.file);
      const entry = entries[model.entry];
      if (!paths || !isPlain(entry)) continue;
      const renamer = this.renamer(paths, [model.file]);
      if (Array.isArray(entry['runSpecs']))
        entry['runSpecs'].forEach((spec) => isPlain(spec) && renameRunSpec(spec, renamer));
      if (isPlain(entry['runSpec'])) renameRunSpec(entry['runSpec'], renamer);
    }
    return JSON.stringify(json) === JSON.stringify(source) ? undefined : json;
  }

  // ───────────────────────────── the model's own ID ─────────────────────────────

  renameModel(designed: Opened): RenameResult {
    const { to } = this.rename;
    const from = designed.id;
    if (to === from) refuse(`It is ${code(to)} already.`);
    for (const [file] of this.#layout.chains) {
      if (this.open(file).id === to) refuse(`${code(to)} is the ID of ${this.modelLabel(file)}.`);
    }
    const files = new Map<string, Plain>();
    const own = clone(designed.source);
    own['id'] = to;
    files.set(designed.file, own);
    const affected = [designed.file];
    for (const [file, chain] of this.#layout.chains) {
      if (chain[1] !== designed.file) continue;
      const json = clone(this.json(file) as Plain);
      json['extends'] = to;
      files.set(file, json);
      affected.push(file);
    }
    const entry = this.#layout.models.find((model) => model.file === designed.file);
    const respec = (spec: Plain) => {
      if (spec['model'] === from) spec['model'] = to;
    };
    for (const file of entry?.runSpecs ?? []) {
      const json = clone(this.json(file));
      if (!isPlain(json) || json['model'] !== from) continue;
      respec(json);
      files.set(file, json);
    }
    const suite = this.json(this.rename.suite);
    if (entry && isPlain(suite) && Array.isArray(suite['models'])) {
      const json = clone(suite);
      const own = (json['models'] as unknown[])[entry.entry];
      if (isPlain(own)) {
        if (Array.isArray(own['runSpecs']))
          own['runSpecs'].forEach((spec) => isPlain(spec) && respec(spec));
        if (isPlain(own['runSpec'])) respec(own['runSpec']);
      }
      if (JSON.stringify(json) !== JSON.stringify(suite)) files.set(this.rename.suite, json);
    }
    this.ensureNoNewErrors(files, affected);
    return {
      ok: true,
      files: [...files].map(([file, json]) => ({
        path: file,
        json,
        text: printJson(json, this.#files.get(file)?.text),
      })),
      path: '',
      codeRenames: [],
    };
  }

  // ───────────────────────────── checking ─────────────────────────────

  /** Refuses a rename that leaves a model, or what it is shown or run with, with errors it did not have. */
  ensureNoNewErrors(changed: ReadonlyMap<string, Plain>, affected: readonly string[]): void {
    const now = (file: string) => (changed.has(file) ? changed.get(file) : this.json(file));
    const before = (file: string) => this.json(file);
    for (const model of this.#layout.models) {
      if (!affected.includes(model.file)) continue;
      const touched = [
        ...model.chain,
        ...model.mviews,
        ...model.runSpecs,
        ...model.runTests,
        this.rename.suite,
      ];
      if (!touched.some((file) => changed.has(file))) continue;
      const old = this.errorsOf(model.file, before);
      const errors = this.errorsOf(model.file, now);
      if (errors.length > old.length) {
        refuse(
          `The rename would leave errors in ${this.modelLabel(model.file)}: ${errors
            .filter((e) => !old.includes(e))
            .slice(0, 3)
            .join('; ')}`,
        );
      }
    }
  }

  /** The errors of a model and of what it is shown and run with, as messages with their paths. */
  errorsOf(file: string, json: (file: string) => unknown): string[] {
    const model = this.#layout.models.find((candidate) => candidate.file === file);
    if (!model) return [];
    const errors: string[] = [];
    const note = (
      where: string,
      diagnostics: readonly { severity: string; path: string; message: string }[],
    ) => {
      for (const d of diagnostics)
        if (d.severity === 'error') errors.push(`${where} ${d.path}: ${d.message}`);
    };
    let resolved: Model;
    try {
      resolved = resolveModelWithOrigins(json(file), {
        bases: model.chain.slice(1).map(json),
      }).model;
    } catch (error) {
      if (error instanceof ModelFormatError) {
        note(file, error.diagnostics);
        return errors;
      }
      throw error;
    }
    note(file, checkModel(resolved));
    const [mview] = model.mviews;
    if (mview) {
      try {
        const bases = this.mviewFiles().map(json);
        note(mview, checkMView(resolveMView(json(mview), { bases }), resolved));
      } catch (error) {
        errors.push(`${mview}: ${(error as Error).message}`);
      }
    }
    const specs: RunSpec[] = [];
    const suite = json(this.rename.suite);
    const entry =
      isPlain(suite) && Array.isArray(suite['models']) ? suite['models'][model.entry] : undefined;
    const inline = isPlain(entry)
      ? [...(Array.isArray(entry['runSpecs']) ? entry['runSpecs'] : []), entry['runSpec']].filter(
          isPlain,
        )
      : [];
    for (const spec of [...model.runSpecs.map(json), ...inline]) {
      try {
        specs.push(parseRunSpec(spec));
      } catch (error) {
        errors.push(`run spec: ${(error as Error).message}`);
      }
    }
    const lookup = lookupIn(specs);
    for (const spec of specs) note(`run spec ${spec.id}`, checkRunSpec(spec, resolved, lookup));
    for (const test of model.runTests) {
      try {
        note(test, checkRunTest(parseRunTest(json(test)), resolved, lookup));
      } catch (error) {
        errors.push(`${test}: ${(error as Error).message}`);
      }
    }
    return errors;
  }

  mviewFiles(): string[] {
    return [...this.#files.keys()].filter((file) => suiteFileKind(file) === 'mview');
  }
}

// ───────────────────────────── files ─────────────────────────────

function pathIn(root: unknown, path: string): unknown {
  let value = root;
  for (const key of path === '' ? [] : path.split('.'))
    value = isPlain(value) ? value[key] : undefined;
  return value;
}

function hasPath(root: unknown, path: string): boolean {
  const holder = pathIn(root, parentOf(path));
  return isPlain(holder) && Object.hasOwn(holder, lastOf(path));
}

function valueAt(root: unknown, keys: readonly (string | number)[]): unknown {
  let value = root;
  for (const key of keys) {
    if (typeof key === 'number') value = Array.isArray(value) ? value[key] : undefined;
    else value = isPlain(value) ? value[key] : undefined;
  }
  return value;
}

function setAt(root: unknown, keys: readonly (string | number)[], value: unknown): void {
  const holder = valueAt(root, keys.slice(0, -1));
  const key = keys[keys.length - 1]!;
  if (typeof key === 'number' && Array.isArray(holder)) holder[key] = value;
  else if (typeof key === 'string' && isPlain(holder)) holder[key] = value;
}

/** Gives a key of an object a new name, in its place among the others. */
function renameKey(holder: Plain, from: string, to: string): void {
  if (!Object.hasOwn(holder, from)) return;
  const entries = Object.entries(holder);
  for (const key of Object.keys(holder)) delete holder[key];
  for (const [key, value] of entries) holder[key === from ? to : key] = value;
}

/** The keys in a model file of a path of the model before agent types are made flat: in place, or in an overlay's entry. */
function keysInFile(file: Plain, path: string): string[] | undefined {
  if (!('extends' in file)) return hasPath(file, path) ? path.split('.') : undefined;
  let found: string[] | undefined;
  for (const section of ['replace', 'add']) {
    const entries = file[section];
    if (!isPlain(entries)) continue;
    for (const entry of Object.keys(entries)) {
      if (!below(path, entry)) continue;
      const rest = path === entry ? [] : path.slice(entry.length + 1).split('.');
      if (rest.length === 0 || hasPath(entries[entry], rest.join('.')))
        found = [section, entry, ...rest];
    }
  }
  return found;
}

/**
 * Where a field of the flat model is written, from its path as references
 * give it (`agents.x.acts.y.inputs[0].attribute`): the file and the keys in it.
 */
function locate(
  opened: Opened,
  from: string,
): { file: string; keys: (string | number)[] } | undefined {
  const parts: (string | number)[] = [];
  for (const piece of from.split('.')) {
    const [name, ...indices] = piece.split('[');
    parts.push(name!);
    for (const index of indices) parts.push(Number(index.slice(0, -1)));
  }
  let named = parts.findIndex((part) => typeof part === 'number');
  if (named < 0) named = parts.length;
  for (let end = named; end > 0; end--) {
    const origin = opened.origins.get(parts.slice(0, end).join('.'));
    if (origin) return { file: origin.file, keys: [...origin.keys, ...parts.slice(end)] };
  }
  return undefined;
}

/** Agents, scapes and spaces by reference (`region.farmer`, `grid2D`), to their paths in the model. */
function ownersOf(model: Plain): Map<string, string> {
  const owners = new Map<string, string>([['', '']]);
  const visit = (scape: Plain, ref: string, path: string) => {
    for (const [id, space] of Object.entries(isPlain(scape['spaces']) ? scape['spaces'] : {}))
      if (isPlain(space)) owners.set(join(ref, id), join(path, `spaces.${id}`));
    for (const [id, agent] of Object.entries(isPlain(scape['agents']) ? scape['agents'] : {})) {
      if (!isPlain(agent)) continue;
      owners.set(join(ref, id), join(path, `agents.${id}`));
      visit(agent, join(ref, id), join(path, `agents.${id}`));
    }
  };
  visit(model, '', '');
  return owners;
}

// ─────────────────────── mviews, run specs and run tests ───────────────────────

/** How a reference outside the model files is renamed. */
interface Renamer {
  /** A path of the flat model, renamed. */
  path(path: string): string;
  /** The path of an agent, scape or space, by reference (`region.farmer`). */
  owner(ref: string): string;
  /** A style named by its ID alone (a space view without an agent). */
  style(id: string): string;
}

const agentRef = (ref: string, r: Renamer) => idsOf(r.path(r.owner(ref))).join('.');
const attributeRef = (ref: string, r: Renamer) => {
  const dot = ref.lastIndexOf('.');
  const owner = r.owner(dot < 0 ? '' : ref.slice(0, dot));
  return idsOf(r.path(join(owner, `attributes.${ref.slice(dot + 1)}`))).join('.');
};
const attributeOf = (agent: string, id: string, r: Renamer) =>
  lastOf(r.path(join(r.owner(agent), `attributes.${id}`)));
const optionOf = (agent: string, attribute: string, id: string, r: Renamer) =>
  lastOf(r.path(join(r.owner(agent), `attributes.${attribute}.options.${id}`)));
const actOf = (agent: string, ref: string, r: Renamer) => {
  const acts = join(r.owner(agent), 'acts');
  const path = `${acts}.${ref.split('.').join('.members.')}`;
  const renamed = r.path(path);
  if (renamed === path) return ref;
  return renamed
    .slice(acts.length + 1)
    .split('.')
    .filter((_, i) => i % 2 === 0)
    .join('.');
};

function renameMeasurement(m: unknown, r: Renamer): void {
  if (!isPlain(m) || typeof m['agent'] !== 'string') return;
  const agent = m['agent'];
  const attribute = m['attribute'];
  if (typeof attribute === 'string') {
    if (typeof m['qualifier'] === 'string')
      m['qualifier'] = optionOf(agent, attribute, m['qualifier'], r);
    m['attribute'] = attributeOf(agent, attribute, r);
  }
  const where = m['where'];
  if (isPlain(where) && typeof where['attribute'] === 'string') {
    if (typeof where['value'] === 'string')
      where['value'] = optionOf(agent, where['attribute'], where['value'], r);
    where['attribute'] = attributeOf(agent, where['attribute'], r);
  }
  m['agent'] = agentRef(agent, r);
}

function renameFormula(f: unknown, r: Renamer): void {
  if (!isPlain(f)) return;
  if ('measure' in f) renameMeasurement(f, r);
  for (const key of ['ratio', 'product', 'sum'])
    if (Array.isArray(f[key])) f[key].forEach((g) => renameFormula(g, r));
  if ('scale' in f) renameFormula(f['scale'], r);
  if ('root' in f) renameFormula(f['root'], r);
}

/** Renames what keys of a record name, keeping their order. */
function renameKeys(record: Plain, rename: (key: string) => string): void {
  for (const key of Object.keys(record)) {
    const to = rename(key);
    if (to !== key) renameKey(record, key, to);
  }
}

function renameView(view: unknown, r: Renamer): void {
  if (!isPlain(view)) return;
  if (Array.isArray(view['series'])) {
    for (const series of view['series']) {
      if (isPlain(series) && 'formula' in series) renameFormula(series['formula'], r);
      else renameMeasurement(series, r);
    }
  }
  const agent = typeof view['agent'] === 'string' ? view['agent'] : undefined;
  if (typeof view['style'] === 'string') {
    view['style'] =
      agent === undefined
        ? r.style(view['style'])
        : lastOf(r.path(join(r.owner(agent), `styles.${view['style']}`)));
  }
  if (agent !== undefined && typeof view['attribute'] === 'string')
    view['attribute'] = attributeOf(agent, view['attribute'], r);
  if (agent !== undefined) view['agent'] = agentRef(agent, r);
  if (typeof view['space'] === 'string') view['space'] = agentRef(view['space'], r);
}

function renameMView(mview: Plain, r: Renamer): void {
  if (isPlain(mview['views']))
    for (const view of Object.values(mview['views'])) renameView(view, r);
  if (Array.isArray(mview['measures'])) mview['measures'].forEach((m) => renameMeasurement(m, r));
  const period = mview['period'];
  const start = isPlain(period) ? period['start'] : undefined;
  if (isPlain(start) && typeof start['parameter'] === 'string')
    start['parameter'] = attributeRef(start['parameter'], r);
  if (isPlain(mview['explorations'])) {
    for (const exploration of Object.values(mview['explorations'])) {
      if (!isPlain(exploration)) continue;
      if (isPlain(exploration['parameters']))
        renameKeys(exploration['parameters'], (key) => attributeRef(key, r));
      if (!Array.isArray(exploration['rules'])) continue;
      for (const rule of exploration['rules']) {
        if (!isPlain(rule) || typeof rule['agent'] !== 'string') continue;
        const agent = rule['agent'];
        for (const key of ['enable', 'disable']) {
          if (Array.isArray(rule[key]))
            rule[key] = rule[key].map((act: unknown) =>
              typeof act === 'string' ? actOf(agent, act, r) : act,
            );
        }
        rule['agent'] = agentRef(agent, r);
      }
    }
  }
  if (isPlain(mview['fields'])) {
    for (const [agent, fields] of Object.entries(mview['fields'])) {
      if (isPlain(fields)) renameKeys(fields, (key) => attributeOf(agent, key, r));
    }
    renameKeys(mview['fields'], (key) => agentRef(key, r));
  }
  if (Array.isArray(mview['live'])) {
    mview['live'] = mview['live'].map((ref: unknown) =>
      typeof ref === 'string' ? attributeRef(ref, r) : ref,
    );
  }
  // An overlay's entries are parts of an mview at their paths.
  for (const section of ['add', 'replace']) {
    const entries = mview[section];
    if (!isPlain(entries)) continue;
    const renamed: Plain = {};
    for (const [path, value] of Object.entries(entries)) {
      const [to, renamedValue] = renameAt(path, value, r);
      renamed[to] = renamedValue;
    }
    mview[section] = renamed;
  }
  if (Array.isArray(mview['remove'])) {
    mview['remove'] = mview['remove'].map((path: unknown) =>
      typeof path === 'string' && /^(fields|explorations)\./.test(path)
        ? renameAt(path, null, r)[0]
        : path,
    );
  }
}

/** Renames a part of an mview at a path (an overlay's entry): its path and its value. */
function renameAt(path: string, value: unknown, r: Renamer): [string, unknown] {
  const keys = path.split('.');
  let whole: unknown = clone(value);
  for (const key of [...keys].reverse()) whole = { [key]: whole };
  renameMView(whole as Plain, r);
  const renamed: string[] = [];
  let at = whole;
  for (let i = 0; i < keys.length; i++) {
    const [key] = Object.keys(at as Plain);
    renamed.push(key!);
    at = (at as Plain)[key!];
  }
  return [renamed.join('.'), at];
}

function renameParameter(parameter: unknown, r: Renamer): void {
  if (!isPlain(parameter)) return;
  if (Array.isArray(parameter['parameters']))
    parameter['parameters'].forEach((p) => renameParameter(p, r));
  if (typeof parameter['attribute'] === 'string')
    parameter['attribute'] = attributeRef(parameter['attribute'], r);
}

function renameRunSpec(spec: Plain, r: Renamer): void {
  if (Array.isArray(spec['parameters'])) spec['parameters'].forEach((p) => renameParameter(p, r));
  if (Array.isArray(spec['stopWhen'])) {
    for (const condition of spec['stopWhen']) {
      if (isPlain(condition) && Array.isArray(condition['all']))
        condition['all'].forEach((c) => renameMeasurement(c, r));
      else renameMeasurement(condition, r);
    }
  }
}

/** A file of the suite other than a model file with the element renamed in it, or undefined where it does not change. */
function renameInFile(
  kind: 'mview' | 'runSpec' | 'runTest',
  source: unknown,
  r: Renamer,
): Plain | undefined {
  if (!isPlain(source)) return undefined;
  const json = clone(source);
  if (kind === 'mview') renameMView(json, r);
  else if (kind === 'runSpec') renameRunSpec(json, r);
  else if (Array.isArray(json['constraints']))
    json['constraints'].forEach((c) => renameMeasurement(c, r));
  return JSON.stringify(json) === JSON.stringify(source) ? undefined : json;
}
