// Timed MCQ quiz (quiz.html).
// Flow: guest sign-in (Firebase anonymous auth, one attempt per browser) → name + designation →
// Start creates quiz_attempts/{quizId}_{uid} → answers save as they are picked → the quiz submits
// on the Submit button, when the timer ends, or as soon as the person leaves the page (tab or app
// switch, minimised window, reload). The Firestore rules enforce the time limit and lock answers
// once submitted. After submitting, the answer key becomes readable to this person so the page can
// show their score; the rules check the score they save against the key.
import { auth, db, errText } from "./quiz-firebase.js";
import { QUIZ, LETTERS, band, scoreOf } from "./quiz-data.js";
import { signInAnonymously } from "https://www.gstatic.com/firebasejs/13.1.0/firebase-auth.js";
import { doc, getDoc, setDoc, updateDoc, serverTimestamp } from "https://www.gstatic.com/firebasejs/13.1.0/firebase-firestore.js";

const $ = (id) => document.getElementById(id);
const TOTAL = QUIZ.questions.length;
const SCREENS = ["loading", "closed", "intro", "quiz", "submitting", "result", "error"];
const REASONS = {
  time_up: "Time ran out, so your quiz was submitted automatically.",
  left_window: "You left the quiz window, so your quiz was submitted automatically.",
  left_page: "You left or reloaded the quiz page, so your quiz was submitted automatically.",
};

let attemptRef = null;
let attempt = null;    // the attempt document as last read
let answers = {};      // { q1: "B", ... }
let current = 0;       // index of the question on screen
let deadline = 0;      // local clock, ms
let ticker = 0;
let state = "idle";    // idle | running | submitting | done
let saveTimer = 0;
let saving = Promise.resolve();
let retry = boot;

function show(name) {
  for (const s of SCREENS) $(`qz-${s}`).hidden = s !== name;
  document.body.classList.toggle("qz-running", name === "quiz");
  window.scrollTo(0, 0);
}

function fail(e, again) {
  console.error(e);
  $("qz-error-msg").textContent = errText(e);
  retry = again || boot;
  show("error");
}
$("qz-retry").addEventListener("click", () => retry());

const answeredCount = () => Object.keys(answers).length;

// ---------- start ----------
async function boot() {
  show("loading");
  try {
    await auth.authStateReady();
    const user = auth.currentUser || (await signInAnonymously(auth)).user;
    attemptRef = doc(db, "quiz_attempts", `${QUIZ.id}_${user.uid}`);
    const [testSnap, attemptSnap] = await Promise.all([
      getDoc(doc(db, "quiz_tests", QUIZ.id)),
      getDoc(attemptRef),
    ]);
    const test = testSnap.exists() ? testSnap.data() : null;

    if (attemptSnap.exists()) {
      attempt = attemptSnap.data();
      answers = { ...(attempt.answers || {}) };
      // Still in progress means the page was left or reloaded mid-quiz: that ends the attempt.
      if (attempt.status === "in_progress") return submit("left_page");
      return showResult();
    }
    if (!test || !test.open) return show("closed");

    $("qz-title").textContent = test.title || QUIZ.title;
    $("qz-count").textContent = TOTAL;
    $("qz-mins").textContent = Math.round(test.durationSec / 60);
    $("qz-form").dataset.duration = test.durationSec;
    show("intro");
    $("qz-name").focus();
  } catch (e) {
    fail(e);
  }
}

$("qz-form").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const name = $("qz-name").value.trim().replace(/\s+/g, " ");
  const designation = $("qz-role").value.trim().replace(/\s+/g, " ");
  const msg = $("qz-form-msg");
  if (name.length < 2) { msg.textContent = "Enter your name."; $("qz-name").focus(); return; }
  if (designation.length < 2) { msg.textContent = "Enter your designation."; $("qz-role").focus(); return; }
  msg.textContent = "";
  const btn = $("qz-start");
  btn.disabled = true;
  btn.textContent = "Starting…";
  const durationSec = Number($("qz-form").dataset.duration);
  try {
    await setDoc(attemptRef, {
      quizId: QUIZ.id, uid: auth.currentUser.uid, name, designation,
      status: "in_progress", startedAt: serverTimestamp(), durationSec, answers: {},
    });
    attempt = { name, designation, durationSec, status: "in_progress" };
    begin(durationSec);
  } catch (e) {
    btn.disabled = false;
    btn.textContent = "Start the quiz";
    // The rules refuse a start when the quiz has been closed or its length changed meanwhile.
    msg.textContent = e?.code?.includes("permission-denied")
      ? "The quiz couldn’t start. It may have just been closed or changed: reload the page and try again."
      : errText(e);
  }
});

