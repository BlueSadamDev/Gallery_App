// Demande à Android de télécharger le modèle de lecture de texte (ML Kit) dès l'installation
// de l'app, pour que la lecture des cartels marche aussi sans réseau la première fois.
const { withAndroidManifest } = require('expo/config-plugins');

const NAME = 'com.google.mlkit.vision.DEPENDENCIES';

module.exports = function withMlkitOcrModel(config) {
  return withAndroidManifest(config, (cfg) => {
    const app = cfg.modResults.manifest.application?.[0];
    if (!app) return cfg;
    app['meta-data'] = app['meta-data'] ?? [];
    const existing = app['meta-data'].find((m) => m.$['android:name'] === NAME);
    if (existing) {
      const values = new Set(String(existing.$['android:value']).split(','));
      values.add('ocr');
      existing.$['android:value'] = [...values].join(',');
    } else {
      app['meta-data'].push({ $: { 'android:name': NAME, 'android:value': 'ocr' } });
    }
    return cfg;
  });
};
