// SPDX-License-Identifier: EPL-2.0
import {
  readScapeSettings,
  sameValue,
  type Exploration,
  type Implementation,
  type ParameterInput,
  type Provenance,
  type Publication,
  type ScapeSettings,
} from '@metascape/engine';
import { formatNumber, humanize } from '@metascape/react';
import { Link } from '@tanstack/react-router';
import { Check, X } from 'lucide-react';
import type { ReactElement } from 'react';
import { cn } from '../lib/cn';
import { Button } from '../ui/button';
import { Tip } from '../ui/primitives';
import { suiteOf } from '../catalog';
import type { Session } from './session';
import { useWorkbench, type Tried } from './store';

type Value = ParameterInput;

const show = (value: Value | undefined): string =>
  value === undefined
    ? '–'
    : typeof value === 'object'
      ? value.map((item) => formatNumber(item)).join(', ')
      : typeof value === 'boolean'
        ? value
          ? 'on'
          : 'off'
        : typeof value === 'number'
          ? formatNumber(value)
          : humanize(value);

/** The rules of a scape with a thing to try's switches applied. */
function switched(settings: ScapeSettings, change: NonNullable<Exploration['rules']>[number]) {
  return settings.rules.map((rule) =>
    change.disable?.includes(rule.name)
      ? { ...rule, enabled: false }
      : change.enable?.includes(rule.name)
        ? { ...rule, enabled: true }
        : rule,
  );
}

function scapeSettings(session: Session, scape: string): ScapeSettings | undefined {
  try {
    return readScapeSettings(session.root.findScape(scape));
  } catch {
    return undefined; // A scape the model does not have.
  }
}

/** One change a thing to try makes, and whether the model now runs with it. */
export interface ExplorationChange {
  readonly text: string;
  readonly matches: boolean;
}

/**
 * What a thing to try changes from the model's defaults, in words such as "Vision max 6 → 1" and
 * "Growback off".
 */
export function describeExploration(
  session: Session,
  exploration: Exploration,
): ExplorationChange[] {
  const { parameters } = session;
  const lines: ExplorationChange[] = [];
  for (const [name, value] of Object.entries(exploration.parameters ?? {})) {
    if (value === undefined) continue;
    const label = parameters.schema[name]?.label ?? humanize(name);
    const from = parameters.defaults[name];
    lines.push({
      text:
        typeof value === 'boolean'
          ? `${label} ${show(value)}`
          : `${label} ${show(from)} → ${show(value as Value)}`,
      matches: sameValue(parameters.values[name], value),
    });
  }
  for (const change of exploration.rules ?? []) {
    const rules = scapeSettings(session, change.scape)?.rules ?? [];
    const enabled = (name: string) => rules.find((rule) => rule.name === name)?.enabled;
    for (const name of change.disable ?? []) {
      lines.push({ text: `${name} off`, matches: enabled(name) === false });
    }
    for (const name of change.enable ?? []) {
      lines.push({ text: `${name} on`, matches: enabled(name) === true });
    }
  }
  return lines;
}

/** The thing to try last applied, unless what it set has since been changed by hand. */
function activeTry(session: Session, tried: Tried | undefined): Tried | undefined {
  const exploration = (session.model.explorations ?? []).find((e) => e.title === tried?.title);
  return tried && exploration && isApplied(session, exploration) ? tried : undefined;
}

/** Whether the model now runs with everything a thing to try sets. */
function isApplied(session: Session, exploration: Exploration): boolean {
  const { parameters } = session;
  for (const [name, value] of Object.entries(exploration.parameters ?? {})) {
    if (value !== undefined && !sameValue(parameters.values[name], value)) return false;
  }
  for (const change of exploration.rules ?? []) {
    const settings = scapeSettings(session, change.scape);
    if (!settings) continue;
    for (const rule of settings.rules) {
      if (change.disable?.includes(rule.name) && rule.enabled) return false;
      if (change.enable?.includes(rule.name) && !rule.enabled) return false;
    }
  }
  return true;
}

/**
 * Sets parameter values that differ from the model's: live ones at once, unless one needs a
 * restart, which then takes them all (it starts from the values as they were before this call).
 */
function setValues(session: Session, values: Readonly<Record<string, Value>>): void {
  const { parameters } = session;
  const changed = Object.keys(values).filter(
    (name) => !sameValue(parameters.values[name], values[name]),
  );
  if (changed.every((name) => parameters.isLive(name))) {
    for (const name of changed) parameters.set(name, values[name]!);
  } else {
    session.restartWith(values);
  }
}

/** Sets each scape's rule settings that differ from the model's. */
function setRules(session: Session, settings: Readonly<Record<string, ScapeSettings>>): void {
  for (const [scape, next] of Object.entries(settings)) {
    const now = scapeSettings(session, scape);
    if (now && JSON.stringify(now) !== JSON.stringify(next)) session.rules.change(scape, next);
  }
}

