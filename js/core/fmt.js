// Mise en forme des montants à la suisse : 9’062.91

export function num(n, dec = 0) {
  const fixed = Math.abs(n).toFixed(dec);
  const neg = n < 0 && Number(fixed) !== 0;
  const [int, frac] = fixed.split('.');
  return (neg ? '−' : '') + int.replace(/\B(?=(\d{3})+(?!\d))/g, '’') + (frac ? '.' + frac : '');
}

export const chf = (n, dec = 0) => `${num(n, dec)} CHF`;
export const signed = (n, dec = 0) => (n > 0 && Number(n.toFixed(dec)) !== 0 ? '+' : '') + num(n, dec);
export const pct = (x) => `${Math.round(x * 100)} %`;
export const signedPct = (x) => `${x > 0 ? '+' : x < 0 ? '−' : ''}${Math.abs(Math.round(x * 100))} %`;
export const plural = (n, one, many = one + 's') => `${num(n)} ${n > 1 ? many : one}`;
