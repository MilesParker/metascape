// SPDX-License-Identifier: EPL-2.0
import type { Model } from '@metascape/engine';
import type { Curation } from '@metascape/spec';
import { fromMscape } from '../../../catalog/mscape';
import { diffusionProvenance } from '../../../coded/brookings/diffusion/action-model';
import abSource from './ABDiffusion.mscape.json';
import abcSource from './ABCDiffusion.mscape.json';
import abcdefSource from './ABCDEFDiffusion.mscape.json';

/** The chart of the cells playing each action, in the coded models' colours. */
const curation = (model: string, actions: readonly string[]): Curation => ({
  schemaVersion: 1,
  model,
  charts: [
    {
      title: 'Cells playing each action',
      series: actions.map((action) => ({
        measure: 'count' as const,
        agent: 'cell',
        attribute: 'action',
        qualifier: action.toLowerCase(),
        label: `Plays ${action}`,
      })),
      yMin: 0,
    },
  ],
});

const note = 'Written as an mscape model from the coded port; see the coded family beside it.';
const halves =
  ' The chart counts the cells of each action over the whole lattice, not in its upper and lower halves as the coded model does.';

/** The AB model, written as an mscape model. */
export const abDiffusionMscape = fromMscape(abSource, {
  name: 'Diffusion: AB Diffusion Model',
  provenance: diffusionProvenance('ABModel', note),
  curation: curation('abDiffusion', ['A', 'B']),
});

/** The ABC model, written as an mscape model. */
export const abcDiffusionMscape = fromMscape(abcSource, {
  name: 'Diffusion: ABC Diffusion Model',
  provenance: diffusionProvenance('ABCModel', note + halves),
  curation: curation('abcDiffusion', ['A', 'B', 'C']),
});

/** The ABCDEF model, written as an mscape model. */
export const abcdefDiffusionMscape = fromMscape(abcdefSource, {
  name: 'Diffusion: ABCDEF Diffusion Model',
  provenance: diffusionProvenance('ABCDEFModel', note + halves),
  curation: curation('abcdefDiffusion', ['A', 'B', 'C', 'D', 'E', 'F']),
});

/** The same model with other settings: a catalogue entry that is a run of it. */
function variant(
  base: Model,
  name: string,
  provenance: NonNullable<Model['provenance']>,
  defaults: Readonly<Record<string, number | boolean>>,
): Model {
  return {
    ...base,
    name,
    provenance,
    parameters: Object.fromEntries(
      Object.entries(base.parameters).map(([key, parameter]) => [
        key,
        key in defaults ? { ...parameter, default: defaults[key] } : parameter,
      ]),
    ) as Model['parameters'],
  };
}

/** BigABCDEFModel: the ABCDEF model on a 20 by 20 lattice. */
export const bigAbcdefDiffusionMscape = variant(
  abcdefDiffusionMscape,
  'Diffusion: Big ABCDEF Diffusion Model',
  diffusionProvenance('BigABCDEFModel', note + halves),
  { 'world.width': 20, 'world.height': 20 },
);

/** BigABCDEFModelBW: the same drawn in black and white. */
export const bigAbcdefDiffusionBWMscape = variant(
  abcdefDiffusionMscape,
  'Diffusion: Big ABCDEF Diffusion Model (black and white)',
  diffusionProvenance('BigABCDEFModelBW', note + halves),
  { 'world.width': 20, 'world.height': 20, blackAndWhite: true },
);
