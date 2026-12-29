import '@fontsource-variable/manrope';
import type { Metadata, Viewport } from 'next';
import './globals.css';

const title = 'Soundproof: sign to it, it signs back';
const description = 'Sign ASL to a website that only listens. You check the English, the site hears speech, and its answer comes back as text and ASL.';

export const metadata: Metadata = {
  metadataBase: new URL('https://soundproof-seven.vercel.app'),
  title: { default: title, template: '%s · Soundproof' },
  description,
  openGraph: { title, description, type: 'website', images: '/og.png' },
  twitter: { card: 'summary_large_image' },
};
export const viewport: Viewport = { themeColor: '#1e7a8b' };

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <a className="skip" href="#main">Skip to content</a>
        {children}
      </body>
    </html>
  );
}
