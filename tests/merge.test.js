import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { mergeImport, toStored, checkBackup, BACKUP_APP, BACKUP_FORMAT, TX_FIELDS } from '../js/core/merge.js';
import { parseUbsCsv } from '../js/core/csv.js';
import { num, chf, signed, pct, plural } from '../js/core/fmt.js';
import { addMonths, monthRange, daysInMonth, dateInMonth, diffDays, addDays, monthDiff } from '../js/core/dates.js';
import { makeCsv, card } from './helpers.js';

const week1 = [card('2026-11-28', -10, 'A'), card('2026-11-30', -20, 'B'), card('2026-12-02', -30, 'C')].map((r, i) => ({ ...r, id: 'W1-' + i }));
const week2 = [week1[2], { ...card('2026-12-02', -5, 'D'), id: 'W2-0' }, { ...card('2026-12-06', -40, 'E'), id: 'W2-1' }];

test('import hebdomadaire qui chevauche le précédent : aucun doublon, catégories conservées', () => {
  const first = mergeImport(new Map(), parseUbsCsv(makeCsv(week1)).txs, 100);
  assert.equal(first.added.length, 3);
  assert.equal(first.known, 0);
  const db = new Map(first.added.map((t) => [t.id, t]));
  db.get('W1-2').cat = 'restaurants'; // choix manuel de l'utilisateur

  const second = mergeImport(db, parseUbsCsv(makeCsv(week2, { opening: 970 })).txs, 200);
  assert.deepEqual(second.added.map((t) => t.id).sort(), ['W2-0', 'W2-1']);
  assert.equal(second.known, 1);
  assert.equal(second.newFrom, '2026-12-02');
  assert.equal(second.newTo, '2026-12-06');
  assert.equal(second.refreshed.length, 1);
  assert.equal(second.refreshed[0].cat, 'restaurants', 'la catégorie choisie survit au ré-import');
  assert.equal(second.refreshed[0].imp, 200);
  assert.ok(second.added.every((t) => t.imp === 200));

  const again = mergeImport(new Map([...db, ...second.added.map((t) => [t.id, t])]), parseUbsCsv(makeCsv(week2, { opening: 970 })).txs, 300);
  assert.equal(again.added.length, 0, 'réimporter le même fichier n’ajoute rien');
  assert.equal(again.known, 3);
});

test('les mêmes écritures importées sous les deux formats de date ne font pas de doublons', () => {
  const resaved = mergeImport(new Map(), parseUbsCsv(makeCsv(week1)).txs, 100);
  const db = new Map(resaved.added.map((t) => [t.id, t]));
  const native = mergeImport(db, parseUbsCsv(makeCsv(week1, { native: true })).txs, 200);
  assert.equal(native.added.length, 0);
  assert.equal(native.known, 3);

  const older = [card('2025-12-30', -15, 'Z'), card('2025-12-31', -25, 'Y')].map((r, i) => ({ ...r, id: 'OLD-' + i }));
  const history = mergeImport(db, parseUbsCsv(makeCsv(older, { native: true })).txs, 300);
  assert.deepEqual(history.added.map((t) => t.date), ['2025-12-31', '2025-12-30'], 'un historique plus ancien s’ajoute normalement');
});

test('toStored ne garde que les champs persistés', () => {
  const t = { id: 'X', date: '2026-01-01', amount: -1, d1: 'A', d2: '', d3: 'B', x: { key: 'A' }, c: 'courses', src: 'auto', tag: null, _h: 'a', cat: 'loisirs', balance: 0, pos: 0 };
  const s = toStored(t);
  assert.deepEqual(Object.keys(s).sort(), ['amount', 'balance', 'cat', 'd1', 'd3', 'date', 'id', 'pos']);
  assert.ok(Object.keys(s).every((k) => TX_FIELDS.includes(k)));
});

test('checkBackup accepte une sauvegarde valide et refuse le reste', () => {
  const ok = { app: BACKUP_APP, format: BACKUP_FORMAT, txs: [{ id: 'a', date: '2026-01-01', amount: -1 }] };
  assert.equal(checkBackup(ok), '');
  assert.match(checkBackup(null), /pas une sauvegarde/);
  assert.match(checkBackup({ app: 'autre', txs: [] }), /pas une sauvegarde/);
  assert.match(checkBackup({ ...ok, format: BACKUP_FORMAT + 1 }), /plus récente/);
  assert.match(checkBackup({ app: BACKUP_APP, format: 1 }), /incomplète/);
  assert.match(checkBackup({ ...ok, txs: [{ id: 'a', date: '2026-01-01', amount: '12' }] }), /endommagée/);
});

test('mise en forme des montants à la suisse', () => {
  assert.equal(num(9062.91, 2), '9’062.91');
  assert.equal(num(-1340), '−1’340');
  assert.equal(num(-0.004, 2), '0.00');
  assert.equal(num(1234567), '1’234’567');
  assert.equal(chf(12.5), '13 CHF');
  assert.equal(signed(347), '+347');
  assert.equal(signed(-761), '−761');
  assert.equal(signed(0.2), '0');
  assert.equal(pct(0.154), '15 %');
  assert.equal(plural(1, 'jour'), '1 jour');
  assert.equal(plural(3, 'doublon ignoré', 'doublons ignorés'), '3 doublons ignorés');
});

test('calculs de dates', () => {
  assert.equal(addMonths('2026-12', 1), '2027-01');
  assert.equal(addMonths('2026-01', -1), '2025-12');
  assert.deepEqual(monthRange('2026-11', '2027-02'), ['2026-11', '2026-12', '2027-01', '2027-02']);
  assert.equal(daysInMonth('2028-02'), 29);
  assert.equal(dateInMonth('2026-02', 31), '2026-02-28');
  assert.equal(diffDays('2026-03-28', '2026-03-30'), 2, 'passage à l’heure d’été sans effet');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(monthDiff('2026-11', '2027-02'), 3);
});

test('fichiers calendrier du rappel : un par jour et par heure, conformes iCalendar', () => {
  const dir = new URL('../ics/', import.meta.url);
  const files = readdirSync(dir).filter((f) => f.endsWith('.ics'));
  assert.equal(files.length, 7 * 18);
  const days = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
  for (const [day, hour] of [[0, 19], [3, 8], [6, 23]]) {
    const raw = readFileSync(new URL(`rappel-${day}-${String(hour).padStart(2, '0')}.ics`, dir));
    const text = raw.toString('utf8');
    assert.ok(text.startsWith('BEGIN:VCALENDAR\r\n') && text.endsWith('END:VCALENDAR\r\n'));
    assert.ok(text.includes(`RRULE:FREQ=WEEKLY;BYDAY=${days[day]}`));
    assert.ok(text.includes(`T${String(hour).padStart(2, '0')}0000`));
    assert.ok(text.includes('BEGIN:VALARM'));
    // Le jour de départ tombe bien sur le jour de la semaine annoncé.
    const start = /DTSTART:(\d{4})(\d{2})(\d{2})T/.exec(text);
    assert.equal(new Date(Date.UTC(+start[1], +start[2] - 1, +start[3])).getUTCDay(), day);
    for (const line of text.split('\r\n')) assert.ok(Buffer.byteLength(line, 'utf8') <= 75, `ligne trop longue : ${line}`);
  }
});
