import { router, Stack } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  BackHandler,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useNetworkState } from 'expo-network';
import { fonts } from '@/theme';
import MagazineHeader from '@/components/magazine/MagazineHeader';
import { SIDE } from '@/components/magazine/styles';
import { addArtwork } from '@/db/database';
import {
  pickImageFromGallery,
  prepareForUpload,
  takePhotoWithCamera,
  takeTemporaryPhoto,
} from '@/utils/images';
import { aiErrorMessage, isAiError } from '@/services/ai';
import { suggestFromPhoto } from '@/utils/gemini';
import { PhotoIdentify } from '@/components/add/PhotoIdentify';
import { downloadImage } from '@/utils/artworkImageSearch';
import { hasGeminiApiKey } from '@/config/settings';
import { UNKNOWN_ARTWORK_TITLE } from '@/utils/text';
import {
  ArtworkSearchError,
  commonsImageUrl,
  describeProposal,
  findProposals,
  findProposalsFromHints,
  listArtworkImages,
  type Proposal,
} from '@/services/artworkSearch';
import { Intro, palette, ScreenTitle } from '@/components/add/ui';
import { SearchForm } from '@/components/add/SearchForm';
import { ProposalList } from '@/components/add/ProposalList';
import { ArtworkSheet, type SheetForm, type SheetImage } from '@/components/add/ArtworkSheet';
import { CartelPanel } from '@/components/add/CartelPanel';
import { formatVisitDate } from '@/services/cartel/date';
import { splitCartelWithAi } from '@/services/cartel/ia';
import { isLocalReadingAvailable, readCartelText } from '@/services/cartel/lecture';
import { hasUsefulText, parseCartel, type CartelFields } from '@/services/cartel/parse';
import { describeDifferences, planCompletion } from '@/services/artworkSearch/complete';

// Étapes de l'écran d'ajout.
// choice : sommaire (trois façons d'ajouter) ; photo : ma photo et identification ; search : formulaire ;
// results : propositions ; sheet : fiche.
type Phase = 'choice' | 'photo' | 'search' | 'results' | 'sheet';

const PAGE_SIZE = 5;
const IMAGE_WIDTH = 1024; // largeur de l'image Wikimedia affichée et copiée
const MAX_MISSES = 3; // recherche initiale + 2 relances sans succès → saisie manuelle

const EMPTY_FORM: SheetForm = {
  title: '',
  artist: '',
  year: '',
  style: '',
  description: '',
  technique: '',
  location: '',
  visitDate: '',
};

