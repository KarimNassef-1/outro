import { initializeApp } from 'firebase/app'
import { getAuth, signInWithEmailAndPassword, signOut, onAuthStateChanged } from 'firebase/auth'
import { getIdTokenResult } from 'firebase/auth'
import { getFunctions, httpsCallable } from 'firebase/functions'
import { getFirestore } from 'firebase/firestore'
import { getStorage } from 'firebase/storage'
import { initializeAppCheck, ReCaptchaV3Provider } from 'firebase/app-check'

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || 'AIzaSyCrjwqWHsJu9g5WLp0W5xTh9-ad3QGryA4',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || 'outro-aa2bf.firebaseapp.com',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || 'outro-aa2bf',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || 'outro-aa2bf.firebasestorage.app',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '477253709359',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || '1:477253709359:web:22ec16ecc7c633122d60da',
}

export const firebaseConfigured = Object.values(firebaseConfig).every(
  value => typeof value === 'string' && value.length > 0,
)
const adminEmails = new Set([
  'thefightholic111@gmail.com',
  'moza@outro.com',
  'hamoudy@outro.com',
])
export const isAdminEmail = (email: string | null | undefined) =>
  email != null && adminEmails.has(email.toLowerCase())
export const app = firebaseConfigured ? initializeApp(firebaseConfig) : null
export const auth = app ? getAuth(app) : null
export const db = app ? getFirestore(app) : null
export const storage = app ? getStorage(app) : null
export const functions = app ? getFunctions(app, 'us-central1') : null
export { httpsCallable, signInWithEmailAndPassword, signOut, onAuthStateChanged, getIdTokenResult }

if (app && import.meta.env.VITE_RECAPTCHA_SITE_KEY) {
  initializeAppCheck(app, {
    provider: new ReCaptchaV3Provider(import.meta.env.VITE_RECAPTCHA_SITE_KEY),
    isTokenAutoRefreshEnabled: true,
  })
}
