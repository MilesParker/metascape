// SPDX-License-Identifier: EPL-2.0
//
// Upgrades every mscape model of the catalogue from schema version 2 to 3
// (docs/dataflow-review.md, "Built"), with the upgrade of the spec package
// (`upgradeActs`), and writes the files back:
//
//   npx tsx models/scripts/upgrade-v3.ts [--write] [--from=<revision>]
//
// It reads the files of version 2 from a git revision (default 3c8adb3, the last of version 2).
//
// A plain file is upgraded as it is. An overlay is upgraded as the difference
// between its base and itself, both merged and upgraded, act by act; an agent
// type that extends another is upgraded with what it inherits, and keeps what
// differs from its parent's. Each file written is checked to resolve to what
// was upgraded. The notes of the upgrade are printed.
import { execSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { dirname, relative } from 'node:path';
import { MODEL_OVERLAY, resolveOverlays, upgradeActs, type V2Act } from '@metascape/spec';
import { rewriteReferences } from '../../packages/spec/src/metamodel/resolve';

type Plain = Record<string, unknown>;

const ROOT = new URL('../..', import.meta.url).pathname;
const write = process.argv.includes('--write');
const V2_OVERLAY = { ...MODEL_OVERLAY, schemaVersion: 2 };

/** The revision whose files are read: they are of version 2 there (3c8adb3 is the last). */
const from =
  process.argv.find((arg) => arg.startsWith('--from='))?.slice('--from='.length) ?? '3c8adb3';
const files = execSync(`git ls-tree -r --name-only ${from} -- models/mscape`, { cwd: ROOT })
  .toString()
  .trim()
  .split('\n')
  .filter((file) => file.endsWith('.mscape.json'))
  .map((file) => `${ROOT}${file}`)
  .sort();
const sources = files.map((file) => ({
  file,
  dir: dirname(file),
  json: JSON.parse(
    execSync(`git show ${from}:${relative(ROOT, file)}`, {
      cwd: ROOT,
      maxBuffer: 1 << 26,
    }).toString(),
  ) as Plain,
}));
/** The files an overlay builds on, along its chain, from its own folder. */
const basesOf = (json: Plain, dir: string, among = sources.map((s) => s)) => {
  const found: Plain[] = [];
  for (let at = json['extends']; typeof at === 'string';) {
    const base = among.find((s) => s.dir === dir && s.json['id'] === at);
    if (!base) break;
    found.push(base.json);
    at = base.json['extends'];
  }
  return found;
};
const isPlain = (value: unknown): value is Plain =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** A file's overlays applied, agent types not yet made flat. */
function merged(json: Plain, dir: string, kind = V2_OVERLAY): Plain {
  return resolveOverlays(json, { bases: basesOf(json, dir) }, kind) as Plain;
}

/** The owners of acts in a model before agent types are made flat, by path (`agents.a.agents.b`). */
function owners(model: Plain): { at: string; path: string; owner: Plain }[] {
  const found: { at: string; path: string; owner: Plain }[] = [{ at: '', path: '', owner: model }];
  const visit = (scape: Plain, at: string, path: string) => {
    const agents = scape['agents'];
    if (!isPlain(agents)) return;
    for (const [id, agent] of Object.entries(agents)) {
      if (!isPlain(agent)) continue;
      const here = `${at}agents.${id}`;
      const typePath = path ? `${path}.${id}` : id;
      found.push({ at: here, path: typePath, owner: agent });
      visit(agent, `${here}.`, typePath);
    }
  };
  visit(model, '', '');
  return found;
}

/**
 * Upgrades a merged model of version 2, agent types not flat: each agent's,
 * scape's and style's acts. A type that extends another is upgraded with the
 * acts it inherits, and keeps those that differ from its parent's upgrade.
 */
function upgradeMerged(source: Plain, file: string, notes: string[]): Plain {
  const model = clone(source);
  model['schemaVersion'] = 3;
  const all = owners(model);
  const byPath = new Map(all.map((o) => [o.path, o]));
  /** The flat acts of version 2 of a type, by path, and of version 3. */
  const flatV2 = new Map<string, Record<string, V2Act>>();
  const flatV3 = new Map<string, Record<string, unknown>>();
  const original = new Map(owners(source).map((o) => [o.path, o.owner]));
  const v2Of = (path: string): Record<string, V2Act> => {
    const known = flatV2.get(path);
    if (known) return known;
    const own = original.get(path)!;
    const acts = (isPlain(own['acts']) ? own['acts'] : {}) as Record<string, V2Act>;
    const parent = own['extends'];
    const flat =
      typeof parent === 'string'
        ? {
            ...(rewriteReferences(v2Of(parent), parent, path) as Record<string, V2Act>),
            ...acts,
          }
        : acts;
    flatV2.set(path, flat);
    return flat;
  };
  const v3Of = (path: string): Record<string, unknown> => {
    const known = flatV3.get(path);
    if (known) return known;
    const where = `${file} ${path || '(root)'}`;
    const upgraded = upgradeActs(clone(v2Of(path)), where, notes);
    flatV3.set(path, upgraded);
    return upgraded;
  };
  for (const { path, owner } of all) {
    const parent = owner['extends'];
    if (isPlain(owner['acts']) || typeof parent === 'string') {
      const flat = v3Of(path);
      if (typeof parent !== 'string') owner['acts'] = flat;
      else {
        // What the type has of its own: what differs from its parent's, in its parent's order.
        const inherited = rewriteReferences(v3Of(parent), parent, path) as Record<string, unknown>;
        const own: Record<string, unknown> = {};
        for (const [id, act] of Object.entries(flat)) {
          if (!(id in inherited) || !same(inherited[id], act)) own[id] = act;
        }
        const lost = Object.keys(inherited).filter((id) => !(id in flat));
        if (lost.length > 0) {
          notes.push(
            `${file} ${path}: PROBLEM: inherits ${lost.join(', ')}, which its upgrade has not`,
          );
        }
        const resolved = Object.keys({ ...inherited, ...own });
        if (
          !same(
            resolved,
            Object.keys(flat).filter((id) => resolved.includes(id)),
          )
        ) {
          notes.push(`${file} ${path}: PROBLEM: its acts would resolve in another order`);
        }
        if (Object.keys(own).length > 0) owner['acts'] = own;
        else delete owner['acts'];
      }
    }
    const styles = owner['styles'];
    if (isPlain(styles)) {
      for (const [id, style] of Object.entries(styles)) {
        if (!isPlain(style) || !isPlain(style['acts'])) continue;
        const where = `${file} ${path || '(root)'} style ${id}`;
        style['acts'] = upgradeActs(style['acts'] as Record<string, V2Act>, where, notes);
      }
    }
  }
  void byPath;
  return model;
}

/** The value at a dotted path, if there is one. */
function at(root: unknown, path: string): unknown {
  let value = root;
  for (const key of path.split('.')) value = isPlain(value) ? value[key] : undefined;
  return value;
}

/** The owners of acts (agents, scapes, the root, styles) under a path, as `[path of acts, acts]`. */
function actMaps(model: Plain): Map<string, Plain> {
  const found = new Map<string, Plain>();
  for (const { at: here, owner } of owners(model)) {
    const prefix = here ? `${here}.` : '';
    if (isPlain(owner['acts'])) found.set(`${prefix}acts`, owner['acts']);
    const styles = owner['styles'];
    if (isPlain(styles)) {
      for (const [id, style] of Object.entries(styles)) {
        if (isPlain(style) && isPlain(style['acts'])) {
          found.set(`${prefix}styles.${id}.acts`, style['acts']);
        }
      }
    }
  }
  return found;
}

/**
 * An overlay of version 3: what it holds that is not acts as it was (upgraded
 * where it holds acts), and its acts as the difference between its base's
 * upgrade and its own, act by act; a whole map of acts where that would put
 * them in another order.
 */
function upgradeOverlay(json: Plain, base: Plain, upgraded: Plain): Plain {
  const result: Plain = {};
  for (const key of ['schemaVersion', 'id', 'extends', 'label', 'pluralLabel', 'description']) {
    if (key in json) result[key] = key === 'schemaVersion' ? 3 : json[key];
  }
  const add: Plain = {};
  const replace: Plain = {};
  const remove: string[] = [];
  const isActPath = (path: string) => /(^|\.)acts(\.|$)/.test(path);
  /** Entries above acts are taken from the upgrade whole; the acts under them are theirs. */
  const covered: string[] = [];
  for (const [section, into] of [
    ['add', add],
    ['replace', replace],
  ] as const) {
    const entries = json[section];
    if (!isPlain(entries)) continue;
    for (const path of Object.keys(entries)) {
      if (isActPath(path)) continue;
      into[path] = at(upgraded, path) ?? entries[path];
      covered.push(path);
    }
  }
  for (const path of (json['remove'] as string[] | undefined) ?? []) {
    if (!isActPath(path)) remove.push(path);
  }
  const isCovered = (path: string) =>
    covered.some((c) => path === c || path.startsWith(`${c}.`)) ||
    remove.some((r) => path === r || path.startsWith(`${r}.`));
  const before = actMaps(base);
  const after = actMaps(upgraded);
  for (const [path, acts] of after) {
    if (isCovered(path)) continue;
    const old = before.get(path);
    if (!old) {
      add[path] = acts;
      continue;
    }
    const entries: [string, 'add' | 'replace'][] = [];
    for (const [id, act] of Object.entries(acts)) {
      if (!(id in old)) entries.push([id, 'add']);
      else if (!same(old[id], act)) entries.push([id, 'replace']);
    }
    const gone = Object.keys(old).filter((id) => !(id in acts));
    // The order the entries would give: the base's, less what is removed, then what is added.
    const order = [
      ...Object.keys(old).filter((id) => id in acts),
      ...entries.filter(([, kind]) => kind === 'add').map(([id]) => id),
    ];
    if (!same(order, Object.keys(acts))) {
      replace[path] = acts;
      continue;
    }
    const original = [
      ...Object.keys(isPlain(json['replace']) ? json['replace'] : {}),
      ...((json['remove'] as string[] | undefined) ?? []),
    ];
    for (const [id, kind] of entries) {
      const at = `${path}.${id}`;
      // Where the overlay overrode fields of the act, it still does.
      if (kind === 'replace' && original.some((p) => p.startsWith(`${at}.`))) {
        const was = old[id] as Plain;
        const now = acts[id] as Plain;
        for (const key of Object.keys(now)) {
          if (!(key in was)) add[`${at}.${key}`] = now[key];
          else if (!same(was[key], now[key])) replace[`${at}.${key}`] = now[key];
        }
        for (const key of Object.keys(was)) if (!(key in now)) remove.push(`${at}.${key}`);
        continue;
      }
      (kind === 'add' ? add : replace)[at] = acts[id];
    }
    for (const id of gone) remove.push(`${path}.${id}`);
  }
  // Acts the base has where the overlay has none, under what it does not cover.
  for (const path of before.keys()) {
    if (!after.has(path) && !isCovered(path)) remove.push(path);
  }
  if (Object.keys(add).length > 0) result['add'] = add;
  if (Object.keys(replace).length > 0) result['replace'] = replace;
  if (remove.length > 0) result['remove'] = remove;
  return result;
}

const notes: string[] = [];
const upgradedById = new Map<string, Plain>();
const outputs = new Map<string, Plain>();
for (const { file, dir, json } of sources) {
  const name = relative(ROOT, file);
  const upgraded = upgradeMerged(merged(json, dir), name, notes);
  upgradedById.set(file, upgraded);
  if (!('extends' in json)) {
    outputs.set(file, upgraded);
    continue;
  }
  const baseJson = sources.find((s) => s.dir === dir && s.json['id'] === json['extends'])!.json;
  const base = upgradeMerged(merged(baseJson, dir), `${name} (base)`, []);
  outputs.set(file, upgradeOverlay(json, base, upgraded));
}

// Each file written resolves to what was upgraded.
const V3_OVERLAY = { ...MODEL_OVERLAY, schemaVersion: 3 };
for (const { file, dir } of sources) {
  const output = outputs.get(file)!;
  const written = sources.map((s) => ({ ...s, json: outputs.get(s.file)! }));
  const resolved = resolveOverlays(output, { bases: basesOf(output, dir, written) }, V3_OVERLAY);
  const expected = upgradedById.get(file)!;
  if (!same(resolved, expected)) {
    notes.push(
      `${relative(ROOT, file)}: PROBLEM: the overlay written does not resolve to its upgrade`,
    );
  }
}

for (const note of notes) console.log(note);
if (write) {
  for (const [file, output] of outputs) writeFileSync(file, `${JSON.stringify(output, null, 2)}\n`);
  execSync(`npx prettier --write ${files.map((f) => `'${f}'`).join(' ')}`, { cwd: ROOT });
  console.log(`wrote ${outputs.size} files`);
}
