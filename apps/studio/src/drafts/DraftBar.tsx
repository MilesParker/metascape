// SPDX-License-Identifier: EPL-2.0
import { Copy } from 'lucide-react';
import { useState, type ReactElement } from 'react';
import { cn } from '../lib/cn';
import { useCommands } from '../lib/commands';
import { toast } from '../shell/toast';
import { Button } from '../ui/button';
import {
  Menu,
  MenuContent,
  MenuItem,
  MenuLabel,
  MenuSeparator,
  MenuTrigger,
} from '../ui/primitives';
import type { Draft, DraftState } from './draft';
import type { RunModel } from './run-model';
import { useDraftState } from './registry';
import { saveDraft } from './save';

const LISTED = 12;

/** What the draft is called on a page: in Run, what runs. */
function label(state: DraftState, run: RunModel | undefined): string {
  if (run) return run.running === 'draft' ? 'Running the draft' : 'Saved model';
  if (state.status === 'saved') return 'Saved';
  return state.status === 'draft' ? 'Draft' : 'Draft with errors';
}

/** Whether the draft is shown as wrong: it has errors, or Run cannot run it. */
const failing = (state: DraftState, run: RunModel | undefined): boolean =>
  state.status === 'errors' || run?.running === 'saved';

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
          <MenuItem
            key={i}
            className="cursor-text items-start select-text"
            onSelect={(event) => event.preventDefault()}
          >
            <span
              className={cn(
                'mt-1.5 size-1.5 shrink-0 rounded-full',
                diagnostic.severity === 'error' ? 'bg-danger' : 'bg-warn',
              )}
              aria-label={diagnostic.severity}
            />
            <span className="min-w-0">
              <span className="block break-words">{diagnostic.message}</span>
              <span className="block truncate font-mono text-small text-faint">
                {diagnostic.path || 'the model'}
              </span>
            </span>
          </MenuItem>
        ))}
        {state.diagnostics.length > LISTED && (
          <MenuLabel>and {state.diagnostics.length - LISTED} more</MenuLabel>
        )}
        <MenuSeparator />
        <MenuItem
          onSelect={() => {
            const text = state.diagnostics
              .map((d) => `${d.severity}: ${d.message} (${d.path || 'the model'})`)
              .join('\n');
            void navigator.clipboard?.writeText(text).then(() => toast('Problems copied'));
          }}
        >
          <Copy /> Copy all
        </MenuItem>
      </MenuContent>
    </Menu>
  );
}

/**
 * The draft of the model open: whether it is saved, a draft, or a draft with
 * errors, its problems, and Save and Discard while it differs from the saved
 * files. Run shows it beside the run controls, only while there is a draft,
 * and says whether the draft or the saved model runs.
 */
export function DraftBar({
  draft,
  mode,
  run,
}: {
  readonly draft: Draft;
  readonly mode: 'run' | 'design';
  /** In Run, what runs: the draft, or the saved model and why. */
  readonly run?: RunModel | undefined;
}): ReactElement | null {
  const notice = run?.problem;
  const shown = mode === 'run' ? run : undefined;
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
    <div className="flex min-w-0 items-center gap-1.5 text-small">
      <Problems state={state}>
        <button
          type="button"
          title={tooltip || undefined}
          className={cn(
            'flex min-w-0 items-center gap-1.5 rounded-md px-2 py-1 whitespace-nowrap hover:bg-field',
            state.status === 'saved' && !shown ? 'text-muted' : 'text-fg',
          )}
        >
          <span
            className={cn(
              'size-1.5 shrink-0 rounded-full',
              failing(state, shown) ? 'bg-danger' : state.status === 'saved' ? 'bg-ok' : 'bg-warn',
            )}
            aria-hidden="true"
          />
          <span className="truncate">
            {label(state, shown)}
            {state.errors > 0 ? (
              <span className={shown ? 'text-danger' : 'text-faint'}>
                {' '}
                · {shown && 'draft has '}
                {state.errors} {state.errors === 1 ? 'error' : 'errors'}
              </span>
            ) : shown?.running === 'saved' ? (
              <span className="text-danger"> · draft does not compile</span>
            ) : (
              state.warnings > 0 && (
                <span className="text-faint">
                  {' '}
                  · {state.warnings} {state.warnings === 1 ? 'warning' : 'warnings'}
                </span>
              )
            )}
          </span>
        </button>
      </Problems>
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
