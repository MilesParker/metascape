// SPDX-License-Identifier: EPL-2.0
//
// StupidModel 5's method, ported by hand from the Java of StupidModel5.metaabm
// (R21, docs/methods.md). It implements every method act named `consumeFood`
// of the models of the StupidModel suite (models/mscape/amp/stupid-model).
import { defineMethod } from '@metascape/spec';
import type * as StupidModel from './types.generated';

/**
 * A bug eats what food its habitat has, up to its maximum consumption, and
 * grows by what it eats. The original's Java:
 *
 *     Habitat habitat = (Habitat) getHostCell();
 *     double availability = habitat.getFoodAvailability();
 *     double consumption = availability <  getMaxConsumption() ? availability : getMaxConsumption();
 *     setSize(getSize()+consumption);
 *     habitat.setFoodAvailability(availability-consumption);
 */
export const consumeFood = defineMethod<StupidModel.Bug>((agent) => {
  const habitat = agent.cell;
  const availability = habitat.foodAvailability;
  const consumption = Math.min(availability, agent.maxConsumption);
  agent.size += consumption;
  habitat.foodAvailability = availability - consumption;
});
