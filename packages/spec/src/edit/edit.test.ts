// SPDX-License-Identifier: EPL-2.0
/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { format } from 'prettier';
import { describe, expect, it } from 'vitest';
import { checkModel } from '../metamodel/check';
import type { Act } from '../metamodel/types';
import { resolveModel } from '../metamodel/resolve';
import {
  applyEdit,
  lockOf,
  openModel,
  overrideAt,
  type Edit,
  type ModelFiles,
  type OpenModel,
} from './edit';
import { referencesTo } from './references';
import { upgradedModel } from '../metamodel/upgrade';

const mscape = fileURLToPath(new URL('../../../../models/mscape/', import.meta.url));
const text = (path: string) => readFileSync(`${mscape}${path}`, 'utf8');

const sugarscape: ModelFiles = {
  text: text('brookings/sugarscape/SugarscapeII2.mscape.json'),
  bases: [text('brookings/sugarscape/SugarscapeII1.mscape.json')],
};
const civilViolence: ModelFiles = {
  text: text('brookings/civil-violence/CivilViolenceI.mscape.json'),
};
const epidemic: ModelFiles = { text: text('amp/epidemic/Epidemic.mscape.json') };

const errorsOf = (open: OpenModel) =>
  checkModel(open.model)
    .filter((d) => d.severity === 'error')
    .map((d) => `${d.path}: ${d.message}`);

type Edited = OpenModel & { readonly text: string; readonly added: readonly string[] };

/**
 * Makes edits one after another, each resolved and checked after. The checker
 * finds the errors it found before, and more at the paths given.
 */
function edit(files: ModelFiles, edits: readonly Edit[], errors: readonly string[] = []): Edited {
  let open = openModel(files);
  const before = errorsOf(open).map((error) => error.slice(0, error.indexOf(': ')));
  const added: string[] = [];
  for (const change of edits) {
    const result = applyEdit(open, change);
    if (!result.ok) throw new Error(result.reason);
    if (result.added) added.push(result.added);
    open = openModel({ ...files, text: result.text });
  }
  expect(errorsOf(open).map((error) => error.slice(0, error.indexOf(': ')))).toEqual([
    ...before,
    ...errors,
  ]);
  return { ...open, text: open.files.text, added };
}

function refused(files: ModelFiles, change: Edit): string {
  const result = applyEdit(openModel(files), change);
  if (result.ok) throw new Error('The edit was made');
  return result.reason;
}

/** The lines taken away (`-`) and put in (`+`), by a longest common subsequence. */
function diff(before: string, after: string): string[] {
  const a = before.split('\n');
  const b = after.split('\n');
  const lengths = Array.from({ length: a.length + 1 }, () =>
    new Array<number>(b.length + 1).fill(0),
  );
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      lengths[i]![j] =
        a[i] === b[j]
          ? lengths[i + 1]![j + 1]! + 1
          : Math.max(lengths[i + 1]![j]!, lengths[i]![j + 1]!);
    }
  }
  const lines: string[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      i++;
      j++;
    } else if (i < a.length && (j === b.length || lengths[i + 1]![j]! >= lengths[i]![j + 1]!)) {
      lines.push(`-${a[i++]!.trim()}`);
    } else lines.push(`+${b[j++]!.trim()}`);
  }
  return lines;
}

const prettier = (source: string) => format(source, { parser: 'json', printWidth: 100 });
type Plain = Record<string, unknown>;
const fileOf = (edited: { readonly text: string }) => JSON.parse(edited.text) as Plain;
const agentOf = (open: OpenModel, id: string) => open.model.agents![id]!;
const actOf = (open: OpenModel, agent: string, id: string): Act | undefined =>
  agentOf(open, agent).acts?.[id];

