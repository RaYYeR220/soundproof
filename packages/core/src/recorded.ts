import { WAITING_LINE } from './controller.ts';

/**
 * The waiting line is always the same sentence, and it is needed at a moment that can't wait for a voice
 * to be made. So it can ship as a file. Anything else, or a file that won't load, goes to `say`.
 */
export const recorded = (url: string, say: (text: string) => Promise<ArrayBuffer>) => async (text: string): Promise<ArrayBuffer> => {
  const file = text === WAITING_LINE ? await fetch(url).catch(() => null) : null;
  return file?.ok ? file.arrayBuffer() : say(text);
};
