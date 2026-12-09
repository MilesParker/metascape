// SPDX-License-Identifier: EPL-2.0
//
// The structure of a resolved mscape model, as the editor's hierarchy shows
// it, and the lookups the act graph needs: every element by its key.
import { humanize } from '@metascape/react';
import {
  analyseFlows,
  coreLibrary,
  ROOT_ACT_KINDS,
  termsOf,
  type Act,
  type Agent,
  type Attribute,
  type CompileOptions,
  type Constant,
  type FlowGraph,
  type Library,
  type LibraryFunction,
  type Model,
  type Scape,
  type Space,
  type Style,
} from '@metascape/spec';

/*
 * Element keys, used in the address and to relate items:
 *   agent:<path>          an agent or scape; the root scape is `agent:`
 *   space:<path>          a space
 *   layer:<path>          a value layer
 *   attr:<ref>            an attribute, by its reference (`individual.status`)
 *   style:<agent>:<id>    a style
 *   act:<owner>/<path>    an act; the owner is an agent path, or `<agent>:<style>`
 *   fn:<id>               a function of the library
 */
export type ElementKey = string;

export const agentKey = (path: string): ElementKey => `agent:${path}`;
export const spaceKey = (path: string): ElementKey => `space:${path}`;
export const attrKey = (ref: string): ElementKey => `attr:${ref}`;
export const actKey = (owner: string, path: string): ElementKey => `act:${owner}/${path}`;
export const fnKey = (id: string): ElementKey => `fn:${id}`;
export const styleOwner = (agent: string, style: string): string => `${agent}:${style}`;

/** Where an act key points: its owner and its path within the owner's acts. */
export function parseActKey(key: string): { owner: string; path: string } | undefined {
  if (!key.startsWith('act:')) return undefined;
  const rest = key.slice(4);
  const slash = rest.lastIndexOf('/');
  if (slash < 0) return undefined;
  return { owner: rest.slice(0, slash), path: rest.slice(slash + 1) };
}

const ROOT_KINDS: ReadonlySet<string> = new Set(ROOT_ACT_KINDS);

/** The owner of a set of acts: an agent, or one of its styles. */
export interface ActOwner {
  /** The agent path, or `<agent>:<style>`. */
  readonly key: string;
  /** The agent whose acts these are (for a style, the styled agent). */
  readonly agent: string;
  readonly label: string;
  readonly acts: Record<string, Act> | undefined;
  readonly graph: FlowGraph;
}

export interface AttributeInfo {
  readonly ref: string;
  readonly label: string;
  readonly decl: Attribute;
  readonly ownerKind: 'agent' | 'scape' | 'space';
  readonly ownerPath: string;
}

/** An item of the hierarchy. */
export interface OutlineItem {
  readonly key: ElementKey;
  /** What kind of thing it is, in the field's words: `scape`, `agent`, `grid`, `rule`. */
  readonly kind: string;
  readonly label: string;
  readonly children: readonly OutlineGroup[];
}

/** A titled list of items within an item: its attributes, acts, spaces, agents. */
export interface OutlineGroup {
  readonly title: string;
  readonly items: readonly OutlineItem[];
  /** The record of the item's element the group shows (`attributes`, `acts`), where elements are added. */
  readonly record?: string | undefined;
}

/** An element's label; with none, its id in words: `deriveNearest` reads "Derive nearest". */
export const labelOf = (decl: { label?: string | undefined }, id: string): string =>
  decl.label ?? humanize(id);
const join = (path: string, id: string): string => (path === '' ? id : `${path}.${id}`);

/** A resolved model, indexed for the editor. */
export class ModelOutline {
  readonly root: OutlineItem;
  readonly owners = new Map<string, ActOwner>();
  readonly agents = new Map<string, { label: string; decl: Agent | Scape | Model }>();
  readonly spaces = new Map<string, { label: string; decl: Space }>();
  readonly attributes = new Map<string, AttributeInfo>();
  readonly functions = new Map<string, LibraryFunction>();
  /** The label of the library group each function is in (`Math`, `2D Vectors`), by function ID. */
  readonly functionGroups = new Map<string, string>();
  readonly constants = new Map<string, Constant>();
  /** The label of every element, by key. */
  readonly labels = new Map<ElementKey, string>();
  /** The key of each element's parent in the hierarchy. */
  readonly parents = new Map<ElementKey, ElementKey>();

  constructor(
    readonly model: Model,
    options: Pick<CompileOptions, 'library' | 'functions'> = {},
  ) {
    const library = options.library ?? coreLibrary;
    this.#indexLibrary(library);
    const termOf = termsOf(library, options.functions);
    this.root = this.#agent(model, '', 'scape', termOf);
  }

  /** The root acts of an owner, in the order the model gives them. */
  rootActs(owner: ActOwner): string[] {
    return [...owner.graph.nodes.values()]
      .filter((node) => ROOT_KINDS.has(node.act.kind))
      .map((node) => node.id);
  }

  /**
   * The first rule of the model, else its first root act: what Design shows
   * first. Abstract types' come last: they are only there to be inherited from.
   */
  firstRootAct(): ElementKey | undefined {
    let first: ElementKey | undefined;
    const isAbstract = (owner: ActOwner) => {
      const decl = this.agents.get(owner.agent)?.decl;
      return decl !== undefined && 'abstract' in decl && decl.abstract === true;
    };
    const owners = [...this.owners.values()];
    for (const owner of [...owners.filter((o) => !isAbstract(o)), ...owners.filter(isAbstract)]) {
      for (const id of this.rootActs(owner)) {
        const key = actKey(owner.key, id);
        if (owner.graph.nodes.get(id)!.act.kind === 'rule') return key;
        first ??= key;
      }
    }
    return first;
  }

