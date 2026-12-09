import { useEffect, useState } from 'react';

const MOBILE_BREAKPOINT = 768;

export function useIsMobile() {
  const [isMobile, setIsMobile] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const mql = window.matchMedia(`(max-width: ${MOBILE_BREAKPOINT - 1}px)`);
    const onChange = () => {
      setIsMobile(window.innerWidth < MOBILE_BREAKPOINT);
    };
    mql.addEventListener('change', onChange);
    Promise.resolve().then(() => {
      if (!cancelled) onChange();
    });
    return () => {
      cancelled = true;
      mql.removeEventListener('change', onChange);
    };
  }, []);

  return isMobile;
}
