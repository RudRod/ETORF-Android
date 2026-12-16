/* ================================================================ */
/* ETORF Android — Configuration globale                            */
/* ================================================================ */

window.ETORF_CONFIG = {
  // ---------------------------------------------------------------
  // API
  // ---------------------------------------------------------------
  API_BASE_URL: 'https://etorf.vercel.app',

  ENDPOINTS: {
    login: '/api/auth/login',
    logout: '/api/auth/logout',
    androidLatest: '/api/android/latest',
    syncSms: '/api/sync',
    pendingRequests: '/api/android/pending',
    manualConfirm: '/api/payment-requests/{ref}/manual-confirm',
    pasteSms: '/api/payment-requests/{ref}/paste-sms',
    me: '/api/auth/me',
  },

  // ---------------------------------------------------------------
  // Timeouts (ms)
  // ---------------------------------------------------------------
  TIMEOUTS: {
    apiRequest: 15000,
    syncInterval: 6 * 60 * 60 * 1000, // 6 heures
    updateCheckInterval: 6 * 60 * 60 * 1000, // 6 heures
    toastDuration: 3000,
  },

  // ---------------------------------------------------------------
  // Clés de stockage (SecureStorage + localStorage)
  // ---------------------------------------------------------------
  STORAGE_KEYS: {
    authToken: 'etorf_auth_token',
    refreshToken: 'etorf_refresh_token',
    accountId: 'etorf_account_id',
    accountEmail: 'etorf_account_email',
    receiverIds: 'etorf_receiver_ids',
    lastSmsId: 'etorf_last_sms_id',
    lastSyncAt: 'etorf_last_sync_at',
    lastUpdateCheck: 'etorf_last_update_check',
    permissionsAccepted: 'etorf_permissions_accepted',
  },

  // ---------------------------------------------------------------
  // Opérateurs reconnus (dictionnaire mots-clés)
  // ---------------------------------------------------------------
  OPERATORS: {
    MTN: ['mtn', 'momo', 'mobile money'],
    Moov: ['moov', 'flooz', 'moov money'],
    Celtiis: ['celtiis', 'celtis'],
    Wave: ['wave'],
  },

  // ---------------------------------------------------------------
  // Pattern de parsing SMS
  // ---------------------------------------------------------------
  SMS_PATTERNS: {
    amount: /(\d[\d\s.,]*)\s*(fcfa|xof|f\s*cfa)/i,
    datetime: /(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})/,
    reference: /\b(\d{6,8})\b/,
    transactionId: /(?:id|tx|ref|trans)[\s:]*([a-z0-9]{4,})/i,
  },

  // ---------------------------------------------------------------
  // App metadata
  // ---------------------------------------------------------------
  APP: {
    name: 'ETORF',
    tagline: 'Easy Traceability of Online Received Funds',
    version: '1.0.0',
    copyright: '© 2026 ETORF, filiale de Nour Enterprises BJ',
  },
};

// ---------------------------------------------------------------
// Helpers globaux
// ---------------------------------------------------------------

/**
 * Remplace {ref} dans un endpoint par la valeur fournie
 */
window.buildEndpoint = function (template, params) {
  let url = template;
  for (const [key, value] of Object.entries(params || {})) {
    url = url.replace(`{${key}}`, encodeURIComponent(value));
  }
  return window.ETORF_CONFIG.API_BASE_URL + url;
};

/**
 * Retourne l'URL complète d'un endpoint sans paramètre
 */
window.apiUrl = function (key) {
  return window.ETORF_CONFIG.API_BASE_URL + window.ETORF_CONFIG.ENDPOINTS[key];
};

/**
 * Parse un montant à partir d'un texte (dans un SMS)
 */
window.parseAmountFromText = function (text) {
  const match = text.match(window.ETORF_CONFIG.SMS_PATTERNS.amount);
  if (!match) return null;
  const cleaned = match[1].replace(/[\s.,]/g, '');
  return parseInt(cleaned, 10) || null;
};

/**
 * Détecte l'opérateur dans un texte
 */
window.detectOperator = function (text) {
  const lower = text.toLowerCase();
  for (const [op, keywords] of Object.entries(window.ETORF_CONFIG.OPERATORS)) {
    if (keywords.some((kw) => lower.includes(kw))) return op;
  }
  return null;
};

/**
 * Détecte une référence (6 ou 8 chiffres) dans un texte
 */
window.detectReference = function (text) {
  const match = text.match(window.ETORF_CONFIG.SMS_PATTERNS.reference);
  return match ? match[1] : null;
};

/**
 * Détecte un ID de transaction dans un texte
 */
window.detectTransactionId = function (text) {
  const match = text.match(window.ETORF_CONFIG.SMS_PATTERNS.transactionId);
  return match ? match[1] : null;
};

/**
 * Détecte une date-heure dans un texte
 */
window.detectDateTime = function (text) {
  const match = text.match(window.ETORF_CONFIG.SMS_PATTERNS.datetime);
  if (!match) return null;
  const [, d, m, y] = match;
  const year = y.length === 2 ? '20' + y : y;
  return `${year}-${m.padStart(2, '0')}-${d.padStart(2, '0')}T00:00:00Z`;
};

console.log('[ETORF] config.js loaded');
