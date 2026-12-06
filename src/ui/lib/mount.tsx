import { StrictMode, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/inter';
import '@fontsource/instrument-serif/400.css';
import '@fontsource/instrument-serif/400-italic.css';
import '@fontsource-variable/jetbrains-mono';
import '../styles.css';
import { ErrorBoundary } from '../components/ErrorBoundary';

export function mount(node: ReactNode): void {
  const el = document.getElementById('root');
  if (!el) throw new Error('root element missing');
  createRoot(el).render(
    <StrictMode>
      <ErrorBoundary>{node}</ErrorBoundary>
    </StrictMode>,
  );
}
