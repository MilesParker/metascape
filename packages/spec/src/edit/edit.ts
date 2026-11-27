// SPDX-License-Identifier: EPL-2.0
//
// Editing a model: edits stated against the flat model, each written into the
// one file of the model being designed (docs/model-editor.md, "Editing: plan").
//
// - A plain file (no `extends`) is edited in place.
// - In an overlay, what comes from a base becomes a `replace` entry at the
//   path of what changed (one field, not the whole act) or a `remove` entry;
//   what the overlay itself adds or replaces is edited inside its entry.
// - What an agent type inherits from another type is edited where it is
//   defined, in the parent type, since that is the sharing the author wrote.
//   What is added to a type is its own.
//
// The other files (the bases) are never changed. Each edit gives the text of
// the changed file, or says why it cannot be made; the caller opens the model
// again from that text, and checks it.
import { ModelFormatError } from '../metamodel/schema';
import {
  MODEL_OVERLAY,
  resolveModelWithOrigins,
  resolveOverlays,
  rewriteReferences,
  type Origins,
} from '../metamodel/resolve';
import { ROOT_ACT_KINDS, type Act, type Model } from '../metamodel/types';
import { arrange, idFromLabel, kindAt, putKey, RECORDS, reorderKeys } from './fields';
import { JsonTextError, printJson } from './json-text';

type Plain = Record<string, unknown>;
const isPlain = (value: unknown): value is Plain =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const join = (path: string, key: string) => (path === '' ? key : `${path}.${key}`);
const parentOf = (path: string) => path.slice(0, Math.max(0, path.lastIndexOf('.')));
const lastOf = (path: string) => path.slice(path.lastIndexOf('.') + 1);
const below = (path: string, ancestor: string) =>
  ancestor === '' || path === ancestor || path.startsWith(`${ancestor}.`);

/** The files a model is resolved from. */
export interface ModelFiles {
  /**
   * The text of the file of the model being designed: the one file edits
   * change. Its layout is kept where an edit does not change it.
   */
  readonly text: string;
  /** The files of the models it builds on, for an overlay (in any order), as text or as JSON. */
  readonly bases?: readonly (string | Readonly<Record<string, unknown>>)[] | undefined;
}

/** A model opened for editing: its file, the flat model it resolves to, and where each part comes from. */
export interface OpenModel {
  readonly files: ModelFiles;
  /** The model's ID, which is its file's. */
  readonly id: string;
  /** The file, as read. */
  readonly source: Readonly<Plain>;
  readonly model: Model;
  readonly origins: Origins;
}

/** An edit, stated against the flat model by paths (`agents.individual.acts.transmission`). */
export type Edit =
  /** Sets a field (`agents.individual.attributes.status.label`), or a whole element that is there. */
  | { readonly kind: 'set'; readonly path: string; readonly value: unknown }
  /** Adds an element to a record (`agents.individual.attributes`); its ID is made from its label. */
  | { readonly kind: 'add'; readonly parent: string; readonly element: Readonly<Plain> }
  /** Removes an element or a field. Whatever else refers to an element is left for the checker. */
  | { readonly kind: 'remove'; readonly path: string }
  /**
   * Adds an act as a target of `after`, or between `after` and its target
   * `before`. The act's `selected`, if not given, is `after`'s selection.
   */
  | {
      readonly kind: 'addAct';
      /** The acts the act is added to: `agents.individual.acts`, or a style's. */
      readonly acts: string;
      readonly after: string;
      readonly before?: string | undefined;
      readonly act: Readonly<Plain>;
    }
  /** Draws a line from one act to another (a join, where the target has a line in already). */
  | { readonly kind: 'connect'; readonly acts: string; readonly from: string; readonly to: string }
  /** Takes away the line from one act to another. */
  | {
      readonly kind: 'disconnect';
      readonly acts: string;
      readonly from: string;
      readonly to: string;
    }
  /** Removes an act and the lines into it (and takes it out of the rule order). */
  | { readonly kind: 'removeAct'; readonly acts: string; readonly act: string }
  /** Puts an agent's root acts (`''` for the root scape's) in a new order: the model's rule order. */
  | { readonly kind: 'orderRootActs'; readonly agent: string; readonly order: readonly string[] };

