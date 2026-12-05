import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hasUsefulText, parseCartel } from '@/services/cartel/parse';

test('1. peinture en français, cartel classique', () => {
  const r = parseCartel([
    'Eugène Delacroix (1798-1863)',
    'La Liberté guidant le peuple',
    '1830',
    'Huile sur toile',
    '260 x 325 cm',
    'Inv. RF 129',
  ]);
  assert.equal(r.artist, 'Eugène Delacroix');
  assert.equal(r.title, 'La Liberté guidant le peuple');
  assert.equal(r.year, '1830');
  assert.equal(r.technique, 'Huile sur toile');
  assert.equal(r.description, '');
  assert.deepEqual(r.missing, []);
});

test('2. peinture en anglais', () => {
  const r = parseCartel([
    'Vincent van Gogh (Dutch, 1853–1890)',
    'The Starry Night',
    '1889',
    'Oil on canvas',
    'Acquired through the Lillie P. Bliss Bequest',
  ]);
  assert.equal(r.artist, 'Vincent van Gogh');
  assert.equal(r.title, 'The Starry Night');
  assert.equal(r.year, '1889');
  assert.equal(r.technique, 'Oil on canvas');
  assert.deepEqual(r.missing, []);
});

test('3. sculpture : bronze, dimensions et don ignorés', () => {
  const r = parseCartel([
    'Auguste Rodin',
    '(1840-1917)',
    'Le Penseur',
    'vers 1904',
    'Bronze',
    'H. 189 cm',
    'Don de la Société des amis du musée',
  ]);
  assert.equal(r.artist, 'Auguste Rodin');
  assert.equal(r.title, 'Le Penseur');
  assert.equal(r.year, 'vers 1904');
  assert.equal(r.technique, 'Bronze');
});

test('4. artiste inconnu : champ vide, pas « manquant »', () => {
  const r = parseCartel(['Anonyme', 'Portrait d’une dame', 'XVIe siècle', 'Huile sur bois']);
  assert.equal(r.artist, '');
  assert.equal(r.artistUnknown, true);
  assert.equal(r.title, 'Portrait d’une dame');
  assert.equal(r.year, 'XVIe siècle');
  assert.equal(r.technique, 'Huile sur bois');
  assert.ok(!r.missing.includes('artist'));
});

test('5. cartel bilingue : on garde le français', () => {
  const r = parseCartel([
    'Claude Monet (1840-1926)',
    'Les Nymphéas',
    'Water Lilies',
    '1916',
    'Huile sur toile / Oil on canvas',
  ]);
  assert.equal(r.artist, 'Claude Monet');
  assert.equal(r.title, 'Les Nymphéas');
  assert.equal(r.year, '1916');
  assert.equal(r.technique, 'Huile sur toile');
});

test('6. cartel avec texte explicatif', () => {
  const r = parseCartel([
    'Jean-Baptiste Camille Corot, Paris 1796 – Ville-d’Avray 1875',
    'Le Pont de Narni',
    '1826',
    'Huile sur papier marouflé sur toile',
    'Corot peint ce pont romain lors de son premier séjour en Italie. Il y travaille',
    'directement sur le motif, dans une lumière claire qui annonce les paysagistes',
    'de la génération suivante.',
  ]);
  assert.equal(r.artist, 'Jean-Baptiste Camille Corot');
  assert.equal(r.title, 'Le Pont de Narni');
  assert.equal(r.year, '1826');
  assert.match(r.description, /^Corot peint ce pont romain/);
  assert.match(r.description, /génération suivante\.$/);
});

test('7. cartel sans année : le champ reste vide', () => {
  const r = parseCartel(['Pablo Picasso (1881-1973)', 'Guernica', 'Huile sur toile']);
  assert.equal(r.year, '');
  assert.deepEqual(r.missing, ['year']);
});

