import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { registerServiceWorker } from './lib/pwa';
import './services/theme';
import './styles/tokens.css';
import './styles/base.css';
import './styles/glass.css';
import './styles/finance.css';
import './styles/shell.css';
import './styles/screens.css';

const rootElement = document.getElementById('root');
if (!rootElement) throw new Error('Root element #root not found.');

// Installable app + offline app shell (production builds only).
registerServiceWorker();

createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
