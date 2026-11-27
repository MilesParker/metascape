// SPDX-License-Identifier: EPL-2.0
import { useState, type ReactElement } from 'react';
import { cn } from '../lib/cn';
import { useCommands } from '../lib/commands';
import { toast } from '../shell/toast';
import { Button } from '../ui/button';
import { Menu, MenuContent, MenuItem, MenuLabel, MenuTrigger } from '../ui/primitives';
import type { Draft, DraftState } from './draft';
import { useDraftState } from './registry';
import { saveDraft } from './save';

const LISTED = 12;

/** What the draft is called on a page. */
function label(state: DraftState, mode: 'run' | 'design'): string {
  if (state.status === 'saved') return 'Saved';
  if (state.status === 'draft') return mode === 'run' ? 'Running the draft' : 'Draft';
  return mode === 'run' ? 'Draft has errors' : 'Draft with errors';
}

/** The draft's problems, as a menu from its status. */
function Problems({
  state,
  children,
}: {
  readonly state: DraftState;
  readonly children: ReactElement;
}): ReactElement {
  if (state.diagnostics.length === 0) return children;
  const shown = state.diagnostics.slice(0, LISTED);
  return (
    <Menu>
      <MenuTrigger asChild>{children}</MenuTrigger>
      <MenuContent align="end" className="max-h-[70vh] w-[min(92vw,460px)] overflow-auto">
        <MenuLabel>
          {state.errors > 0 && `${state.errors} ${state.errors === 1 ? 'error' : 'errors'}`}
          {state.errors > 0 && state.warnings > 0 && ', '}
          {state.warnings > 0 &&
            `${state.warnings} ${state.warnings === 1 ? 'warning' : 'warnings'}`}
        </MenuLabel>
        {shown.map((diagnostic, i) => (
          <MenuItem key={i} className="items-start" onSelect={(event) => event.preventDefault()}>
            <span
              className={cn(
                'mt-1.5 size-1.5 shrink-0 rounded-full',
                diagnostic.severity === 'error' ? 'bg-danger' : 'bg-warn',
              )}
              aria-label={diagnostic.severity}
            />
            <span className="min-w-0">
              <span className="block break-words">{diagnostic.message}</span>
              <span className="block truncate font-mono text-2xs text-faint">
                {diagnostic.path || 'the model'}
              </span>
            </span>
          </MenuItem>
        ))}
        {state.diagnostics.length > LISTED && (
          <MenuLabel>and {state.diagnostics.length - LISTED} more</MenuLabel>
        )}
      </MenuContent>
    </Menu>
  );
}

/**
 * The draft of the model open: whether it is saved, a draft, or a draft with
 * errors, its problems, and Save and Discard while it differs from the saved
 * files. Run shows it only while there is a draft.
 */
export function DraftBar({
  draft,
  mode,
  notice,
}: {
  readonly draft: Draft;
  readonly mode: 'run' | 'design';
  /** What Run says besides the status, such as that the saved model runs. */
  readonly notice?: string | undefined;
}): ReactElement | null {
  const state = useDraftState(draft);
  const [saving, setSaving] = useState(false);
  const dev = import.meta.env.DEV;

  const save = async (): Promise<void> => {
    if (saving) return;
    setSaving(true);
    try {
      const result = await saveDraft(draft);
      const names = result.paths.map((path) => path.slice(path.lastIndexOf('/') + 1)).join(', ');
      toast(
        `${result.how === 'written' ? 'Saved' : 'Downloaded'} ${names}${result.codeNotRenamed ? '. Method code is not renamed here.' : ''}`,
      );
    } catch (error) {
      toast((error as Error).message, 'info');
    } finally {
      setSaving(false);
    }
  };

  useCommands([
    {
      id: 'draft-undo',
      label: 'Undo',
      group: 'Draft',
      keys: 'mod+z',
      enabled: mode === 'design' && state.canUndo,
      run: () => draft.undo(),
    },
    {
      id: 'draft-redo',
      label: 'Redo',
      group: 'Draft',
      keys: 'mod+shift+z',
      enabled: mode === 'design' && state.canRedo,
      run: () => draft.redo(),
    },
    {
      id: 'draft-save',
      label: dev ? 'Save' : 'Download',
      group: 'Draft',
      keys: 'mod+s',
      enabled: mode === 'design' && state.status === 'draft',
      run: () => void save(),
    },
    {
      id: 'draft-discard',
      label: 'Discard the draft',
      group: 'Draft',
      enabled: mode === 'design' && state.changed.length > 0,
      run: () => draft.discard(),
    },
  ]);

  if (mode === 'run' && state.status === 'saved') return null;
  const tooltip = [
    notice,
    state.behind.length > 0 ? 'The saved file changed since this draft was started.' : undefined,
    !dev && state.codeRenames.length > 0
      ? 'Method code is not renamed here: rename it by hand.'
      : undefined,
    state.persistent ? undefined : 'The draft is kept until this page is closed.',
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <div className="flex items-center gap-1.5 text-xs">
      <Problems state={state}>
        <button
          type="button"
          title={tooltip || undefined}
          className={cn(
            'flex items-center gap-1.5 rounded-md px-2 py-1 hover:bg-panel',
            state.status === 'saved' ? 'text-muted' : 'text-fg',
          )}
        >
          <span
            className={cn(
              'size-1.5 rounded-full',
              state.status === 'saved' && 'bg-ok',
              state.status === 'draft' && 'bg-warn',
              state.status === 'errors' && 'bg-danger',
            )}
            aria-hidden="true"
          />
          {label(state, mode)}
          {state.errors > 0 ? (
            <span className="text-faint">
              · {state.errors} {state.errors === 1 ? 'error' : 'errors'}
            </span>
          ) : (
            state.warnings > 0 && (
              <span className="text-faint">
                · {state.warnings} {state.warnings === 1 ? 'warning' : 'warnings'}
              </span>
            )
          )}
        </button>
      </Problems>
      {notice && <span className="max-w-[40ch] truncate text-muted">{notice}</span>}
      {state.changed.length > 0 && mode === 'design' && (
        <>
          <Button variant="ghost" size="sm" onClick={() => draft.discard()}>
            Discard
          </Button>
          <Button
            variant="primary"
            size="sm"
            disabled={state.status !== 'draft' || saving}
            onClick={() => void save()}
          >
            {dev ? 'Save' : 'Download'}
          </Button>
        </>
      )}
    </div>
  );
}