test('8. période seule : « 1890-1895 »', () => {
  const r = parseCartel(['Paul Cézanne (1839-1906)', 'Les Joueurs de cartes', '1890-1895', 'Huile sur toile']);
  assert.equal(r.year, '1890-1895');
  assert.equal(r.artist, 'Paul Cézanne');
});

test('9. titre, année et technique sur la même ligne', () => {
  const r = parseCartel(['Léonard de Vinci (1452-1519)', 'La Joconde, huile sur bois, vers 1503']);
  assert.equal(r.title, 'La Joconde');
  assert.equal(r.technique, 'huile sur bois');
  assert.equal(r.year, 'vers 1503');
});

test('10. titre suivi de son année', () => {
  const r = parseCartel(['Jackson Pollock (1912-1956)', 'Number 1A, 1948', 'Oil and enamel on canvas']);
  assert.equal(r.title, 'Number 1A');
  assert.equal(r.year, '1948');
});

test('11. aquarelle : crédit photo et numéro d’inventaire ignorés', () => {
  const r = parseCartel([
    'William Turner (1775-1851)',
    'Le Mont Rigi au lever du soleil',
    'vers 1842',
    'Aquarelle et gouache sur papier',
    'N° inv. 2008.17',
    '© Photo RMN',
    'Legs de M. Dupont, 1950',
  ]);
  assert.equal(r.title, 'Le Mont Rigi au lever du soleil');
  assert.equal(r.year, 'vers 1842');
  assert.equal(r.technique, 'Aquarelle et gouache sur papier');
  assert.equal(r.description, '');
});

test('12. artiste avec nationalité : « Nom (français, 1840–1926) »', () => {
  const r = parseCartel(['Berthe Morisot (française, 1841–1895)', 'Le Berceau', '1872', 'Huile sur toile']);
  assert.equal(r.artist, 'Berthe Morisot');
  assert.equal(r.title, 'Le Berceau');
});

test('13. titre introuvable : on ne l’invente pas', () => {
  const r = parseCartel(['Claude Monet (1840-1926)', '1899', 'Huile sur toile']);
  assert.equal(r.title, '');
  assert.deepEqual(r.missing, ['title']);
});

test('14. texte sans rapport : rien n’est inventé', () => {
  const r = parseCartel(['', '   ', '@@ ##']);
  assert.equal(r.title, '');
  assert.equal(r.artist, '');
  assert.equal(hasUsefulText(r), false);
});

test('15. sans artiste reconnu : titre = première ligne plausible', () => {
  const r = parseCartel(['La Naissance de Vénus', '1485', 'Tempera sur toile']);
  assert.equal(r.title, 'La Naissance de Vénus');
  assert.equal(r.artist, '');
  assert.deepEqual(r.missing, ['artist']);
});

test('16. un paragraphe en français et sa traduction : le français est gardé', () => {
  const r = parseCartel([
    'Rembrandt (1606-1669)',
    'La Ronde de nuit',
    '1642',
    'Huile sur toile',
    'The group portrait of the militia company was the most famous work of the artist and it was made for the hall of the guild.',
    'Ce portrait de groupe de la milice est l’œuvre la plus célèbre de l’artiste, et il fut peint pour la salle de la guilde.',
  ]);
  assert.match(r.description, /^Ce portrait de groupe/);
});

test('17. un nom de ville ou une nationalité n’est pas pris pour le titre', () => {
  const r = parseCartel(['Vermeer (1632-1675)', 'Néerlandais', 'La Laitière', '1658', 'Huile sur toile']);
  assert.equal(r.title, 'La Laitière');
});

test('18. blocs à plusieurs lignes (comme rend le module de lecture)', () => {
  const r = parseCartel(['Auguste Renoir (1841-1919)\nLe Bal du moulin de la Galette', '1876\nHuile sur toile']);
  assert.equal(r.artist, 'Auguste Renoir');
  assert.equal(r.title, 'Le Bal du moulin de la Galette');
  assert.equal(r.year, '1876');
  assert.equal(r.technique, 'Huile sur toile');
});
