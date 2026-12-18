import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClientProvider } from '@tanstack/react-query';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { OpsBackendProvider } from '@/context';
import { queryClient } from '@/queries';
import { initRmxModalWindows } from '@/utils/rmxModalWindows';
import './styles/tokens.css';
import './styles/base.css';
import './styles/primitives.css';
import './styles/calendar.css';
import { i18nReady } from '@/i18n';
import App from './App';

initRmxModalWindows();

function mountApp() {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <ErrorBoundary>
        <QueryClientProvider client={queryClient}>
          <OpsBackendProvider>
            <App />
          </OpsBackendProvider>
        </QueryClientProvider>
      </ErrorBoundary>
    </StrictMode>
  );
}

void i18nReady.finally(mountApp);
