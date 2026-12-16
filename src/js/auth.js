/* ================================================================ */
/* ETORF Android — Authentification                                */
/* ================================================================ */

(function () {
  'use strict';

  const KEYS = window.ETORF_CONFIG.STORAGE_KEYS;

  // ----------------------------------------------------------------
  // Stockage local du token + infos compte
  // ----------------------------------------------------------------

  function getToken() {
    return localStorage.getItem(KEYS.authToken);
  }

  function setToken(token) {
    localStorage.setItem(KEYS.authToken, token);
  }

  function getAccountId() {
    return localStorage.getItem(KEYS.accountId);
  }

  function setAccountId(id) {
    localStorage.setItem(KEYS.accountId, id);
  }

  function getAccountEmail() {
    return localStorage.getItem(KEYS.accountEmail);
  }

  function setAccountEmail(email) {
    localStorage.setItem(KEYS.accountEmail, email);
  }

  function isLoggedIn() {
    return !!getToken() && !!getAccountId();
  }

  function clearSession() {
    localStorage.removeItem(KEYS.authToken);
    localStorage.removeItem(KEYS.accountId);
    localStorage.removeItem(KEYS.accountEmail);
    localStorage.removeItem(KEYS.receiverIds);
    localStorage.removeItem(KEYS.lastSmsId);
  }

  // ----------------------------------------------------------------
  // Appels API authentifiés
  // ----------------------------------------------------------------

  /**
   * Fetch authentifié avec gestion d'erreurs
   */
  async function authedFetch(url, options = {}) {
    const token = getToken();
    const headers = Object.assign({}, options.headers || {}, {
      'Content-Type': 'application/json',
    });
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(
      () => controller.abort(),
      window.ETORF_CONFIG.TIMEOUTS.apiRequest
    );

    try {
      const response = await fetch(url, {
        ...options,
        headers,
        signal: controller.signal,
      });
      clearTimeout(timeoutId);
      return response;
    } catch (err) {
      clearTimeout(timeoutId);
      throw err;
    }
  }

  // ----------------------------------------------------------------
  // LOGIN
  // ----------------------------------------------------------------

  /**
   * Connexion via l'API ETORF
   * @param {string} email
   * @param {string} password
   * @returns {Promise<{ok: boolean, user?: Object, error?: string}>}
   */
  async function login(email, password) {
    try {
      const res = await fetch(
        window.ETORF_CONFIG.API_BASE_URL + window.ETORF_CONFIG.ENDPOINTS.login,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, password }),
          credentials: 'include', // pour recevoir les cookies Supabase
        }
      );
      const data = await res.json();

      if (!res.ok || !data.success) {
        return { ok: false, error: data.error || 'Email ou mot de passe incorrect' };
      }

      const user = data.data?.user;
      if (!user || !user.id) {
        return { ok: false, error: 'Réponse serveur invalide' };
      }

      // On stocke l'account_id + email (le token est géré par les cookies)
      // Note : l'API ETORF utilise Supabase en mode cookies → on n'a pas besoin
      // de stocker un JWT nous-mêmes. On stocke juste l'identité utilisateur.
      setAccountId(user.id);
      setAccountEmail(user.email || email);

      // Certains endpoints renvoient aussi le token → on le stocke si présent
      if (data.data?.access_token) {
        setToken(data.data.access_token);
      } else {
        // Sinon on met un marqueur pour indiquer qu'on est connecté via cookie
        setToken('cookie-session');
      }

      return { ok: true, user };
    } catch (err) {
      console.error('[Auth] login error:', err);
      return { ok: false, error: 'Erreur réseau. Vérifiez votre connexion.' };
    }
  }

  // ----------------------------------------------------------------
  // LOGOUT
  // ----------------------------------------------------------------

  async function logout() {
    try {
      await fetch(
        window.ETORF_CONFIG.API_BASE_URL + window.ETORF_CONFIG.ENDPOINTS.logout,
        {
          method: 'POST',
          credentials: 'include',
        }
      );
    } catch (err) {
      console.warn('[Auth] logout API error (non bloquant):', err);
    }
    clearSession();
  }

  // ----------------------------------------------------------------
  // RÉCUPÉRATION DES INFOS COMPTE
  // ----------------------------------------------------------------

  /**
   * Récupère les infos du compte connecté (nom, rôle, status, receivers)
   */
  async function fetchMe() {
    try {
      const res = await authedFetch(
        window.ETORF_CONFIG.API_BASE_URL + window.ETORF_CONFIG.ENDPOINTS.me,
        { credentials: 'include' }
      );
      if (!res.ok) return null;
      const data = await res.json();
      return data.data?.account || null;
    } catch (err) {
      console.error('[Auth] fetchMe error:', err);
      return null;
    }
  }

  // ----------------------------------------------------------------
  // VÉRIFICATION DE SESSION AU DÉMARRAGE
  // ----------------------------------------------------------------

  async function validateSession() {
    if (!isLoggedIn()) return false;

    try {
      const res = await fetch(
        window.ETORF_CONFIG.API_BASE_URL + window.ETORF_CONFIG.ENDPOINTS.me,
        { credentials: 'include' }
      );
      if (!res.ok) {
        clearSession();
        return false;
      }
      const data = await res.json();
      if (!data.success || !data.data?.account) {
        clearSession();
        return false;
      }
      return true;
    } catch (err) {
      // Erreur réseau : on suppose que la session est encore valide
      // (l'utilisateur pourra resynchroniser plus tard)
      console.warn('[Auth] validateSession network error (assume valid):', err);
      return isLoggedIn();
    }
  }

  // Exposition globale
  window.Auth = {
    login,
    logout,
    fetchMe,
    validateSession,
    authedFetch,
    isLoggedIn,
    getToken,
    setToken,
    getAccountId,
    getAccountEmail,
    clearSession,
  };

  console.log('[ETORF] auth.js loaded');
})();
