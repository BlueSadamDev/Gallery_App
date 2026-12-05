// Découpage du texte lu sur un cartel en champs de la fiche.
// Fonctions pures : aucun module natif, aucun appel réseau, testé dans tests/cartel.
// Règle de base : on n'invente jamais. Un champ introuvable reste vide.

export type CartelField = 'title' | 'artist' | 'year' | 'technique';

export type CartelFields = {
  title: string;
  artist: string;
  year: string;
  technique: string;
  // Texte explicatif éventuel (paragraphe long) : va dans la description.
  description: string;
  // Le cartel dit lui-même que l'artiste est inconnu (« Anonyme ») : champ vide, pas « manquant ».
  artistUnknown: boolean;
  // Champs que le cartel n'a pas donnés.
  missing: CartelField[];
};

const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();

const clean = (s: string) => s.replace(/[  ]/g, ' ').replace(/\s+/g, ' ').trim();

// Un bloc de texte du module de lecture peut contenir plusieurs lignes.
function toLines(blocks: string[]): string[] {
  const out: string[] = [];
  for (const block of blocks) {
    for (const line of block.split(/\r?\n/)) {
      const c = clean(line);
      if (c) out.push(c);
    }
  }
  return out;
}

// ---------- Lignes à ignorer ----------

const DIMENSIONS = /\b\d+(?:[.,]\d+)?\s*(?:cm|mm)\b|\d+(?:[.,]\d+)?\s*[x×]\s*\d+/;
const INVENTORY = /\b(?:inv|inventaire|inventory|accession|acc\.? ?no|n° ?d'inv)\b|^n° ?\d|^no\.? ?\d/;
const ACQUISITION = /^(?:don|legs|achat|acquis|acquisition|gift|bequest|purchase|purchased|donation|depot|deposit|commande)\b/;
const CREDIT = /©|\bcopyright\b|\bphoto(?:graphie)?\s*:|\bcredits?\b|\badagp\b|\brmn\b|tous droits reserves|all rights reserved/;

function isIgnored(line: string): boolean {
  const n = norm(line);
  return DIMENSIONS.test(n) || INVENTORY.test(n) || ACQUISITION.test(n) || CREDIT.test(n);
}

// ---------- Année ----------

const YEAR_CORE = '(?:vers|v\\.|circa|ca\\.?|c\\.|env\\.?|about|around)?\\s*\\d{3,4}(?:\\s*[-–—/]\\s*\\d{2,4})?';
const YEAR_ONLY = new RegExp(`^${YEAR_CORE}$`, 'i');
const CENTURY_ONLY = /^(?:(?:debut|fin|milieu|early|late|mid)\s+(?:du\s+|of\s+the\s+)?)?(?:[ivx]+(?:e|eme|er)?\s*(?:siecle|s\.)|\d{1,2}(?:st|nd|rd|th)\s+century)$/;

function isYear(line: string): boolean {
  const l = clean(line);
  if (!YEAR_ONLY.test(l)) {
    return CENTURY_ONLY.test(norm(l));
  }
  const nums = l.match(/\d{3,4}/g) ?? [];
  const first = Number(nums[0]);
  return first >= 500 && first <= 2100;
}

// ---------- Technique ----------

const STRONG_TECHNIQUE =
  /\b(?:huile|oil|acryl\w*|aquarelle|watercolou?r|gouache|pastel|tempera|detrempe|fusain|charcoal|encre|ink|crayon|pencil|graphite|sanguine|lavis|bronze|marbre|marble|platre|plaster|terre cuite|terracotta|ceramique|ceramic|porcelaine|porcelain|faience|fresque|fresco|gravure|engraving|eau-forte|etching|lithograph\w*|estampe|technique mixte|mixed media|collage|mosaique|tapisserie|tapestry|ivoire|ivory|granit\w*)\b/;
const SUPPORT = /\b(?:sur|on)\s+(?:toile|canvas|bois|wood|papier|paper|panneau|panel|cuivre|copper|carton|cardboard|pierre|stone|verre|glass|soie|silk|velin|vellum|parchemin|parchment)\b/;
const WEAK_MATERIAL = /^(?:bois|wood|pierre|stone|papier|paper|verre|glass|cuivre|copper|argent|silver|toile|canvas|metal|fer|iron|acier|steel|laiton|brass|etain|pewter)\b/;

function hitsTechnique(part: string): boolean {
  const n = norm(part);
  if (STRONG_TECHNIQUE.test(n) || SUPPORT.test(n)) return true;
  return WEAK_MATERIAL.test(n) && n.split(/\s+/).length <= 4;
}

type TechniqueLine = { head: string; technique: string; year: string };

// Lit une ligne qui contient une technique, éventuellement précédée d'un titre
// (« La Joconde, huile sur bois, vers 1503 ») ou suivie d'une année ou de dimensions.
function readTechniqueLine(line: string): TechniqueLine | null {
  // Cartel bilingue sur une ligne (« Huile sur toile / Oil on canvas ») : on garde le premier côté.
  const sides = line.split(/\s+[/|]\s+/);
  const side = sides.find(hitsTechnique);
  if (!side) return null;
  const parts = side.split(/\s*,\s*/).filter(Boolean);
  const first = parts.findIndex(hitsTechnique);
  const head = parts.slice(0, first).join(', ');
  const tail = parts.slice(first);
  let year = '';
  const kept: string[] = [];
  for (const part of tail) {
    if (isYear(part)) year = year || part;
    else if (isIgnored(part)) continue;
    else kept.push(part);
  }
  if (kept.length === 0) return null;
  return { head, technique: kept.join(', '), year };
}

// ---------- Artiste ----------

const UNKNOWN_ARTIST = /^(?:anonyme|anonymous|artiste inconnu|artiste anonyme|auteur inconnu|unknown artist|unknown|inconnu)\b/;
const LIFESPAN_RANGE = /\d{3,4}\s*[-–—]\s*(?:\d{2,4})?/;
const BORN = /\b(?:ne|nee|born|b\.)\b/;

// « Nom (dates) » ou « Nom (français, 1840–1926) ».
const ARTIST_PARENS = /^([^\d()]{2,70}?)\s*\(([^)]*)\)\s*$/;
// « Nom, Lieu 1796 – Lieu 1875 ».
const ARTIST_PLACES = /^([^\d(),]{2,70}),\s*([^()]*)$/;

