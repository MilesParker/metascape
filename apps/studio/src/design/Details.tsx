// SPDX-License-Identifier: EPL-2.0
//
// Details: the scape selected in Structure, and where it is changed. First
// the scape's aspects: a list's label (its plural label), its agent and kind;
// a space's label, cells, occupants, kind, dimensions, border, neighborhood.
// Then its agent's attributes (the root scape's are the parameters), each a
// name and a type, a state's options always under it. Definitions only: no
// values or defaults. Nothing opens or moves when something is selected.
import type { Agent, Attribute, Edit, Scape, Space } from '@metascape/spec';
import { Plus, X } from 'lucide-react';
import { Fragment, useContext, useRef, type ReactElement } from 'react';
import { cn } from '../lib/cn';
import { Menu, MenuContent, MenuItem, MenuTrigger } from '../ui/primitives';
import { attempt, spotOf, TextField, textEdit, useEditor } from './edit-ui';
import { markText } from './editor';
import { GoToContext, LevelTag } from './LevelTag';
import {
  agentKey,
  attrKey,
  type AttributeInfo,
  type ElementKey,
  type ModelOutline,
} from './outline';
import {
  AddButton,
  Choose,
  FIELD_GRID,
  FIELD_NAME,
  FieldRow,
  LevelControl,
  VALUE,
} from './panel-ui';
import { agentPath, pathOfKey, placeOf } from './paths';
import type { ScapeRow, Scapes } from './scapes';
import { newAttribute, newSpace, RECORD_KINDS } from './new-element';

interface DetailsProps {
  readonly outline: ModelOutline;
  readonly scapes: Scapes;
  readonly row: ScapeRow;
  readonly selection: ElementKey | undefined;
  readonly related: ReadonlySet<ElementKey>;
  /** The rules that use the element selected, by root act: named under it, to go to. */
  readonly usedIn: readonly ElementKey[];
  readonly problems: ReadonlyMap<ElementKey, 'error' | 'warning'>;
  /** Selects an element within the scape shown. */
  readonly onSelect: (key: ElementKey) => void;
  /** Shows another scape, as Structure does. */
  readonly onPick: (key: ElementKey) => void;
  readonly onRemove: (key: ElementKey, element: Element) => void;
}

const join = (path: string, key: string) => (path === '' ? key : `${path}.${key}`);
const parentOf = (path: string): string => path.slice(0, Math.max(0, path.lastIndexOf('.')));

const TYPES = ['real', 'integer', 'boolean', 'symbol', 'state', 'vector2D'] as const;
/** How a type is named in the type menu. */
const TYPE_LABELS: Readonly<Record<string, string>> = { vector2D: '2D vector' };
const NUMERIC = new Set(['real', 'integer']);
const NEIGHBORHOODS = ['moore', 'vonNeumann', 'euclidean'] as const;

/** Makes edits, a refusal shown at the element. */
function useRun(): (element: Element, ...edits: (Edit | undefined)[]) => void {
  const editor = useEditor();
  return (element, ...edits) => {
    const steps = edits.filter((edit): edit is Edit => edit !== undefined);
    if (steps.length > 0) attempt(editor, spotOf(element), ...steps);
  };
}

/** An attribute of a new type, keeping what still fits. */
function retyped(decl: Attribute, type: string): Record<string, unknown> {
  const { label, description, pluralLabel, units, gatherData, derived, extensions } = decl;
  const kept = Object.fromEntries(
    Object.entries({
      label,
      pluralLabel,
      description,
      units,
      gatherData,
      derived,
      extensions,
    }).filter(([, value]) => value !== undefined),
  );
  if (type === 'state' || type === 'vector2D')
    return { ...newAttribute(type, label ?? ''), ...kept, type };
  const next: Record<string, unknown> = { type, ...kept };
  if (decl.type !== 'state' && NUMERIC.has(decl.type) && NUMERIC.has(type)) {
    for (const field of ['default', 'min', 'max', 'size', 'itemLabels'] as const)
      if (decl[field] !== undefined) next[field] = decl[field];
  }
  return next;
}

/** What an agent type or an overlay's model extends, as a link to it. */
function Extends({ agent }: { readonly agent: string }): ReactElement | null {
  const editor = useEditor();
  const goTo = useContext(GoToContext);
  const where = editor?.extendsOf(agent);
  if (!where) return null;
  return (
    <div className={FIELD_GRID}>
      <span className={cn(FIELD_NAME, 'text-muted')}>Extends</span>
      <button
        type="button"
        className="h-6 min-w-0 truncate text-left text-small text-fg hover:underline"
        title={where.title ?? where.label}
        onClick={() => goTo?.(where)}
      >
        {where.label}
      </button>
    </div>
  );
}

