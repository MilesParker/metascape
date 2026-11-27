// SPDX-License-Identifier: EPL-2.0
//
// The types of the attributes of the agents of the suite in models/mscape/amp/stupid-model,
// which its methods are written against (docs/methods.md, "Typed attributes").
// Generated from its models by `npm run method-types`, and kept current by it: do not edit.

/** The root scape. */
export interface Scape {
  /** Bug Count. The number of bugs to create. */
  bugCount: number;
  /** Habitat Count. The number of habitats to create. */
  habitatCount: number;
  /** Bug Vision. */
  bugVision: number;
  /** Max Bug Size Color. Only in StupidModel2. */
  maxBugSizeColor: number;
}

/** The agent type `bug`. */
export interface Bug {
  /** Size. Only in StupidModel2, StupidModel3, StupidModel5. */
  size: number;
  /** Consumption. Only in StupidModel5. */
  consumption: number;
  /** Max Consumption. Only in StupidModel5. */
  maxConsumption: number;
  /** The cell the agent stands on, an agent of the model; an error if it stands on none. */
  readonly cell: Habitat;
}

/** The agent type `habitat`. */
export interface Habitat {
  /** FoodAvailability. Only in StupidModel3, StupidModel5. */
  foodAvailability: number;
  /** MaximumFoodProductionRate. Only in StupidModel3, StupidModel5. */
  maximumFoodProductionRate: number;
}
