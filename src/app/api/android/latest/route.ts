import { NextRequest } from 'next/server';
import { apiSuccess, apiError } from '@/lib/api/response';

// Configuration de la dernière version Android publiée
// À mettre à jour manuellement à chaque release (ou via une variable d'env)
const LATEST_RELEASE = {
  versionCode: 1,
  versionName: '1.0.0',
  apkUrl: 'https://github.com/RudRod/ETORF-Android/releases/latest/download/etorf-1.0.0.apk',
  sha256: '', // Sera rempli par le workflow GitHub Actions
  releaseNotes:
    'Version initiale d\'ETORF Android. Lecture automatique des SMS, synchronisation, notifications et mises à jour automatiques.',
  publishedAt: '2026-12-16T00:00:00Z',
  minimumSupportedVersionCode: 1,
};

export async function GET(req: NextRequest) {
  try {
    // On peut surcharger via des variables d'environnement pour ne pas redéployer à chaque release
    const envVersionCode = process.env.ANDROID_LATEST_VERSION_CODE;
    const envVersionName = process.env.ANDROID_LATEST_VERSION_NAME;
    const envApkUrl = process.env.ANDROID_LATEST_APK_URL;
    const envSha256 = process.env.ANDROID_LATEST_SHA256;
    const envReleaseNotes = process.env.ANDROID_LATEST_RELEASE_NOTES;

    const release = {
      versionCode: envVersionCode ? parseInt(envVersionCode, 10) : LATEST_RELEASE.versionCode,
      versionName: envVersionName || LATEST_RELEASE.versionName,
      apkUrl: envApkUrl || LATEST_RELEASE.apkUrl,
      sha256: envSha256 || LATEST_RELEASE.sha256,
      releaseNotes: envReleaseNotes || LATEST_RELEASE.releaseNotes,
      publishedAt: LATEST_RELEASE.publishedAt,
      minimumSupportedVersionCode: LATEST_RELEASE.minimumSupportedVersionCode,
    };

    return apiSuccess({
      release,
      // Infos utiles pour l'app
      platform: 'android',
      minSdk: 22,
      targetSdk: 34,
    });
  } catch (error: any) {
    console.error('Erreur API Android Latest:', error);
    return apiError(error.message || 'Erreur interne', 500);
  }
}