/**
 * Applies a thing to try: every parameter and rule back to the model's defaults, then the thing to
 * try's own values and switches. Live parameters and rules change at once, the rest with one
 * restart.
 */
export function applyExploration(session: Session, exploration: Exploration): void {
  const { parameters, rules } = session;
  const before: Tried = {
    title: exploration.title,
    parameters: { ...parameters.values },
    rules: Object.fromEntries(rules.scapes.map(({ scape, settings }) => [scape.name, settings])),
  };
  // Rules first: the settings store carries them into a restart.
  resetRules(session);
  const settings: Record<string, ScapeSettings> = {};
  for (const change of exploration.rules ?? []) {
    const base = settings[change.scape] ?? scapeSettings(session, change.scape);
    if (base) settings[change.scape] = { ...base, rules: switched(base, change) };
  }
  setRules(session, settings);
  const values: Record<string, Value> = { ...parameters.defaults };
  for (const [name, value] of Object.entries(exploration.parameters ?? {})) {
    if (value !== undefined) values[name] = value as Value;
  }
  setValues(session, values);
  useWorkbench.getState().setTried(before);
}

/** Whether every scape runs its rules as the model gives them. */
function rulesAreDefaults(session: Session): boolean {
  return session.rules.scapes.every(
    ({ settings, defaults }) => !defaults || JSON.stringify(settings) === JSON.stringify(defaults),
  );
}

/** Puts every scape's rules back to the model's, forgetting any chosen. */
function resetRules(session: Session): void {
  if (!rulesAreDefaults(session)) session.rules.reset();
}

/** Whether the model runs with nothing changed from its defaults. */
function isBaseModel(session: Session): boolean {
  const { parameters } = session;
  return (
    rulesAreDefaults(session) &&
    Object.keys(parameters.defaults).every((name) =>
      sameValue(parameters.values[name], parameters.defaults[name]),
    )
  );
}

/** Puts every parameter and rule back to the model's defaults, as Try does. */
export function restoreBaseModel(session: Session): void {
  resetRules(session);
  setValues(session, { ...session.parameters.defaults });
  useWorkbench.getState().setTried(undefined);
}

/** Puts back everything as it was just before the last thing to try. */
export function undoExploration(session: Session, tried: Tried): void {
  setRules(session, tried.rules);
  setValues(session, tried.parameters);
  useWorkbench.getState().setTried(undefined);
}

const LINK = 'text-accent underline-offset-2 hover:underline';

/** A link that opens outside Studio. */
const Outside = ({ href, children }: { readonly href: string; readonly children: string }) => (
  <a href={href} target="_blank" rel="noreferrer" className={LINK}>
    {children}
  </a>
);

/** A publication, with its DOI and where to read it. */
function Cited({ publication }: { readonly publication: Publication }): ReactElement {
  const { citation, doi, url } = publication;
  return (
    <p className="text-pretty">
      <cite>{citation}</cite>
      {doi && (
        <>
          {' '}
          <Outside href={`https://doi.org/${doi}`}>{`doi:${doi}`}</Outside>
        </>
      )}
      {url && (
        <>
          {' '}
          <Outside href={url}>{new URL(url).hostname.replace(/^www\./, '')}</Outside>
        </>
      )}
    </p>
  );
}

/** An earlier implementation: what it was written in, by whom, what it is there, and its copyright. */
function Implemented({ step }: { readonly step: Implementation }): ReactElement {
  const { platform, by, source, url, copyright } = step;
  return (
    <li className="text-pretty">
      {platform}
      {by && `, by ${by}`}
      {source && ': '}
      {source && (url ? <Outside href={url}>{source}</Outside> : source)}
      {!source && url && (
        <>
          {' '}
          <Outside href={url}>source</Outside>
        </>
      )}
      {copyright && <span className="block text-muted">{copyright}</span>}
    </li>
  );
}

const ROLES: Readonly<Record<Publication['role'], string>> = {
  defines: 'Published in',
  earlierVersion: 'Earlier version',
  background: 'Background',
  reprint: 'Reprinted in',
};

/** Publications in their order, those of one role in a row together under one label. */
function byRole(references: readonly Publication[]): Publication[][] {
  const runs: Publication[][] = [];
  for (const publication of references) {
    const last = runs.at(-1);
    if (last && last[0]!.role === publication.role) last.push(publication);
    else runs.push([publication]);
  }
  return runs;
}

/**
 * Where a model comes from: authors, publications, the implementations it came through with
 * their copyrights, and the copyright and licence of this version.
 */
