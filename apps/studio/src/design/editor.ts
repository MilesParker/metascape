// SPDX-License-Identifier: EPL-2.0
//
// Editing the model open in Design: every edit is made by the editing core
// (`applyEdit`) on the draft's own file and goes into the draft as one step.
// Also the level each element is defined at (this file, a base, a parent
// type), what is overridden here, and the draft's diagnostics by the element
// they name.
import {
  applyEdit,
  isMotionAttribute,
  lockOf,
  MODEL_OVERLAY,
  openModel,
  overrideAt,
  renameElement,
  resolveOverlays,
  typeOfPath,
  type Diagnostic,
  type Edit,
  type Level,
  type OpenModel,
} from '@metascape/spec';
import type { Draft, DraftState } from '../drafts/draft';
import type { ElementKey } from './outline';
import { placeOf } from './paths';

/** What an edit came to: done (with the path of what it added), or refused, and why. */
export type Outcome =
  | { readonly ok: true; readonly added?: string | undefined }
  | { readonly ok: false; readonly reason: string };

/** An edit of a series that may be refused without stopping the rest. */
export type Step = Edit | { readonly optional: Edit };

/** A level below the one designed, and an element there. */
export interface Where {
  /** The agent type's label, or the base model's, short (`Sugarscape II-1`). */
  readonly label: string;
  /** The base model's whole label (`Sugarscape II-1: Immediate growback`). */
  readonly title?: string | undefined;
  /** An agent type of this model (shown here), or a base model. */
  readonly kind: 'type' | 'base';
  /** The file's model ID. */
  readonly file: string;
  /** The element's path in that model. */
  readonly path: string;
}

/** An element's level, when it is not simply the level designed's own. */
export interface Mark {
  /** Locked: taken from this level below. */
  readonly from?: Where | undefined;
  /** Overridden here: what it replaces. */
  readonly overrides?: Where | undefined;
  /** Locked, though the file being designed overrides something within it. */
  readonly changed: boolean;
}

const isPlain = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const parentOf = (path: string) => path.slice(0, Math.max(0, path.lastIndexOf('.')));

export class ModelEditor {
  readonly ownPath: string;
  /** The paths below which the file being designed defines something. */
  readonly #touched = new Set<string>();
  readonly #baseLabels = new Map<string, { short: string; whole: string }>();
  /** The diagnostics of each element, by key. */
  readonly problems = new Map<ElementKey, Diagnostic[]>();
  /** The model with its overlays applied and its agent types not yet made flat, which still says what each extends. */
  #merged: Record<string, unknown> | undefined;

