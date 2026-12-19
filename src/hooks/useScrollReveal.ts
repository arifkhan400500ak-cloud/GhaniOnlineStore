import { useEffect, type RefObject } from 'react';

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function isFinePointer(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(hover: hover) and (pointer: fine)').matches;
}

/**
 * Safe, zero-data-loss motion & scroll coordinator:
 * - NEVER hides panels, tables, or records at opacity: 0. Every ERP section,
 *   row, and card is guaranteed 100% visible at all times.
 * - Drives rAF-throttled scroll progress hairline & multi-layer ambient parallax.
 * - Updates sticky topbar compact state & floating back-to-top button visibility.
 * - Triggers subtle, non-blocking slide-up entrance polish via CSS class
 *   (`reveal-entered`) without ever gating visibility on IntersectionObserver.
 * - Drives desktop cursor spotlight sheen & micro-tilt on glass cards.
 */
export function useScrollReveal(
  containerRef: RefObject<HTMLElement | null>,
  activeKey: string,
  onScrolledChange?: (scrolled: boolean, showTopBtn: boolean) => void
) {
  // 1. Scroll progress bar, topbar compact state & multi-layer ambient parallax
  useEffect(() => {
    const root = document.documentElement;
    const reduced = prefersReducedMotion();

    let rafId = 0;
    let lastScrollY = -1;
    let lastScrolled = false;
    let lastShowTop = false;

    const updateScrollVars = () => {
      rafId = 0;
      const scrollY = window.scrollY || window.pageYOffset || 0;
      const docHeight =
        document.documentElement.scrollHeight - document.documentElement.clientHeight;
      const progress = docHeight > 0 ? Math.min(1, Math.max(0, scrollY / docHeight)) : 0;

      root.style.setProperty('--scroll-progress', progress.toFixed(4));

      const isScrolled = scrollY > 18;
      const showTop = scrollY > 280;
      if (onScrolledChange && (isScrolled !== lastScrolled || showTop !== lastShowTop)) {
        lastScrolled = isScrolled;
        lastShowTop = showTop;
        onScrolledChange(isScrolled, showTop);
      }

      if (!reduced && scrollY !== lastScrollY) {
        lastScrollY = scrollY;
        const slow = Math.max(-130, Math.min(170, scrollY * 0.16));
        const mid = Math.max(-150, Math.min(150, scrollY * -0.12));
        const drift = Math.max(-68, Math.min(68, scrollY * 0.07));
        root.style.setProperty('--parallax-slow', `${slow.toFixed(2)}px`);
        root.style.setProperty('--parallax-mid', `${mid.toFixed(2)}px`);
        root.style.setProperty('--parallax-drift', `${drift.toFixed(2)}px`);

        const container = containerRef.current;
        if (container) {
          const nodes = container.querySelectorAll<HTMLElement>('[data-parallax-depth]');
          nodes.forEach((node) => {
            const speed = Number(node.dataset.parallaxDepth || '0.03');
            if (!Number.isFinite(speed) || speed === 0) return;
            const rect = node.getBoundingClientRect();
            const vh = window.innerHeight || 800;
            const deltaFromCenter = rect.top + rect.height / 2 - vh / 2;
            const rawOffset = deltaFromCenter * speed;
            const clamped = Math.max(-14, Math.min(14, rawOffset));
            node.style.setProperty('--px-offset', `${clamped.toFixed(2)}px`);
          });
        }
      }
    };

    const onScroll = () => {
      if (!rafId) rafId = window.requestAnimationFrame(updateScrollVars);
    };

    updateScrollVars();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, [containerRef, activeKey, onScrolledChange]);

  // 2. Non-blocking scroll-triggered entrance accent (elements ALWAYS stay visible)
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    // Immediately ensure every element is marked revealed so nothing can ever stay invisible
    const targets = container.querySelectorAll<HTMLElement>('[data-reveal]');
    targets.forEach((el) => {
      el.dataset.revealed = 'true';
    });

    if (prefersReducedMotion() || typeof IntersectionObserver === 'undefined') return;

    const seen = new WeakSet<Element>();
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          const el = entry.target as HTMLElement;
          if (!seen.has(el)) {
            seen.add(el);
            el.classList.add('scroll-enter-active');
          }
          observer.unobserve(el);
        });
      },
      { threshold: 0.04, rootMargin: '0px 0px 40px 0px' }
    );

    targets.forEach((el) => {
      const rect = el.getBoundingClientRect();
      if (rect.top >= (window.innerHeight || 800)) {
        observer.observe(el);
      } else {
        seen.add(el);
        el.classList.add('scroll-enter-active');
      }
    });

    return () => observer.disconnect();
  }, [containerRef, activeKey]);

  // 3. Desktop cursor spotlight sheen & micro-tilt on glass cards
  useEffect(() => {
    const container = containerRef.current;
    if (!container || prefersReducedMotion() || !isFinePointer()) return;

    const EXCLUDED_ANCESTOR = '.modal, .modalbox, .kh-sheet, .erp-sidebar, .profile-menu';
    let activeCard: HTMLElement | null = null;

    const resetCard = (card: HTMLElement | null) => {
      if (!card) return;
      card.style.removeProperty('--tilt-x');
      card.style.removeProperty('--tilt-y');
      card.dataset.spotlight = 'off';
    };

    const onPointerMove = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      const card = target?.closest<HTMLElement>('.glass-card');
      if (activeCard && activeCard !== card) {
        resetCard(activeCard);
      }
      if (!card || card.closest(EXCLUDED_ANCESTOR)) {
        activeCard = null;
        return;
      }
      activeCard = card;
      const rect = card.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      card.style.setProperty('--mx', `${x.toFixed(1)}px`);
      card.style.setProperty('--my', `${y.toFixed(1)}px`);
      card.dataset.spotlight = 'on';

      if (card.classList.contains('bento-kpi-card')) {
        const px = x / rect.width - 0.5;
        const py = y / rect.height - 0.5;
        card.style.setProperty('--tilt-x', `${(-py * 4.5).toFixed(2)}deg`);
        card.style.setProperty('--tilt-y', `${(px * 4.5).toFixed(2)}deg`);
      }
    };

    const onPointerLeave = () => {
      resetCard(activeCard);
      activeCard = null;
    };

    container.addEventListener('pointermove', onPointerMove, { passive: true });
    container.addEventListener('pointerleave', onPointerLeave);

    return () => {
      resetCard(activeCard);
      container.removeEventListener('pointermove', onPointerMove);
      container.removeEventListener('pointerleave', onPointerLeave);
    };
  }, [containerRef, activeKey]);
}
