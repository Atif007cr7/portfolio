// Bigg Boss 20 fan vote: live leaderboard + a vote balance per email.
// Data lives in Cloud Firestore (Firebase project "abc-funland-ads-mob"):
//   bb20_contestants/{id}  name, votes, lastVoteId          (public, read by the leaderboard)
//   bb20_voters/{email}    votesLeft, freeAt, spinAt, ...    (one fan's balance; also the email lead list)
//   bb20_votes/{voteId}    email, contestantId, count, at    (private log of every vote)
// Votes come from a free vote every 6 hours, a spin every 6 hours (0/1/2/10) and one-time
// Instagram and YouTube bonuses (10 each). The rules in firebase/firestore.rules check every
// write, so the limits hold even if someone skips this page and writes to Firestore directly.
import { initializeApp } from "https://www.gstatic.com/firebasejs/13.1.0/firebase-app.js";
import {
  getFirestore, collection, doc, onSnapshot, writeBatch, serverTimestamp, increment, getDoc, setDoc, updateDoc,
} from "https://www.gstatic.com/firebasejs/13.1.0/firebase-firestore.js";

// Firebase web config is public by design; access is controlled by the Firestore rules.
const app = initializeApp({
  apiKey: "AIzaSyAPRGucmvVxzrLrdkGcbG5XM-OnkmyAXnQ",
  authDomain: "abc-funland-ads-mob.firebaseapp.com",
  projectId: "abc-funland-ads-mob",
  storageBucket: "abc-funland-ads-mob.firebasestorage.app",
  messagingSenderId: "424748834710",
  appId: "1:424748834710:web:180ff003ac3256ef7dc7b7",
});
const db = getFirestore(app);

const COOLDOWN_MS = 6 * 60 * 60 * 1000; // free vote and spin, each once per 6 hours
const BONUS = 10;                    // Instagram / YouTube, once each
const fmt = new Intl.NumberFormat("en-IN");
const $ = (id) => document.getElementById(id);

// ---------- contestants (from the cards in the HTML) ----------
const people = [...document.querySelectorAll(".bb-card")].map((el) => ({
  id: el.dataset.id,
  name: el.dataset.name,
  role: el.dataset.role,
  photo: el.dataset.photo || "",
  pos: el.dataset.pos || "",
  initials: el.dataset.initials || "",
  colors: el.querySelector(".bb-photo-none")?.getAttribute("style") || "",
  el,
}));
const byId = Object.fromEntries(people.map((p) => [p.id, p]));
const votes = {};

function avatar(p) {
  const span = document.createElement("span");
  span.className = "bb-ava";
  if (p.photo) {
    const img = document.createElement("img");
    img.src = p.photo; img.alt = ""; img.loading = "lazy";
    if (p.pos) img.style.objectPosition = p.pos;
    span.append(img);
  } else {
    span.setAttribute("style", p.colors);
    const t = document.createElement("span");
    t.textContent = p.initials;
    span.append(t);
  }
  return span;
}

// ---------- leaderboard ----------
const board = $("bb-board");
const rows = {};
// Skeleton rows ship in the HTML so the note below doesn't shift when the module loads; add them only if missing.
for (let i = board.children.length; i < people.length; i++) {
  const li = document.createElement("li");
  li.className = "bb-row skeleton";
  li.setAttribute("aria-hidden", "true");
  board.append(li);
}

function buildRow(p) {
  const li = document.createElement("li");
  li.className = "bb-row";
  li.dataset.id = p.id;
  li.innerHTML = `<span class="bb-rank"></span><span class="bb-who"><b></b><small></small></span><span class="bb-bar" aria-hidden="true"><i></i></span><span class="bb-num"><b></b><small></small></span>`;
  li.querySelector(".bb-rank").after(avatar(p));
  li.querySelector(".bb-who b").textContent = p.name;
  li.querySelector(".bb-who small").textContent = p.role;
  return li;
}

