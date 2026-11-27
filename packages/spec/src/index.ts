// SPDX-License-Identifier: EPL-2.0
//
// The mscape model, derived from the MetaABM metamodel (see
// ./metamodel/types.ts for its provenance): its schema, checker, core function
// library and interpreter, and example models written in it; and beside it,
// run specs and run tests (./runspec), mviews (./mview), suites (./suite) and
// editing (./edit). The translation from AMP's `.metaabm`, `.apar` and `.atest`
// files is `@metascape/spec/metaabm`.
export * from './edit';
export * from './metamodel';
export * from './mview';
export * from './runspec';
export * from './suite';
export {
  exampleRuns,
  examples,
  forager,
  foragerRun,
  life,
  schelling,
  schellingRun,
  stupidModel1,
} from './metamodel/examples';
