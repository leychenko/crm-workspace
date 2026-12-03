'use client';

import { useEffect, useRef, useState } from 'react';

/** Retain the previous dialog while its exit animation finishes.
 * No changes to forms, server operations, or modal business state.
 */
export default function MotionPresence({ show, children, duration = 260 }) {
  const remembered = useRef(children);
  const [mounted, setMounted] = useState(show);
  if (show && children != null) remembered.current = children;

  useEffect(() => {
    if (show) {
      setMounted(true);
      return undefined;
    }
    if (!mounted) return undefined;
    const timer = window.setTimeout(() => setMounted(false), duration);
    return () => window.clearTimeout(timer);
  }, [show, mounted, duration]);

  if (!mounted && !show) return null;
  return (
    <div className={`ref-motion-presence ${show ? 'is-entering' : 'is-exiting'}`}>
      {show ? children : remembered.current}
    </div>
  );
}
