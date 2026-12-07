import React from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App.jsx';

createRoot(document.getElementById('root')).render(<App />);

// Debug handle (used by automated UI checks).
import { useStore } from './store.js';
window.__lnStore = useStore;
