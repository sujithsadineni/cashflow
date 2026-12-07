/**
 * Why a read stopped, in the household's words (New style, Nov 25). The API's messages are
 * written for whoever runs the server ("ANTHROPIC_API_KEY is not set in api/.env"); this says
 * what happened and what would work. Anything not listed passes through unchanged.
 */
const WORDS = [
  [/ANTHROPIC_API_KEY/i, 'Claude isn’t set up on this computer yet (no Claude key), so nothing was sent. Add the key, then try again.'],
  [/No transactions page found/i, 'The free reader couldn’t find its transactions. If this is an activity list, the monthly statement from the bank reads free; or let Claude read this one.'],
  [/File has no data rows/i, 'This CSV is empty: no rows under its header.'],
  [/Could not find a date column/i, 'This CSV has no date column the reader recognises, so it can’t tell when each row happened.'],
];

/** A file that isn't a statement (D502): nothing to offer Claude. */
export const notAStatement = (message) => /doesn.t look like a bank statement/i.test(message ?? '');

export function friendlyStop(message) {
  if (!message) return message;
  const hit = WORDS.find(([pattern]) => pattern.test(message));
  return hit ? hit[1] : message.replace(/^Local parsing failed: /, '');
}
