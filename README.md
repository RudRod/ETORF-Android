# ETORF — Application Android

Application Android officielle d'ETORF : **Easy Traceability of Online Received Funds**.

> **Filiale de Nour Enterprises BJ**

Cette application permet à un receveur de fonds (développeur, marketplace, freelance, entreprise) de :
- Lire automatiquement les SMS de réception Mobile Money
- Faire correspondre chaque SMS avec les demandes de paiement en attente
- Valider les paiements même **hors ligne**
- Synchroniser dès le retour d'une connexion internet
- Recevoir les notifications de paiement
- Se mettre à jour automatiquement dès qu'une nouvelle version est disponible

---

## 🏗️ Stack technique

| Composant | Technologie |
|---|---|
| **Wrapper natif** | [Capacitor 6](https://capacitorjs.com/) |
| **Langage principal** | TypeScript (web) + Kotlin (plugins natifs) |
| **UI** | Web (HTML/CSS/JS) embarqué dans WebView |
| **Lecture SMS** | Plugin Kotlin custom (`READ_SMS` + `BroadcastReceiver`) |
| **Stockage local** | SQLite via `@capacitor-community/sqlite` |
| **Stockage sécurisé** | Android Keystore (pour la clé secrète) |
| **Mises à jour auto** | Plugin Kotlin custom + GitHub Releases |
| **Build & distribution** | GitHub Actions + GitHub Releases |
| **Signature APK** | Keystore de release (stocké dans GitHub Secrets) |

---

## 📦 Structure du projet

```

ETORF-Android/
├── android/                              ← projet natif Android (Gradle)
│   ├── app/
│   │   ├── build.gradle                  ← config de build + signing
│   │   └── src/main/
│   │       ├── AndroidManifest.xml       ← permissions (READ_SMS, INTERNET, etc.)
│   │       └── java/com/etorf/app/
│   │           ├── MainActivity.kt       ← activité principale
│   │           ├── SmsReaderPlugin.kt    ← plugin Capacitor : lecture SMS
│   │           ├── SmsBroadcastReceiver.kt ← réception SMS en temps réel
│   │           ├── AutoUpdaterPlugin.kt  ← plugin Capacitor : MAJ auto
│   │           └── SecureStoragePlugin.kt ← Android Keystore (clé secrète)
│   └── build.gradle
├── src/                                  ← code web (Capacitor wrapper)
│   ├── index.html
│   ├── js/
│   │   ├── sms-reader.js                 ← pont JS ↔ plugin SMS
│   │   ├── auto-updater.js               ← pont JS ↔ plugin MAJ
│   │   ├── sync.js                       ← logique de synchronisation
│   │   └── auth.js                       ← authentification
│   └── styles/
├── .github/
│   └── workflows/
│       └── build-apk.yml                 ← build APK signé + Release GitHub
├── capacitor.config.ts
├── package.json
├── tsconfig.json
├── .gitignore
└── README.md

```

---

## ⚙️ Prérequis pour builder

- **Node.js** 20+
- **Java JDK** 17 (pour Gradle)
- **Android SDK** (via Android Studio, ou en CI via `android-actions/setup-android`)
- **Capacitor CLI** (`npm install -g @capacitor/cli`)

Tous les builds de production se font **automatiquement via GitHub Actions** — aucun build local n'est nécessaire.

---

## 🔄 Mises à jour automatiques

### Fonctionnement

1. **Au démarrage** de l'app, et à chaque retour au premier plan, l'app appelle l'API ETORF :
```

GET https://etorf.vercel.app/api/android/latest

```
   Cette API retourne la dernière version disponible :
   ```json
   {
     "versionCode": 5,
     "versionName": "1.2.0",
     "apkUrl": "https://github.com/RudRod/ETORF-Android/releases/download/v1.2.0/etorf-1.2.0.apk",
     "sha256": "a1b2c3d4...",
     "releaseNotes": "Corrections diverses et amélioration de la lecture SMS."
   }
```

2. Comparaison : l'app compare versionCode distant avec le sien.
3. Si une version plus récente existe :
   · Téléchargement automatique de l'APK en arrière-plan
   · Vérification SHA-256 du fichier téléchargé
   · Notification système : "Mise à jour prête, cliquez pour installer"
   · L'utilisateur confirme l'installation (contrainte Android)
   · L'app redémarre sur la nouvelle version

Déclencheurs de vérification

· ✅ Au lancement de l'app (immédiat)
· ✅ Au retour au premier plan (app revient du background)
· ✅ Toutes les 6 heures en arrière-plan (WorkManager)
· ✅ Bouton manuel "Vérifier les mises à jour" dans les paramètres

Politique de rollback

Les 3 dernières versions restent disponibles dans les Releases GitHub pour permettre un downgrade manuel en cas de problème.

---

🔐 Sécurité

Permissions Android demandées

Permission Justification
READ_SMS Lecture des SMS de réception Mobile Money (cœur de l'app)
RECEIVE_SMS Notification en temps réel des nouveaux SMS
INTERNET Synchronisation avec l'API ETORF
ACCESS_NETWORK_STATE Détection du retour de connexion
POST_NOTIFICATIONS Notifications locales (Android 13+)
REQUEST_INSTALL_PACKAGES Installation des mises à jour APK
FOREGROUND_SERVICE Synchronisation en arrière-plan

Bonnes pratiques

· ✅ Aucun mot de passe stocké en clair (utilise Android Keystore)
· ✅ Clé secrète du projet stockée dans Android Keystore (chiffrement matériel)
· ✅ Vérification SHA-256 avant toute installation de mise à jour
· ✅ Aucune donnée envoyée sans le consentement explicite de l'utilisateur
· ✅ HTTPS uniquement (aucune requête HTTP)
· ✅ Seuls les SMS de réception de paiement sont lus et transmis (pas les SMS personnels)

Conformité

· Politique de confidentialité ETORF respectée
· Permissions déclarées à l'installation
· Avertissement affiché avant la première lecture de SMS

---

🔐 Signature de l'APK

Keystore de release

Le keystore de release est stocké en base64 dans les Secrets GitHub du repo :

Secret Description
KEYSTORE_BASE64 Keystore .jks encodé en base64
KEYSTORE_PASSWORD Mot de passe du keystore
KEY_ALIAS Alias de la clé dans le keystore
KEY_PASSWORD Mot de passe de la clé

Aucun keystore n'est jamais commité dans le repo. Le workflow build-apk.yml récupère le keystore depuis les Secrets, décode le base64, et signe l'APK.

⚠️ Ne jamais utiliser de keystore de debug en production

Tous les APK distribués publiquement doivent être signés avec le keystore de release.

---

🚀 Workflow de build automatique

Le fichier .github/workflows/build-apk.yml définit le pipeline CI/CD :

Déclencheurs

· Push sur main → build APK "snapshot" (non distribué)
· Tag v* (ex: v1.0.0) → build APK de release + publication GitHub Release
· Bouton manuel (Actions → Run workflow)

Étapes du workflow

1. Checkout du repo
2. Setup Java 17 + Android SDK
3. Setup Node.js 20
4. npm ci (installation des dépendances)
5. npm run build (build du code web)
6. npx cap sync android (synchronisation vers le projet Android)
7. ./gradlew assembleRelease (compilation APK signé)
8. Vérification que l'APK est signé (via apksigner)
9. Calcul du SHA-256 de l'APK
10. Création de la Release GitHub (si tag) :
    · Upload de l'APK
    · Publication du SHA-256
    · Publication des release notes
11. Mise à jour de releases.json sur la branche main
12. Notification dans l'onglet Actions

Versioning

Format SemVer : MAJOR.MINOR.PATCH (ex: 1.0.0, 1.1.0, 2.0.0)

· MAJOR : changement incompatible (ex: refonte de l'API)
· MINOR : nouvelle fonctionnalité compatible (ex: nouveau plugin)
· PATCH : correction de bug

À chaque nouvelle release :

· Le versionName est mis à jour dans android/app/build.gradle
· Le versionCode est incrémenté automatiquement par GitHub Actions (nombre total de builds)
· Un tag git vX.Y.Z est créé
· Une Release GitHub est publiée avec l'APK en asset

---

📲 Distribution

URL de téléchargement

· Dernière version : https://github.com/RudRod/ETORF-Android/releases/latest
· Page publique ETORF : https://etorf.vercel.app/download

Instructions d'installation (3 lignes)

1. Activez "Sources inconnues" dans les paramètres Android
2. Ignorez l'avertissement Play Protect (l'app est signée, mais pas encore distribuée via le Play Store)
3. Installez l'APK

---

🛠️ Développement local (pour contributeurs)

```bash
# Cloner le repo
git clone https://github.com/RudRod/ETORF-Android.git
cd ETORF-Android

# Installer les dépendances
npm install

# Build du code web
npm run build

# Synchroniser vers le projet Android
npx cap sync android

# Ouvrir dans Android Studio (nécessite un PC)
npx cap open android

# Ou build en ligne de commande
cd android && ./gradlew assembleRelease
```

⚠️ Les builds locaux ne sont pas nécessaires pour la production. Tout passe par GitHub Actions.

---

📋 Versioning & Releases

Version Date Notes
1.0.0 À venir Version initiale

---

📞 Support

· Issues : https://github.com/RudRod/ETORF-Android/issues
· Email : support@etorf.app
· Site : https://etorf.vercel.app

---

© Licence

Propriétaire — © 2026 ETORF, filiale de Nour Enterprises BJ.
Tous droits réservés.

```
