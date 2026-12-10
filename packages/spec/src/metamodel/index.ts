// SPDX-License-Identifier: EPL-2.0
//
// The mscape model, derived from the MetaABM metamodel (see
// ./types.ts for its provenance), with its checker and core function library.
export {
  assertValidModel,
  checkModel,
  checkSuiteMethods,
  functionNamesOf,
  methodNamesOf,
} from './check';
export { coreLibrary } from './core-library';
export {
  coreFunctions,
  hueColor,
  StyleAccumulator,
  Vector2D,
  type Argument,
  type Call,
  type CallContext,
  type CallInfo,
  type Datum,
  type FunctionImplementation,
  type InputInfo,
  type Mark,
  type Shape,
  type SpatialTerm,
  type ValueType,
} from './functions';
export {
  analyseFlows,
  gather,
  isTake,
  type FlowRegion,
  cardinalityOf,
  choiceOf,
  namesOf,
  termsOf,
  valuesOf,
  type CardinalityKind,
  type ChoiceKind,
  type FlowAct,
  type FlowGraph,
  type FlowNode,
  type FlowSelection,
  type FlowTerm,
  type Role,
  type TermOf,
} from './flow-graph';
export {
  compileModel,
  generationReport,
  styleOf,
  type CompileOptions,
  type GenerationReport,
} from './interpreter';
export type {
  MethodAgent,
  MethodFiles,
  MethodFunction,
  MethodImplementation,
  MethodImplementations,
  MethodRandom,
  MethodScape,
  SuiteMethod,
} from './method';
export { collectMethods, defineMethod, isMethodImplementation, METHOD_NAME } from './method';
export type {
  ValueMethod,
  ValueMethodInput,
  ValueMethodInputType,
  ValueMethodOutputType,
  ValueMethodSignature,
} from './value-method';
export { defineValueMethod, isValueMethod } from './value-method';
export { MethodCodeError, UnsupportedModelError } from './model-index';
export { MAX_TRIGGER_DEPTH } from './runtime';
export {
  formatPath,
  librarySchema,
  ModelFormatError,
  modelJsonSchema,
  modelSchema,
  parseLibrary,
  parseModel,
} from './schema';
export {
  isOverlay,
  levelOf,
  MODEL_OVERLAY,
  resolveModel,
  resolveModelWithOrigins,
  resolveOverlays,
  typeOfPath,
  type Level,
  type Origin,
  type Origins,
  type OverlayFile,
  type OverlayKind,
  type ResolveOptions,
  type ResolveWithOriginsOptions,
} from './resolve';
export { flattenGroups, upgradeActs, upgradeModel, type V2Act } from './upgrade';
export { flowEveryAct } from './upgrade-flows';
export { compileActs, type CompiledActs, type SelectOrigins } from './compile';
export { traceRun } from './trace';
export {
  continuousOccupants,
  isMotionAttribute,
  MOTION_ATTRIBUTES,
  withBuiltIns,
  type MotionAttributeId,
} from './built-ins';
export * from './types';
