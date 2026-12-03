/* ==========================================================================
   Retrieve Secret Page Logic — Ephemeral Secret Vault
   ========================================================================== */

(() => {
  'use strict';

  const {
    getApiBaseUrl,
    initCopyButtons,
    initAriaValidationSync,
    extractSecretId,
    isValidSecretIdFormat,
  } = window.VaultShared;

  const API_BASE = getApiBaseUrl();

  const readyPanel = document.getElementById('ready-panel');
  const revealedPanel = document.getElementById('revealed-panel');
  const errorPanel = document.getElementById('error-panel');

  const displaySecretId = document.getElementById('display-secret-id');
  const revealBtn = document.getElementById('reveal-secret-btn');
  const revealBtnLabel = revealBtn.querySelector('.btn-label');

  const revealedHeading = document.getElementById('revealed-heading');
  const retrievedSecretBox = document.getElementById('retrieved-secret');

  const errorBadge = document.getElementById('error-badge');
  const errorHeading = document.getElementById('error-heading');
  const errorDescription = document.getElementById('error-description');
  const retryBtn = document.getElementById('retry-btn');
  const manualForm = document.getElementById('manual-lookup-form');
  const manualInput = document.getElementById('manual-secret-id');

  let activeSecretId = '';
  let ariaSync = null;

  function showOnlyPanel(panel) {
    readyPanel.hidden = panel !== readyPanel;
    revealedPanel.hidden = panel !== revealedPanel;
    errorPanel.hidden = panel !== errorPanel;
  }

  function setRevealLoading(isLoading) {
    revealBtn.disabled = isLoading;
    revealBtn.classList.toggle('is-loading', isLoading);
    revealBtnLabel.textContent = isLoading ? 'Decrypting Secret...' : 'Reveal Secret';
  }

  function showReadyState(secretId) {
    activeSecretId = secretId;
    displaySecretId.textContent = secretId;
    setRevealLoading(false);
    showOnlyPanel(readyPanel);
    document.title = 'Unlock Secret | Ephemeral Secret Vault';
  }

  function showRevealedState(plaintext) {
    retrievedSecretBox.textContent = plaintext;
    showOnlyPanel(revealedPanel);
    document.title = 'Secret Retrieved | Ephemeral Secret Vault';
    revealedHeading.focus();
  }

  function showErrorState({ badge, heading, description, showRetry = false, showManual = false, pageTitle = 'Secret Unavailable' }) {
    errorBadge.textContent = badge;
    errorHeading.textContent = heading;
    errorDescription.textContent = description;
    retryBtn.hidden = !showRetry;
    manualForm.hidden = !showManual;

    showOnlyPanel(errorPanel);
    document.title = `${pageTitle} | Ephemeral Secret Vault`;
    errorHeading.focus();
  }

  function getSecretIdFromUrl() {
    const params = new URLSearchParams(window.location.search);
    const fromQuery = params.get('id') || params.get('secretid') || params.get('secret');
    if (fromQuery) return fromQuery.trim();

    if (window.location.hash) {
      const hashVal = window.location.hash.replace(/^#/, '');
      const hashParams = new URLSearchParams(hashVal);
      const fromHash = hashParams.get('id') || hashParams.get('secretid');
      if (fromHash) return fromHash.trim();
    }

    const pathMatch = window.location.pathname.match(/\/message\/([^/]+)$/);
    if (pathMatch && pathMatch[1]) {
      return decodeURIComponent(pathMatch[1]).trim();
    }

    return '';
  }

  function mapRetrieveHttpError(status) {
    switch (status) {
      case 400:
        return {
          badge: 'Invalid Link',
          heading: 'Invalid Secret Link',
          description: 'This link is missing a valid secret identifier or is malformed.',
          showRetry: false,
          showManual: true,
          pageTitle: 'Invalid Secret Link',
        };
      case 404:
        return {
          badge: 'Not Found / Burned',
          heading: 'Secret Unavailable',
          description: 'This secret could not be found. It may never have existed, or it has already been viewed and permanently destroyed by Burn After Read.',
          showRetry: false,
          showManual: false,
          pageTitle: 'Secret Not Found',
        };
      case 409:
        return {
          badge: 'View Limit Reached',
          heading: 'Maximum Views Reached',
          description: 'This secret has reached its configured maximum number of views and can no longer be accessed.',
          showRetry: false,
          showManual: false,
          pageTitle: 'Maximum Views Reached',
        };
      case 410:
        return {
          badge: 'Expired',
          heading: 'Secret Expired',
          description: 'This secret passed its scheduled expiration date and time and has been permanently invalidated.',
          showRetry: false,
          showManual: false,
          pageTitle: 'Secret Expired',
        };
      default:
        return {
          badge: 'Server Error',
          heading: 'Vault Error',
          description: 'The vault server could not process this retrieval request right now. Please try again in a moment.',
          showRetry: true,
          showManual: false,
          pageTitle: 'Vault Error',
        };
    }
  }

  async function revealSecret() {
    if (!isValidSecretIdFormat(activeSecretId)) {
      showErrorState(mapRetrieveHttpError(400));
      return;
    }

    setRevealLoading(true);
    try {
      const response = await fetch(`${API_BASE}/message/${encodeURIComponent(activeSecretId)}`, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
        },
      });

      let payload = null;
      try {
        payload = await response.json();
      } catch {
        payload = null;
      }

      if (response.status === 200 && payload && typeof payload.text === 'string') {
        showRevealedState(payload.text);
        return;
      }

      if (response.ok && payload && typeof payload.text === 'string') {
        showRevealedState(payload.text);
        return;
      }

      showErrorState(mapRetrieveHttpError(response.status));
    } catch {
      showErrorState({
        badge: 'Network Error',
        heading: 'Connection Failed',
        description: 'Could not reach the Ephemeral Secret Vault server. Check your connection or ensure the backend is running, then try again.',
        showRetry: true,
        showManual: false,
        pageTitle: 'Connection Failed',
      });
    } finally {
      setRevealLoading(false);
    }
  }

  function handleManualLookup(event) {
    event.preventDefault();
    const extracted = extractSecretId(manualInput.value);
    if (!isValidSecretIdFormat(extracted)) {
      manualInput.setCustomValidity('Enter a valid secret ID or sharing link.');
      manualInput.dispatchEvent(new Event('invalid', { cancelable: true }));
      ariaSync?.syncAria(manualInput, false);
      manualInput.focus();
      return;
    }

    manualInput.setCustomValidity('');
    const nextUrl = new URL(window.location.href);
    nextUrl.searchParams.set('id', extracted);
    window.history.replaceState({}, '', nextUrl.toString());
    showReadyState(extracted);
  }

  function init() {
    initCopyButtons();
    ariaSync = initAriaValidationSync(document);

    const urlSecretId = getSecretIdFromUrl();
    if (!urlSecretId) {
      showErrorState({
        badge: 'No Secret Selected',
        heading: 'Open a Secret Link',
        description: 'Paste a secret sharing URL or identifier below to unlock an ephemeral secret.',
        showRetry: false,
        showManual: true,
        pageTitle: 'Open Secret Link',
      });
    } else if (!isValidSecretIdFormat(urlSecretId)) {
      showErrorState(mapRetrieveHttpError(400));
    } else {
      showReadyState(urlSecretId);
    }

    revealBtn.addEventListener('click', revealSecret);

    retryBtn.addEventListener('click', () => {
      if (isValidSecretIdFormat(activeSecretId)) {
        showReadyState(activeSecretId);
        revealSecret();
      }
    });

    manualInput.addEventListener('input', () => {
      manualInput.setCustomValidity('');
    });

    manualForm.addEventListener('submit', handleManualLookup);
  }

  init();
})();
