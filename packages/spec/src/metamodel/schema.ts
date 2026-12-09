// SPDX-License-Identifier: EPL-2.0
//
// Zod schemas for the mscape model, which is derived from the
// MetaABM metamodel (see ./types.ts for its provenance).
import { z } from 'zod';
import {
  MODEL_SCHEMA_VERSION,
  type Act,
  type PickCount,
  type Agent,
  type Attribute,
  type AttributeType,
  type ScalarType,
  type BorderRuleSetting,
  type Cardinality,
  type Choice,
  type Diagnostic,
  type ExecutionSettings,
  type Extension,
  type Input,
  type Library,
  type LibraryFunction,
  type Model,
  type Named,
  type Neighborhood,
  type Prototype,
  type PrototypeType,
  type Constant,
  type Scape,
  type ShapeType,
  type Space,
  type StateOption,
  type Style,
  type Term,
  type Value,
  type ValueLayer,
} from './types';

/*
 * Each schema is annotated with the type it validates, so the compiler checks
 * that the schemas and the types in ./types.ts agree.
 */

const ID_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/;
const ID_PART = '[A-Za-z_][A-Za-z0-9_]*';

const id = z
  .string()
  .regex(
    ID_PATTERN,
    'An ID starts with a letter or underscore, then letters, digits and underscores',
  );
const PATH = new RegExp(`^${ID_PART}(\\.${ID_PART})*$`);
/** A path of IDs: an act within its agent's acts, or an agent or space from the root scape. */
const path = z
  .string()
  .regex(PATH, 'A reference is a path of IDs separated by dots, such as region.farmer');
const attributeRef = z
  .string()
  .regex(PATH, 'An attribute is written as the path of its owner, then its ID, such as bug.energy');
const optionRef = z
  .string()
  .regex(
    new RegExp(`^${ID_PART}(\\.${ID_PART})+$`),
    'An option is written as its attribute, then its ID, such as person.status.infected',
  );

const named = {
  label: z.string().optional(),
  pluralLabel: z.string().optional(),
  description: z.string().optional(),
};
const namedSchema: z.ZodType<Named> = z.strictObject(named);

const scalarType: z.ZodType<ScalarType> = z.enum(['boolean', 'integer', 'real', 'symbol']);
const literalValue = z.union([z.boolean(), z.number(), z.string()]);
const shapeType: z.ZodType<ShapeType> = z.enum(['point', 'line', 'polygon']);

const extension: z.ZodType<Extension> = z.looseObject({ kind: z.string().min(1) });

// ─────────────────────────── Attributes ───────────────────────────

const attributeBase = {
  ...named,
  gatherData: z.boolean().optional(),
  units: z.string().optional(),
  immutable: z.boolean().optional(),
  derived: z.boolean().optional(),
  extensions: z.array(extension).optional(),
};

const stateOption: z.ZodType<StateOption> = namedSchema;

const attribute: z.ZodType<Attribute> = z.discriminatedUnion('type', [
  z.strictObject({
    ...attributeBase,
    type: z.enum([
      'boolean',
      'integer',
      'real',
      'symbol',
      'vector2D',
    ]) satisfies z.ZodType<AttributeType>,
    default: z.union([literalValue, z.array(literalValue)]).optional(),
    size: z.union([z.number().int().min(1), attributeRef]).optional(),
    itemLabels: z.array(z.string()).optional(),
    min: z.number().optional(),
    max: z.number().optional(),
  }),
  z.strictObject({
    ...attributeBase,
    type: z.literal('state'),
    options: z.record(id, stateOption).refine((options) => Object.keys(options).length > 0, {
      message: 'A state attribute has at least one option',
    }),
    defaultOption: id.optional(),
  }),
]);
const attributes = z.record(id, attribute).optional();

// ───────────────────────────── Spaces ─────────────────────────────

const borderRule: z.ZodType<BorderRuleSetting> = z.union([
  z.enum(['periodic', 'aperiodic']),
  z.strictObject({ periodic: id }),
]);
const neighborhood: z.ZodType<Neighborhood> = z.enum(['euclidean', 'moore', 'vonNeumann']);
const dimensional = {
  ...named,
  attributes,
  dimensions: z.array(id).min(1, 'A space has at least one dimension'),
  borderRule: borderRule.optional(),
};

const occupants = z.array(path).optional();
const space: z.ZodType<Space> = z.discriminatedUnion('kind', [
  z.strictObject({ ...dimensional, kind: z.literal('continuous'), occupants }),
  z.strictObject({
    ...dimensional,
    kind: z.literal('grid'),
    neighborhood,
    multiOccupant: z.boolean().optional(),
    cells: path.optional(),
    occupants,
  }),
  z.strictObject({
    ...named,
    attributes,
    kind: z.literal('network'),
    directed: z.boolean().optional(),
    size: id.optional(),
    multiOccupant: z.boolean().optional(),
    multipleLinks: z.boolean().optional(),
    cells: path.optional(),
    occupants,
  }),
  z.strictObject({ ...named, attributes, kind: z.literal('geography') }),
]);

const valueLayer: z.ZodType<ValueLayer> = namedSchema;

