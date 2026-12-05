import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatVisitDate } from '@/services/cartel/date';
import { buildCartelPrompt, parseAiCartel } from '@/services/cartel/verify';

const TEXTE = 'MONET Claude\nLes Nymphéas\nvers 1916\nHuile sur toile';

test('« Vue le » : date du jour au format « 5 décembre 2026 »', () => {
  assert.equal(formatVisitDate(new Date(2026, 11, 5)), '5 décembre 2026');
  assert.equal(formatVisitDate(new Date(2027, 0, 1)), '1 janvier 2027');
  assert.equal(formatVisitDate(new Date(2026, 7, 31)), '31 août 2026');
});

test('IA : seules les valeurs présentes dans le texte lu sont gardées', () => {
  const raw = JSON.stringify({
    titre: 'Les Nymphéas',
    artiste: 'Claude Monet', // pas écrit ainsi dans le texte : refusé
    annee: 'vers 1916',
    technique: 'Huile sur toile',
    description: 'Une série célèbre de peintures.', // inventée : refusée
  });
  const r = parseAiCartel(raw, TEXTE);
  assert.ok(r);
  assert.equal(r.title, 'Les Nymphéas');
  assert.equal(r.artist, '');
  assert.equal(r.year, 'vers 1916');
  assert.equal(r.technique, 'Huile sur toile');
  assert.equal(r.description, '');
});

test('IA : accents, majuscules et apostrophes ne gênent pas la vérification', () => {
  const r = parseAiCartel('{"titre":"LES NYMPHEAS"}', TEXTE);
  assert.equal(r?.title, 'LES NYMPHEAS');
});

test('IA : réponse inexploitable', () => {
  assert.equal(parseAiCartel('désolé', TEXTE), null);
  assert.equal(parseAiCartel('{pas du json}', TEXTE), null);
});

test('IA : la consigne contient le texte lu et interdit d’inventer', () => {
  const prompt = buildCartelPrompt(TEXTE);
  assert.ok(prompt.includes('Les Nymphéas'));
  assert.match(prompt, /n'ajoute aucune information/);
});
