// SPDX-License-Identifier: EPL-2.0
//
// Editing mscape models: edits stated against the flat model and written into
// the file of the model being designed, the text of model files, and what
// refers to an element (docs/model-editor.md, "Editing core: what was built").
export {
  applyEdit,
  lockOf,
  openModel,
  overrideAt,
  type Edit,
  type EditResult,
  type ModelFiles,
  type OpenModel,
} from './edit';
export { idFromLabel } from './fields';
export { JsonTextError, printJson } from './json-text';
export { indexReferences, referencesTo, type Reference } from './references';
export { renameElement, type Rename, type RenameFile, type RenameResult } from './rename';
export {
  suiteFileKind,
  suiteLayout,
  type SuiteFile,
  type SuiteFileKind,
  type SuiteLayout,
  type SuiteModel,
} from './suite';