// ───────────────────────────── Values ─────────────────────────────

const value: z.ZodType<Value> = z.union([
  z.strictObject({ attribute: attributeRef, selected: path.optional() }),
  z.strictObject({ option: optionRef }),
  z.strictObject({ evaluate: path }),
  z.strictObject({ constant: id }),
  z.strictObject({ literal: literalValue, type: scalarType.optional() }),
]);

const input: z.ZodType<Input> = z.union([
  value,
  z.strictObject({ multiValue: z.array(attributeRef) }),
]);

// ────────────────────────────── Acts ──────────────────────────────

const flow = { ...named, targets: z.array(path).optional() };
const selectedFlow = { ...flow, selected: path };
const root = { ...flow, space: path.optional() };
const sink = { ...selectedFlow, function: id, inputs: z.array(input).optional() };

const term: z.ZodType<Term> = z.strictObject({ function: id, inputs: z.array(input).optional() });

const cardinality: z.ZodType<Cardinality> = z.union(
  [z.enum(['one', 'all']), z.strictObject({ draw: value }), z.strictObject({ sample: value })],
  {
    error: (issue) =>
      issue.input === undefined
        ? 'A select says how many agents it takes: `one`, `all`, `{ draw }` or `{ sample }`.'
        : undefined,
  },
);

const choice: z.ZodType<Choice> = z.union([
  z.literal('nearest'),
  z.strictObject({ minimize: value }),
  z.strictObject({ maximize: value }),
]);

const pickCount: z.ZodType<PickCount> = z.union([
  z.number(),
  z.strictObject({ attribute: attributeRef }),
]);

const act: z.ZodType<Act> = z.discriminatedUnion('kind', [
  z.strictObject({ ...root, kind: z.literal('rule'), pick: pickCount.optional() }),
  z.strictObject({
    ...root,
    kind: z.literal('schedule'),
    start: z.number().optional(),
    interval: z.number().optional(),
    priority: z.number().optional(),
    pick: pickCount.optional(),
  }),
  z.strictObject({ ...root, kind: z.literal('build') }),
  z.strictObject({ ...root, kind: z.literal('initialize') }),
  z.strictObject({ ...root, kind: z.literal('watch'), attribute: attributeRef }),
  z.strictObject({
    ...named,
    space: path.optional(),
    kind: z.literal('derive'),
    attribute: attributeRef,
    value: input,
  }),
  z.strictObject({
    ...root,
    kind: z.literal('diffuse'),
    diffused: attributeRef,
    diffusionRate: attributeRef.optional(),
    evaporationRate: attributeRef.optional(),
  }),
  z.strictObject({ ...root, kind: z.literal('perform') }),
  z.strictObject({
    ...selectedFlow,
    kind: z.literal('select'),
    agent: path.optional(),
    space: path.optional(),
    where: z.array(term).optional(),
    cardinality,
    by: choice.optional(),
    includeSelf: z.boolean().optional(),
    else: z.array(path).optional(),
  }),
  z.strictObject({
    ...selectedFlow,
    kind: z.literal('create'),
    agent: path,
    space: path.optional(),
    agentCount: value.optional(),
    shape: shapeType.optional(),
  }),
  z.strictObject({
    ...selectedFlow,
    kind: z.literal('load'),
    agent: path,
    space: path.optional(),
    agentCount: value.optional(),
    sourceURL: z.string(),
    shape: shapeType.optional(),
  }),
  z.strictObject({ ...sink, kind: z.literal('query') }),
  z.strictObject({ ...sink, kind: z.literal('evaluate') }),
  z.strictObject({ ...selectedFlow, kind: z.enum(['and', 'or', 'not']) }),
  z.strictObject({
    ...selectedFlow,
    kind: z.literal('set'),
    attribute: attributeRef,
    parameter: value,
  }),
  z.strictObject({
    ...selectedFlow,
    kind: z.literal('move'),
    destination: path.optional(),
    step: z.enum(['toward', 'away']).optional(),
    heading: value.optional(),
    distance: value.optional(),
  }),
  z.strictObject({ ...selectedFlow, kind: z.literal('leave') }),
  z.strictObject({ ...selectedFlow, kind: z.literal('die') }),
  z.strictObject({
    ...selectedFlow,
    kind: z.literal('connect'),
    destination: path,
    within: path,
    directed: z.boolean().optional(),
  }),
  z.strictObject({
    ...selectedFlow,
    kind: z.literal('disconnect'),
    within: path,
    destination: path.optional(),
  }),
  z.strictObject({
    ...selectedFlow,
    kind: z.literal('replace'),
    destination: path,
    within: path,
    directed: z.boolean().optional(),
  }),
  z.strictObject({ ...selectedFlow, kind: z.literal('cause'), result: path }),
  z.strictObject({
    ...flow,
    kind: z.literal('method'),
    selected: path.optional(),
    body: z.string().optional(),
  }),
]);

const acts = z.record(id, act).optional();

// ───────────────────────────── Styles ─────────────────────────────

