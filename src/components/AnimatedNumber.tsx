import React, { useEffect, useRef, useState } from 'react';
import { formatPKR } from '../utils/calculations';

interface AnimatedPKRProps {
  value: number;
  duration?: number;
  className?: string;
  id?: string;
  style?: React.CSSProperties;
}

/**
 * Smoothly rolls a live numeric PKR figure using requestAnimationFrame and
 * quartic ease-out. Always settles on the exact real Firestore value and
 * respects prefers-reduced-motion.
 */
export const AnimatedPKR: React.FC<AnimatedPKRProps> = ({
  value,
  duration = 750,
  className,
  id,
  style,
}) => {
  const safeTarget = Number.isFinite(value) ? value : 0;
  const [display, setDisplay] = useState<number>(() => {
    if (
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      return safeTarget;
    }
    return 0;
  });
  const currentRef = useRef<number>(display);

  useEffect(() => {
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      currentRef.current = safeTarget;
      setDisplay(safeTarget);
      return;
    }

    const from = currentRef.current;
    const to = safeTarget;
    if (Math.abs(to - from) < 0.5) {
      currentRef.current = to;
      setDisplay(to);
      return;
    }

    let rafId = 0;
    const start = performance.now();

    const step = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      // Quartic ease-out for silky deceleration into exact PKR figure
      const eased = 1 - Math.pow(1 - t, 4);
      const val = from + (to - from) * eased;
      currentRef.current = val;
      setDisplay(val);
      if (t < 1) {
        rafId = window.requestAnimationFrame(step);
      } else {
        currentRef.current = to;
        setDisplay(to);
      }
    };

    rafId = window.requestAnimationFrame(step);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [safeTarget, duration]);

  return (
    <span id={id} className={className} style={style}>
      {formatPKR(Math.round(display))}
    </span>
  );
};

interface AnimatedPercentProps {
  value: number;
  duration?: number;
  className?: string;
}

export const AnimatedPercent: React.FC<AnimatedPercentProps> = ({
  value,
  duration = 700,
  className,
}) => {
  const safeTarget = Number.isFinite(value) ? value : 0;
  const [display, setDisplay] = useState<number>(safeTarget);
  const currentRef = useRef<number>(safeTarget);

  useEffect(() => {
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      currentRef.current = safeTarget;
      setDisplay(safeTarget);
      return;
    }
    const from = currentRef.current;
    const to = safeTarget;
    if (from === to) return;

    let rafId = 0;
    const start = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 4);
      const val = from + (to - from) * eased;
      currentRef.current = val;
      setDisplay(val);
      if (t < 1) rafId = window.requestAnimationFrame(step);
      else {
        currentRef.current = to;
        setDisplay(to);
      }
    };
    rafId = window.requestAnimationFrame(step);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [safeTarget, duration]);

  return <span className={className}>{Math.round(display)}%</span>;
};
