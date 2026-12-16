package com.etorf.app

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.provider.Telephony

class SmsBroadcastReceiver : BroadcastReceiver() {

    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != Telephony.Sms.Intents.SMS_RECEIVED_ACTION) return

        val messages = Telephony.Sms.Intents.getMessagesFromIntent(intent)
        if (messages.isNullOrEmpty()) return

        // Regrouper les parties d'un SMS multi-segments en un seul message
        val grouped = mutableMapOf<String, StringBuilder>()
        var latestTimestamp = 0L

        for (msg in messages) {
            val address = msg.originatingAddress ?: continue
            val body = msg.messageBody ?: continue
            val timestamp = msg.timestampMillis

            val existing = grouped[address]
            if (existing == null) {
                grouped[address] = StringBuilder(body)
            } else {
                existing.append(body)
            }
            if (timestamp > latestTimestamp) latestTimestamp = timestamp
        }

        // Émettre un événement par expéditeur regroupé
        val plugin = SmsReaderPlugin.instance
        for ((address, bodyBuilder) in grouped) {
            val fullBody = bodyBuilder.toString()

            // On transmet l'événement au plugin si l'app est active
            if (plugin != null) {
                plugin.emitSmsReceived(address, fullBody, latestTimestamp)
            }

            // On stocke aussi en SharedPreferences pour que le JS puisse récupérer
            // les SMS reçus même si l'app était en arrière-plan ou fermée.
            val prefs = context.getSharedPreferences("ETORF_SMS_QUEUE", Context.MODE_PRIVATE)
            val existingQueue = prefs.getString("queue", "") ?: ""
            val entry = "$address|$latestTimestamp|${fullBody.replace("\n", " ")}"
            val newQueue = if (existingQueue.isEmpty()) entry else "$existingQueue\n$entry"
            prefs.edit().putString("queue", newQueue).apply()
        }
    }
}
