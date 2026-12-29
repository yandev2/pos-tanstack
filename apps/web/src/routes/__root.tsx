import type { QueryClient } from '@tanstack/react-query';
import { QueryClientProvider } from '@tanstack/react-query';
import { HeadContent, Outlet, Scripts, createRootRouteWithContext } from '@tanstack/react-router';
import { DynamicFavicon } from '../components/shared/dynamic-favicon';
import { THEME_INIT_SCRIPT } from '../lib/theme';
import { WaCartProvider } from '../lib/wa-cart';
import '../styles/globals.css';

export interface RouterContext {
  readonly queryClient: QueryClient;
}

export const Route = createRootRouteWithContext<RouterContext>()({
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      { name: 'color-scheme', content: 'light dark' },
      { title: 'POS Bibit Sawit & Pupuk — Auto-Journal ERP' },
    ],
  }),
  component: RootDocument,
});

function RootDocument() {
  const { queryClient } = Route.useRouteContext();
  return (
    <html lang="id" suppressHydrationWarning>
      <head>
        <HeadContent />
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-screen antialiased">
        <QueryClientProvider client={queryClient}>
          <DynamicFavicon />
          <WaCartProvider>
            <Outlet />
          </WaCartProvider>
        </QueryClientProvider>
        <Scripts />
      </body>
    </html>
  );
}
