"use client";

import { useEffect, useRef, useState } from "react";

/** Reserve the normal layout, but only run decorations near the visible viewport. */
export function useEffectsInViewport<T extends HTMLElement>(enabled = true) {
  const ref = useRef<T>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const element = ref.current;
    if (!element || !enabled) {
      setVisible(false);
      return;
    }
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), {
      rootMargin: "80px 0px",
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [enabled]);

  return { ref, visible: enabled && visible };
}