let firstRender = true;
function render() {
  const total = people.reduce((s, p) => s + (votes[p.id] || 0), 0);
  const ranked = [...people].sort((a, b) => (votes[b.id] || 0) - (votes[a.id] || 0) || a.name.localeCompare(b.name));
  const max = Math.max(1, ...ranked.map((p) => votes[p.id] || 0));

  // FLIP: remember where rows were, reorder, then animate from old to new position.
  const before = {};
  for (const [id, li] of Object.entries(rows)) before[id] = li.getBoundingClientRect().top;
  if (firstRender) board.replaceChildren();

  ranked.forEach((p, i) => {
    const n = votes[p.id] || 0;
    const li = rows[p.id] || (rows[p.id] = buildRow(p));
    const prev = Number(li.dataset.votes ?? n);
    li.dataset.votes = n;
    li.classList.toggle("lead", i === 0 && n > 0);
    li.querySelector(".bb-rank").textContent = i + 1;
    li.querySelector(".bb-who b").innerHTML = "";
    li.querySelector(".bb-who b").append(p.name, ...(i === 0 && n > 0 ? [Object.assign(document.createElement("span"), { className: "bb-crown", textContent: "👑" })] : []));
    li.querySelector(".bb-bar i").style.width = `${(n / max) * 100}%`;
    li.querySelector(".bb-num b").textContent = fmt.format(n);
    li.querySelector(".bb-num small").textContent = total ? `${((n / total) * 100).toFixed(1)}%` : "0%";
    li.setAttribute("aria-label", `Rank ${i + 1}: ${p.name}, ${fmt.format(n)} votes`);
    if (n > prev) { li.classList.remove("bump"); void li.offsetWidth; li.classList.add("bump"); }
    board.append(li);

    // card
    const card = p.el;
    card.querySelector("[data-votes]").textContent = fmt.format(n);
    const chip = card.querySelector(".bb-rank-chip");
    chip.hidden = total === 0;
    chip.textContent = `#${i + 1}`;
    chip.classList.toggle("top", i === 0);
  });

  if (!firstRender && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    for (const [id, li] of Object.entries(rows)) {
      const dy = (before[id] ?? 0) - li.getBoundingClientRect().top;
      if (dy) li.animate([{ transform: `translateY(${dy}px)` }, { transform: "none" }], { duration: 600, easing: "cubic-bezier(.16,1,.3,1)" });
    }
  }
  firstRender = false;
  $("bb-live-text").textContent = `Live · ${fmt.format(total)} vote${total === 1 ? "" : "s"}`;
}

const live = $("bb-live");
onSnapshot(collection(db, "bb20_contestants"), (snap) => {
  snap.forEach((d) => { if (byId[d.id]) votes[d.id] = d.data().votes || 0; });
  live.classList.add("on"); live.classList.remove("err");
  render();
  for (const b of document.querySelectorAll(".bb-vote-btn")) b.disabled = false;
}, (err) => {
  console.error(err);
  live.classList.remove("on"); live.classList.add("err");
  $("bb-live-text").textContent = "Couldn't load votes. Refresh to retry.";
});

// ---------- helpers ----------
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } },
  del(k) { try { localStorage.removeItem(k); } catch { /* private mode */ } },
};
const fmtWait = (ms) => {
  const m = Math.max(1, Math.ceil(ms / 60000)), h = Math.floor(m / 60);
  return h ? `${h}h ${m % 60}m` : `${m}m`;
};
const plural = (n, word = "vote") => `${fmt.format(n)} ${word}${n === 1 ? "" : "s"}`;
const ms = (t) => (t && typeof t.toMillis === "function" ? t.toMillis() : 0);
const reduceMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
// What to tell a fan with no votes left: when the next free vote comes, and whether the wheel is ready.
function moreVotesHint() {
  const now = Date.now();
  const freeIn = ms(voter?.freeAt) + COOLDOWN_MS - now;
  const canSpin = !voter?.spinAt || ms(voter.spinAt) + COOLDOWN_MS <= now;
  const social = voter && (!voter.instagram || !voter.youtube);
  const ways = [canSpin && "spin the wheel", social && "follow along on Instagram and YouTube"].filter(Boolean);
  return `Your next free vote comes in ${fmtWait(Math.max(freeIn, 60000))}.${ways.length ? ` Or ${ways.join(" or ")} for more.` : ""}`;
}
function say(el, text, kind = "") { el.textContent = text; el.className = `bb-msg ${kind}`; }

// Same pattern as the Firestore rules: lowercase, no spaces, at most 100 characters.
const normaliseEmail = (raw) => String(raw).trim().toLowerCase();
const validEmail = (e) => e.length <= 100 && /^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(e);

