// SPDX-License-Identifier: EPL-2.0
//
// What kind of object is at a path of a model file, the order its fields are
// written in, and IDs made from labels.

type Plain = Record<string, unknown>;
const isPlain = (value: unknown): value is Plain =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** A kind of object in a model file, as far as the order of its fields goes. */
export type ObjectKind =
  | 'model'
  | 'agent'
  | 'attribute'
  | 'space'
  | 'style'
  | 'act'
  | 'execution'
  | 'value'
  | 'named'
  /** A map of elements by ID, which keeps the order it has. */
  | 'record'
  | 'other';

const NAMED = ['label', 'pluralLabel', 'description'];
const AGENT_SECTIONS = [
  'attributes',
  'acts',
  'styles',
  'agents',
  'spaces',
  'valueLayers',
  'execution',
  'extensions',
];

/**
 * The order fields are written in, by kind: the discriminator (`kind`,
 * `type`) first, then the names, then the fields as the metamodel's types list
 * them, an act's `targets` last; as the model files have them.
 */
const ORDER: Readonly<Record<ObjectKind, readonly string[]>> = {
  model: [
    'schemaVersion',
    'id',
    'extends',
    ...NAMED,
    'language',
    ...AGENT_SECTIONS,
    'remove',
    'replace',
    'add',
  ],
  agent: ['kind', 'extends', 'abstract', ...NAMED, ...AGENT_SECTIONS],
  attribute: [
    'type',
    ...NAMED,
    'options',
    'default',
    'defaultOption',
    'size',
    'itemLabels',
    'min',
    'max',
    'units',
    'gatherData',
    'immutable',
    'derived',
    'extensions',
  ],
  space: [
    'kind',
    ...NAMED,
    'dimensions',
    'borderRule',
    'neighborhood',
    'multiOccupant',
    'directed',
    'size',
    'multipleLinks',
    'attributes',
  ],
  style: ['kind', ...NAMED, 'shape', 'acts'],
  act: [
    'kind',
    ...NAMED,
    'selected',
    'agent',
    'agents',
    'space',
    'agentCount',
    'sourceURL',
    'shape',
    'function',
    'inputs',
    'attribute',
    'parameter',
    'diffused',
    'diffusionRate',
    'evaporationRate',
    'destination',
    'within',
    'directed',
    'result',
    'heading',
    'distance',
    'fillAgent',
    'attributes',
    'start',
    'interval',
    'priority',
    'pick',
    'body',
    'members',
    'targets',
  ],
  execution: ['order', 'randomOrder', 'rules'],
  value: [
    'attribute',
    'selected',
    'option',
    'evaluate',
    'constant',
    'literal',
    'type',
    'multiValue',
  ],
  named: NAMED,
  record: [],
  other: [],
};

/** The maps of elements by ID, by the key that holds them. */
export const RECORDS: ReadonlySet<string> = new Set([
  'attributes',
  'acts',
  'styles',
  'agents',
  'spaces',
  'valueLayers',
  'options',
  'members',
]);
const VALUE_FIELDS = new Set(['parameter', 'agentCount', 'heading', 'distance', 'pick']);

/** What the elements of a record are, by the record's key. */
function elementOf(record: string): ObjectKind {
  switch (record) {
    case 'agents':
      return 'agent';
    case 'attributes':
      return 'attribute';
    case 'acts':
    case 'members':
      return 'act';
    case 'styles':
      return 'style';
    case 'spaces':
      return 'space';
    default:
      return 'named';
  }
}

/** The kind of what is at `key` within an object of kind `kind` (an element, within a record). */
export function kindWithin(kind: ObjectKind, key: string, record?: string): ObjectKind {
  if (kind === 'record') return elementOf(record ?? '');
  // A build act's `attributes` is a list of attributes, not a record of them.
  if (RECORDS.has(key) && !(kind === 'act' && key === 'attributes')) return 'record';
  if (key === 'execution' && (kind === 'model' || kind === 'agent')) return 'execution';
  if (kind === 'act' && (VALUE_FIELDS.has(key) || key === 'inputs')) return 'value';
  return 'other';
}