describe('Sugarscape II-2, an overlay of II-1', () => {
  const open = openModel(sugarscape);

  it('says where each part comes from', () => {
    expect(open.origins.get('agents.sugarCell.acts.growBack.targets')).toEqual({
      file: 'sugarscapeII2',
      keys: ['replace', 'agents.sugarCell.acts.growBack', 'targets'],
      defined: 'agents.sugarCell.acts.growBack.targets',
    });
    expect(open.origins.get('agents.sugarCell.acts.oneMore')).toMatchObject({
      file: 'sugarscapeII2',
      keys: ['add', 'agents.sugarCell.acts.oneMore'],
    });
    expect(open.origins.get('agents.sugarCell.attributes.capacity.type')).toEqual({
      file: 'sugarscapeII1',
      keys: ['agents', 'sugarCell', 'attributes', 'capacity', 'type'],
      defined: 'agents.sugarCell.attributes.capacity.type',
    });
    expect(open.origins.get('label')?.file).toBe('sugarscapeII2');
    expect(open.origins.get('language')?.file).toBe('sugarscapeII1');
    expect(open.origins.has('agents.sugarCell.acts.toCapacityAtOnce')).toBe(false);
  });

  it('has an origin for every path of the flat model, and none more', () => {
    const paths = new Set<string>();
    const visit = (value: unknown, path: string) => {
      paths.add(path);
      if (typeof value !== 'object' || value === null || Array.isArray(value)) return;
      for (const [key, member] of Object.entries(value)) {
        if (member !== undefined) visit(member, path === '' ? key : `${path}.${key}`);
      }
    };
    visit(open.model, '');
    expect([...open.origins.keys()].sort()).toEqual([...paths].sort());
  });

  it('gives the same text back for an edit that changes nothing', () => {
    const description = actOf(open, 'sugarCell', 'notMore')!.description;
    const same = edit(sugarscape, [
      { kind: 'set', path: 'agents.sugarCell.acts.notMore.description', value: description },
    ]);
    expect(same.text).toBe(sugarscape.text);
  });

  it("refuses an edit to the base's element", () => {
    const path = 'agents.sugarCell.attributes.capacity';
    expect(lockOf(open, `${path}.description`)).toEqual({
      file: 'sugarscapeII1',
      type: 'sugarCell',
    });
    expect(
      refused(sugarscape, { kind: 'set', path: `${path}.description`, value: 'At most.' }),
    ).toBe(
      'capacity comes from Sugarscape II-1: Immediate growback. Override it to change it here.',
    );
    expect(refused(sugarscape, { kind: 'set', path: `${path}.units`, value: 'sugar' })).toMatch(
      /Override it/,
    );
    expect(refused(sugarscape, { kind: 'remove', path })).toMatch(/overridden here, not removed/);
    expect(lockOf(open, 'label')).toBeUndefined();
    expect(lockOf(open, 'agents.sugarCell.acts.oneMore.function')).toBeUndefined();
  });

  it("overrides one field of the base's element, and removes the override", async () => {
    const path = 'agents.sugarCell.attributes.capacity.description';
    const edited = edit(sugarscape, [
      { kind: 'override', path },
      { kind: 'set', path, value: 'At most.' },
    ]);
    expect(fileOf(edited)['replace']).toMatchObject({ [path]: 'At most.' });
    expect(edited.origins.get(path)?.overrides).toEqual({ file: 'sugarscapeII1' });
    expect(overrideAt(edited, path)).toBe(path);
    expect(agentOf(edited, 'sugarCell').attributes!['capacity']).toMatchObject({
      description: 'At most.',
    });
    expect(await prettier(edited.text)).toBe(edited.text);
    expect(refused({ ...sugarscape, text: edited.text }, { kind: 'remove', path })).toMatch(
      /Remove the override/,
    );
    const back = edit({ ...sugarscape, text: edited.text }, [{ kind: 'removeOverride', path }]);
    expect(back.text).toBe(sugarscape.text);
  });

  it("overrides a base's act whole, which the level then edits", () => {
    const path = 'agents.sugarAgent.acts.spend';
    const base = actOf(open, 'sugarAgent', 'spend') as Act & { targets?: string[] };
    const edited = edit(sugarscape, [
      { kind: 'override', path: `${path}.description` },
      {
        kind: 'addAct',
        acts: 'agents.sugarAgent.acts',
        after: 'spend',
        act: {
          kind: 'evaluate',
          label: 'Spent',
          function: 'identity',
          inputs: [{ evaluate: 'spend' }],
        },
      },
    ]);
    expect(fileOf(edited)['replace']).toMatchObject({
      [path]: { ...base, targets: [...(base.targets ?? []), 'spent'] },
    });
    expect(fileOf(edited)['add']).toHaveProperty(['agents.sugarAgent.acts.spent']);
    expect(
      refused(sugarscape, {
        kind: 'addAct',
        acts: 'agents.sugarAgent.acts',
        after: 'spend',
        act: { kind: 'evaluate', label: 'Spent' },
      }),
    ).toMatch(/comes from Sugarscape II-1/);
    expect(refused({ ...sugarscape, text: edited.text }, { kind: 'override', path })).toMatch(
      /is defined here/,
    );
  });

  it('edits what the overlay adds or replaces inside its entry', async () => {
    const edited = edit(sugarscape, [
      {
        kind: 'set',
        path: 'agents.sugarCell.acts.notMore.description',
        value: 'At most the capacity.',
      },
      { kind: 'set', path: 'agents.sugarCell.acts.growBack.label', value: 'Grow back' },
    ]);
    expect(diff(sugarscape.text, edited.text)).toEqual([
      '-"description": "That sugar, but not more than the capacity.",',
      '+"description": "At most the capacity.",',
      '+"label": "Grow back",',
    ]);
    expect(await prettier(edited.text)).toBe(edited.text);
  });

  it('removes a field of what it overrides, in its entry', () => {
    const edited = edit(sugarscape, [
      { kind: 'remove', path: 'agents.sugarCell.acts.growBack.description' },
    ]);
    expect(fileOf(edited)['replace']).not.toHaveProperty([
      'agents.sugarCell.acts.growBack',
      'description',
    ]);
  });

  it('takes away its own entry for an element the overlay added, with the lines into it', () => {
    const edited = edit(sugarscape, [
      { kind: 'removeAct', acts: 'agents.sugarCell.acts', act: 'grown' },
    ]);
    const added = fileOf(edited)['add'] as Plain;
    expect(Object.keys(added)).toEqual([
      'agents.sugarCell.acts.oneMore',
      'agents.sugarCell.acts.notMore',
    ]);
    expect(added['agents.sugarCell.acts.notMore']).not.toHaveProperty('targets');
  });

  it("takes a replaced element's override away, not the element", () => {
    const path = 'agents.sugarCell.acts.growBack';
    expect(open.origins.get(path)?.overrides).toEqual({ file: 'sugarscapeII1' });
    expect(
      refused(sugarscape, { kind: 'removeAct', acts: 'agents.sugarCell.acts', act: 'growBack' }),
    ).toBe(
      'growBack overrides Sugarscape II-1: Immediate growback. Remove the override to bring that back.',
    );
    const result = applyEdit(open, { kind: 'removeOverride', path });
    if (!result.ok) throw new Error(result.reason);
    expect(result.file).not.toHaveProperty('replace');
    expect(
      openModel({ ...sugarscape, text: result.text }).model.agents!['sugarCell']!.acts!['growBack'],
    ).toEqual(
      openModel({ text: sugarscape.bases![0] as string }).model.agents!['sugarCell']!.acts![
        'growBack'
      ],
    );
  });

  it('adds an act between two the overlay added, inside its entries', () => {
    const edited = edit(sugarscape, [
      {
        kind: 'addAct',
        acts: 'agents.sugarCell.acts',
        after: 'notMore',
        before: 'grown',
        act: {
          kind: 'evaluate',
          label: 'Not Less',
          function: 'max',
          inputs: [{ evaluate: 'notMore' }, { literal: 0 }],
        },
      },
    ]);
    expect(edited.added).toEqual(['agents.sugarCell.acts.notLess']);
    expect(actOf(edited, 'sugarCell', 'notMore')).toMatchObject({ targets: ['notLess'] });
    expect(actOf(edited, 'sugarCell', 'notLess')).toMatchObject({
      selected: 'growBack',
      targets: ['grown'],
    });
    const added = fileOf(edited)['add'] as Plain;
    expect(Object.keys(added['agents.sugarCell.acts.notLess'] as Plain)).toEqual([
      'kind',
      'label',
      'selected',
      'function',
      'inputs',
      'targets',
    ]);
  });

  it("orders the rules of the base's agent by the agent's rule order", () => {
    const acts = agentOf(open, 'sugarAgent').acts!;
    const roots = Object.keys(acts).filter((id) =>
      ['rule', 'schedule', 'initialize', 'build', 'diffuse'].includes(acts[id]!.kind),
    );
    const rules = roots.filter((id) => acts[id]!.kind === 'rule');
    const order = [...roots.filter((id) => !rules.includes(id)), ...[...rules].reverse()];
    const edited = edit(sugarscape, [{ kind: 'orderRootActs', agent: 'agents.sugarAgent', order }]);
    expect(agentOf(edited, 'sugarAgent').execution).toMatchObject({
      order: 'agent',
      rules: [...rules].reverse(),
    });
    expect(fileOf(edited)['add']).toHaveProperty(['agents.sugarAgent.execution.rules']);
    expect(
      refused(sugarscape, { kind: 'orderRootActs', agent: 'agents.sugarAgent', order: rules }),
    ).toMatch(/lists each root act/);
  });

  it('says why it cannot make an edit', () => {
    expect(refused(sugarscape, { kind: 'set', path: 'id', value: 'other' })).toMatch(
      /keeps its ID/,
    );
    expect(
      refused(sugarscape, {
        kind: 'set',
        path: 'agents.sugarCell.acts.nothing',
        value: { kind: 'rule' },
      }),
    ).toMatch(/add an element/);
  });

  it('makes an edit that leaves the model invalid: a draft may be in any state', () => {
    const result = applyEdit(openModel(sugarscape), {
      kind: 'set',
      path: 'agents.sugarCell.acts.growBack.kind',
      value: 7,
    });
    expect(result.ok).toBe(true);
  });
});

