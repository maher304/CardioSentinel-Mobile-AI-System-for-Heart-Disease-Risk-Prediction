import { initializeApp } from "firebase/app";
import {
  getAuth,
  initializeAuth,
  getReactNativePersistence,
} from "firebase/auth";
import { getFirestore } from "firebase/firestore";
import AsyncStorage from "@react-native-async-storage/async-storage";

const firebaseConfig = {
  apiKey: "AIzaSyC-3BgK0_80rR7aL1l6mq3q0oX3v3KU97k",
  authDomain: "psyconnect-b02bb.firebaseapp.com",
  projectId: "psyconnect-b02bb",
  storageBucket: "psyconnect-b02bb.firebasestorage.app",
  messagingSenderId: "419047243441",
  appId: "1:419047243441:web:db19b295771b1f88452c90",
};

const app = initializeApp(firebaseConfig);

// ✅ Utiliser AsyncStorage pour que la session soit sauvegardée
export const auth = initializeAuth(app, {
  persistence: getReactNativePersistence(AsyncStorage),
});

export const db = getFirestore(app);
