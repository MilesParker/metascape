// SPDX-License-Identifier: EPL-2.0
//
// The checker of an mview against a model that uses it: that everything it
// names is in the model, and that its values fit.
import { actsOf } from '../metamodel/model-index';
import type { Attribute, Diagnostic, Model, Scape } from '../metamodel/types';
import { checkMeasurement, structure, type Report } from '../runspec/check';
import { agentAt, parameterAttribute } from '../runspec/measure';
import { parseMView } from './schema';
import { formulaMeasurements, isFormulaSeries, type MView } from './types';

/** Whether a value can be given to an attribute. */
function fits(attribute: Attribute, value: boolean | number | string | number[]): boolean {
  if (attribute.type !== 'state' && attribute.size !== undefined) {
    return (
      Array.isArray(value) &&
      value.length === attribute.size &&
      value.every((item) => fits({ ...attribute, size: undefined }, item))
    );
  }
  if (Array.isArray(value)) return false;
  switch (attribute.type) {
    case 'boolean':
      return typeof value === 'boolean';
    case 'integer':
      return typeof value === 'number' && Number.isInteger(value);
    case 'real':
      return typeof value === 'number';
    case 'state':
      return typeof value === 'string' && Object.hasOwn(attribute.options, value);
    default:
      return typeof value === 'string';
  }
}

/** The scape that holds a space named by `space` or `scape.space`, and the space's ID. */
function spaceAt(model: Model, ref: string): { scape: Model | Scape; id: string } | undefined {
  const dot = ref.lastIndexOf('.');
  const id = ref.slice(dot + 1);
  const scape = dot < 0 ? model : agentAt(model, ref.slice(0, dot));
  if (!scape || !('spaces' in scape) || !scape.spaces?.[id]) return undefined;
  return { scape, id };
}

/** The rule acts an agent type has (or the model's own, by its ID), by act ID. */
function rulesOf(model: Model, agent: string): Set<string> | undefined {
  const holder = agent === model.id ? model : agentAt(model, agent);
  if (!holder) return undefined;
  return new Set(
    actsOf(holder.acts)
      .filter(([, act]) => act.kind === 'rule' || act.kind === 'schedule' || act.kind === 'diffuse')
      .map(([actId]) => actId),
  );
}

