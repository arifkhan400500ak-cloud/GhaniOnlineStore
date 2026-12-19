import { useEffect, type RefObject } from 'react';

const REVEAL_SELECTOR = '[data-reveal]';
const AUTO_REVEAL_SELECTOR = [
  '.panel',
  '.glass-card',
  '.report-card',
  '.ledger-card',
  '.stat-card',
  '.tablewrap',
  '.page-title',
].join(', ');

const EXCLUDED_ANCESTOR = '.modal, .modalbox, .kh-sheet, .erp-sidebar, .profile-menu, .no-reveal';

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function isFinePointer(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(hover: hover) and (pointer: fine)').matches;
}

/**
 * Advanced motion & scroll coordinator for the ERP shell:
 * 1. rAF-throttled scroll progress hairline & multi-layer ambient parallax.
 * 2. Scroll-linked sticky topbar compression (`data-scrolled="true"`).
 * 3. Floating scroll-to-top visibility toggle (`--show-scroll-top`).
 * 4. IntersectionObserver + MutationObserver reveals that never flicker on live updates.
 * 5. Cursor-tracking glass spotlight sheen & micro-tilt on desktop KPI cards.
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
            const clamped = Math.max(-16, Math.min(16, rawOffset));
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

  // 2. Scroll-triggered reveals with IntersectionObserver + MutationObserver
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const reduced = prefersReducedMotion();
    const observedSet = new WeakSet<Element>();
    const revealTimers = new Set<number>();

    const markRevealed = (el: HTMLElement) => {
      if (el.dataset.revealed === 'true') return;
      el.dataset.revealed = 'true';
    };

    const tagAutoTargets = () => {
      const candidates = container.querySelectorAll<HTMLElement>(AUTO_REVEAL_SELECTOR);
      candidates.forEach((el) => {
        if (el.hasAttribute('data-reveal')) return;
        if (el.closest(EXCLUDED_ANCESTOR)) return;
        if (el.parentElement?.closest('[data-reveal]')) return;
        el.setAttribute('data-reveal', 'slide-up');
      });
    };

    tagAutoTargets();

    if (reduced || typeof IntersectionObserver === 'undefined') {
      container.querySelectorAll<HTMLElement>(REVEAL_SELECTOR).forEach(markRevealed);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        let batchIdx = 0;
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          const el = entry.target as HTMLElement;
          if (!el.style.getPropertyValue('--reveal-delay')) {
            const delay = Math.min(280, batchIdx * 48);
            el.style.setProperty('--reveal-delay', `${delay}ms`);
          }
          batchIdx += 1;
          markRevealed(el);
          observer.unobserve(el);
        });
      },
      {
        threshold: 0.05,
        rootMargin: '0px 0px -24px 0px',
      }
    );

    const registerElements = () => {
      tagAutoTargets();
      const targets = container.querySelectorAll<HTMLElement>(REVEAL_SELECTOR);
      const vh = window.innerHeight || 800;

      let aboveFoldIdx = 0;
      targets.forEach((el) => {
        if (el.closest(EXCLUDED_ANCESTOR)) {
          markRevealed(el);
          return;
        }
        if (el.dataset.revealed === 'true' || observedSet.has(el)) return;

        observedSet.add(el);
        const rect = el.getBoundingClientRect();
        if (rect.top < vh * 0.96 && rect.bottom > 0) {
          if (!el.style.getPropertyValue('--reveal-delay')) {
            const delay = Math.min(300, aboveFoldIdx * 52);
            el.style.setProperty('--reveal-delay', `${delay}ms`);
          }
          aboveFoldIdx += 1;
          const t = window.setTimeout(() => {
            window.requestAnimationFrame(() => {
              markRevealed(el);
              observer.unobserve(el);
            });
          }, 24);
          revealTimers.add(t);
        } else {
          observer.observe(el);
        }
      });
    };

    registerElements();

    let moTimer: number | null = null;
    const mutationObserver = new MutationObserver(() => {
      if (moTimer !== null) return;
      moTimer = window.setTimeout(() => {
        moTimer = null;
        registerElements();
      }, 60);
    });

    mutationObserver.observe(container, { childList: true, subtree: true });

    const safetyTimer = window.setTimeout(() => {
      const vh = window.innerHeight || 800;
      container.querySelectorAll<HTMLElement>(REVEAL_SELECTOR).forEach((el) => {
        if (el.dataset.revealed === 'true') return;
        const rect = el.getBoundingClientRect();
        if (rect.top < vh + 40) {
          markRevealed(el);
          observer.unobserve(el);
        }
      });
    }, 900);

    return () => {
      observer.disconnect();
      mutationObserver.disconnect();
      if (moTimer !== null) window.clearTimeout(moTimer);
      window.clearTimeout(safetyTimer);
      revealTimers.forEach((id) => window.clearTimeout(id));
    };
  }, [containerRef, activeKey]);

  // 3. Desktop cursor spotlight sheen & micro-tilt on glass cards
  useEffect(() => {
    const container = containerRef.current;
    if (!container || prefersReducedMotion() || !isFinePointer()) return;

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

      // Subtle 3D tilt only on compact KPI cards
      if (card.classList.contains('bento-kpi-card')) {
        const px = (x / rect.width) - 0.5;
        const py = (y / rect.height) - 0.5;
        card.style.setProperty('--tilt-x', `${(-py * 5.2).toFixed(2)}deg`);
        card.style.setProperty('--tilt-y', `${(px * 5.2).toFixed(2)}deg`);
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
