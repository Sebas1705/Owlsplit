import { t, lang, nameLabel, save, warning, linkGoogle, google, installTitle } from '../i18n.js';
import { standalone, mobileApple } from '../auth.js';
import { h, card, action, field, required, currencies, form, button, link, hint, panes } from './common.js';

export function languages(s) {
  return button(lang === 'es' ? 'English' : 'Español', s.toggleLanguage, 'quiet');
}

export function install(s) {
  const apple = mobileApple
    ? t('In Safari, tap Share, then Add to Home Screen and Add.', 'En Safari, toca Compartir, Añadir a la pantalla de inicio y Añadir.')
    : t('In Safari on Mac, choose File → Add to Dock.', 'En Safari en el Mac, elige Archivo → Añadir al Dock.');
  const other = mobileApple
    ? t('On Mac, choose File → Add to Dock in Safari.', 'En el Mac, elige Archivo → Añadir al Dock en Safari.')
    : t('On iPhone or iPad, open Safari, tap Share, then Add to Home Screen.', 'En iPhone o iPad abre Safari, toca Compartir y luego Añadir a la pantalla de inicio.');
  return card(h('img', { src: '/icons/icon-192.png', width: 72, height: 72, alt: '' }),
    h('strong', {}, s.user?.isAnonymous
      ? t('Link Google first. The installed app may have separate storage from Safari.',
        'Vincula Google primero. La app instalada puede tener un almacenamiento distinto al de Safari.')
      : t('Install Owlsplit and use it like any other app.', 'Instala Owlsplit y úsala como cualquier otra app.')),
    s.user?.isAnonymous && action(s, linkGoogle(), s.google, 'primary'),
    s.prompt && button(t('Install app', 'Instalar app'), s.install, 'primary'),
    h('ol', {}, h('li', {}, apple), h('li', {}, t('Open the installed app and sign in there with Google.',
      'Abre la app instalada e inicia sesión allí con Google.'))),
    hint(other), button(t('Continue in the browser', 'Continuar en el navegador'), s.dismissInstall), languages(s));
}

export function welcome(s) {
  const name = required('', 40);
  return card(h('img', { src: '/icons/icon-192.png', width: 80, height: 80, alt: '' }),
    h('p', {}, t('Sign in to see your existing groups on this device.', 'Inicia sesión para ver tus grupos en este dispositivo.')),
    action(s, google(), s.google, 'primary'),
    h('details', {}, h('summary', {}, t('Start with just a name', 'Empezar solo con un nombre')),
      hint(warning()), form(s, 'start', t('Continue', 'Continuar'), async () => {
        await s.account.anonymous();
        await s.saveProfile({ name: name.value.trim(), currency: 'EUR' });
      }, field(nameLabel(), name))),
    !standalone() && link(installTitle(), '#/install'), languages(s));
}

export function profile(s) {
  const name = required(s.profile.displayName, 40);
  const currency = currencies(s.profile.preferredCurrency);
  return panes(card(form(s, 'profile', save(), () => s.saveProfile({
    name: name.value.trim(), currency: currency.value,
  }), field(nameLabel(), name), field(t('Preferred currency', 'Divisa preferida'), currency)),
  languages(s)),
  card(s.user.isAnonymous ? [hint(warning()), action(s, linkGoogle(), s.google, 'primary')]
    : [h('strong', {}, s.user.email || 'Google'), action(s, t('Sign out', 'Cerrar sesión'), s.account.signOut)],
  !standalone() && link(installTitle(), '#/install'),
  link(t('Privacy', 'Privacidad'), '/privacy'), link(t('Delete account', 'Eliminar cuenta'), '/delete-account', 'danger')));
}

export function hintCard(s) {
  return card(link(installTitle(), '#/install', 'primary'),
    hint(s.user.isAnonymous
      ? t('Link Google first, then sign in inside the installed app.', 'Vincula Google primero e inicia sesión dentro de la app instalada.')
      : t('Then sign in inside the installed app with the same Google account.', 'Luego inicia sesión dentro de la app instalada con la misma cuenta de Google.')),
    button(t('Dismiss', 'Descartar'), s.dismissInstall));
}
