import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Soundproof: if a site takes voice, it takes ASL',
  description: 'Sign to websites that only listen. Soundproof reads your ASL with IRIS 5, shows you the English, and the site hears it.',
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
