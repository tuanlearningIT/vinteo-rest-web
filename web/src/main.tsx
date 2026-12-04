import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { OpsBackendProvider } from '@/context';
import './styles/tokens.css';
import './styles/base.css';
import './styles/primitives.css';
import App from './App';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <OpsBackendProvider>
        <App />
      </OpsBackendProvider>
    </ErrorBoundary>
  </StrictMode>
);
