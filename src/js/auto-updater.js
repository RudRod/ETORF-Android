/* ================================================================ */
/* ETORF Android — Pont JS vers AutoUpdaterPlugin                  */
/* ================================================================ */

(function () {
  'use strict';

  const PLUGIN_NAME = 'AutoUpdater';
  const hasPlugin = () =>
    window.Capacitor &&
    window.Capacitor.Plugins &&
    window.Capacitor.Plugins[PLUGIN_NAME];

  let pendingUpdate = null;
  let lastCheckAt = null;

  /**
   * Retourne la version actuelle de l'app
   * @returns {Promise<{versionName: string, versionCode: number}>}
   */
  async function getCurrentVersion() {
    if (!hasPlugin()) {
      return { versionName: '1.0.0', versionCode: 1 };
    }
    try {
      return await window.Capacitor.Plugins[PLUGIN_NAME].getCurrentVersion();
    } catch (err) {
      console.error('[AutoUpdater] getCurrentVersion error:', err);
      return { versionName: '?', versionCode: 0 };
    }
  }

  /**
   * Vérifie si une mise à jour est disponible
   * @param {string} apiUrl  URL de l'API /api/android/latest
   * @returns {Promise<Object>}
   */
  async function checkForUpdate(apiUrl) {
    const url = apiUrl || `${window.ETORF_CONFIG.API_BASE_URL}${window.ETORF_CONFIG.ENDPOINTS.androidLatest}`;

    // Mémoriser la date de la dernière vérification
    lastCheckAt = Date.now();
    localStorage.setItem(
      window.ETORF_CONFIG.STORAGE_KEYS.lastUpdateCheck,
      String(lastCheckAt)
    );

    if (!hasPlugin()) {
      console.warn('[AutoUpdater] Plugin non disponible');
      return { updateAvailable: false };
    }

    try {
      const result = await window.Capacitor.Plugins[PLUGIN_NAME].checkForUpdate({ apiUrl: url });

      if (result.updateAvailable) {
        pendingUpdate = {
          versionName: result.remoteVersionName,
          versionCode: result.remoteVersionCode,
          apkUrl: result.apkUrl,
          sha256: result.sha256,
          releaseNotes: result.releaseNotes,
          downloaded: false,
        };
      } else {
        pendingUpdate = null;
      }

      return result;
    } catch (err) {
      console.error('[AutoUpdater] checkForUpdate error:', err);
      return { updateAvailable: false, error: err.message };
    }
  }

  /**
   * Retourne la mise à jour en attente (si trouvée)
   */
  function getPendingUpdate() {
    return pendingUpdate;
  }

  /**
   * Lance le téléchargement de l'APK de la mise à jour
   * @returns {Promise<{downloaded: boolean}>}
   */
  async function downloadUpdate() {
    if (!pendingUpdate) {
      throw new Error('Aucune mise à jour en attente');
    }
    if (!hasPlugin()) {
      throw new Error('Plugin non disponible');
    }

    try {
      const result = await window.Capacitor.Plugins[PLUGIN_NAME].downloadApk({
        apkUrl: pendingUpdate.apkUrl,
        sha256: pendingUpdate.sha256,
        versionName: pendingUpdate.versionName,
      });
      pendingUpdate.downloaded = true;
      return result;
    } catch (err) {
      console.error('[AutoUpdater] downloadApk error:', err);
      throw err;
    }
  }

  /**
   * Vérifie le SHA-256 de l'APK téléchargé
   * @returns {Promise<{match: boolean, actualSha256: string}>}
   */
  async function verifyDownloadedApk() {
    if (!pendingUpdate || !pendingUpdate.downloaded) {
      throw new Error('Aucun APK à vérifier');
    }
    if (!hasPlugin()) {
      throw new Error('Plugin non disponible');
    }

    try {
      const result = await window.Capacitor.Plugins[PLUGIN_NAME].verifyApk({
        versionName: pendingUpdate.versionName,
        sha256: pendingUpdate.sha256,
      });

      if (!result.match) {
        console.warn('[AutoUpdater] SHA-256 mismatch:', {
          expected: pendingUpdate.sha256,
          actual: result.actualSha256,
        });
      }
      return result;
    } catch (err) {
      console.error('[AutoUpdater] verifyApk error:', err);
      throw err;
    }
  }

  /**
   * Demande l'installation de l'APK téléchargé
   * L'utilisateur confirme via la popup Android
   */
  async function installUpdate() {
    if (!pendingUpdate || !pendingUpdate.downloaded) {
      throw new Error('Aucun APK à installer');
    }
    if (!hasPlugin()) {
      throw new Error('Plugin non disponible');
    }

    try {
      const result = await window.Capacitor.Plugins[PLUGIN_NAME].installApk({
        versionName: pendingUpdate.versionName,
      });
      return result;
    } catch (err) {
      console.error('[AutoUpdater] installApk error:', err);
      throw err;
    }
  }

  /**
   * Oublie la mise à jour en attente (l'utilisateur a cliqué "Plus tard")
   */
  function dismissPendingUpdate() {
    pendingUpdate = null;
  }

  /**
   * Retourne la date de la dernière vérification
   */
  function getLastCheckAt() {
    if (lastCheckAt) return lastCheckAt;
    const stored = localStorage.getItem(
      window.ETORF_CONFIG.STORAGE_KEYS.lastUpdateCheck
    );
    return stored ? parseInt(stored, 10) : null;
  }

  // Exposition globale
  window.AutoUpdater = {
    getCurrentVersion,
    checkForUpdate,
    getPendingUpdate,
    downloadUpdate,
    verifyDownloadedApk,
    installUpdate,
    dismissPendingUpdate,
    getLastCheckAt,
  };

  console.log('[ETORF] auto-updater.js loaded');
})();
