// App tester sign-up (tester.html). Each sign-up is one app_testers/{email} document.
// The Firestore rules let anyone add themselves once; nobody can read, change or delete
// entries from the web. See the list in the Firebase console.
import { db } from "./quiz-firebase.js";
import { doc, setDoc, serverTimestamp } from "https://www.gstatic.com/firebasejs/13.1.0/firebase-firestore.js";

const $ = (id) => document.getElementById(id);
const EMAIL = /^[a-z0-9._%+-]+@[a-z0-9-]+([.][a-z0-9-]+)*[.][a-z]{2,}$/;

// "+<country code><number>". Without a country code, a 10-digit Indian mobile is assumed.
function cleanMobile(raw) {
  let s = raw.replace(/[\s().-]/g, "");
  if (s.startsWith("00")) s = "+" + s.slice(2);
  if (s.startsWith("+91")) s = s.slice(3);
  else if (s.startsWith("+")) return /^\+[1-9]\d{7,14}$/.test(s) ? s : "";
  else if (/^91\d{10}$/.test(s)) s = s.slice(2);
  else s = s.replace(/^0/, "");
  return /^[6-9]\d{9}$/.test(s) ? "+91" + s : "";
}

$("ts-form").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const name = $("ts-name").value.trim().replace(/\s+/g, " ");
  const email = $("ts-email").value.trim().toLowerCase();
  const mobile = cleanMobile($("ts-mobile").value);
  const stop = (text, el) => { $("ts-msg").textContent = text; el?.focus(); };
  if (name.length < 2) return stop("Please enter your name.", $("ts-name"));
  if (!EMAIL.test(email)) return stop("Please enter a valid email ID.", $("ts-email"));
  if (!mobile) return stop("Please enter a valid WhatsApp mobile number.", $("ts-mobile"));
  if (!$("ts-ok").checked) return stop("Please tick the box to continue.", $("ts-ok"));
  if (!navigator.onLine) return stop("You seem to be offline. Check your connection and try again.");

  stop("");
  $("ts-send").disabled = true;
  $("ts-send").textContent = "Saving…";
  try {
    await setDoc(doc(db, "app_testers", email), { name, email, mobile, agreed: true, createdAt: serverTimestamp() });
    $("ts-who").textContent = email;
    $("ts-join").hidden = true;
    $("ts-done").hidden = false;
    $("ts-done").focus();
  } catch (e) {
    console.error(e);
    // Entries can't be read or overwritten, so a repeat sign-up is refused as permission-denied.
    stop(e?.code === "permission-denied"
      ? "We couldn’t add this email. It may already be registered. If you haven’t signed up before, please email us."
      : "Something went wrong. Please try again.");
    $("ts-send").disabled = false;
    $("ts-send").textContent = "Join as a tester";
  }
});
