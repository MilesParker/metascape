// SPDX-License-Identifier: EPL-2.0
//
// Editing the model open in Design: every edit is made by the editing core
// (`applyEdit`) on the draft's own file and goes into the draft as one step.
// Also where each element comes from (a base, or a parent type), and the
// draft's diagnostics by the element they name.
import {
  applyEdit,
  openModel,
  type Diagnostic,
  type Edit,
  type OpenModel,
  type Origin,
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

/** Where an element comes from, when not from the file being designed. */
export interface Mark {
  /** The label of the base model the element comes from, in an overlay. */
  readonly base?: string | undefined;
  /** The agent type the element is inherited from, by its label. */
  readonly type?: string | undefined;
  /** Whether the file being designed changes something within it. */
  readonly changed: boolean;
}

const isPlain = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const parentOf = (path: string) => path.slice(0, Math.max(0, path.lastIndexOf('.')));

export class ModelEditor {
  readonly ownPath: string;
  /** The paths below which the file being designed defines something. */
  readonly #touched = new Set<string>();
  readonly #baseLabels = new Map<string, string>();
  /** The diagnostics of each element, by key. */
  readonly problems = new Map<ElementKey, Diagnostic[]>();

  private constructor(
    readonly draft: Draft,
    readonly open: OpenModel,
    diagnostics: readonly Diagnostic[],
  ) {
    this.ownPath = draft.paths[0]!;
    for (const [path, origin] of open.origins) {
      if (origin.file !== open.id) continue;
      for (let at = path; at !== ''; at = parentOf(at)) {
        if (this.#touched.has(at)) break;
        this.#touched.add(at);
      }
    }
    for (const base of open.files.bases ?? []) {
      if (isPlain(base) && typeof base['id'] === 'string')
        this.#baseLabels.set(
          base['id'],
          typeof base['label'] === 'string' ? base['label'] : base['id'],
        );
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
    let open = this.open;
    let file: Readonly<Record<string, unknown>> | undefined;
    let added: string | undefined;
    for (const [i, step] of steps.entries()) {
      const optional = 'optional' in step;
      const edit = optional ? step.optional : step;
      const result = applyEdit(open, edit);
      if (!result.ok) {
        if (optional) continue;
        return result;
      }
      file = result.file;
      added = result.added ?? added;
      if (i < steps.length - 1) {
        try {
          open = openModel({ text: result.text, bases: open.files.bases });
        } catch (error) {
          return { ok: false, reason: (error as Error).message };
        }
      }
    }
    if (file) this.draft.set(this.ownPath, file);
    return { ok: true, added };
  }

  /** Where the element at a path comes from, if not from the file being designed. */
  markOf(path: string | undefined): Mark | undefined {
    if (path === undefined) return undefined;
    const origin: Origin | undefined = this.open.origins.get(path);
    if (!origin) return undefined;
    const type =
      origin.inheritedFrom !== undefined ? this.typeLabel(origin.inheritedFrom) : undefined;
    const base =
      origin.file !== this.open.id ? (this.#baseLabels.get(origin.file) ?? origin.file) : undefined;
    if (type === undefined && base === undefined) return undefined;
    return { base, type, changed: base !== undefined && this.#touched.has(path) };
  }
}

/** A mark's words, for a tooltip: `From Sugarscape II-1`, `Inherited from Person`. */
export function markText(mark: Mark): string {
  const parts: string[] = [];
  if (mark.type !== undefined) parts.push(`Inherited from ${mark.type}`);
  if (mark.base !== undefined)
    parts.push(`${mark.changed ? 'Changed here, from' : 'From'} ${mark.base}`);
  return parts.join(' · ');
}
