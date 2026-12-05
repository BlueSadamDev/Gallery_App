// « Demander à l'IA » : l'IA ne reçoit que le texte lu et ne doit rien inventer.
// Garde-fou : on ne retient une valeur que si elle figure vraiment dans le texte lu.
// Fonctions pures (testées dans tests/cartel).

import type { CartelFields } from './parse.ts';

export type AiCartelFields = Pick<CartelFields, 'title' | 'artist' | 'year' | 'technique' | 'description'>;

const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[’']/g, "'")
    .replace(/\s+/g, ' ')
    .trim();

export function buildCartelPrompt(readText: string): string {
  return `
Voici le texte lu par reconnaissance de caractères sur le cartel d'une œuvre d'art, dans le désordre :
«
${readText}
»
Répartis ce texte dans les champs ci-dessous, en recopiant les mots tels qu'ils sont écrits.
Règles strictes : n'ajoute aucune information qui n'est pas dans ce texte, ne traduis pas, ne corrige pas,
ne complète pas avec tes connaissances. Si un champ n'est pas dans le texte, laisse-le vide.
Ignore les dimensions, numéros d'inventaire, dons, legs et crédits photo.
Renvoie UNIQUEMENT un objet JSON, sans texte autour :
{ "titre": "", "artiste": "", "annee": "", "technique": "", "description": "" }`;
}

// Lit la réponse de l'IA et ne garde que les valeurs présentes dans le texte lu.
export function parseAiCartel(raw: string, readText: string): AiCartelFields | null {
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start === -1 || end <= start) return null;
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(raw.substring(start, end + 1));
  } catch {
    return null;
  }
  const source = norm(readText);
  const keep = (value: unknown): string => {
    const text = typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
    return text && source.includes(norm(text)) ? text : '';
  };
  return {
    title: keep(parsed.titre),
    artist: keep(parsed.artiste),
    year: keep(parsed.annee),
    technique: keep(parsed.technique),
    description: keep(parsed.description),
  };
}
