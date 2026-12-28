import Link from 'next/link';

export default function Home() {
  return (
    <main style={{ padding: 48 }}>
      <h1>If a site takes voice, it takes ASL.</h1>
      <Link href="/try">Try it</Link>
    </main>
  );
}
