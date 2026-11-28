// SPDX-License-Identifier: EPL-2.0
//
// An element's own fields, which nothing else shows, in the detail view: an
// attribute's type, default, bounds and options; a space's kind, dimensions,
// neighborhood and border; what an agent type or an overlay extends; every
// element's label and description. Acts have none: their block is where they
// are edited. What the level takes from below is shown as it runs and not
// edited; in an overlay, a field of the base's element is overridden alone
// from its row.
import type { Attribute, Edit, Space } from '@metascape/spec';
import { PenLine, Plus, Undo2, X } from 'lucide-react';
import { useContext, type ReactElement, type ReactNode } from 'react';
import { cn } from '../lib/cn';
import { attempt, refuse, spotOf, TextField, textEdit, useEditor, useRename } from './edit-ui';
import { GoToContext } from './LevelTag';
import type { ElementKey, ModelOutline } from './outline';
import { pathOfKey } from './paths';
import { newAttribute } from './structure';

export const INPUT =
  'h-6 w-full min-w-0 rounded border border-line bg-surface px-1.5 text-xs text-fg placeholder:text-faint focus:border-accent focus:outline-none disabled:border-dashed disabled:bg-transparent disabled:text-muted';
const ID_INPUT = `${INPUT} font-mono text-muted focus:text-fg`;

/** A field's row: its label, its value, and where it is overridden alone, the override's control. */
function Row({
  label,
  field,
  children,
}: {
  readonly label: string;
  /** The field's path in the model. */
  readonly field: string;
  readonly children: ReactNode;
}) {
  const editor = useEditor();
  const locked = editor?.locked(field) === true;
  const overridden = editor?.overridden(field) === true;
  // Only a base's field that is there is overridden alone; a type's are overridden with their element.
  const alone = locked && editor!.fromBase(field) && editor!.open.origins.has(field);
  const level = (kind: 'override' | 'removeOverride', element: Element) =>
    attempt(editor, spotOf(element), { kind, path: field });
  return (
    <div className="group/field grid grid-cols-[minmax(48px,72px)_minmax(0,1fr)_16px] items-start gap-1.5">
      <span className={cn('truncate pt-1 text-2xs', overridden ? 'text-accent' : 'text-faint')}>
        {label}
      </span>
      <fieldset disabled={locked} className="min-w-0 disabled:text-muted">
        {children}
      </fieldset>
      {(alone || overridden) && (
        <button
          type="button"
          aria-label={`${overridden ? 'Remove override of' : 'Override'} ${label}`}
          title={overridden ? 'Remove override' : 'Override'}
          className={cn(
            'mt-1 grid size-4 place-items-center rounded text-faint hover:text-fg',
            !overridden && 'opacity-0 group-hover/field:opacity-100 focus-visible:opacity-100',
          )}
          onClick={(event) =>
            level(overridden ? 'removeOverride' : 'override', event.currentTarget)
          }
        >
          {overridden ? <Undo2 className="size-3" /> : <PenLine className="size-3" />}
        </button>
      )}
    </div>
  );
}

function Choose<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  readonly label: string;
  readonly value: T | '';
  readonly options: readonly { value: T; label: string }[];
  readonly onChange: (value: T, element: Element) => void;
}): ReactElement {
  return (
    <select
      aria-label={label}
      className={INPUT}
      value={value}
      onChange={(event) => onChange(event.target.value as T, event.currentTarget)}
    >
      {value === '' && <option value="">—</option>}
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  );
}

const join = (path: string, key: string) => (path === '' ? key : `${path}.${key}`);
const isPlain = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function at(root: unknown, path: string): unknown {
  let value = root;
  for (const key of path === '' ? [] : path.split('.'))
    value = isPlain(value) ? value[key] : undefined;
  return value;
}

const TYPES = ['real', 'integer', 'boolean', 'symbol', 'state'] as const;
const NUMERIC = new Set(['real', 'integer']);

/** An attribute of a new type, keeping what still fits. */
function retyped(decl: Attribute, type: string): Record<string, unknown> {
  const { label, description, pluralLabel, units, gatherData, immutable, derived, extensions } =
    decl;
  const kept = Object.fromEntries(
    Object.entries({
      label,
      pluralLabel,
      description,
      units,
      gatherData,
      immutable,
      derived,
      extensions,
    }).filter(([, value]) => value !== undefined),
  );
  if (type === 'state') return { ...newAttribute(type, label ?? ''), ...kept, type };
  const next: Record<string, unknown> = { type, ...kept };
  if (decl.type !== 'state' && NUMERIC.has(decl.type) && NUMERIC.has(type)) {
    for (const field of ['default', 'min', 'max', 'size', 'itemLabels'] as const)
      if (decl[field] !== undefined) next[field] = decl[field];
  }
  return next;
}

