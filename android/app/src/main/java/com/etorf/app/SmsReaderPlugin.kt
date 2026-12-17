package com.etorf.app

import android.Manifest
import android.content.ContentResolver
import android.database.Cursor
import android.media.AudioManager
import android.media.MediaPlayer
import android.media.RingtoneManager
import android.net.Uri
import android.os.Build
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.provider.Telephony
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.annotation.Permission
import com.getcapacitor.annotation.PermissionCallback
import com.getcapacitor.PermissionState

@CapacitorPlugin(
    name = "SmsReader",
    permissions = [
        Permission(
            alias = "sms",
            strings = [
                Manifest.permission.READ_SMS,
                Manifest.permission.RECEIVE_SMS
            ]
        )
    ]
)
class SmsReaderPlugin : Plugin() {

    // MediaPlayer courant (pour arrêter le son si besoin)
    private var alarmPlayer: MediaPlayer? = null

    // ===============================================================
    // Permissions
    // ===============================================================

    @PluginMethod
    fun checkPermissions(call: PluginCall) {
        val result = JSObject()
        result.put("sms", getPermissionState("sms"))
        call.resolve(result)
    }

    @PluginMethod
    fun requestPermissions(call: PluginCall) {
        requestPermissionForAlias("sms", call, "smsPermissionCallback")
    }

    @PermissionCallback
    private fun smsPermissionCallback(call: PluginCall) {
        val result = JSObject()
        result.put("sms", getPermissionState("sms"))
        call.resolve(result)
    }

    // ===============================================================
    // Lecture des SMS
    // ===============================================================

    @PluginMethod
    fun readRecentSms(call: PluginCall) {
        if (getPermissionState("sms") != PermissionState.GRANTED) {
            call.reject("Permission SMS non accordée")
            return
        }

        val sinceMs = call.getLong("since", 0L) ?: 0L
        val limit = call.getInt("limit", 100) ?: 100

        try {
            val smsList = JSArray()
            val contentResolver: ContentResolver = context.contentResolver
            val uri: Uri = Telephony.Sms.Inbox.CONTENT_URI

            val projection = arrayOf(
                Telephony.Sms._ID,
                Telephony.Sms.ADDRESS,
                Telephony.Sms.BODY,
                Telephony.Sms.DATE
            )

            val selection = if (sinceMs > 0) "${Telephony.Sms.DATE} >= ?" else null
            val selectionArgs = if (sinceMs > 0) arrayOf(sinceMs.toString()) else null
            val sortOrder = "${Telephony.Sms.DATE} DESC LIMIT $limit"

            val cursor: Cursor? = contentResolver.query(
                uri,
                projection,
                selection,
                selectionArgs,
                sortOrder
            )

            cursor?.use {
                val idIdx = it.getColumnIndex(Telephony.Sms._ID)
                val addrIdx = it.getColumnIndex(Telephony.Sms.ADDRESS)
                val bodyIdx = it.getColumnIndex(Telephony.Sms.BODY)
                val dateIdx = it.getColumnIndex(Telephony.Sms.DATE)

                while (it.moveToNext()) {
                    val sms = JSObject()
                    sms.put("id", it.getLong(idIdx))
                    sms.put("address", it.getString(addrIdx) ?: "")
                    sms.put("body", it.getString(bodyIdx) ?: "")
                    sms.put("date", it.getLong(dateIdx))
                    smsList.put(sms)
                }
            }

            val result = JSObject()
            result.put("sms", smsList)
            result.put("count", smsList.length())
            call.resolve(result)

        } catch (e: Exception) {
            call.reject("Erreur lecture SMS : ${e.message}", e)
        }
    }

    // ===============================================================
    // SON D'ALARME — pour les alertes urgentes (paiement à valider,
    // livraison à confirmer)
    // ===============================================================

    /**
     * Joue un son d'alarme fort + vibration pendant `durationMs` (défaut 5000ms).
     * Utilisé quand un paiement urgent doit être validé ou qu'une livraison
     * approche de son échéance.
     *
     * Appel JS : SmsReader.playAlarmSound({ durationMs: 5000, vibrate: true })
     */
    @PluginMethod
    fun playAlarmSound(call: PluginCall) {
        val durationMs = call.getInt("durationMs", 5000) ?: 5000
        val shouldVibrate = call.getBoolean("vibrate", true) ?: true

        try {
            // 1. Arrêter tout son en cours
            stopAlarmInternal()

            // 2. Récupérer le son d'alarme système (ou sonnerie par défaut)
            val alarmUri: Uri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM)
                ?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE)

            // 3. Créer et jouer le MediaPlayer
            alarmPlayer = MediaPlayer().apply {
                setDataSource(context, alarmUri)
                setAudioStreamType(AudioManager.STREAM_ALARM)
                isLooping = false
                prepare()

                // Volume max sur le canal alarme
                setVolume(1.0f, 1.0f)

                setOnCompletionListener {
                    stopAlarmInternal()
                }

                start()
            }

            // 4. Arrêter le son après durationMs
            android.os.Handler(android.os.Looper.getMainLooper()).postDelayed({
                stopAlarmInternal()
            }, durationMs.toLong())

            // 5. Vibrer (pattern alarme)
            if (shouldVibrate) {
                triggerVibration(durationMs)
            }

            call.resolve(JSObject().put("started", true).put("durationMs", durationMs))

        } catch (e: Exception) {
            call.reject("Erreur lecture alarme : ${e.message}", e)
        }
    }

    /**
     * Arrête le son d'alarme en cours
     * Appel JS : SmsReader.stopAlarmSound()
     */
    @PluginMethod
    fun stopAlarmSound(call: PluginCall) {
        stopAlarmInternal()
        call.resolve(JSObject().put("stopped", true))
    }

    private fun stopAlarmInternal() {
        try {
            alarmPlayer?.let {
                if (it.isPlaying) it.stop()
                it.release()
            }
            alarmPlayer = null
        } catch (e: Exception) {
            // Ignore
        }
    }

    private fun triggerVibration(durationMs: Int) {
        try {
            val vibrator: Vibrator = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                val vibratorManager = context.getSystemService(VibratorManager::class.java)
                vibratorManager.defaultVibrator
            } else {
                @Suppress("DEPRECATION")
                context.getSystemService(Vibrator::class.java)
            }

            // Pattern : vibrer 500ms, pause 300ms, répété
            val pattern = longArrayOf(0, 500, 300, 500, 300, 500, 300)

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                val effect = VibrationEffect.createWaveform(pattern, 0) // 0 = répéter
                vibrator.vibrate(effect)
                // Stopper la vibration après durationMs
                android.os.Handler(android.os.Looper.getMainLooper()).postDelayed({
                    vibrator.cancel()
                }, durationMs.toLong())
            } else {
                @Suppress("DEPRECATION")
                vibrator.vibrate(pattern, 0)
                android.os.Handler(android.os.Looper.getMainLooper()).postDelayed({
                    vibrator.cancel()
                }, durationMs.toLong())
            }
        } catch (e: Exception) {
            // Ignore — vibration non critique
        }
    }

    // ===============================================================
    // Émission d'un événement vers le JS (appelé par SmsBroadcastReceiver)
    // ===============================================================

    companion object {
        const val EVENT_SMS_RECEIVED = "smsReceived"
        var instance: SmsReaderPlugin? = null
    }

    override fun load() {
        super.load()
        instance = this
    }

    fun emitSmsReceived(address: String, body: String, date: Long) {
        val data = JSObject()
        data.put("address", address)
        data.put("body", body)
        data.put("date", date)
        notifyListeners(EVENT_SMS_RECEIVED, data)
    }
}
