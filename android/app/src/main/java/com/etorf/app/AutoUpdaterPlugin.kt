package com.etorf.app

import android.app.DownloadManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.net.Uri
import android.os.Build
import android.os.Environment
import androidx.core.content.FileProvider
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest

@CapacitorPlugin(name = "AutoUpdater")
class AutoUpdaterPlugin : Plugin() {

    private var pendingCall: PluginCall? = null
    private var downloadId: Long = -1

    // ===============================================================
    // 1. Récupérer la version installée
    // ===============================================================

    @PluginMethod
    fun getCurrentVersion(call: PluginCall) {
        try {
            val pkgInfo = context.packageManager.getPackageInfo(context.packageName, 0)
            val versionName = pkgInfo.versionName ?: "0.0.0"
            val versionCode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                pkgInfo.longVersionCode.toInt()
            } else {
                @Suppress("DEPRECATION")
                pkgInfo.versionCode
            }

            val result = JSObject()
            result.put("versionName", versionName)
            result.put("versionCode", versionCode)
            call.resolve(result)
        } catch (e: Exception) {
            call.reject("Impossible de lire la version : ${e.message}", e)
        }
    }

    // ===============================================================
    // 2. Vérifier si une mise à jour est disponible
    // ===============================================================

    @PluginMethod
    fun checkForUpdate(call: PluginCall) {
        val apiUrl = call.getString("apiUrl") ?: "https://etorf.vercel.app/api/android/latest"

        // Appel réseau en arrière-plan
        Thread {
            try {
                val connection = URL(apiUrl).openConnection() as HttpURLConnection
                connection.requestMethod = "GET"
                connection.connectTimeout = 10000
                connection.readTimeout = 10000

                val responseCode = connection.responseCode
                if (responseCode != 200) {
                    call.reject("Erreur API : HTTP $responseCode")
                    return@Thread
                }

                val responseText = connection.inputStream.bufferedReader().use { it.readText() }
                val json = JSONObject(responseText)
                val data = json.optJSONObject("data")?.optJSONObject("release") ?: json

                val remoteVersionCode = data.optInt("versionCode", 0)
                val remoteVersionName = data.optString("versionName", "0.0.0")
                val apkUrl = data.optString("apkUrl", "")
                val sha256 = data.optString("sha256", "")
                val releaseNotes = data.optString("releaseNotes", "")

                // Version locale
                val pkgInfo = context.packageManager.getPackageInfo(context.packageName, 0)
                val localVersionCode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                    pkgInfo.longVersionCode.toInt()
                } else {
                    @Suppress("DEPRECATION")
                    pkgInfo.versionCode
                }

                val result = JSObject()
                result.put("updateAvailable", remoteVersionCode > localVersionCode)
                result.put("currentVersionCode", localVersionCode)
                result.put("remoteVersionCode", remoteVersionCode)
                result.put("remoteVersionName", remoteVersionName)
                result.put("apkUrl", apkUrl)
                result.put("sha256", sha256)
                result.put("releaseNotes", releaseNotes)

                call.resolve(result)
            } catch (e: Exception) {
                call.reject("Erreur vérification mise à jour : ${e.message}", e)
            }
        }.start()
    }

    // ===============================================================
    // 3. Télécharger l'APK en arrière-plan
    // ===============================================================

    @PluginMethod
    fun downloadApk(call: PluginCall) {
        val apkUrl = call.getString("apkUrl")
        val sha256 = call.getString("sha256")
        val versionName = call.getString("versionName") ?: "latest"

        if (apkUrl.isNullOrEmpty()) {
            call.reject("apkUrl requis")
            return
        }

        try {
            val dm = context.getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
            val fileName = "etorf-$versionName.apk"
            val destination = File(
                context.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS),
                fileName
            )
            if (destination.exists()) destination.delete()

            val request = DownloadManager.Request(Uri.parse(apkUrl))
                .setTitle("ETORF — Mise à jour")
                .setDescription("Téléchargement de la version $versionName")
                .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
                .setDestinationUri(Uri.fromFile(destination))
                .setMimeType("application/vnd.android.package-archive")

            downloadId = dm.enqueue(request)
            pendingCall = call

            // Enregistrer le receiver pour l'événement DOWNLOAD_COMPLETE
            val filter = IntentFilter(DownloadManager.ACTION_DOWNLOAD_COMPLETE)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                context.registerReceiver(downloadReceiver, filter, Context.RECEIVER_EXPORTED)
            } else {
                context.registerReceiver(downloadReceiver, filter)
            }

        } catch (e: Exception) {
            call.reject("Erreur téléchargement : ${e.message}", e)
        }
    }

    // ===============================================================
    // 4. Installer l'APK téléchargé
    // ===============================================================

    @PluginMethod
    fun installApk(call: PluginCall) {
        val versionName = call.getString("versionName") ?: "latest"
        val fileName = "etorf-$versionName.apk"
        val apkFile = File(
            context.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS),
            fileName
        )

        if (!apkFile.exists()) {
            call.reject("APK introuvable : ${apkFile.absolutePath}")
            return
        }

        try {
            val uri = FileProvider.getUriForFile(
                context,
                "${context.packageName}.fileprovider",
                apkFile
            )

            val intent = Intent(Intent.ACTION_VIEW).apply {
                setDataAndType(uri, "application/vnd.android.package-archive")
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            context.startActivity(intent)
            call.resolve(JSObject().put("started", true))
        } catch (e: Exception) {
            call.reject("Erreur installation : ${e.message}", e)
        }
    }

    // ===============================================================
    // Receiver : téléchargement terminé
    // ===============================================================

    private val downloadReceiver = object : BroadcastReceiver() {
        override fun onReceive(ctx: Context, intent: Intent) {
            val id = intent.getLongExtra(DownloadManager.EXTRA_DOWNLOAD_ID, -1L)
            if (id != downloadId) return

            try {
                val dm = context.getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
                val query = DownloadManager.Query().setFilterById(downloadId)
                val cursor = dm.query(query)
                cursor.use {
                    if (it.moveToFirst()) {
                        val status = it.getInt(it.getColumnIndexOrThrow(DownloadManager.COLUMN_STATUS))
                        if (status == DownloadManager.STATUS_SUCCESSFUL) {
                            val result = JSObject()
                            result.put("downloaded", true)
                            pendingCall?.resolve(result)
                        } else {
                            pendingCall?.reject("Téléchargement échoué (statut $status)")
                        }
                    }
                }
            } catch (e: Exception) {
                pendingCall?.reject("Erreur vérification : ${e.message}", e)
            } finally {
                pendingCall = null
                try {
                    context.unregisterReceiver(this)
                } catch (_: Exception) {}
            }
        }
    }

    // ===============================================================
    // 5. Vérification SHA-256 (côté JS ou Kotlin)
    // ===============================================================

    @PluginMethod
    fun verifyApk(call: PluginCall) {
        val versionName = call.getString("versionName") ?: "latest"
        val expectedSha256 = call.getString("sha256") ?: ""

        val apkFile = File(
            context.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS),
            "etorf-$versionName.apk"
        )

        if (!apkFile.exists()) {
            call.reject("APK introuvable")
            return
        }

        try {
            val digest = MessageDigest.getInstance("SHA-256")
            apkFile.inputStream().use { stream ->
                val buffer = ByteArray(8192)
                var read = stream.read(buffer)
                while (read > 0) {
                    digest.update(buffer, 0, read)
                    read = stream.read(buffer)
                }
            }
            val actual = digest.digest().joinToString("") { "%02x".format(it) }
            val result = JSObject()
            result.put("match", actual.equals(expectedSha256, ignoreCase = true))
            result.put("actualSha256", actual)
            result.put("expectedSha256", expectedSha256)
            call.resolve(result)
        } catch (e: Exception) {
            call.reject("Erreur vérification SHA-256 : ${e.message}", e)
        }
    }
}
