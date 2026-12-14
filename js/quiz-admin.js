// Quiz scores page (quiz-admin.html): Google sign-in, then only accounts listed in
// quiz_admins/{email} (added in the Firebase console) get past the Firestore rules.
// Scores here are always recomputed from each attempt's answers and the answer key.
import { auth, db, errText, usingEmulators } from "./quiz-firebase.js";
import { QUIZ, LETTERS, band, scoreOf } from "./quiz-data.js";
import {
  GoogleAuthProvider, signInWithPopup, onAuthStateChanged, signOut,
} from "https://www.gstatic.com/firebasejs/13.1.0/firebase-auth.js";
import {
  doc, getDoc, setDoc, deleteDoc, collection, query, where, onSnapshot, serverTimestamp,
} from "https://www.gstatic.com/firebasejs/13.1.0/firebase-firestore.js";

const $ = (id) => document.getElementById(id);
const TOTAL = QUIZ.questions.length;
const SCREENS = ["loading", "signin", "denied", "dash", "error"];
const REASON = { manual: "Submitted", time_up: "Time ran out", left_window: "Left the window", left_page: "Left the page" };
const google = new GoogleAuthProvider();
google.setCustomParameters({ prompt: "select_account" });

let key = null;          // { q1: "B", ... } or null
let rows = [];           // attempts: { id, ...data }
let unsub = null;
let refresher = 0;

function show(name) { for (const s of SCREENS) $(`qa-${s}`).hidden = s !== name; }
function fail(e) { console.error(e); $("qa-error-msg").textContent = errText(e); show("error"); }

// ---------- sign-in ----------
$("qa-google").addEventListener("click", async () => {
  $("qa-signin-msg").textContent = "";
  try {
    await signInWithPopup(auth, google);
  } catch (e) {
    if (e?.code !== "auth/popup-closed-by-user") $("qa-signin-msg").textContent = errText(e);
  }
});
$("qa-signout").addEventListener("click", () => signOut(auth));

onAuthStateChanged(auth, async (user) => {
  if (unsub) { unsub(); unsub = null; }
  clearInterval(refresher);
  const who = $("qa-who");
  // A guest session left over from taking the quiz in this browser doesn't count.
  if (!user || user.isAnonymous) { who.hidden = true; show("signin"); return; }
  who.hidden = false;
  $("qa-email").textContent = user.email || "";
  show("loading");
  try {
    const k = await getDoc(doc(db, "quiz_keys", QUIZ.id));
    key = k.exists() ? k.data().answers : null;
  } catch (e) {
    if (e?.code?.includes("permission-denied")) {
      $("qa-denied-email").textContent = user.email || "This account";
      show("denied");
      return;
    }
    return fail(e);
  }
  try {
    await loadSettings();
  } catch (e) {
    return fail(e);
  }
  fillKey();
  const link = `${location.origin}/quiz${location.hostname === "localhost" || location.hostname === "127.0.0.1" ? ".html" : ""}${usingEmulators ? "?emu" : ""}`;
  $("qa-link").value = link;
  show("dash");
  unsub = onSnapshot(
    query(collection(db, "quiz_attempts"), where("quizId", "==", QUIZ.id)),
    (snap) => { rows = snap.docs.map((d) => ({ id: d.id, ...d.data() })); renderRows(); },
    (e) => fail(e),
  );
  refresher = setInterval(renderRows, 15000); // keeps "min left" fresh for attempts in progress
});

// ---------- settings ----------
async function loadSettings() {
  const snap = await getDoc(doc(db, "quiz_tests", QUIZ.id));
  const t = snap.exists() ? snap.data() : { title: QUIZ.title, durationSec: 1800, open: false };
  $("qa-title").textContent = t.title;
  $("qa-s-title").value = t.title;
  $("qa-s-mins").value = Math.round(t.durationSec / 60);
  $("qa-s-open").checked = Boolean(t.open);
  if (!snap.exists()) $("qa-s-msg").textContent = "Not saved yet: participants can’t start until you save with “Open” ticked.";
}

