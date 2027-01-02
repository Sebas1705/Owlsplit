import { initializeApp } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-app.js';
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-app-check.js';
import * as au from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-auth.js';
import * as fs from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-firestore.js';

// The worker deliberately bypasses /__/. Keep only the public SDK settings for cold offline starts.
async function hostingConfig() {
  const key = 'owlsplit.firebase.config';
  try {
    const response = await fetch('/__/firebase/init.json');
    if (!response.ok) throw new Error('Missing Firebase settings');
    const config = await response.json();
    localStorage.setItem(key, JSON.stringify(config));
    return config;
  } catch (error) {
    const cached = localStorage.getItem(key);
    if (!cached) throw error;
    return JSON.parse(cached);
  }
}

export async function initFirebase() {
  const local = ['localhost', '127.0.0.1'].includes(location.hostname);
  const config = local
    ? { projectId: 'demo-owlsplit', apiKey: 'fake-api-key', authDomain: 'localhost' }
    : await hostingConfig();
  if (location.host === 'owlsplit.web.app') config.authDomain = location.host;
  const app = initializeApp(config);
  if (!local) {
    initializeAppCheck(app, {
      provider: new ReCaptchaEnterpriseProvider('6LcWG_ItAAAAAMCfoXeiwO0E-fGzjChJ0iLWuKUl'),
      isTokenAutoRefreshEnabled: true,
    });
  }
  const auth = au.getAuth(app);
  const db = fs.initializeFirestore(app, {
    localCache: fs.persistentLocalCache({ tabManager: fs.persistentMultipleTabManager() }),
  });
  if (local) {
    // The emulator's warning banner would cover the tab bar.
    au.connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    fs.connectFirestoreEmulator(db, '127.0.0.1', 8080);
  }
  return { db, auth, fs, au };
}