const styleBase = { ...named, acts };
const style: z.ZodType<Style> = z.discriminatedUnion('kind', [
  z.strictObject({ ...styleBase, kind: z.literal('2d') }),
  z.strictObject({ ...styleBase, kind: z.literal('3d') }),
  z.strictObject({ ...styleBase, kind: z.literal('shape'), shape: shapeType }),
]);

// ────────────────────────── Agents and scapes ──────────────────────────

const execution: z.ZodType<ExecutionSettings> = z.strictObject({
  order: z.enum(['rule', 'agent']).optional(),
  randomOrder: z.boolean().optional(),
  rules: z.array(path).optional(),
});

const agentBase = {
  ...named,
  attributes,
  acts,
  styles: z.record(id, style).optional(),
  extensions: z.array(extension).optional(),
  execution: execution.optional(),
};

const scapeBase = {
  ...agentBase,
  agents: z
    .record(
      id,
      z.lazy(() => member),
    )
    .optional(),
  spaces: z.record(id, space).optional(),
  valueLayers: z.record(id, valueLayer).optional(),
};

/** An agent, or a scape within a scape. */
const member: z.ZodType<Agent | Scape> = z.discriminatedUnion('kind', [
  z.strictObject({ ...agentBase, kind: z.literal('agent') }),
  z.strictObject({ ...scapeBase, kind: z.literal('scape') }),
]);

/** Validates the structure of a model. Use {@link parseModel} for friendlier errors. */
export const modelSchema: z.ZodType<Model> = z.strictObject({
  ...scapeBase,
  schemaVersion: z.literal(MODEL_SCHEMA_VERSION),
  id,
  language: z.literal('typescript'),
});

// ──────────────────────────── Functions ────────────────────────────

const prototypeType: z.ZodType<PrototypeType> = z.enum([
  'boolean',
  'integer',
  'real',
  'symbol',
  'vector2D',
  'numeric',
  'generic',
  'vector',
  'element',
  'same',
]);

const prototype: z.ZodType<Prototype> = z.strictObject({
  ...named,
  type: prototypeType,
  optional: z.boolean().optional(),
  multiple: z.boolean().optional(),
});

const constant: z.ZodType<Constant> = z.strictObject({
  ...named,
  type: prototypeType,
  value: literalValue,
});

const libraryFunction: z.ZodType<LibraryFunction> = z.strictObject({
  ...named,
  inputs: z.record(id, prototype).optional(),
  output: prototype.optional(),
  symbol: z.string().optional(),
  aggregate: z.boolean().optional(),
  get ofVector() {
    return libraryFunction.optional();
  },
  get ofVector2D() {
    return libraryFunction.optional();
  },
});

/** Validates the structure of a function library. */
export const librarySchema: z.ZodType<Library> = z.strictObject({
  ...named,
  constants: z.record(id, constant).optional(),
  functions: z.record(id, libraryFunction).optional(),
  subs: z
    .record(
      id,
      z.lazy(() => librarySchema),
    )
    .optional(),
});

// ──────────────────────────── Parsing ────────────────────────────

/** Thrown by {@link parseModel} when input does not fit the mscape metamodel. */
export class ModelFormatError extends Error {
  override readonly name = 'ModelFormatError';
  constructor(readonly diagnostics: readonly Diagnostic[]) {
    super(
      `The model has ${diagnostics.length} problem${diagnostics.length === 1 ? '' : 's'}:\n` +
        diagnostics
          .map((d) => `  ${d.file ? `${d.file}: ` : ''}${d.path || '(model)'}: ${d.message}`)
          .join('\n'),
    );
  }
}

/** Writes a path as `agents.bug.acts.rule.targets[0]`. */
export function formatPath(path: readonly PropertyKey[]): string {
  let text = '';
  for (const part of path) {
    text += typeof part === 'number' ? `[${part}]` : text ? `.${String(part)}` : String(part);
  }
  return text;
}

function structuralDiagnostics(error: z.ZodError): Diagnostic[] {
  return error.issues.map((issue) => ({
    path: formatPath(issue.path),
    severity: 'error',
    message: issue.message,
  }));
}

/**
 * Validates the structure of untrusted input, returning it typed as a
 * {@link Model} or throwing a {@link ModelFormatError} that lists every
 * problem. This checks shape only; `checkModel` checks meaning.
 */
export function parseModel(input: unknown): Model {
  if (typeof input === 'object' && input !== null && 'extends' in input) {
    throw new ModelFormatError([
      {
        path: 'extends',
        severity: 'error',
        message:
          'This model file builds on another model; resolve it first, with `resolveModel` and the files of its bases',
      },
    ]);
  }
  const result = modelSchema.safeParse(input);
  if (result.success) return result.data;
  throw new ModelFormatError(structuralDiagnostics(result.error));
}

/** Like {@link parseModel}, for a function library. */
export function parseLibrary(input: unknown): Library {
  const result = librarySchema.safeParse(input);
  if (result.success) return result.data;
  throw new ModelFormatError(structuralDiagnostics(result.error));
}

/** The JSON Schema of the mscape metamodel, for editors and other tools. */
export function modelJsonSchema(): Record<string, unknown> {
  return z.toJSONSchema(modelSchema, { unrepresentable: 'any' }) as Record<string, unknown>;
}
