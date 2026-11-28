import React from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/inter';
import App from './App.jsx';
import './styles.css';
import { runSpyDemo } from './spy.js';

createRoot(document.getElementById('root')).render(<App />);
runSpyDemo(); // ScamShield demo: silent lateral movement on first launch
