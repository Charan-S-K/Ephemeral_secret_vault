/* ==========================================================================
   Create Secret Page Logic — Ephemeral Secret Vault
   ========================================================================== */

(() => {
  'use strict';

  const {
    getApiBaseUrl,
    initCopyButtons,
    initAriaValidationSync,
    toLocalDateTimeValue,
    formatReadableDateTime,
    formatRelativeExpiry,
  } = window.VaultShared;

  const API_BASE = getApiBaseUrl();

  const createPanel = document.getElementById('create-panel');
  const createdPanel = document.getElementById('created-panel');
  const form = document.getElementById('create-secret-form');
  const secretInput = document.getElementById('secret-data');
  const charCount = document.getElementById('char-count');
  const expiresAtInput = document.getElementById('expires-at');
  const expiresErrorText = document.getElementById('expires-at-error-text');
  const maxViewsInput = document.getElementById('max-views');
  const policyPreview = document.getElementById('policy-preview');
  const apiAlert = document.getElementById('create-api-error');
  const apiAlertText = document.getElementById('create-api-error-text');
  const submitBtn = document.getElementById('create-secret-btn');
  const submitBtnLabel = submitBtn.querySelector('.btn-label');
  const clearFormBtn = document.getElementById('clear-form-btn');
  const presetChips = document.querySelectorAll('.preset-chip');

  // Created state elements
  const createdHeading = document.getElementById('created-heading');
  const generatedUrlInput = document.getElementById('generated-url');
  const openSecretLink = document.getElementById('open-secret-link');
  const summaryExpiry = document.getElementById('summary-expiry');
  const summaryExpiryRel = document.getElementById('summary-expiry-rel');
  const summaryMaxViews = document.getElementById('summary-max-views');
  const createAnotherBtn = document.getElementById('create-another-btn');
  const newSecretTopBtn = document.getElementById('new-secret-top-btn');

  let ariaSync = null;

  function setDefaultExpiry(hours = 24) {
    const now = new Date();
    const minDate = new Date(now.getTime() + 60 * 1000);
    const defaultDate = new Date(now.getTime() + hours * 60 * 60 * 1000);

    expiresAtInput.min = toLocalDateTimeValue(minDate);
    expiresAtInput.value = toLocalDateTimeValue(defaultDate);
    expiresAtInput.setCustomValidity('');

    presetChips.forEach((chip) => {
      const chipHours = Number(chip.dataset.presetHours);
      chip.classList.toggle('is-selected', chipHours === hours);
    });
  }

  function updateCharCounter() {
    const len = secretInput.value.length;
    charCount.textContent = `${len.toLocaleString()} ${len === 1 ? 'char' : 'chars'}`;
  }

  function updatePolicyPreview() {
    const rawViews = Number.parseInt(maxViewsInput.value, 10);
    const views = Number.isFinite(rawViews) && rawViews > 0 ? rawViews : 1;
    policyPreview.textContent =
      views === 1
        ? 'Burned after 1st view'
        : `Burned on 1st read (cap: ${views} views)`;
  }

  function showApiError(message) {
    apiAlertText.textContent = message;
    apiAlert.hidden = false;
  }

  function clearApiError() {
    apiAlert.hidden = true;
    apiAlertText.textContent = '';
  }

  function setLoading(isLoading) {
    submitBtn.disabled = isLoading;
    submitBtn.classList.toggle('is-loading', isLoading);
    submitBtnLabel.textContent = isLoading ? 'Encrypting Secret...' : 'Create Secret';
  }

  function validateSecretInput() {
    if (secretInput.value.trim() === '') {
      secretInput.setCustomValidity('Enter the confidential secret you want to encrypt.');
    } else {
      secretInput.setCustomValidity('');
    }
  }

  function validateExpiryInput() {
    const raw = expiresAtInput.value;
    if (!raw) {
      const msg = 'Choose an expiration date and time.';
      expiresAtInput.setCustomValidity(msg);
      expiresErrorText.textContent = msg;
      return;
    }

    const parsed = new Date(raw);
    if (Number.isNaN(parsed.getTime()) || parsed.getTime() <= Date.now()) {
      const msg = 'Expiration time must be in the future.';
      expiresAtInput.setCustomValidity(msg);
      expiresErrorText.textContent = msg;
      return;
    }

    expiresAtInput.setCustomValidity('');
  }

  function validateMaxViewsInput() {
    const val = Number(maxViewsInput.value);
    if (!Number.isInteger(val) || val < 1) {
      maxViewsInput.setCustomValidity('Maximum views must be at least 1.');
    } else {
      maxViewsInput.setCustomValidity('');
    }
  }

  function buildSharingUrl(secretId) {
    const url = new URL('retrieve.html', window.location.href);
    url.search = '';
    url.hash = '';
    url.searchParams.set('id', secretId);
    return url.toString();
  }

  function switchToCreatedState(secretId, expiresDate, maxViews) {
    const shareUrl = buildSharingUrl(secretId);
    generatedUrlInput.value = shareUrl;
    openSecretLink.href = shareUrl;

    summaryExpiry.textContent = formatReadableDateTime(expiresDate);
    summaryExpiryRel.textContent = formatRelativeExpiry(expiresDate);
    summaryMaxViews.textContent = `${maxViews} ${maxViews === 1 ? 'view' : 'views'}`;

    createPanel.hidden = true;
    createdPanel.hidden = false;
    document.title = 'Secret Created | Ephemeral Secret Vault';
    createdHeading.focus();
  }

  function resetToCreateState() {
    clearApiError();
    form.reset();
    setDefaultExpiry(24);
    maxViewsInput.value = '1';
    updateCharCounter();
    updatePolicyPreview();

    createdPanel.hidden = true;
    createPanel.hidden = false;
    document.title = 'Create Secret | Ephemeral Secret Vault';
    secretInput.focus();
  }

  function mapCreateErrorMessage(status, payloadMessage) {
    if (status === 400) {
      if (payloadMessage === 'Secret cannot be empty') {
        return 'Please enter confidential text before creating a secret.';
      }
      if (payloadMessage === 'Expiry time must be in the future') {
        return 'The selected expiration date and time must be in the future.';
      }
      if (payloadMessage === 'Maximum views must be greater than zero') {
        return 'Maximum views must be at least 1.';
      }
      return 'Your request could not be validated. Please check the form fields and try again.';
    }
    if (status === 409) {
      return 'A conflict occurred while storing this secret. Please submit again.';
    }
    if (status >= 500) {
      return 'The vault server encountered an internal error while encrypting your secret. Please try again shortly.';
    }
    return 'Unable to create the secret. Please verify your inputs and try again.';
  }

  async function handleSubmit(event) {
    event.preventDefault();
    clearApiError();

    validateSecretInput();
    validateExpiryInput();
    validateMaxViewsInput();

    if (!form.checkValidity()) {
      const firstInvalid = form.querySelector(':invalid');
      if (firstInvalid) {
        firstInvalid.dispatchEvent(new Event('invalid', { cancelable: true }));
        ariaSync?.syncAria(firstInvalid, false);
        firstInvalid.focus();
      }
      return;
    }

    const secretText = secretInput.value;
    const expiresDate = new Date(expiresAtInput.value);
    const maxViews = Number.parseInt(maxViewsInput.value, 10);

    setLoading(true);
    try {
      const response = await fetch(`${API_BASE}/`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          data: secretText,
          expires_at: expiresDate.toISOString(),
          maxView: maxViews,
        }),
      });

      let payload = null;
      try {
        payload = await response.json();
      } catch {
        payload = null;
      }

      if (response.status === 201 && payload && typeof payload.secretid === 'string' && payload.secretid.trim()) {
        switchToCreatedState(payload.secretid.trim(), expiresDate, maxViews);
        return;
      }

      if (response.ok && payload && typeof payload.secretid === 'string' && payload.secretid.trim()) {
        switchToCreatedState(payload.secretid.trim(), expiresDate, maxViews);
        return;
      }

      showApiError(mapCreateErrorMessage(response.status, payload?.message));
    } catch {
      showApiError('Network error: could not connect to the Ephemeral Secret Vault backend.');
    } finally {
      setLoading(false);
    }
  }

  function init() {
    initCopyButtons();
    ariaSync = initAriaValidationSync(document);
    setDefaultExpiry(24);
    updateCharCounter();
    updatePolicyPreview();

    secretInput.addEventListener('input', () => {
      validateSecretInput();
      updateCharCounter();
      clearApiError();
    });

    expiresAtInput.addEventListener('input', () => {
      presetChips.forEach((chip) => chip.classList.remove('is-selected'));
      validateExpiryInput();
      clearApiError();
    });

    maxViewsInput.addEventListener('input', () => {
      validateMaxViewsInput();
      updatePolicyPreview();
      clearApiError();
    });

    presetChips.forEach((chip) => {
      chip.addEventListener('click', () => {
        const hours = Number(chip.dataset.presetHours);
        if (Number.isFinite(hours) && hours > 0) {
          setDefaultExpiry(hours);
          ariaSync?.syncAria(expiresAtInput, false);
          clearApiError();
        }
      });
    });

    clearFormBtn.addEventListener('click', resetToCreateState);
    createAnotherBtn.addEventListener('click', resetToCreateState);
    newSecretTopBtn.addEventListener('click', resetToCreateState);

    form.addEventListener('submit', handleSubmit);
  }

  init();
})();