function AttributeFields({ path, decl }: { readonly path: string; readonly decl: Attribute }) {
  const editor = useEditor();
  const run = (element: Element, ...edits: Edit[]) => attempt(editor, spotOf(element), ...edits);
  const number = (field: 'default' | 'min' | 'max', text: string, element: Element) => {
    const trimmed = text.trim();
    if (trimmed === '') {
      if (decl.type !== 'state' && decl[field] !== undefined)
        run(element, { kind: 'remove', path: `${path}.${field}` });
      return;
    }
    const value = Number(trimmed);
    if (!Number.isFinite(value) || (decl.type === 'integer' && !Number.isInteger(value))) {
      refuse(decl.type === 'integer' ? 'Not a whole number' : 'Not a number', spotOf(element));
      return;
    }
    run(element, { kind: 'set', path: `${path}.${field}`, value });
  };
  return (
    <>
      <Row label="Type" field={`${path}.type`}>
        <Choose
          label="Type"
          value={decl.type}
          options={TYPES.map((type) => ({ value: type, label: type }))}
          onChange={(type, element) =>
            run(element, { kind: 'set', path, value: retyped(decl, type) })
          }
        />
      </Row>
      {decl.type === 'state' ? (
        <>
          <Row label="Options" field={`${path}.options`}>
            <div className="space-y-1">
              {Object.entries(decl.options).map(([id, option]) => (
                <div key={id} className="flex items-center gap-1" title={id}>
                  <TextField
                    label={`Option ${option.label ?? id}`}
                    className={INPUT}
                    value={option.label ?? id}
                    onCommit={(text, element) => {
                      const change = textEdit(
                        `${path}.options.${id}`,
                        'label',
                        text,
                        option.label !== undefined,
                      );
                      if (change) run(element, change);
                    }}
                  />
                  <button
                    type="button"
                    aria-label={`Remove ${option.label ?? id}`}
                    className="grid size-5 shrink-0 place-items-center rounded text-faint hover:text-fg"
                    onClick={(event) =>
                      run(event.currentTarget, { kind: 'remove', path: `${path}.options.${id}` })
                    }
                  >
                    <X className="size-3" />
                  </button>
                </div>
              ))}
              <button
                type="button"
                aria-label="Add an option"
                className="grid size-5 place-items-center rounded text-faint hover:text-fg"
                onClick={(event) =>
                  run(event.currentTarget, {
                    kind: 'add',
                    parent: `${path}.options`,
                    element: { label: `Option ${Object.keys(decl.options).length + 1}` },
                  })
                }
              >
                <Plus className="size-3.5" />
              </button>
            </div>
          </Row>
          <Row label="Default" field={`${path}.defaultOption`}>
            <Choose
              label="Default"
              value={decl.defaultOption ?? Object.keys(decl.options)[0] ?? ''}
              options={Object.entries(decl.options).map(([id, option]) => ({
                value: id,
                label: option.label ?? id,
              }))}
              onChange={(id, element) =>
                run(element, { kind: 'set', path: `${path}.defaultOption`, value: id })
              }
            />
          </Row>
        </>
      ) : decl.type === 'boolean' ? (
        <Row label="Default" field={`${path}.default`}>
          <Choose
            label="Default"
            value={decl.default === undefined ? '' : (String(decl.default) as 'true' | 'false')}
            options={[
              { value: 'false', label: 'false' },
              { value: 'true', label: 'true' },
            ]}
            onChange={(value, element) =>
              run(element, { kind: 'set', path: `${path}.default`, value: value === 'true' })
            }
          />
        </Row>
      ) : Array.isArray(decl.default) ? (
        <Row label="Default" field={`${path}.default`}>
          <span className="truncate font-mono text-xs" title={JSON.stringify(decl.default)}>
            {JSON.stringify(decl.default)}
          </span>
        </Row>
      ) : decl.type === 'symbol' ? (
        <Row label="Default" field={`${path}.default`}>
          <TextField
            label="Default"
            className={INPUT}
            value={decl.default === undefined ? '' : String(decl.default)}
            onCommit={(text, element) =>
              run(element, { kind: 'set', path: `${path}.default`, value: text })
            }
          />
        </Row>
      ) : (
        <>
          {(['default', 'min', 'max'] as const).map((field) => (
            <Row
              key={field}
              label={field === 'default' ? 'Default' : field === 'min' ? 'Min' : 'Max'}
              field={`${path}.${field}`}
            >
              <TextField
                label={field}
                className={`${INPUT} font-mono`}
                value={decl[field] === undefined ? '' : String(decl[field])}
                onCommit={(text, element) => number(field, text, element)}
              />
            </Row>
          ))}
        </>
      )}
    </>
  );
}

const SPACE_KINDS = ['grid', 'continuous', 'network'] as const;
const NEIGHBORHOODS = ['moore', 'vonNeumann', 'euclidean'] as const;

