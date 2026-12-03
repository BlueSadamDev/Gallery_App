import { router, Stack } from 'expo-router';
import { useState } from 'react';
import {
  Alert,
  Keyboard,
  KeyboardAvoidingView,
  ScrollView,
  StyleSheet,
  Text,
  TouchableWithoutFeedback,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fonts } from '@/theme';
import { SIDE, magazine } from '@/components/magazine/styles';
import { Field, Intro, PrimaryButton, ScreenTitle } from '@/components/add/ui';
import { registerUser } from '@/auth/auth';

export default function RegisterScreen() {
  const insets = useSafeAreaInsets();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [saving, setSaving] = useState(false);

  const canSubmit =
    username.trim().length > 0 &&
    password.length >= 4 &&
    password === confirmPassword &&
    !saving;

  async function handleRegister() {
    if (!canSubmit) return;
    setSaving(true);
    try {
      await registerUser(username, password);
      router.replace('/');
    } catch (error) {
      console.error('Erreur de création du compte', error);
      Alert.alert('Erreur', 'Impossible de créer le compte.');
      setSaving(false);
    }
  }

  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <KeyboardAvoidingView style={styles.flex} behavior="padding">
        <ScrollView
          style={styles.flex}
          contentContainerStyle={[styles.content, { paddingTop: insets.top + 24 }]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <TouchableWithoutFeedback onPress={Keyboard.dismiss}>
            <View>
              <Text style={magazine.kicker}>X-GALLERY</Text>
              <ScreenTitle>Créer votre compte</ScreenTitle>
              <Intro>
                Votre compte est stocké uniquement sur votre téléphone. Aucune donnée n’est envoyée sur Internet.
              </Intro>

              <View style={styles.form}>
                <Field
                  label="Nom d’utilisateur"
                  value={username}
                  onChangeText={setUsername}
                  placeholder="Ex. amatriceArt"
                  autoCapitalize="none"
                  autoCorrect={false}
                />
                <Field
                  label="Mot de passe (4 caractères minimum)"
                  value={password}
                  onChangeText={setPassword}
                  placeholder="••••••"
                  secureTextEntry
                />
                <Field
                  label="Confirmer le mot de passe"
                  value={confirmPassword}
                  onChangeText={setConfirmPassword}
                  placeholder="••••••"
                  secureTextEntry
                />

                {password !== confirmPassword && confirmPassword.length > 0 ? (
                  <Text style={styles.errorText}>
                    Les deux mots de passe ne correspondent pas.
                  </Text>
                ) : null}

                <View style={styles.buttonTop}>
                  <PrimaryButton
                    label={saving ? 'Création…' : 'Créer le compte'}
                    onPress={handleRegister}
                    disabled={!canSubmit}
                  />
                </View>
              </View>
            </View>
          </TouchableWithoutFeedback>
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
    justifyContent: 'center',
    paddingHorizontal: SIDE,
    paddingBottom: 180,
  },
  form: {
    marginTop: 32,
    paddingTop: 24,
    borderTopWidth: 2,
    borderTopColor: colors.textPrimary,
  },
  buttonTop: {
    marginTop: 8,
  },
  errorText: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.danger,
    marginBottom: 16,
  },
});