describe('Sugarscape II-7, whose overrides are of fields', () => {
  const files: ModelFiles = {
    text: text('brookings/sugarscape/SugarscapeII7.mscape.json'),
    bases: ['SugarscapeII2', 'SugarscapeII1'].map((id) =>
      text(`brookings/sugarscape/${id}.mscape.json`),
    ),
  };
  const open = openModel(files);
  const growBack = 'agents.sugarCell.acts.growBack';

  it('edits the fields it overrides, and not the others', () => {
    expect(overrideAt(open, `${growBack}.targets`)).toBe(`${growBack}.targets`);
    expect(overrideAt(open, growBack)).toBeUndefined();
    expect(lockOf(open, `${growBack}.space`)).toEqual({ file: 'sugarscapeII2', type: 'sugarCell' });
    expect(lockOf(open, `${growBack}.targets`)).toBeUndefined();
  });

  it('takes away the overrides within an element', () => {
    const result = applyEdit(open, { kind: 'removeOverride', path: growBack });
    if (!result.ok) throw new Error(result.reason);
    expect(
      Object.keys((result.file['replace'] as Plain | undefined) ?? {}).filter((path) =>
        path.startsWith(growBack),
      ),
    ).toEqual([]);
  });
});

describe("Civil Violence I's person type", () => {
  const open = openModel(civilViolence);

  it('keeps the abstract type, marked, for editing', () => {
    expect(open.model.agents!['person']).toMatchObject({ kind: 'agent', abstract: true });
    expect(resolveModel(JSON.parse(civilViolence.text))).not.toHaveProperty(['agents', 'person']);
  });

  it('says that an inherited act is defined in the parent type, and which types it reaches', () => {
    expect(open.origins.get('agents.cop.acts.stepGo')).toEqual({
      file: 'civilViolenceI',
      keys: ['agents', 'person', 'acts', 'stepGo'],
      defined: 'agents.person.acts.stepGo',
      inheritedFrom: 'person',
      reaches: ['citizen', 'cop'],
    });
    expect(open.origins.get('agents.person.acts.walk')).toMatchObject({
      reaches: ['cop'],
      replacedIn: ['citizen'],
    });
    expect(open.origins.get('agents.citizen.acts.walk')?.overrides).toEqual({
      file: 'civilViolenceI',
      type: 'person',
    });
    expect(lockOf(open, 'agents.cop.acts.stepGo.label')).toEqual({
      file: 'civilViolenceI',
      type: 'person',
    });
    expect(open.origins.get('agents.citizen.acts.walk')?.keys).toEqual([
      'agents',
      'citizen',
      'acts',
      'walk',
    ]);
    expect(open.origins.get('agents.cop.attributes.rank')?.inheritedFrom).toBeUndefined();
  });

  it('edits an act in the type that defines it, for every type that has it', () => {
    expect(
      refused(civilViolence, { kind: 'set', path: 'agents.cop.acts.stepGo.label', value: 'Step' }),
    ).toBe('stepGo comes from Person. Override it to change it here.');
    const edited = edit(civilViolence, [
      { kind: 'set', path: 'agents.person.acts.stepGo.label', value: 'Step' },
    ]);
    expect(actOf(edited, 'cop', 'stepGo')!.label).toBe('Step');
    expect(actOf(edited, 'citizen', 'stepGo')!.label).toBe('Step');
    expect(diff(civilViolence.text, edited.text)).toEqual(['+"label": "Step",']);
  });

  it('overrides an inherited act in one type, and removes the override', () => {
    const edited = edit(civilViolence, [
      { kind: 'override', path: 'agents.cop.acts.stepGo.label' },
      { kind: 'set', path: 'agents.cop.acts.stepGo.label', value: 'Step' },
    ]);
    expect(actOf(edited, 'cop', 'stepGo')!.label).toBe('Step');
    expect(actOf(edited, 'citizen', 'stepGo')!.label).toBeUndefined();
    const cop = (fileOf(edited)['agents'] as Plain)['cop'] as { acts: Plain };
    expect(Object.keys(cop.acts).at(-1)).toBe('stepGo');
    // In the flat model it keeps its place, and what led to it leads to it still.
    expect(Object.keys(agentOf(edited, 'cop').acts!)).toEqual(
      Object.keys(agentOf(open, 'cop').acts!),
    );
    expect(edited.origins.get('agents.cop.acts.stepGo')?.overrides).toEqual({
      file: 'civilViolenceI',
      type: 'person',
    });
    expect(edited.origins.get('agents.person.acts.stepGo')).toMatchObject({
      reaches: ['citizen'],
      replacedIn: ['cop'],
    });
    const back = edit({ text: edited.text }, [
      { kind: 'removeOverride', path: 'agents.cop.acts.stepGo' },
    ]);
    expect(back.text).toBe(civilViolence.text);
    expect(
      refused(civilViolence, { kind: 'override', path: 'agents.cop.execution.rules' }),
    ).toMatch(/is defined here/);
  });

  it("adds an element to a type's own record, with an ID no type that has the record uses", () => {
    const edited = edit(civilViolence, [
      { kind: 'add', parent: 'agents.cop.acts', element: { kind: 'rule', label: 'Walk' } },
    ]);
    expect(edited.added).toEqual(['agents.cop.acts.walk2']);
    const cop = (fileOf(edited)['agents'] as Plain)['cop'] as { acts: Plain };
    expect(Object.keys(cop.acts).at(-1)).toBe('walk2');
  });

  it('adds an act after an inherited one only once it is overridden', () => {
    const step: Edit = {
      kind: 'addAct',
      acts: 'agents.cop.acts',
      after: 'stepGo',
      act: { kind: 'leave', label: 'Step Off' },
    };
    expect(refused(civilViolence, step)).toMatch(/comes from Person/);
    const edited = edit(civilViolence, [
      { kind: 'override', path: 'agents.cop.acts.stepGo' },
      step,
    ]);
    expect(actOf(edited, 'cop', 'stepOff')).toMatchObject({ selected: 'walk' });
    expect(actOf(edited, 'citizen', 'stepOff')).toBeUndefined();
  });

  it("draws a line from a type's own act to an inherited one, not from an inherited one", () => {
    expect(
      refused(civilViolence, {
        kind: 'connect',
        acts: 'agents.cop.acts',
        from: 'stepGo',
        to: 'setRank',
      }),
    ).toMatch(/comes from Person/);
    const result = applyEdit(open, {
      kind: 'connect',
      acts: 'agents.cop.acts',
      from: 'setRank',
      to: 'stepGo',
    });
    expect(result.ok).toBe(true);
  });

  it("orders a type's rules by its own rule order when it inherits some", () => {
    const rules = agentOf(open, 'cop').execution!.rules!;
    const acts = agentOf(open, 'cop').acts!;
    const roots = Object.keys(acts).filter(
      (id) => acts[id]!.kind !== 'rule' && acts[id]!.kind === 'initialize',
    );
    const edited = edit(civilViolence, [
      { kind: 'orderRootActs', agent: 'agents.cop', order: [...roots, ...[...rules].reverse()] },
    ]);
    expect(agentOf(edited, 'cop').execution!.rules).toEqual([...rules].reverse());
  });

  it('removes an act, and the lines into it, in the type that defines it', () => {
    expect(
      refused(civilViolence, { kind: 'removeAct', acts: 'agents.cop.acts', act: 'stepGo' }),
    ).toMatch(/not removed/);
    const edited = edit(civilViolence, [
      { kind: 'removeAct', acts: 'agents.person.acts', act: 'stepGo' },
    ]);
    for (const type of ['cop', 'citizen']) {
      expect(actOf(edited, type, 'stepGo')).toBeUndefined();
      expect(actOf(edited, type, 'stepSiteNeighbor')).not.toHaveProperty('targets');
    }
  });
});

