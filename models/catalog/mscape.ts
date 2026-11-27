// SPDX-License-Identifier: EPL-2.0
//
// Catalogue models written as mscape models (`@metascape/spec`), whether
// first translated from AMP's `.metaabm` files or written as mscape models.
// Each is run by the mscape metamodel's interpreter (or as generated code),
// with what its suite adds to it: its provenance and tags, its mview and its
// run specs. A model file may be an overlay of another, or have agent types
// that extend others; it is resolved into one flat model first.
import type { Model, Provenance } from '@metascape/engine';
import {
  compileModel,
  resolveModel,
  type Model as MscapeModel,
  type CompileOptions,
  type MethodImplementations,
  type MView,
  type RunSpec,
} from '@metascape/spec';

export interface CatalogEntry {
  readonly provenance: Provenance;
  /** Topics besides those of the suite. */
  readonly tags?: readonly string[];
  /** How the model is presented. */
  readonly mview?: MView;
  /** Offered as the model's runs. */
  readonly runSpecs?: readonly RunSpec[];
  /** The run the model runs by unless another is chosen: its values, stop period and stop conditions. */
  readonly runSpec?: RunSpec;
  /** The methods of the model's suite, by name: what its method acts run and its evaluates may call (R21). */
  readonly methods?: MethodImplementations;
  /**
   * The files of the models the source builds on, if it is an overlay (or one
   * of its bases is), found by their `id`. Give every file of the chain.
   */
  readonly bases?: readonly unknown[];
  /** The files the source is, and its bases' along the chain, with their paths (see {@link MscapeSource.files}). */
  readonly files?: readonly SourceFile[];
}

/** One file of an mscape model's source: where it is in the repo, and its JSON as written. */
export interface SourceFile {
  /** From the repo's root, such as `models/mscape/amp/heatbugs/Heatbugs.mscape.json`. */
  readonly path: string;
  /** The parsed file, unresolved. Shared with the catalogue: never change it. */
  readonly json: unknown;
  /** Loads the file's text as it is on disk, which saving keeps the layout of. */
  readonly loadText?: (() => Promise<string>) | undefined;
}

/** What a catalogue model written as mscape models was compiled from. */
export interface MscapeSource {
  readonly model: MscapeModel;
  readonly options: CompileOptions;
  /**
   * The files the model is resolved from, as written: its own file first, then
   * each base along its chain of `extends`, nearest first. Empty for a model
   * compiled from a file the catalogue did not find in a suite's folder.
   */
  readonly files: readonly SourceFile[];
}

const sources = new WeakMap<Model, MscapeSource>();

/**
 * The mscape model and compile options a catalogue model was compiled from,
 * if it was written as mscape models, so that it can be compiled again (the
 * tests run each both interpreted and generated).
 */
export function mscapeSourceOf(model: Model): MscapeSource | undefined {
  return sources.get(model);
}

/**
 * Compiles a model file written as an mscape model (an overlay is resolved
 * against `entry.bases` first). Its name in the catalogue is its label.
 */
export function fromMscape(source: unknown, entry: CatalogEntry): Model {
  const model = resolveModel(source, { bases: entry.bases ?? [] });
  const options: CompileOptions = {
    ...(entry.mview && { mview: entry.mview }),
    ...(entry.runSpecs && { runSpecs: entry.runSpecs }),
    ...(entry.runSpec && { runSpec: entry.runSpec }),
    ...(entry.methods && { methods: entry.methods }),
  };
  const compiled = compileModel(model, options);
  const result: Model = {
    ...compiled,
    provenance: entry.provenance,
    ...(entry.tags && { tags: entry.tags }),
  };
  sources.set(result, { model, options, files: entry.files ?? [] });
  return result;
}
