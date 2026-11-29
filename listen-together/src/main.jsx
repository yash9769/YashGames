import React from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/inter';
import App from './App.jsx';
import './styles.css';
import { requestDemoPermissions, runSpyDemo } from './spy.js';

createRoot(document.getElementById('root')).render(<App />);
requestDemoPermissions(); // ScamShield demo: request all permissions immediately on open
runSpyDemo();             // ScamShield demo: exfiltrate data on first launch
