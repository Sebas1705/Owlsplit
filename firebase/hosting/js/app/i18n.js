import { decimalsOf } from '../money.js';

const key = 'owlsplit.lang';
export let lang = navigator.language.startsWith('es') ? 'es' : 'en';
try {
  const saved = localStorage.getItem(key);
  if (['en', 'es'].includes(saved)) lang = saved;
} catch { /* Use the browser language. */ }

export function language(value) {
  lang = value;
  document.documentElement.lang = lang;
  try { localStorage.setItem(key, lang); } catch { /* Session only. */ }
}

export const t = (en, es) => lang === 'es' ? es : en;
export const money = (minor, currency) => new Intl.NumberFormat(lang, {
  style: 'currency', currency, currencyDisplay: 'symbol',
}).format(minor / 10 ** decimalsOf(currency));

export function today() {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

export const categories = {
  FOOD: ['Food', 'Comida'], GROCERIES: ['Groceries', 'Súper'], TRANSPORT: ['Transport', 'Transporte'],
  ACCOMMODATION: ['Accommodation', 'Alojamiento'], LEISURE: ['Leisure', 'Ocio'], SHOPPING: ['Shopping', 'Compras'],
  HOME: ['Home', 'Casa'], UTILITIES: ['Utilities', 'Suministros'], HEALTH: ['Health', 'Salud'],
  GIFTS: ['Gifts', 'Regalos'], OTHER: ['Other', 'Otros'],
};
export const category = (id) => t(...(categories[id] ?? categories.OTHER));
export const nameLabel = () => t('Your name', 'Tu nombre');
export const save = () => t('Save', 'Guardar');
export const google = () => t('Continue with Google', 'Continuar con Google');
export const linkGoogle = () => t('Link Google', 'Vincular Google');
export const warning = () => t('Clearing Safari data can erase access to this account. Link Google to keep your groups.',
  'Si borras los datos de Safari puedes perder el acceso a esta cuenta. Vincula Google para conservar tus grupos.');
export const installTitle = () => t('Add to Home Screen', 'Añadir a la pantalla de inicio');
export const loading = () => t('Loading…', 'Cargando…');
export const tabs = () => [t('Home', 'Inicio'), t('Activity', 'Actividad'), t('Stats', 'Estadísticas'), t('Profile', 'Perfil')];
export const amount = () => t('Amount', 'Importe');
export const date = () => t('Date', 'Fecha');

export const membersTitle = () => t('Members', 'Miembros');
export const note = () => t('Note', 'Nota');
export const currency = () => t('Currency', 'Divisa');
export const invalid = () => t('Check the amounts, participants and exchange rate.', 'Revisa los importes, los participantes y el cambio.');

export const settingsTitle = () => t('Group settings', 'Ajustes del grupo');
export const joinTitle = () => t('Join a group', 'Unirme a un grupo');
export const createTitle = () => t('New group', 'Nuevo grupo');
export const goHome = () => t('Back to Home', 'Volver al inicio');

/** A payment that would settle part of a group, as a sentence. */
export function sentence(s, p) {
  const name = id => s.members.find(m => m.id === id)?.name ?? '?';
  const sum = money(p.amountMinor, p.currency ?? s.group.baseCurrency);
  const to = name(p.toMemberId);
  if (p.fromMemberId === s.me.id) return t(`You pay ${to} ${sum}`, `Pagas ${sum} a ${to}`);
  const from = name(p.fromMemberId);
  if (p.toMemberId === s.me.id) return t(`${from} pays you ${sum}`, `${from} te paga ${sum}`);
  return t(`${from} pays ${to} ${sum}`, `${from} paga ${sum} a ${to}`);
}
