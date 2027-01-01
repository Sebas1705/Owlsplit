import { initializeApp } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-app.js';
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-app-check.js';
import * as au from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-auth.js';
import * as fs from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-firestore.js';

export async function initFirebase() {
  const local = ['localhost', '127.0.0.1'].includes(location.hostname);
  const config = local
    ? { projectId: 'demo-owlsplit', apiKey: 'fake-api-key', authDomain: 'localhost' }
    : await fetch('/__/firebase/init.json').then((r) => r.json());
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
    au.connectAuthEmulator(auth, 'http://127.0.0.1:9099');
    fs.connectFirestoreEmulator(db, '127.0.0.1', 8080);
  }
  return { db, auth, fs, au };
}
