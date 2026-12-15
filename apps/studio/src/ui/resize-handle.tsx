// SPDX-License-Identifier: EPL-2.0
import type { ReactElement } from 'react';
import { Separator } from 'react-resizable-panels';
import { cn } from '../lib/cn';

/**
 * A section of a page: a sheet with rounded corners on the ground. The gaps of
 * ground between sheets mark where one section ends, so lines inside a section
 * can stay hairlines.
 */
export const SHEET = 'overflow-hidden rounded-[10px] border border-line bg-bg';

/** The ground around the sheets of a page: the row they sit in. */
export const SHEETS = 'gap-2 px-2 pb-2';

/**
 * The gap between two sections that can be dragged to resize them: ground,
 * as wide as the gaps that cannot be dragged, with a line down its middle
 * while it is hovered or dragged.
 */
export function ResizeHandle({
  orientation,
}: {
  /** Which way the gap runs: vertical between columns, horizontal between rows. */
  readonly orientation: 'vertical' | 'horizontal';
}): ReactElement {
  return (
    <Separator
      className={cn(
        'group/gap relative z-10 grid place-items-center',
        orientation === 'vertical' ? 'w-2' : 'h-2',
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          'rounded-full bg-transparent transition-colors group-data-[separator=hover]/gap:bg-line-strong group-data-[separator=active]/gap:bg-accent group-data-[separator=focus]/gap:bg-accent',
          orientation === 'vertical' ? 'h-full w-0.5' : 'h-0.5 w-full',
        )}
      />
    </Separator>
  );
}
