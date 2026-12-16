package com.etorf.app

import android.Manifest
import android.content.ContentResolver
import android.database.Cursor
import android.net.Uri
import android.provider.Telephony
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.annotation.Permission
import com.getcapacitor.annotation.PermissionCallback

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
        if (getPermissionState("sms") != com.getcapacitor.PermissionState.GRANTED) {
            call.reject("Permission SMS non accordée")
            return
        }

        // Filtre : depuis un timestamp (ms) fourni par le JS
        val sinceMs = call.getLong("since", 0L) ?: 0L
        // Filtre : limite max de SMS à lire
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