/** What an edit gives: the changed file's text, or why it was not made. */
export type EditResult =
  | {
      readonly ok: true;
      /** The new text of the file of the model being designed. */
      readonly text: string;
      /** The same file, as JSON. */
      readonly file: Readonly<Record<string, unknown>>;
      /** For an edit that adds an element, its path in the flat model. */
      readonly added?: string | undefined;
    }
  | { readonly ok: false; readonly reason: string };

/** Opens a model for editing. Throws a {@link ModelFormatError} if it does not resolve. */
export function openModel(files: ModelFiles): OpenModel {
  const source = read(files.text, '(model)');
  const bases = (files.bases ?? []).map((base) =>
    typeof base === 'string' ? read(base, '(base)') : base,
  );
  const { model, origins } = resolveModelWithOrigins(source, { bases });
  return { files, id: model.id, source, model, origins };
}

function read(text: string, file: string): Plain {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (error) {
    throw new ModelFormatError([
      { path: '', severity: 'error', file, message: `The file is not JSON: ${String(error)}` },
    ]);
  }
  if (!isPlain(value)) {
    throw new ModelFormatError([
      { path: '', severity: 'error', file, message: 'A model file is an object' },
    ]);
  }
  return value;
}

/** Thrown inside an edit to refuse it. */
class Refusal extends Error {}
const refuse = (reason: string): never => {
  throw new Refusal(reason);
};
const code = (text: string) => `\`${text}\``;

/** Makes an edit. The model's file is not changed: the result is its new text. */
export function applyEdit(open: OpenModel, edit: Edit): EditResult {
  try {
    const draft = new Draft(open);
    const added = perform(draft, edit);
    return { ok: true, text: printJson(draft.source, open.files.text), file: draft.source, added };
  } catch (error) {
    if (error instanceof Refusal) return { ok: false, reason: error.message };
    if (error instanceof ModelFormatError) {
      const problems = error.diagnostics.map((d) => `${d.path || '(model)'}: ${d.message}`);
      return { ok: false, reason: `The model would not resolve: ${problems.join('; ')}` };
    }
    if (error instanceof JsonTextError) return { ok: false, reason: error.message };
    throw error;
  }
}

// ───────────────────────────── The file ─────────────────────────────

/** The model's file being changed, and the model resolved from it after each change. */
class Draft {
  readonly source: Plain;
  readonly id: string;
  readonly overlay: boolean;
  readonly #bases: readonly Plain[];
  model!: Model;
  origins!: Origins;
  /** The model before agent types are made flat, as the files have it (keys in their order). */
  merged!: Plain;

