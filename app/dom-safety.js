// Output escaping and event delegation. Load before every other widget script.
//
// Rule: anything assigned to innerHTML / insertAdjacentHTML is built with html`...`,
// which escapes every ${value}. Nested html`...` results and arrays of them pass through.
(function () {
  'use strict';

  class SafeHtml {
    constructor(value) { this.value = value; }
    toString() { return this.value; }
  }

  const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  const escapeText = (value) => String(value).replace(/[&<>"']/g, (c) => ESCAPES[c]);

  function render(value) {
    if (value instanceof SafeHtml) return value.value;
    if (Array.isArray(value)) return value.map(render).join('');
    if (value === null || value === undefined) return '';
    return escapeText(value);
  }

  window.html = function html(strings, ...values) {
    return new SafeHtml(strings.reduce((out, part, i) => out + render(values[i - 1]) + part));
  };

  // For CMS copy that legitimately carries markup (price features, error text). Rebuilds the
  // markup from an allowlist: listed tags with no attributes, plus http(s)/mailto links.
  const RICH_TAGS = new Set(['P', 'UL', 'OL', 'LI', 'B', 'STRONG', 'EM', 'I', 'BR']);
  const DROPPED_TAGS = new Set(['SCRIPT', 'STYLE', 'TEMPLATE', 'IFRAME', 'OBJECT']);

  function clean(node) {
    if (node.nodeType === Node.TEXT_NODE) return escapeText(node.nodeValue);
    if (node.nodeType !== Node.ELEMENT_NODE || DROPPED_TAGS.has(node.tagName)) return '';
    const inner = Array.from(node.childNodes, clean).join('');
    if (node.tagName === 'A') {
      const href = node.getAttribute('href') || '';
      if (!/^(https?:|mailto:)/i.test(href)) return inner;
      return `<a href="${escapeText(href)}" target="_blank" rel="noopener noreferrer">${inner}</a>`;
    }
    if (!RICH_TAGS.has(node.tagName)) return inner;
    const tag = node.tagName.toLowerCase();
    return tag === 'br' ? '<br>' : `<${tag}>${inner}</${tag}>`;
  }

  window.rich = function rich(markup) {
    // DOMParser documents are inert: nothing in them loads or executes.
    const doc = new DOMParser().parseFromString(String(markup ?? ''), 'text/html');
    return new SafeHtml(Array.from(doc.body.childNodes, clean).join(''));
  };

  // Inline on*="" handlers are blocked by the page's CSP. Elements declare
  // data-action="object.method" (plus optional data-arg) and are dispatched from here.
  const ACTIONS = new Set([
    'auth.startOAuthFlow', 'auth.disconnect', 'auth.testConnection', 'auth.checkConnection',
    'auth.showTenantCreationFlow', 'auth.copyToken',
    'tenantWizard.previousStep', 'tenantWizard.nextStep', 'tenantWizard.selectPaymentMethod',
    'tenantWizard.showBillingAddressDialog', 'tenantWizard.closeBillingAddressModal',
    'tenantWizard.saveBillingAddress', 'tenantWizard.closeCurrencyModal',
    'tenantWizard.selectCurrencyFromModal',
    'tenantWizardWithCredentials.previousStep', 'tenantWizardWithCredentials.selectPaymentMethod',
    'tenantWizardWithCredentials.showBillingAddressDialog',
    'tenantWizardWithCredentials.closeBillingAddressModal',
    'tenantWizardWithCredentials.saveBillingAddress',
    'page.reload', 'page.openConsole', 'page.showAllFeatures'
  ]);

  const PAGE_ACTIONS = {
    reload: () => window.location.reload(),
    openConsole: () => window.openSideDrawerConsoleSso(),
    showAllFeatures: (_arg, element) => {
      const resume = element.closest('.tenant-creation-form-price-selected-resume');
      resume.querySelectorAll('li.hidden').forEach((li) => li.classList.remove('hidden'));
      element.classList.add('hidden');
    }
  };

  function dispatch(element) {
    const action = element.dataset.action;
    if (!ACTIONS.has(action)) return;
    const [objectName, method] = action.split('.');
    const target = objectName === 'page' ? PAGE_ACTIONS : window[objectName];
    if (target) target[method](element.dataset.arg, element);
  }

  document.addEventListener('click', (event) => {
    const element = event.target.closest('[data-action]');
    if (!element || element.tagName === 'FORM') return;
    if (element.tagName === 'A') event.preventDefault();
    dispatch(element);
  });

  document.addEventListener('submit', (event) => {
    if (!event.target.dataset.action) return;
    event.preventDefault();
    dispatch(event.target);
  });

  // Image load errors do not bubble, so listen in the capture phase.
  document.addEventListener('error', (event) => {
    if (event.target.matches && event.target.matches('img.currency-flag')) {
      event.target.classList.add('hidden');
    }
  }, true);
})();