function artistOf(line: string): string | null {
  const parens = ARTIST_PARENS.exec(line);
  if (parens) {
    const inside = norm(parens[2]);
    if (LIFESPAN_RANGE.test(inside) || BORN.test(inside)) return clean(parens[1]);
    return null;
  }
  const places = ARTIST_PLACES.exec(line);
  if (places) {
    const rest = norm(places[2]);
    if (/\d{4}\s*[-–—]\s*[^\d]*\d{4}/.test(rest) || (BORN.test(rest) && /\d{3,4}/.test(rest))) {
      return clean(places[1]);
    }
  }
  return null;
}

// « (1840–1926) » seul sur sa ligne : les dates de vie, le nom est sur la ligne d'avant.
const LIFESPAN_ONLY = /^\(\s*(?:[^\d()]*,\s*)?(?:ne[e]?\s+(?:en\s+)?)?\d{3,4}\s*(?:[-–—]\s*(?:\d{2,4})?)?\s*\)$/;

// ---------- Titre ----------

const NATIONALITY_ONLY = /^(?:francais[e]?|flamand[e]?|hollandais[e]?|neerlandais[e]?|italien(?:ne)?|espagnol[e]?|allemand[e]?|anglais[e]?|britannique|american|french|dutch|flemish|italian|spanish|german|british|english|russe|russian|japonais[e]?|japanese|belge|belgian|suisse|swiss|france|italie|italy|paris)$/;
const TITLE_WITH_YEAR = new RegExp(`^(.+?)\\s*[,(]\\s*(${YEAR_CORE})\\s*\\)?$`, 'i');

const wordCount = (s: string) => s.split(/\s+/).length;

function isProse(line: string): boolean {
  return wordCount(line) >= 7 && line.length >= 45;
}

