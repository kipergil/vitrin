import { QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Toaster } from 'sonner';
import App from './App';
import './index.css';
import { AuthProvider } from './lib/auth';
import { queryClient } from './lib/queryClient';
import { initTheme } from './lib/theme';

initTheme();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AuthProvider>
      <QueryClientProvider client={queryClient}>
        <App />
        <Toaster position="bottom-center" toastOptions={{ className: 'font-sans', style: { zIndex: 'var(--z-toast)' } }} />
      </QueryClientProvider>
    </AuthProvider>
  </StrictMode>,
);