describe("Epidemic's Transmission rule", () => {
  const acts = 'agents.individual.acts';
  const open = openModel(epidemic);

  it('changes only the lines of what changed', () => {
    const edited = edit(epidemic, [
      { kind: 'set', path: `${acts}.susceptible.label`, value: 'Vulnerable' },
    ]);
    expect(diff(epidemic.text, edited.text)).toEqual([
      '-"label": "Susceptible",',
      '+"label": "Vulnerable",',
    ]);
  });

  it('adds an act between two queries of a select, within the selection', () => {
    const edited = edit(epidemic, [
      {
        kind: 'addAct',
        acts,
        after: 'potentialExposureNeighbor',
        before: 'susceptible',
        act: {
          kind: 'query',
          label: 'Not Dead Here',
          function: 'different',
          inputs: [{ attribute: 'individual.status' }, { option: 'individual.status.dead' }],
        },
      },
    ]);
    expect(actOf(edited, 'individual', 'potentialExposureNeighbor')).toMatchObject({
      targets: ['notDeadHere'],
    });
    expect(actOf(edited, 'individual', 'notDeadHere')).toMatchObject({
      selected: 'potentialExposure',
      targets: ['susceptible'],
    });
  });

  it('joins two acts, and takes the line away again to the same text', () => {
    const joined = edit(epidemic, [
      { kind: 'connect', acts, from: 'potentialExposureNeighbor', to: 'transmissionDraw' },
    ]);
    expect(actOf(joined, 'individual', 'potentialExposureNeighbor')).toMatchObject({
      targets: ['susceptible', 'transmissionDraw'],
    });
    const apart = edit({ text: joined.text }, [
      { kind: 'disconnect', acts, from: 'potentialExposureNeighbor', to: 'transmissionDraw' },
    ]);
    expect(apart.text).toBe(epidemic.text);
  });

  it('does not make a loop', () => {
    expect(
      refused(epidemic, { kind: 'connect', acts, from: 'transmitted', to: 'potentialExposure' }),
    ).toMatch(/loop/);
    expect(
      refused(epidemic, { kind: 'connect', acts, from: 'transmitted', to: 'transmission' }),
    ).toMatch(/root act/);
  });

  it('removes an act and the lines into it', () => {
    // The acts after it no longer run, which the checker says.
    const edited = edit(
      epidemic,
      [{ kind: 'removeAct', acts, act: 'susceptible' }],
      ['transmissionDraw', 'transmitted', 'setStatusToExposedCopy'].map((id) => `${acts}.${id}`),
    );
    expect(actOf(edited, 'individual', 'susceptible')).toBeUndefined();
    expect(actOf(edited, 'individual', 'potentialExposureNeighbor')).not.toHaveProperty('targets');
  });

  it('puts the root acts in a new order, each with the acts after it', () => {
    const individual = agentOf(open, 'individual').acts!;
    const roots = Object.keys(individual).filter((id) =>
      ['rule', 'schedule', 'initialize', 'build', 'watch', 'derive', 'diffuse', 'perform'].includes(
        individual[id]!.kind,
      ),
    );
    const order = [...roots].reverse();
    const edited = edit(epidemic, [{ kind: 'orderRootActs', agent: 'agents.individual', order }]);
    const after = Object.keys(agentOf(edited, 'individual').acts!);
    expect(after.filter((id) => roots.includes(id))).toEqual(order);
    // The transmission rule's acts still follow it.
    expect(after.slice(after.indexOf('transmission'), after.indexOf('transmission') + 2)).toEqual([
      'transmission',
      'asymtomaticInfectious',
    ]);
  });

  it('says what refers to an element', () => {
    const references = referencesTo(open.model, `${acts}.transmissionDraw`).map((r) => r.from);
    expect(references).toContain(`${acts}.susceptible.targets[0]`);
    expect(references.some((from) => from.endsWith('.evaluate'))).toBe(true);
    const status = referencesTo(open.model, 'agents.individual.attributes.status');
    expect(status.length).toBeGreaterThan(5);
    expect(status.every((r) => r.to.startsWith('agents.individual.attributes.status'))).toBe(true);
  });
});

