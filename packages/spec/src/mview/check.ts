// SPDX-License-Identifier: EPL-2.0
//
// The checker of an mview against a model that uses it: that everything it
// names is in the model, and that its values fit.
import { withBuiltIns } from '../metamodel/built-ins';
import { actsOf } from '../metamodel/model-index';
import type { Attribute, Diagnostic, Model, Scape } from '../metamodel/types';
import { checkMeasurement, structure, type Report } from '../runspec/check';
import { agentAt, parameterAttribute } from '../runspec/measure';
import { parseMView } from './schema';
import {
  attributeFormulaType,
  attributesOf,
  FORMULA_FUNCTIONS,
  formulaMeaning,
  prototypeFormulaType,
  type FormulaType,
} from './formula';
import {
  formulaMeasurements,
  isFormulaSeries,
  type EachValue,
  type Formula,
  type MView,
} from './types';

/** A call of a function by a formula: its inputs fit, and what it gives. */
function callType(
  id: string,
  inputs: readonly (FormulaType | undefined)[],
  path: string,
  report: Report,
): FormulaType | undefined {
  const named = FORMULA_FUNCTIONS.get(id);
  if (!named) {
    report(
      `${path}.function`,
      'error',
      `A formula calls a function of the numeric operators, math or 2D vectors of the core library; \`${id}\` is not one`,
    );
    return undefined;
  }
  const fn = formulaMeaning(named, inputs);
  const prototypes = Object.entries(fn.inputs ?? {});
  const required = prototypes.filter(([, p]) => !p.optional).length;
  if (inputs.length < required || inputs.length > prototypes.length) {
    report(
      `${path}.inputs`,
      'error',
      `\`${id}\` takes ${prototypes.length} inputs; ${inputs.length} are given`,
    );
  }
  inputs.forEach((type, index) => {
    const prototype = prototypes[index]?.[1];
    if (!prototype || type === undefined) return;
    const expected = prototypeFormulaType(prototype.type);
    if (type !== expected) {
      report(
        `${path}.inputs[${index}]`,
        'error',
        `Input \`${prototypes[index]![0]}\` of \`${id}\` takes ${expected === 'vector2D' ? 'a 2D vector' : 'a number'}; this is ${type === 'vector2D' ? 'a 2D vector' : 'a number'}`,
      );
    }
  });
  return fn.output && prototypeFormulaType(fn.output.type);
}

/** What a value worked out on each agent is, reporting what is wrong with it. */
function eachType(
  value: EachValue,
  attributes: Record<string, Attribute>,
  agent: string,
  path: string,
  report: Report,
): FormulaType | undefined {
  if ('literal' in value) return 'number';
  if ('attribute' in value) {
    const attribute = attributes[value.attribute];
    if (!attribute) {
      report(`${path}.attribute`, 'error', `\`${agent}\` has no attribute \`${value.attribute}\``);
      return undefined;
    }
    const type = attributeFormulaType(attribute);
    if (!type) {
      report(`${path}.attribute`, 'error', `\`${value.attribute}\` is not a number or a 2D vector`);
    }
    return type;
  }
  const inputs = value.inputs.map((input, i) =>
    eachType(input, attributes, agent, `${path}.inputs[${i}]`, report),
  );
  return callType(value.function, inputs, path, report);
}

