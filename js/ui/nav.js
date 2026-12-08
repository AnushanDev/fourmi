// État d'interface (ce qui est affiché, filtres) et navigation par ancre : #/vue?param=valeur

export const VIEWS = ['accueil', 'transactions', 'recurrents', 'analyse', 'reglages'];

export const ui = {
  view: 'accueil',
  month: '', // mois affiché sur l'accueil ('' = mois en cours)
  showAllCats: false,
  tx: { q: '', month: '', cat: '', kind: '', special: '', limit: 60 },
  range: 12, // mois couverts par l'écran Analyse (0 = tout)
  table: false, // tableau à la place des graphiques
  showEnded: false,
  focus: '', // identifiant d'une carte à amener à l'écran après navigation (#/vue?focus=id)
};

export function go(view, params = {}) {
  const qs = new URLSearchParams(params).toString();
  const target = `#/${view}${qs ? '?' + qs : ''}`;
  if (location.hash === target) window.dispatchEvent(new HashChangeEvent('hashchange'));
  else location.hash = target;
}

/** Lit l'ancre courante et met `ui` à jour. */
export function readHash() {
  const [path, qs = ''] = location.hash.replace(/^#\/?/, '').split('?');
  ui.view = VIEWS.includes(path) ? path : 'accueil';
  const p = new URLSearchParams(qs);
  const focus = p.get('focus') || '';
  ui.focus = /^[a-z-]{1,30}$/.test(focus) ? focus : '';
  if (ui.view === 'transactions') {
    ui.tx = {
      q: p.get('q') || '',
      month: p.get('month') || '',
      cat: p.get('cat') || '',
      kind: p.get('kind') || '',
      special: p.get('special') || '',
      limit: 60,
    };
  }
}