// Ligne numérotée du sommaire : numéro (accent), titre, sous-titre, flèche à droite.
// `links` : liens soulignés en capitales placés directement dans la ligne.
function SummaryRow({
  number,
  title,
  subtitle,
  onPress,
  links,
}: {
  number: string;
  title: string;
  subtitle: string;
  onPress: () => void;
  links?: { label: string; onPress: () => void }[];
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      onPress={onPress}
      style={({ pressed }) => [styles.summaryRow, pressed && styles.pressed]}
    >
      <View style={styles.summaryTexts}>
        <Text style={styles.summaryNumber}>{number}</Text>
        <Text style={styles.summaryTitle}>{title}</Text>
        <Text style={styles.summarySubtitle}>{subtitle}</Text>
        {links ? (
          <View style={styles.summaryLinks}>
            {links.map((link) => (
              <Pressable
                key={link.label}
                accessibilityRole="button"
                accessibilityLabel={link.label}
                onPress={link.onPress}
                hitSlop={8}
                style={({ pressed }) => [styles.summaryLink, pressed && styles.pressed]}
              >
                <Text style={styles.summaryLinkText}>{link.label.toUpperCase()}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
      </View>
      <Feather name="arrow-right" size={20} color={palette.textSecondary} />
    </Pressable>
  );
}

// Message simple pour chaque type de panne.
function errorMessage(error: unknown): string {
  if (error instanceof ArtworkSearchError) {
    if (error.kind === 'offline') return 'Vous êtes hors ligne. Vous pouvez saisir l’œuvre à la main.';
    if (error.kind === 'busy') return 'Le service de recherche est occupé. Réessayez dans un instant ou saisissez l’œuvre à la main.';
    if (error.kind === 'timeout') return 'Le service de recherche ne répond pas. Réessayez ou saisissez l’œuvre à la main.';
  }
  return 'La recherche n’a pas abouti. Réessayez ou saisissez l’œuvre à la main.';
}

// Ouvre l'appareil photo ou la galerie ; renvoie le chemin de la copie locale.
// Le choix se fait avec les liens du sommaire, pas dans une fenêtre Android.
async function getPhoto(source: 'camera' | 'gallery'): Promise<string | null> {
  try {
    return source === 'camera' ? await takePhotoWithCamera() : await pickImageFromGallery();
  } catch {
    Alert.alert('Photo', 'Impossible d’ouvrir la photo.');
    return null;
  }
}

// Demande une confirmation oui / non.
function confirm(title: string, message: string, yes: string): Promise<boolean> {
  return new Promise((resolve) => {
    Alert.alert(title, message, [
      { text: 'Annuler', style: 'cancel', onPress: () => resolve(false) },
      { text: yes, onPress: () => resolve(true) },
    ], { cancelable: true, onDismiss: () => resolve(false) });
  });
}

export default function AddScreen() {
  const network = useNetworkState();
  const offline = network.isConnected === false || network.isInternetReachable === false;

  const [phase, setPhase] = useState<Phase>('choice');
  const [sheetFrom, setSheetFrom] = useState<Phase>('choice');
  const [resultsFrom, setResultsFrom] = useState<Phase>('search');

  // Ma photo (étape 4) : elle reste l'image par défaut de l'œuvre.
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [cartelUri, setCartelUri] = useState<string | null>(null);
  const [identifying, setIdentifying] = useState(false);
  // Texte lu sur la photo (cartel, plaque, inscription) : une lecture, jamais un titre.
  const [readText, setReadText] = useState<string | null>(null);
  // Cartel lu sur le téléphone : aucun texte utile → « Cartel illisible ».
  const [cartelUnreadable, setCartelUnreadable] = useState(false);
  // Renseigné quand la fiche vient de la lecture du cartel (texte lu gardé pour « Demander à l'IA »).
  const [cartelRead, setCartelRead] = useState<{ text: string; artistUnknown: boolean } | null>(null);
  const [onlineBusy, setOnlineBusy] = useState(false);
  const [askingAi, setAskingAi] = useState(false);
  const [panelMessage, setPanelMessage] = useState<string | null>(null);
  const [panelChoices, setPanelChoices] = useState<Proposal[] | null>(null);

  // Recherche
  const [query, setQuery] = useState({ title: '', artist: '', year: '' });
  const [searching, setSearching] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [manualOffered, setManualOffered] = useState(false);
  // Vrai quand l'identification de ma photo n'a rien donné : on propose de la garder
  // comme « Œuvre inconnue ».
  const [photoMissed, setPhotoMissed] = useState(false);
  const [homonyms, setHomonyms] = useState<Proposal[] | null>(null);
  const [misses, setMisses] = useState(0);
  const [excluded, setExcluded] = useState<string[]>([]);

  // Propositions
  const [proposals, setProposals] = useState<Proposal[]>([]);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  // Fiche
  const [selected, setSelected] = useState<Proposal | null>(null);
  const [form, setForm] = useState<SheetForm>(EMPTY_FORM);
  const [imageFiles, setImageFiles] = useState<string[]>([]);
  const [imageIndex, setImageIndex] = useState(0);
  const [sheetImage, setSheetImage] = useState<SheetImage>(null);
  const [saving, setSaving] = useState(false);
  const selectedIdRef = useRef<string | null>(null);

  // Description par l'IA (étape 3). La mention « À vérifier » n'est jamais stockée.
  const [descriptionState, setDescriptionState] = useState<'idle' | 'loading' | 'ai'>('idle');
  const descriptionRequestRef = useRef(0); // ignore les réponses devenues obsolètes

  // ----- Navigation interne (bouton retour d'Android) -----
  const goBack = useCallback((): boolean => {
    if (saving || identifying || onlineBusy || askingAi) return true;
    if (phase === 'sheet') {
      setPhase(sheetFrom);
      return true;
    }
    if (phase === 'results') {
      setPhase(resultsFrom);
      return true;
    }
    if (phase === 'search' || phase === 'photo') {
      setPhase('choice');
      return true;
    }
    return false; // écran de choix : on quitte l'écran d'ajout
  }, [phase, sheetFrom, resultsFrom, saving, identifying, onlineBusy, askingAi]);

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', goBack);
    return () => subscription.remove();
  }, [goBack]);

  // ----- Recherche -----
  function showProposals(list: Proposal[], from: Phase) {
    setHomonyms(null);
    setProposals(list);
    setVisibleCount(PAGE_SIZE);
    setResultsFrom(from);
    setPhase('results');
  }

  function registerMiss(text: string) {
    const next = misses + 1;
    setMisses(next);
    setMessage(text);
    if (next >= MAX_MISSES) setManualOffered(true);
  }

  async function runSearch() {
    const title = query.title.trim();
    if (!title || searching) return;
    if (offline) {
      setMessage(null);
      setManualOffered(true);
      return;
    }
    setSearching(true);
    setHomonyms(null);
    try {
      const result = await findProposals(
        { title, artist: query.artist.trim(), year: query.year.trim() },
        excluded
      );
      if (result.proposals.length === 0) {
        registerMiss(
          result.aiFailed
            ? 'Aucune œuvre trouvée. La correction automatique n’a pas pu être utilisée : vérifiez l’orthographe du titre, ou ajoutez l’artiste ou l’année.' +
                (result.aiError ? `\n${aiErrorMessage(result.aiError)}` : '')
            : 'Aucune œuvre trouvée. Ajoutez l’artiste ou l’année, ou corrigez le titre, puis relancez.'
        );
      } else if (result.tooManyHomonyms && !query.artist.trim() && !query.year.trim()) {
        setMessage('Ce titre correspond à de nombreuses œuvres. Précisez l’artiste ou l’année.');
        setHomonyms(result.proposals);
      } else {
        setMessage(null);
        showProposals(result.proposals, 'search');
      }
    } catch (error) {
      setMessage(errorMessage(error));
      setManualOffered(true);
    } finally {
      setSearching(false);
    }
  }

  // « Aucune ne convient » : les œuvres montrées sont exclues, on affine la recherche.
  function handleNoneMatches() {
    const shown = proposals.slice(0, visibleCount).map((p) => p.id);
    setExcluded((list) => [...new Set([...list, ...shown])]);
    setPhase('search');
    if (resultsFrom === 'photo') setPhotoMissed(true);
    registerMiss('Ajoutez l’artiste ou l’année, ou corrigez le titre, puis relancez.');
  }

  // ----- Description -----
  // `explicit` : appui sur « Régénérer » (on informe alors de l'échec éventuel).
  async function generateDescription(proposal: Proposal, explicit: boolean) {
    if (!(await hasGeminiApiKey())) {
      if (explicit) Alert.alert('Clé manquante', 'Ajoutez votre clé Gemini dans les paramètres.');
      return;
    }
    const request = ++descriptionRequestRef.current;
    setDescriptionState('loading');
    let text = '';
    let failure: unknown = null;
    try {
      text = await describeProposal(proposal, explicit);
    } catch (error) {
      text = '';
      failure = error;
    }
    // Réponse obsolète (autre œuvre ouverte, texte retouché entre-temps) : ignorée.
    if (request !== descriptionRequestRef.current || selectedIdRef.current !== proposal.id) return;
    // Échec de l'IA sur « Régénérer » : on donne la vraie cause (quota, clé…).
    if (failure && explicit && isAiError(failure)) {
      setDescriptionState('idle');
      Alert.alert('Description', aiErrorMessage(failure));
      return;
    }
    if (text) {
      setForm((f) => ({ ...f, description: text }));
      setDescriptionState('ai');
    } else {
      setDescriptionState('idle');
      if (explicit) {
        Alert.alert('Description', 'Pas assez d’informations vérifiées pour rédiger une description.');
      }
    }
  }

  function handleFormChange(field: keyof SheetForm, value: string) {
    if (field === 'description') {
      descriptionRequestRef.current++; // une rédaction en cours n'écrasera pas votre texte
      setDescriptionState('idle');
    }
    setForm((f) => ({ ...f, [field]: value }));
  }

  function handleClearDescription() {
    descriptionRequestRef.current++;
    setDescriptionState('idle');
    setForm((f) => ({ ...f, description: '' }));
  }

  // ----- Fiche -----
  function openManual(from: Phase, image: SheetImage = null) {
    descriptionRequestRef.current++;
    setDescriptionState('idle');
    selectedIdRef.current = null;
    setSelected(null);
    setCartelRead(null);
    // Depuis le sommaire (« Saisir à la main ») : fiche vierge, sans photo.
    const fromSummary = from === 'choice';
    setForm(
      fromSummary
        ? EMPTY_FORM
        : { ...EMPTY_FORM, title: query.title, artist: query.artist, year: query.year }
    );
    setImageFiles([]);
    setImageIndex(0);
    // Ma photo, si j'en ai ajouté une, reste l'image par défaut.
    setSheetImage(image ?? (!fromSummary && photoUri ? { kind: 'local', uri: photoUri } : null));
    setSheetFrom(from);
    setPhase('sheet');
  }

  // Photo non identifiée : fiche préremplie « Œuvre inconnue » avec ma photo.
  // Rien n'est enregistré sans « Enregistrer » ; le titre reste modifiable.
  function keepAsUnknown() {
    if (!photoUri) return;
    openManual('photo', { kind: 'local', uri: photoUri });
    setForm({ ...EMPTY_FORM, title: UNKNOWN_ARTWORK_TITLE });
  }

  function openProposal(proposal: Proposal) {
    setCartelRead(null);
    selectedIdRef.current = proposal.id;
    setSelected(proposal);
    setForm({
      ...EMPTY_FORM,
      title: proposal.title,
      artist: proposal.artist === 'Artiste inconnu' ? '' : proposal.artist,
      year: proposal.year,
    });
    const files = proposal.imageFile ? [proposal.imageFile] : [];
    setImageFiles(files);
    setImageIndex(0);
    // Ma photo reste l'image par défaut ; « Image suivante » montre celles de Wikimedia.
    if (photoUri) {
      setSheetImage({ kind: 'local', uri: photoUri });
    } else {
      setSheetImage(files[0] ? { kind: 'remote', url: commonsImageUrl(files[0], IMAGE_WIDTH) } : null);
    }
    setSheetFrom('results');
    setPhase('sheet');

    // Description rédigée à partir des faits trouvés (vide s'il en manque).
    generateDescription(proposal, false);

    // Autres images de l'œuvre, chargées en arrière-plan.
    listArtworkImages(proposal)
      .then((list) => {
        if (selectedIdRef.current === proposal.id && list.length > 0) setImageFiles(list);
      })
      .catch(() => undefined);
  }

  function handleNextImage() {
    if (imageFiles.length === 0) return;
    const showingMine = sheetImage?.kind === 'local';
    const next = showingMine ? imageIndex : (imageIndex + 1) % imageFiles.length;
    setImageIndex(next);
    setSheetImage({ kind: 'remote', url: commonsImageUrl(imageFiles[next], IMAGE_WIDTH) });
  }

  async function handleUseMyPhoto(source: 'camera' | 'gallery') {
    const uri = await getPhoto(source);
    if (uri) setSheetImage({ kind: 'local', uri });
  }

  // « Pas la bonne œuvre » : retour à la liste, l'œuvre est exclue.
  function handleWrongArtwork() {
    if (!selected) return;
    const id = selected.id;
    setExcluded((list) => (list.includes(id) ? list : [...list, id]));
    const remaining = proposals.filter((p) => p.id !== id);
    setProposals(remaining);
    selectedIdRef.current = null;
    setSelected(null);
    if (remaining.length > 0) {
      setPhase('results');
    } else {
      setPhase('search');
      registerMiss('Ajoutez l’artiste ou l’année, ou corrigez le titre, puis relancez.');
    }
  }

  async function handleSave() {
    if (!form.title.trim() || saving) return;
    descriptionRequestRef.current++;
    setDescriptionState('idle'); // la mention « À vérifier » disparaît à l'enregistrement
    setSaving(true);
    try {
      // L'image choisie est copiée dans le stockage de l'app : aucune adresse Internet n'est gardée.
      let imageUri: string | null = null;
      if (sheetImage?.kind === 'local') {
        imageUri = sheetImage.uri;
      } else if (sheetImage?.kind === 'remote') {
        imageUri = await downloadImage(sheetImage.url);
        if (!imageUri) {
          const goOn = await confirm(
            'Image non copiée',
            'L’image n’a pas pu être téléchargée. Enregistrer l’œuvre sans image ?',
            'Enregistrer'
          );
          if (!goOn) {
            setSaving(false);
            return;
          }
        }
      }
      await addArtwork({
        title: form.title.trim(),
        artist: form.artist.trim(),
        year: form.year.trim(),
        style: form.style.trim(),
        description: form.description.trim(),
        technique: form.technique.trim(),
        location: form.location.trim(),
        visitDate: form.visitDate.trim(),
        imageUri,
      });
      router.back();
    } catch (error) {
      console.error('Erreur lors de l’enregistrement', error);
      Alert.alert('Erreur', 'Impossible d’enregistrer l’œuvre.');
      setSaving(false);
    }
  }

  // ----- Ma photo (étape 4) -----
  // Liens « Appareil photo » et « Galerie » du sommaire : ouvrent « Ma photo » avec la photo choisie.
  async function handlePickPhoto(source: 'camera' | 'gallery') {
    const uri = await getPhoto(source);
    if (!uri) return;
    setPhotoUri(uri);
    setCartelUri(null);
    setCartelUnreadable(false);
    setReadText(null);
    setMessage(null);
    setManualOffered(false);
    setPhotoMissed(false);
    setPhase('photo');
  }

  // « Chercher avec ce texte » : l'inscription lue sert de point de départ, que vous
  // pouvez corriger avant de lancer la recherche. Elle n'est jamais utilisée sans cet appui.
  function handleUseReadText() {
    if (!readText) return;
    setQuery({ title: readText, artist: '', year: '' });
    setMessage(null);
    setPhase('search');
  }

  async function handleTakeCartel() {
    try {
      const uri = await takeTemporaryPhoto();
      if (uri) {
        setCartelUri(uri);
        setCartelUnreadable(false);
      }
    } catch {
      Alert.alert('Cartel', 'Impossible d’ouvrir l’appareil photo.');
    }
  }

  // Cartel photographié : lecture sur le téléphone, sans IA, sans internet, sans Wikidata.
  // Renvoie vrai si la lecture a fait son travail (fiche ouverte ou « Cartel illisible »),
  // faux si elle est indisponible (Expo Go, échec) : on revient alors au flux par IA.
  async function identifyFromCartel(uri: string): Promise<boolean> {
    setIdentifying(true);
    setMessage(null);
    setReadText(null);
    setCartelUnreadable(false);
    try {
      const blocks = await readCartelText(uri);
      if (blocks === null) return false;
      const fields = parseCartel(blocks);
      if (!hasUsefulText(fields)) {
        setCartelUnreadable(true);
        return true;
      }
      openFromCartel(fields, blocks.join('\n'));
      return true;
    } finally {
      setIdentifying(false);
    }
  }

  // Fiche préremplie avec les champs lus. « Vue le » reçoit la date du jour.
  // Rien n'est enregistré sans « Enregistrer ».
  function openFromCartel(fields: CartelFields, text: string) {
    descriptionRequestRef.current++;
    setDescriptionState('idle');
    selectedIdRef.current = null;
    setSelected(null);
    setForm({
      ...EMPTY_FORM,
      title: fields.title,
      artist: fields.artist,
      year: fields.year,
      technique: fields.technique,
      description: fields.description,
      visitDate: formatVisitDate(new Date()),
    });
    setImageFiles([]);
    setImageIndex(0);
    setSheetImage(photoUri ? { kind: 'local', uri: photoUri } : null);
    setCartelRead({ text, artistUnknown: fields.artistUnknown });
    setPanelMessage(null);
    setPanelChoices(null);
    setSheetFrom('photo');
    setPhase('sheet');
  }

  // « Compléter en ligne » : recherche Wikidata, sur appui seulement. Elle ne remplit que
  // les champs encore vides : ce que le cartel a donné n'est jamais remplacé.
  async function handleCompleteOnline() {
    const title = form.title.trim();
    if (!title || onlineBusy) {
      if (!title) setPanelMessage('Ajoutez d’abord un titre, puis relancez.');
      return;
    }
    if (offline) {
      setPanelMessage('Vous êtes hors ligne. Vérifiez votre connexion.');
      return;
    }
    setOnlineBusy(true);
    setPanelMessage(null);
    setPanelChoices(null);
    try {
      const artist = form.artist.trim();
      const year = form.year.trim();
      let result = await findProposals({ title, artist, year });
      if (result.proposals.length === 0 && (artist || year)) result = await findProposals({ title });
      if (result.proposals.length === 0) {
        setPanelMessage('Aucune œuvre trouvée pour ce titre. Votre fiche reste telle que le cartel la donne.');
      } else if (result.tooManyHomonyms && !artist && !year) {
        setPanelMessage('Ce titre correspond à de nombreuses œuvres. Ajoutez l’artiste ou l’année, puis relancez.');
      } else if (result.proposals.length === 1) {
        const p = result.proposals[0];
        const caption = [p.title, p.artist, p.year].filter(Boolean).join(', ');
        if (await confirm('Œuvre trouvée', `${caption}.\nCompléter les champs vides avec ces informations ?`, 'Compléter')) {
          applyOnline(p);
        }
      } else {
        setPanelChoices(result.proposals.slice(0, PAGE_SIZE));
      }
    } catch (error) {
      setPanelMessage(errorMessage(error));
    } finally {
      setOnlineBusy(false);
    }
  }

  function applyOnline(p: Proposal) {
    setPanelChoices(null);
    const plan = planCompletion({ artist: form.artist, year: form.year, hasImage: true }, p);
    const filled: string[] = [];
    if (plan.artist) filled.push('l’artiste');
    if (plan.year) filled.push('l’année');
    const location = !form.location.trim() && p.location ? p.location : '';
    if (location) filled.push('le lieu de conservation');
    setForm((f) => ({
      ...f,
      artist: f.artist.trim() ? f.artist : (plan.artist ?? f.artist),
      year: f.year.trim() ? f.year : (plan.year ?? f.year),
      location: f.location.trim() ? f.location : location || f.location,
    }));
    const lines = [filled.length > 0 ? `Complété : ${filled.join(', ')}.` : 'Rien à ajouter : les champs vides restent vides.'];
    if (plan.differences.length > 0) {
      lines.push(`Le cartel fait foi, il est conservé.\n${describeDifferences(plan.differences)}`);
    }
    setPanelMessage(lines.join('\n'));
  }

  // « Demander à l'IA » : seul le texte lu part (jamais la photo). Seules les valeurs
  // réellement présentes dans ce texte sont gardées, et uniquement dans les champs vides.
  async function handleAskAi() {
    if (!cartelRead || askingAi) return;
    if (offline) {
      setPanelMessage('Vous êtes hors ligne. Vérifiez votre connexion.');
      return;
    }
    if (!(await hasGeminiApiKey())) {
      Alert.alert('Clé manquante', 'Ajoutez votre clé Gemini dans les paramètres.');
      return;
    }
    setAskingAi(true);
    setPanelMessage(null);
    try {
      const r = await splitCartelWithAi(cartelRead.text);
      if (!r) {
        Alert.alert('Clé manquante', 'Ajoutez votre clé Gemini dans les paramètres.');
        return;
      }
      const filled: string[] = [];
      const labels: Record<string, string> = {
        title: 'le titre',
        artist: 'l’artiste',
        year: 'l’année',
        technique: 'la technique',
        description: 'la description',
      };
      for (const key of ['title', 'artist', 'year', 'technique', 'description'] as const) {
        if (r[key] && !form[key].trim()) filled.push(labels[key]);
      }
      setForm((f) => ({
        ...f,
        title: f.title.trim() ? f.title : r.title,
        artist: f.artist.trim() ? f.artist : r.artist,
        year: f.year.trim() ? f.year : r.year,
        technique: f.technique.trim() ? f.technique : r.technique,
        description: f.description.trim() ? f.description : r.description,
      }));
      setPanelMessage(
        filled.length > 0
          ? `Trouvé dans le texte lu : ${filled.join(', ')}.`
          : 'Rien de plus n’a été trouvé dans le texte lu.'
      );
    } catch (error) {
      setPanelMessage(
        isAiError(error) ? aiErrorMessage(error) : 'La demande à l’IA n’a pas abouti. Réessayez plus tard.'
      );
    } finally {
      setAskingAi(false);
    }
  }

  // Un seul appel par appui, sans relance automatique. Rien ne part sans cet appui.
  // Aucun titre de l'IA n'est montré ni prérempli avant d'avoir été confirmé dans Wikidata
  // (ou sur le cartel) avec un score suffisant : sinon, « Aucune œuvre identifiée avec certitude ».
  // `forceAi` : « Lancer la recherche habituelle » après un cartel illisible.
  async function handleIdentify(forceAi = false) {
    if (!photoUri || identifying) return;
    // Avec un cartel, on le lit d'abord sur le téléphone : sans IA, sans internet.
    if (!forceAi && cartelUri && isLocalReadingAvailable()) {
      if (await identifyFromCartel(cartelUri)) return;
      if (offline) {
        setMessage('La lecture du cartel n’a pas abouti. Vous êtes hors ligne : saisissez l’œuvre à la main.');
        return;
      }
    }
    if (offline) return;
    setCartelUnreadable(false);
    if (!(await hasGeminiApiKey())) {
      Alert.alert('Clé manquante', 'Ajoutez votre clé Gemini dans les paramètres.');
      return;
    }
    setIdentifying(true);
    setMessage(null);
    setReadText(null);
    const notIdentified =
      'Aucune œuvre identifiée avec certitude. Vous pouvez la saisir à la main' +
      (cartelUri ? '.' : ' ou photographier le cartel.');
    try {
      const photo = await prepareForUpload(photoUri);
      const cartel = cartelUri ? await prepareForUpload(cartelUri) : null;
      const reading = await suggestFromPhoto(photo, cartel);
      if (!reading) {
        Alert.alert('Clé manquante', 'Ajoutez votre clé Gemini dans les paramètres.');
        return;
      }
      setReadText(reading.readText || null);
      if (!reading.hints) {
        setPhotoMissed(true);
        setMessage(notIdentified);
        return;
      }
      const result = await findProposalsFromHints(reading.hints, excluded, cartel ? reading.readText : '');
      if (result.proposals.length === 0) {
        setPhotoMissed(true);
        setMessage(notIdentified);
        return;
      }
      // Titre confirmé : il préremplit la recherche, pour l'affiner après « Aucune ne convient ».
      setQuery({ title: result.proposals[0].title, artist: '', year: '' });
      showProposals(result.proposals, 'photo');
    } catch (error) {
      setPhotoMissed(true);
      setMessage(
        error instanceof ArtworkSearchError
          ? errorMessage(error)
          : isAiError(error)
            ? aiErrorMessage(error)
            : 'L’identification n’a pas abouti. Vérifiez votre connexion ou saisissez l’œuvre à la main.'
      );
    } finally {
      setIdentifying(false);
    }
  }

  // ----- Affichage -----
  // Champs encore vides de la fiche lue sur le cartel (le lieu n'est jamais sur le cartel lu).
  const missingLabels = cartelRead
    ? [
        !form.title.trim() && 'le titre',
        !form.artist.trim() && !cartelRead.artistUnknown && 'l’artiste',
        !form.year.trim() && 'l’année',
        !form.technique.trim() && 'la technique',
        !form.location.trim() && 'le lieu de conservation',
      ].filter((label): label is string => Boolean(label))
    : [];
  const titles: Record<Phase, string> = {
    choice: 'Ajouter une œuvre',
    photo: 'Ma photo',
    search: 'Rechercher',
    results: 'Propositions',
    sheet: 'Vérifier la fiche',
  };

  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <MagazineHeader
        label="NOUVELLE ŒUVRE"
        backIcon={phase === 'choice' ? 'x' : 'arrow-left'}
        onBack={() => {
          if (!goBack()) router.back();
        }}
      />
      <KeyboardAvoidingView style={styles.flex} behavior="padding">
        <ScrollView
          style={styles.flex}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <ScreenTitle>{titles[phase]}</ScreenTitle>

          {phase === 'choice' ? (
            <>
              <Intro>Trois façons d’entrer une œuvre dans votre collection.</Intro>
              <View style={styles.summary}>
                <SummaryRow
                  number="01"
                  title="Rechercher par titre"
                  subtitle="Un titre ou un artiste : la fiche se remplit à partir de Wikidata."
                  onPress={() => {
                    setMessage(null);
                    setPhotoUri(null);
                    setCartelUri(null);
                    setPhase('search');
                  }}
                />
                <SummaryRow
                  number="02"
                  title="Ma photo"
                  subtitle="Photographiez l’œuvre ou son cartel : l’IA propose des pistes, vous confirmez."
                  onPress={() => handlePickPhoto('camera')}
                  links={[
                    { label: 'Appareil photo', onPress: () => handlePickPhoto('camera') },
                    { label: 'Galerie', onPress: () => handlePickPhoto('gallery') },
                  ]}
                />
                <SummaryRow
                  number="03"
                  title="Saisir à la main"
                  subtitle="Vous remplissez la fiche vous-même."
                  onPress={() => openManual('choice')}
                />
              </View>
            </>
          ) : null}

          {phase === 'photo' && photoUri ? (
            <PhotoIdentify
              photoUri={photoUri}
              cartelUri={cartelUri}
              onTakeCartel={handleTakeCartel}
              onRemoveCartel={() => {
                setCartelUri(null);
                setCartelUnreadable(false);
              }}
              onIdentify={() => handleIdentify()}
              localReading={Boolean(cartelUri) && isLocalReadingAvailable()}
              cartelUnreadable={cartelUnreadable}
              onRetakeCartel={handleTakeCartel}
              onUsualSearch={() => handleIdentify(true)}
              identifying={identifying}
              offline={offline}
              message={message}
              readText={readText}
              onUseReadText={handleUseReadText}
              onManual={() => openManual('photo', { kind: 'local', uri: photoUri })}
              onKeepUnknown={photoMissed ? keepAsUnknown : undefined}
            />
          ) : null}

          {phase === 'search' ? (
            <SearchForm
              title={query.title}
              artist={query.artist}
              year={query.year}
              onChange={(field, value) => setQuery((q) => ({ ...q, [field]: value }))}
              onSearch={runSearch}
              searching={searching}
              offline={offline}
              message={message}
              onShowAnyway={homonyms ? () => showProposals(homonyms, 'search') : undefined}
              onManual={manualOffered || offline ? () => openManual('search') : undefined}
              onKeepUnknown={photoUri && photoMissed ? keepAsUnknown : undefined}
            />
          ) : null}

          {phase === 'results' ? (
            <ProposalList
              proposals={proposals.slice(0, visibleCount)}
              hasMore={proposals.length > visibleCount}
              onSelect={openProposal}
              onMore={() => setVisibleCount((n) => n + PAGE_SIZE)}
              onNone={handleNoneMatches}
            />
          ) : null}

          {phase === 'sheet' ? (
            <ArtworkSheet
              form={form}
              onChange={handleFormChange}
              image={sheetImage}
              canNextImage={
                imageFiles.length > 1 || (sheetImage?.kind !== 'remote' && imageFiles.length > 0)
              }
              onNextImage={handleNextImage}
              onUseMyPhoto={handleUseMyPhoto}
              onWrongArtwork={selected ? handleWrongArtwork : undefined}
              onSave={handleSave}
              saving={saving}
              descriptionState={descriptionState}
              onRegenerate={selected ? () => generateDescription(selected, true) : undefined}
              onClearDescription={handleClearDescription}
              topExtra={
                cartelRead ? (
                  <CartelPanel
                    missing={missingLabels}
                    onCompleteOnline={handleCompleteOnline}
                    completing={onlineBusy}
                    offline={offline}
                    onAskAi={
                      !form.title.trim() || (!form.artist.trim() && !cartelRead.artistUnknown)
                        ? handleAskAi
                        : undefined
                    }
                    asking={askingAi}
                    message={panelMessage}
                    choices={panelChoices}
                    onChoose={applyOnline}
                    disabled={saving}
                  />
                ) : null
              }
            />
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
    backgroundColor: palette.background,
  },
  content: {
    flexGrow: 1,
    paddingHorizontal: SIDE,
    paddingTop: 8,
    paddingBottom: 120,
  },
  summary: {
    marginTop: 32,
    borderTopWidth: 2,
    borderTopColor: palette.text,
  },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    paddingVertical: 20,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: palette.field,
  },
  summaryTexts: {
    flex: 1,
  },
  summaryNumber: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: palette.accent,
  },
  summaryTitle: {
    fontFamily: fonts.medium,
    fontSize: 24,
    lineHeight: 30,
    color: palette.text,
    marginTop: 4,
  },
  summarySubtitle: {
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 19,
    color: palette.textSecondary,
    marginTop: 4,
  },
  summaryLinks: {
    flexDirection: 'row',
    gap: 24,
    marginTop: 4,
  },
  summaryLink: {
    minHeight: 44,
    justifyContent: 'center',
  },
  summaryLinkText: {
    fontFamily: fonts.regular,
    fontSize: 11,
    letterSpacing: 2.4,
    color: palette.text,
    textDecorationLine: 'underline',
  },
  pressed: {
    opacity: 0.7,
  },
});
