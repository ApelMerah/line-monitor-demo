import { useEffect, useState } from 'react';

/** True when the viewport is phone-width; re-evaluated on resize. */
export function useNarrow(limit = 760) {
  const [narrow, setNarrow] = useState(() => window.innerWidth <= limit);
  useEffect(() => {
    const on = () => setNarrow(window.innerWidth <= limit);
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, [limit]);
  return narrow;
}
