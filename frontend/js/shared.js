/* ==========================================================================
   Shared Utilities — Ephemeral Secret Vault
   ========================================================================== */

(() => {
  'use strict';

  /**
   * Deployed Render backend service URL.
   * Replace this single placeholder with your live Render Web Service URL before deploying.
   */
  const DEPLOYED_API_URL = 'https://ephemeral-secret-vault-api.onrender.com';

  /**
   * Resolve the Go backend base URL.
   * Preserves window.VAULT_API_URL and <meta name="vault-api-url"> overrides,
   * uses local :8080 only on local hosts, and uses DEPLOYED_API_URL in production.
   */
  function getApiBaseUrl() {
    if (typeof window.VAULT_API_URL === 'string' && window.VAULT_API_URL.trim()) {
      return window.VAULT_API_URL.trim().replace(/\/+$/, '');
    }

    const meta = document.querySelector('meta[name="vault-api-url"]');
    const metaUrl = meta ? meta.content.trim().replace(/\/+$/, '') : '';
    if (metaUrl && !metaUrl.includes('YOUR-RENDER-BACKEND-URL')) {
      return metaUrl;
    }

    const host = window.location.hostname || '';
    const isLocalHost =
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '[::1]' ||
      window.location.protocol === 'file:';

    if (isLocalHost) {
      if (window.location.port === '8080') {
        return window.location.origin;
      }
      return `http://${host || 'localhost'}:8080`;
    }

    return (metaUrl || DEPLOYED_API_URL).replace(/\/+$/, '');
  }

  /* ------------------------------------------------------------------------
     Copy Button (Invoker Commands with progressive click fallback)
     ------------------------------------------------------------------------ */
  const copyTimers = new WeakMap();
  let lastAnnouncedCopy = '';

  function legacyCopy(text) {
    const previousFocus = document.activeElement;
    const field = Object.assign(document.createElement('textarea'), { value: text });
    field.setAttribute('readonly', '');
    field.style.cssText = 'position:fixed;inset-block-start:0;opacity:0';
    document.body.append(field);
    field.select();
    try {
      return document.execCommand('copy');
    } finally {
      field.remove();
      previousFocus?.focus({ preventScroll: true });
    }
  }

  function reportCopyStatus(button, ok) {
    const tip = button.nextElementSibling;
    clearTimeout(copyTimers.get(button));
    button.removeAttribute('data-copied');
    button.removeAttribute('data-failed');

    let message = ok ? 'Copied' : 'Copy failed';
    if (message === lastAnnouncedCopy) {
      message += '\u00A0';
    }
    lastAnnouncedCopy = message;

    if (tip) {
      tip.textContent = '';
    }
    void button.offsetWidth;
    button.setAttribute(ok ? 'data-copied' : 'data-failed', '');

    if (tip) {
      requestAnimationFrame(() => {
        tip.textContent = message;
      });
    }

    copyTimers.set(
      button,
      setTimeout(() => {
        button.removeAttribute('data-copied');
        button.removeAttribute('data-failed');
        if (tip) {
          tip.textContent = '';
        }
      }, 2200)
    );
  }

  async function executeCopy(button, target) {
    if (!button || !target) return;
    const text = target.matches('input, textarea')
      ? target.value
      : target.innerText.trim();
    if (!text) return;

    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text);
      } else if (!legacyCopy(text)) {
        throw new Error('Clipboard unavailable');
      }
      reportCopyStatus(button, true);
    } catch {
      try {
        if (legacyCopy(text)) {
          reportCopyStatus(button, true);
          return;
        }
      } catch {
        // Fall through to failure status
      }
      reportCopyStatus(button, false);
    }
  }

  function initCopyButtons() {
    if ('CommandEvent' in window) {
      document.addEventListener(
        'command',
        (event) => {
          if (typeof event.command === 'string' && event.command.startsWith('--copy')) {
            executeCopy(event.source, event.target);
          }
        },
        true
      );
    } else {
      document.addEventListener('click', (event) => {
        if (event.defaultPrevented) return;
        const button = event.target.closest('button[command^="--copy"]');
        if (!button) return;
        const target = document.getElementById(button.getAttribute('commandfor'));
        if (target) {
          executeCopy(button, target);
        }
      });
    }
  }

  /* ------------------------------------------------------------------------
     Accessible Validation Sync (:user-invalid + aria-invalid + live announcer)
     ------------------------------------------------------------------------ */
  function initAriaValidationSync(root = document) {
    const supportsUserInvalid = typeof CSS !== 'undefined' && CSS.supports('selector(:user-invalid)');
    const dirtyState = new WeakMap();
    const flagged = new WeakSet();
    const announced = new WeakSet();

    const announcer = document.createElement('div');
    announcer.setAttribute('aria-live', 'polite');
    announcer.classList.add('visually-hidden');
    document.body.append(announcer);

    let announceTimer = null;
    let announcedField = null;

    const linkError = (el, shown) => {
      const errorId = el.dataset.error;
      if (!errorId) return;
      const ids = (el.getAttribute('aria-describedby') || '')
        .split(/\s+/)
        .filter((id) => id && id !== errorId);
      if (shown) ids.push(errorId);
      if (ids.length) {
        el.setAttribute('aria-describedby', ids.join(' '));
      } else {
        el.removeAttribute('aria-describedby');
      }
    };

    const spokenText = (node) => {
      const copy = node.cloneNode(true);
      copy.querySelectorAll('[aria-hidden="true"]').forEach((n) => n.remove());
      copy.querySelectorAll('[role="img"][aria-label]').forEach((n) => {
        n.replaceWith(`${n.getAttribute('aria-label')}: `);
      });
      return copy.textContent.replace(/\s+/g, ' ').trim();
    };

    const announceError = (el) => {
      const errorEl = document.getElementById(el.dataset.error);
      if (!errorEl) return;
      const labelEl = el.labels?.[0];
      const label = labelEl ? `${spokenText(labelEl)}: ` : '';
      clearTimeout(announceTimer);
      announcer.textContent = '';
      announcedField = el;
      announceTimer = setTimeout(() => {
        announcer.textContent = label + spokenText(errorEl);
      }, 450);
    };

    const isFieldUserInvalid = (el) => {
      if (supportsUserInvalid) {
        return el.matches(':user-invalid');
      }
      const state = dirtyState.get(el);
      if (!state || !state.hasBlurred) return false;
      return !el.validity.valid;
    };

    const syncAria = (el, announce = false) => {
      if (!el?.matches?.('input, select, textarea')) return;
      const invalid = isFieldUserInvalid(el);

      if (!supportsUserInvalid) {
        const state = dirtyState.get(el);
        el.classList.toggle('user-invalid-fallback', Boolean(state?.hasBlurred && !el.validity.valid));
      }

      if (invalid) {
        if (announce && !announced.has(el)) {
          announceError(el);
          announced.add(el);
        }
        el.setAttribute('aria-invalid', 'true');
        linkError(el, true);
        flagged.add(el);
      } else if (flagged.has(el) || el.getAttribute('aria-invalid') !== 'true') {
        el.setAttribute('aria-invalid', 'false');
        linkError(el, false);
        flagged.delete(el);
        announced.delete(el);
        if (announcedField === el) {
          clearTimeout(announceTimer);
          announcer.textContent = '';
        }
      }
    };

    root.querySelectorAll('input, select, textarea').forEach((el) => {
      if (!el.hasAttribute('aria-invalid')) {
        el.setAttribute('aria-invalid', 'false');
      }
    });

    root.addEventListener(
      'blur',
      (e) => {
        const el = e.target;
        if (!el?.matches?.('input, select, textarea')) return;
        const state = dirtyState.get(el) || { hasInteracted: false, hasBlurred: false };
        state.hasBlurred = true;
        dirtyState.set(el, state);
        if (supportsUserInvalid || state.hasInteracted) {
          syncAria(el, true);
        }
      },
      true
    );

    root.addEventListener('input', (e) => {
      const el = e.target;
      if (!el?.matches?.('input, select, textarea')) return;
      const state = dirtyState.get(el) || { hasInteracted: false, hasBlurred: false };
      state.hasInteracted = true;
      dirtyState.set(el, state);
      if (el.hasAttribute('aria-invalid')) {
        syncAria(el, false);
      }
    });

    root.addEventListener(
      'change',
      (e) => {
        const el = e.target;
        if (!el?.matches?.('input, select, textarea')) return;
        const state = dirtyState.get(el) || { hasInteracted: false, hasBlurred: false };
        state.hasInteracted = true;
        state.hasBlurred = true;
        dirtyState.set(el, state);
        syncAria(el, true);
      },
      true
    );

    root.addEventListener(
      'invalid',
      (e) => {
        const el = e.target;
        if (!el?.matches?.('input, select, textarea')) return;
        dirtyState.set(el, { hasInteracted: true, hasBlurred: true });
        announced.add(el);
        syncAria(el, false);
      },
      true
    );

    root.addEventListener(
      'reset',
      (e) => {
        const form = e.target;
        setTimeout(() => {
          [...(form.elements || [])].forEach((el) => {
            dirtyState.delete(el);
            el.classList?.remove('user-invalid-fallback');
            syncAria(el, false);
          });
        });
      },
      true
    );

    return { syncAria };
  }

  /* ------------------------------------------------------------------------
     Date & Secret ID Formatting Helpers
     ------------------------------------------------------------------------ */
  function toLocalDateTimeValue(date) {
    const pad = (n) => String(n).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
  }

  function formatReadableDateTime(date) {
    return new Intl.DateTimeFormat(undefined, {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(date);
  }

  function formatRelativeExpiry(targetDate) {
    const diffSeconds = Math.round((targetDate.getTime() - Date.now()) / 1000);
    if (diffSeconds <= 0) return 'Expired';
    const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });
    if (diffSeconds < 3600) {
      return `Expires ${rtf.format(Math.max(1, Math.round(diffSeconds / 60)), 'minute')}`;
    }
    if (diffSeconds < 86400) {
      return `Expires ${rtf.format(Math.round(diffSeconds / 3600), 'hour')}`;
    }
    return `Expires ${rtf.format(Math.round(diffSeconds / 86400), 'day')}`;
  }

  function extractSecretId(rawInput) {
    if (!rawInput || typeof rawInput !== 'string') return '';
    const trimmed = rawInput.trim();
    if (!trimmed) return '';

    if (trimmed.startsWith('http://') || trimmed.startsWith('https://') || trimmed.includes('?') || trimmed.includes('/')) {
      try {
        const parsed = new URL(trimmed, window.location.origin);
        const queryId =
          parsed.searchParams.get('id') ||
          parsed.searchParams.get('secretid') ||
          parsed.searchParams.get('secret');
        if (queryId) return queryId.trim();

        const pathMatch = parsed.pathname.match(/\/message\/([^/]+)$/);
        if (pathMatch && pathMatch[1]) {
          return decodeURIComponent(pathMatch[1]).trim();
        }
      } catch {
        // Fall through to raw token validation
      }
    }

    return trimmed;
  }

  function isValidSecretIdFormat(id) {
    return typeof id === 'string' && /^[A-Za-z0-9_-]{8,128}$/.test(id);
  }

  window.VaultShared = {
    getApiBaseUrl,
    initCopyButtons,
    initAriaValidationSync,
    toLocalDateTimeValue,
    formatReadableDateTime,
    formatRelativeExpiry,
    extractSecretId,
    isValidSecretIdFormat,
  };
})();
