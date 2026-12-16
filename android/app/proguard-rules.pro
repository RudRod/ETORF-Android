# =====================================================================
# ETORF — Règles ProGuard / R8
# =====================================================================

# --- Capacitor ---
-keep class com.getcapacitor.** { *; }
-keep @com.getcapacitor.annotation.CapacitorPlugin class * { *; }
-keep class * extends com.getcapacitor.Plugin { *; }
-keep class * extends com.getcapacitor.BridgeActivity { *; }

# --- Plugins Kotlin custom ETORF ---
-keep class com.etorf.app.SmsReaderPlugin { *; }
-keep class com.etorf.app.SmsBroadcastReceiver { *; }
-keep class com.etorf.app.AutoUpdaterPlugin { *; }
-keep class com.etorf.app.AutoUpdaterReceiver { *; }
-keep class com.etorf.app.SecureStoragePlugin { *; }
-keep class com.etorf.app.MainActivity { *; }

# --- Méthodes @PluginMethod (appelées via réflexion par Capacitor) ---
-keepclassmembers class * extends com.getcapacitor.Plugin {
    @com.getcapacitor.PluginMethod <methods>;
}

# --- AndroidX & WebView ---
-keep class androidx.** { *; }
-keep class android.webkit.** { *; }
-keep class android.net.** { *; }
-keep class android.provider.Telephony$Sms** { *; }

# --- JSON / Sérialisation ---
-keepclassmembers class * {
    @org.json.* <fields>;
}
-keep class org.json.** { *; }

# --- Keystore / Crypto ---
-keep class javax.crypto.** { *; }
-keep class java.security.** { *; }
-keep class android.security.keystore.** { *; }

# --- Téléchargement APK ---
-keep class android.app.DownloadManager { *; }
-keep class android.app.DownloadManager$Query { *; }

# --- FileProvider ---
-keep class androidx.core.content.FileProvider { *; }

# --- Conserver les noms de classes pour les logs de crash (utile en debug release) ---
-keepattributes SourceFile,LineNumberTable
-renamesourcefileattribute SourceFile

# --- Supprimer les logs en release ---
-assumenosideeffects class android.util.Log {
    public static int v(...);
    public static int d(...);
    public static int i(...);
}
