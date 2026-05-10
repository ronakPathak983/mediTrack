import { initializeApp } from "https://www.gstatic.com/firebasejs/10.7.0/firebase-app.js";
import {
  getAuth,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithPopup,
  GoogleAuthProvider,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.7.0/firebase-auth.js";
import {
  getFirestore,
  collection, addDoc, getDocs, doc,
  updateDoc, deleteDoc, onSnapshot,
  query, orderBy, where, serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.7.0/firebase-firestore.js";

// =====================================================
// FIREBASE CONFIGURATION
// =====================================================
// NOTE: Firebase Web SDK config is public and safe to include in frontend code.
// For production, use environment variables on your hosting platform (Vercel/Netlify/Firebase Hosting).
const firebaseConfig = {
  apiKey: "AIzaSyAlS1QqQnUSSVUqKnYD0myDJhV-IJBM19Y",
  authDomain: "meditrack-8757.firebaseapp.com",
  projectId: "meditrack-8757",
  storageBucket: "meditrack-8757.appspot.com",
  messagingSenderId: "111329870568",
  appId: "1:111329870568:web:81afde4a5de423bd65ff5d"
};

// =====================================================
// INITIALIZE FIREBASE
// =====================================================
let app, auth, db, googleProvider;

try {
  app = initializeApp(firebaseConfig);
  auth = getAuth(app);
  db = getFirestore(app);
  googleProvider = new GoogleAuthProvider();

  // Configure Google Sign-In
  googleProvider.setCustomParameters({
    prompt: 'select_account'
  });

  console.log('Firebase initialized successfully');
} catch (error) {
  console.error('Firebase initialization failed:', error);
  // Graceful degradation - app will show error to user
}

// =====================================================
// EXPORT FIREBASE FUNCTIONS TO WINDOW
// =====================================================
window.firebaseAuth = auth;
window.firebaseDb = db;
window.firebaseFunctions = {
  // Auth functions
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithPopup,
  GoogleAuthProvider: () => googleProvider,
  signOut,
  onAuthStateChanged,

  // Firestore functions
  collection, addDoc, getDocs, doc,
  updateDoc, deleteDoc, onSnapshot,
  query, orderBy, where, serverTimestamp
};

// =====================================================
// AUTHENTICATION STATE MANAGEMENT
// =====================================================
window.currentUser = null;
window.firebaseAuthReady = false;

// Race condition fix: Queue auth events until app.js registers handlers
let _pendingAuthEvent = undefined; // undefined = not fired, null = logged out, user = logged in

Object.defineProperties(window, {
  onUserLoggedIn: {
    configurable: true,
    set(fn) {
      Object.defineProperty(window, 'onUserLoggedIn', {
        configurable: true, writable: true, value: fn
      });
      // Replay if auth already resolved
      if (_pendingAuthEvent !== undefined && _pendingAuthEvent !== null) {
        try {
          fn(_pendingAuthEvent);
        } catch (error) {
          console.error('Error in onUserLoggedIn callback:', error);
        }
      }
    }
  },
  onUserLoggedOut: {
    configurable: true,
    set(fn) {
      Object.defineProperty(window, 'onUserLoggedOut', {
        configurable: true, writable: true, value: fn
      });
      // Replay if auth already resolved to logged out
      if (_pendingAuthEvent === null) {
        try {
          fn();
        } catch (error) {
          console.error('Error in onUserLoggedOut callback:', error);
        }
      }
    }
  }
});

// =====================================================
// AUTH STATE LISTENER
// =====================================================
if (auth) {
  onAuthStateChanged(auth, (user) => {
    try {
      window.currentUser = user || null;
      window.firebaseAuthReady = true;
      _pendingAuthEvent = user || null;

      if (user) {
        console.log('User signed in:', user.email);
        window.onUserLoggedIn?.(user);
      } else {
        console.log('User signed out');
        window.onUserLoggedOut?.();
      }
    } catch (error) {
      console.error('Error in auth state change:', error);
    }
  });
} else {
  console.error('Firebase Auth not initialized');
  window.firebaseAuthReady = true;
  _pendingAuthEvent = null;
}