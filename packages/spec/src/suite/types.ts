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

import type { Provenance, Publication } from '@metascape/engine';
import type { RunSpec } from '../runspec/types';

/** The version of the suite metamodel described here. */
export const SUITE_SCHEMA_VERSION = 2;

export type { Implementation, Publication } from '@metascape/engine';

/** What a publication is to a model. */
export type PublicationRole = Publication['role'];

/**
 * Where models come from, as a suite file states it: the engine's {@link Provenance}. Tools show
 * it next to a model, so that credit for the science and for every earlier implementation, with
 * its copyright, always travels with it.
 */
export type ProvenanceText = Provenance;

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
}

/**
 * A model written in TypeScript. Its name and description are in its model file, as an mscape
 * model's are; its parameters, build code and, until it is converted, its presentation are in the
 * module.
 */
export interface CodedEntry extends EntryBase {
  /** The model file, `Name.coded.json`. */
  file: string;
  /** The module and the name of its export, as `file.ts#export`: the engine's `ModelCode`. */
  module: string;
}

export const CODED_MODEL_SCHEMA_VERSION = 1;

/** A coded model's file, `Name.coded.json`: what an mscape model file says of the model as a whole. */
export interface CodedModelFile {
  schemaVersion: typeof CODED_MODEL_SCHEMA_VERSION;
  /** Unique in the suite: the name the module exports. */
  id: string;
  /** The model's name, as Studio shows it. */
  label: string;
  description?: string | undefined;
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
  /**
   * The collection the models were ported from, such as "Brookings Institution", which is also
   * the suite's folder (`models/<kind>/<organization>/`). It is not credit: that is the provenance.
   */
  organization: string;
  /** The shelf of the catalogue the suite is listed on, such as "Brookings Institution models (from Ascape)". */
  collection: string;
  /** The licence of the suite's files, as an SPDX expression, such as `EPL-2.0 AND BSD-3-Clause`. */
  license: string;
  /**
   * The copyright notice of the suite's own files: this version. Left out, it is the project's
   * (`NOTICE`). Earlier implementations' notices are in each model's lineage.
   */
  copyright?: string | undefined;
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
export const isMscapeEntry = (entry: SuiteEntry): entry is MscapeEntry => !('module' in entry);

/** The version of the bundle metamodel that files say they follow. */
export const BUNDLE_SCHEMA_VERSION = 1;

/** A model of a bundle: a model of a suite, by the suite's id and the model's name. */
export interface BundleEntry {
  /** The suite's id, such as `brookings-life`. */
  suite: string;
  /** The model's name in that suite, such as "Conway's Life: ConwayLife". */
  model: string;
}

/**
 * A bundle (`Name.bundle.json`): models chosen from suites to be offered together, such as the
 * models to start with. It defines nothing; each model is defined by its own suite.
 */
export interface Bundle {
  schemaVersion: typeof BUNDLE_SCHEMA_VERSION;
  /** Unique, lower-case with dashes, such as `introductory`. */
  id: string;
  /** Short name, such as "Introductory". */
  name: string;
  description?: string | undefined;
  /** The models, in the order they are offered. */
  models: BundleEntry[];
}