  constructor(open: OpenModel) {
    this.source = clone(open.source) as Plain;
    this.id = open.id;
    this.overlay = 'extends' in this.source;
    this.#bases = (open.files.bases ?? []).map((base) =>
      typeof base === 'string' ? (JSON.parse(base) as Plain) : base,
    );
    this.refresh();
  }

  refresh(): void {
    const { model, origins } = resolveModelWithOrigins(this.source, { bases: this.#bases });
    this.model = model;
    this.origins = origins;
    this.merged = resolveOverlays(this.source, { bases: this.#bases }, MODEL_OVERLAY);
  }

  has(path: string): boolean {
    return this.origins.has(path);
  }

  /** What is at a path of the flat model. */
  get(path: string): unknown {
    let value: unknown = this.model;
    for (const key of path === '' ? [] : path.split('.'))
      value = isPlain(value) ? value[key] : undefined;
    return value;
  }

  /** Where a path of the flat model is defined; for a path not there, where it would be. */
  defined(path: string): string {
    const origin = this.origins.get(path);
    if (origin) return origin.defined;
    return join(this.defined(parentOf(path)), lastOf(path));
  }

  /** Sets what is at a path of the flat model, at its definition. */
  set(path: string, value: unknown): void {
    const at = this.defined(path);
    this.write(at, toDefinition(path, at, value));
  }

  /** Removes what is at a path of the flat model, at its definition. */
  delete(path: string): void {
    const origin = this.origins.get(path) ?? refuse(`There is nothing at ${code(path)} to remove`);
    this.erase(origin.defined);
    this.refresh();
    // In an overlay, taking away its own entry may show the base's again: that is removed too.
    const after = this.origins.get(path);
    if (this.overlay && after && after.file !== this.id && after.defined === origin.defined) {
      this.writeEntries(origin.defined, undefined);
      this.refresh();
    }
  }

  // Writing at a path of the model before agent types are made flat (an overlay's paths).

  /** Writes a value at a path of the model, in the model's own file. */
  write(at: string, value: unknown): void {
    if (!this.overlay) {
      this.#put(this.source, at.split('.'), '', value);
    } else if (!at.includes('.') && MODEL_OVERLAY.text.includes(at)) {
      // An overlay holds its own label and description.
      putKey(this.source, at, value, 'model');
    } else {
      const entry = this.#entryOver(at);
      if (entry) {
        const rest = at === entry.path ? [] : at.slice(entry.path.length + 1).split('.');
        if (rest.length === 0)
          entry.entries[entry.path] = arrange(
            value,
            entry.entries[entry.path],
            kindAt(at),
            recordKey(at),
          );
        else this.#put(entry.entries[entry.path] as Plain, rest, entry.path, value);
      } else {
        this.writeEntries(at, value);
      }
    }
    this.refresh();
  }

  /** Puts a value at keys below an object of the file, making the objects on the way. */
  #put(holder: Plain, keys: readonly string[], holderPath: string, value: unknown): void {
    let object = holder;
    let path = holderPath;
    for (const key of keys.slice(0, -1)) {
      if (!isPlain(object[key])) putKey(object, key, {}, kindAt(path));
      object = object[key] as Plain;
      path = join(path, key);
    }
    const key = keys[keys.length - 1]!;
    const at = join(path, key);
    putKey(object, key, arrange(value, object[key], kindAt(at), recordKey(at)), kindAt(path));
  }

  /** The overlay's own entry (of `replace` or `add`) that holds a path, the last one applied. */
  #entryOver(at: string): { entries: Plain; path: string } | undefined {
    let found: { entries: Plain; path: string } | undefined;
    for (const section of ['replace', 'add']) {
      const entries = this.source[section];
      if (!isPlain(entries)) continue;
      for (const path of Object.keys(entries)) if (below(at, path)) found = { entries, path };
    }
    return found;
  }

  /**
   * Writes an overlay entry for a path that comes from the base (`replace`),
   * or is not there (`add`, at the first missing part), or removes it
   * (`value` undefined). Entries below it are dropped.
   */
  writeEntries(at: string, value: unknown): void {
    const source = this.source;
    for (const section of ['add', 'replace']) {
      const entries = source[section];
      if (!isPlain(entries)) continue;
      for (const path of Object.keys(entries))
        if (below(path, at) && path !== at) delete entries[path];
    }
    let removals = Array.isArray(source['remove']) ? (source['remove'] as string[]) : [];
    const removed = removals.includes(at);
    removals = removals.filter((path) => !below(path, at));
    if (value === undefined) {
      removals.push(at);
      for (const section of ['add', 'replace']) {
        const entries = source[section];
        if (isPlain(entries)) delete entries[at];
      }
    } else {
      // A path the overlay removed is put back by replacing it, not by adding it after removing it.
      let path = at;
      let written = value;
      let section = 'replace';
      if (!removed && !hasPath(this.merged, at)) {
        section = 'add';
        while (parentOf(path) !== '' && !hasPath(this.merged, parentOf(path))) {
          written = { [lastOf(path)]: written };
          path = parentOf(path);
        }
      }
      if (!isPlain(source[section])) putKey(source, section, {}, 'model');
      const entries = source[section] as Plain;
      entries[path] = arrange(
        written,
        entries[path] ?? pathIn(this.merged, path),
        kindAt(path),
        recordKey(path),
      );
    }
    if (removals.length > 0) putKey(source, 'remove', removals, 'model');
    else delete source['remove'];
    for (const section of ['add', 'replace']) {
      if (isPlain(source[section]) && Object.keys(source[section]).length === 0)
        delete source[section];
    }
  }

  /** Takes away what the file has at a path of the model (in an overlay, of its own entries). */
  erase(at: string): void {
    if (!this.overlay) {
      const holder = pathIn(this.source, parentOf(at));
      if (isPlain(holder)) delete holder[lastOf(at)];
      return;
    }
    if (!at.includes('.') && MODEL_OVERLAY.text.includes(at) && at in this.source) {
      delete this.source[at];
      return;
    }
    const entry = this.#entryOver(at);
    if (!entry) {
      this.writeEntries(at, undefined);
      return;
    }
    if (entry.path === at) {
      delete entry.entries[at];
      for (const section of ['add', 'replace']) {
        const entries = this.source[section];
        if (isPlain(entries) && Object.keys(entries).length === 0) delete this.source[section];
      }
      return;
    }
    const holder = pathIn(entry.entries[entry.path], parentOf(at.slice(entry.path.length + 1)));
    if (isPlain(holder)) delete holder[lastOf(at)];
  }

  /** Puts the keys of the record at a path of the model in a new order (in the model's own file). */
  reorder(at: string, keys: readonly string[]): void {
    const holder = pathIn(this.source, at);
    if (this.overlay || !isPlain(holder)) refuse(`The order of ${code(at)} is not in this file`);
    reorderKeys(holder as Plain, keys);
    this.refresh();
  }
}

/** The key of the record at a path, if a record is there (for the order of its elements). */
function recordKey(path: string): string | undefined {
  return kindAt(path) === 'record' ? lastOf(path) : undefined;
}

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

/** The path of the agent type a path of the model is in (`agents.region.agents.farmer.acts…` → `region.farmer`). */
function agentOf(path: string): { agent: string; section: string | undefined } {
  const keys = path.split('.');
  const agent: string[] = [];
  let i = 0;
  while (keys[i] === 'agents' && keys[i + 1] !== undefined) {
    agent.push(keys[i + 1]!);
    i += 2;
  }
  return { agent: agent.join('.'), section: keys[i] };
}

/**
 * A value for an inherited element, written at its definition: what it names
 * of the type it is seen in (`citizen.status`) becomes the defining type's
 * (`person.status`), the reverse of what resolving does.
 */
function toDefinition(path: string, at: string, value: unknown): unknown {
  const seen = agentOf(path);
  const defining = agentOf(at);
  if (seen.agent === defining.agent || (seen.section !== 'acts' && seen.section !== 'styles')) {
    return value;
  }
  const key = lastOf(path);
  return (rewriteReferences({ [key]: value }, seen.agent, defining.agent) as Plain)[key];
}

// ───────────────────────────── Operations ─────────────────────────────

const ROOT_KINDS: ReadonlySet<string> = new Set(ROOT_ACT_KINDS);
const RULE_KINDS: ReadonlySet<string> = new Set(['rule', 'schedule', 'diffuse']);
/** The acts that make a selection that acts downstream work within. */
const SELECTING_KINDS: ReadonlySet<string> = new Set([
  ...ROOT_ACT_KINDS,
  'select',
  'create',
  'load',
]);

function perform(draft: Draft, edit: Edit): string | undefined {
  switch (edit.kind) {
    case 'set':
      setField(draft, edit.path, edit.value);
      return undefined;
    case 'add':
      return addElement(draft, edit.parent, edit.element);
    case 'remove':
      removeElement(draft, edit.path);
      return undefined;
    case 'addAct':
      return addAct(draft, edit.acts, edit.after, edit.before, edit.act);
    case 'connect':
      connect(draft, edit.acts, edit.from, edit.to);
      return undefined;
    case 'disconnect':
      disconnect(draft, edit.acts, edit.from, edit.to);
      return undefined;
    case 'removeAct':
      removeAct(draft, edit.acts, edit.act);
      return undefined;
    case 'orderRootActs':
      orderRootActs(draft, edit.agent, edit.order);
      return undefined;
  }
}

const FIXED_ROOT = new Set(['id', 'schemaVersion', 'extends', 'language']);

function setField(draft: Draft, path: string, value: unknown): void {
  if (value === undefined) refuse('A value is needed; to take a field away, remove it');
  if (path === '' || path === 'id') refuse('A model keeps its ID');
  if (FIXED_ROOT.has(path)) refuse(`${code(path)} is not changed here`);
  if (!draft.has(path)) {
    if (kindAt(parentOf(path)) === 'record') {
      refuse(`There is no ${code(path)}; add an element, whose ID is made from its label`);
    }
    // The objects of fields are made on the way to a new field; elements are not.
    for (let at = parentOf(path); !draft.has(at); at = parentOf(at)) {
      if (kindAt(parentOf(at)) === 'record') refuse(`There is no ${code(at)}; add it first`);
    }
  }
  draft.set(path, value);
}

/** The agent types that extend a type, directly or through others, by their paths in the model. */
function subtypesOf(merged: Plain, type: string): string[] {
  /** The parent type of each type that extends one, both by reference (`person`). */
  const parents = new Map<string, string>();
  const paths = new Map<string, string>();
  const collect = (scape: unknown, prefix: string, at: string) => {
    const agents = isPlain(scape) ? scape['agents'] : undefined;
    if (!isPlain(agents)) return;
    for (const [id, agent] of Object.entries(agents)) {
      if (!isPlain(agent)) continue;
      const ref = join(prefix, id);
      paths.set(ref, `${at}agents.${id}`);
      if (typeof agent['extends'] === 'string') parents.set(ref, agent['extends']);
      collect(agent, ref, `${at}agents.${id}.`);
    }
  };
  collect(merged, '', '');
  const extendsType = (ref: string, seen: Set<string>): boolean => {
    const parent = parents.get(ref);
    if (parent === undefined || seen.has(ref)) return false;
    seen.add(ref);
    return parent === type || extendsType(parent, seen);
  };
  return [...parents.keys()]
    .filter((ref) => extendsType(ref, new Set()))
    .map((ref) => paths.get(ref)!);
}

/** The IDs an element added to a record must not take: the record's, and those of the types that extend its type. */
function takenIds(draft: Draft, seen: string, record: string): Set<string> {
  const taken = new Set<string>();
  const add = (value: unknown) => {
    if (isPlain(value)) for (const id of Object.keys(value)) taken.add(id);
  };
  add(draft.get(seen));
  add(draft.get(record));
  add(pathIn(draft.merged, record));
  const owner = parentOf(record);
  if (owner !== '' && kindAt(owner) === 'agent') {
    // A type that extends this one would hide a new element of an ID it has of its own.
    for (const subtype of subtypesOf(draft.merged, agentOf(owner).agent)) {
      add(draft.get(join(subtype, lastOf(record))));
    }
  }
  return taken;
}

/**
 * Adds an element to the record seen at `seen` in the flat model, defined in
 * the record at `record` (a path of the model before agent types are made
 * flat), with an ID made from its label. Gives its path as seen.
 */
function addTo(draft: Draft, seen: string, record: string, element: Readonly<Plain>): string {
  const label = typeof element['label'] === 'string' ? element['label'] : '';
  const fallback =
    typeof element['kind'] === 'string'
      ? element['kind']
      : typeof element['type'] === 'string'
        ? element['type']
        : lastOf(seen).replace(/s$/, '');
  const id = idFromLabel(label, takenIds(draft, seen, record), fallback);
  const path = join(seen, id);
  const at = join(record, id);
  draft.write(at, toDefinition(path, at, clone(element)));
  return path;
}

function addElement(draft: Draft, parent: string, element: Readonly<Plain>): string {
  if (!RECORDS.has(lastOf(parent)) || kindAt(parent) !== 'record') {
    refuse(`${code(parent)} does not hold elements by ID`);
  }
  const owner = parentOf(parent);
  if (owner !== '' && !draft.has(owner)) refuse(`There is no ${code(owner)}`);
  // What is added to an agent type is its own, even where the type inherits the rest of the record.
  return addTo(draft, parent, join(draft.defined(owner), lastOf(parent)), element);
}

function removeElement(draft: Draft, path: string): void {
  if (path === '' || FIXED_ROOT.has(path)) refuse(`${code(path || '(model)')} is not removed`);
  if (!draft.has(path)) refuse(`There is nothing at ${code(path)} to remove`);
  draft.delete(path);
}

// Flows.

/** The path of an act in the model, from its reference within its acts (`moves.step` in a group). */
const actPath = (acts: string, ref: string) => `${acts}.${ref.split('.').join('.members.')}`;

function actAt(draft: Draft, acts: string, ref: string): Act {
  const act = draft.get(actPath(acts, ref));
  if (!isPlain(act) || typeof act['kind'] !== 'string')
    refuse(`There is no act ${code(ref)} in ${code(acts)}`);
  return act as Act;
}

const targetsOf = (act: Act): readonly string[] => ('targets' in act ? (act.targets ?? []) : []);

/** Every act of a set of acts by reference, depth first, as {@link actsOf} has them. */
function refsIn(draft: Draft, acts: string): string[] {
  const found: string[] = [];
  const visit = (members: unknown, prefix: string) => {
    if (!isPlain(members)) return;
    for (const [id, act] of Object.entries(members)) {
      if (isPlain(act) && act['kind'] === 'group') visit(act['members'], `${prefix}${id}.`);
      else found.push(`${prefix}${id}`);
    }
  };
  visit(draft.get(acts), '');
  return found;
}

function setTargets(draft: Draft, acts: string, ref: string, targets: readonly string[]): void {
  const path = `${actPath(acts, ref)}.targets`;
  if (targets.length === 0) {
    if (draft.has(path)) draft.delete(path);
  } else draft.set(path, [...targets]);
}

function addAct(
  draft: Draft,
  acts: string,
  after: string,
  before: string | undefined,
  given: Readonly<Plain>,
): string {
  const from = actAt(draft, acts, after);
  const kind = given['kind'];
  if (typeof kind !== 'string') refuse('An act has a kind');
  if (ROOT_KINDS.has(kind as string)) {
    refuse(
      `A ${kind as string} act starts a flow of its own; add it to the acts, not after another act`,
    );
  }
  if (kind === 'group') refuse('A group is not part of a flow');
  const targets = targetsOf(from);
  if (before !== undefined && !targets.includes(before)) {
    refuse(`${code(before)} is not a target of ${code(after)}`);
  }
  const act: Plain = clone(given) as Plain;
  delete act['targets'];
  if (act['selected'] === undefined && kind !== 'method') {
    act['selected'] = SELECTING_KINDS.has(from.kind)
      ? after
      : (from as { selected?: string }).selected;
  }
  if (before !== undefined) act['targets'] = [before];
  // The act goes where `after` is defined: an act after an inherited one is the parent type's too.
  const path = addTo(draft, acts, definedActs(draft, acts, after), act);
  const id = lastOf(path);
  setTargets(
    draft,
    acts,
    after,
    before === undefined
      ? [...targets, id]
      : targets.map((target) => (target === before ? id : target)),
  );
  return path;
}

/** Whether `to`'s flow reaches `from`. */
function reaches(draft: Draft, acts: string, from: string, to: string): boolean {
  const seen = new Set<string>();
  const visit = (ref: string): boolean => {
    if (ref === to) return true;
    if (seen.has(ref)) return false;
    seen.add(ref);
    const act = draft.get(actPath(acts, ref));
    return isPlain(act) && targetsOf(act as unknown as Act).some(visit);
  };
  return visit(from);
}

/** The acts, as a path of the model before agent types are made flat, where an act is defined. */
function definedActs(draft: Draft, acts: string, ref: string): string {
  const path = actPath(acts, ref);
  const defined = draft.defined(path);
  return defined.slice(0, defined.length - (path.length - acts.length));
}

function connect(draft: Draft, acts: string, from: string, to: string): void {
  const source = actAt(draft, acts, from);
  const target = actAt(draft, acts, to);
  const home = definedActs(draft, acts, from);
  if (home !== definedActs(draft, acts, to)) {
    refuse(
      `${code(from)} is defined in ${code(home)}, and ${code(to)} is not: a line from it would be shared by every type that has it`,
    );
  }
  if (from === to) refuse('An act does not lead to itself');
  if (ROOT_KINDS.has(target.kind)) refuse(`${code(to)} is a root act: nothing leads to it`);
  const targets = targetsOf(source);
  if (targets.includes(to)) refuse(`${code(from)} already leads to ${code(to)}`);
  if (reaches(draft, acts, to, from))
    refuse(`That would make a loop: ${code(to)} already leads to ${code(from)}`);
  setTargets(draft, acts, from, [...targets, to]);
}

function disconnect(draft: Draft, acts: string, from: string, to: string): void {
  const targets = targetsOf(actAt(draft, acts, from));
  if (!targets.includes(to)) refuse(`${code(from)} does not lead to ${code(to)}`);
  setTargets(
    draft,
    acts,
    from,
    targets.filter((target) => target !== to),
  );
}

function removeAct(draft: Draft, acts: string, ref: string): void {
  actAt(draft, acts, ref);
  const path = actPath(acts, ref);
  const within = path.slice(acts.length);
  const defined = draft.origins.get(path)!.defined;
  // An inherited act is seen in each type that inherits it, each with its own lines into it.
  const holders = [...draft.origins]
    .filter(([at, origin]) => origin.defined === defined && at.endsWith(within))
    .map(([at]) => at.slice(0, at.length - within.length));
  for (const holder of holders) {
    for (const other of refsIn(draft, holder)) {
      const targets = targetsOf(actAt(draft, holder, other));
      if (targets.includes(ref)) {
        setTargets(
          draft,
          holder,
          other,
          targets.filter((target) => target !== ref),
        );
      }
    }
    // A rule taken away is taken out of the rule order.
    const rules = join(join(parentOf(holder), 'execution'), 'rules');
    const listed = draft.get(rules);
    if (lastOf(holder) === 'acts' && Array.isArray(listed) && listed.includes(ref)) {
      const rest = listed.filter((rule) => rule !== ref);
      if (rest.length > 0) draft.set(rules, rest);
      else draft.delete(rules);
    }
  }
  if (draft.has(path)) draft.delete(path);
}

function orderRootActs(draft: Draft, agent: string, order: readonly string[]): void {
  if (agent !== '' && !draft.has(agent)) refuse(`There is no ${code(agent)}`);
  const actsPath = join(agent, 'acts');
  const record = draft.get(actsPath);
  const kinds = new Map(
    Object.entries(isPlain(record) ? record : {}).map(([id, act]) => [
      id,
      isPlain(act) ? String(act['kind']) : '',
    ]),
  );
  const ids = [...kinds.keys()];
  const roots = ids.filter((id) => ROOT_KINDS.has(kinds.get(id)!));
  if (order.length !== roots.length || roots.some((id) => !order.includes(id))) {
    refuse(
      `The order lists each root act of ${code(agent || '(model)')} once: ${roots.map(code).join(', ')}`,
    );
  }
  const isRule = (id: string) => RULE_KINDS.has(kinds.get(id)!);
  const rules = order.filter(isRule);
  const rulesAt = join(join(draft.defined(agent), 'execution'), 'rules');
  const own = roots.every((id) => {
    const origin = draft.origins.get(join(actsPath, id));
    return origin?.file === draft.id && origin.defined === join(actsPath, id);
  });
  if (!draft.overlay && own) {
    // The root acts move in the file, each with the acts written after it.
    const lead: string[] = [];
    const blocks = new Map<string, string[]>();
    let block = lead;
    for (const id of ids) {
      if (ROOT_KINDS.has(kinds.get(id)!)) blocks.set(id, (block = []));
      block.push(id);
    }
    draft.reorder(draft.defined(actsPath), [...lead, ...order.flatMap((id) => blocks.get(id)!)]);
    if (draft.has(join(join(agent, 'execution'), 'rules'))) draft.write(rulesAt, rules);
    return;
  }
  // Acts from a base or a parent type keep their place in the acts; the agent's own
  // `execution.rules` orders its rules.
  const others = (list: readonly string[]) => list.filter((id) => !isRule(id)).join();
  if (others(order) !== others(roots)) {
    refuse(
      'Only the rules can be put in a new order here: the other root acts come from a base or a parent type, in the order they have there',
    );
  }
  draft.write(rulesAt, rules);
}