function unquote(s: string): string {
  return clean(s.replace(/^[«"“'‘]\s*/, '').replace(/\s*[»"”'’]$/, ''));
}

// ---------- Texte explicatif ----------

const ENGLISH_WORDS = /\b(?:the|and|of|was|is|with|from|his|her|which|by|in)\b/g;
const FRENCH_WORDS = /\b(?:le|la|les|des|du|de|et|est|une|un|son|sa|ses|qui|dans|par|pour)\b/g;

function looksEnglish(text: string): boolean {
  const n = norm(text);
  const en = (n.match(ENGLISH_WORDS) ?? []).length;
  const fr = (n.match(FRENCH_WORDS) ?? []).length;
  return en > fr;
}

type Entry =
  | { kind: 'ignored' }
  | { kind: 'unknownArtist'; rest: string }
  | { kind: 'artist'; value: string }
  | { kind: 'lifespan' }
  | { kind: 'year'; value: string }
  | { kind: 'technique'; value: string; head: string; year: string }
  | { kind: 'text'; value: string };

// Reçoit le texte lu (un élément par bloc ou par ligne) et renvoie les champs trouvés.
export function parseCartel(blocks: string[]): CartelFields {
  const lines = toLines(blocks);
  const entries: Entry[] = lines.map((line): Entry => {
    const tech = readTechniqueLine(line);
    if (tech) return { kind: 'technique', value: tech.technique, head: tech.head, year: tech.year };
    if (isIgnored(line)) return { kind: 'ignored' };
    if (UNKNOWN_ARTIST.test(norm(line))) {
      return { kind: 'unknownArtist', rest: clean(line.replace(/^[^,(]*[,(]?/, '').replace(/\)$/, '')) };
    }
    const artist = artistOf(line);
    if (artist) return { kind: 'artist', value: artist };
    if (LIFESPAN_ONLY.test(norm(line))) return { kind: 'lifespan' };
    if (isYear(line)) return { kind: 'year', value: line };
    return { kind: 'text', value: line };
  });

  // Dates de vie seules : le nom est la ligne de texte juste avant.
  entries.forEach((entry, i) => {
    if (entry.kind !== 'lifespan') return;
    const before = entries[i - 1];
    if (before && before.kind === 'text' && before.value.length <= 70) {
      entries[i - 1] = { kind: 'artist', value: before.value };
    }
    entries[i] = { kind: 'ignored' };
  });

  let artist = '';
  let artistIndex = -1;
  let artistUnknown = false;
  let year = '';
  let technique = '';
  let headTitle = '';

  entries.forEach((entry, i) => {
    if (entry.kind === 'artist' && !artist) {
      artist = entry.value;
      artistIndex = i;
    } else if (entry.kind === 'unknownArtist') {
      artistUnknown = true;
      if (artistIndex < 0) artistIndex = i;
      if (!year && isYear(entry.rest)) year = entry.rest;
    } else if (entry.kind === 'year' && !year) {
      year = entry.value;
    } else if (entry.kind === 'technique') {
      if (!technique) {
        technique = entry.value;
        if (entry.head) headTitle = entry.head;
        if (!year && entry.year) year = entry.year;
      }
    }
  });
  if (artist) artistUnknown = false;

  // Titre : la ligne de texte la plus proche de l'artiste (la première sans artiste).
  let title = '';
  let titleIndex = -1;
  if (headTitle) {
    title = unquote(headTitle);
  } else {
    const candidates: number[] = [];
    entries.forEach((entry, i) => {
      if (entry.kind !== 'text') return;
      const v = entry.value;
      if (v.length < 2 || v.length > 90 || !/\p{L}/u.test(v)) return;
      if (NATIONALITY_ONLY.test(norm(v))) return;
      if (isProse(v) && /[.!?]$/.test(v)) return;
      candidates.push(i);
    });
    if (candidates.length > 0) {
      titleIndex =
        artistIndex >= 0
          ? candidates.reduce((best, c) =>
              Math.abs(c - artistIndex) < Math.abs(best - artistIndex) ? c : best,
            )
          : candidates[0];
      const entry = entries[titleIndex] as { kind: 'text'; value: string };
      const withYear = TITLE_WITH_YEAR.exec(entry.value);
      if (withYear && isYear(withYear[2])) {
        title = unquote(withYear[1]);
        if (!year) year = clean(withYear[2]);
      } else {
        title = unquote(entry.value);
      }
    }
  }

  // Texte explicatif : suites de lignes restantes qui forment un paragraphe.
  const rest = entries.map((e, i) => (e.kind === 'text' && i !== titleIndex ? e.value : null));
  const paragraphs: string[] = [];
  for (let i = 0; i < rest.length; i++) {
    const first = rest[i];
    if (first === null || !isProse(first)) continue;
    let text = first;
    let j = i + 1;
    while (j < rest.length) {
      const next = rest[j];
      if (next === null) break;
      const ended = /[.!?»"]$/.test(rest[j - 1] as string);
      if (!ended || (isProse(next) && looksEnglish(text) === looksEnglish(next))) {
        text += ' ' + next;
        j++;
      } else break;
    }
    text = text.replace(/(\p{L})- (\p{L})/gu, '$1$2');
    if (text.length >= 100) paragraphs.push(clean(text));
    i = j - 1;
  }
  const description = paragraphs.find((p) => !looksEnglish(p)) ?? paragraphs[0] ?? '';

  const missing: CartelField[] = [];
  if (!title) missing.push('title');
  if (!artist && !artistUnknown) missing.push('artist');
  if (!year) missing.push('year');
  if (!technique) missing.push('technique');

  return { title, artist, year, technique, description, artistUnknown, missing };
}

// Vrai si le cartel a donné au moins une information utile (sinon : « Cartel illisible »).
export function hasUsefulText(fields: CartelFields): boolean {
  return Boolean(fields.title || fields.artist || fields.year || fields.technique || fields.description);
}
