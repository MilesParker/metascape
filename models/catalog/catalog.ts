// SPDX-License-Identifier: EPL-2.0
import type { Model } from '@metascape/engine';

/**
 * A suite of models, loaded: a published model with its variants, the steps
 * of a tutorial or the chapters of a book, as its suite file
 * (`Name.suite.json`, `@metascape/spec`'s `Suite`) states it, with its models
 * compiled or imported. A model picker lists suites grouped by `collection`.
 */
export interface Suite {
  /** Unique, lower-case with dashes, such as `brookings-sugarscape`. */
  readonly id: string;
  /** Short name, such as "Sugarscape". */
  readonly name: string;
  /** Who published the models, such as "Brookings Institution". */
  readonly organization: string;
  /** The shelf of the catalogue it is listed on, such as "Brookings Institution models (from Ascape)". */
  readonly collection: string;
  /** The licence of the suite's files, as an SPDX expression. */
  readonly license: string;
  /** One or two sentences on what the suite shows. */
  readonly description: string;
  /** Topics shared by the suite's models, such as "epidemics"; models may add their own. */
  readonly tags?: readonly string[];
  /**
   * Set when the models are steps to take in order rather than variants:
   * `tutorial` for a step-by-step build-up, `book` for chapters of a book.
   */
  readonly path?: 'tutorial' | 'book';
  /** The models, simplest first. Every model name is unique across the whole catalogue. */
  readonly models: readonly Model[];
}