// ---------- wallet: who is voting and how many votes they have ----------
const joinForm = $("bb-join");
const emailInput = $("bb-email");
const optIn = $("bb-optin");
const joinBtn = $("bb-join-btn");
const joinMsg = $("bb-join-msg");
const purse = $("bb-purse");
const purseMsg = $("bb-purse-msg");

let email = null;         // signed-in email (lowercased), also the voter document id
let voter = null;         // latest bb20_voters/{email} data
let unwatch = null;
let pendingVote = null;   // contestant the fan tapped before entering an email
let lastRefillTry = 0;
const voterRef = () => doc(db, "bb20_voters", email);
const tapped = () => store.get("bb20.tapped") || {};

function showJoin() {
  joinForm.hidden = false;
  purse.hidden = true;
  renderEarn();
}

// No email yet: point the fan at the email box, right under the spin / follow / subscribe tiles.
function askEmail(text) {
  showJoin();
  say(joinMsg, text, "info");
  joinForm.scrollIntoView({ behavior: reduceMotion() ? "auto" : "smooth", block: "center" });
  emailInput.focus({ preventScroll: true });
}

// The spin / follow / subscribe tiles show for everyone; claimed bonuses and the spin wait need an email.
function renderEarn() {
  const now = Date.now();
  const spinIn = voter?.spinAt ? ms(voter.spinAt) + COOLDOWN_MS - now : 0;
  $("bb-spin-open").disabled = spinIn > 0;
  $("bb-spin-open").textContent = spinIn > 0 ? fmtWait(spinIn) : "Spin";
  $("bb-spin-note").textContent = spinIn > 0
    ? `Last spin: ${voter.spinWin ? `won ${plural(voter.spinWin)}` : "no votes"}. Spin again in ${fmtWait(spinIn)}.`
    : "Win 0, 1, 2 or 10 votes. One spin every 6 hours.";

  for (const li of document.querySelectorAll("[data-bonus]")) {
    const key = li.dataset.bonus;
    const done = voter?.[key] === true;
    li.classList.toggle("done", done);
    li.querySelector("[data-done]").hidden = !done;
    li.querySelector("[data-claim]").hidden = done || !tapped()[key];
    li.querySelector("[data-go]").hidden = done;
  }
}

function renderWallet() {
  renderEarn();
  if (!voter) return;
  const now = Date.now();
  const left = voter.votesLeft || 0;
  $("bb-balance").textContent = fmt.format(left);
  $("bb-balance-word").textContent = left === 1 ? "vote to give" : "votes to give";
  $("bb-me").textContent = email;

  const freeIn = ms(voter.freeAt) + COOLDOWN_MS - now;
  $("bb-free-note").textContent = freeIn > 0 ? `Next free vote in ${fmtWait(freeIn)}` : "Adding your free vote…";

  if (dlg.open && current) renderVoteDialog();
}

// The free vote is a write of its own; make it when 6 hours have passed (the rules check the time).
async function maybeRefill() {
  if (!voter?.freeAt) return;
  if (Date.now() < ms(voter.freeAt) + COOLDOWN_MS || Date.now() - lastRefillTry < 60000) return;
  lastRefillTry = Date.now();
  try {
    await updateDoc(voterRef(), { votesLeft: increment(1), freeAt: serverTimestamp() });
  } catch (err) {
    console.warn("Free vote not added yet", err.code || err);
  }
}

function watch() {
  unwatch?.();
  unwatch = onSnapshot(voterRef(), (snap) => {
    if (!snap.exists()) { signOut(); return; }
    voter = snap.data({ serverTimestamps: "estimate" });
    joinForm.hidden = true;
    purse.hidden = false;
    renderWallet();
    maybeRefill();
    if (pendingVote) { const id = pendingVote; pendingVote = null; openVote(id); }
  }, (err) => {
    console.error(err);
    showJoin();
    say(joinMsg, "Couldn't load your votes. Check your connection and try again.", "bad");
  });
}

function signOut() {
  unwatch?.(); unwatch = null;
  email = null; voter = null;
  store.del("bb20.email");
  emailInput.value = "";
  say(joinMsg, "");
  showJoin();
}

joinForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const value = normaliseEmail(emailInput.value);
  if (!validEmail(value)) {
    emailInput.closest(".bb-field").classList.add("bad");
    say(joinMsg, "Enter a valid email address.", "bad");
    emailInput.focus();
    return;
  }
  emailInput.closest(".bb-field").classList.remove("bad");
  joinBtn.disabled = true;
  joinBtn.textContent = "One moment…";
  say(joinMsg, "");
  try {
    const ref = doc(db, "bb20_voters", value);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        email: value, votesLeft: 1, freeAt: serverTimestamp(), totalVotes: 0,
        instagram: false, youtube: false, optIn: optIn.checked, createdAt: serverTimestamp(),
      });
    } else if (optIn.checked && !snap.data().optIn) {
      await updateDoc(ref, { optIn: true });
    }
    email = value;
    store.set("bb20.email", email);
    watch();
  } catch (err) {
    console.error(err);
    say(joinMsg, "Couldn't start voting. Check your connection and try again.", "bad");
  } finally {
    joinBtn.disabled = false;
    joinBtn.textContent = "Get my free vote";
  }
});
emailInput.addEventListener("input", () => { emailInput.closest(".bb-field").classList.remove("bad"); say(joinMsg, ""); });
$("bb-signout").addEventListener("click", () => { signOut(); emailInput.focus(); });

// Instagram / YouTube: open the profile, then ask for the vote code shown there (bio / channel
// description). The Firestore rules compare it with bb20_config/bonus, which the page can't read.
const WHERE = { instagram: "in the @bmsutility Instagram bio", youtube: "in the @techfileshq YouTube channel description" };
for (const li of document.querySelectorAll("[data-bonus]")) {
  const key = li.dataset.bonus;
  li.querySelector("[data-go]").addEventListener("click", () => {
    store.set("bb20.tapped", { ...tapped(), [key]: true });
    setTimeout(renderWallet, 1500);
  });
  const claim = li.querySelector("[data-claim]");
  const codeInput = claim.querySelector("input");
  const claimBtn = claim.querySelector("button");
  claim.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!voter) return askEmail("Enter your email to claim your 10 votes.");
    if (voter[key]) return;
    const code = codeInput.value.replace(/\s+/g, "").toUpperCase();
    if (!code) { say(purseMsg, `Enter the vote code. You'll find it ${WHERE[key]}.`, "bad"); codeInput.focus(); return; }
    claimBtn.disabled = true;
    say(purseMsg, "");
    try {
      await updateDoc(voterRef(), { [key]: true, [`${key}Code`]: code, votesLeft: increment(BONUS) });
      say(purseMsg, `+${BONUS} votes added. Thanks for the support!`, "info");
    } catch (err) {
      console.error(err);
      say(purseMsg, err.code === "permission-denied"
        ? `That code isn't right. Check the code ${WHERE[key]}.`
        : "Couldn't add the bonus votes. Check your connection and try again.", "bad");
      codeInput.select();
    } finally {
      claimBtn.disabled = false;
    }
  });
}

setInterval(() => { renderWallet(); maybeRefill(); }, 30000);

// ---------- spin the wheel ----------
// Eight equal slices, so the odds match what the wheel shows: 1 vote 3/8, 2 votes 2/8, 0 votes 2/8, 10 votes 1/8.
const SLICES = [1, 2, 1, 0, 10, 2, 1, 0];
const SLICE_STYLE = { 0: ["#fff4de", "var(--ink)"], 1: ["var(--blue)", "#fff4de"], 2: ["var(--orange)", "var(--ink)"], 10: ["var(--ink)", "var(--lime)"] };
const spinDlg = $("bb-spin");
const wheel = $("bb-wheel");
const spinGo = $("bb-spin-go");
const spinResult = $("bb-spin-result");
let wheelTurn = 0;
let spinning = false;
let afterSpin = null; // once a result shows, the button runs this instead of spinning again

