// SPDX-License-Identifier: EPL-2.0
import {
  createHashHistory,
  createRootRoute,
  createRoute,
  createRouter,
  lazyRouteComponent,
  notFound,
  redirect,
} from '@tanstack/react-router';
import { modelById } from './catalog';
import { openDraft } from './drafts/registry';
import { loadSuite } from './catalog/loaders';
import { LibraryPage } from './library/LibraryPage';
import { NotFound } from './library/NotFound';
import {
  validateDesignSearch,
  validateLibrarySearch,
  validateWorkbenchSearch,
} from './lib/url-state';
import { AppShell } from './shell/AppShell';
import { WorkbenchError, WorkbenchPending } from './workbench/WorkbenchPending';

const rootRoute = createRootRoute({ component: AppShell, notFoundComponent: NotFound });

export const libraryRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  validateSearch: validateLibrarySearch,
  component: LibraryPage,
});

export const modelRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/models/$modelId',
  validateSearch: validateWorkbenchSearch,
  loader: async ({ params }) => {
    const entry = modelById(params.modelId);
    if (!entry) throw notFound();
    const models = await loadSuite(entry.suiteId);
    const model = models.get(entry.id);
    if (!model) throw notFound();
    // The draft Design and Run share; coded models have none.
    return { entry, model, draft: await openDraft(entry.suiteId, entry.id, model) };
  },
  // The model code stays loaded; only the suite module is fetched, once.
  staleTime: Infinity,
  pendingMs: 120,
  pendingComponent: WorkbenchPending,
  errorComponent: WorkbenchError,
  // The Workbench and its libraries load with the first model opened.
  component: lazyRouteComponent(() => import('./workbench/WorkbenchPage'), 'WorkbenchPage'),
});

export const designRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/models/$modelId/design',
  validateSearch: validateDesignSearch,
  loader: async ({ params }) => {
    const entry = modelById(params.modelId);
    if (!entry) throw notFound();
    const models = await loadSuite(entry.suiteId);
    const model = models.get(entry.id);
    if (!model) throw notFound();
    const { mscapeSourceOf } = await import('@metascape/models/mscape');
    const source = mscapeSourceOf(model);
    // Coded models have no mscape model to show: they run.
    if (!source) throw redirect({ to: '/models/$modelId', params, search: {} });
    const draft = await openDraft(entry.suiteId, entry.id, model);
    if (!draft) throw redirect({ to: '/models/$modelId', params, search: {} });
    // The address of the model of each file of the suite, by the file's model ID, for its bases.
    const modelOfFile = new Map<string, string>();
    for (const [id, other] of models) {
      const json = mscapeSourceOf(other)?.files[0]?.json as { id?: unknown } | undefined;
      if (typeof json?.id === 'string' && !modelOfFile.has(json.id)) modelOfFile.set(json.id, id);
    }
    return { entry, model, source, draft, modelOfFile };
  },
  staleTime: Infinity,
  pendingMs: 120,
  pendingComponent: WorkbenchPending,
  errorComponent: WorkbenchError,
  component: lazyRouteComponent(() => import('./design/DesignPage'), 'DesignPage'),
});

/**
 * Addresses live after the `#`, so the Studio works from any static host.
 * The first Studio addressed a model as `#name`; those links still work.
 */
function upgradeLegacyAddress(): void {
  if (typeof window === 'undefined') return;
  const hash = window.location.hash;
  if (hash.length > 1 && !hash.startsWith('#/')) {
    const id = decodeURIComponent(hash.slice(1)).toLowerCase();
    window.history.replaceState(null, '', `${window.location.pathname}#/models/${id}`);
  }
}

upgradeLegacyAddress();

export const router = createRouter({
  routeTree: rootRoute.addChildren([libraryRoute, modelRoute, designRoute]),
  history: createHashHistory(),
  defaultPreload: 'intent',
  scrollRestoration: true,
});

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}
