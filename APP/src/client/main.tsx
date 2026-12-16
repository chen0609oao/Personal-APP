import React from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { DataProvider } from './data/context';
import { ConfirmProvider, DraftProvider } from './components/common';
import { App } from './app/App';
import './styles/app.css';
const client = new QueryClient();
createRoot(document.getElementById('root')!).render(<React.StrictMode><QueryClientProvider client={client}><ConfirmProvider><DraftProvider><DataProvider><App/></DataProvider></DraftProvider></ConfirmProvider></QueryClientProvider></React.StrictMode>);