(function drawWheel() {
  const r = 96, step = 360 / SLICES.length, rad = (d) => ((d - 90) * Math.PI) / 180;
  const pt = (d) => `${(r * Math.cos(rad(d))).toFixed(2)} ${(r * Math.sin(rad(d))).toFixed(2)}`;
  let svg = "";
  SLICES.forEach((v, i) => {
    const [bg, fg] = SLICE_STYLE[v];
    const mid = i * step + step / 2;
    svg += `<path d="M0 0 L${pt(i * step)} A${r} ${r} 0 0 1 ${pt((i + 1) * step)} Z" style="fill:${bg}" stroke="#0b1030" stroke-width="1.5"/>`;
    svg += `<text transform="rotate(${mid}) translate(0 -62)" text-anchor="middle" dominant-baseline="middle" style="fill:${fg}" class="bb-slice-t${v === 10 ? " big" : ""}">${v ? `+${v}` : "0"}</text>`;
  });
  svg += `<circle r="${r}" fill="none" stroke="#0b1030" stroke-width="4"/><circle r="16" style="fill:var(--cream)" stroke="#0b1030" stroke-width="3"/>`;
  wheel.innerHTML = svg;
})();

function openSpin() {
  spinResult.textContent = "";
  spinResult.className = "bb-spin-result";
  spinGo.hidden = false;
  spinGo.disabled = false;
  spinGo.textContent = "Spin";
  afterSpin = null;
  spinDlg.showModal();
  spinGo.focus();
}

spinGo.addEventListener("click", async () => {
  if (afterSpin) { const next = afterSpin; afterSpin = null; next(); return; }
  if (spinning || !voter) return;
  spinning = true;
  spinGo.disabled = true;
  spinGo.textContent = "Spinning…";
  spinResult.textContent = "";

  const i = crypto.getRandomValues(new Uint32Array(1))[0] % SLICES.length;
  const win = SLICES[i];
  const step = 360 / SLICES.length;
  const jitter = (Math.random() - 0.5) * step * 0.7;
  // Turn so slice i's centre stops under the pointer at the top, after a few full turns.
  wheelTurn = wheelTurn - (wheelTurn % 360) + 360 * 6 + (360 - (i * step + step / 2)) + jitter;
  const save = updateDoc(voterRef(), { votesLeft: increment(win), spinAt: serverTimestamp(), spinWin: win });
  const settle = new Promise((done) => {
    if (reduceMotion()) { wheel.style.transform = `rotate(${wheelTurn}deg)`; return setTimeout(done, 300); }
    wheel.style.transition = "transform 4.6s cubic-bezier(.12,.8,.18,1)";
    wheel.style.transform = `rotate(${wheelTurn}deg)`;
    setTimeout(done, 4700);
  });

  try {
    await Promise.all([save, settle]);
    spinResult.textContent = win ? `You won ${plural(win)}!` : "No votes this time. Spin again in 6 hours.";
    spinResult.className = `bb-spin-result ${win ? "win" : ""}${win === 10 ? " jackpot" : ""}`;
    spinGo.textContent = win ? "Use my votes" : "Close";
    spinGo.disabled = false;
    afterSpin = () => {
      spinDlg.close();
      if (win) $("bb-grid").scrollIntoView({ behavior: reduceMotion() ? "auto" : "smooth" });
    };
  } catch (err) {
    await settle;
    console.error(err);
    spinResult.textContent = err.code === "permission-denied"
      ? "You've already spun in the last 6 hours."
      : "Couldn't save your spin. Check your connection and try again.";
    spinResult.className = "bb-spin-result bad";
    spinGo.textContent = "Close";
    spinGo.disabled = false;
    afterSpin = () => spinDlg.close();
  } finally {
    spinning = false;
  }
});
spinDlg.addEventListener("cancel", (e) => { if (spinning) e.preventDefault(); });
spinDlg.addEventListener("click", (e) => { if (e.target === spinDlg && !spinning) spinDlg.close(); });
// The spin is the slot for a rewarded ad later: show the ad first, then call openSpin().
$("bb-spin-open").addEventListener("click", () => (voter ? openSpin() : askEmail("Enter your email to spin the wheel.")));

// ---------- vote dialog: give some of your votes to one contestant ----------
const dlg = $("bb-dialog");
const form = $("bb-form");
const msg = $("bb-msg");
const submit = $("bb-submit");
let current = null;
let count = 1;
let sending = false;

