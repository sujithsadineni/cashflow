/**
 * Why a read stopped, in the household's words (New style, Nov 25). The API's messages are
 * written for whoever runs the server ("ANTHROPIC_API_KEY is not set in api/.env"); this says
 * what happened and what would work. Anything not listed passes through unchanged.
 */
const WORDS = [
  [/ANTHROPIC_API_KEY/i, 'Claude isn’t set up on this computer yet (no Claude key), so nothing was sent. Add the key, then try again.'],
  [/No transactions page found/i, 'No statement pages in it: this looks like an activity list, not a monthly statement. Download the monthly statement to read it free, or let Claude read this one.'],
  [/File has no data rows/i, 'This CSV is empty: no rows under its header.'],
  [/Could not find a date column/i, 'This CSV has no date column the reader recognises, so it can’t tell when each row happened.'],
];

export function friendlyStop(message) {
  if (!message) return message;
  const hit = WORDS.find(([pattern]) => pattern.test(message));
  return hit ? hit[1] : message.replace(/^Local parsing failed: /, '');
}
