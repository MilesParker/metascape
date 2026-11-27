// SPDX-License-Identifier: EPL-2.0
//
// Between the editor's element keys (./outline.ts) and paths of the flat model
// (`agents.individual.acts.transmission`), which edits, origins and the
// checker's diagnostics use.
import { actKey, agentKey, attrKey, spaceKey, type ElementKey, type ModelOutline } from './outline';

const join = (path: string, key: string): string => (path === '' ? key : `${path}.${key}`);

/** The path of an agent or scape (`world.person` is `agents.world.agents.person`; the root scape is `''`). */
export const agentPath = (agent: string): string =>
  agent === ''
    ? ''
    : agent
        .split('.')
        .map((id) => `agents.${id}`)
        .join('.');

/** The path of the acts of an act owner: an agent path, or `<agent>:<style>`. */
export function actsPath(owner: string): string {
  const colon = owner.indexOf(':');
  if (colon < 0) return join(agentPath(owner), 'acts');
  return join(agentPath(owner.slice(0, colon)), `styles.${owner.slice(colon + 1)}.acts`);
}

/** The path of an act, by its reference within its owner's acts (`moves.step` is in the group `moves`). */
export const actPath = (owner: string, ref: string): string =>
  `${actsPath(owner)}.${ref.split('.').join('.members.')}`;

const splitLast = (path: string): [string, string] => {
  const dot = path.lastIndexOf('.');
  return dot < 0 ? ['', path] : [path.slice(0, dot), path.slice(dot + 1)];
};

/** The path of the element a key names, if it is an element of the model. */
export function pathOfKey(outline: ModelOutline, key: ElementKey): string | undefined {
  const colon = key.indexOf(':');
  const kind = key.slice(0, colon);
  const rest = key.slice(colon + 1);
  switch (kind) {
    case 'agent':
      return agentPath(rest);
    case 'attr': {
      const info = outline.attributes.get(rest);
      if (!info) return undefined;
      const id = rest.slice(rest.lastIndexOf('.') + 1);
      const owner =
        info.ownerKind === 'space'
          ? (pathOfKey(outline, spaceKey(info.ownerPath)) ?? '')
          : agentPath(info.ownerPath);
      return join(owner, `attributes.${id}`);
    }
    case 'space': {
      const [agent, id] = splitLast(rest);
      return join(agentPath(agent), `spaces.${id}`);
    }
    case 'layer': {
      const [agent, id] = splitLast(rest);
      return join(agentPath(agent), `valueLayers.${id}`);
    }
    case 'style': {
      const [agent, id] = [rest.slice(0, rest.indexOf(':')), rest.slice(rest.indexOf(':') + 1)];
      return join(agentPath(agent), `styles.${id}`);
    }
    case 'act': {
      const slash = rest.lastIndexOf('/');
      return actPath(rest.slice(0, slash), rest.slice(slash + 1));
    }
    default:
      return undefined;
  }
}

/** Where a path of the flat model is in the editor: the element it is in, and the field below it. */
export interface Place {
  readonly key: ElementKey;
  /** What is below the element, as the path has it: `inputs[0].evaluate`, `default`, `''` for the element itself. */
  readonly field: string;
}

/** The keys of a path, with array indices as keys of their own (`targets[0]` is `targets`, `0`). */
const keysOf = (path: string): string[] =>
  path === '' ? [] : path.replace(/\[(\d+)\]/g, '.$1').split('.');

const fieldOf = (keys: readonly string[]): string =>
  keys.reduce((text, key) => (/^\d+$/.test(key) ? `${text}[${key}]` : join(text, key)), '');

/**
 * The element a path of the flat model is in (an agent, attribute, space,
 * value layer, style or act), and the field of it the path names. The
 * checker's diagnostics and an added element's path are read this way.
 */
export function placeOf(path: string): Place {
  const keys = keysOf(path);
  let agent: string[] = [];
  let i = 0;
  while (keys[i] === 'agents' && keys[i + 1] !== undefined) {
    agent = [...agent, keys[i + 1]!];
    i += 2;
  }
  const owner = agent.join('.');
  const section = keys[i];
  const id = keys[i + 1];
  const here: Place = { key: agentKey(owner), field: fieldOf(keys.slice(i)) };
  if (id === undefined) return here;
  const actsAt = (actOwner: string, from: number): Place => {
    const ref: string[] = [keys[from]!];
    let at = from + 1;
    while (keys[at] === 'members' && keys[at + 1] !== undefined) {
      ref.push(keys[at + 1]!);
      at += 2;
    }
    return { key: actKey(actOwner, ref.join('.')), field: fieldOf(keys.slice(at)) };
  };
  switch (section) {
    case 'attributes':
      return { key: attrKey(join(owner, id)), field: fieldOf(keys.slice(i + 2)) };
    case 'acts':
      return actsAt(owner, i + 1);
    case 'styles': {
      const style = `${owner}:${id}`;
      if (keys[i + 2] === 'acts' && keys[i + 3] !== undefined) return actsAt(style, i + 3);
      return { key: `style:${style}`, field: fieldOf(keys.slice(i + 2)) };
    }
    case 'spaces': {
      const space = join(owner, id);
      if (keys[i + 2] === 'attributes' && keys[i + 3] !== undefined)
        return { key: attrKey(join(space, keys[i + 3]!)), field: fieldOf(keys.slice(i + 4)) };
      return { key: spaceKey(space), field: fieldOf(keys.slice(i + 2)) };
    }
    case 'valueLayers':
      return { key: `layer:${join(owner, id)}`, field: fieldOf(keys.slice(i + 2)) };
    default:
      return here;
  }
}