function SpaceFields({ path, space }: { readonly path: string; readonly space: Space }) {
  const editor = useEditor();
  const run = (element: Element, ...edits: Edit[]) => attempt(editor, spotOf(element), ...edits);
  const attributes = Object.entries(space.attributes ?? {});
  const kindChange = (kind: (typeof SPACE_KINDS)[number], element: Element) => {
    const { label, description, attributes: own } = space;
    const base = Object.fromEntries(
      Object.entries({ label, description, attributes: own }).filter(([, v]) => v !== undefined),
    );
    const dimensions =
      'dimensions' in space && space.dimensions.length > 0
        ? space.dimensions
        : attributes.slice(0, 2).map(([id]) => id);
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
  return (
    <>
      <Row label="Kind" field={`${path}.kind`}>
        <Choose
          label="Kind"
          value={space.kind === 'geography' ? '' : space.kind}
          options={SPACE_KINDS.map((kind) => ({ value: kind, label: kind }))}
          onChange={kindChange}
        />
      </Row>
      {(space.kind === 'grid' || space.kind === 'continuous') && (
        <>
          <Row label="Dimensions" field={`${path}.dimensions`}>
            <div className="flex gap-1">
              {space.dimensions.map((dimension, i) => (
                <Choose
                  key={i}
                  label={`Dimension ${i + 1}`}
                  value={dimension}
                  options={attributes.map(([id, attribute]) => ({
                    value: id,
                    label: attribute.label ?? id,
                  }))}
                  onChange={(id, element) => {
                    const dimensions = [...space.dimensions];
                    dimensions[i] = id;
                    run(element, { kind: 'set', path: `${path}.dimensions`, value: dimensions });
                  }}
                />
              ))}
            </div>
          </Row>
          <Row label="Border" field={`${path}.borderRule`}>
            {typeof space.borderRule === 'object' ? (
              <span className="truncate text-xs">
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
          </Row>
        </>
      )}
      {space.kind === 'grid' && (
        <Row label="Neighborhood" field={`${path}.neighborhood`}>
          <Choose
            label="Neighborhood"
            value={space.neighborhood}
            options={NEIGHBORHOODS.map((value) => ({ value, label: value }))}
            onChange={(value, element) =>
              run(element, { kind: 'set', path: `${path}.neighborhood`, value })
            }
          />
        </Row>
      )}
    </>
  );
}

/** What an agent type or an overlay's model extends, as a link to it. */
function Extends({ agent }: { readonly agent: string }): ReactElement | null {
  const editor = useEditor();
  const goTo = useContext(GoToContext);
  const where = editor?.extendsOf(agent);
  if (!where) return null;
  return (
    <div className="grid grid-cols-[minmax(48px,72px)_minmax(0,1fr)_16px] items-start gap-1.5">
      <span className="truncate pt-1 text-2xs text-faint">Extends</span>
      <button
        type="button"
        className="h-6 min-w-0 truncate text-left text-xs text-fg hover:underline"
        title={where.title ?? where.label}
        onClick={() => goTo?.(where)}
      >
        {where.label}
      </button>
    </div>
  );
}

/** An element's own fields: in a box under its row, or as the head of the detail view. */
export function ItemSheet({
  itemKey,
  outline,
  boxed = false,
}: {
  readonly itemKey: ElementKey;
  readonly outline: ModelOutline;
  readonly boxed?: boolean;
}): ReactElement | null {
  const editor = useEditor();
  const rename = useRename(outline);
  if (!editor || itemKey.startsWith('act:')) return null;
  const path = pathOfKey(outline, itemKey);
  if (path === undefined) return null;
  const element = path === '' ? editor.model : at(editor.model, path);
  if (!isPlain(element)) return null;
  const text = (field: 'label' | 'description', value: string, target: Element) => {
    const change = textEdit(path, field, value, element[field] !== undefined);
    if (change) attempt(editor, spotOf(target), change);
  };
  return (
    <div
      data-sheet
      className={cn(
        'space-y-1.5',
        boxed && 'my-1 ml-5 rounded-md border border-line bg-surface p-2',
      )}
      onClick={(event) => event.stopPropagation()}
    >
      <Row label="Label" field={join(path, 'label')}>
        <TextField
          label="Label"
          className={INPUT}
          value={typeof element['label'] === 'string' ? element['label'] : ''}
          onCommit={(value, target) => text('label', value, target)}
        />
      </Row>
      <div className="grid grid-cols-[minmax(48px,72px)_minmax(0,1fr)_16px] items-start gap-1.5">
        <span className="truncate pt-1 text-2xs text-faint">ID</span>
        <span title={editor.renamable(path) ? undefined : 'Renamed where it is defined'}>
          <TextField
            label="ID"
            className={ID_INPUT}
            value={path === '' ? editor.open.id : path.slice(path.lastIndexOf('.') + 1)}
            disabled={!editor.renamable(path)}
            onCommit={(value, target) => rename(path, value, target)}
          />
        </span>
      </div>
      {itemKey.startsWith('agent:') && <Extends agent={itemKey.slice(6)} />}
      {itemKey.startsWith('attr:') && (
        <AttributeFields path={path} decl={element as unknown as Attribute} />
      )}
      {itemKey.startsWith('space:') && (
        <SpaceFields path={path} space={element as unknown as Space} />
      )}
      <Row label="Description" field={join(path, 'description')}>
        <TextField
          label="Description"
          multiline
          className={`${INPUT} h-auto py-1`}
          value={typeof element['description'] === 'string' ? element['description'] : ''}
          onCommit={(value, target) => text('description', value, target)}
        />
      </Row>
    </div>
  );
}