$("qa-settings").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const msg = $("qa-s-msg");
  const title = $("qa-s-title").value.trim();
  const mins = Number($("qa-s-mins").value);
  if (!title) { msg.className = "qz-msg"; msg.textContent = "Enter a title."; return; }
  if (!Number.isInteger(mins) || mins < 1 || mins > 180) { msg.className = "qz-msg"; msg.textContent = "Time limit must be 1 to 180 minutes."; return; }
  const open = $("qa-s-open").checked;
  try {
    await setDoc(doc(db, "quiz_tests", QUIZ.id), {
      title, durationSec: mins * 60, questionCount: TOTAL, open, updatedAt: serverTimestamp(),
    });
    $("qa-title").textContent = title;
    msg.className = "qz-msg ok";
    msg.textContent = open ? "Saved. The quiz is open." : "Saved. The quiz is closed: nobody new can start.";
  } catch (e) {
    msg.className = "qz-msg";
    msg.textContent = errText(e);
  }
});

// ---------- answer key ----------
function fillKey() {
  const msg = $("qa-key-msg");
  if (key) {
    $("qa-key").value = Array.from({ length: TOTAL }, (_, i) => key[`q${i + 1}`] || "?").join("");
    msg.className = "qz-msg ok";
    msg.textContent = "Answer key saved. Participants see their score after submitting.";
  } else {
    msg.className = "qz-msg";
    msg.textContent = "No answer key yet: participants won’t see a score until you add one.";
  }
}

$("qa-keyform").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const msg = $("qa-key-msg");
  const letters = $("qa-key").value.toUpperCase().replace(/[^A-Z]/g, "");
  if (letters.length !== TOTAL || [...letters].some((c) => !LETTERS.includes(c))) {
    msg.className = "qz-msg";
    msg.textContent = `Enter exactly ${TOTAL} letters, each A, B, C or D (you have ${letters.length}).`;
    return;
  }
  const answers = Object.fromEntries([...letters].map((c, i) => [`q${i + 1}`, c]));
  try {
    await setDoc(doc(db, "quiz_keys", QUIZ.id), { answers, updatedAt: serverTimestamp() });
    key = answers;
    fillKey();
    renderRows();
  } catch (e) {
    msg.className = "qz-msg";
    msg.textContent = errText(e);
  }
});

// ---------- scores ----------
const ms = (t) => t?.toMillis?.() ?? null;
function takenSec(a) {
  const s = ms(a.startedAt), e = ms(a.submittedAt);
  if (!s || !e) return null;
  return Math.min(Math.max(0, Math.round((e - s) / 1000)), a.durationSec || Infinity);
}
const fmtSec = (s) => (s == null ? "–" : `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, "0")}s`);
const fmtWhen = (t) => (ms(t) ? new Date(ms(t)).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "–");
const scoreFor = (a) => (key && a.status === "submitted" ? scoreOf(a.answers, key) : null);

function sorted() {
  return [...rows].sort((a, b) => {
    const sa = scoreFor(a), sb = scoreFor(b);
    if ((a.status === "submitted") !== (b.status === "submitted")) return a.status === "submitted" ? -1 : 1;
    if (sa !== sb) return (sb ?? -1) - (sa ?? -1);
    return (takenSec(a) ?? 1e9) - (takenSec(b) ?? 1e9);
  });
}

function cell(text, cls) {
  const td = document.createElement("td");
  if (cls) td.className = cls;
  if (text != null) td.textContent = text;
  return td;
}
function pill(text, cls) {
  const s = document.createElement("span");
  s.className = `qz-pill ${cls || ""}`;
  s.textContent = text;
  return s;
}