/** The kind of object at a path of a model (not an overlay's entries): `agents.bug.acts.move` is an act. */
export function kindAt(path: string): ObjectKind {
  let kind: ObjectKind = 'model';
  let record: string | undefined;
  for (const key of path === '' ? [] : path.split('.')) {
    const next = kindWithin(kind, key, record);
    record = next === 'record' ? key : undefined;
    kind = next;
  }
  return kind;
}

const rank = (order: readonly string[], key: string) => {
  const at = order.indexOf(key);
  return at < 0 ? Infinity : at;
};

/**
 * `value` with its keys in the order they are written: the keys `before` had
 * keep their order, and a new key goes where the kind's field order puts it
 * among them (last, in a record). Objects within are arranged the same way.
 */
export function arrange(
  value: unknown,
  before: unknown,
  kind: ObjectKind,
  record?: string,
): unknown {
  if (Array.isArray(value)) {
    // The items of a list are of the kind the list's key gives (an act's `inputs` are values).
    const was = Array.isArray(before) ? before : [];
    return value.map((item, i) => arrange(item, was[i], kind));
  }
  if (!isPlain(value)) return value;
  const old = isPlain(before) ? before : {};
  const order = ORDER[kind];
  const keys = Object.keys(old).filter((key) => Object.hasOwn(value, key));
  for (const key of Object.keys(value)) {
    if (keys.includes(key)) continue;
    const at = keys.findIndex((other) => rank(order, other) > rank(order, key));
    if (at < 0 || rank(order, key) === Infinity) keys.push(key);
    else keys.splice(at, 0, key);
  }
  const result: Plain = {};
  for (const key of keys) {
    const within = kindWithin(kind, key, record);
    result[key] = arrange(value[key], old[key], within, within === 'record' ? key : undefined);
  }
  return result;
}

/**
 * Puts `key` into `holder` (changing it, so that what refers to it sees the
 * change): in its place if it is there, else where the field order puts it.
 */
export function putKey(holder: Plain, key: string, value: unknown, kind: ObjectKind): void {
  if (Object.hasOwn(holder, key)) {
    holder[key] = value;
    return;
  }
  const order = ORDER[kind];
  const keys = Object.keys(holder);
  const at = keys.findIndex((other) => rank(order, other) > rank(order, key));
  if (at < 0 || rank(order, key) === Infinity) {
    holder[key] = value;
    return;
  }
  const entries = Object.entries(holder);
  entries.splice(at, 0, [key, value]);
  for (const other of keys) delete holder[other];
  for (const [other, member] of entries) holder[other] = member;
}

/** Puts the keys of `holder` in the order given (changing it). */
export function reorderKeys(holder: Plain, keys: readonly string[]): void {
  const entries = keys.map((key): [string, unknown] => [key, holder[key]]);
  for (const key of Object.keys(holder)) delete holder[key];
  for (const [key, value] of entries) holder[key] = value;
}

// ───────────────────────────── IDs ─────────────────────────────

/**
 * An ID made from a label (`Vulnerable Neighbor` → `vulnerableNeighbor`),
 * unique among `taken` (`vulnerableNeighbor2`). With no letters in the label,
 * it is made from `fallback` (an element's kind).
 */
export function idFromLabel(label: string, taken: ReadonlySet<string>, fallback: string): string {
  const words = label
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .split(/[^A-Za-z0-9]+/)
    .filter((word) => word !== '')
    .map((word) => word.toLowerCase());
  const camel = (parts: readonly string[]) =>
    parts.map((word, i) => (i === 0 ? word : word[0]!.toUpperCase() + word.slice(1))).join('');
  let id = camel(words);
  const base = camel(fallback.split(/[^A-Za-z0-9]+/).filter((word) => word !== '')) || 'element';
  if (id === '') id = base;
  else if (/^[0-9]/.test(id)) id = camel([base, id]);
  if (!taken.has(id)) return id;
  for (let n = 2; ; n++) if (!taken.has(`${id}${n}`)) return `${id}${n}`;
}
