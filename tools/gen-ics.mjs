// Génère les fichiers calendrier du rappel hebdomadaire : ics/rappel-<jour>-<heure>.ics
// Des fichiers statiques servis en HTTPS sont la seule forme qu'iOS ouvre de façon fiable
// depuis une app installée sur l'écran d'accueil (les liens blob: et data: y sont ignorés).
//   node tools/gen-ics.mjs

import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const out = fileURLToPath(new URL('../ics/', import.meta.url));
mkdirSync(out, { recursive: true });

const BYDAY = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA']; // 0 = dimanche
const START = new Date(Date.UTC(2026, 11, 6)); // dimanche 6 décembre 2026
const pad = (n) => String(n).padStart(2, '0');
const text = (s) => s.replace(/\\/g, '\\\\').replace(/;/g, '\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');

// RFC 5545 : une ligne ne dépasse pas 75 octets ; la suite commence par une espace.
function fold(line) {
  const enc = new TextEncoder();
  const out = [];
  let cur = '';
  for (const ch of line) {
    if (enc.encode(cur + ch).length > (out.length ? 74 : 75)) {
      out.push(cur);
      cur = '';
    }
    cur += ch;
  }
  out.push(cur);
  return out.join('\r\n ');
}

let count = 0;
for (let day = 0; day < 7; day++) {
  const d = new Date(START.getTime() + day * 864e5);
  const ymd = `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}`;
  for (let hour = 6; hour <= 23; hour++) {
    const lines = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Fourmi//Rappel import hebdomadaire//FR',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH',
      'BEGIN:VEVENT',
      // Identifiant unique constant : rajouter le rappel avec un autre horaire remplace l'ancien.
      'UID:rappel-import-hebdomadaire@fourmi.local',
      'DTSTAMP:20261206T000000Z',
      // Heure « flottante » : c'est l'heure locale du téléphone, où qu'il soit.
      `DTSTART:${ymd}T${pad(hour)}0000`,
      `DTEND:${ymd}T${pad(hour)}1500`,
      `RRULE:FREQ=WEEKLY;BYDAY=${BYDAY[day]}`,
      `SUMMARY:${text('🐜 Fourmi : importer mes transactions')}`,
      `DESCRIPTION:${text('1. E-banking UBS : compte → Transactions → Exporter (CSV).\n2. Ouvrir Fourmi → bouton Importer → choisir le fichier.\nLes doublons sont ignorés automatiquement.')}`,
      'TRANSP:TRANSPARENT',
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      `DESCRIPTION:${text('Importer mes transactions dans Fourmi')}`,
      'TRIGGER:PT0M',
      'END:VALARM',
      'END:VEVENT',
      'END:VCALENDAR',
    ];
    writeFileSync(`${out}rappel-${day}-${pad(hour)}.ics`, lines.map(fold).join('\r\n') + '\r\n');
    count++;
  }
}
console.log(`${count} fichiers écrits dans ics/`);
