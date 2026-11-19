// SPDX-License-Identifier: EPL-2.0
import type { Model } from '@metascape/engine';
import type { ModelFamily } from './catalog';
import { originals } from '../coded/metascape';
import { family as metascapeExamples } from '../mscape/metascape/life';
import {
  boids,
  epidemic,
  heatbugs,
  life,
  prisonersDilemma,
  schelling,
  sugarscape,
  wolfSheep,
} from '../coded/metascape';
import { family as ampDemographicPd } from '../mscape/amp/demographic-pd';
import { family as ampEpidemic } from '../mscape/amp/epidemic';
import { family as ampHeatbugs } from '../mscape/amp/heatbugs';
import { family as ampMarkets } from '../mscape/amp/markets';
import { family as ampSir } from '../coded/amp/sir';
import { family as ampStupidModel } from '../mscape/amp/stupid-model';
import { family as ampWikiExample } from '../mscape/amp/wiki-example';
import { family as ascapeBionland } from '../coded/ascape/bionland';
import { family as ascapeBoids } from '../coded/ascape/boids';
import { family as ascapeTraffic } from '../coded/ascape/traffic';
import { family as brookingsAnasazi } from '../coded/brookings/anasazi';
import { family as brookingsBusyBeavers } from '../coded/brookings/bb';
import { family as brookingsCivilViolenceCoded } from '../coded/brookings/civil-violence';
import { family as brookingsCivilViolence } from '../mscape/brookings/civil-violence';
import { family as brookingsCoordinationGame } from '../coded/brookings/coordination-game';
import { family as brookingsClassesCoded } from '../coded/brookings/classes';
import { family as brookingsClasses } from '../mscape/brookings/classes';
import { family as brookingsDiffusionCoded } from '../coded/brookings/diffusion';
import { family as brookingsDiffusion } from '../mscape/brookings/diffusion';
import { family as brookingsFirms } from '../coded/brookings/firms';
import { family as brookingsLifeCoded } from '../coded/brookings/life';
import { family as brookingsLife } from '../mscape/brookings/life';
import { family as brookingsNorms } from '../coded/brookings/norms';
import { family as brookingsPrisonersDilemma } from '../coded/brookings/prisoners-dilemma';
import { family as brookingsRetirement } from '../coded/brookings/retirement';
import { family as brookingsSimpleCoded } from '../coded/brookings/simple';
import { family as brookingsSimple } from '../mscape/brookings/simple';
import { family as brookingsSpatialIpd } from '../coded/brookings/spatial-ipd';
import { family as brookingsSugarscapeCoded } from '../coded/brookings/sugarscape';
import { family as brookingsSugarscape } from '../mscape/brookings/sugarscape';

export { defineFamily, type ModelFamily } from './catalog';
export {
  boids,
  epidemic,
  heatbugs,
  life,
  originals,
  prisonersDilemma,
  schelling,
  sugarscape,
  wolfSheep,
};
export { familyLoaders } from './loaders';

/** Every family of models, in the order a model picker should list them. */
export const catalog: readonly ModelFamily[] = [
  metascapeExamples,
  originals,
  // Brookings Institution models, ported from Ascape.
  brookingsSugarscape,
  brookingsSugarscapeCoded,
  brookingsAnasazi,
  brookingsCivilViolence,
  brookingsCivilViolenceCoded,
  brookingsNorms,
  brookingsRetirement,
  brookingsClasses,
  brookingsClassesCoded,
  brookingsFirms,
  brookingsPrisonersDilemma,
  brookingsSpatialIpd,
  brookingsDiffusion,
  brookingsDiffusionCoded,
  brookingsLife,
  brookingsLifeCoded,
  brookingsBusyBeavers,
  brookingsCoordinationGame,
  brookingsSimple,
  brookingsSimpleCoded,
  // Ascape example models.
  ascapeBionland,
  ascapeBoids,
  ascapeTraffic,
  // Eclipse AMP example models.
  ampStupidModel,
  ampWikiExample,
  ampHeatbugs,
  ampDemographicPd,
  ampEpidemic,
  ampMarkets,
  ampSir,
];

/** Every model in the catalogue, family by family. */
export const models: readonly Model[] = catalog.flatMap((family) => family.models);
