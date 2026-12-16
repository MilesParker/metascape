// SPDX-License-Identifier: EPL-2.0
//
// The suite: a set of models and what the catalogue says of them (./types.ts).
export * from './types';
export {
  bundleSchema,
  codedModelSchema,
  parseBundle,
  parseCodedModel,
  parseSuite,
  suiteSchema,
} from './schema';
export {
  METHOD_TYPES_FILE,
  methodsFolderOf,
  methodTypeName,
  methodTypesOf,
  RESERVED_ATTRIBUTE_IDS,
  reservedIdReason,
} from './method-types';
export type { CodeRename, SuiteFolderFile } from './method-types';
