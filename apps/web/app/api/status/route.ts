export const dynamic = 'force-dynamic';

/** Whether the live demo can start a call, for the page to say so before asking for a camera. */
export function GET() {
  return Response.json({ open: process.env.DEMO_PAUSED !== '1' }, { headers: { 'cache-control': 'no-store' } });
}
