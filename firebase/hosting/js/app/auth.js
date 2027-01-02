const ios = /iPhone|iPad|iPod/.test(navigator.userAgent)
  || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const standalone = () => navigator.standalone || matchMedia('(display-mode: standalone)').matches;
export const safari = /Safari/.test(navigator.userAgent) && !/Chrome|CriOS|FxiOS|Edg|OPR|Android/.test(navigator.userAgent)
  && (ios || /Mac/.test(navigator.platform));
export const mobileApple = ios;

export function account({ auth, db, au, fs }, store) {
  async function recover(error) {
    if (error.code !== 'auth/credential-already-in-use') throw error;
    const credential = au.GoogleAuthProvider.credentialFromError(error);
    if (!credential) throw error;
    return store.switchAccount(credential);
  }

  async function restore() {
    await auth.authStateReady();
    if (navigator.onLine) {
      try {
        await au.getRedirectResult(auth);
      } catch (error) {
        return recover(error);
      }
      if (auth.currentUser) return store.switchAccount();
    }
  }

  async function google() {
    const provider = new au.GoogleAuthProvider();
    const user = auth.currentUser;
    const redirect = () => user?.isAnonymous
      ? au.linkWithRedirect(user, provider) : au.signInWithRedirect(auth, provider);
    if (ios && standalone()) return redirect();
    try {
      if (user?.isAnonymous) await au.linkWithPopup(user, provider);
      else await au.signInWithPopup(auth, provider);
    } catch (error) {
      if (['auth/popup-blocked', 'auth/operation-not-supported-in-this-environment',
        'auth/web-storage-unsupported'].includes(error.code)) return redirect();
      return recover(error);
    }
  }

  async function signOut() {
    if (!auth.currentUser?.providerData.some((p) => p.providerId === 'google.com')) return;
    await fs.waitForPendingWrites(db);
    await au.signOut(auth);
    await fs.terminate(db);
    await fs.clearIndexedDbPersistence(db);
    location.replace('/app');
  }

  return { google, restore, signOut, anonymous: () => au.signInAnonymously(auth) };
}
