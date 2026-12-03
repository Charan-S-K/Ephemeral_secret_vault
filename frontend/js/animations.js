/* ==========================================================================
   Animation Orchestrator — Ephemeral Secret Vault
   Reproduces the Dribbble reference's border-trace + percentage entrance,
   staggered typography/card reveal, atmospheric pointer parallax, glass card
   spotlight, loading energy sweep, and panel transitions—without touching or
   blocking any application logic or user interactions.
   ========================================================================== */

(() => {
  'use strict';

  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;

  const vaultFrame = document.querySelector('.vault-frame');
  const introOverlay = document.querySelector('.frame-intro-overlay');
  const traceRect = document.querySelector('.frame-trace-rect');
  const progressCounter = document.querySelector('.frame-progress-counter');
  const sceneForest = document.querySelector('.scene-forest');
  const sceneMistA = document.querySelector('.scene-mist.mist-a');
  const sceneMistB = document.querySelector('.scene-mist.mist-b');
  const vaultCard = document.querySelector('.vault-card');

  const siteHeader = document.querySelector('.site-header');
  const heroLines = Array.from(document.querySelectorAll('.hero-title span'));
  const heroDesc = document.querySelector('.hero-description');
  const heroBadge = document.querySelector('.hero-trust-badge');

  const EXPO_EASE = 'cubic-bezier(0.16, 1, 0.3, 1)';

  /* ------------------------------------------------------------------------
     Sync SVG perimeter rect to the exact responsive border-radius of .vault-frame
     ------------------------------------------------------------------------ */
  function syncTraceGeometry() {
    if (!vaultFrame || !traceRect) return;
    const rect = vaultFrame.getBoundingClientRect();
    const radius = parseFloat(getComputedStyle(vaultFrame).borderTopLeftRadius) || 28;
    const w = Math.max(1, rect.width - 1);
    const h = Math.max(1, rect.height - 1);
    const r = Math.min(radius, w / 2, h / 2);

    traceRect.setAttribute('x', '0.5');
    traceRect.setAttribute('y', '0.5');
    traceRect.setAttribute('width', w.toFixed(1));
    traceRect.setAttribute('height', h.toFixed(1));
    traceRect.setAttribute('rx', r.toFixed(1));
    traceRect.setAttribute('ry', r.toFixed(1));
  }

  /* ------------------------------------------------------------------------
     Sequence 1: Reference Border-Trace (0% -> 100%) + Staggered Hero Reveal
     Never blocks clicks, typing, or scrolling; immediately settles on input.
     ------------------------------------------------------------------------ */
  function runIntroSequence() {
    if (prefersReducedMotion || !vaultFrame) {
      if (introOverlay) introOverlay.style.display = 'none';
      return;
    }

    syncTraceGeometry();
    window.addEventListener('resize', syncTraceGeometry, { passive: true });

    const activeAnimations = [];
    let introCancelled = false;
    let rafId = null;

    const anim = (el, keyframes, options) => {
      if (!el || typeof el.animate !== 'function') return null;
      const instance = el.animate(keyframes, { fill: 'both', ...options });
      activeAnimations.push(instance);
      return instance;
    };

    // Show overlay and temporarily soften static frame border so the drawn trace leads
    if (introOverlay) {
      introOverlay.classList.add('is-active');
    }
    vaultFrame.style.borderColor = 'rgba(255, 255, 255, 0.06)';

    const traceDuration = 860;

    // 1) Perimeter border trace (0% -> 100%)
    if (traceRect) {
      anim(
        traceRect,
        [{ strokeDashoffset: 1000 }, { strokeDashoffset: 0 }],
        { duration: traceDuration, easing: EXPO_EASE }
      );
    }

    // 2) Subtle forest zoom settle matching the video backdrop settle
    if (sceneForest) {
      anim(
        sceneForest,
        [{ transform: 'scale(1.045)' }, { transform: 'scale(1)' }],
        { duration: 1200, easing: EXPO_EASE }
      );
    }

    // 3) Counter 0% -> 100% synced with trace
    const startTime = performance.now();
    const tickCounter = (now) => {
      if (introCancelled) return;
      const rawT = Math.min(1, (now - startTime) / traceDuration);
      const eased = 1 - Math.pow(1 - rawT, 3);
      const pct = Math.round(eased * 100);
      if (progressCounter) {
        progressCounter.textContent = `${pct}%`;
      }
      if (rawT < 1) {
        rafId = requestAnimationFrame(tickCounter);
      } else {
        vaultFrame.style.borderColor = '';
        if (introOverlay) {
          introOverlay.classList.add('is-completing');
          setTimeout(() => {
            introOverlay.classList.remove('is-active');
            introOverlay.style.display = 'none';
          }, 360);
        }
      }
    };
    rafId = requestAnimationFrame(tickCounter);

    // 4) Staggered UI Choreography (starts smoothly as border nears completion)
    anim(
      siteHeader,
      [
        { opacity: 0, transform: 'translateY(-10px)' },
        { opacity: 1, transform: 'translateY(0)' },
      ],
      { duration: 540, delay: 520, easing: EXPO_EASE }
    );

    heroLines.forEach((line, idx) => {
      anim(
        line,
        [
          { opacity: 0, transform: 'translateY(26px)' },
          { opacity: 1, transform: 'translateY(0)' },
        ],
        { duration: 640, delay: 620 + idx * 85, easing: EXPO_EASE }
      );
    });

    anim(
      heroDesc,
      [
        { opacity: 0, transform: 'translateY(16px)' },
        { opacity: 1, transform: 'translateY(0)' },
      ],
      { duration: 580, delay: 800, easing: EXPO_EASE }
    );

    anim(
      heroBadge,
      [
        { opacity: 0, transform: 'translateY(16px)' },
        { opacity: 1, transform: 'translateY(0)' },
      ],
      { duration: 580, delay: 890, easing: EXPO_EASE }
    );

    anim(
      vaultCard,
      [
        { opacity: 0, transform: 'translateY(24px) scale(0.985)' },
        { opacity: 1, transform: 'translateY(0) scale(1)' },
      ],
      { duration: 660, delay: 700, easing: EXPO_EASE }
    );

    // Immediate interaction safety: if the user types or clicks early, settle immediately
    const cleanupListeners = () => {
      document.removeEventListener('keydown', fastForwardIntro, { capture: true });
      document.removeEventListener('pointerdown', fastForwardIntro, { capture: true });
    };

    const longest = activeAnimations[activeAnimations.length - 1];
    if (longest) {
      longest.finished
        .then(() => {
          introCancelled = true;
          cleanupListeners();
          activeAnimations.forEach((a) => {
            try {
              a.commitStyles?.();
              a.cancel();
            } catch {
              a.cancel();
            }
          });
          // Clear any inline transforms committed during entrance so CSS hover/animations work freely
          [siteHeader, ...heroLines, heroDesc, heroBadge, vaultCard, sceneForest].forEach((el) => {
            if (el) {
              el.style.opacity = '';
              el.style.transform = '';
            }
          });
        })
        .catch(() => {});
    }

    const fastForwardIntro = () => {
      if (introCancelled) return;
      introCancelled = true;
      cleanupListeners();
      if (rafId) cancelAnimationFrame(rafId);
      vaultFrame.style.borderColor = '';
      if (introOverlay) {
        introOverlay.classList.remove('is-active', 'is-completing');
        introOverlay.style.display = 'none';
      }
      activeAnimations.forEach((a) => {
        try {
          a.finish();
          a.cancel();
        } catch {
          a.cancel();
        }
      });
      [siteHeader, ...heroLines, heroDesc, heroBadge, vaultCard, sceneForest].forEach((el) => {
        if (el) {
          el.style.opacity = '';
          el.style.transform = '';
        }
      });
    };

    document.addEventListener('keydown', fastForwardIntro, { once: true, capture: true });
    document.addEventListener('pointerdown', fastForwardIntro, { once: true, capture: true });
  }

  /* ------------------------------------------------------------------------
     Sequence 2: Desktop Pointer Parallax + Glass Card Spotlight
     ------------------------------------------------------------------------ */
  function initPointerAtmosphere() {
    if (prefersReducedMotion || !finePointer) return;

    let targetX = 0;
    let targetY = 0;
    let currentX = 0;
    let currentY = 0;
    let rafActive = false;

    const updateParallax = () => {
      currentX += (targetX - currentX) * 0.08;
      currentY += (targetY - currentY) * 0.08;

      if (sceneForest) {
        sceneForest.style.setProperty('--scene-px', `${(currentX * -10).toFixed(2)}px`);
        sceneForest.style.setProperty('--scene-py', `${(currentY * -7).toFixed(2)}px`);
      }
      if (sceneMistA) {
        sceneMistA.style.translate = `${(currentX * 14).toFixed(2)}px ${(currentY * 4).toFixed(2)}px`;
      }
      if (sceneMistB) {
        sceneMistB.style.translate = `${(currentX * -18).toFixed(2)}px ${(currentY * -5).toFixed(2)}px`;
      }

      if (Math.abs(targetX - currentX) > 0.002 || Math.abs(targetY - currentY) > 0.002) {
        requestAnimationFrame(updateParallax);
      } else {
        rafActive = false;
      }
    };

    window.addEventListener(
      'pointermove',
      (e) => {
        targetX = e.clientX / window.innerWidth - 0.5;
        targetY = e.clientY / window.innerHeight - 0.5;
        if (!rafActive) {
          rafActive = true;
          requestAnimationFrame(updateParallax);
        }

        if (vaultCard) {
          const rect = vaultCard.getBoundingClientRect();
          const gx = ((e.clientX - rect.left) / rect.width) * 100;
          const gy = ((e.clientY - rect.top) / rect.height) * 100;
          vaultCard.style.setProperty('--card-glow-x', `${gx.toFixed(1)}%`);
          vaultCard.style.setProperty('--card-glow-y', `${gy.toFixed(1)}%`);
        }
      },
      { passive: true }
    );
  }

  /* ------------------------------------------------------------------------
     Sequence 3: Panel Switch Stagger & Busy Loading Sweep Observer
     Watches DOM attributes set by app.js / retrieve.js without modifying them.
     ------------------------------------------------------------------------ */
  function initStateObservers() {
    if (!vaultCard) return;

    // 1) Sync .is-busy class on .vault-card whenever a primary submit/reveal button enters .is-loading
    const loadingButtons = vaultCard.querySelectorAll('#create-secret-btn, #reveal-secret-btn');
    const syncBusyState = () => {
      const anyLoading = Array.from(loadingButtons).some((btn) => btn.classList.contains('is-loading'));
      vaultCard.classList.toggle('is-busy', anyLoading);
    };

    const btnObserver = new MutationObserver(syncBusyState);
    loadingButtons.forEach((btn) => {
      btnObserver.observe(btn, { attributes: true, attributeFilter: ['class', 'disabled'] });
    });

    // 2) Subtle inner stagger whenever a .card-panel transitions from hidden -> visible
    if (prefersReducedMotion) return;

    const panels = vaultCard.querySelectorAll('.card-panel');
    const panelObserver = new MutationObserver((mutations) => {
      mutations.forEach((m) => {
        if (m.attributeName !== 'hidden') return;
        const panel = m.target;
        if (panel.hidden || typeof panel.animate !== 'function') return;

        const children = Array.from(panel.children).slice(0, 6);
        children.forEach((child, idx) => {
          if (child.hidden) return;
          child.animate(
            [
              { opacity: 0, transform: 'translateY(10px)' },
              { opacity: 1, transform: 'translateY(0)' },
            ],
            {
              duration: 380,
              delay: 45 + idx * 40,
              easing: EXPO_EASE,
              fill: 'backwards',
            }
          );
        });
      });
    });

    panels.forEach((panel) => {
      panelObserver.observe(panel, { attributes: true, attributeFilter: ['hidden'] });
    });
  }

  /* ------------------------------------------------------------------------
     Sequence 4: Scroll-Triggered Soft Reveal (Mobile / Stacked Viewports)
     ------------------------------------------------------------------------ */
  function initScrollReveals() {
    if (prefersReducedMotion || !('IntersectionObserver' in window) || !vaultCard) return;

    const rect = vaultCard.getBoundingClientRect();
    // Only attach scroll reveal if the card starts below the fold (mobile/small viewports)
    if (rect.top < window.innerHeight * 0.92) return;

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          vaultCard.animate(
            [
              { opacity: 0.4, transform: 'translateY(18px)' },
              { opacity: 1, transform: 'translateY(0)' },
            ],
            { duration: 520, easing: EXPO_EASE }
          );
          observer.disconnect();
        });
      },
      { threshold: 0.12 }
    );

    observer.observe(vaultCard);
  }

  function init() {
    runIntroSequence();
    initPointerAtmosphere();
    initStateObservers();
    initScrollReveals();
  }

  init();
})();
