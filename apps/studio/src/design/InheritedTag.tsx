// SPDX-License-Identifier: EPL-2.0
import { CornerLeftUp } from 'lucide-react';
import type { ReactElement } from 'react';

/** Marks an element an agent type inherits, with the type it is defined in. */
export function InheritedTag({ type }: { readonly type: string }): ReactElement {
  return (
    <span
      className="flex max-w-[40%] min-w-0 shrink items-center gap-0.5 text-2xs text-faint"
      title={`Inherited from ${type}`}
    >
      <CornerLeftUp className="size-3 shrink-0" aria-hidden="true" />
      <span className="truncate">{type}</span>
    </span>
  );
}
