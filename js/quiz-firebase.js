// Firebase for the quiz pages (quiz.html, quiz-admin.html). Same project as the Bigg Boss poll.
// Collections (rules in firebase/firestore.rules):
//   quiz_tests/{quizId}             title, durationSec, questionCount, open       public read, admin write
//   quiz_keys/{quizId}              answers { q1: "B", ... }                       admin; a participant only after submitting
//   quiz_attempts/{quizId}_{uid}    one participant's attempt                      its owner and admins
//   quiz_admins/{email}             who may open quiz-admin.html                   added in the Firebase console
import { initializeApp } from "https://www.gstatic.com/firebasejs/13.1.0/firebase-app.js";
import { getAuth, connectAuthEmulator } from "https://www.gstatic.com/firebasejs/13.1.0/firebase-auth.js";
import { getFirestore, connectFirestoreEmulator } from "https://www.gstatic.com/firebasejs/13.1.0/firebase-firestore.js";

// Firebase web config is public by design; access is controlled by the Firestore rules.
const app = initializeApp({
  apiKey: "AIzaSyAPRGucmvVxzrLrdkGcbG5XM-OnkmyAXnQ",
  authDomain: "abc-funland-ads-mob.firebaseapp.com",
  projectId: "abc-funland-ads-mob",
  storageBucket: "abc-funland-ads-mob.firebasestorage.app",
  messagingSenderId: "424748834710",
  appId: "1:424748834710:web:180ff003ac3256ef7dc7b7",
});
export const auth = getAuth(app);
export const db = getFirestore(app);

// Local testing only: open the page on localhost with ?emu to use the Firebase emulators
// (firebase emulators:start --only firestore,auth from the firebase/ folder).
const local = ["localhost", "127.0.0.1"].includes(location.hostname);
export const usingEmulators = local && new URLSearchParams(location.search).has("emu");
if (usingEmulators) {
  connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
  connectFirestoreEmulator(db, "127.0.0.1", 8085);
}

export function errText(e) {
  const code = e?.code || "";
  if (code.includes("permission-denied")) return "Permission denied by the server.";
  if (code.includes("unavailable") || !navigator.onLine) return "You seem to be offline. Check your connection and try again.";
  if (code.includes("operation-not-allowed") || code.includes("admin-restricted-operation")) return "Guest sign-in is turned off for this site.";
  return e?.message || "Unknown error.";
}
