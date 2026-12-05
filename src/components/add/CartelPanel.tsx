// Bloc affiché en haut de la fiche quand elle a été remplie par la lecture du cartel :
// mention « Lu sur le cartel, à vérifier », champs manquants, « Compléter en ligne »
// et « Demander à l'IA ». Rien ne part sans appui.

import { StyleSheet, Text, View } from 'react-native';
import { fonts } from '@/theme';
import type { Proposal } from '@/services/artworkSearch';
import { LinkButton, Notice, palette, SecondaryButton } from './ui';

type Props = {
  // Libellés des champs encore vides (ex. « l’année », « le lieu de conservation »).
  missing: string[];
  onCompleteOnline: () => void;
  completing: boolean;
  offline: boolean;
  // Présent seulement si le titre ou l'artiste manquent.
  onAskAi?: () => void;
  asking: boolean;
  message: string | null;
  // Plusieurs œuvres trouvées : on choisit celle qui sert à compléter.
  choices: Proposal[] | null;
  onChoose: (proposal: Proposal) => void;
  disabled: boolean;
};

function caption(p: Proposal): string {
  return [p.title, p.artist, p.year].filter(Boolean).join(', ');
}

export function CartelPanel(props: Props) {
  const busy = props.completing || props.asking || props.disabled;
  return (
    <View style={styles.wrap}>
      <Text style={styles.mention}>Lu sur le cartel, à vérifier</Text>
      {props.missing.length > 0 ? (
        <Text style={styles.missing}>Il manque : {props.missing.join(', ')}.</Text>
      ) : null}
      {props.message ? <Notice>{props.message}</Notice> : null}
      {props.choices ? (
        <View style={styles.choices}>
          <Text style={styles.missing}>Choisissez l’œuvre qui sert à compléter la fiche :</Text>
          {props.choices.map((p) => (
            <LinkButton
              key={p.id}
              label={caption(p)}
              align="left"
              disabled={busy}
              onPress={() => props.onChoose(p)}
            />
          ))}
        </View>
      ) : null}
      {props.missing.length > 0 ? (
        <SecondaryButton
          label={props.completing ? 'Recherche…' : 'Compléter en ligne'}
          onPress={props.onCompleteOnline}
          disabled={busy || props.offline}
          loading={props.completing}
        />
      ) : null}
      {props.onAskAi ? (
        <View>
          <LinkButton label="Demander à l’IA" onPress={props.onAskAi} disabled={busy || props.offline} />
          <Text style={styles.help}>Seul le texte lu est envoyé, pas la photo.</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    marginTop: 24,
  },
  mention: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: palette.textSecondary,
    marginBottom: 8,
  },
  missing: {
    fontFamily: fonts.regular,
    fontSize: 15,
    lineHeight: 22,
    color: palette.text,
    marginBottom: 16,
  },
  choices: {
    marginBottom: 8,
  },
  help: {
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 18,
    color: palette.textSecondary,
    textAlign: 'center',
  },
});
