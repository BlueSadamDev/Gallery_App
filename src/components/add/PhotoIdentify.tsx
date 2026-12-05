// Étape « Ma photo » : la photo de l'œuvre, le cartel facultatif et
// l'identification, qui ne part que sur appui explicite.

import { Image, StyleSheet, Text, View } from 'react-native';
import { fonts } from '@/theme';
import { GOOGLE_FREE_TIER_NOTICE } from '@/services/ai/usage';
import { LinkButton, Notice, palette, PrimaryButton, Rubric, SecondaryButton } from './ui';

type Props = {
  photoUri: string;
  cartelUri: string | null;
  onTakeCartel: () => void;
  onRemoveCartel: () => void;
  onIdentify: () => void;
  identifying: boolean;
  offline: boolean;
  message: string | null;
  // Texte lu sur la photo (cartel, plaque, inscription) : montré comme une lecture, jamais
  // comme un titre. « Chercher avec ce texte » le reprend dans la recherche, modifiable.
  readText: string | null;
  onUseReadText: () => void;
  onManual: () => void;
  // Proposé quand l'identification n'a rien donné : garder la photo sans titre connu.
  onKeepUnknown?: () => void;
  // Le cartel sera lu sur le téléphone (sans IA, sans internet, rien n'est envoyé).
  localReading: boolean;
  // Lecture du cartel sans aucun texte utile : « Cartel illisible » et trois choix.
  cartelUnreadable: boolean;
  onRetakeCartel: () => void;
  onUsualSearch: () => void;
};

export function PhotoIdentify(props: Props) {
  return (
    <View>
      <Image source={{ uri: props.photoUri }} style={styles.photo} resizeMode="contain" />

      <Rubric label="LE CARTEL" right="FACULTATIF">
        {props.cartelUri ? (
          <View style={styles.cartelRow}>
            <Image source={{ uri: props.cartelUri }} style={styles.cartel} resizeMode="cover" />
            <Text style={styles.cartelText}>Cartel ajouté</Text>
            <LinkButton label="Retirer" onPress={props.onRemoveCartel} disabled={props.identifying} />
          </View>
        ) : (
          <View>
            <SecondaryButton
              label="Photographier le cartel"
              onPress={props.onTakeCartel}
              disabled={props.identifying}
            />
            <Text style={styles.help}>La petite étiquette à côté de l’œuvre aide à l’identifier.</Text>
          </View>
        )}
      </Rubric>

      <Rubric label="IDENTIFICATION">
        {props.offline && !props.localReading ? (
          <Notice>Vous êtes hors ligne. L’identification n’est pas disponible.</Notice>
        ) : null}
        {props.message ? <Notice>{props.message}</Notice> : null}
        {props.cartelUnreadable ? (
          <View style={styles.unreadable}>
            <Notice>Cartel illisible. Aucun texte utile n’a été trouvé. Que voulez-vous faire ?</Notice>
            <SecondaryButton
              label="Reprendre la photo du cartel"
              onPress={props.onRetakeCartel}
              disabled={props.identifying}
            />
            <SecondaryButton
              label="Lancer la recherche habituelle"
              onPress={props.onUsualSearch}
              disabled={props.identifying || props.offline}
            />
            <LinkButton label="Saisir à la main" onPress={props.onManual} disabled={props.identifying} />
          </View>
        ) : null}
        {props.onKeepUnknown ? (
          <View style={styles.keep}>
            <SecondaryButton
              label="Conserver comme œuvre inconnue"
              onPress={props.onKeepUnknown}
              disabled={props.identifying}
            />
          </View>
        ) : null}

        {props.readText ? (
          <View style={styles.readBlock}>
            <Text style={styles.readLabel}>Inscription lue</Text>
            <Text style={styles.readText}>« {props.readText} »</Text>
            <LinkButton
              label="Chercher avec ce texte"
              onPress={props.onUseReadText}
              disabled={props.identifying}
            />
          </View>
        ) : null}

        <PrimaryButton
          label={props.identifying ? 'Identification…' : 'Identifier l’œuvre'}
          onPress={props.onIdentify}
          disabled={props.offline && !props.localReading}
          loading={props.identifying}
        />
        <Text style={styles.help}>
          {props.localReading
            ? 'Le cartel est lu sur votre téléphone : rien n’est envoyé sur Internet.'
            : `La photo est réduite et ses informations de lieu sont retirées avant l’envoi. ${GOOGLE_FREE_TIER_NOTICE}`}
        </Text>
        <LinkButton
          label="Saisir l’œuvre à la main"
          onPress={props.onManual}
          disabled={props.identifying}
        />
      </Rubric>
    </View>
  );
}

const styles = StyleSheet.create({
  photo: {
    marginTop: 24,
    width: '100%',
    height: 320,
    borderRadius: 2,
    backgroundColor: palette.placeholder,
  },
  keep: {
    marginBottom: 16,
  },
  unreadable: {
    marginBottom: 16,
    gap: 12,
  },
  cartelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
  },
  cartel: {
    width: 64,
    height: 64,
    borderRadius: 2,
    backgroundColor: palette.placeholder,
  },
  cartelText: {
    flex: 1,
    fontFamily: fonts.regular,
    fontSize: 13,
    color: palette.textSecondary,
  },
  readBlock: {
    marginBottom: 16,
  },
  readLabel: {
    fontFamily: fonts.regular,
    fontSize: 12,
    letterSpacing: 0.6,
    color: palette.label,
    marginBottom: 4,
  },
  readText: {
    fontFamily: fonts.regular,
    fontSize: 15,
    lineHeight: 22,
    color: palette.text,
  },
  help: {
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 18,
    color: palette.textSecondary,
    marginTop: 8,
  },
});
