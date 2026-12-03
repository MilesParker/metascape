// SPDX-License-Identifier: EPL-2.0
//
// The pieces Structure, Details and Acts share: a field's row in Details,
// a choice among values, the one control of a selected element, and the `+`
// that adds an element of a kind with a label.
import { PenLine, Plus, Undo2, X } from 'lucide-react';
import { useState, type ReactElement, type ReactNode } from 'react';
import { cn } from '../lib/cn';
import { Popover, PopoverContent, PopoverTrigger } from '../ui/primitives';
import { attempt, spotOf, TextField, useEditor } from './edit-ui';
import type { ElementKey, ModelOutline } from './outline';
import { pathOfKey } from './paths';

export const INPUT =
  'h-6 w-full min-w-0 rounded border border-line bg-surface px-1.5 text-xs text-fg placeholder:text-faint focus:border-accent focus:outline-none disabled:border-dashed disabled:bg-transparent disabled:text-muted';

/** The columns of a field's row: its name, its value, its override control. */
export const FIELD_GRID = 'grid grid-cols-[84px_minmax(0,1fr)_20px] items-start gap-1.5';

/** A field's row: its name, its value, and where it is overridden alone, the override's control. */
export function FieldRow({
  label,
  field,
  children,
}: {
  readonly label: string;
  /** The field's path in the model. */
  readonly field: string;
  readonly children: ReactNode;
}): ReactElement {
  const editor = useEditor();
  const locked = editor?.locked(field) === true;
  const overridden = editor?.overridden(field) === true;
  // Only a base's field that is there is overridden alone; a type's are overridden with their element.
  const alone = locked && editor!.fromBase(field) && editor!.open.origins.has(field);
  const level = (kind: 'override' | 'removeOverride', element: Element) =>
    attempt(editor, spotOf(element), { kind, path: field });
  return (
    <div className={cn('group/field', FIELD_GRID)}>
      <span className={cn('truncate pt-1 text-xs', overridden ? 'text-accent' : 'text-muted')}>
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

export function Choose<T extends string>({
  label,
  value,
  options,
  onChange,
  className,
}: {
  readonly label: string;
  readonly value: T | '';
  readonly options: readonly { value: T; label: string }[];
  readonly onChange: (value: T, element: Element) => void;
  readonly className?: string;
}): ReactElement {
  return (
    <select
      aria-label={label}
      className={className ?? INPUT}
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

/** The one control of a selected element: remove it, override it, or remove its override. */
export function LevelControl({
  outline,
  itemKey,
  label,
  onRemove,
}: {
  readonly outline: ModelOutline;
  readonly itemKey: ElementKey;
  readonly label: string;
  readonly onRemove: (key: ElementKey, element: Element) => void;
}): ReactElement | null {
  const editor = useEditor();
  const path = pathOfKey(outline, itemKey);
  if (!editor || path === undefined || itemKey === outline.root.key) return null;
  const button = (name: string, icon: ReactElement, run: (element: Element) => void) => (
    <button
      type="button"
      aria-label={`${name} ${label}`}
      title={name}
      className="grid size-5 shrink-0 place-items-center rounded text-faint hover:text-fg"
      onClick={(event) => {
        event.stopPropagation();
        run(event.currentTarget);
      }}
    >
      {icon}
    </button>
  );
  if (editor.overridden(path))
    return button('Remove override', <Undo2 className="size-3.5" />, (element) =>
      attempt(editor, spotOf(element), { kind: 'removeOverride', path }),
    );
  // Attributes, acts, styles, spaces and value layers are overridden whole.
  if (!itemKey.startsWith('agent:') && editor.locked(path))
    return button('Override', <PenLine className="size-3.5" />, (element) =>
      attempt(editor, spotOf(element), { kind: 'override', path }),
    );
  return button('Remove', <X className="size-3.5" />, (element) => onRemove(itemKey, element));
}

/**
 * `+`, which asks for a new element's kind and label; Enter adds it.
 * `onAdd` says whether it was added, which closes the box.
 */
export function AddButton({
  label,
  kinds,
  onAdd,
  className,
}: {
  /** What is added, for the button's name: `Add a scape`. */
  readonly label: string;
  readonly kinds: readonly string[];
  readonly onAdd: (kind: string, label: string, element: Element) => boolean;
  readonly className?: string;
}): ReactElement {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState(kinds[0] ?? '');
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={label}
          title={label}
          className={cn(
            'grid size-5 shrink-0 place-items-center rounded text-faint hover:text-fg',
            className,
          )}
        >
          <Plus className="size-3.5" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 p-2">
        <div className="flex items-center gap-1.5">
          {kinds.length > 1 && (
            <select
              aria-label="Kind"
              className={cn(INPUT, 'w-auto shrink-0 font-mono text-2xs')}
              value={kind}
              onChange={(event) => setKind(event.target.value)}
            >
              {kinds.map((k) => (
                <option key={k} value={k}>
                  {k}
                </option>
              ))}
            </select>
          )}
          <TextField
            label="Label"
            placeholder="Label"
            autoFocus
            className={INPUT}
            value=""
            onCommit={(text, element) => {
              if (text.trim() !== '' && onAdd(kind, text.trim(), element)) setOpen(false);
            }}
          />
        </div>
      </PopoverContent>
    </Popover>
  );
}
