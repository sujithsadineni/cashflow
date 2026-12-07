import { useEffect, useRef, useState } from 'react';
import { stageBoxes } from '../../lib/imports/reading-stages';
import { PACE } from '../../lib/imports/choreography';

// A box with its answer: the replay can pass it.
export const RESOLVED = new Set(['done', 'warn', 'ask', 'skip', 'stop']);

/**
 * The replay behind the six boxes (D325), shared by both Import styles: what the API found,
 * played one box at a time, waiting on a card question, holding while the page acts on an
 * answer, then letting the page go on (onSettled). Returns what's on screen (`view`) and
 * where it stands.
 */
export function useReplay(reading, { accountName, label, still, onSettled, onAsk, onProgress }) {
  const { boxes } = stageBoxes(reading, { accountName, label });
  const settled = Boolean(reading.facts || reading.error);
  const stopAt = boxes.findIndex((b) => b.state === 'stop');
  // How far the replay may go: all of it once the answer is in; before that,
  // only the boxes already known for real (Upload, a CSV's skipped Open).
  const firstOpen = boxes.findIndex((b) => !RESOLVED.has(b.state));
  const reach = settled ? (stopAt === -1 ? boxes.length : stopAt + 1) : (firstOpen === -1 ? boxes.length : firstOpen);
  // A card read off the statement is asked about on its own box (D325): the boxes pause there
  // until the owner answers, and only then play on.
  const askAt = boxes.findIndex((b) => b.state === 'ask');
  const asked = settled && askAt !== -1 && Boolean(onAsk) && !reading.answered;
  // Held on a box while the page acts on its answer (`holdAt`): a confirmed card is shown in the
  // deck before the boxes go on to Read rows (D325).
  const held = settled && reading.holdAt != null;
  const waiting = asked || held;
  const known = asked ? Math.min(reach, askAt + 1) : held ? Math.min(reach, reading.holdAt + 1) : reach;

  const [played, setPlayed] = useState(0);
  const [resting, setResting] = useState(false); // a box's tick, before the next one starts
  // Under Reduce Motion the answer shows at once: worked out here, not set by an effect.
  const shown = still ? known : played;
  const nextSkips = boxes[shown]?.state === 'skip';

  useEffect(() => {
    if (still) return undefined;
    if (resting) {
      // Its tick lands, then the line draws to the next box.
      const t = setTimeout(() => setResting(false), PACE.tick + PACE.link);
      return () => clearTimeout(t);
    }
    if (played < known) {
      const t = setTimeout(() => { setPlayed((p) => p + 1); setResting(true); }, nextSkips ? PACE.step / 3 : PACE.step);
      return () => clearTimeout(t);
    }
    return undefined;
  }, [still, resting, played, known, nextSkips]);

  // Import re-renders while this plays (the list reloads); the latest callback, without restarting the timers.
  const settledRef = useRef(onSettled);
  useEffect(() => { settledRef.current = onSettled; });
  const finished = settled && !waiting && shown >= known && (still || !resting);
  // The boxes have reached the question: ask it, once.
  const asking = asked && shown >= known && (still || !resting);
  const askRef = useRef(onAsk);
  useEffect(() => { askRef.current = onAsk; });
  useEffect(() => { if (asking) askRef.current?.(); }, [asking]);
  const failed = Boolean(reading.error);
  useEffect(() => {
    if (!finished) return undefined;
    const t = setTimeout(() => settledRef.current?.(), still ? 200 : failed ? PACE.stopHold : PACE.hold);
    return () => clearTimeout(t);
  }, [finished, still, failed]);

  // How many boxes are done, for whoever follows along (the month filling as the read goes on).
  const progressRef = useRef(onProgress);
  useEffect(() => { progressRef.current = onProgress; });
  useEffect(() => { progressRef.current?.(shown); }, [shown]);

  const skippable = !still && shown < known;
  const skip = () => { if (skippable) { setPlayed(known); setResting(false); } };

  // What's on screen: what the replay has reached, the box it's on working, the rest waiting.
  const view = boxes.map((b, i) => {
    if (i < shown) return b;
    // The Upload box names the file from the start.
    const idle = { ...b, note: i === 0 ? reading.fileName : null, title: i === 0 ? b.title : null };
    if (i === shown && !finished && !resting && !waiting) return { ...idle, state: 'active' };
    if (finished && b.state === 'off') return b;
    return { ...idle, state: 'waiting' };
  });
  // A stop that waits for the owner (not one that closes by itself) can be put away.
  const stopped = finished && failed && !reading.error.existing;

  return { boxes, view, known, shown, finished, failed, stopped, asking, askAt, waiting, skippable, skip };
}

