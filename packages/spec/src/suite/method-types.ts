// SPDX-License-Identifier: EPL-2.0
//
// The types a suite's methods are written against (docs/methods.md, "Typed
// attributes"): a TypeScript file with an interface for each agent type of the
// suite's models, holding the agent's attributes as typed properties. It is
// generated from the resolved models, so that what an agent type gets from a
// base model or a parent type is in it, and is kept next to the suite's
// methods, `models/methods/<org>/<suite>/types.generated.ts`, by
// `npm run method-types`.
//
// The models of a suite may differ: a variant may lack an attribute, or give it
// another type. An agent type is one interface for the whole suite: it has every
// attribute any model gives it, as a property that is always there (a method
// runs only in models that have what it reads), the union of the types the
// models give it, and in the comment the models that have it when they are not
// all of them.
import { indexModel, type AgentInfo, type AttributeInfo } from '../metamodel/model-index';
import { isOverlay, resolveModel } from '../metamodel/resolve';
import type { Model } from '../metamodel/types';
import { parseSuite } from './schema';
import { isMscapeEntry } from './types';

/** Where the generated file is, from the suite's folder `models/mscape/<org>/<suite>`. */
export const METHOD_TYPES_FILE = 'types.generated.ts';

/** The folder of a suite's methods, from the folder of the suite (`models/mscape/amp/x` is `models/methods/amp/x`). */
export function methodsFolderOf(suiteFolder: string): string | undefined {
  const methods = suiteFolder.replace(/(^|\/)models\/(mscape|coded)\//, '$1models/methods/');
  return methods === suiteFolder ? undefined : methods;
}

/** A file of a suite's folder: its path within the folder, and its JSON. */
export interface SuiteFolderFile {
  readonly path: string;
  readonly json: unknown;
}

/** The names a method's agent or scape has of its own, which an attribute of a suite with methods may not have. */
export const RESERVED_ATTRIBUTE_IDS: readonly string[] = ['id', 'cell', 'period'];
const RESERVED = new Set(RESERVED_ATTRIBUTE_IDS);

/** Why an attribute of a suite with methods may not have an ID, or undefined if it may. */
export function reservedIdReason(id: string): string | undefined {
  return RESERVED.has(id)
    ? `\`${id}\` is a property a method's agent has itself, so an attribute of a suite with methods cannot be named \`${id}\`. Choose another ID.`
    : undefined;
}

/**
 * A change of an ID that the code of a suite's methods follows (docs/methods.md,
 * "Typed attributes"): the property of an agent type's generated interface, the
 * generated interface itself, or the export that implements a method act.
 */
export type CodeRename =
  | {
      readonly kind: 'attribute';
      /** The agent type's reference (`bug`, `region.farmer`); '' for the root scape. */
      readonly agent: string;
      readonly from: string;
      readonly to: string;
    }
  /** An agent or scape type, by reference. The interface of each type below it follows. */
  | { readonly kind: 'type'; readonly from: string; readonly to: string }
  | { readonly kind: 'method'; readonly from: string; readonly to: string };

/** The name of the generated interface of an agent type, by its reference: `Scape` for the root, else PascalCase of its path. */
export const methodTypeName = (ref: string): string => typeName(ref);

const pascal = (id: string) => id.charAt(0).toUpperCase() + id.slice(1);

/** The name of an agent type's interface: the root scape's is `Scape`, any other its path in PascalCase. */
function typeName(path: string): string {
  return path === '' ? 'Scape' : path.split('.').map(pascal).join('');
}

/** One attribute of one agent type, over the models that have it. */
interface Collected {
  readonly id: string;
  /** The types of the values the models give it, and of the items of the vectors. */
  readonly scalars: Set<string>;
  readonly vectors: Set<string>;
  /** Read-only: derived in every model that has it, so that no model lets a method set it. */
  readonly: boolean;
  readonly models: Set<string>;
  label: string | undefined;
  description: string | undefined;
}

/** One agent type, over the models that have it. */
interface Kind {
  readonly path: string;
  readonly attributes: Map<string, Collected>;
  readonly cells: Set<string>;
  readonly models: Set<string>;
}

/** The TypeScript types of the items of an attribute's value (a state's options each one). */
function itemTypes(attribute: AttributeInfo): string[] {
  const decl = attribute.decl;
  if (decl.type === 'state') return Object.keys(decl.options).map((option) => `'${option}'`);
  if (decl.type === 'boolean') return ['boolean'];
  return [decl.type === 'symbol' ? 'string' : 'number'];
}

/** The TypeScript type of what the models give an attribute: a value, or a vector of them, or either. */
function tsType(collected: Collected): string {
  const items = [...collected.vectors];
  const inner = items.length === 1 ? items[0]! : `(${items.join(' | ')})`;
  const vector = items.length > 0 ? [`readonly ${inner}[]`] : [];
  return [...collected.scalars, ...vector].join(' | ');
}

/** A comment's text on one line, safe inside a block comment. */
const oneLine = (text: string) => text.replace(/\s+/g, ' ').replace(/\*\//g, '* /').trim();

/**
 * The text of a suite's types file, from the files of the suite's folder (its
 * suite file and the model files its models are made of), or undefined for a
 * suite with no mscape models. Throws an error naming what is wrong: a model
 * that does not resolve, an attribute named `id`, `cell` or `period`, which a
 * method's agent has itself, or two agent types whose interfaces would have
 * one name.
 */
export function methodTypesOf(
  files: readonly SuiteFolderFile[],
  folder: string,
): string | undefined {
  const suiteFile = files.find((file) => file.path.endsWith('.suite.json'));
  if (!suiteFile) throw new Error(`${folder} has no suite file`);
  const suite = parseSuite(suiteFile.json);
  const modelFiles = files.filter((file) => file.path.endsWith('.mscape.json'));
  const byPath = new Map(files.map((file) => [file.path, file.json]));

  const models: { name: string; model: Model }[] = [];
  for (const entry of suite.models) {
    if (!isMscapeEntry(entry)) continue;
    const json = byPath.get(entry.file);
    if (json === undefined) throw new Error(`${folder} has no file ${entry.file}`);
    const bases = isOverlay(json) ? modelFiles.map((file) => file.json) : [];
    models.push({
      name: entry.file.replace(/\.mscape\.json$/, ''),
      model: resolveModel(json, { bases }),
    });
  }
  if (models.length === 0) return undefined;

  const kinds = new Map<string, Kind>();
  for (const { name, model } of models) {
    const index = indexModel(model);
    for (const agent of index.agents) {
      let kind = kinds.get(agent.path);
      if (!kind) {
        kind = { path: agent.path, attributes: new Map(), cells: new Set(), models: new Set() };
        kinds.set(agent.path, kind);
      }
      kind.models.add(name);
      collectAttributes(kind, agent, name);
      const fill = agent.kind === 'agent' ? agent.host?.fill : undefined;
      if (fill) kind.cells.add(typeName(fill.path));
    }
  }

  const named = new Map<string, string>();
  for (const kind of kinds.values()) {
    const name = typeName(kind.path);
    const other = named.get(name);
    if (other !== undefined)
      throw new Error(
        `${folder}: the agent types \`${other || 'the root scape'}\` and \`${kind.path || 'the root scape'}\` would both be \`${name}\`.`,
      );
    named.set(name, kind.path);
  }

  const out: string[] = [
    '// SPDX-License-Identifier: EPL-2.0',
    '//',
    `// The types of the attributes of the agents of the suite in ${folder},`,
    '// which its methods are written against (docs/methods.md, "Typed attributes").',
    '// Generated from its models by `npm run method-types`, and kept current by it: do not edit.',
    '',
  ];
  for (const kind of kinds.values()) {
    const all = kind.models.size === models.length;
    out.push(
      `/** ${kind.path === '' ? 'The root scape' : `The agent type \`${kind.path}\``}${all ? '' : `, in ${[...kind.models].join(', ')} only`}. */`,
      `export interface ${typeName(kind.path)} {`,
    );
    for (const attribute of kind.attributes.values()) {
      const sentence = (text: string) => (/[.!?]$/.test(text) ? text : `${text}.`);
      const words = [attribute.label, attribute.description]
        .filter((part) => part !== undefined && part !== '')
        .map((part) => oneLine(part!));
      const only =
        attribute.models.size < kind.models.size
          ? `Only in ${[...attribute.models].join(', ')}.`
          : '';
      const comment = [...words.map(sentence), only].filter((part) => part !== '').join(' ');
      if (comment) out.push(`  /** ${comment} */`);
      out.push(`  ${attribute.readonly ? 'readonly ' : ''}${attribute.id}: ${tsType(attribute)};`);
    }
    if (kind.cells.size > 0) {
      out.push(
        '  /** The cell the agent stands on, an agent of the model; an error if it stands on none. */',
        `  readonly cell: ${[...kind.cells].join(' | ')};`,
      );
    }
    out.push('}', '');
  }
  return `${out.join('\n').trimEnd()}\n`;
}

function collectAttributes(kind: Kind, agent: AgentInfo, model: string): void {
  for (const attribute of agent.attributes) {
    if (RESERVED.has(attribute.id))
      throw new Error(`${attribute.ref}: ${reservedIdReason(attribute.id)}`);
    const derived = attribute.decl.derived === true;
    let found = kind.attributes.get(attribute.id);
    if (!found) {
      found = {
        id: attribute.id,
        scalars: new Set(),
        vectors: new Set(),
        readonly: derived,
        models: new Set(),
        label: undefined,
        description: undefined,
      };
      kind.attributes.set(attribute.id, found);
    }
    found.readonly = found.readonly && derived;
    for (const item of itemTypes(attribute))
      (attribute.vector ? found.vectors : found.scalars).add(item);
    found.models.add(model);
    // The words of the first model that has them.
    found.label ??= attribute.decl.label;
    found.description ??= attribute.decl.description;
  }
}
