package com.etorf.app

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.util.Log

class BootReceiver : BroadcastReceiver() {

    companion object {
        private const val TAG = "ETORF_Boot"
    }

    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != Intent.ACTION_BOOT_COMPLETED &&
            intent.action != Intent.ACTION_LOCKED_BOOT_COMPLETED &&
            intent.action != "android.intent.action.QUICKBOOT_POWERON"
        ) {
            return
        }

        Log.i(TAG, "Boot détecté → préparation de la sync")

        // On stocke un flag pour que l'app sache qu'elle doit se resynchroniser
        // au prochain lancement (le JS lit ce flag et déclenche la sync).
        val prefs = context.getSharedPreferences("ETORF_BOOT", Context.MODE_PRIVATE)
        prefs.edit()
            .putBoolean("sync_required_on_next_launch", true)
            .putLong("boot_at", System.currentTimeMillis())
            .apply()
    }
}