export function ProvenanceBlock({
  provenance = {},
  suite,
}: {
  readonly provenance?: Provenance | undefined;
  readonly suite: { readonly copyright: string; readonly license: string };
}): ReactElement {
  const { authors, references = [], lineage = [], note } = provenance;
  const row = (label: string, value: ReactElement, key = label) => (
    <div key={key}>
      <dt className="text-small text-muted">{label}</dt>
      <dd className="mt-0.5 space-y-1">{value}</dd>
    </div>
  );
  const plain = (text: string) => <p className="text-pretty">{text}</p>;
  return (
    <section aria-labelledby="provenance" className="rounded-lg bg-ground p-3">
      <h3 id="provenance" className="mb-2 text-small font-semibold">
        Provenance
      </h3>
      <dl className="space-y-2 text-small">
        {authors && row('Model by', plain(authors))}
        {byRole(references).map((run, i) =>
          row(
            ROLES[run[0]!.role],
            <>
              {run.map((publication) => (
                <Cited key={publication.citation} publication={publication} />
              ))}
            </>,
            `publications ${i}`,
          ),
        )}
        {lineage.length > 0 &&
          row(
            'Earlier implementations',
            <ol className="space-y-1">
              {lineage.map((step, i) => (
                <Implemented key={i} step={step} />
              ))}
            </ol>,
          )}
        {note && row('Note', plain(note))}
        {row('This version', plain(`${suite.copyright} Licence: ${suite.license}.`))}
      </dl>
    </section>
  );
}

export function Explorations({ session }: { readonly session: Session }): ReactElement | null {
  const tried = useWorkbench((state) => state.tried);
  const explorations = session.model.explorations ?? [];
  if (explorations.length === 0) return null;
  const active = activeTry(session, tried);
  return (
    <section aria-labelledby="things-to-try">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 id="things-to-try" className="text-small font-semibold">
          Things to try
        </h3>
        <Button size="sm" disabled={isBaseModel(session)} onClick={() => restoreBaseModel(session)}>
          Restore base model
        </Button>
      </div>
      <ul className="space-y-2">
        {explorations.map((exploration) => {
          // Some only describe something to do by hand; there is nothing to apply.
          const settable =
            Object.keys(exploration.parameters ?? {}).length > 0 ||
            (exploration.rules ?? []).length > 0;
          const mine = settable && active?.title === exploration.title ? active : undefined;
          const changes = describeExploration(session, exploration);
          return (
            <li
              key={exploration.title}
              className={cn(
                'rounded-lg border bg-surface p-2.5',
                mine ? 'border-accent/60' : 'border-line',
              )}
            >
              <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                  <p className="text-ui font-medium">{exploration.title}</p>
                  {exploration.description && (
                    <p className="mt-0.5 text-small text-muted">{exploration.description}</p>
                  )}
                </div>
                {mine ? (
                  <Button size="sm" onClick={() => undoExploration(session, mine)}>
                    Undo
                  </Button>
                ) : (
                  settable && (
                    <Button size="sm" onClick={() => applyExploration(session, exploration)}>
                      Try
                    </Button>
                  )
                )}
              </div>
              {changes.length > 0 && (
                <ul className="mt-1.5 space-y-0.5 text-small text-muted tnum">
                  {changes.map((line) => (
                    <li key={line.text} className="flex items-center gap-1.5">
                      {line.matches ? (
                        <Check className="size-3 shrink-0 text-accent" aria-label="set" />
                      ) : (
                        <span className="size-3 shrink-0" aria-hidden="true" />
                      )}
                      {line.text}
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** What the model is, things to try, and where it comes from. */
export function AboutPanel({
  session,
  onClose,
}: {
  readonly session: Session;
  readonly onClose?: () => void;
}): ReactElement {
  const { model, entry } = session;
  return (
    <div className="h-full space-y-5 overflow-y-auto p-3 scrollbar-thin">
      <section>
        <div className="flex items-start gap-2">
          <h2 className="min-w-0 flex-1 pt-1 text-ui font-semibold tracking-tight">{model.name}</h2>
          {onClose && (
            <Tip label="Hide About" keys="I">
              <Button variant="ghost" size="icon-sm" aria-label="Hide About" onClick={onClose}>
                <X />
              </Button>
            </Tip>
          )}
        </div>
        <p className="mt-1.5 text-ui leading-relaxed text-muted text-pretty">{model.description}</p>
        {entry.tags.length > 0 && (
          <ul className="mt-2 flex flex-wrap gap-1">
            {entry.tags.map((tag) => (
              <li key={tag}>
                <Link
                  to="/"
                  search={{ q: tag }}
                  className="inline-flex h-5 items-center rounded-full border border-line px-2 text-small text-muted hover:border-line-strong hover:text-fg"
                >
                  {tag}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
      <Explorations session={session} />
      <ProvenanceBlock provenance={model.provenance} suite={suiteOf(entry)} />
    </div>
  );
}
