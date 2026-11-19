// SPDX-License-Identifier: EPL-2.0
import type { Curation } from '@metascape/spec';
import { fromMscape } from '../../../catalog/mscape';
import { lifeProvenance } from '../../../coded/brookings/life/life-cell';
import conwayLifeSource from './ConwayLife.mscape.json';
import conwayLifeSmallWorldSource from './ConwayLifeSmallWorld.mscape.json';
import smallConwayLifeSource from './SmallConwayLife.mscape.json';

/** The chart of the coded models: the cells alive. */
const curation = (model: string): Curation => ({
  schemaVersion: 1,
  model,
  charts: [
    {
      title: 'Live cells',
      series: [{ measure: 'count', agent: 'cell', attribute: 'on', label: 'Alive' }],
      yMin: 0,
    },
  ],
});

const note = 'Written in the mscape model from the coded port; see the coded model beside it.';

/** Life on a 51 by 51 torus, written in the mscape model. */
export const conwayLifeMscape = fromMscape(conwayLifeSource, {
  name: "Conway's Life: ConwayLife",
  provenance: lifeProvenance('ConwayLife', note),
  curation: curation('conwayLife'),
});

/** Life on a 60 by 60 lattice with edges, written in the mscape model (without the port's rewiring). */
export const conwayLifeSmallWorldMscape = fromMscape(conwayLifeSmallWorldSource, {
  name: "Conway's Life: ConwayLifeSmallWorld",
  provenance: lifeProvenance(
    'ConwayLifeSmallWorld',
    `${note} The port's radius and random edge ratio, which the legacy model does not expose, are left out: rewiring needs a small-world network generator, which the mscape metamodel lacks.`,
  ),
  curation: curation('conwayLifeSmallWorld'),
});

/** The condensed Life with its kept quirk, written in the mscape model. */
export const smallConwayLifeMscape = fromMscape(smallConwayLifeSource, {
  name: "Conway's Life: SmallConwayLife",
  provenance: lifeProvenance(
    'SmallConwayLife',
    `${note} The legacy quirk is kept: in the first step every initially live cell dies.`,
  ),
  curation: curation('smallConwayLife'),
});
