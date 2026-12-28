/**
 * On a weak picture the model sometimes returns text nobody signed: the kind of line that closes a
 * captioned video. We saw "Captioned by aslcaptions.com" from an empty frame. It is never offered.
 */
const CREDITS = [
  /^(captioned|captions|subtitled|subtitles|closed captions?|transcribed|transcription|translated)\s+(by|provided)\b/i,
  /^(thanks|thank you)( so much)? for watching\b/i,
  /^(please )?(like and )?subscribe\b/i,
  /^(https?:\/\/|www\.)\S+$/i,
];

export function isJunk(text: string): boolean {
  const t = text.trim();
  return !/[\p{L}\p{N}]/u.test(t) || CREDITS.some((r) => r.test(t));
}
