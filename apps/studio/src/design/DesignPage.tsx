// SPDX-License-Identifier: EPL-2.0
//
// Design: how a model is made. Its structure as a hierarchy, and the graph of
// the root act chosen in it. The first version shows; it does not edit.
import { useLoaderData, useNavigate, useSearch } from '@tanstack/react-router';
import { useEffect, useMemo, type ReactElement } from 'react';
import { Group, Panel, Separator } from 'react-resizable-panels';
import type { ManifestModel } from '../catalog';
import { useCommands } from '../lib/commands';
import { ModelMenu, ModeSwitch } from '../shell/ModelMenu';
import { TopBar } from '../shell/TopBar';
import { ActGraph } from './ActGraph';
import { Hierarchy } from './Hierarchy';
import { ModelOutline, parseActKey, type ElementKey } from './outline';
import { ModelReadings } from './relations';

export function DesignPage(): ReactElement {
  const { entry, source } = useLoaderData({ from: '/models/$modelId/design' });
  const outline = useMemo(() => new ModelOutline(source.model, source.options), [source]);
  const readings = useMemo(() => new ModelReadings(outline), [outline]);
  return <Design key={entry.id} entry={entry} outline={outline} readings={readings} />;
}

function Design({
  entry,
  outline,
  readings,
}: {
  readonly entry: ManifestModel;
  readonly outline: ModelOutline;
  readonly readings: ModelReadings;
}): ReactElement {
  const search = useSearch({ from: '/models/$modelId/design' });
  const navigate = useNavigate({ from: '/models/$modelId/design' });

  const requested = search.act ? `act:${search.act}` : undefined;
  const shownKey =
    requested && readings.refsOfRoot.has(requested) ? requested : outline.firstRootAct();
  const shown = shownKey ? parseActKey(shownKey) : undefined;
  const owner = shown ? outline.owners.get(shown.owner) : undefined;
  const selection = search.sel;

  useEffect(() => {
    document.title = `${entry.name} · Design · Metascape Studio`;
    return () => {
      document.title = 'Metascape Studio';
    };
  }, [entry]);

  const select = (key: ElementKey | undefined): void => {
    if (key && readings.refsOfRoot.has(key)) {
      // A root act: show its graph.
      void navigate({ search: { act: key.slice(4), sel: key } });
    } else {
      void navigate({ search: { ...search, sel: key }, replace: true });
    }
  };

  useCommands([
    {
      id: 'escape',
      label: 'Clear selection',
      group: 'View',
      keys: 'escape',
      hidden: true,
      run: () => select(undefined),
    },
  ]);

  const related = useMemo(() => readings.relatedInHierarchy(selection), [readings, selection]);

  const hierarchy = (
    <Hierarchy
      outline={outline}
      selection={selection}
      shown={shownKey}
      related={related}
      onSelect={select}
    />
  );
  const graph =
    owner && shown ? (
      <ActGraph
        outline={outline}
        readings={readings}
        owner={owner}
        rootId={shown.path}
        selection={selection}
        onSelect={select}
      />
    ) : (
      <div className="grid h-full place-items-center bg-stage text-muted">No acts</div>
    );

  return (
    <div className="flex h-full flex-col">
      <TopBar>
        <ModelMenu entry={entry} mode="design" />
        <ModeSwitch entry={entry} mode="design" />
      </TopBar>
      <Group orientation="horizontal" className="min-h-0 flex-1" id="design">
        <Panel id="hierarchy" defaultSize="300px" minSize="200px" maxSize="45%">
          <div className="h-full border-r border-line">{hierarchy}</div>
        </Panel>
        <Separator className="w-1 bg-line transition-colors hover:bg-accent data-[separator=active]:bg-accent" />
        <Panel id="graph" minSize="40%">
          {graph}
        </Panel>
      </Group>
    </div>
  );
}
