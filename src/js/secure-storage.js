/* ================================================================ */
/* ETORF Android — Pont JS vers SecureStoragePlugin                */
/* ================================================================ */

(function () {
  'use strict';

  const PLUGIN_NAME = 'SecureStorage';
  const hasPlugin = () =>
    window.Capacitor &&
    window.Capacitor.Plugins &&
    window.Capacitor.Plugins[PLUGIN_NAME];

  /**
   * Stocker une valeur chiffrée
   * @param {string} key
   * @param {string} value
   */
  async function setItem(key, value) {
    if (hasPlugin()) {
      try {
        await window.Capacitor.Plugins[PLUGIN_NAME].setItem({ key, value });
        return true;
      } catch (err) {
        console.error('[SecureStorage] setItem error:', err);
        return false;
      }
    }
    // Fallback navigateur (développement uniquement)
    try {
      localStorage.setItem(key, value);
      console.warn('[SecureStorage] Fallback localStorage used (non sécurisé)');
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Récupérer une valeur déchiffrée
   * @param {string} key
   * @returns {Promise<string|null>}
   */
  async function getItem(key) {
    if (hasPlugin()) {
      try {
        const result = await window.Capacitor.Plugins[PLUGIN_NAME].getItem({ key });
        return result?.value ?? null;
      } catch (err) {
        console.error('[SecureStorage] getItem error:', err);
        return null;
      }
    }
    // Fallback navigateur
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  }

  /**
   * Supprimer une valeur
   * @param {string} key
   */
  async function removeItem(key) {
    if (hasPlugin()) {
      try {
        await window.Capacitor.Plugins[PLUGIN_NAME].removeItem({ key });
        return true;
      } catch (err) {
        console.error('[SecureStorage] removeItem error:', err);
        return false;
      }
    }
    try {
      localStorage.removeItem(key);
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Effacer tout le stockage sécurisé
   */
  async function clear() {
    if (hasPlugin()) {
      try {
        await window.Capacitor.Plugins[PLUGIN_NAME].clear();
        return true;
      } catch (err) {
        console.error('[SecureStorage] clear error:', err);
        return false;
      }
    }
    try {
      localStorage.clear();
      return true;
    } catch {
      return false;
    }
  }

  // Exposition globale
  window.SecureStorage = {
    setItem,
    getItem,
    removeItem,
    clear,
  };

  console.log('[ETORF] secure-storage.js loaded');
})();
