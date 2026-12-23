import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { registerServiceWorker } from './lib/pwa';
import './services/theme';
import { startPressFeedback } from './utils/press';
import './styles/tokens.css';
import './styles/base.css';
import './styles/glass.css';
import './styles/finance.css';
import './styles/shell.css';
import './styles/screens.css';
import './styles/controls.css';
import './styles/charts.css';

const rootElement = document.getElementById('root');
if (!rootElement) throw new Error('Root element #root not found.');

// Installable app + offline app shell (production builds only).
registerServiceWorker();
startPressFeedback();

createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