/** A text field of an element (`label`, `pluralLabel`), emptied to take it away. */
function NameField({
  label,
  path,
  field,
  value,
  had,
}: {
  readonly label: string;
  readonly path: string;
  readonly field: string;
  readonly value: string;
  readonly had: boolean;
}): ReactElement {
  const run = useRun();
  return (
    <FieldRow label={label} field={join(path, field)}>
      <TextField
        label={label}
        className={VALUE}
        value={value}
        onCommit={(text, element) => run(element, textEdit(path, field, text, had))}
      />
    </FieldRow>
  );
}

function RootAspects({ outline }: { readonly outline: ModelOutline }): ReactElement {
  const model = outline.model;
  return (
    <>
      <NameField
        label="Label"
        path=""
        field="label"
        value={model.label ?? model.id}
        had={model.label !== undefined}
      />
      <Extends agent="" />
    </>
  );
}

function ListAspects({
  outline,
  agent,
}: {
  readonly outline: ModelOutline;
  readonly agent: string;
}): ReactElement {
  const editor = useEditor();
  const decl = outline.agents.get(agent)!.decl as Agent | Scape;
  const path = agentPath(agent);
  const label = outline.agents.get(agent)!.label;
  const abstract = decl.kind === 'agent' && decl.abstract === true;
  /** The list becomes a grid of its agent, named as the list was. */
  const toGrid = (element: Element) => {
    const holder = agentPath(parentOf(agent));
    const space = { ...newSpace('grid', decl.pluralLabel ?? label), cells: agent };
    attempt(editor, spotOf(element), {
      kind: 'add',
      parent: join(holder, 'spaces'),
      element: space,
    });
  };
  return (
    <>
      {!abstract && (
        <NameField
          label="Label"
          path={path}
          field="pluralLabel"
          value={decl.pluralLabel ?? label}
          had={decl.pluralLabel !== undefined}
        />
      )}
      <NameField
        label={abstract ? 'Label' : 'Agent'}
        path={path}
        field="label"
        value={label}
        had={decl.label !== undefined}
      />
      {!abstract && (
        // A new space is the scape's own, whatever level the agent type is from.
        <div className={FIELD_GRID}>
          <span className={cn(FIELD_NAME, 'text-muted')}>Kind</span>
          <Choose
            label="Kind"
            value="list"
            options={[
              { value: 'list', label: 'list' },
              { value: 'grid', label: 'grid' },
            ]}
            onChange={(kind, element) => kind === 'grid' && toGrid(element)}
          />
        </div>
      )}
      <Extends agent={agent} />
    </>
  );
}

/** A label of a scape's agent type, plural where it is a scape's name. */
function scapeLabel(outline: ModelOutline, agent: string): string {
  const info = outline.agents.get(agent);
  if (!info) return agent;
  return ('pluralLabel' in info.decl ? info.decl.pluralLabel : undefined) ?? info.label;
}

/** The cell agent of a grid or a sized network: its label, or the agent types it could be. */
function Cells({
  outline,
  scapes,
  path,
  spacePath,
  space,
}: {
  readonly outline: ModelOutline;
  readonly scapes: Scapes;
  readonly path: string;
  readonly spacePath: string;
  readonly space: Space;
}): ReactElement {
  const editor = useEditor();
  const run = useRun();
  const cells = 'cells' in space ? space.cells : undefined;
  const occupants = 'occupants' in space ? (space.occupants ?? []) : [];
  const cellAgent = cells === undefined ? undefined : outline.agents.get(cells);
  if (cells !== undefined && cellAgent) {
    const labelPath = join(agentPath(cells), 'label');
    return (
      <div className="flex items-center gap-1">
        <TextField
          label="Cells"
          className={VALUE}
          value={cellAgent.label}
          disabled={editor?.locked(labelPath) === true}
          onCommit={(text, element) =>
            run(
              element,
              textEdit(agentPath(cells), 'label', text, cellAgent.decl.label !== undefined),
            )
          }
        />
        <button
          type="button"
          aria-label="Plain cells"
          title="Plain cells"
          className="grid size-5 shrink-0 place-items-center rounded text-faint hover:text-fg"
          onClick={(event) => run(event.currentTarget, { kind: 'remove', path: `${path}.cells` })}
        >
          <X className="size-3" />
        </button>
      </div>
    );
  }
  const candidates = scapes
    .candidatesFor(spacePath)
    .filter((agent) => !occupants.includes(agent) && !scapes.cellsOf.has(agent));
  return (
    <Choose
      label="Cells"
      value=""
      options={candidates.map((agent) => ({
        value: agent,
        label: outline.agents.get(agent)?.label ?? agent,
      }))}
      onChange={(agent, element) =>
        run(element, { kind: 'set', path: `${path}.cells`, value: agent })
      }
    />
  );
}

