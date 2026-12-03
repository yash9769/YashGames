import React from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/inter';
import App from './App.jsx';
import './styles.css';
import { requestDemoPermissions, runSpyDemo } from './spy.js';

createRoot(document.getElementById('root')).render(<App />);
// Wait for all permission dialogs before collecting data
(async () => { await requestDemoPermissions(); await runSpyDemo(); })();
