// SPDX-License-Identifier: EPL-2.0
//
// What refers to an element of a flat model, by path: the fields that name it
// (an act's `targets`, `selected`, `attribute`, a value's `evaluate`), the
// rule order, and what an attribute or space names of its own (a default
// option, a dimension). For the editor to say what an element is used by
// before it is removed; the checker reports what is left after.
//
// Studio's Design highlighting (apps/studio/src/design/relations.ts) relates
// acts to what their fields show, which is what it needs for the graph; this is
// the model's own structure, every field that names an element, by its path.
import type { Act, Input, Model, Value } from '../metamodel/types';

type Plain = Record<string, unknown>;
const isPlain = (value: unknown): value is Plain =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const join = (path: string, key: string) => (path === '' ? key : `${path}.${key}`);
const splitLast = (ref: string): [string, string] => {
  const dot = ref.lastIndexOf('.');
  return dot < 0 ? ['', ref] : [ref.slice(0, dot), ref.slice(dot + 1)];
};

/** A field that names an element. */
export interface Reference {
  /** The field, as diagnostics write paths: `agents.individual.acts.transmitted.inputs[0].attribute`. */
  readonly from: string;
  /** The element it names, by its path in the model: `agents.individual.attributes.status`. */
  readonly to: string;
}

/** Every reference in a model, by the path of the element each names. */
export function indexReferences(model: Model): ReadonlyMap<string, readonly Reference[]> {
  const found = new Map<string, Reference[]>();
  /** Agents, scapes and spaces by their references (`region.farmer`), the root scape `''`. */
  const owners = new Map<string, string>([['', '']]);
  const visitOwners = (scape: Plain, ref: string, path: string) => {
    for (const [id, space] of Object.entries((scape['spaces'] as Plain | undefined) ?? {})) {
      if (isPlain(space)) owners.set(join(ref, id), join(path, `spaces.${id}`));
    }
    for (const [id, agent] of Object.entries((scape['agents'] as Plain | undefined) ?? {})) {
      if (!isPlain(agent)) continue;
      owners.set(join(ref, id), join(path, `agents.${id}`));
      visitOwners(agent, join(ref, id), join(path, `agents.${id}`));
    }
  };
  visitOwners(model as unknown as Plain, '', '');

  const note = (from: string, to: string | undefined) => {
    if (to === undefined) return;
    const list = found.get(to) ?? [];
    list.push({ from, to });
    found.set(to, list);
  };
  const owner = (ref: string) => owners.get(ref);
  const attribute = (ref: string) => {
    const [of, id] = splitLast(ref);
    const at = owner(of);
    return at === undefined ? undefined : join(at, `attributes.${id}`);
  };
  const option = (ref: string) => {
    const [of, id] = splitLast(ref);
    const at = attribute(of);
    return at === undefined ? undefined : `${at}.options.${id}`;
  };
  const act = (acts: string, ref: string) => `${acts}.${ref}`;

  const value = (from: string, input: Value | Input | undefined, acts: string) => {
    if (!isPlain(input)) return;
    if ('attribute' in input) note(`${from}.attribute`, attribute(input.attribute));
    if ('selected' in input && input.selected) note(`${from}.selected`, act(acts, input.selected));
    if ('option' in input) note(`${from}.option`, option(input.option));
    if ('evaluate' in input) note(`${from}.evaluate`, act(acts, input.evaluate));
    if ('multiValue' in input) {
      input.multiValue.forEach((ref, i) => note(`${from}.multiValue[${i}]`, attribute(ref)));
    }
  };

  const visitAct = (path: string, flow: Act, acts: string, record?: Record<string, Act>) => {
    const fields = flow as unknown as Plain;
    // A cause's result is among the acts of the agent type its selection takes.
    const resultActs = (): string => {
      const selected = fields['selected'];
      const from =
        typeof selected === 'string' ? (record?.[selected] as Plain | undefined) : undefined;
      const agent = from?.['agent'];
      const at = typeof agent === 'string' ? owner(agent) : undefined;
      return at === undefined ? acts : join(at, 'acts');
    };
    const each = (key: string, to: (ref: string) => string | undefined) => {
      const named = fields[key];
      if (typeof named === 'string') note(`${path}.${key}`, to(named));
      else if (Array.isArray(named)) {
        named.forEach((ref, i) => typeof ref === 'string' && note(`${path}.${key}[${i}]`, to(ref)));
      }
    };
    const inActs = (ref: string) => act(acts, ref);
    each('targets', inActs);
    each('else', inActs);
    each('selected', inActs);
    each('destination', inActs);
    each('result', (ref) => act(resultActs(), ref));
    each('agent', owner);
    for (const key of ['space', 'within']) each(key, owner);
    for (const key of ['attribute', 'diffused', 'diffusionRate', 'evaporationRate']) {
      each(key, attribute);
    }
    for (const key of ['parameter', 'agentCount', 'heading', 'distance', 'pick', 'value']) {
      value(`${path}.${key}`, fields[key] as Value | undefined, acts);
    }
    const inputs = fields['inputs'];
    if (Array.isArray(inputs)) {
      inputs.forEach((input, i) => value(`${path}.inputs[${i}]`, input as Input, acts));
    }
    const where = fields['where'];
    if (Array.isArray(where)) {
      where.forEach((term, t) => {
        const termInputs = isPlain(term) ? term['inputs'] : undefined;
        if (Array.isArray(termInputs)) {
          termInputs.forEach((input, i) =>
            value(`${path}.where[${t}].inputs[${i}]`, input as Input, acts),
          );
        }
      });
    }
    // The values of a select's cardinality (`draw`, `sample`) and `by` (`minimize`, `maximize`).
    for (const field of ['cardinality', 'by'] as const) {
      const stated = fields[field];
      if (!isPlain(stated)) continue;
      for (const [key, named] of Object.entries(stated)) {
        value(`${path}.${field}.${key}`, named as Value, acts);
      }
    }
  };

  const visitActs = (acts: string, record: Record<string, Act> | undefined) => {
    for (const [id, flow] of Object.entries(record ?? {}))
      visitAct(`${acts}.${id}`, flow, acts, record);
  };

  const visitAttributes = (path: string, attributes: unknown) => {
    for (const [id, declared] of Object.entries(isPlain(attributes) ? attributes : {})) {
      if (!isPlain(declared)) continue;
      const at = join(path, `attributes.${id}`);
      if (typeof declared['size'] === 'string') note(`${at}.size`, attribute(declared['size']));
      if (typeof declared['defaultOption'] === 'string') {
        note(`${at}.defaultOption`, `${at}.options.${declared['defaultOption']}`);
      }
    }
  };

  const visitAgent = (agent: Plain, path: string) => {
    visitAttributes(path, agent['attributes']);
    const acts = join(path, 'acts');
    visitActs(acts, agent['acts'] as Record<string, Act> | undefined);
    for (const [id, style] of Object.entries((agent['styles'] as Plain | undefined) ?? {})) {
      if (!isPlain(style)) continue;
      visitActs(join(path, `styles.${id}.acts`), style['acts'] as Record<string, Act> | undefined);
    }
    const execution = agent['execution'];
    const rules = isPlain(execution) ? execution['rules'] : undefined;
    if (Array.isArray(rules)) {
      rules.forEach((ref, i) => note(join(path, `execution.rules[${i}]`), act(acts, String(ref))));
    }
    for (const [id, space] of Object.entries((agent['spaces'] as Plain | undefined) ?? {})) {
      if (!isPlain(space)) continue;
      const at = join(path, `spaces.${id}`);
      visitAttributes(at, space['attributes']);
      const own = (name: string) => `${at}.attributes.${name}`;
      const dimensions = space['dimensions'];
      if (Array.isArray(dimensions)) {
        dimensions.forEach((name, i) => note(`${at}.dimensions[${i}]`, own(String(name))));
      }
      const border = space['borderRule'];
      if (isPlain(border) && typeof border['periodic'] === 'string') {
        note(`${at}.borderRule.periodic`, own(border['periodic']));
      }
      if (typeof space['size'] === 'string') note(`${at}.size`, own(space['size']));
      if (typeof space['cells'] === 'string') note(`${at}.cells`, owner(space['cells']));
      const occupants = space['occupants'];
      if (Array.isArray(occupants)) {
        occupants.forEach(
          (ref, i) => typeof ref === 'string' && note(`${at}.occupants[${i}]`, owner(ref)),
        );
      }
    }
    for (const [id, member] of Object.entries((agent['agents'] as Plain | undefined) ?? {})) {
      if (isPlain(member)) visitAgent(member, join(path, `agents.${id}`));
    }
  };
  visitAgent(model as unknown as Plain, '');
  return found;
}

/**
 * The fields that refer to an element of a model, or to anything within it
 * (for an agent, its attributes and acts as well), by the element's path in the
 * flat model. References from within the element itself are left out.
 */
export function referencesTo(
  model: Model,
  path: string,
  index: ReadonlyMap<string, readonly Reference[]> = indexReferences(model),
): Reference[] {
  const within = (other: string) =>
    other === path || other.startsWith(`${path}.`) || other.startsWith(`${path}[`);
  return [...index]
    .filter(([to]) => within(to))
    .flatMap(([, references]) => references.filter((reference) => !within(reference.from)));
}
