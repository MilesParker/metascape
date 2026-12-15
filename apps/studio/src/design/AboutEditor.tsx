// SPDX-License-Identifier: EPL-2.0
import type { ReactElement } from 'react';
import type { Draft } from '../drafts/draft';
import { useDraftState } from '../drafts/registry';
import { TextField } from './edit-ui';

type Json = Record<string, unknown>;

const isJson = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const text = (value: unknown): string => (typeof value === 'string' ? value : '');

/** A path beside another file's: `a/b/c.json` and `d.json` make `a/b/d.json`. */
function besides(file: string, relative: string): string {
  const parts = file.split('/').slice(0, -1);
  for (const part of relative.split('/')) {
    if (part === '..') parts.pop();
    else if (part !== '.') parts.push(part);
  }
  return parts.join('/');
}

/** A copy of a JSON object with one text set, or taken away when it is emptied. */
function withText(json: Json, field: string, value: string): Json {
  const trimmed = value.trim();
  return trimmed === '' ? without(json, field) : { ...json, [field]: trimmed };
}

/** A copy of a JSON object without one field. */
function without(json: Json, field: string): Json {
  const copy = { ...json };
  delete copy[field];
  return copy;
}

const PROVENANCE = [
  ['authors', 'Model by'],
  ['citation', 'Published in'],
  ['portedFrom', 'Ported from'],
  ['copyright', 'Copyright'],
  ['note', 'Note'],
] as const;

function Field({
  label,
  value,
  placeholder,
  multiline,
  note,
  onCommit,
}: {
  readonly label: string;
  readonly value: string;
  readonly placeholder?: string | undefined;
  readonly multiline?: boolean | undefined;
  readonly note?: string | undefined;
  readonly onCommit: (value: string) => void;
}): ReactElement {
  return (
    <label className="block space-y-1">
      <span className="block text-small text-muted">{label}</span>
      <TextField
        label={label}
        value={value}
        {...(placeholder !== undefined && { placeholder })}
        {...(multiline !== undefined && { multiline })}
        onCommit={(next) => onCommit(next)}
      />
      {note && <span className="block text-small text-faint">{note}</span>}
    </label>
  );
}

/**
 * About in Design: the model's name and description from its own file, where it comes
 * from from the suite file, and the things to try of its mview, all as text to edit.
 */
export function AboutEditor({ draft }: { readonly draft: Draft }): ReactElement {
  // Read again at each change of the draft.
  useDraftState(draft);
  const own = draft.file;
  const ownJson = isJson(draft.fileAt(own)) ? (draft.fileAt(own) as Json) : {};
  // An extending model shows what it inherits until it says otherwise.
  const inherited = (field: string): string => {
    for (const path of draft.paths.slice(1)) {
      const json = draft.fileAt(path);
      if (isJson(json) && typeof json[field] === 'string') return json[field];
    }
    return '';
  };
  const setOwn = (field: string, value: string): void =>
    draft.set(own, withText(ownJson, field, value));

  // The suite file and this model's entry in it.
  const suitePath = draft.suite.suite;
  const suite =
    suitePath !== undefined && isJson(draft.fileAt(suitePath))
      ? (draft.fileAt(suitePath) as Json)
      : undefined;
  const entries = Array.isArray(suite?.['models']) ? (suite['models'] as unknown[]) : [];
  const entryIndex = entries.findIndex(
    (item) =>
      isJson(item) && typeof item['file'] === 'string' && besides(suitePath!, item['file']) === own,
  );
  const entry = entryIndex >= 0 ? (entries[entryIndex] as Json) : undefined;
  const modelCount = entries.length;
  const suiteProvenance = isJson(suite?.['provenance']) ? (suite['provenance'] as Json) : {};
  const entryProvenance = isJson(entry?.['provenance']) ? (entry['provenance'] as Json) : {};
  const setProvenance = (field: string, value: string, shared: boolean): void => {
    if (!suite || !suitePath) return;
    if (shared) {
      draft.set(suitePath, { ...suite, provenance: withText(suiteProvenance, field, value) });
      return;
    }
    if (!entry) return;
    const provenance = withText(entryProvenance, field, value);
    const rest = without(entry, 'provenance');
    const next = Object.keys(provenance).length > 0 ? { ...rest, provenance } : rest;
    draft.set(suitePath, {
      ...suite,
      models: entries.map((item, i) => (i === entryIndex ? next : item)),
    });
  };

  // The mview: this model's own, or the suite's.
  const mviewName =
    typeof entry?.['mview'] === 'string'
      ? entry['mview']
      : typeof suite?.['mview'] === 'string'
        ? suite['mview']
        : undefined;
  const mviewPath =
    mviewName !== undefined && suitePath ? besides(suitePath, mviewName) : undefined;
  const mview =
    mviewPath !== undefined && isJson(draft.fileAt(mviewPath))
      ? (draft.fileAt(mviewPath) as Json)
      : undefined;
  const explorations = isJson(mview?.['explorations']) ? (mview['explorations'] as Json) : {};
  const mviewUsers = entries.filter(
    (item) => isJson(item) && (item['mview'] ?? suite?.['mview']) === mviewName,
  ).length;
  const setExploration = (id: string, field: 'title' | 'description', value: string): void => {
    if (!mview || !mviewPath) return;
    const exploration = isJson(explorations[id]) ? (explorations[id] as Json) : {};
    // A thing to try keeps its title.
    if (field === 'title' && value.trim() === '') return;
    draft.set(mviewPath, {
      ...mview,
      explorations: { ...explorations, [id]: withText(exploration, field, value) },
    });
  };

  return (
    <div className="space-y-5 p-3">
      <section className="space-y-3">
        <Field
          label="Name"
          value={text(ownJson['label'])}
          placeholder={inherited('label')}
          onCommit={(value) => setOwn('label', value)}
        />
        <Field
          label="Description"
          value={text(ownJson['description'])}
          placeholder={inherited('description')}
          multiline
          onCommit={(value) => setOwn('description', value)}
        />
      </section>

      {Object.keys(explorations).length > 0 && (
        <section className="space-y-3">
          <h3 className="text-small font-semibold">Things to try</h3>
          {mviewUsers > 1 && (
            <p className="text-small text-faint">
              Shown for the {mviewUsers} models that share this view.
            </p>
          )}
          {Object.entries(explorations).map(([id, value]) => {
            const exploration = isJson(value) ? value : {};
            return (
              <div key={id} className="space-y-2 rounded-lg border border-line bg-surface p-2.5">
                <Field
                  label="Title"
                  value={text(exploration['title'])}
                  onCommit={(next) => setExploration(id, 'title', next)}
                />
                <Field
                  label="Description"
                  value={text(exploration['description'])}
                  multiline
                  onCommit={(next) => setExploration(id, 'description', next)}
                />
              </div>
            );
          })}
        </section>
      )}

      {suite && (
        <section className="space-y-3">
          <h3 className="text-small font-semibold">Provenance</h3>
          {PROVENANCE.map(([field, label]) => {
            const shared =
              entryProvenance[field] === undefined && suiteProvenance[field] !== undefined;
            return (
              <Field
                key={field}
                label={label}
                value={text(shared ? suiteProvenance[field] : entryProvenance[field])}
                multiline={field === 'citation' || field === 'note'}
                note={
                  shared && modelCount > 1 ? `For all ${modelCount} models of the suite` : undefined
                }
                onCommit={(value) => setProvenance(field, value, shared)}
              />
            );
          })}
        </section>
      )}
    </div>
  );
}
