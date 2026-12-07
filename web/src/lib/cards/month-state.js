/**
 * One month's tile on the statement grid (MonthStatusGrid).
 * A card's months come judged from the server (D269); other accounts use what's on file.
 * Before the account's first statement on file, or the "Member since" its statements print
 * (D393), a month is "before": the app wasn't tracking it yet, so it isn't a missing statement
 * (D501: a new install's first bank statement turned every earlier month red). Only a gap
 * after the first statement is "missing". A month with a statement on file keeps it.
 */
export function monthState({ key, states = null, uploadedMonths, todayYM, openedOn = null }) {
  const [y, m] = key.split('-').map(Number);
  const future = todayYM <= y * 12 + m;
  let judged;
  if (states) {
    judged = states[key] ?? (future ? 'upcoming' : 'before');
  } else if (uploadedMonths.has(key)) {
    judged = 'uploaded';
  } else if (future) {
    judged = 'upcoming';
  } else {
    const first = [...uploadedMonths].sort()[0];
    judged = first && key > first ? 'missing' : 'before';
  }
  const beforeOpening = Boolean(openedOn) && key < openedOn.slice(0, 7) && judged !== 'uploaded';
  return beforeOpening ? 'before' : judged;
}
