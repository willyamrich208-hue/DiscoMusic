import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  void navigator.serviceWorker
    .getRegistrations()
    .then((registrations) => {
      registrations.forEach((registration) => {
        void registration.unregister();
      });
    })
    .catch(() => {});
}

if (typeof window !== 'undefined' && 'caches' in window) {
  void window.caches
    .keys()
    .then((keys) => {
      keys.forEach((key) => {
        void window.caches.delete(key);
      });
    })
    .catch(() => {});
}

createRoot(document.getElementById('root')!).render(<App />);
