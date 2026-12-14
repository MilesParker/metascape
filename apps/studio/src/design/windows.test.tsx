// SPDX-License-Identifier: EPL-2.0
//
// Structure, Details and Acts drawn for every scape of a model through its
// editor, as Design draws them: each scape's aspects and attributes are there.
import { mscapeSourceOf } from '@metascape/models/mscape';
import { modelsOf, suiteFolderOf, suiteSources } from '@metascape/models/suites';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { SuiteDraft } from '../drafts/draft';
import { memoryStorage } from '../drafts/storage';
import { ActTabs } from './ActTabs';
import { Details } from './Details';
import { EditorContext } from './edit-ui';
import { ModelEditor } from './editor';
import { ModelOutline } from './outline';
import { Scapes } from './scapes';
import { Structure } from './Structure';

const none = new Set<string>();
const noMap = new Map();
const nothing = () => {};

describe('Design windows', () => {
  it('draw every scape of every mscape model', async () => {
    let drawn = 0;
    for (const suiteSource of suiteSources) {
      const models = await modelsOf(suiteSource.id);
      if (!models.some((model) => mscapeSourceOf(model))) continue;
      const folder = await suiteFolderOf(suiteSource.id);
      for (const model of models) {
        const source = mscapeSourceOf(model);
        if (!source) continue;
        const suite = await SuiteDraft.open({
          id: `suite:${suiteSource.id}`,
          suite: folder.suite,
          files: folder.files,
          ...(source.options.methods && { options: { methods: source.options.methods } }),
          storage: memoryStorage(),
          keepAfter: 0,
        });
        const draft = suite.modelDraft(source.files[0]!.path, source.model);
        const editor = ModelEditor.of(draft, draft.state);
        expect(editor, source.files[0]!.path).toBeDefined();
        const outline = new ModelOutline(editor!.model, source.options);
        const scapes = new Scapes(outline);
        const html = (node: React.ReactNode) =>
          renderToStaticMarkup(
            <EditorContext.Provider value={editor}>{node}</EditorContext.Provider>,
          );
        html(
          <Structure
            outline={outline}
            scapes={scapes}
            subject={scapes.root.key}
            selection={undefined}
            related={none}
            reach={noMap}
            problems={noMap}
            onPick={nothing}
            onRemove={nothing}
          />,
        );
        for (const row of scapes.rows.values()) {
          const details = html(
            <Details
              outline={outline}
              scapes={scapes}
              row={row}
              selection={undefined}
              related={none}
              usedIn={[]}
              problems={noMap}
              onSelect={nothing}
              onPick={nothing}
              onRemove={nothing}
            />,
          );
          expect(details, row.key).toContain('Label');
          const tabs = scapes.tabsOf(row.agent);
          const strip = html(
            <ActTabs
              outline={outline}
              agent={row.agent}
              tabs={tabs}
              shown={tabs[0]?.key}
              selection={tabs[0]?.key}
              related={none}
              problems={noMap}
              onShow={nothing}
            />,
          );
          for (const tab of tabs) expect(strip, tab.key).toContain(`data-key="${tab.key}"`);
          drawn++;
        }
        if (source.files[0]!.path.endsWith('/EpidemicRegional.mscape.json')) {
          const map = scapes.rows.get('space:city.map')!;
          const text = html(
            <Details
              outline={outline}
              scapes={scapes}
              row={map}
              selection={undefined}
              related={none}
              usedIn={[]}
              problems={noMap}
              onSelect={nothing}
              onPick={nothing}
              onRemove={nothing}
            />,
          ).replace(/<[^>]+>/g, ' ');
          console.log(text.replace(/\s+/g, ' '));
        }
      }
    }
    expect(drawn).toBeGreaterThan(200);
  }, 300_000);
});
