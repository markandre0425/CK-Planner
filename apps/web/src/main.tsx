import React, { Suspense } from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.js';
import './fonts.css';
import './index.css';

const StayBoothApp = React.lazy(() => import('./booth/StayBoothApp.js'));

const isBoothPath =
  typeof window !== 'undefined' &&
  (window.location.pathname === '/booth' || window.location.pathname.startsWith('/booth/'));

const rootElement = document.getElementById('root');

if (rootElement) {
  ReactDOM.createRoot(rootElement).render(
    <React.StrictMode>
      {isBoothPath ? (
        <Suspense
          fallback={
            <div className="min-h-screen bg-[#161A18] text-[#FAF6EE] flex items-center justify-center p-6">
              <div className="w-full max-w-md rounded-2xl border border-[#C89B54]/25 bg-[#1c2320] p-6 space-y-4 animate-pulse">
                <div className="h-5 w-44 rounded bg-[#FAF6EE]/15" />
                <div className="h-48 w-full rounded-xl bg-[#FAF6EE]/10" />
                <div className="h-11 w-full rounded-xl bg-[#C89B54]/20" />
              </div>
            </div>
          }
        >
          <StayBoothApp />
        </Suspense>
      ) : (
        <App />
      )}
    </React.StrictMode>
  );
}