function renderVoteDialog() {
  const left = voter?.votesLeft || 0;
  if (sending || !$("bb-done").hidden) return;
  form.hidden = left < 1;
  $("bb-empty").hidden = left >= 1;
  if (left < 1) $("bb-empty-text").textContent = moreVotesHint();
  count = Math.min(Math.max(1, count), Math.max(1, left));
  $("bb-count").textContent = fmt.format(count);
  $("bb-minus").disabled = count <= 1;
  $("bb-plus").disabled = count >= left;
  $("bb-all").disabled = count >= left;
  $("bb-have").textContent = `You have ${plural(left)}.`;
  if (!sending) submit.textContent = `Give ${plural(count)}`;
}

function openVote(id) {
  current = byId[id];
  if (!email || !voter) {
    // No email yet: send the fan to the form, then come back to this contestant.
    pendingVote = id;
    askEmail(`Enter your email to vote for ${current.name}.`);
    return;
  }
  $("bb-dlg-title").textContent = current.name;
  const ava = $("bb-dlg-ava");
  const a = avatar(current);
  ava.replaceChildren(...a.childNodes);
  ava.setAttribute("style", a.getAttribute("style") || "");
  $("bb-done").hidden = true;
  count = 1;
  say(msg, "");
  renderVoteDialog();
  dlg.showModal();
  (form.hidden ? $("bb-get-more") : submit).focus();
}

document.getElementById("bb-grid").addEventListener("click", (e) => {
  const btn = e.target.closest(".bb-vote-btn");
  if (btn && !btn.disabled) openVote(btn.closest(".bb-card").dataset.id);
});
dlg.addEventListener("click", (e) => { if (e.target === dlg && !sending) dlg.close(); }); // backdrop click
dlg.addEventListener("cancel", (e) => { if (sending) e.preventDefault(); });
$("bb-minus").addEventListener("click", () => { count--; renderVoteDialog(); });
$("bb-plus").addEventListener("click", () => { count++; renderVoteDialog(); });
$("bb-all").addEventListener("click", () => { count = voter?.votesLeft || 1; renderVoteDialog(); });
$("bb-get-more").addEventListener("click", () => {
  dlg.close();
  $("bb-wallet").scrollIntoView({ behavior: reduceMotion() ? "auto" : "smooth", block: "start" });
});
$("bb-done-close").addEventListener("click", () => {
  dlg.close();
  document.getElementById("leaderboard").scrollIntoView({ behavior: "smooth" });
});

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (sending || !current || !voter) return;
  const n = count;
  if (n < 1 || n > (voter.votesLeft || 0)) return renderVoteDialog();

  sending = true;
  submit.disabled = true;
  submit.textContent = "Sending…";
  say(msg, "");
  const slow = setTimeout(() => say(msg, "Still sending. Check your internet connection.", "info"), 10000);

  // Giving votes = three writes that must succeed together (see firebase/firestore.rules).
  const voteRef = doc(collection(db, "bb20_votes"));
  const batch = writeBatch(db);
  batch.set(voteRef, { email, contestantId: current.id, count: n, at: serverTimestamp() });
  batch.update(voterRef(), {
    votesLeft: increment(-n), totalVotes: increment(n), lastVoteId: voteRef.id, lastVoteAt: serverTimestamp(), lastContestant: current.id,
  });
  batch.update(doc(db, "bb20_contestants", current.id), { votes: increment(n), lastVoteId: voteRef.id });

  try {
    await batch.commit();
    const left = (voter.votesLeft || 0);
    $("bb-done-text").textContent = `${plural(n)} for ${current.name} ${n === 1 ? "is" : "are"} in. ${left ? `You have ${plural(left)} left.` : moreVotesHint()}`;
    form.hidden = true;
    $("bb-empty").hidden = true;
    $("bb-done").hidden = false;
    $("bb-done-close").focus();
  } catch (err) {
    console.error(err);
    say(msg, err.code === "permission-denied"
      ? "Your vote balance changed. Check how many votes you have and try again."
      : "Couldn't record your votes. Check your connection and try again.", "bad");
  } finally {
    clearTimeout(slow);
    sending = false;
    submit.disabled = false;
    renderVoteDialog();
  }
});

// ---------- start: pick up a remembered email ----------
joinBtn.disabled = false;
const saved = store.get("bb20.email");
if (saved && validEmail(saved)) { email = saved; emailInput.value = saved; joinForm.hidden = true; watch(); }
else showJoin();