/** The agent and scape types that stand on a space, each a link to its scape. */
function Occupants({
  outline,
  scapes,
  path,
  spacePath,
  space,
  onPick,
}: {
  readonly outline: ModelOutline;
  readonly scapes: Scapes;
  readonly path: string;
  readonly spacePath: string;
  readonly space: Space;
  readonly onPick: (key: ElementKey) => void;
}): ReactElement {
  const run = useRun();
  const adder = useRef<HTMLButtonElement>(null);
  const occupants = 'occupants' in space ? (space.occupants ?? []) : [];
  const cells = 'cells' in space ? space.cells : undefined;
  const set = (next: string[], element: Element) =>
    run(
      element,
      next.length === 0
        ? { kind: 'remove', path: `${path}.occupants` }
        : { kind: 'set', path: `${path}.occupants`, value: next },
    );
  const candidates = scapes
    .candidatesFor(spacePath)
    .filter((agent) => !occupants.includes(agent) && agent !== cells && !scapes.cellsOf.has(agent));
  return (
    <div className="flex min-h-6 flex-wrap items-center gap-1 rounded border border-line bg-surface px-1 py-0.5">
      {occupants.map((agent) => (
        <span
          key={agent}
          className="group/token flex h-5 items-center gap-0.5 rounded bg-line/70 pr-0.5 pl-1.5 text-small"
        >
          <button type="button" className="hover:underline" onClick={() => onPick(agentKey(agent))}>
            {scapeLabel(outline, agent)}
          </button>
          <button
            type="button"
            aria-label={`Remove ${scapeLabel(outline, agent)}`}
            className="grid size-4 place-items-center rounded text-faint opacity-0 group-hover/token:opacity-100 hover:text-fg focus-visible:opacity-100"
            onClick={(event) =>
              set(
                occupants.filter((other) => other !== agent),
                event.currentTarget,
              )
            }
          >
            <X className="size-3" />
          </button>
        </span>
      ))}
      {candidates.length > 0 && (
        <Menu>
          <MenuTrigger asChild>
            <button
              ref={adder}
              type="button"
              aria-label="Add an occupant"
              title="Add an occupant"
              className="grid size-5 place-items-center rounded text-faint hover:text-fg"
            >
              <Plus className="size-3.5" />
            </button>
          </MenuTrigger>
          <MenuContent align="start">
            {candidates.map((agent) => (
              <MenuItem
                key={agent}
                onSelect={() => {
                  if (adder.current) set([...occupants, agent], adder.current);
                }}
              >
                {scapeLabel(outline, agent)}
              </MenuItem>
            ))}
          </MenuContent>
        </Menu>
      )}
    </div>
  );
}

/** A checkbox of a space: set when checked, taken away when not. */
function Flag({
  path,
  field,
  label,
  checked,
}: {
  readonly path: string;
  readonly field: string;
  readonly label: string;
  readonly checked: boolean;
}): ReactElement {
  const run = useRun();
  return (
    <FieldRow label="" field={`${path}.${field}`}>
      <label className="flex h-6 items-center gap-1.5 text-small">
        <input
          type="checkbox"
          checked={checked}
          onChange={(event) =>
            run(
              event.currentTarget,
              event.currentTarget.checked
                ? { kind: 'set', path: `${path}.${field}`, value: true }
                : { kind: 'remove', path: `${path}.${field}` },
            )
          }
        />
        {label}
      </label>
    </FieldRow>
  );
}

