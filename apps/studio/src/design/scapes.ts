// SPDX-License-Identifier: EPL-2.0
//
// The model as Ascape's composite of scapes, as Structure shows it. Every
// agent type stands for its own scape, a list named by its plural label; a
// space is the scape of its cells, whose type then has no list of its own.
// A row's agent is the type whose attributes Details shows and whose root
// acts are the tabs of Acts: a list's agent, a space's cells, the root scape.
import type { Agent, Model, Scape } from '@metascape/spec';
import {
  actKey,
  agentKey,
  labelOf,
  parseActKey,
  spaceKey,
  type ActOwner,
  type ElementKey,
  type ModelOutline,
} from './outline';

/** A scape, as a row of Structure. */
export interface ScapeRow {
  /** `agent:<path>` for a list (the root scape is `agent:`), `space:<path>`, `layer:<path>`. */
  readonly key: ElementKey;
  readonly label: string;
  /** What the scape is: `list of Individual`, `grid of Place`, `abstract`. */
  readonly structure: string;
  /** The agent type whose attributes and acts the scape has, if any. */
  readonly agent: string | undefined;
  /** The scape new scapes are added to when this row is selected. */
  readonly holder: string;
  readonly children: readonly ScapeRow[];
}

/** A tab of Acts: a root act of an agent, or of one of its styles. */
export interface ActTab {
  /** The root act's key, or for a style with no root act, the style's. */
  readonly key: ElementKey;
  readonly label: string;
  readonly owner: ActOwner;
  /** The root act's ID within its owner's acts, if there is one. */
  readonly act: string | undefined;
  readonly style: boolean;
}

const join = (path: string, id: string): string => (path === '' ? id : `${path}.${id}`);
const parentOf = (path: string): string => path.slice(0, Math.max(0, path.lastIndexOf('.')));
const isScape = (decl: Agent | Scape | Model): decl is Scape | Model =>
  !('kind' in decl) || decl.kind === 'scape';

/** The agent an act key's owner belongs to: the agent itself, or a style's agent. */
export function agentOfAct(key: ElementKey): string | undefined {
  const at = parseActKey(key);
  if (!at) return undefined;
  const colon = at.owner.indexOf(':');
  return colon < 0 ? at.owner : at.owner.slice(0, colon);
}

/** The scapes of a model, read from its outline. */
export class Scapes {
  readonly root: ScapeRow;
  /** Every row, by its key. */
  readonly rows = new Map<ElementKey, ScapeRow>();
  /** The space whose cells each cell agent is, by agent path. */
  readonly cellsOf = new Map<string, string>();