function renderRows() {
  const body = $("qa-rows");
  body.textContent = "";
  const list = sorted();
  $("qa-empty").hidden = list.length > 0;
  const done = list.filter((a) => a.status === "submitted");
  const scores = done.map(scoreFor).filter((s) => s != null);
  $("qa-k-done").textContent = done.length;
  $("qa-k-live").textContent = list.length - done.length;
  $("qa-k-avg").textContent = scores.length ? (scores.reduce((x, y) => x + y, 0) / scores.length).toFixed(1) : "–";
  $("qa-k-top").textContent = scores.length ? Math.max(...scores) : "–";

  let rank = 0;
  for (const a of list) {
    const tr = document.createElement("tr");
    const score = scoreFor(a);
    tr.append(cell(a.status === "submitted" ? String(++rank) : "", "num"));

    const who = cell();
    const b = document.createElement("b");
    b.textContent = a.name || "–";
    const small = document.createElement("small");
    small.textContent = a.designation || "";
    who.append(b, small);
    tr.append(who);

    const sc = cell(null, "num");
    if (score != null) {
      const sb = document.createElement("b");
      sb.textContent = `${score}/${TOTAL}`;
      const sm = document.createElement("small");
      sm.textContent = `${Math.round((score / TOTAL) * 100)}% · ${band(score, TOTAL)}`;
      sc.append(sb, sm);
    } else {
      sc.textContent = a.status === "submitted" ? "No key yet" : "–";
    }
    tr.append(sc);

    const st = cell();
    if (a.status === "submitted") {
      st.append(pill(REASON[a.submitReason] || "Submitted", a.submitReason === "manual" ? "" : "auto"));
    } else {
      const s = ms(a.startedAt);
      const left = s ? Math.max(0, Math.ceil((s + a.durationSec * 1000 - Date.now()) / 60000)) : null;
      st.append(pill(left ? `In progress · ${left} min left` : "In progress", "live"));
    }
    tr.append(st);

    tr.append(cell(a.status === "submitted" ? fmtSec(takenSec(a)) : "–", "num"));
    tr.append(cell(fmtWhen(a.startedAt), "num"));

    const act = cell();
    const del = document.createElement("button");
    del.type = "button";
    del.className = "qz-del";
    del.textContent = "Delete";
    del.setAttribute("aria-label", `Delete the attempt by ${a.name || "this participant"}`);
    del.addEventListener("click", () => askDelete(a));
    act.append(del);
    tr.append(act);
    body.append(tr);
  }
}

// ---------- delete (lets that browser take the quiz again) ----------
const dlg = $("qa-confirm");
let pending = null;
function askDelete(a) {
  pending = a;
  $("qa-confirm-msg").textContent = `This removes ${a.name || "this participant"}’s answers and score for good, and lets them take the quiz again in the same browser.`;
  dlg.showModal();
}
$("qa-confirm-no").addEventListener("click", () => dlg.close());
$("qa-confirm-yes").addEventListener("click", async () => {
  dlg.close();
  if (!pending) return;
  try { await deleteDoc(doc(db, "quiz_attempts", pending.id)); } catch (e) { fail(e); }
  pending = null;
});

// ---------- copy link, CSV ----------
$("qa-copy").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText($("qa-link").value);
    $("qa-copy").textContent = "Copied";
  } catch {
    $("qa-link").select();
    $("qa-copy").textContent = "Press Ctrl+C";
  }
  setTimeout(() => ($("qa-copy").textContent = "Copy link"), 1600);
});

$("qa-csv").addEventListener("click", () => {
  const esc = (v) => {
    const s = v == null ? "" : String(v);
    return /[",\n]/.test(s) || /^[=+\-@]/.test(s) ? `"${s.replace(/^([=+\-@])/, "'$1").replace(/"/g, '""')}"` : s;
  };
  const qs = Array.from({ length: TOTAL }, (_, i) => `q${i + 1}`);
  const head = ["name", "designation", "status", "score", "total", "percent", "how_it_ended", "time_taken_sec", "started_at", "submitted_at", ...qs];
  const lines = [head.join(",")];
  for (const a of sorted()) {
    const score = scoreFor(a);
    lines.push([
      a.name, a.designation, a.status, score ?? "", TOTAL, score == null ? "" : Math.round((score / TOTAL) * 100),
      a.status === "submitted" ? REASON[a.submitReason] || a.submitReason : "",
      takenSec(a) ?? "", ms(a.startedAt) ? new Date(ms(a.startedAt)).toISOString() : "",
      ms(a.submittedAt) ? new Date(ms(a.submittedAt)).toISOString() : "",
      ...qs.map((q) => a.answers?.[q] || ""),
    ].map(esc).join(","));
  }
  const blob = new Blob([lines.join("\n")], { type: "text/csv" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${QUIZ.id}-scores.csv`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
