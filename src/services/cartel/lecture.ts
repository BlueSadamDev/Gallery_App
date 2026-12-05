// Lecture du texte d'un cartel directement sur le téléphone (ML Kit, via expo-text-extractor).
// Sans IA et sans envoi de photo. Ce module natif n'existe pas dans Expo Go : il est chargé
// seulement à la demande, et toute indisponibilité est renvoyée proprement (jamais de plantage).

type Extractor = {
  isSupported: boolean;
  extractTextFromImage: (uri: string) => Promise<string[]>;
};

let extractor: Extractor | null | undefined;

function load(): Extractor | null {
  if (extractor !== undefined) return extractor;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    extractor = require('expo-text-extractor') as Extractor;
  } catch {
    extractor = null; // Expo Go, ou module absent de cette version de l'app
  }
  return extractor;
}

// Vrai seulement dans l'APK (pas dans Expo Go).
export function isLocalReadingAvailable(): boolean {
  try {
    return load()?.isSupported === true;
  } catch {
    return false;
  }
}

// Renvoie les blocs de texte lus, ou null si la lecture est impossible (module absent, échec).
// Un tableau vide veut dire : la lecture a marché mais aucun texte n'a été vu.
export async function readCartelText(uri: string): Promise<string[] | null> {
  const module = load();
  if (!module || module.isSupported !== true) return null;
  try {
    return await module.extractTextFromImage(uri);
  } catch {
    return null;
  }
}
