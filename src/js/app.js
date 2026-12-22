/* ================================================================ */
/* ETORF Android — Orchestration principale                        */
/* ================================================================ */

(function () {
  'use strict';

  let currentView = 'loading';
  let currentPendingRequests = [];
  let currentNeedMaxRequests = [];
  let currentDeliveryRequests = [];
  let currentAccount = null;

  let currentConfirmRequest = null;
  let currentDeliveryMaxRequest = null;
  let currentDeliveryConfirmRequest = null;

  let deliveryCheckInterval = null;

  // ----------------------------------------------------------------
  // Utilitaires UI
  // ----------------------------------------------------------------

  function $(id) {
    return document.getElementById(id);
  }

  function showView(name) {
    document.querySelectorAll('.view').forEach((v) => v.classList.remove('active'));
    const view = $('view-' + name);
    if (view) view.classList.add('active');
    currentView = name;

    const showChrome = ['dashboard', 'settings'].includes(name);
    $('app-header').classList.toggle('hidden', !showChrome);
    $('bottom-nav').classList.toggle('hidden', !showChrome);

    document.querySelectorAll('.nav-item').forEach((item) => {
      item.classList.toggle('active', item.dataset.view === name);
    });
  }

  function showAlert(elementId, message, type = 'error') {
    const el = $(elementId);
    if (!el) return;
    el.className = 'alert alert-' + type;
    el.textContent = message;
    el.classList.remove('hidden');
  }

  function hideAlert(elementId) {
    const el = $(elementId);
    if (!el) return;
    el.classList.add('hidden');
  }

  function showToast(message, type = 'info') {
    const toast = document.createElement('div');
    toast.style.cssText = `
      position: fixed;
      bottom: 100px;
      left: 50%;
      transform: translateX(-50%);
      background: ${type === 'error' ? '#DC2626' : type === 'success' ? '#16A34A' : '#111827'};
      color: #fff;
      padding: 12px 20px;
      border-radius: 8px;
      font-size: 14px;
      z-index: 2000;
      box-shadow: 0 4px 12px rgba(0,0,0,0.2);
      max-width: 80%;
      text-align: center;
    `;
    toast.textContent = message;
    document.body.appendChild(toast);
    setTimeout(() => toast.remove(), window.ETORF_CONFIG.TIMEOUTS.toastDuration);
  }

  function formatDateTime(ts) {
    if (!ts) return '—';
    const d = new Date(ts);
    return d.toLocaleString('fr-FR', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  function formatAmount(n) {
    return Number(n || 0).toLocaleString('fr-FR');
  }

  function escapeHtml(str) {
    if (!str) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  // ----------------------------------------------------------------
  // Statut réseau
  // ----------------------------------------------------------------

  function updateNetworkIndicator() {
    const el = $('header-status');
    if (!el) return;
    if (navigator.onLine) {
      el.classList.remove('offline');
      el.classList.add('online');
      el.title = 'En ligne';
    } else {
      el.classList.remove('online');
      el.classList.add('offline');
      el.title = 'Hors ligne';
    }
  }

  window.addEventListener('online', updateNetworkIndicator);
  window.addEventListener('offline', updateNetworkIndicator);

  // ----------------------------------------------------------------
  // Vues
  // ----------------------------------------------------------------

  async function goToLogin() {
    showView('login');
    hideAlert('login-error');
  }

  async function goToPermissions() {
    showView('permissions');
    await refreshPermissionStates();
  }

  async function goToDashboard() {
    showView('dashboard');
    await loadDashboardData();
  }

  async function goToSettings() {
    showView('settings');
    await loadSettingsData();
  }

  // ----------------------------------------------------------------
  // Permissions
  // ----------------------------------------------------------------

  async function refreshPermissionStates() {
    try {
      const smsPerm = await window.SmsReader.checkPermissions();
      const btn = $('btn-perm-sms');
      if (smsPerm.sms === 'granted') {
        btn.textContent = '✓ Autorisé';
        btn.disabled = true;
        btn.classList.remove('btn-primary');
        btn.classList.add('btn-secondary');
      }
    } catch (err) {
      console.warn('[App] check sms perm:', err);
    }

    try {
      if (window.Capacitor?.Plugins?.LocalNotifications) {
        const notifPerm = await window.Capacitor.Plugins.LocalNotifications.checkPermissions();
        const btn = $('btn-perm-notif');
        if (notifPerm.display === 'granted') {
          btn.textContent = '✓ Autorisé';
          btn.disabled = true;
          btn.classList.remove('btn-primary');
          btn.classList.add('btn-secondary');
        }
      }
    } catch (err) {
      console.warn('[App] check notif perm:', err);
    }
  }

  async function requestSmsPermission() {
    try {
      const result = await window.SmsReader.requestPermissions();
      if (result.sms === 'granted') {
        showToast('Permission SMS accordée', 'success');
        await refreshPermissionStates();
      } else {
        showToast('Permission SMS refusée', 'error');
      }
    } catch (err) {
      showToast('Erreur : ' + err.message, 'error');
    }
  }

  async function requestNotifPermission() {
    try {
      if (window.Capacitor?.Plugins?.LocalNotifications) {
        const result = await window.Capacitor.Plugins.LocalNotifications.requestPermissions();
        if (result.display === 'granted') {
          showToast('Notifications autorisées', 'success');
          await refreshPermissionStates();
        } else {
          showToast('Notifications refusées', 'error');
        }
      } else {
        showToast('Notifications non disponibles', 'error');
      }
    } catch (err) {
      showToast('Erreur : ' + err.message, 'error');
    }
  }

  function requestInstallPermission() {
    try {
      window.open('package:com.etorf.app', '_system');
      showToast('Activez "Installer des applications inconnues" puis revenez', 'info');
    } catch (err) {
      showToast('Autorisez manuellement dans les paramètres', 'info');
    }
  }

  function requestBatteryPermission() {
    showToast('Désactivez l\'optimisation de batterie pour ETORF dans les paramètres', 'info');
  }

  // ----------------------------------------------------------------
  // Login / Logout
  // ----------------------------------------------------------------

  async function handleLogin(e) {
    e.preventDefault();
    hideAlert('login-error');

    const email = $('login-email').value.trim();
    const password = $('login-password').value;
    if (!email || !password) {
      showAlert('login-error', 'Email et mot de passe requis');
      return;
    }

    $('btn-login').disabled = true;
    $('btn-login').textContent = 'Connexion...';

    const result = await window.Auth.login(email, password);

    $('btn-login').disabled = false;
    $('btn-login').textContent = 'Se connecter';

    if (!result.ok) {
      showAlert('login-error', result.error);
      return;
    }

    const permissionsAccepted = localStorage.getItem(
      window.ETORF_CONFIG.STORAGE_KEYS.permissionsAccepted
    );
    if (!permissionsAccepted) {
      await goToPermissions();
    } else {
      await goToDashboard();
    }
  }

  async function handleLogout() {
    if (!confirm('Se déconnecter ?')) return;

    await window.Auth.logout();
    await window.SmsReader.removeSmsListener();
    if (deliveryCheckInterval) {
      clearInterval(deliveryCheckInterval);
      deliveryCheckInterval = null;
    }
    showToast('Déconnecté', 'success');
    await goToLogin();
  }

  // ----------------------------------------------------------------
  // Dashboard — chargement
  // ----------------------------------------------------------------

  async function loadDashboardData() {
    try {
      await window.Sync.fullSync((progress) => {
        if (progress.stage === 'error') {
          console.warn('[App] Sync error:', progress.error);
        }
      });
    } catch (err) {
      console.warn('[App] Sync initiale échouée:', err);
    }

    const pending = await window.Sync.fetchPendingRequests();
    const deliveries = await window.Sync.fetchDeliveryRequests();

    currentPendingRequests = pending || [];
    currentNeedMaxRequests = deliveries?.needMax || [];
    currentDeliveryRequests = deliveries?.toConfirm || [];

    renderPendingRequests();
    renderNeedMaxRequests();
    renderDeliveryRequests();
    renderSmsList();
    updateStats();

    const lastSync = window.Sync.getLastSyncAt();
    $('stat-last-sync').textContent = lastSync ? formatDateTime(lastSync) : '—';
  }

  function updateStats() {
    $('stat-pending').textContent = currentPendingRequests.length;
    $('stat-delivery').textContent =
      currentNeedMaxRequests.length + currentDeliveryRequests.length;
  }

  // ----------------------------------------------------------------
  // Rendu — Paiements à confirmer
  // ----------------------------------------------------------------

  function renderPendingRequests() {
    const container = $('pending-list');
    if (!container) return;

    if (currentPendingRequests.length === 0) {
      container.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon">✅</div>
          <p class="empty-text">Aucun paiement en attente</p>
        </div>
      `;
      return;
    }

    container.innerHTML = currentPendingRequests
      .map((pr) => {
        const isManual =
          pr.delivery_confirmation_required ||
          (pr.offer_delivery_type === 'after_payment' && pr.offer_delivery_mechanism === 'manual');

        return `
          <div class="pending-card" data-id="${pr.id}">
            <div class="pending-card-header">
              <div>
                <div class="pending-offer">${escapeHtml(pr.offer_name || 'Offre')}</div>
                <div class="pending-meta">
                  <span class="pending-ref">Réf ${pr.reference}</span>
                  ${pr.client_operator ? `<span>${escapeHtml(pr.client_operator)}</span>` : ''}
                </div>
                ${
                  isManual
                    ? `<div class="pending-meta" style="color:#C98800;margin-top:4px;">
                        📦 Livraison manuelle requise
                      </div>`
                    : ''
                }
              </div>
              <div class="pending-amount">${formatAmount(pr.amount_expected)} ${pr.currency || 'FCFA'}</div>
            </div>
            <div class="pending-actions">
              <button class="btn btn-primary" onclick="App.openConfirmModal('${pr.reference}')">
                Confirmer
              </button>
            </div>
          </div>
        `;
      })
      .join('');
  }

  // ----------------------------------------------------------------
  // Rendu — Livraisons à préciser
  // ----------------------------------------------------------------

  function renderNeedMaxRequests() {
    const container = $('need-max-list');
    if (!container) return;

    if (currentNeedMaxRequests.length === 0) {
      container.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon">✅</div>
          <p class="empty-text">Aucune livraison à préciser</p>
        </div>
      `;
      return;
    }

    container.innerHTML = currentNeedMaxRequests
      .map((pr) => {
        return `
          <div class="pending-card" style="border-left-color:#F2A900;" data-id="${pr.id}">
            <div class="pending-card-header">
              <div>
                <div class="pending-offer">${escapeHtml(pr.offer_name || 'Offre')}</div>
                <div class="pending-meta">
                  <span class="pending-ref">Réf ${pr.reference}</span>
                  ${
                    pr.delivery_interval_hours
                      ? `<span>Intervalle indicatif : ${pr.delivery_interval_hours}h</span>`
                      : ''
                  }
                </div>
              </div>
              <div class="pending-amount">${formatAmount(pr.amount_expected)} ${pr.currency || 'FCFA'}</div>
            </div>
            <div class="pending-actions">
              <button class="btn btn-primary" onclick="App.openDeliveryMaxModal('${pr.reference}')">
                Préciser le temps max
              </button>
            </div>
          </div>
        `;
      })
      .join('');
  }

  // ----------------------------------------------------------------
  // Rendu — Livraisons à confirmer
  // ----------------------------------------------------------------

  function renderDeliveryRequests() {
    const container = $('delivery-list');
    if (!container) return;

    if (currentDeliveryRequests.length === 0) {
      container.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon">✅</div>
          <p class="empty-text">Aucune livraison en cours</p>
        </div>
      `;
      return;
    }

    const now = Date.now();

    container.innerHTML = currentDeliveryRequests
      .map((pr) => {
        const deadline = pr.delivery_deadline_at ? new Date(pr.delivery_deadline_at).getTime() : 0;
        const msLeft = deadline - now;
        const isOverdue = msLeft < 0;
        const isUrgent = msLeft > 0 && msLeft < 5 * 60 * 1000;

        const hoursLeft = Math.floor(msLeft / (60 * 60 * 1000));
        const minutesLeft = Math.floor((msLeft % (60 * 60 * 1000)) / (60 * 1000));

        const timeLabel = isOverdue
          ? '⚠️ Dépassée'
          : `${hoursLeft}h ${minutesLeft}min`;

        const cardStyle = isUrgent
          ? 'border-left-color:#DC2626; background:#FEE2E2;'
          : isOverdue
          ? 'border-left-color:#DC2626; background:#FEE2E2;'
          : 'border-left-color:#0E7C66;';

        return `
          <div class="pending-card" style="${cardStyle}" data-id="${pr.id}">
            <div class="pending-card-header">
              <div>
                <div class="pending-offer">${escapeHtml(pr.offer_name || 'Offre')}</div>
                <div class="pending-meta">
                  <span class="pending-ref">Réf ${pr.reference}</span>
                </div>
                <div class="pending-meta" style="margin-top:4px; color:${isOverdue || isUrgent ? '#991B1B' : '#6B7280'};">
                  <span>Échéance : ${formatDateTime(pr.delivery_deadline_at)}</span>
                  <span style="font-weight:600;">${timeLabel}</span>
                </div>
              </div>
              <div class="pending-amount">${formatAmount(pr.amount_expected)} ${pr.currency || 'FCFA'}</div>
            </div>
            <div class="pending-actions">
              <button class="btn btn-primary" onclick="App.openDeliveryConfirmModal('${pr.reference}')">
                ✅ Confirmer la livraison
              </button>
            </div>
          </div>
        `;
      })
      .join('');
  }

  // ----------------------------------------------------------------
  // Rendu — SMS
  // ----------------------------------------------------------------

  function renderSmsList() {
    const container = $('sms-list');
    if (!container) return;

    const lastSmsRaw = localStorage.getItem('etorf_last_sms_display');
    const sms = lastSmsRaw ? JSON.parse(lastSmsRaw) : [];

    if (sms.length === 0) {
      container.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon">📭</div>
          <p class="empty-text">Aucun SMS récent</p>
        </div>
      `;
      return;
    }

    container.innerHTML = sms
      .slice(0, 10)
      .map(
        (s) => `
          <div class="sms-card">
            <div class="sms-header">
              <span>${escapeHtml(s.address)}</span>
              <span>${formatDateTime(s.date)}</span>
            </div>
            <div class="sms-body">${escapeHtml(s.body)}</div>
          </div>
        `
      )
      .join('');
  }

  // ----------------------------------------------------------------
  // MODALE — Confirmation paiement
  // ----------------------------------------------------------------

  function openConfirmModal(reference) {
    const request = currentPendingRequests.find((r) => r.reference === reference);
    if (!request) return;

    currentConfirmRequest = request;

    $('modal-summary').innerHTML = `
      <div class="modal-summary-row">
        <span>Offre</span>
        <span>${escapeHtml(request.offer_name || 'Offre')}</span>
      </div>
      <div class="modal-summary-row">
        <span>Montant attendu</span>
        <span>${formatAmount(request.amount_expected)} ${request.currency || 'FCFA'}</span>
      </div>
      <div class="modal-summary-row">
        <span>Référence</span>
        <span class="font-mono">${request.reference}</span>
      </div>
      <div class="modal-summary-row">
        <span>Opérateur</span>
        <span>${escapeHtml(request.client_operator || '—')}</span>
      </div>
    `;

    $('check-amount').checked = false;
    $('check-datetime').checked = false;
    $('check-operator').checked = false;
    $('modal-confirm-btn').disabled = true;
    hideAlert('modal-error');

    $('modal-confirm').classList.remove('hidden');
  }

  function closeConfirmModal() {
    $('modal-confirm').classList.add('hidden');
    currentConfirmRequest = null;
  }

  function updateConfirmButtonState() {
    const allChecked =
      $('check-amount').checked &&
      $('check-datetime').checked &&
      $('check-operator').checked;
    $('modal-confirm-btn').disabled = !allChecked;
  }

  async function submitConfirmation() {
    if (!currentConfirmRequest) return;
    if (
      !$('check-amount').checked ||
      !$('check-datetime').checked ||
      !$('check-operator').checked
    ) {
      return;
    }

    hideAlert('modal-error');
    $('modal-confirm-btn').disabled = true;
    $('modal-confirm-btn').textContent = 'Confirmation...';

    try {
      const url = window.buildEndpoint(
        window.ETORF_CONFIG.ENDPOINTS.manualConfirm,
        { ref: currentConfirmRequest.reference }
      );

      const res = await window.Auth.authedFetch(url, {
        method: 'POST',
        body: JSON.stringify({
          amount_ok: $('check-amount').checked,
          datetime_ok: $('check-datetime').checked,
          operator_ok: $('check-operator').checked,
        }),
        credentials: 'include',
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Erreur lors de la confirmation');
      }

      closeConfirmModal();
      showToast('Paiement validé ✓', 'success');
      await loadDashboardData();
    } catch (err) {
      showAlert('modal-error', err.message);
      $('modal-confirm-btn').disabled = false;
      $('modal-confirm-btn').textContent = 'Confirmer le paiement';
    }
  }

  // ----------------------------------------------------------------
  // MODALE — Préciser temps max de livraison
  // ----------------------------------------------------------------

  function openDeliveryMaxModal(reference) {
    const request = currentNeedMaxRequests.find((r) => r.reference === reference);
    if (!request) return;

    currentDeliveryMaxRequest = request;

    $('delivery-max-summary').innerHTML = `
      <div class="modal-summary-row">
        <span>Offre</span>
        <span>${escapeHtml(request.offer_name || 'Offre')}</span>
      </div>
      <div class="modal-summary-row">
        <span>Montant</span>
        <span>${formatAmount(request.amount_expected)} ${request.currency || 'FCFA'}</span>
      </div>
      <div class="modal-summary-row">
        <span>Référence</span>
        <span class="font-mono">${request.reference}</span>
      </div>
      ${
        request.delivery_interval_hours
          ? `<div class="modal-summary-row">
              <span>Intervalle indicatif</span>
              <span>${request.delivery_interval_hours}h</span>
            </div>`
          : ''
      }
    `;

    $('delivery-max-hours').value = request.delivery_interval_hours || '';
    hideAlert('delivery-max-error');

    $('modal-delivery-max').classList.remove('hidden');
  }

  function closeDeliveryMaxModal() {
    $('modal-delivery-max').classList.add('hidden');
    currentDeliveryMaxRequest = null;
  }

  async function submitDeliveryMax() {
    if (!currentDeliveryMaxRequest) return;

    const hours = parseInt($('delivery-max-hours').value, 10);
    if (isNaN(hours) || hours < 1 || hours > 720) {
      showAlert('delivery-max-error', 'Entrez un nombre entre 1 et 720 heures');
      return;
    }

    hideAlert('delivery-max-error');
    $('delivery-max-submit').disabled = true;
    $('delivery-max-submit').textContent = 'Enregistrement...';

    try {
      const url = window.buildEndpoint('/api/payment-requests/{ref}/set-delivery-max', {
        ref: currentDeliveryMaxRequest.reference,
      });

      const res = await window.Auth.authedFetch(url, {
        method: 'POST',
        body: JSON.stringify({ delivery_max_time_hours: hours }),
        credentials: 'include',
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Erreur lors de la définition');
      }

      closeDeliveryMaxModal();
      showToast('Temps max défini ✓', 'success');
      await loadDashboardData();
    } catch (err) {
      showAlert('delivery-max-error', err.message);
      $('delivery-max-submit').disabled = false;
      $('delivery-max-submit').textContent = 'Définir le temps max';
    }
  }

  // ----------------------------------------------------------------
  // MODALE — Confirmer la livraison
  // ----------------------------------------------------------------

  function openDeliveryConfirmModal(reference) {
    const request = currentDeliveryRequests.find((r) => r.reference === reference);
    if (!request) return;

    currentDeliveryConfirmRequest = request;

    $('delivery-confirm-summary').innerHTML = `
      <div class="modal-summary-row">
        <span>Offre</span>
        <span>${escapeHtml(request.offer_name || 'Offre')}</span>
      </div>
      <div class="modal-summary-row">
        <span>Montant</span>
        <span>${formatAmount(request.amount_expected)} ${request.currency || 'FCFA'}</span>
      </div>
      <div class="modal-summary-row">
        <span>Référence</span>
        <span class="font-mono">${request.reference}</span>
      </div>
      <div class="modal-summary-row">
        <span>Échéance</span>
        <span>${formatDateTime(request.delivery_deadline_at)}</span>
      </div>
    `;

    $('delivery-confirm-note').value = '';
    hideAlert('delivery-confirm-error');

    $('modal-delivery-confirm').classList.remove('hidden');
  }

  function closeDeliveryConfirmModal() {
    $('modal-delivery-confirm').classList.add('hidden');
    currentDeliveryConfirmRequest = null;
  }

  async function submitDeliveryConfirm() {
    if (!currentDeliveryConfirmRequest) return;

    const note = $('delivery-confirm-note').value.trim();

    hideAlert('delivery-confirm-error');
    $('delivery-confirm-submit').disabled = true;
    $('delivery-confirm-submit').textContent = 'Confirmation...';

    try {
      const url = window.buildEndpoint('/api/payment-requests/{ref}/confirm-delivery', {
        ref: currentDeliveryConfirmRequest.reference,
      });

      const res = await window.Auth.authedFetch(url, {
        method: 'POST',
        body: JSON.stringify({ note: note || undefined }),
        credentials: 'include',
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Erreur lors de la confirmation');
      }

      const concluded = data.data?.delivery?.delivery_concluded;

      closeDeliveryConfirmModal();
      showToast(
        concluded
          ? 'Livraison confirmée — Transaction conclue ✓'
          : 'Livraison confirmée. En attente du client.',
        'success'
      );
      await loadDashboardData();
    } catch (err) {
      showAlert('delivery-confirm-error', err.message);
      $('delivery-confirm-submit').disabled = false;
      $('delivery-confirm-submit').textContent = '✅ Confirmer la livraison';
    }
  }

  // ----------------------------------------------------------------
  // Modale mise à jour
  // ----------------------------------------------------------------

  function openUpdateModal(updateInfo) {
    $('update-current').textContent = 'v' + (window.App?.currentVersionName || '1.0.0');
    $('update-remote').textContent = 'v' + updateInfo.versionName;
    $('update-notes').textContent = updateInfo.releaseNotes || 'Améliorations et corrections.';
    $('update-progress').classList.add('hidden');
    $('update-download').classList.remove('hidden');
    $('update-install').classList.add('hidden');
    $('modal-update').classList.remove('hidden');
  }

  function closeUpdateModal() {
    $('modal-update').classList.add('hidden');
    window.AutoUpdater.dismissPendingUpdate();
  }

  async function handleDownloadUpdate() {
    const btn = $('update-download');
    btn.disabled = true;
    btn.textContent = 'Téléchargement...';
    $('update-progress').classList.remove('hidden');
    $('update-progress-fill').style.width = '20%';
    $('update-progress-text').textContent = 'Téléchargement en cours...';

    try {
      await window.AutoUpdater.downloadUpdate();
      $('update-progress-fill').style.width = '70%';
      $('update-progress-text').textContent = 'Vérification SHA-256...';

      const verify = await window.AutoUpdater.verifyDownloadedApk();
      if (!verify.match) {
        throw new Error('SHA-256 invalide. APK corrompu.');
      }

      $('update-progress-fill').style.width = '100%';
      $('update-progress-text').textContent = 'Prêt à installer';

      $('update-download').classList.add('hidden');
      $('update-install').classList.remove('hidden');
    } catch (err) {
      showToast('Erreur : ' + err.message, 'error');
      btn.disabled = false;
      btn.textContent = 'Télécharger';
      $('update-progress').classList.add('hidden');
    }
  }

  async function handleInstallUpdate() {
    try {
      await window.AutoUpdater.installUpdate();
    } catch (err) {
      showToast('Erreur : ' + err.message, 'error');
    }
  }

  // ----------------------------------------------------------------
  // Paramètres
  // ----------------------------------------------------------------

  async function loadSettingsData() {
    const version = await window.AutoUpdater.getCurrentVersion();
    window.App = window.App || {};
    window.App.currentVersionName = version.versionName;

    $('settings-version').textContent = 'v' + version.versionName;
    const lastCheck = window.AutoUpdater.getLastCheckAt();
    $('settings-last-update-check').textContent = lastCheck ? formatDateTime(lastCheck) : '—';

    const lastSync = window.Sync.getLastSyncAt();
    $('settings-last-sync').textContent = lastSync ? formatDateTime(lastSync) : '—';
    $('settings-network-status').textContent = navigator.onLine ? 'En ligne' : 'Hors ligne';
  }

  async function handleCheckUpdate() {
    showToast('Vérification des mises à jour...', 'info');
    const result = await window.AutoUpdater.checkForUpdate();
    if (result.updateAvailable) {
      const update = window.AutoUpdater.getPendingUpdate();
      openUpdateModal(update);
    } else {
      showToast('Vous êtes à jour ✓', 'success');
    }
  }

  async function handleForceSync() {
    showToast('Synchronisation...', 'info');
    try {
      await window.Sync.fullSync();
      showToast('Synchronisé ✓', 'success');
      await loadSettingsData();
    } catch (err) {
      showToast('Erreur : ' + err.message, 'error');
    }
  }

  // ----------------------------------------------------------------
  // Listener SMS entrant (temps réel)
  // ----------------------------------------------------------------

  async function startSmsListener() {
    await window.SmsReader.addSmsListener(async (sms) => {
      console.log('[App] Nouveau SMS entrant:', sms.address);

      const lastSmsRaw = localStorage.getItem('etorf_last_sms_display');
      let smsList = lastSmsRaw ? JSON.parse(lastSmsRaw) : [];
      smsList.unshift({
        address: sms.address,
        body: sms.body,
        date: sms.date,
      });
      smsList = smsList.slice(0, 20);
      localStorage.setItem('etorf_last_sms_display', JSON.stringify(smsList));

      // Analyser le SMS et appeler /api/sync pour savoir si le receveur doit agir
      const parsed = window.SmsReader.parseSms(sms.body);
      let requiresAction = false;

      try {
        const result = await window.Sync.pushSmsToApi([{ ...sms, parsed }]);
        // Le serveur renvoie processed avec requires_receiver_action
        if (result && result.requires_receiver_action) {
          requiresAction = true;
        }
      } catch (err) {
        console.error('[App] Erreur sync SMS:', err);
        // En cas d'erreur, on considère qu'une action est requise (sécurité)
        requiresAction = true;
      }

      if (currentView === 'dashboard') {
        await loadDashboardData();
      }

      // ⚠️ Alarme UNIQUEMENT si le receveur doit agir (validation manuelle requise)
      if (requiresAction) {
        try {
          if (window.Capacitor?.Plugins?.SmsReader?.playAlarmSound) {
            await window.Capacitor.Plugins.SmsReader.playAlarmSound();
          }
        } catch (err) {
          // non bloquant
        }
        showToast('🔔 Paiement à confirmer', 'info');
      } else {
        // Notification silencieuse (pas d'alarme)
        showToast('Paiement détecté ✓', 'success');
      }
    });
  }

  // ----------------------------------------------------------------
  // Check périodique des livraisons manuelles en attente
  // (alarme si le receveur doit confirmer une livraison)
  // ----------------------------------------------------------------

  async function checkPendingDeliveries() {
    if (!navigator.onLine) return;
    if (!window.Auth.isLoggedIn()) return;
    if (currentView === 'login' || currentView === 'loading') return;

    try {
      const deliveries = await window.Sync.fetchDeliveryRequests();
      const toConfirm = deliveries?.toConfirm || [];
      const needMax = deliveries?.needMax || [];

      // Le receveur doit agir si :
      // - il y a des livraisons à confirmer (temps max déjà défini)
      // - OU des livraisons à préciser (temps max à définir)
      const requiresAction = toConfirm.length > 0 || needMax.length > 0;

      if (requiresAction) {
        try {
          if (window.Capacitor?.Plugins?.SmsReader?.playAlarmSound) {
            await window.Capacitor.Plugins.SmsReader.playAlarmSound({ durationMs: 4000 });
          }
        } catch (err) {
          // non bloquant
        }
        showToast(`📦 ${toConfirm.length + needMax.length} livraison(s) en attente`, 'info');
      }
    } catch (err) {
      console.warn('[App] checkPendingDeliveries error:', err);
    }
  }

  function startDeliveryCheckInterval() {
    // Check toutes les 30 minutes
    if (deliveryCheckInterval) return;
    deliveryCheckInterval = setInterval(() => {
      checkPendingDeliveries();
    }, 30 * 60 * 1000);

    // Premier check 1 minute après le démarrage
    setTimeout(() => checkPendingDeliveries(), 60 * 1000);
  }

  // ----------------------------------------------------------------
  // Vérification MAJ au démarrage
  // ----------------------------------------------------------------

  async function checkUpdateOnStartup() {
    try {
      const result = await window.AutoUpdater.checkForUpdate();
      if (result.updateAvailable) {
        const update = window.AutoUpdater.getPendingUpdate();
        setTimeout(() => openUpdateModal(update), 3000);
      }
    } catch (err) {
      console.warn('[App] check update startup error:', err);
    }
  }

  // ----------------------------------------------------------------
  // DÉMARRAGE
  // ----------------------------------------------------------------

  async function bootstrap() {
    console.log('[App] Bootstrap...');
    updateNetworkIndicator();

    const isLoggedIn = await window.Auth.validateSession();
    if (!isLoggedIn) {
      await goToLogin();
      return;
    }

    const permissionsAccepted = localStorage.getItem(
      window.ETORF_CONFIG.STORAGE_KEYS.permissionsAccepted
    );
    if (!permissionsAccepted) {
      await goToPermissions();
      return;
    }

    await startSmsListener();
    startDeliveryCheckInterval();
    await goToDashboard();

    setTimeout(() => checkUpdateOnStartup(), 5000);
  }

  // ----------------------------------------------------------------
  // ÉVÉNEMENTS UI
  // ----------------------------------------------------------------

  function bindEvents() {
    $('form-login').addEventListener('submit', handleLogin);
    $('btn-logout').addEventListener('click', handleLogout);

    $('btn-refresh').addEventListener('click', async () => {
      showToast('Synchronisation...', 'info');
      await loadDashboardData();
      showToast('Synchronisé ✓', 'success');
    });

    $('btn-perm-sms').addEventListener('click', requestSmsPermission);
    $('btn-perm-notif').addEventListener('click', requestNotifPermission);
    $('btn-perm-install').addEventListener('click', requestInstallPermission);
    $('btn-perm-battery').addEventListener('click', requestBatteryPermission);
    $('btn-permissions-continue').addEventListener('click', async () => {
      localStorage.setItem(window.ETORF_CONFIG.STORAGE_KEYS.permissionsAccepted, 'true');
      await startSmsListener();
      startDeliveryCheckInterval();
      await goToDashboard();
    });

    document.querySelectorAll('.nav-item').forEach((item) => {
      item.addEventListener('click', async () => {
        const view = item.dataset.view;
        if (view === 'dashboard') await goToDashboard();
        else if (view === 'settings') await goToSettings();
      });
    });

    $('modal-close').addEventListener('click', closeConfirmModal);
    $('modal-cancel').addEventListener('click', closeConfirmModal);
    $('modal-confirm-btn').addEventListener('click', submitConfirmation);
    ['check-amount', 'check-datetime', 'check-operator'].forEach((id) => {
      $(id).addEventListener('change', updateConfirmButtonState);
    });

    $('delivery-max-close').addEventListener('click', closeDeliveryMaxModal);
    $('delivery-max-cancel').addEventListener('click', closeDeliveryMaxModal);
    $('delivery-max-submit').addEventListener('click', submitDeliveryMax);

    $('delivery-confirm-close').addEventListener('click', closeDeliveryConfirmModal);
    $('delivery-confirm-cancel').addEventListener('click', closeDeliveryConfirmModal);
    $('delivery-confirm-submit').addEventListener('click', submitDeliveryConfirm);

    $('update-close').addEventListener('click', closeUpdateModal);
    $('update-later').addEventListener('click', closeUpdateModal);
    $('update-download').addEventListener('click', handleDownloadUpdate);
    $('update-install').addEventListener('click', handleInstallUpdate);

    $('btn-check-update').addEventListener('click', handleCheckUpdate);
    $('btn-force-sync').addEventListener('click', handleForceSync);
  }

  window.App = window.App || {};
  window.App = {
    ...window.App,
    openConfirmModal,
    openDeliveryMaxModal,
    openDeliveryConfirmModal,
    goToDashboard,
    goToSettings,
    goToLogin,
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      bindEvents();
      bootstrap();
    });
  } else {
    bindEvents();
    bootstrap();
  }

  console.log('[ETORF] app.js loaded');
})();