  private constructor(
    readonly draft: Draft,
    readonly open: OpenModel,
    diagnostics: readonly Diagnostic[],
  ) {
    this.ownPath = draft.paths[0]!;
    for (const [path, origin] of open.origins) {
      if (origin.file !== open.id || origin.inheritedFrom !== undefined) continue;
      for (let at = path; at !== ''; at = parentOf(at)) {
        if (this.#touched.has(at)) break;
        this.#touched.add(at);
      }
    }
    // A base is named by the part of its label that is not this model's: `Sugarscape II-1` beside
    // `Sugarscape II-2: Unit growback`, `Model I` beside `Civil Violence: Model I (CVModel)`.
    const own = typeof open.source['label'] === 'string' ? open.source['label'] : '';
    for (const base of open.files.bases ?? []) {
      if (!isPlain(base) || typeof base['id'] !== 'string') continue;
      const whole = typeof base['label'] === 'string' ? base['label'] : base['id'];
      const [head, ...rest] = whole.split(': ');
      const short =
        rest.length === 0 ? whole : head === own.split(': ')[0] ? rest.join(': ') : head!;
      this.#baseLabels.set(base['id'], { short, whole });
    }
    for (const diagnostic of diagnostics) {
      const { key } = placeOf(diagnostic.path);
      const list = this.problems.get(key) ?? [];
      list.push(diagnostic);
      this.problems.set(key, list);
    }
  }

  /**
   * The editor of a draft as it is now, or undefined if its files do not
   * resolve (Design then shows the last model that did, and edits nothing).
   */
  static of(draft: Draft, state: DraftState): ModelEditor | undefined {
    if (!state.current) return undefined;
    const [own, ...bases] = state.files;
    try {
      const open = openModel({
        text: draft.textAt(own!.path),
        bases: bases.map((file) => file.json as Record<string, unknown>),
      });
      return new ModelEditor(draft, open, state.diagnostics);
    } catch {
      return undefined;
    }
  }

  get model(): OpenModel['model'] {
    return this.open.model;
  }

  /** The label of an agent type, by its path (`world.person`). */
  typeLabel(type: string): string {
    let at: unknown = this.open.model;
    for (const id of type.split('.'))
      at = isPlain(at) && isPlain(at['agents']) ? at['agents'][id] : undefined;
    return isPlain(at) && typeof at['label'] === 'string' ? at['label'] : type;
  }

  /**
   * Makes edits one after another, each on the file the last gave, and puts
   * the result into the draft as one step. A refused edit stops the rest and
   * changes nothing, unless it is optional.
   */
  apply(...steps: readonly Step[]): Outcome {
    const outcome = this.#run(steps);
    if (!outcome.ok) return outcome;
    if (outcome.file) this.draft.set(this.ownPath, outcome.file);
    return { ok: true, added: outcome.added };
  }

  /** The model as edits would leave it, without making them; undefined if they are refused. */
  preview(...steps: readonly Step[]): OpenModel['model'] | undefined {
    const outcome = this.#run(steps);
    if (!outcome.ok) return undefined;
    if (!outcome.text) return this.open.model;
    try {
      return openModel({ text: outcome.text, bases: this.open.files.bases }).model;
    } catch {
      return undefined;
    }
  }

  #run(steps: readonly Step[]):
    | { ok: false; reason: string }
    | {
        ok: true;
        added: string | undefined;
        file: Readonly<Record<string, unknown>> | undefined;
        text: string | undefined;
      } {
    let open = this.open;
    let file: Readonly<Record<string, unknown>> | undefined;
    let text: string | undefined;
    let added: string | undefined;
    for (const [i, step] of steps.entries()) {
      const optional = 'optional' in step;
      const edit = optional ? step.optional : step;
      const result = applyEdit(open, edit, { hasMethods: this.draft.suite.hasMethods });
      if (!result.ok) {
        if (optional) continue;
        return result;
      }
      file = result.file;
      text = result.text;
      added = result.added ?? added;
      if (i < steps.length - 1) {
        try {
          open = openModel({ text: result.text, bases: open.files.bases });
        } catch (error) {
          return { ok: false, reason: (error as Error).message };
        }
      }
    }
    return { ok: true, added, file, text };
  }

  /**
   * Renames an element's ID (`''` for the model's own) in every file of the
   * suite that names it, as one step of the suite's draft. Gives the
   * element's new path.
   */
  rename(path: string, to: string): Outcome & { readonly path?: string } {
    const suite = this.draft.suite;
    if (suite.suite === undefined)
      return { ok: false, reason: 'This model is in no suite, so its IDs are not renamed here.' };
    const result = renameElement({
      suite: suite.suite,
      files: suite.currentFiles(),
      model: this.draft.file,
      path,
      to: to.trim(),
      hasMethods: suite.hasMethods,
    });
    if (!result.ok) return result;
    suite.setFiles(
      Object.fromEntries(result.files.map((file) => [file.path, file.json])),
      result.codeRenames,
    );
    return { ok: true, path: result.path };
  }

  /** Whether an element's ID can be renamed here: it is defined at this level, not taken from below or an override. */
  renamable(path: string): boolean {
    return !this.locked(path) && !this.overridden(path);
  }

  /** Whether a path is locked: taken from a level below, or built in. */
  locked(path: string): boolean {
    return this.builtIn(path) || lockOf(this.open, path) !== undefined;
  }

  /**
   * Whether a path is of an attribute an agent in a continuous space has built in (its heading
   * and velocity), or within one: no file holds it, so it is not changed or removed here.
   */
  builtIn(path: string): boolean {
    const match = /^(.*\.attributes\.([^.]+))(\..*)?$/.exec(path);
    return match !== null && isMotionAttribute(match[2]!) && !this.open.origins.has(match[1]!);
  }

  /** Whether a path is locked from a base, not a parent type, so that it can be overridden alone. */
  fromBase(path: string): boolean {
    if (lockOf(this.open, path) === undefined) return false;
    let at = path;
    while (at !== '' && !this.open.origins.has(at)) at = parentOf(at);
    return this.open.origins.get(at)?.inheritedFrom === undefined;
  }

  /** Whether the element or field at a path is an override of this level. */
  overridden(path: string): boolean {
    return overrideAt(this.open, path) === path;
  }

  /** The element's level, if it is locked or overridden. */
  markOf(path: string | undefined): Mark | undefined {
    if (path === undefined) return undefined;
    const origin = this.open.origins.get(path);
    if (!origin) return undefined;
    const lock = lockOf(this.open, path);
    const from =
      lock &&
      (origin.inheritedFrom !== undefined
        ? this.#type(origin.inheritedFrom, origin.defined)
        : this.#base(origin.file, origin.defined));
    const below = this.overridden(path) ? origin.overrides : undefined;
    const overrides = below && this.#below(below, path);
    if (!from && !overrides) return undefined;
    return {
      from,
      overrides,
      changed: from?.kind === 'base' && this.#touched.has(path),
    };
  }

  /** For an element of an agent type, the types a change of it reaches and those that have their own, by path. */
  reachOf(path: string | undefined): { reaches: string[]; replacedIn: string[] } | undefined {
    const origin = path === undefined ? undefined : this.open.origins.get(path);
    if (!origin?.reaches && !origin?.replacedIn) return undefined;
    return { reaches: [...(origin.reaches ?? [])], replacedIn: [...(origin.replacedIn ?? [])] };
  }

  /**
   * What an agent or scape extends, by its agent path (`''` for the model):
   * an agent type its parent type, an overlay's model its base.
   */
  extendsOf(agent: string): Where | undefined {
    if (agent === '') {
      const base = this.open.source['extends'];
      return typeof base === 'string' ? this.#base(base, '') : undefined;
    }
    if (this.#merged === undefined) {
      try {
        this.#merged = resolveOverlays(
          this.open.source,
          { bases: this.open.files.bases },
          MODEL_OVERLAY,
        );
      } catch {
        this.#merged = {};
      }
    }
    let at: unknown = this.#merged;
    for (const id of agent.split('.'))
      at = isPlain(at) && isPlain(at['agents']) ? at['agents'][id] : undefined;
    const parent = isPlain(at) ? at['extends'] : undefined;
    return typeof parent === 'string' ? this.#type(parent, agentPathOf(parent)) : undefined;
  }

  #type(type: string, path: string): Where {
    return { label: this.typeLabel(type), kind: 'type', file: this.open.id, path };
  }

  #base(file: string, path: string): Where {
    const label = this.#baseLabels.get(file);
    return { label: label?.short ?? file, title: label?.whole, kind: 'base', file, path };
  }

  /** What an override at a path replaces: the parent type's element of its ID, or the base's at its path. */
  #below(level: Level, path: string): Where {
    if (level.type === undefined) return this.#base(level.file, path);
    const type = typeOfPath(path) ?? '';
    const rest = path.slice(agentPathOf(type).length);
    return this.#type(level.type, `${agentPathOf(level.type)}${rest}`);
  }
}

const agentPathOf = (type: string) =>
  type
    .split('.')
    .map((id) => `agents.${id}`)
    .join('.');

/** A mark's words, for a tooltip: `From Sugarscape II-1`, `From Person`, `Overrides Person`. */
export function markText(mark: Mark): string {
  const parts: string[] = [];
  const name = (where: Where) => where.title ?? where.label;
  if (mark.from) parts.push(`${mark.changed ? 'Changed here, from' : 'From'} ${name(mark.from)}`);
  if (mark.overrides) parts.push(`Overrides ${name(mark.overrides)}`);
  return parts.join(' · ');
}
