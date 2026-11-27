// SPDX-License-Identifier: EPL-2.0
import { useNavigate, useSearch } from '@tanstack/react-router';
import { ChevronDown } from 'lucide-react';
import type { ReactElement } from 'react';
import { pathPosition, shortName, siblingsOf, suiteOf, type ManifestModel } from '../catalog';
import { cn } from '../lib/cn';
import type { WorkbenchSearch } from '../lib/url-state';
import {
  Menu,
  MenuContent,
  MenuItem,
  MenuSeparator,
  MenuTrigger,
  Segmented,
} from '../ui/primitives';

/** Run shows a model running; Design shows how it is made. */
export type Mode = 'run' | 'design';

/** The run each model was left at, so that coming back from Design finds it again. */
const lastRun = new Map<string, WorkbenchSearch>();

/**
 * Makes the run a model was left at name what a rename in Design renamed: its
 * parameters (by attribute) and its rules (by name).
 */
export function renameInRun(
  modelId: string,
  rename: { readonly parameter: (ref: string) => string; readonly rule: (name: string) => string },
): void {
  const search = lastRun.get(modelId);
  if (!search) return;
  const p =
    search.p &&
    Object.fromEntries(
      Object.entries(search.p).map(([ref, value]) => [rename.parameter(ref), value]),
    );
  const r =
    search.r &&
    Object.fromEntries(
      Object.entries(search.r).map(([scape, settings]) => [
        scape,
        {
          ...settings,
          rules: settings.rules.map((rule) => {
            const off = rule.startsWith('!');
            const [name = '', occurrence] = (off ? rule.slice(1) : rule).split('#');
            const renamed = rename.rule(name);
            return `${off ? '!' : ''}${renamed}${occurrence === undefined ? '' : `#${occurrence}`}`;
          }),
        },
      ]),
    );
  lastRun.set(modelId, { ...search, ...(p && { p }), ...(r && { r }) });
}

/** Switches a model between Run and Design, keeping the model. */
export function ModeSwitch({
  entry,
  mode,
}: {
  readonly entry: ManifestModel;
  readonly mode: Mode;
}): ReactElement {
  const navigate = useNavigate();
  const search = useSearch({ strict: false }) as WorkbenchSearch;
  return (
    <Segmented<Mode>
      label="Mode"
      value={mode}
      options={[
        { value: 'run', label: 'Run' },
        { value: 'design', label: 'Design' },
      ]}
      onChange={(next) => {
        if (next === mode) return;
        if (next === 'design') {
          lastRun.set(entry.id, search);
          void navigate({
            to: '/models/$modelId/design',
            params: { modelId: entry.id },
            search: {},
          });
        } else {
          void navigate({
            to: '/models/$modelId',
            params: { modelId: entry.id },
            search: lastRun.get(entry.id) ?? {},
          });
        }
      }}
    />
  );
}

/** The model's name, as a menu of the other models in its suite. */
export function ModelMenu({
  entry,
  mode,
}: {
  readonly entry: ManifestModel;
  /** Which mode the models open in. */
  readonly mode: Mode;
}): ReactElement {
  const suite = suiteOf(entry);
  const siblings = siblingsOf(entry);
  const position = pathPosition(entry);
  const navigate = useNavigate();
  return (
    <div className="flex min-w-0 items-center gap-1">
      <span className="h-5 w-px bg-line" aria-hidden="true" />
      <Menu>
        <MenuTrigger asChild>
          <button
            type="button"
            className="flex min-w-0 items-center gap-1.5 rounded-md px-2 py-1 text-[13px] hover:bg-panel"
          >
            {siblings.length > 1 && (
              <span className="hidden max-w-[18ch] truncate text-muted lg:inline">
                {suite.name}
                <span className="text-faint"> /</span>
              </span>
            )}
            <h1 className="min-w-0 truncate font-semibold">
              {siblings.length > 1 ? shortName(entry) : entry.name}
            </h1>
            {position && (
              <span className="font-mono text-2xs text-faint tnum">
                {position.index + 1}/{position.count}
              </span>
            )}
            <ChevronDown className="size-3.5 shrink-0 text-faint" />
          </button>
        </MenuTrigger>
        <MenuContent align="start" className="max-h-[70vh] w-[min(92vw,380px)] overflow-auto">
          {siblings.length > 1 &&
            siblings.map((model, i) => {
              const id = model.id;
              const current = id === entry.id;
              return (
                <MenuItem
                  key={id}
                  aria-current={current ? 'page' : undefined}
                  className={cn('items-start', current && 'bg-accent-soft')}
                  onSelect={() =>
                    void navigate(
                      mode === 'design'
                        ? { to: '/models/$modelId/design', params: { modelId: id }, search: {} }
                        : { to: '/models/$modelId', params: { modelId: id }, search: {} },
                    )
                  }
                >
                  {suite.path && (
                    <span className="w-5 shrink-0 pt-px text-right font-mono text-2xs text-faint tnum">
                      {i + 1}
                    </span>
                  )}
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{shortName(model)}</span>
                    <span className="line-clamp-2 text-2xs text-muted">{model.summary}</span>
                  </span>
                </MenuItem>
              );
            })}
          {siblings.length > 1 && <MenuSeparator />}
          <MenuItem onSelect={() => void navigate({ to: '/', search: {} })}>Library</MenuItem>
        </MenuContent>
      </Menu>
    </div>
  );
}
