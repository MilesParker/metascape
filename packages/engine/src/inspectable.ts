// SPDX-License-Identifier: EPL-2.0

/** One value an agent shows in an inspector: its key, its readable name and its value. */
export interface InspectedField {
  readonly key: string;
  readonly label: string;
  readonly value: number | string | boolean;
}

/**
 * An agent that says what it is and what it holds, for agents whose values are
 * not their own fields: those of a model the interpreter runs keep them in a
 * list, by attribute.
 */
export interface Inspectable {
  /** The kind of agent in words, as the model names it: "Boid", "Sugar cell". */
  readonly kindLabel: string;
  /** Its values, in the model's order. */
  inspect(): readonly InspectedField[];
}

export function isInspectable(agent: object): agent is Inspectable {
  return typeof (agent as Partial<Inspectable>).inspect === 'function' && 'kindLabel' in agent;
}
