import '@fontsource-variable/manrope';
import './style.css';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';

export const mount = (app: ReactNode) => createRoot(document.getElementById('root')!).render(app);