  /** The label of an attribute's option, from its reference (`individual.status.exposed`). */
  optionLabel(ref: string): string {
    const dot = ref.lastIndexOf('.');
    const attribute = this.attributes.get(ref.slice(0, dot))?.decl;
    const id = ref.slice(dot + 1);
    return attribute?.type === 'state' ? labelOf(attribute.options[id] ?? {}, id) : id;
  }

  #indexLibrary(library: Library, group = 'Functions'): void {
    for (const [id, constant] of Object.entries(library.constants ?? {})) {
      this.constants.set(id, constant);
    }
    for (const [id, fn] of Object.entries(library.functions ?? {})) {
      this.functions.set(id, fn);
      this.functionGroups.set(id, group);
    }
    for (const [id, sub] of Object.entries(library.subs ?? {}))
      this.#indexLibrary(sub, sub.label ?? id);
  }

  #note(key: ElementKey, label: string, parent: ElementKey | undefined): void {
    this.labels.set(key, label);
    if (parent !== undefined) this.parents.set(key, parent);
  }

  #attributes(
    attributes: Record<string, Attribute> | undefined,
    ownerPath: string,
    ownerKind: AttributeInfo['ownerKind'],
    parent: ElementKey,
  ): OutlineItem[] {
    return Object.entries(attributes ?? {}).map(([id, decl]) => {
      const ref = join(ownerPath, id);
      const label = labelOf(decl, id);
      this.attributes.set(ref, { ref, label, decl, ownerKind, ownerPath });
      this.#note(attrKey(ref), label, parent);
      return { key: attrKey(ref), kind: decl.type, label, children: [] };
    });
  }

  #acts(
    owner: string,
    agent: string,
    label: string,
    acts: Record<string, Act> | undefined,
    parent: ElementKey,
    termOf: ReturnType<typeof termsOf>,
  ): OutlineItem[] {
    const graph = analyseFlows(acts, termOf);
    const info: ActOwner = { key: owner, agent, label, acts, graph };
    this.owners.set(owner, info);
    for (const node of graph.nodes.values()) {
      this.labels.set(actKey(owner, node.id), labelOf(node.act, node.id));
    }
    return this.rootActs(info).map((id) => {
      const act = graph.nodes.get(id)!.act;
      const key = actKey(owner, id);
      this.parents.set(key, parent);
      return { key, kind: act.kind, label: labelOf(act, id), children: [] };
    });
  }

  #style(
    agentPath: string,
    id: string,
    style: Style,
    parent: ElementKey,
    termOf: ReturnType<typeof termsOf>,
  ): OutlineItem {
    const key = `style:${styleOwner(agentPath, id)}`;
    const label = labelOf(style, id);
    this.#note(key, label, parent);
    const acts = this.#acts(styleOwner(agentPath, id), agentPath, label, style.acts, key, termOf);
    return {
      key,
      kind: 'style',
      label,
      children: [{ title: 'Acts', items: acts, record: 'acts' }],
    };
  }

  #space(path: string, space: Space, parent: ElementKey): OutlineItem {
    const key = spaceKey(path);
    const label = labelOf(space, path.slice(path.lastIndexOf('.') + 1));
    this.spaces.set(path, { label, decl: space });
    this.#note(key, label, parent);
    const attributes = this.#attributes(space.attributes, path, 'space', key);
    return {
      key,
      kind: space.kind,
      label,
      children: [{ title: 'Attributes', items: attributes, record: 'attributes' }],
    };
  }

  #agent(
    decl: Agent | Scape | Model,
    path: string,
    kind: string,
    termOf: ReturnType<typeof termsOf>,
    parent?: ElementKey,
  ): OutlineItem {
    const key = agentKey(path);
    const id = path === '' ? (decl as Model).id : path.slice(path.lastIndexOf('.') + 1);
    const label = labelOf(decl, id);
    this.agents.set(path, { label, decl });
    this.#note(key, label, parent);
    const groups: OutlineGroup[] = [];
    // Every record is listed, so that elements can be added to an empty one.
    const add = (title: string, items: readonly OutlineItem[], record: string) => {
      groups.push({ title, items, record });
    };
    const isScape = !('kind' in decl) || decl.kind !== 'agent';
    add(
      isScape ? 'Parameters' : 'Attributes',
      this.#attributes(decl.attributes, path, isScape ? 'scape' : 'agent', key),
      'attributes',
    );
    add('Acts', this.#acts(path, path, label, decl.acts, key, termOf), 'acts');
    add(
      'Styles',
      Object.entries(decl.styles ?? {}).map(([styleId, style]) =>
        this.#style(path, styleId, style, key, termOf),
      ),
      'styles',
    );
    if (isScape) {
      const scape = decl as Scape;
      add(
        'Spaces',
        Object.entries(scape.spaces ?? {}).map(([spaceId, space]) =>
          this.#space(join(path, spaceId), space, key),
        ),
        'spaces',
      );
      add(
        'Value layers',
        Object.entries(scape.valueLayers ?? {}).map(([layerId, layer]) => {
          const layerKey = `layer:${join(path, layerId)}`;
          const layerLabel = labelOf(layer, layerId);
          this.#note(layerKey, layerLabel, key);
          return { key: layerKey, kind: 'layer', label: layerLabel, children: [] };
        }),
        'valueLayers',
      );
      add(
        'Agents',
        Object.entries(scape.agents ?? {}).map(([agentId, agent]) =>
          this.#agent(
            agent,
            join(path, agentId),
            agent.kind === 'agent' && agent.abstract ? 'abstract' : agent.kind,
            termOf,
            key,
          ),
        ),
        'agents',
      );
    }
    return { key, kind, label, children: groups };
  }
}