describe('an inherited act that names its type', () => {
  const files: ModelFiles = {
    text: JSON.stringify(
      upgradedModel({
        schemaVersion: 2,
        id: 'types',
        language: 'typescript',
        agents: {
          person: {
            kind: 'agent',
            abstract: true,
            attributes: { mood: { type: 'real' }, calm: { type: 'real' } },
            acts: {
              feel: { kind: 'rule', targets: ['settle'] },
              settle: {
                kind: 'set',
                selected: 'feel',
                attribute: 'person.mood',
                parameter: { literal: 1 },
              },
            },
          },
          citizen: { kind: 'agent', extends: 'person' },
        },
      }),
    ),
  };

  it("is overridden in the type's terms", () => {
    const edited = edit(files, [{ kind: 'override', path: 'agents.citizen.acts.settle' }]);
    const citizen = (fileOf(edited)['agents'] as Plain)['citizen'] as { acts: Plain };
    expect(citizen.acts['settle']).toMatchObject({ attribute: 'citizen.mood' });
  });
});

describe('an attribute of a suite with methods', () => {
  const add = (label: string, hasMethods: boolean) =>
    applyEdit(
      openModel(epidemic),
      {
        kind: 'add',
        parent: 'agents.individual.attributes',
        element: { type: 'real', label },
      },
      { hasMethods },
    );

  it('is not given an ID a method’s agent has itself', () => {
    for (const label of ['Cell', 'Period', 'Id'])
      expect(add(label, true)).toEqual({
        ok: false,
        reason: expect.stringContaining('is a property a method'),
      });
    // Where the suite has no methods, or the ID is another, it is added.
    expect(add('Cell', false).ok).toBe(true);
    expect(add('Cellular', true).ok).toBe(true);
  });
});
