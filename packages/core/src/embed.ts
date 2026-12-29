import { startPageAgent } from './page.ts';
import { framePort } from './protocol.ts';

/**
 * The one line a site adds when it wants to work inside a Soundproof frame without the extension:
 * <script src="soundproof-page.js"></script>, before its own scripts.
 */
if (window.parent !== window) startPageAgent(window, framePort(window, () => window.parent, window.location.origin));