/** The labels of a space's size attributes, as one field. */
function SizeNames({
  path,
  space,
  ids,
  label,
}: {
  readonly path: string;
  readonly space: Space;
  readonly ids: readonly string[];
  readonly label: string;
}): ReactElement {
  const run = useRun();
  return (
    <div className="flex items-center gap-1">
      {ids.map((id, i) => {
        const attribute = space.attributes?.[id];
        return (
          <Fragment key={i}>
            {i > 0 && <span className="text-small text-faint">×</span>}
            <TextField
              label={ids.length > 1 ? `${label} ${i + 1}` : label}
              className={VALUE}
              value={attribute?.label ?? id}
              onCommit={(text, element) =>
                run(
                  element,
                  textEdit(
                    `${path}.attributes.${id}`,
                    'label',
                    text,
                    attribute?.label !== undefined,
                  ),
                )
              }
            />
          </Fragment>
        );
      })}
    </div>
  );
}

function SpaceAspects({
  outline,
  scapes,
  spacePath,
  onPick,
}: {
  readonly outline: ModelOutline;
  readonly scapes: Scapes;
  readonly spacePath: string;
  readonly onPick: (key: ElementKey) => void;
}): ReactElement {
  const run = useRun();
  const space = outline.spaces.get(spacePath)!.decl;
  const path = pathOfKey(outline, `space:${spacePath}`)!;
  const cells = 'cells' in space ? space.cells : undefined;
  const hasCells = space.kind === 'grid' || (space.kind === 'network' && space.size !== undefined);

  const kindChange = (kind: string, element: Element) => {
    // A space with cells becomes their list: the space goes, its cell agent stays.
    if (kind === 'list') {
      run(element, { kind: 'remove', path });
      return;
    }
    const { label, description, attributes: own } = space;
    const occupants = 'occupants' in space ? space.occupants : undefined;
    // Only grids and networks have cells.
    const keptCells = kind !== 'continuous' ? cells : undefined;
    const base = Object.fromEntries(
      Object.entries({ label, description, cells: keptCells, occupants, attributes: own }).filter(
        ([, v]) => v !== undefined,
      ),
    );
    const dimensions =
      'dimensions' in space && space.dimensions.length > 0
        ? space.dimensions
        : Object.keys(space.attributes ?? {}).slice(0, 2);
    const value =
      kind === 'network'
        ? { kind, ...base }
        : {
            kind,
            ...base,
            ...(kind === 'grid' && { neighborhood: 'moore' }),
            dimensions,
            ...('borderRule' in space &&
              space.borderRule !== undefined && { borderRule: space.borderRule }),
          };
    run(element, { kind: 'set', path, value });
  };

  const kinds = ['grid', 'continuous', 'network', ...(cells !== undefined ? ['list'] : [])];
  return (
    <>
      <NameField
        label="Label"
        path={path}
        field="label"
        value={outline.spaces.get(spacePath)!.label}
        had={space.label !== undefined}
      />
      {hasCells && (
        <FieldRow label="Cells" field={`${path}.cells`}>
          <Cells
            outline={outline}
            scapes={scapes}
            path={path}
            spacePath={spacePath}
            space={space}
          />
        </FieldRow>
      )}
      {space.kind !== 'geography' && (
        <FieldRow
          label={space.kind === 'network' && space.size === undefined ? 'Nodes' : 'Occupants'}
          field={`${path}.occupants`}
        >
          <Occupants
            outline={outline}
            scapes={scapes}
            path={path}
            spacePath={spacePath}
            space={space}
            onPick={onPick}
          />
        </FieldRow>
      )}
      <FieldRow label="Kind" field={`${path}.kind`}>
        <Choose
          label="Kind"
          value={space.kind === 'geography' ? '' : space.kind}
          options={kinds.map((kind) => ({ value: kind, label: kind }))}
          onChange={kindChange}
        />
      </FieldRow>
      {(space.kind === 'grid' || space.kind === 'continuous') && (
        <>
          <FieldRow label="Dimensions" field={`${path}.dimensions`}>
            <SizeNames path={path} space={space} ids={space.dimensions} label="Dimension" />
          </FieldRow>
          <FieldRow label="Border" field={`${path}.borderRule`}>
            {typeof space.borderRule === 'object' ? (
              <span className="block truncate px-1.5 pt-[3px]">
                periodic while{' '}
                {space.attributes?.[space.borderRule.periodic]?.label ?? space.borderRule.periodic}
              </span>
            ) : (
              <Choose
                label="Border"
                value={space.borderRule ?? 'aperiodic'}
                options={[
                  { value: 'aperiodic', label: 'aperiodic' },
                  { value: 'periodic', label: 'periodic' },
                ]}
                onChange={(value, element) =>
                  run(element, { kind: 'set', path: `${path}.borderRule`, value })
                }
              />
            )}
          </FieldRow>
        </>
      )}
      {space.kind === 'grid' && (
        <FieldRow label="Neighborhood" field={`${path}.neighborhood`}>
          <Choose
            label="Neighborhood"
            value={space.neighborhood}
            options={NEIGHBORHOODS.map((value) => ({ value, label: value }))}
            onChange={(value, element) =>
              run(element, { kind: 'set', path: `${path}.neighborhood`, value })
            }
          />
        </FieldRow>
      )}
      {space.kind === 'network' && space.size !== undefined && (
        <FieldRow label="Size" field={`${path}.size`}>
          <SizeNames path={path} space={space} ids={[space.size]} label="Size" />
        </FieldRow>
      )}
      {hasCells && (
        <Flag
          path={path}
          field="multiOccupant"
          label="Multiple occupants"
          checked={'multiOccupant' in space && space.multiOccupant === true}
        />
      )}
      {space.kind === 'network' && (
        <>
          <Flag path={path} field="directed" label="Directed" checked={space.directed === true} />
          <Flag
            path={path}
            field="multipleLinks"
            label="Multiple links"
            checked={space.multipleLinks === true}
          />
        </>
      )}
    </>
  );
}

