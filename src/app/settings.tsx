import { Picker } from '@react-native-picker/picker';
import { router, Stack, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { colors, fonts } from '@/theme';
import MagazineHeader from '@/components/magazine/MagazineHeader';
import { SIDE } from '@/components/magazine/styles';
import {
  Field,
  LinkButton,
  PrimaryButton,
  Rubric,
  ScreenTitle,
  SecondaryButton,
} from '@/components/add/ui';
import {
  getGeminiApiKey,
  getGeminiModel,
  saveGeminiApiKey,
  saveGeminiModel,
  GEMINI_MODELS,
  DEFAULT_GEMINI_MODEL,
} from '@/config/settings';
import { logoutUser } from '@/auth/auth';
import { exportBackup, importBackup } from '@/utils/backup';
import { testAllGeminiModels, testGeminiModel } from '@/utils/gemini';
import { getAiUsage, type AiUsageStatus } from '@/services/ai';
import {
  formatHour,
  GOOGLE_FREE_TIER_NOTICE,
  usageCountText,
  usageStateText,
} from '@/services/ai/usage';

// Nom lisible d'un modèle (« Gemini 3.5 Flash-Lite »).
function modelLabel(value: string): string {
  const item = GEMINI_MODELS.find((m) => m.value === value);
  return item ? item.label.replace(' (recommandé)', '') : value;
}

export default function SettingsScreen() {
  const [apiKey, setApiKey] = useState('');
  const [hasSavedKey, setHasSavedKey] = useState(false);
  const [saving, setSaving] = useState(false);
  const [model, setModel] = useState<string>(DEFAULT_GEMINI_MODEL);
  // Utilisation de l'IA du jour, comptée par l'app (sans contacter Google).
  const [usage, setUsage] = useState<AiUsageStatus | null>(null);
  const [testingAll, setTestingAll] = useState(false);

  const refreshUsage = useCallback(() => {
    getAiUsage()
      .then(setUsage)
      .catch(() => setUsage(null));
  }, []);

  // Relue à chaque retour sur l'écran (après une recherche ou une identification).
  useFocusEffect(refreshUsage);

  // Au chargement, récupère la clé déjà enregistrée (masquée) et le modèle choisi.
  useEffect(() => {
    getGeminiApiKey().then((key) => {
      if (key) {
        setApiKey(key);
        setHasSavedKey(true);
      }
    });
    getGeminiModel().then((saved) => setModel(saved));
  }, []);

  async function handleSave() {
    setSaving(true);
    try {
      await saveGeminiApiKey(apiKey);
      await saveGeminiModel(model);
      const key = apiKey.trim();
      if (key.length > 0) {
        setHasSavedKey(true);
        Alert.alert('Enregistré', 'Votre clé API Gemini a été enregistrée.');
      } else {
        setHasSavedKey(false);
        Alert.alert('Clé supprimée', 'La clé API a été retirée.');
      }
    } catch (error) {
      console.error('Erreur de sauvegarde de la clé', error);
      Alert.alert('Erreur', 'Impossible d’enregistrer la clé API.');
    } finally {
      setSaving(false);
    }
  }

  async function handleTest() {
    // On sauvegarde d'abord la clé et le modèle saisis, puis on teste vraiment le modèle.
    const key = apiKey.trim();
    if (key.length === 0) {
      Alert.alert('Clé manquante', 'Saisissez d’abord votre clé API Gemini.');
      return;
    }
    setSaving(true);
    try {
      await saveGeminiApiKey(key);
      await saveGeminiModel(model);
      setHasSavedKey(true);
      const result = await testGeminiModel();
      if (result.endsWith(': OK')) {
        Alert.alert('Test réussi', result);
      } else {
        // Le message dit déjà la cause et quoi faire (clé, quota, modèle…).
        Alert.alert('Test échoué', result);
      }
    } catch (error) {
      console.error('Erreur de test de la clé', error);
      Alert.alert('Erreur', 'Impossible de joindre Gemini. Vérifiez votre connexion.');
    } finally {
      setSaving(false);
      refreshUsage();
    }
  }

  // Teste les 4 modèles l'un après l'autre : une demande très courte par modèle.
  async function handleTestAll() {
    const key = apiKey.trim();
    if (key.length === 0) {
      Alert.alert('Clé manquante', 'Saisissez d’abord votre clé API Gemini.');
      return;
    }
    setSaving(true);
    setTestingAll(true);
    try {
      await saveGeminiApiKey(key);
      setHasSavedKey(true);
      const lines = await testAllGeminiModels();
      Alert.alert('Test des modèles', lines.join('\n\n'));
    } catch (error) {
      console.error('Erreur de test des modèles', error);
      Alert.alert('Erreur', 'Impossible de joindre Gemini. Vérifiez votre connexion.');
    } finally {
      setSaving(false);
      setTestingAll(false);
      refreshUsage();
    }
  }

  // Déconnecte l'utilisateur et revient à l'écran de connexion.
  function handleLogout() {
    Alert.alert(
      'Se déconnecter ?',
      'Vous devrez vous reconnecter pour accéder à votre collection.',
      [
        { text: 'Annuler', style: 'cancel' },
        {
          text: 'Se déconnecter',
          style: 'destructive',
          onPress: async () => {
            await logoutUser();
            router.replace('/login');
          },
        },
      ]
    );
  }

  // Exporte la collection vers un fichier partageable.
  async function handleExport() {
    try {
      const ok = await exportBackup();
      if (!ok) {
        Alert.alert('Export', 'Impossible de partager la sauvegarde sur cet appareil.');
      }
    } catch (error) {
      console.error('Erreur d’export', error);
      Alert.alert('Erreur', 'Impossible d’exporter la sauvegarde.');
    }
  }

  // Importe une sauvegarde depuis un fichier.
  async function handleImport() {
    try {
      const count = await importBackup();
      if (count > 0) {
        Alert.alert(
          'Import terminé',
          `${count} œuvre(s) ont été restaurée(s).`
        );
      } else {
        Alert.alert('Import annulé', 'Aucune œuvre importée.');
      }
    } catch (error) {
      console.error('Erreur d’import', error);
      Alert.alert(
        'Erreur',
        'Le fichier sélectionné ne semble pas être une sauvegarde valide.'
      );
    }
  }

  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <MagazineHeader label="PARAMÈTRES" />

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          style={styles.flex}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <ScreenTitle>Paramètres</ScreenTitle>

          <Rubric label="INTELLIGENCE ARTIFICIELLE">
            <Text style={styles.sectionHint}>
              Pour identifier automatiquement une œuvre à partir d’une photo,
              saisissez votre clé API Google Gemini. {GOOGLE_FREE_TIER_NOTICE}
            </Text>

            <Field
              label="Clé API Gemini"
              value={apiKey}
              onChangeText={setApiKey}
              placeholder="AIzaSy…"
              autoCapitalize="none"
              autoCorrect={false}
              secureTextEntry
              hint={hasSavedKey ? 'Clé enregistrée' : undefined}
            />

            <View style={styles.fieldGroup}>
              <Text style={styles.label}>MODÈLE GEMINI</Text>
              <Text style={styles.fieldHint}>
                Choisissez le modèle autorisé par votre clé. En cas d’échec,
                essayez Gemini 3.5 Flash-Lite ou Gemini 3.1 Flash-Lite.
              </Text>
              <View style={styles.pickerWrapper}>
                <Picker
                  selectedValue={model}
                  onValueChange={(value) => setModel(String(value))}
                  dropdownIconColor={colors.textSecondary}
                  style={styles.picker}
                >
                  {GEMINI_MODELS.map((item) => (
                    <Picker.Item
                      key={item.value}
                      label={item.label}
                      value={item.value}
                      color={colors.textPrimary}
                    />
                  ))}
                </Picker>
              </View>
            </View>

            <PrimaryButton
              label={saving ? 'Enregistrement…' : 'Enregistrer la clé'}
              onPress={handleSave}
              disabled={saving}
            />
            <View style={styles.buttonGap} />
            <SecondaryButton label="Tester la clé" onPress={handleTest} disabled={saving} />
            <View style={styles.buttonGap} />
            <SecondaryButton
              label={testingAll ? 'Test en cours…' : 'Tester tous les modèles'}
              onPress={handleTestAll}
              disabled={saving}
            />
            <Text style={[styles.fieldHint, styles.hintAfterButton]}>
              Une demande très courte par modèle, comptée dans le quota du jour.
            </Text>
          </Rubric>

          <Rubric label="UTILISATION DE L’IA AUJOURD’HUI">
            {usage ? (
              <>
                {usage.models.map((item) => (
                  <View key={item.model} style={styles.usageRow}>
                    <View style={styles.usageHead}>
                      <Text style={styles.usageModel}>{modelLabel(item.model)}</Text>
                      <Text style={styles.usageCount}>{usageCountText(item)}</Text>
                    </View>
                    <Text
                      style={[
                        styles.usageState,
                        item.state !== 'disponible' && styles.usageStateAlert,
                      ]}
                    >
                      {usageStateText(item)}
                    </Text>
                  </View>
                ))}
                <Text style={[styles.fieldHint, styles.hintAfterButton]}>
                  {usage.lastUsed
                    ? `Dernier modèle utilisé : ${modelLabel(usage.lastUsed.model)}, à ${formatHour(usage.lastUsed.at)}. `
                    : ''}
                  Les compteurs reviennent à zéro chaque jour à {formatHour(usage.resetAt)} (minuit
                  en Californie). Ce sont les demandes comptées par l’app sur ce téléphone. Si un
                  modèle ne répond pas, l’app passe au suivant.
                </Text>
              </>
            ) : (
              <Text style={styles.fieldHint}>Compteurs indisponibles pour le moment.</Text>
            )}
          </Rubric>

          <Rubric label="SAUVEGARDE">
            <Text style={styles.sectionHint}>
              Exportez votre collection dans un fichier pour la conserver ailleurs,
              ou importez une sauvegarde précédente.
            </Text>
            <SecondaryButton label="Exporter la sauvegarde" onPress={handleExport} />
            <View style={styles.buttonGap} />
            <SecondaryButton label="Importer une sauvegarde" onPress={handleImport} />
          </Rubric>

          <Rubric label="COMPTE">
            <LinkButton label="Se déconnecter" onPress={handleLogout} align="left" />
            <Text style={styles.privacyNote}>
              Votre clé est stockée de manière sécurisée sur votre téléphone et
              n’est jamais partagée ni incluse dans les sauvegardes.
            </Text>
          </Rubric>
        </ScrollView>
      </KeyboardAvoidingView>
    </>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    flexGrow: 1,
    paddingHorizontal: SIDE,
    paddingTop: 8,
    paddingBottom: 120,
  },
  sectionHint: {
    fontFamily: fonts.regular,
    fontSize: 15,
    lineHeight: 22,
    color: colors.textSecondary,
    marginBottom: 24,
  },
  fieldGroup: {
    marginBottom: 24,
  },
  label: {
    fontFamily: fonts.regular,
    fontSize: 11,
    letterSpacing: 2.4,
    color: colors.textSecondary,
    marginBottom: 4,
  },
  fieldHint: {
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 18,
    color: colors.textSecondary,
  },
  hintAfterButton: {
    marginTop: 12,
  },
  // Liste des modèles : même trait souligné que les champs.
  pickerWrapper: {
    minHeight: 48,
    justifyContent: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.divider,
  },
  picker: {
    color: colors.textPrimary,
    minHeight: 48,
    marginHorizontal: -8,
  },
  buttonGap: {
    height: 12,
  },
  usageRow: {
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.divider,
  },
  usageHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
  },
  usageModel: {
    flex: 1,
    fontFamily: fonts.medium,
    fontSize: 15,
    color: colors.textPrimary,
  },
  usageCount: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.textSecondary,
  },
  usageState: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 2,
  },
  // État à surveiller (pause, quota atteint…) : texte principal, sans accent.
  usageStateAlert: {
    color: colors.textPrimary,
  },
  privacyNote: {
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 18,
    color: colors.textSecondary,
    marginTop: 8,
  },
});
