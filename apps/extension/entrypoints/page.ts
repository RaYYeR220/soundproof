import { channelPort, type Port, startPageAgent } from 'soundproof';

/** Page half, in the site's own world. Its stand-ins have to be in place before the site looks for them. */
export default defineUnlistedScript(() => {
  const mark = Symbol.for('soundproof');
  const w = window as any;
  if (w[mark]) return;
  Object.defineProperty(w, mark, { value: true });

  let port: Port | undefined;
  const waiting: [unknown, Transferable[] | undefined][] = [];
  const subs = new Set<(m: any) => void>();
  window.addEventListener('message', function take(e) {
    if (port || e.source !== window || e.data?.soundproof !== 'port' || !e.ports[0]) return;
    e.stopImmediatePropagation();
    window.removeEventListener('message', take);
    port = channelPort(e.ports[0]);
    port.listen((m) => subs.forEach((cb) => cb(m)));
    for (const [m, t] of waiting.splice(0)) port.post(m, t);
  });
  startPageAgent(window, {
    post: (m, t) => (port ? port.post(m, t) : void waiting.push([m, t])),
    listen(cb) {
      subs.add(cb);
      return () => void subs.delete(cb);
    },
  });
  window.dispatchEvent(new Event('soundproof:here'));
});