  constructor(readonly outline: ModelOutline) {
    for (const [path, { decl }] of outline.spaces) {
      const cells = 'cells' in decl ? decl.cells : undefined;
      if (cells !== undefined && outline.agents.has(cells) && !this.cellsOf.has(cells))
        this.cellsOf.set(cells, path);
    }
    const model = outline.model;
    this.root = this.#row({
      key: agentKey(''),
      label: outline.agents.get('')?.label ?? model.id,
      structure: '',
      agent: '',
      holder: '',
      children: this.#within('', model),
    });
  }

  #row(row: ScapeRow): ScapeRow {
    this.rows.set(row.key, row);
    return row;
  }

  /** The scapes a scape holds: its spaces and value layers, then its agent types' lists. */
  #within(path: string, decl: Agent | Scape | Model): ScapeRow[] {
    if (!isScape(decl)) return [];
    const rows: ScapeRow[] = [];
    for (const id of Object.keys(decl.spaces ?? {})) {
      const spacePath = join(path, id);
      const space = this.outline.spaces.get(spacePath);
      if (!space) continue;
      const cells = 'cells' in space.decl ? space.decl.cells : undefined;
      const cellAgent =
        cells !== undefined && this.cellsOf.get(cells) === spacePath
          ? this.outline.agents.get(cells)
          : undefined;
      const children = cellAgent ? this.#within(cells!, cellAgent.decl) : [];
      rows.push(
        this.#row({
          key: spaceKey(spacePath),
          label: space.label,
          structure: cellAgent ? `${space.decl.kind} of ${cellAgent.label}` : space.decl.kind,
          agent: cellAgent ? cells : undefined,
          holder: cellAgent && isScape(cellAgent.decl) ? cells! : path,
          children,
        }),
      );
    }
    for (const [id, layer] of Object.entries(decl.valueLayers ?? {})) {
      rows.push(
        this.#row({
          key: `layer:${join(path, id)}`,
          label: labelOf(layer, id),
          structure: 'value layer',
          agent: undefined,
          holder: path,
          children: [],
        }),
      );
    }
    for (const id of Object.keys(decl.agents ?? {})) {
      const agentPath = join(path, id);
      if (this.cellsOf.has(agentPath)) continue;
      const agent = this.outline.agents.get(agentPath);
      if (!agent) continue;
      const abstract = 'abstract' in agent.decl && agent.decl.abstract === true;
      rows.push(
        this.#row({
          key: agentKey(agentPath),
          label: abstract ? agent.label : (agent.decl.pluralLabel ?? agent.label),
          structure: abstract ? 'abstract' : `list of ${agent.label}`,
          agent: agentPath,
          holder: isScape(agent.decl) ? agentPath : path,
          children: this.#within(agentPath, agent.decl),
        }),
      );
    }
    return rows;
  }

  /** The row an element is shown at: its own, or that of the scape whose agent has it. */
  rowOf(key: ElementKey | undefined): ElementKey | undefined {
    if (key === undefined) return undefined;
    if (this.rows.has(key)) return key;
    const colon = key.indexOf(':');
    const kind = key.slice(0, colon);
    const rest = key.slice(colon + 1);
    switch (kind) {
      case 'agent': {
        const space = this.cellsOf.get(rest);
        return space === undefined ? undefined : spaceKey(space);
      }
      case 'attr': {
        const info = this.outline.attributes.get(rest);
        if (!info) return undefined;
        return this.rowOf(
          info.ownerKind === 'space' ? spaceKey(info.ownerPath) : agentKey(info.ownerPath),
        );
      }
      case 'act': {
        const agent = agentOfAct(key);
        return agent === undefined ? undefined : this.rowOf(agentKey(agent));
      }
      case 'style':
        return this.rowOf(agentKey(rest.slice(0, rest.indexOf(':'))));
      default:
        return undefined;
    }
  }

  /** The parent of a row, if it has one. */
  parentOf(key: ElementKey): ElementKey | undefined {
    const find = (row: ScapeRow): ElementKey | undefined => {
      for (const child of row.children) {
        if (child.key === key) return row.key;
        const found = find(child);
        if (found) return found;
      }
      return undefined;
    };
    return find(this.root);
  }

  /** The agent types a space's scape could take as cells or occupants: those of the scape that holds it. */
  candidatesFor(spacePath: string): string[] {
    const scape = parentOf(spacePath);
    return [...this.outline.agents.entries()]
      .filter(([path]) => path !== '' && parentOf(path) === scape)
      .filter(([, { decl }]) => !('abstract' in decl && decl.abstract === true))
      .map(([path]) => path);
  }

  /**
   * The tabs of Acts for an agent: its root acts in the model's order, then
   * its styles', each a style's label where the style has one root act.
   */
  tabsOf(agent: string | undefined): ActTab[] {
    if (agent === undefined) return [];
    const tabs: ActTab[] = [];
    const own = this.outline.owners.get(agent);
    if (own) {
      for (const id of this.outline.rootActs(own))
        tabs.push({
          key: actKey(own.key, id),
          label: this.outline.labels.get(actKey(own.key, id)) ?? id,
          owner: own,
          act: id,
          style: false,
        });
    }
    for (const owner of this.outline.owners.values()) {
      if (owner.key === agent || owner.agent !== agent) continue;
      const roots = this.outline.rootActs(owner);
      if (roots.length === 0)
        tabs.push({
          key: `style:${owner.key}`,
          label: owner.label,
          owner,
          act: undefined,
          style: true,
        });
      for (const id of roots)
        tabs.push({
          key: actKey(owner.key, id),
          label:
            roots.length === 1
              ? owner.label
              : (this.outline.labels.get(actKey(owner.key, id)) ?? id),
          owner,
          act: id,
          style: true,
        });
    }
    return tabs;
  }
}

/** The tab Acts opens on for an agent: its first rule, else its first tab. */
export function firstTab(tabs: readonly ActTab[]): ElementKey | undefined {
  const rule = tabs.find(
    (tab) =>
      !tab.style &&
      tab.act !== undefined &&
      tab.owner.graph.nodes.get(tab.act)?.act.kind === 'rule',
  );
  return (rule ?? tabs[0])?.key;
}
