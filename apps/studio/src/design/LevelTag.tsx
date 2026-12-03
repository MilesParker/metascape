// SPDX-License-Identifier: EPL-2.0
import { CornerLeftUp, Replace } from 'lucide-react';
import { createContext, useContext, type ReactElement } from 'react';
import { cn } from '../lib/cn';
import type { Mark, Where } from './editor';

/** Goes to where an element of a level below is defined: in this model, or in a base model's Design. */
export const GoToContext = createContext<((where: Where) => void) | undefined>(undefined);

/**
 * An element's level, where it is not the level designed's own: `↰ Person`
 * for one taken from below (locked), `⇄ Person` for one that overrides it. A
 * click on the selected element's goes to the element below; on another's,
 * it selects that element, as a click anywhere on it does.
 */
export function LevelTag({
  mark,
  active,
  compact = false,
}: {
  readonly mark: Mark;
  /** Whether its element is selected, so that a click goes below. */
  readonly active: boolean;
  /** The mark alone, without the level's name, which its tooltip gives. */
  readonly compact?: boolean;
}): ReactElement | null {
  const goTo = useContext(GoToContext);
  const where = mark.from ?? mark.overrides;
  if (!where) return null;
  const Icon = mark.from ? CornerLeftUp : Replace;
  const name = where.title ?? where.label;
  const title = mark.from
    ? `${mark.changed ? 'Changed here, from' : 'From'} ${name}`
    : `Overrides ${name}`;
  return (
    <span
      role={active ? 'link' : undefined}
      className={cn(
        'flex max-w-[40%] min-w-0 shrink items-center gap-0.5 rounded text-small',
        mark.from ? 'text-faint' : 'text-accent',
        active && 'cursor-pointer hover:text-fg hover:underline',
      )}
      title={title}
      onClick={(event) => {
        if (!active) return;
        event.stopPropagation();
        goTo?.(where);
      }}
    >
      <Icon className="size-3 shrink-0" aria-hidden="true" />
      {!compact && <span className="truncate">{where.label}</span>}
    </span>
  );
}
