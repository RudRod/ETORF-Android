/* ================================================================ */
/* ETORF Android — Pont JS vers SmsReaderPlugin                    */
/* ================================================================ */

(function () {
  'use strict';

  const PLUGIN_NAME = 'SmsReader';
  const hasPlugin = () =>
    window.Capacitor &&
    window.Capacitor.Plugins &&
    window.Capacitor.Plugins[PLUGIN_NAME];

  let smsListenerHandle = null;

  /**
   * Vérifie l'état actuel des permissions SMS
   * @returns {Promise<{sms: string}>}
   */
  async function checkPermissions() {
    if (!hasPlugin()) {
      return { sms: 'denied' };
    }
    try {
      return await window.Capacitor.Plugins[PLUGIN_NAME].checkPermissions();
    } catch (err) {
      console.error('[SmsReader] checkPermissions error:', err);
      return { sms: 'denied' };
    }
  }

  /**
   * Demande les permissions SMS (affiche la popup Android)
   * @returns {Promise<{sms: string}>}
   */
  async function requestPermissions() {
    if (!hasPlugin()) {
      return { sms: 'denied' };
    }
    try {
      return await window.Capacitor.Plugins[PLUGIN_NAME].requestPermissions();
    } catch (err) {
      console.error('[SmsReader] requestPermissions error:', err);
      return { sms: 'denied' };
    }
  }

  /**
   * Lit les SMS récents
   * @param {Object} options
   * @param {number} options.since  Timestamp en ms (0 pour tout)
   * @param {number} options.limit  Nombre max de SMS à retourner
   * @returns {Promise<Array<{id, address, body, date}>>}
   */
  async function readRecentSms(options = {}) {
    if (!hasPlugin()) {
      console.warn('[SmsReader] Plugin non disponible (mode web)');
      return [];
    }
    try {
      const result = await window.Capacitor.Plugins[PLUGIN_NAME].readRecentSms({
        since: options.since || 0,
        limit: options.limit || 100,
      });
      return result?.sms || [];
    } catch (err) {
      console.error('[SmsReader] readRecentSms error:', err);
      return [];
    }
  }

  /**
   * Écoute les SMS entrants en temps réel
   * @param {Function} callback  Reçoit { address, body, date }
   * @returns {Promise<Object>}  Handle à passer à removeListener
   */
  async function addSmsListener(callback) {
    if (!hasPlugin()) {
      console.warn('[SmsReader] Plugin non disponible pour listener');
      return null;
    }
    try {
      smsListenerHandle = await window.Capacitor.Plugins[PLUGIN_NAME].addListener(
        'smsReceived',
        (data) => {
          callback({
            address: data.address,
            body: data.body,
            date: data.date,
          });
        }
      );
      return smsListenerHandle;
    } catch (err) {
      console.error('[SmsReader] addListener error:', err);
      return null;
    }
  }

  /**
   * Retire le listener
   */
  async function removeSmsListener() {
    if (smsListenerHandle) {
      try {
        await smsListenerHandle.remove();
      } catch (err) {
        console.error('[SmsReader] removeListener error:', err);
      }
      smsListenerHandle = null;
    }
  }

  /**
   * Parse un SMS pour en extraire les champs utiles
   * @param {string} body
   * @returns {Object}
   */
  function parseSms(body) {
    if (!body) return {};

    return {
      amount: window.parseAmountFromText(body),
      operator: window.detectOperator(body),
      reference: window.detectReference(body),
      datetime: window.detectDateTime(body),
      transactionId: window.detectTransactionId(body),
    };
  }

  /**
   * Récupère les SMS reçus pendant que l'app était fermée
   * (via SharedPreferences ETORF_SMS_QUEUE)
   * Note : côté JS on ne peut pas lire directement SharedPreferences.
   * On passe par le plugin en récupérant les SMS de l'inbox et en filtrant
   * sur ceux qui sont postérieurs au dernier SMS traité (cf. config.js).
   */
  async function readQueuedSms() {
    const lastSmsId = localStorage.getItem(
      window.ETORF_CONFIG.STORAGE_KEYS.lastSmsId
    );
    const sinceMs = parseInt(lastSmsId || '0', 10);

    // On lit tout l'inbox au-delà du dernier SMS traité
    const sms = await readRecentSms({ since: sinceMs, limit: 200 });

    // On met à jour le dernier id traité
    if (sms.length > 0) {
      const maxId = Math.max(...sms.map((s) => s.id || 0));
      localStorage.setItem(
        window.ETORF_CONFIG.STORAGE_KEYS.lastSmsId,
        String(maxId)
      );
    }

    return sms;
  }

  // Exposition globale
  window.SmsReader = {
    checkPermissions,
    requestPermissions,
    readRecentSms,
    readQueuedSms,
    addSmsListener,
    removeSmsListener,
    parseSms,
  };

  console.log('[ETORF] sms-reader.js loaded');
})();
