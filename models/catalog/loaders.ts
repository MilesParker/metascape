// SPDX-License-Identifier: EPL-2.0
import type { ModelFamily } from './catalog';

/**
 * Loads each family's code on demand, by family id, so that a model picker can
 * list the catalogue from metadata and fetch only the family a user opens.
 * Bundlers split each family into its own chunk.
 */
export const familyLoaders: Readonly<Record<string, () => Promise<ModelFamily>>> = {
  'metascape-examples': () => import('../mscape/metascape/life').then((m) => m.family),
  'metascape-examples-coded': () => import('../coded/metascape').then((m) => m.family),
  'brookings-sugarscape': () => import('../mscape/brookings/sugarscape').then((m) => m.family),
  'brookings-sugarscape-coded': () => import('../coded/brookings/sugarscape').then((m) => m.family),
  'brookings-anasazi': () => import('../coded/brookings/anasazi').then((m) => m.family),
  'brookings-civil-violence': () =>
    import('../mscape/brookings/civil-violence').then((m) => m.family),
  'brookings-civil-violence-coded': () =>
    import('../coded/brookings/civil-violence').then((m) => m.family),
  'brookings-norms': () => import('../coded/brookings/norms').then((m) => m.family),
  'brookings-retirement': () => import('../coded/brookings/retirement').then((m) => m.family),
  'brookings-classes': () => import('../mscape/brookings/classes').then((m) => m.family),
  'brookings-classes-coded': () => import('../coded/brookings/classes').then((m) => m.family),
  'brookings-firms': () => import('../coded/brookings/firms').then((m) => m.family),
  'brookings-prisoners-dilemma': () =>
    import('../coded/brookings/prisoners-dilemma').then((m) => m.family),
  'brookings-spatial-ipd': () => import('../coded/brookings/spatial-ipd').then((m) => m.family),
  'brookings-diffusion': () => import('../mscape/brookings/diffusion').then((m) => m.family),
  'brookings-diffusion-coded': () => import('../coded/brookings/diffusion').then((m) => m.family),
  'brookings-life': () => import('../mscape/brookings/life').then((m) => m.family),
  'brookings-life-coded': () => import('../coded/brookings/life').then((m) => m.family),
  'brookings-bb': () => import('../coded/brookings/bb').then((m) => m.family),
  'brookings-coordination-game': () =>
    import('../coded/brookings/coordination-game').then((m) => m.family),
  'brookings-simple': () => import('../mscape/brookings/simple').then((m) => m.family),
  'brookings-simple-coded': () => import('../coded/brookings/simple').then((m) => m.family),
  'ascape-bionland': () => import('../coded/ascape/bionland').then((m) => m.family),
  'ascape-boids': () => import('../coded/ascape/boids').then((m) => m.family),
  'ascape-traffic': () => import('../coded/ascape/traffic').then((m) => m.family),
  'amp-stupid-model': () => import('../mscape/amp/stupid-model').then((m) => m.family),
  'amp-wiki-example': () => import('../mscape/amp/wiki-example').then((m) => m.family),
  'amp-heatbugs': () => import('../mscape/amp/heatbugs').then((m) => m.family),
  'amp-demographic-pd': () => import('../mscape/amp/demographic-pd').then((m) => m.family),
  'amp-epidemic': () => import('../mscape/amp/epidemic').then((m) => m.family),
  'amp-markets': () => import('../mscape/amp/markets').then((m) => m.family),
  'amp-sir': () => import('../coded/amp/sir').then((m) => m.family),
};
