import { FluentProvider, webLightTheme } from '@fluentui/react-components';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Route, RouterProvider, Routes } from 'react-router-dom';
import { AccountBoundary } from './features/account/index.js';
import { Browsing } from './features/browsing/index.js';
import { Editor } from './features/editor/index.js';
import { Inspection } from './features/inspection/index.js';
import { LeaveGuard } from './LeaveGuard.js';
import { createWorkspaceRouter } from './navigation.js';
import { Shell } from './Shell.js';

const theme = {
  ...webLightTheme,
  fontFamilyBase: "'Segoe UI', 'Yu Gothic UI', Tahoma, sans-serif",
};
const router = createWorkspaceRouter([
  {
    path: '*',
    element: (
      <LeaveGuard>
        <Shell>
          <Workspace />
        </Shell>
      </LeaveGuard>
    ),
  },
]);

export function App() {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            retry: false,
            staleTime: Infinity,
            refetchOnWindowFocus: false,
            refetchOnReconnect: false,
          },
          mutations: { retry: false },
        },
      }),
  );
  return (
    <FluentProvider theme={theme}>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </FluentProvider>
  );
}

function Workspace() {
  return (
    <Routes>
      <Route path="/inspect" element={<Inspection />} />
      <Route
        path="/*"
        element={
          <AccountBoundary>
            {(account) => (
              <Routes>
                {['/', '/environments/:environmentId'].map((route) => (
                  <Route
                    key={route}
                    path={route}
                    element={
                      <Browsing
                        key={`${account.tenantId}:${account.name}:${route}`}
                        account={account}
                      />
                    }
                  />
                ))}
                <Route
                  path="/environments/:environmentId/flows/:flowId"
                  element={<Editor key={`${account.tenantId}:${account.name}`} account={account} />}
                />
                <Route path="*" element={<NotFound />} />
              </Routes>
            )}
          </AccountBoundary>
        }
      />
    </Routes>
  );
}

function NotFound() {
  const { t } = useTranslation();
  return <p role="alert">{t('error.NOT_FOUND')}</p>;
}
