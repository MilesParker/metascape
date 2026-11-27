// SPDX-License-Identifier: EPL-2.0
//
// The files written beside each translated example: the model as JSON, and the
// diagnostics of its translation as JSON.
import { printJson } from '../edit/json-text';
import { translateMetaabm, type TranslateOptions } from './translate';

/** The text of the two files for a `.metaabm` file. `model` is undefined if the model could not be translated. */
export function renderTranslation(
  metaabm: string,
  options: TranslateOptions = {},
): {
  model: string | undefined;
  diagnostics: string;
} {
  const translation = translateMetaabm(metaabm, options);
  return {
    model: translation.model && printJson(translation.model),
    diagnostics: printJson(translation.diagnostics),
  };
}