/** Checks an mview against a model that uses it. */
export function checkMView(mview: MView, model: Model): Diagnostic[] {
  const structural = structure(() => parseMView(mview));
  if (structural) return structural.map((d) => ({ ...d, file: mview.id }));
  const diagnostics: Diagnostic[] = [];
  const report: Report = (path, severity, message) =>
    diagnostics.push({ path, severity, message: `${message} (in model \`${model.id}\`)` });

  for (const [viewId, view] of Object.entries(mview.views ?? {})) {
    const at = `views.${viewId}`;
    if (view.kind === 'chart') {
      view.series.forEach((m, i) => {
        if (!isFormulaSeries(m)) {
          checkMeasurement(model, m, `${at}.series[${i}]`, report, { chart: true });
          return;
        }
        formulaMeasurements(m.formula).forEach((leaf, j) =>
          checkMeasurement(model, leaf, `${at}.series[${i}].formula[${j}]`, report),
        );
      });
      continue;
    }
    if (view.kind === 'histogram') {
      const agent = agentAt(model, view.agent);
      const attribute = agent?.attributes?.[view.attribute];
      if (!agent) {
        report(`${at}.agent`, 'error', `The model has no agent \`${view.agent}\``);
      } else if (view.agent.includes('.')) {
        report(
          `${at}.agent`,
          'error',
          'Statistics are collected for agents of the root scape only',
        );
      } else if (!attribute) {
        report(
          `${at}.attribute`,
          'error',
          `\`${view.agent}\` has no attribute \`${view.attribute}\``,
        );
      } else if (attribute.type !== 'integer' && attribute.type !== 'real') {
        report(`${at}.attribute`, 'error', 'A histogram needs a numeric attribute');
      }
      if (!(view.max > view.min)) report(`${at}.max`, 'error', 'max must be greater than min');
      continue;
    }
    const space = spaceAt(model, view.space);
    if (!space) {
      report(`${at}.space`, 'error', `The model has no space \`${view.space}\``);
      continue;
    }
    const kind = space.scape.spaces![space.id]!.kind;
    if (view.occupantShape !== undefined && kind !== 'grid') {
      report(`${at}.occupantShape`, 'error', 'Only a lattice (a grid) has occupants');
    }
    if (view.style !== undefined) {
      const styles = (scape: Model | Scape): boolean =>
        Object.values(scape.agents ?? {}).some(
          (agent) =>
            view.style! in (agent.styles ?? {}) || (agent.kind === 'scape' && styles(agent)),
        );
      if (kind !== 'grid') {
        report(`${at}.style`, 'error', 'Only a lattice (a grid) is drawn with a style');
      } else if (!styles(model)) {
        report(`${at}.style`, 'error', `No agent of the model has a style \`${view.style}\``);
      }
    }
    if (view.agent !== undefined) {
      if (kind !== 'continuous') {
        report(`${at}.agent`, 'error', 'Only a continuous space is drawn by agent type');
      } else if (!space.scape.agents?.[view.agent]) {
        report(`${at}.agent`, 'error', `The model has no agent \`${view.agent}\` there`);
      }
    }
  }

  (mview.measures ?? []).forEach((m, i) => checkMeasurement(model, m, `measures[${i}]`, report));

  const start = mview.period?.start;
  if (typeof start === 'object') {
    const attribute = parameterAttribute(model, start.parameter);
    if (
      !attribute ||
      (attribute.type !== 'integer' && attribute.type !== 'real') ||
      attribute.size !== undefined
    ) {
      report(
        'period.start.parameter',
        'error',
        `\`${start.parameter}\` is not a numeric parameter of the model`,
      );
    }
  }

  for (const [explorationId, exploration] of Object.entries(mview.explorations ?? {})) {
    const at = `explorations.${explorationId}`;
    for (const [ref, value] of Object.entries(exploration.parameters ?? {})) {
      const attribute = parameterAttribute(model, ref);
      if (!attribute)
        report(`${at}.parameters.${ref}`, 'error', `There is no parameter \`${ref}\``);
      else if (!fits(attribute, value)) {
        report(
          `${at}.parameters.${ref}`,
          'error',
          `\`${String(value)}\` is not a value of \`${ref}\``,
        );
      }
    }
    (exploration.rules ?? []).forEach((change, i) => {
      const rules = rulesOf(model, change.agent);
      if (!rules) {
        report(`${at}.rules[${i}].agent`, 'error', `The model has no agent \`${change.agent}\``);
        return;
      }
      for (const field of ['enable', 'disable'] as const) {
        (change[field] ?? []).forEach((rule, j) => {
          if (!rules.has(rule)) {
            report(
              `${at}.rules[${i}].${field}[${j}]`,
              'error',
              `\`${change.agent}\` has no rule \`${rule}\``,
            );
          }
        });
      }
    });
  }

  for (const [agentPath, fields] of Object.entries(mview.fields ?? {})) {
    const agent = agentAt(model, agentPath);
    if (!agent) {
      report(`fields.${agentPath}`, 'error', `The model has no agent \`${agentPath}\``);
      continue;
    }
    for (const attribute of Object.keys(fields)) {
      if (!agent.attributes?.[attribute]) {
        report(
          `fields.${agentPath}.${attribute}`,
          'error',
          `\`${agentPath}\` has no attribute \`${attribute}\``,
        );
      }
    }
  }

  (mview.live ?? []).forEach((ref, i) => {
    if (!parameterAttribute(model, ref)) {
      report(`live[${i}]`, 'error', `There is no parameter \`${ref}\``);
    }
  });

  return diagnostics.map((d) => ({ ...d, file: mview.id }));
}