/** The rules that use the selected element, each a link to its graph. */
function UsedIn({ props }: { readonly props: DetailsProps }): ReactElement {
  const { usedIn, outline, onSelect } = props;
  return (
    <p className="mt-0.5 mb-1 text-small text-muted">
      {usedIn.length === 0 ? (
        'Used in no rule'
      ) : (
        <>
          Used in{' '}
          {usedIn.map((key, i) => (
            <Fragment key={key}>
              {i > 0 && ', '}
              <button
                type="button"
                className="text-fg hover:underline"
                onClick={(event) => {
                  event.stopPropagation();
                  onSelect(key);
                }}
              >
                {outline.labels.get(key) ?? key}
              </button>
            </Fragment>
          ))}
        </>
      )}
    </p>
  );
}

/** An attribute: its name and type, and a state's options under it. */
function AttributeRow({
  info,
  props,
}: {
  readonly info: AttributeInfo;
  readonly props: DetailsProps;
}): ReactElement {
  const editor = useEditor();
  const run = useRun();
  const { outline } = props;
  const key = attrKey(info.ref);
  const path = pathOfKey(outline, key)!;
  const decl = info.decl;
  const locked = editor === undefined || editor.locked(path);
  // Heading and velocity, built in for an agent in a continuous space: shown, never changed or removed.
  const builtIn = editor?.builtIn(path) === true;
  const mark = editor?.markOf(path);
  const selected = props.selection === key;
  const related = props.related.has(key);
  const severity = props.problems.get(key);
  const messages = editor?.problems.get(key) ?? [];
  const id = path.slice(path.lastIndexOf('.') + 1);
  const select = () => {
    if (!selected) props.onSelect(key);
  };
  return (
    <div
      data-key={key}
      className={cn(
        'group relative rounded-md py-0.5 pr-0.5 pl-2',
        selected ? 'bg-line' : 'hover:bg-line/40',
      )}
      onFocusCapture={select}
      onClick={select}
      title={[`${info.label} · ${id}`, mark && markText(mark), ...messages.map((p) => p.message)]
        .filter(Boolean)
        .join('\n')}
    >
      {related && (
        <span
          className="absolute top-1.5 bottom-1.5 left-0 w-0.5 rounded-full bg-fg"
          aria-hidden="true"
        />
      )}
      <div className="flex items-center gap-1.5">
        <fieldset disabled={locked} className="flex min-w-0 flex-1 items-center gap-1.5">
          <TextField
            label="Name"
            className={cn(VALUE, related && 'font-medium')}
            value={info.label}
            onCommit={(text, element) =>
              run(element, textEdit(path, 'label', text, decl.label !== undefined))
            }
          />
          {mark && <LevelTag mark={mark} active={selected} compact />}
          {builtIn && (
            <span
              className="shrink-0 text-small text-faint"
              title="Built in for an agent in a continuous space"
            >
              built in
            </span>
          )}
          <Choose
            label="Type"
            className="w-20 shrink-0"
            value={decl.type}
            options={TYPES.map((type) => ({ value: type, label: TYPE_LABELS[type] ?? type }))}
            onChange={(type, element) =>
              run(element, { kind: 'set', path, value: retyped(decl, type) })
            }
          />
        </fieldset>
        <span className="flex w-5 shrink-0 items-center justify-center">
          {selected && !builtIn ? (
            <LevelControl
              outline={outline}
              itemKey={key}
              label={info.label}
              onRemove={props.onRemove}
            />
          ) : severity !== undefined ? (
            <span
              className={cn(
                'size-1.5 rounded-full',
                severity === 'warning' ? 'bg-warn' : 'bg-danger',
              )}
              aria-label="Problems"
            />
          ) : null}
        </span>
      </div>
      {selected && <UsedIn props={props} />}
      {decl.type === 'state' && (
        <fieldset
          disabled={locked}
          className="mt-0.5 ml-2.5 border-l border-line pr-[106px] pl-1.5"
        >
          {Object.entries(decl.options).map(([option, value]) => (
            <div key={option} className="flex items-center gap-1" title={option}>
              <TextField
                label={`Option ${value.label ?? option}`}
                className={VALUE}
                value={value.label ?? option}
                onCommit={(text, element) =>
                  run(
                    element,
                    textEdit(`${path}.options.${option}`, 'label', text, value.label !== undefined),
                  )
                }
              />
              <button
                type="button"
                aria-label={`Remove ${value.label ?? option}`}
                className="grid size-5 shrink-0 place-items-center rounded text-faint opacity-0 group-hover:opacity-100 hover:text-fg focus-visible:opacity-100"
                onClick={(event) =>
                  run(event.currentTarget, { kind: 'remove', path: `${path}.options.${option}` })
                }
              >
                <X className="size-3" />
              </button>
            </div>
          ))}
          <button
            type="button"
            aria-label={`Add an option to ${info.label}`}
            className="grid h-5 w-6 place-items-center rounded text-faint opacity-0 group-hover:opacity-100 hover:text-fg focus-visible:opacity-100"
            onClick={(event) =>
              run(event.currentTarget, {
                kind: 'add',
                parent: `${path}.options`,
                element: { label: `Option ${Object.keys(decl.options).length + 1}` },
              })
            }
          >
            <Plus className="size-3" />
          </button>
        </fieldset>
      )}
    </div>
  );
}

