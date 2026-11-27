// SPDX-License-Identifier: EPL-2.0
//
// StupidModel 5's method, ported by hand from the Java of StupidModel5.metaabm
// (R21, docs/methods.md). It implements every method act named `consumeFood`
// of the models of the StupidModel suite (models/mscape/amp/stupid-model).
import { defineMethod } from '@metascape/spec';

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
export const consumeFood = defineMethod((agent) => {
  const habitat = agent.cell;
  if (!habitat) throw new Error('The bug stands on no habitat');
  const availability = habitat.get('foodAvailability') as number;
  const consumption = Math.min(availability, agent.get('maxConsumption') as number);
  agent.set('size', (agent.get('size') as number) + consumption);
  habitat.set('foodAvailability', availability - consumption);
});
