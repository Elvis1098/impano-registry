import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import './styles/index';
import App from './App';
import { SessionProvider } from './lib/session';
import { Toasts } from './ui/index';
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <SessionProvider>
        <Toasts>
          <App />
        </Toasts>
      </SessionProvider>
    </BrowserRouter>
  </StrictMode>,
);
