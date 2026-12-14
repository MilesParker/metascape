// SPDX-License-Identifier: EPL-2.0
//
// The values of an agent's state and boolean attributes, each with the name
// tools show it by: in the series of its default chart and in the entries of a
// key made from its styles.
import type { AttributeValue } from './style-colors';
import type { Agent, Scape } from './types';

/** A value of one of an agent's state or boolean attributes, and its name. */
export interface NamedValue {
  /** The attribute's ID within the agent. */
  readonly attribute: string;
  /** An option's ID, or true or false. */
  readonly value: AttributeValue;
  readonly label: string;
}

/**
 * Every option of an agent's state attributes and both values of its booleans,
 * in the order declared. An option goes by its label, with its attribute's in
 * front only where another of the agent's state attributes has an option of
 * that label; a boolean's true goes by the attribute's label (Unhappy) and its
 * false by that label negated (Not unhappy).
 */
/** An ID in words, as a label it does not have: capitalized, its camel case split. */
function inWords(id: string): string {
  const words = id.replace(/([a-z\d])([A-Z])/g, '$1 $2').toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export function namedValues(agent: Agent | Scape): NamedValue[] {
  const attributes = Object.entries(agent.attributes ?? {});
  const optionLabels = attributes.flatMap(([, attribute]) =>
    attribute.type === 'state'
      ? Object.entries(attribute.options).map(([option, { label }]) => label ?? option)
      : [],
  );
  const shared = (label: string) => optionLabels.filter((l) => l === label).length > 1;
  return attributes.flatMap(([id, attribute]): NamedValue[] => {
    // Without a label, the ID in words: `female` reads Female, `isHungry` Is hungry.
    const name = attribute.label ?? inWords(id);
    if (attribute.type === 'state') {
      return Object.entries(attribute.options).map(([option, given]) => {
        const label = given.label ?? option;
        return { attribute: id, value: option, label: shared(label) ? `${name}: ${label}` : label };
      });
    }
    if (attribute.type === 'boolean') {
      return [
        { attribute: id, value: true, label: name },
        { attribute: id, value: false, label: `Not ${name.toLowerCase()}` },
      ];
    }
    return [];
  });
}
