import { Controller, type ControllerOptions } from './controller.ts';
import { startPageAgent } from './page.ts';
import { channelPort } from './protocol.ts';

/**
 * Adds signing to the voice page you own. Call it before the page's own voice code loads: many
 * libraries look up the microphone and the speech recogniser once, at the start.
 *
 *   const soundproof = attach({ connect: () => openIris({ camera, mint }), say });
 *   soundproof.start();
 *
 * `dispose()` puts the browser back as it was.
 */
export function attach(options: Omit<ControllerOptions, 'port'>): Controller {
  const { port1, port2 } = new MessageChannel();
  const detach = startPageAgent(window, channelPort(port1));
  const controller = new Controller({ ...options, port: channelPort(port2) });
  const dispose = controller.dispose.bind(controller);
  controller.dispose = () => {
    dispose();
    detach();
    port1.close();
    port2.close();
  };
  return controller;
}
