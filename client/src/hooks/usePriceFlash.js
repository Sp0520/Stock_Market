import { useEffect, useRef, useState } from 'react';

/**
 * Returns 'up' | 'down' | null briefly whenever a numeric price ticks higher or lower.
 */
export function usePriceFlash(price, durationMs = 650) {
  const prevRef = useRef(price);
  const [flash, setFlash] = useState(null);

  useEffect(() => {
    const prev = prevRef.current;
    prevRef.current = price;
    if (typeof prev !== 'number' || typeof price !== 'number' || prev === price) return undefined;

    setFlash(price > prev ? 'up' : 'down');
    const timer = setTimeout(() => setFlash(null), durationMs);
    return () => clearTimeout(timer);
  }, [price, durationMs]);

  return flash;
}
