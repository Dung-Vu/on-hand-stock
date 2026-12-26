import { useEffect, useLayoutEffect, useRef, useState } from 'react';

/** Khớp --bar trong tokens.css. */
export const BAR_HEIGHT = 60;

interface FocusSpot {
  key: string;
  selection: [number | null, number | null] | null;
}

function readFocusSpot(): FocusSpot | null {
  const node = document.activeElement;
  if (!(node instanceof HTMLElement) || !node.dataset.focusKey) return null;
  return {
    key: node.dataset.focusKey,
    selection: node instanceof HTMLInputElement ? [node.selectionStart, node.selectionEnd] : null,
  };
}

/**
 * Thanh gọn hiện khi hàng kho đã cuộn khuất. Ô tìm và nút kho có hai bản, nên đổi bản thì
 * chuyển luôn chỗ đang gõ sang bản đang hiện.
 */
export function useStuckBar(enabled: boolean) {
  const [stuck, setStuck] = useState(false);
  const topRef = useRef<HTMLDivElement>(null);
  const rowRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const spotRef = useRef<FocusSpot | null>(null);

  useEffect(() => {
    const row = rowRef.current;
    if (!enabled || !row) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry) return;
        spotRef.current = readFocusSpot();
        setStuck(!entry.isIntersecting && entry.boundingClientRect.top < BAR_HEIGHT);
      },
      { rootMargin: `-${BAR_HEIGHT}px 0px 0px` }
    );
    observer.observe(row);
    return () => {
      observer.disconnect();
      setStuck(false);
    };
  }, [enabled]);

  useLayoutEffect(() => {
    const spot = spotRef.current;
    spotRef.current = null;
    if (!spot) return;
    const places = stuck ? [barRef.current] : [topRef.current, rowRef.current];
    const target = places
      .flatMap((place) => [...(place?.querySelectorAll<HTMLElement>('[data-focus-key]') ?? [])])
      .find((node) => node.dataset.focusKey === spot.key);
    target?.focus({ preventScroll: true });
    if (spot.selection && target instanceof HTMLInputElement) {
      target.setSelectionRange(...spot.selection);
    }
  }, [stuck]);

  return { stuck, topRef, rowRef, barRef };
}
