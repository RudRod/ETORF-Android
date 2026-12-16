package com.etorf.app

import android.os.Bundle
import com.getcapacitor.BridgeActivity

class MainActivity : BridgeActivity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        // Enregistrement des plugins Kotlin custom AVANT super.onCreate
        registerPlugin(SmsReaderPlugin::class.java)
        registerPlugin(AutoUpdaterPlugin::class.java)
        registerPlugin(SecureStoragePlugin::class.java)

        super.onCreate(savedInstanceState)
    }
}
