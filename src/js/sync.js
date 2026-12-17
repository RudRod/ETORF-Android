/* ================================================================ */
/* ETORF Android — Synchronisation avec l'API                      */
/* ================================================================ */

(function () {
  'use strict';

  let syncInProgress = false;
  let lastSyncAt = null;
  let isOnline = navigator.onLine;

  // ----------------------------------------------------------------
  // Écoute des événements réseau
  // ----------------------------------------------------------------
  window.addEventListener('online', () => {
    isOnline = true;
    console.log('[Sync] Réseau revenu → sync automatique');
    autoSync();
  });

  window.addEventListener('offline', () => {
    isOnline = false;
    console.log('[Sync] Réseau perdu');
  });

  // ----------------------------------------------------------------
  // Synchronisation des SMS vers l'API
  // ----------------------------------------------------------------

  /**
   * Envoie les SMS parsés à l'API ETORF
   * Le serveur fait le matching avec les demandes et met à jour les statuts
   * @param {Array} smsList  Liste de SMS parsés
   * @returns {Promise<{synced: number, matched: number, validated: number}>}
   */
  async function pushSmsToApi(smsList) {
    if (!smsList || smsList.length === 0) {
      return { synced: 0, matched: 0, validated: 0 };
    }

    const payload = smsList.map((sms) => ({
      raw_sms: sms.body,
      sender: sms.address,
      sms_date: sms.date,
      parsed_amount: sms.parsed?.amount || null,
      parsed_operator: sms.parsed?.operator || null,
      parsed_reference: sms.parsed?.reference || null,
      parsed_datetime: sms.parsed?.datetime || null,
      parsed_transaction_id: sms.parsed?.transactionId || null,
    }));

    try {
      const res = await fetch(
        window.ETORF_CONFIG.API_BASE_URL + window.ETORF_CONFIG.ENDPOINTS.syncSms,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sms: payload }),
          credentials: 'include',
        }
      );

      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody.error || `HTTP ${res.status}`);
      }

      const data = await res.json();
      return {
        synced: data.data?.synced || smsList.length,
        matched: data.data?.matched || 0,
        validated: data.data?.validated || 0,
      };
    } catch (err) {
      console.error('[Sync] pushSmsToApi error:', err);
      throw err;
    }
  }

  // ----------------------------------------------------------------
  // Récupération des demandes en attente
  // ----------------------------------------------------------------

  /**
   * Récupère les demandes en attente de confirmation depuis l'API
   * @returns {Promise<Array>}
   */
  async function fetchPendingRequests() {
    try {
      const res = await fetch(
        window.ETORF_CONFIG.API_BASE_URL + window.ETORF_CONFIG.ENDPOINTS.pendingRequests,
        {
          method: 'GET',
          credentials: 'include',
        }
      );

      if (!res.ok) {
        if (res.status === 401) {
          throw new Error('Session expirée');
        }
        throw new Error(`HTTP ${res.status}`);
      }

      const data = await res.json();
      return data.data?.requests || [];
    } catch (err) {
      console.error('[Sync] fetchPendingRequests error:', err);
      return [];
    }
  }

  // ----------------------------------------------------------------
  // Récupération des livraisons en attente
  // ----------------------------------------------------------------

  /**
   * Récupère les livraisons en attente (à préciser + à confirmer)
   * @returns {Promise<{needMax: Array, toConfirm: Array}>}
   */
  async function fetchDeliveryRequests() {
    try {
      const res = await fetch(
        window.ETORF_CONFIG.API_BASE_URL + '/api/android/deliveries',
        {
          method: 'GET',
          credentials: 'include',
        }
      );

      if (!res.ok) {
        if (res.status === 401) {
          throw new Error('Session expirée');
        }
        throw new Error(`HTTP ${res.status}`);
      }

      const data = await res.json();
      return {
        needMax: data.data?.need_max_time || [],
        toConfirm: data.data?.to_confirm || [],
      };
    } catch (err) {
      console.error('[Sync] fetchDeliveryRequests error:', err);
      return { needMax: [], toConfirm: [] };
    }
  }

  // ----------------------------------------------------------------
  // Cycle complet de synchronisation
  // ----------------------------------------------------------------

  /**
   * Synchronisation complète :
   * 1. Récupère les SMS non traités
   * 2. Les envoie à l'API
   * 3. Récupère les demandes en attente
   * 4. Notifie le callback pour mise à jour UI
   */
  async function fullSync(onProgress) {
    if (syncInProgress) {
      console.log('[Sync] Sync déjà en cours, ignorée');
      return null;
    }
    if (!isOnline) {
      console.log('[Sync] Hors ligne, sync reportée');
      return null;
    }
    if (!window.Auth.isLoggedIn()) {
      console.log('[Sync] Non connecté, sync impossible');
      return null;
    }

    syncInProgress = true;
    if (onProgress) onProgress({ stage: 'start' });

    try {
      // 1. Récupérer les SMS non traités
      if (onProgress) onProgress({ stage: 'reading_sms' });
      const rawSms = await window.SmsReader.readQueuedSms();

      // 2. Parser chaque SMS
      const parsedSms = rawSms.map((s) => ({
        ...s,
        parsed: window.SmsReader.parseSms(s.body),
      }));

      // 3. Pousser à l'API
      if (parsedSms.length > 0) {
        if (onProgress) onProgress({ stage: 'pushing_sms', count: parsedSms.length });
        await pushSmsToApi(parsedSms);
      }

      // 4. Récupérer les demandes en attente
      if (onProgress) onProgress({ stage: 'fetching_pending' });
      const pendingRequests = await fetchPendingRequests();

      // 5. Mettre à jour le timestamp
      lastSyncAt = Date.now();
      localStorage.setItem(
        window.ETORF_CONFIG.STORAGE_KEYS.lastSyncAt,
        String(lastSyncAt)
      );

      if (onProgress) onProgress({ stage: 'done', pendingCount: pendingRequests.length });

      return {
        smsSynced: parsedSms.length,
        pendingRequests,
        lastSyncAt,
      };
    } catch (err) {
      console.error('[Sync] fullSync error:', err);
      if (onProgress) onProgress({ stage: 'error', error: err.message });
      throw err;
    } finally {
      syncInProgress = false;
    }
  }

  // ----------------------------------------------------------------
  // Auto-sync
  // ----------------------------------------------------------------

  async function autoSync(onProgress) {
    if (!isOnline) return null;
    if (!window.Auth.isLoggedIn()) return null;
    return await fullSync(onProgress);
  }

  // ----------------------------------------------------------------
  // Gestion d'un SMS entrant en temps réel
  // ----------------------------------------------------------------

  /**
   * Traite un SMS entrant (appelé par le listener SmsReader)
   * Envoie immédiatement à l'API si connecté
   */
  async function handleIncomingSms(sms) {
    if (!isOnline || !window.Auth.isLoggedIn()) {
      console.log('[Sync] SMS reçu hors ligne → stocké pour sync ultérieure');
      return;
    }

    const parsed = window.SmsReader.parseSms(sms.body);
    const enriched = { ...sms, parsed };

    try {
      await pushSmsToApi([enriched]);
      console.log('[Sync] SMS entrant synchronisé immédiatement');
    } catch (err) {
      console.error('[Sync] Erreur envoi SMS entrant:', err);
    }
  }

  // ----------------------------------------------------------------
  // Utilitaires
  // ----------------------------------------------------------------

  function getLastSyncAt() {
    if (lastSyncAt) return lastSyncAt;
    const stored = localStorage.getItem(window.ETORF_CONFIG.STORAGE_KEYS.lastSyncAt);
    return stored ? parseInt(stored, 10) : null;
  }

  function isSyncInProgress() {
    return syncInProgress;
  }

  // Exposition globale
  window.Sync = {
    fullSync,
    autoSync,
    handleIncomingSms,
    pushSmsToApi,
    fetchPendingRequests,
    fetchDeliveryRequests,
    getLastSyncAt,
    isSyncInProgress,
  };

  console.log('[ETORF] sync.js loaded');
})();
