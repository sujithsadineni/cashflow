import { useCallback, useState } from 'react';
import { usePlacement } from './use-popover';

/**
 * Location's popover state for one trigger (D474): [open, place, openIt, close]. Placement is
 * measured from the click that opens it, as the Dropdown's is, so the first frame is in place.
 */
export function useLocationPopover(triggerRef) {
  const [open, setOpen] = useState(false);
  const [place, update] = usePlacement(open, triggerRef, 400, 'end');
  const openIt = () => { update(); setOpen(true); };
  const close = useCallback(() => setOpen(false), []);
  return [open, place, openIt, close];
}