/** What a formula is, a number or a 2D vector, reporting what is wrong with its own parts. */
function formulaType(
  model: Model,
  formula: Formula,
  path: string,
  report: Report,
): FormulaType | undefined {
  const numbers = (parts: readonly Formula[], at: (i: number) => string): 'number' => {
    parts.forEach((part, i) => {
      if (formulaType(model, part, at(i), report) === 'vector2D') {
        report(at(i), 'error', 'This takes a number, and this part is a 2D vector');
      }
    });
    return 'number';
  };
  if ('measure' in formula || 'literal' in formula) return 'number';
  if ('ratio' in formula) return numbers(formula.ratio, (i) => `${path}.ratio[${i}]`);
  if ('product' in formula) return numbers(formula.product, (i) => `${path}.product[${i}]`);
  if ('sum' in formula) return numbers(formula.sum, (i) => `${path}.sum[${i}]`);
  if ('root' in formula) return numbers([formula.root], () => `${path}.root`);
  if ('scale' in formula) return numbers([formula.scale], () => `${path}.scale`);
  if ('function' in formula) {
    const inputs = formula.inputs.map((input, i) =>
      formulaType(model, input, `${path}.inputs[${i}]`, report),
    );
    return callType(formula.function, inputs, path, report);
  }
  const attributes = attributesOf(model, formula.agent);
  if (!attributes) {
    report(`${path}.agent`, 'error', `The model has no agent \`${formula.agent}\``);
    return undefined;
  }
  if (formula.agent.includes('.')) {
    report(`${path}.agent`, 'error', 'A mean is of the agents of the root scape only');
  }
  if (formula.where) {
    const subject = attributes[formula.where.attribute];
    if (!subject) {
      report(
        `${path}.where.attribute`,
        'error',
        `\`${formula.agent}\` has no attribute \`${formula.where.attribute}\``,
      );
    } else if (subject.type === 'state' && typeof formula.where.value === 'string') {
      if (!subject.options[formula.where.value]) {
        report(
          `${path}.where.value`,
          'error',
          `\`${formula.where.attribute}\` has no option \`${formula.where.value}\``,
        );
      }
    } else if (subject.type !== 'boolean' || typeof formula.where.value !== 'boolean') {
      report(`${path}.where`, 'error', 'The agents are chosen by a state or a boolean attribute');
    }
  }
  return eachType(formula.mean, attributes, formula.agent, `${path}.mean`, report);
}

/** Whether a value can be given to an attribute. */
function fits(attribute: Attribute, value: boolean | number | string | number[]): boolean {
  if (attribute.type !== 'state' && attribute.size !== undefined) {
    return (
      Array.isArray(value) &&
      value.length === attribute.size &&
      value.every((item) => fits({ ...attribute, size: undefined }, item))
    );
  }
  if (attribute.type === 'vector2D') {
    return Array.isArray(value) && value.length === 2 && value.every(Number.isFinite);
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
export function checkMView(mview: MView, given: Model): Diagnostic[] {
  const model = withBuiltIns(given);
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
          checkMeasurement(model, m, `${at}.series[${i}]`, report);
          return;
        }
        formulaMeasurements(m.formula).forEach((leaf, j) =>
          checkMeasurement(model, leaf, `${at}.series[${i}].formula[${j}]`, report),
        );
        const type = formulaType(model, m.formula, `${at}.series[${i}].formula`, report);
        if (type === 'vector2D') {
          report(
            `${at}.series[${i}].formula`,
            'error',
            'A chart shows a number, and this formula is a 2D vector: chart its magnitude, angle, x or y',
          );
        }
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
    const grid = space.scape.spaces![space.id]!;
    /**
     * The attribute of this ID on the lattice's occupants, reported where none has it, and where
     * any has one that `fits` does not take.
     */
    const occupantAttribute = (
      where: string,
      attributeId: string,
      fits: (attribute: Attribute) => boolean,
      unfit: string,
    ): void => {
      if (grid.kind !== 'grid') {
        report(where, 'error', 'Only a lattice (a grid) has occupants');
        return;
      }
      const held = (grid.occupants ?? []).flatMap((ref) => {
        const attribute = agentAt(model, ref)?.attributes?.[attributeId];
        return attribute ? [attribute] : [];
      });
      if (held.length === 0) {
        report(
          `${where}.attribute`,
          'error',
          `No occupant of \`${view.space}\` has an attribute \`${attributeId}\``,
        );
      } else if (!held.every(fits)) {
        report(`${where}.attribute`, 'error', unfit);
      }
    };
    if (view.occupantShift !== undefined) {
      const id = view.occupantShift.attribute;
      occupantAttribute(
        `${at}.occupantShift`,
        id,
        (attribute) =>
          (attribute.type === 'integer' || attribute.type === 'real') &&
          attribute.size === undefined,
        `\`${id}\` is not a number, so it cannot say how far an occupant is shifted`,
      );
    }
    if (view.occupantMark !== undefined) {
      const id = view.occupantMark.attribute;
      occupantAttribute(
        `${at}.occupantMark`,
        id,
        (attribute) => attribute.type === 'boolean' && attribute.size === undefined,
        `\`${id}\` is not true or false, so it cannot say when the mark is drawn`,
      );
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

  return diagnostics.map((d) => ({ ...d, file: mview.id }));
}
