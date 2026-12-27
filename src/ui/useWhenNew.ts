import { useState } from 'react';

/**
 * Runs `reset` when `of` is not the same as at the last drawing, before anything is drawn. For what belongs to the entry
 * that is shown, such as half typed text: `reset` clears it with the setters of the component itself. An effect comes too
 * late for that. The fields of another entry then hold the old text for a moment, and a key pressed in it saves that text there.
 */
export function useWhenNew(of: unknown, reset: () => void) {
  const [was, setWas] = useState({ of });
  if (was.of !== of) {
    setWas({ of });
    reset();
  }
}