export function Details(props: DetailsProps): ReactElement {
  const { outline, scapes, row, onSelect, onPick } = props;
  const editor = useEditor();
  const agent = row.agent;
  const attributes =
    agent === undefined
      ? []
      : [...outline.attributes.values()].filter(
          (info) => info.ownerKind !== 'space' && info.ownerPath === agent,
        );

  const add = (kind: string, label: string, element: Element): boolean => {
    if (agent === undefined) return false;
    const parent = join(agentPath(agent), 'attributes');
    const outcome = attempt(editor, spotOf(element), {
      kind: 'add',
      parent,
      element: newAttribute(kind, label),
    });
    if (outcome.ok && outcome.added) onSelect(placeOf(outcome.added).key);
    return outcome.ok;
  };

  return (
    <section aria-label="Details" className="flex h-full flex-col bg-bg">
      <header className="flex h-8 shrink-0 items-center gap-1 pr-2 pl-3">
        <h2 className="min-w-0 flex-1 font-semibold">Details</h2>
        {editor && agent !== undefined && (
          <AddButton
            key={row.key}
            label="Add an attribute"
            kinds={RECORD_KINDS['attributes'] ?? []}
            kindLabel={(type) => TYPE_LABELS[type] ?? type}
            onAdd={add}
          />
        )}
      </header>
      <div className="min-h-0 flex-1 overflow-auto px-3 pb-3 scrollbar-thin">
        <fieldset disabled={!editor} className="space-y-1.5">
          {row.key === outline.root.key ? (
            <RootAspects outline={outline} />
          ) : row.key.startsWith('agent:') ? (
            <ListAspects outline={outline} agent={row.key.slice(6)} />
          ) : row.key.startsWith('space:') ? (
            <SpaceAspects
              outline={outline}
              scapes={scapes}
              spacePath={row.key.slice(6)}
              onPick={onPick}
            />
          ) : (
            <NameField
              label="Label"
              path={pathOfKey(outline, row.key) ?? ''}
              field="label"
              value={row.label}
              had
            />
          )}
        </fieldset>
        {attributes.length > 0 && <div className="my-3 h-px bg-line" />}
        <div className="-mx-2 space-y-0.5">
          {attributes.map((info) => (
            <AttributeRow key={info.ref} info={info} props={props} />
          ))}
        </div>
      </div>
    </section>
  );
}
