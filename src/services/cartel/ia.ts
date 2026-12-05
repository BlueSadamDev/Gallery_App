// « Demander à l'IA » : envoie seulement le texte lu (jamais la photo) par le point d'entrée
// unique src/services/ai (rotation de modèles et quota existants).

import { AiError, callAi } from '@/services/ai';
import { buildCartelPrompt, parseAiCartel, type AiCartelFields } from './verify.ts';

// Renvoie null si aucune clé n'est enregistrée. Lève une AiError en cas d'échec.
export async function splitCartelWithAi(readText: string): Promise<AiCartelFields | null> {
  const answer = await callAi({
    parts: [{ kind: 'text', text: buildCartelPrompt(readText) }],
    json: true,
    maxOutputTokens: 2048,
    timeoutMs: 20000,
  });
  if (!answer) return null;
  const fields = parseAiCartel(answer.text, readText);
  if (!fields) throw new AiError('RÉPONSE_INVALIDE', answer.model);
  return fields;
}