// ---------- running ----------
function begin(durationSec) {
  deadline = Date.now() + durationSec * 1000;
  state = "running";
  $("qz-total").textContent = TOTAL;
  buildDots();
  render(0);
  show("quiz");
  tick();
  ticker = setInterval(tick, 250);
}

function tick() {
  const left = Math.max(0, deadline - Date.now());
  const s = Math.ceil(left / 1000);
  const el = $("qz-timer");
  el.textContent = `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
  el.classList.toggle("warn", s <= 300 && s > 60);
  el.classList.toggle("danger", s <= 60);
  if (left <= 0) submit("time_up");
}

// Leaving the page in any way ends the quiz.
function leave(reason) { if (state === "running") submit(reason); }
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") leave("left_window"); });
window.addEventListener("blur", () => leave("left_window"));
window.addEventListener("pagehide", () => leave("left_page"));

function buildDots() {
  const nav = $("qz-dots");
  nav.textContent = "";
  QUIZ.questions.forEach((_, i) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "qz-dot";
    b.textContent = i + 1;
    b.addEventListener("click", () => render(i));
    nav.append(b);
  });
}

function render(i) {
  current = i;
  const item = QUIZ.questions[i];
  const sec = QUIZ.sections.find((s) => s.id === item.s);
  const key = `q${i + 1}`;
  $("qz-meta").textContent = `Question ${i + 1} of ${TOTAL} · ${sec.title}`;
  $("qz-q-text").textContent = item.q;
  const box = $("qz-opts");
  box.textContent = "";
  item.o.forEach((text, j) => {
    const letter = LETTERS[j];
    const label = document.createElement("label");
    label.className = "qz-opt";
    const input = document.createElement("input");
    input.type = "radio";
    input.name = "opt";
    input.value = letter;
    input.checked = answers[key] === letter;
    input.addEventListener("change", () => pick(key, letter));
    const l = document.createElement("span");
    l.className = "qz-letter";
    l.textContent = letter;
    const t = document.createElement("span");
    t.className = "qz-opt-text";
    t.textContent = text;
    label.append(input, l, t);
    box.append(label);
  });
  $("qz-prev").disabled = i === 0;
  const last = i === TOTAL - 1;
  $("qz-next").hidden = last;
  $("qz-finish").hidden = !last;
  updateProgress();
}

function updateProgress() {
  const n = answeredCount();
  $("qz-answered").textContent = n;
  $("qz-track").style.width = `${(n / TOTAL) * 100}%`;
  [...$("qz-dots").children].forEach((b, i) => {
    const done = Boolean(answers[`q${i + 1}`]);
    b.classList.toggle("done", done);
    b.classList.toggle("now", i === current);
    b.setAttribute("aria-label", `Question ${i + 1}${done ? ", answered" : ""}`);
    if (i === current) b.setAttribute("aria-current", "step"); else b.removeAttribute("aria-current");
  });
}

function pick(key, letter) {
  if (state !== "running") return;
  answers[key] = letter;
  updateProgress();
  setSave("Saving…");
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveNow, 400);
}

function saveNow() {
  clearTimeout(saveTimer);
  const snapshot = { ...answers };
  saving = saving
    .then(() => updateDoc(attemptRef, { answers: snapshot, savedAt: serverTimestamp() }))
    .then(() => { if (state === "running") setSave("Saved"); })
    .catch((e) => { console.warn(e); if (state === "running") setSave("Not saved yet: check your connection"); });
  return saving;
}
function setSave(text) { $("qz-save").textContent = text; }

$("qz-prev").addEventListener("click", () => current > 0 && render(current - 1));
$("qz-next").addEventListener("click", () => current < TOTAL - 1 && render(current + 1));

// ---------- submit ----------
const dlg = $("qz-confirm");
$("qz-finish").addEventListener("click", () => {
  const left = TOTAL - answeredCount();
  $("qz-confirm-msg").textContent = left > 0
    ? `${left} question${left === 1 ? " is" : "s are"} not answered yet. You can’t change your answers after this.`
    : "All questions are answered. You can’t change your answers after this.";
  dlg.showModal();
});
$("qz-confirm-no").addEventListener("click", () => dlg.close());
$("qz-confirm-yes").addEventListener("click", () => { dlg.close(); submit("manual"); });

async function submit(reason) {
  if (state === "submitting" || state === "done") return;
  state = "submitting";
  clearInterval(ticker);
  clearTimeout(saveTimer);
  if (dlg.open) dlg.close();
  $("qz-submitting-msg").textContent = "Submitting your answers…";
  show("submitting");
  const final = { status: "submitted", submittedAt: serverTimestamp(), submitReason: reason };
  try {
    try {
      await updateDoc(attemptRef, { ...final, answers: { ...answers } });
    } catch (e) {
      // After the time limit (plus a short grace) the rules keep the answers as last saved:
      // submit without changing them.
      if (!e?.code?.includes("permission-denied")) throw e;
      await updateDoc(attemptRef, final);
    }
    state = "done";
    attempt = (await getDoc(attemptRef)).data();
    answers = { ...(attempt.answers || {}) };
    await showResult();
  } catch (e) {
    state = "running";
    fail(e, () => { state = "running"; submit(reason); });
  }
}

// ---------- result ----------
async function showResult() {
  state = "done";
  $("qz-r-name").textContent = attempt.name || "";
  $("qz-r-total").textContent = TOTAL;
  $("qz-r-answered").textContent = `${Object.keys(attempt.answers || {}).length} of ${TOTAL}`;
  const start = attempt.startedAt?.toMillis?.();
  const end = attempt.submittedAt?.toMillis?.();
  if (start && end) {
    const sec = Math.min(Math.max(0, Math.round((end - start) / 1000)), attempt.durationSec || Infinity);
    $("qz-r-time").textContent = `${Math.floor(sec / 60)} min ${sec % 60} s`;
  }
  const note = REASONS[attempt.submitReason];
  $("qz-r-reason").hidden = !note;
  $("qz-r-reason").textContent = note || "";

  let key = null;
  try {
    const k = await getDoc(doc(db, "quiz_keys", QUIZ.id));
    key = k.exists() ? k.data().answers : null;
  } catch (e) {
    console.warn(e);
  }
  $("qz-r-scored").hidden = !key;
  $("qz-r-pending").hidden = Boolean(key);
  if (key) {
    const score = scoreOf(attempt.answers, key);
    $("qz-r-score").textContent = score;
    $("qz-r-band").textContent = `${band(score, TOTAL)} · ${Math.round((score / TOTAL) * 100)}%`;
    const list = $("qz-r-sections");
    list.textContent = "";
    for (const sec of QUIZ.sections) {
      let got = 0, of = 0;
      QUIZ.questions.forEach((item, i) => {
        if (item.s !== sec.id) return;
        of++;
        const q = `q${i + 1}`;
        if (attempt.answers?.[q] && attempt.answers[q] === key[q]) got++;
      });
      const li = document.createElement("li");
      const name = document.createElement("span");
      name.textContent = sec.title;
      const val = document.createElement("b");
      val.textContent = `${got}/${of}`;
      li.append(name, val);
      list.append(li);
    }
    // Save the score on the attempt (once). The rules recompute it from the key.
    if (attempt.score === undefined) {
      updateDoc(attemptRef, { score, total: TOTAL }).catch((e) => console.warn("score not saved", e));
    }
  }
  show("result");
}

boot();
