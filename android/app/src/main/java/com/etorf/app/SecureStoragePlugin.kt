package com.etorf.app

import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

@CapacitorPlugin(name = "SecureStorage")
class SecureStoragePlugin : Plugin() {

    private val keyStoreAlias = "etorf_secure_storage_key"
    private val transformation = "AES/GCM/NoPadding"
    private val gcmTagLength = 128

    // ===============================================================
    // Récupération/création de la clé dans Android Keystore
    // ===============================================================

    private fun getOrCreateKey(): SecretKey {
        val keyStore = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        val existing = keyStore.getKey(keyStoreAlias, null) as? SecretKey
        if (existing != null) return existing

        val keyGenerator = KeyGenerator.getInstance(
            KeyProperties.KEY_ALGORITHM_AES,
            "AndroidKeyStore"
        )
        keyGenerator.init(
            KeyGenParameterSpec.Builder(
                keyStoreAlias,
                KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT
            )
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .build()
        )
        return keyGenerator.generateKey()
    }

    // ===============================================================
    // Stocker une valeur chiffrée
    // ===============================================================

    @PluginMethod
    fun setItem(call: PluginCall) {
        val key = call.getString("key")
        val value = call.getString("value")

        if (key.isNullOrEmpty() || value == null) {
            call.reject("key et value requis")
            return
        }

        try {
            val secretKey = getOrCreateKey()
            val cipher = Cipher.getInstance(transformation)
            cipher.init(Cipher.ENCRYPT_MODE, secretKey)

            val iv = cipher.iv
            val encrypted = cipher.doFinal(value.toByteArray(Charsets.UTF_8))

            // Format : base64(iv) : base64(ciphertext)
            val payload = Base64.encodeToString(iv, Base64.NO_WRAP) +
                    ":" +
                    Base64.encodeToString(encrypted, Base64.NO_WRAP)

            val prefs = context.getSharedPreferences("ETORF_SECURE", android.content.Context.MODE_PRIVATE)
            prefs.edit().putString(key, payload).apply()

            call.resolve(JSObject().put("stored", true))
        } catch (e: Exception) {
            call.reject("Erreur stockage sécurisé : ${e.message}", e)
        }
    }

    // ===============================================================
    // Lire une valeur déchiffrée
    // ===============================================================

    @PluginMethod
    fun getItem(call: PluginCall) {
        val key = call.getString("key")
        if (key.isNullOrEmpty()) {
            call.reject("key requis")
            return
        }

        try {
            val prefs = context.getSharedPreferences("ETORF_SECURE", android.content.Context.MODE_PRIVATE)
            val payload = prefs.getString(key, null)
            if (payload == null) {
                val result = JSObject()
                result.put("value", null)
                call.resolve(result)
                return
            }

            val parts = payload.split(":")
            if (parts.size != 2) {
                call.reject("Format de données invalide")
                return
            }

            val iv = Base64.decode(parts[0], Base64.NO_WRAP)
            val encrypted = Base64.decode(parts[1], Base64.NO_WRAP)

            val secretKey = getOrCreateKey()
            val cipher = Cipher.getInstance(transformation)
            cipher.init(Cipher.DECRYPT_MODE, secretKey, GCMParameterSpec(gcmTagLength, iv))

            val decrypted = cipher.doFinal(encrypted).toString(Charsets.UTF_8)
            call.resolve(JSObject().put("value", decrypted))
        } catch (e: Exception) {
            call.reject("Erreur lecture sécurisée : ${e.message}", e)
        }
    }

    // ===============================================================
    // Supprimer une valeur
    // ===============================================================

    @PluginMethod
    fun removeItem(call: PluginCall) {
        val key = call.getString("key")
        if (key.isNullOrEmpty()) {
            call.reject("key requis")
            return
        }

        try {
            val prefs = context.getSharedPreferences("ETORF_SECURE", android.content.Context.MODE_PRIVATE)
            prefs.edit().remove(key).apply()
            call.resolve(JSObject().put("removed", true))
        } catch (e: Exception) {
            call.reject("Erreur suppression : ${e.message}", e)
        }
    }

    // ===============================================================
    // Effacer tout le stockage sécurisé
    // ===============================================================

    @PluginMethod
    fun clear(call: PluginCall) {
        try {
            val prefs = context.getSharedPreferences("ETORF_SECURE", android.content.Context.MODE_PRIVATE)
            prefs.edit().clear().apply()
            call.resolve(JSObject().put("cleared", true))
        } catch (e: Exception) {
            call.reject("Erreur clear : ${e.message}", e)
        }
    }
}
