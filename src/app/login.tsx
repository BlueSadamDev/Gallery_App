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
import { colors } from '@/theme';
import { SIDE, magazine } from '@/components/magazine/styles';
import { Field, Intro, PrimaryButton, ScreenTitle } from '@/components/add/ui';
import { loginUser } from '@/auth/auth';

export default function LoginScreen() {
  const insets = useSafeAreaInsets();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [saving, setSaving] = useState(false);

  const canSubmit = username.trim().length > 0 && password.length > 0 && !saving;

  async function handleLogin() {
    if (!canSubmit) return;
    setSaving(true);
    try {
      const ok = await loginUser(username, password);
      if (ok) {
        router.replace('/');
      } else {
        Alert.alert('Connexion refusée', 'Nom d’utilisateur ou mot de passe incorrect.');
        setSaving(false);
      }
    } catch (error) {
      console.error('Erreur de connexion', error);
      Alert.alert('Erreur', 'Impossible de se connecter.');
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
              <ScreenTitle>Bienvenue</ScreenTitle>
              <Intro>Connectez-vous pour accéder à votre collection.</Intro>

              <View style={styles.form}>
                <Field
                  label="Nom d’utilisateur"
                  value={username}
                  onChangeText={setUsername}
                  placeholder="Votre nom d’utilisateur"
                  autoCapitalize="none"
                  autoCorrect={false}
                />
                <Field
                  label="Mot de passe"
                  value={password}
                  onChangeText={setPassword}
                  placeholder="Votre mot de passe"
                  secureTextEntry
                />
                <View style={styles.buttonTop}>
                  <PrimaryButton
                    label={saving ? 'Connexion…' : 'Se connecter'}
                    onPress={handleLogin}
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
});
