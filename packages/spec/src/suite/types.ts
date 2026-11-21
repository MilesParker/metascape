// SPDX-License-Identifier: EPL-2.0
//
// The suite: a published model with its variants, a tutorial's steps or a
// book's chapters, as one typed file (`Name.suite.json`) in the folder that
// holds them (docs/suites-and-mviews.md). It states who made the models, under
// what licence, and for each model the file it is in, the name the catalogue
// knows it by, its run specs and the mview it is presented with. A suite is
// the unit people trade and offer to a shared library: its folder holds
// everything its file names.
//
// A model is an mscape model (`Name.mscape.json`) or, until it is converted, a
// coded model: a TypeScript module that exports an engine model. Paths are
// relative to the suite's folder and stay inside it.

import type { RunSpec } from '../runspec/types';

/** The version of the suite metamodel described here. */
export const SUITE_SCHEMA_VERSION = 1;

/**
 * Where models come from. Tools show this next to a model, so that credit for
 * the science and for any earlier implementation always travels with it.
 */
export interface ProvenanceText {
  /** Who devised the model, such as "Joshua M. Epstein and Robert Axtell". */
  authors?: string | undefined;
  /** The publication that defines the model. */
  citation?: string | undefined;
  /** The earlier implementation this one was ported from, such as "Ascape 5.6.1, edu.brook.sugarscape.GAS_II_1". */
  portedFrom?: string | undefined;
  /** The copyright notice of that earlier implementation. */
  copyright?: string | undefined;
  /** Anything else a user should know, such as how this version differs from the original. */
  note?: string | undefined;
}

/**
 * What every model of a suite states. A model's name (its label, unique across
 * the catalogue, from which Studio makes its address) and its description are
 * the model's own, not the suite's.
 */
interface EntryBase {
  /** Topics besides the suite's. */
  tags?: string[] | undefined;
  /** Replaces, field by field, the suite's provenance for this model. */
  provenance?: ProvenanceText | undefined;
}

/** A model written as an mscape model. */
export interface MscapeEntry extends EntryBase {
  /** The model file, `Name.mscape.json`. It may be an overlay of another model file in the folder. */
  file: string;
  /** The mview file it is presented with, in place of the suite's. */
  mview?: string | undefined;
  /** Offered as the model's runs: run spec files (`params/Name.run.json`), or run specs written here. */
  runSpecs?: (string | RunSpec)[] | undefined;
  /**
   * The run spec the model runs by unless another is chosen: a file, or a run spec written here. Its
   * values become the parameters' defaults, and its stop period and stop conditions the model's, so
   * a model that stops when something is true (Schelling: nobody is unhappy) says so here. It
   * describes one run, not a sweep, and is not also offered among `runSpecs` unless listed there.
   */
  runSpec?: string | RunSpec | undefined;
  /**
   * The hand-written implementations of the model's method acts (R21), as
   * `file.ts#export`.
   */
  methods?: string | undefined;
}

/**
 * A model written in TypeScript, as `file.ts#export`. Its build code, and
 * until it is converted its presentation, stay in the module.
 */
export interface CodedEntry extends EntryBase {
  module: string;
}

export type SuiteEntry = MscapeEntry | CodedEntry;

/** A suite of models. */
export interface Suite {
  schemaVersion: typeof SUITE_SCHEMA_VERSION;
  /** Unique, lower-case with dashes, such as `brookings-sugarscape`. */
  id: string;
  /** Short name, such as "Sugarscape". */
  name: string;
  /** One or two sentences on what the suite shows. */
  description: string;
  /** Who published the models, such as "Brookings Institution". */
  organization: string;
  /** The shelf of the catalogue the suite is listed on, such as "Brookings Institution models (from Ascape)". */
  collection: string;
  /** The licence of the suite's files, as an SPDX expression, such as `EPL-2.0 AND BSD-3-Clause`. */
  license: string;
  /** Topics shared by the suite's models, such as "epidemics". */
  tags?: string[] | undefined;
  /**
   * Set when the models are steps to take in order rather than variants:
   * `tutorial` for a step-by-step build-up, `book` for chapters of a book.
   */
  path?: 'tutorial' | 'book' | undefined;
  /** Every model's provenance, unless its entry replaces a field. */
  provenance?: ProvenanceText | undefined;
  /** The mview file the suite's mscape models are presented with, unless an entry names another. */
  mview?: string | undefined;
  /** The models, simplest first. */
  models: SuiteEntry[];
}

/** Whether an entry is of an mscape model. */
export const isMscapeEntry = (entry: SuiteEntry): entry is MscapeEntry => 'file' in entry;
