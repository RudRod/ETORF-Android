package com.etorf.app

import android.app.DownloadManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.SharedPreferences
import android.util.Log

class AutoUpdaterReceiver : BroadcastReceiver() {

    companion object {
        private const val TAG = "ETORF_AutoUpdater"
        const val PREFS_NAME = "ETORF_UPDATER"
        const val KEY_LAST_DOWNLOAD_ID = "last_download_id"
        const val KEY_LAST_DOWNLOAD_STATUS = "last_download_status"
        const val KEY_LAST_INSTALL_ATTEMPT = "last_install_attempt"
        const val KEY_PENDING_VERSION = "pending_version"
    }

    override fun onReceive(context: Context, intent: Intent) {
        val prefs: SharedPreferences =
            context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

        when (intent.action) {
            DownloadManager.ACTION_DOWNLOAD_COMPLETE -> {
                val downloadId = intent.getLongExtra(DownloadManager.EXTRA_DOWNLOAD_ID, -1L)
                if (downloadId == -1L) return

                Log.i(TAG, "Téléchargement terminé : id=$downloadId")
                prefs.edit()
                    .putLong(KEY_LAST_DOWNLOAD_ID, downloadId)
                    .apply()

                try {
                    val dm = context.getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
                    val query = DownloadManager.Query().setFilterById(downloadId)
                    dm.query(query).use { cursor ->
                        if (cursor != null && cursor.moveToFirst()) {
                            val status = cursor.getInt(
                                cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_STATUS)
                            )
                            prefs.edit()
                                .putInt(KEY_LAST_DOWNLOAD_STATUS, status)
                                .apply()

                            when (status) {
                                DownloadManager.STATUS_SUCCESSFUL -> {
                                    Log.i(TAG, "APK téléchargé avec succès")
                                }
                                DownloadManager.STATUS_FAILED -> {
                                    val reason = cursor.getInt(
                                        cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_REASON)
                                    )
                                    Log.e(TAG, "Téléchargement échoué (raison $reason)")
                                }
                                else -> {
                                    Log.d(TAG, "Statut téléchargement : $status")
                                }
                            }
                        }
                    }
                } catch (e: Exception) {
                    Log.e(TAG, "Erreur lecture statut download : ${e.message}", e)
                }
            }

            Intent.ACTION_PACKAGE_INSTALL -> {
                Log.i(TAG, "Événement PACKAGE_INSTALL reçu")
                prefs.edit()
                    .putLong(KEY_LAST_INSTALL_ATTEMPT, System.currentTimeMillis())
                    .apply()
            }

            Intent.ACTION_PACKAGE_REPLACED -> {
                Log.i(TAG, "APK remplacé (mise à jour installée)")
                // On nettoie le flag de version en attente
                prefs.edit()
                    .remove(KEY_PENDING_VERSION)
                    .putLong(KEY_LAST_INSTALL_ATTEMPT, System.currentTimeMillis())
                    .apply()
            }
        }
    }
}
