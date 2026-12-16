// Bigg Boss 20 fan vote: live leaderboard + a vote balance per email.
// Data lives in Cloud Firestore (Firebase project "abc-funland-ads-mob"):
//   bb20_contestants/{id}  name, votes, lastVoteId          (public, read by the leaderboard)
//   bb20_voters/{email}    votesLeft, freeAt, spinAt, ...    (one fan's balance; also the email lead list)
//   bb20_votes/{voteId}    email, contestantId, count, at    (private log of every vote)
// Votes come from a free vote every 6 hours, a spin every 6 hours (0/1/2/10) and one-time
// Instagram and YouTube bonuses (10 each, claimed after tapping Follow / Subscribe). After voting,
// a fan can share a story-sized fan card of their contestant. The rules in firebase/firestore.rules check every
// write, so the limits hold even if someone skips this page and writes to Firestore directly.
// Fans sign in with Google (Firebase Auth), so every email is a real, verified one: the rules only
// let a signed-in fan touch the voter document of their own Google email.
import { initializeApp } from "https://www.gstatic.com/firebasejs/13.1.0/firebase-app.js";
import {
  getAuth, GoogleAuthProvider, signInWithPopup, onAuthStateChanged, signOut as googleSignOut,
} from "https://www.gstatic.com/firebasejs/13.1.0/firebase-auth.js";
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
const auth = getAuth(app);
const google = new GoogleAuthProvider();
google.setCustomParameters({ prompt: "select_account" });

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

const totalVotes = () => people.reduce((s, p) => s + (votes[p.id] || 0), 0);
const rankedPeople = () => [...people].sort((a, b) => (votes[b.id] || 0) - (votes[a.id] || 0) || a.name.localeCompare(b.name));
const rankOf = (id) => rankedPeople().findIndex((p) => p.id === id) + 1;

let firstRender = true;
function render() {
  const total = totalVotes();
  const ranked = rankedPeople();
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
const validEmail = (e) => e.length <= 100 && /^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(e);

// ---------- wallet: who is voting and how many votes they have ----------
const joinForm = $("bb-join");
const optIn = $("bb-optin");
const joinBtn = $("bb-join-btn");
const joinLabel = joinBtn.querySelector("span");
const joinMsg = $("bb-join-msg");
const purse = $("bb-purse");
const purseMsg = $("bb-purse-msg");

let email = null;         // signed-in email (lowercased), also the voter document id
let voter = null;         // latest bb20_voters/{email} data
let unwatch = null;
let pendingVote = null;   // contestant the fan tapped before entering an email
let pendingClaim = null;  // social bonus the fan tried to claim before entering an email
let lastRefillTry = 0;
const voterRef = () => doc(db, "bb20_voters", email);
const tapped = () => store.get("bb20.tapped") || {};
// Claim shows once the fan has had time to follow: a few seconds after the tap (they're usually back by then).
const CLAIM_AFTER_MS = 5000;
const readyToClaim = (key) => {
  const t = tapped()[key];
  return t === true || (typeof t === "number" && Date.now() - t >= CLAIM_AFTER_MS);
};

function showJoin() {
  joinForm.hidden = false;
  purse.hidden = true;
  renderEarn();
}

// Not signed in yet: point the fan at the Google button, right under the spin / follow / subscribe tiles.
function askSignIn(text) {
  showJoin();
  say(joinMsg, text, "info");
  joinForm.scrollIntoView({ behavior: reduceMotion() ? "auto" : "smooth", block: "center" });
  joinBtn.focus({ preventScroll: true });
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
    li.querySelector("[data-claim]").hidden = done || !readyToClaim(key);
    li.querySelector("[data-go]").hidden = done;
  }
  renderYtOffer();
}

// After voting: offer the YouTube bonus in the dialog, until it's claimed.
function renderYtOffer() {
  const box = $("bb-yt");
  if (!box || $("bb-done").hidden) return;
  if (voter?.youtube === true) {
    if (!box.hidden && !box.dataset.thanked) box.hidden = true;
    return;
  }
  box.hidden = !voter;
  const ready = readyToClaim("youtube");
  $("bb-yt-go").hidden = ready;
  $("bb-yt-claim").hidden = !ready;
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
    if (!snap.exists()) { googleSignOut(auth); return; }
    voter = snap.data({ serverTimestamps: "estimate" });
    joinForm.hidden = true;
    purse.hidden = false;
    renderWallet();
    maybeRefill();
    if (pendingClaim) { const key = pendingClaim; pendingClaim = null; claimBonus(key); }
    if (pendingVote) { const id = pendingVote; pendingVote = null; openVote(id); }
  }, (err) => {
    console.error(err);
    showJoin();
    say(joinMsg, "Couldn't load your votes. Check your connection and try again.", "bad");
  });
}

function leave() {
  unwatch?.(); unwatch = null;
  email = null; voter = null;
  showJoin();
}

// Google blocks its sign-in page inside app browsers (Instagram, Facebook, ...), where many fans
// arrive from a bio link: show how to open the page in a real browser instead.
const ua = navigator.userAgent;
if (/Instagram|FBAN|FBAV|FB_IAB|FBIOS|Snapchat|Line\/|; wv\)/i.test(ua)) {
  $("bb-inapp").hidden = false;
  if (/Android/i.test(ua)) {
    $("bb-inapp-open").href = `intent://${location.host}${location.pathname}#Intent;scheme=https;package=com.android.chrome;end`;
    $("bb-inapp-open").hidden = false;
  }
}

const SIGN_IN_ERRORS = {
  "auth/popup-blocked": "Your browser blocked the Google window. Allow pop-ups for this site and try again.",
  "auth/network-request-failed": "Couldn't reach Google. Check your connection and try again.",
  "auth/operation-not-allowed": "Google sign-in isn't switched on yet. Please try again later.",
  "auth/unauthorized-domain": "Google sign-in isn't switched on for this site yet. Please try again later.",
};
joinForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  joinBtn.disabled = true;
  joinLabel.textContent = "Opening Google…";
  say(joinMsg, "");
  try {
    await signInWithPopup(auth, google); // onAuthStateChanged below takes it from here
  } catch (err) {
    if (err.code !== "auth/popup-closed-by-user" && err.code !== "auth/cancelled-popup-request") {
      console.error(err);
      say(joinMsg, SIGN_IN_ERRORS[err.code] || "Couldn't sign in with Google. Try again.", "bad");
    }
  } finally {
    joinBtn.disabled = false;
    joinLabel.textContent = "Continue with Google";
  }
});

// Signed in (now or from an earlier visit): make sure the voter document exists, then follow it.
onAuthStateChanged(auth, async (user) => {
  if (!user) { leave(); return; }
  const value = (user.email || "").toLowerCase();
  if (!user.emailVerified || !validEmail(value)) {
    say(joinMsg, "This Google account has no verified email. Try another account.", "bad");
    googleSignOut(auth);
    return;
  }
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
    watch();
  } catch (err) {
    console.error(err);
    showJoin();
    say(joinMsg, "Couldn't start voting. Check your connection and try again.", "bad");
  }
});
$("bb-signout").addEventListener("click", () => { googleSignOut(auth); });

// Instagram / YouTube: open the profile, then a Claim button appears on the tile. Neither site lets a
// web page check a follow, so the claim trusts the tap; the rules allow it once per email, +10 only.
const NAMES = { instagram: "Instagram", youtube: "YouTube" };
async function claimBonus(key) {
  if (!voter) { pendingClaim = key; askSignIn("Sign in with Google to claim your 10 votes."); return false; }
  if (voter[key]) return false;
  const btn = document.querySelector(`[data-bonus="${key}"] [data-claim] button`);
  btn.disabled = true;
  say(purseMsg, "");
  try {
    await updateDoc(voterRef(), { [key]: true, votesLeft: increment(BONUS) });
    say(purseMsg, `+${BONUS} votes added. Thanks for following on ${NAMES[key]}!`, "info");
    return true;
  } catch (err) {
    console.error(err);
    say(purseMsg, err.code === "permission-denied"
      ? `You've already claimed the ${NAMES[key]} votes.`
      : "Couldn't add the bonus votes. Check your connection and try again.", "bad");
    return false;
  } finally {
    btn.disabled = false;
  }
}
for (const li of document.querySelectorAll("[data-bonus]")) {
  const key = li.dataset.bonus;
  li.querySelector("[data-go]").addEventListener("click", () => {
    if (!readyToClaim(key)) store.set("bb20.tapped", { ...tapped(), [key]: Date.now() });
    setTimeout(renderEarn, CLAIM_AFTER_MS + 100);
  });
  li.querySelector("[data-claim] button").addEventListener("click", () => claimBonus(key));
}
// The same YouTube bonus, offered in the dialog right after voting.
const YT_OFFER_HTML = $("bb-yt-text").innerHTML;
$("bb-yt-go").addEventListener("click", () => {
  if (!readyToClaim("youtube")) store.set("bb20.tapped", { ...tapped(), youtube: Date.now() });
  setTimeout(renderEarn, CLAIM_AFTER_MS + 100);
});
$("bb-yt-claim").addEventListener("click", async () => {
  const btn = $("bb-yt-claim");
  btn.disabled = true;
  const ok = await claimBonus("youtube");
  btn.disabled = false;
  if (ok) {
    const box = $("bb-yt");
    box.dataset.thanked = "1";
    $("bb-yt-text").innerHTML = `<b>+${BONUS} votes added</b><small>Thanks for subscribing! Give them to ${current ? current.name : "your favourite"} now.</small>`;
    btn.hidden = true;
    $("bb-yt-go").hidden = true;
  } else if (purseMsg.textContent) {
    $("bb-yt-text").innerHTML = `<b>Couldn't add the votes</b><small></small>`;
    $("bb-yt-text").querySelector("small").textContent = purseMsg.textContent;
  }
});
// Coming back from the Instagram / YouTube tab or app.
document.addEventListener("visibilitychange", () => { if (!document.hidden) renderEarn(); });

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
$("bb-spin-open").addEventListener("click", () => (voter ? openSpin() : askSignIn("Sign in with Google to spin the wheel.")));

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
    askSignIn(`Sign in with Google to vote for ${current.name}.`);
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
$("bb-share-open").addEventListener("click", () => { const p = current; dlg.close(); openShare(p); });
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
    $("bb-rally").textContent = rallyLine(current);
    form.hidden = true;
    $("bb-empty").hidden = true;
    $("bb-done").hidden = false;
    delete $("bb-yt").dataset.thanked;
    $("bb-yt-text").innerHTML = YT_OFFER_HTML;
    renderYtOffer();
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

// ---------- share card: a 1080×1920 image, the size of an Instagram story or WhatsApp status ----------
const PAGE_URL = "https://www.ansariatif.tech/bigg-boss-20-voting";
const shareDlg = $("bb-share");
const shareImg = $("bb-share-img");
const shareGo = $("bb-share-go");
const shareMsg = $("bb-share-msg");
let shareFile = null;
let shareUrl = "";
let shareText = "";

function rallyLine(p) {
  const r = rankOf(p.id);
  if (r === 1) return `${p.name} is leading the fan poll. Share your card to keep it that way!`;
  return `${p.name} is #${r} right now. Share your card and get more fans voting!`;
}

const loadImg = (src) => new Promise((ok, fail) => {
  const img = new Image();
  img.onload = () => ok(img);
  img.onerror = fail;
  img.src = src;
});
// Card fonts: Archivo is a variable font, and a canvas can't set its width axis reliably, so register two
// faces pinned to a width range: CardWide (headlines, expanded like the page) and CardText (normal width).
let cardFonts = null;
function loadCardFonts() {
  cardFonts ||= Promise.all([
    ["CardWide", "112% 125%"],
    ["CardText", "100%"],
  ].map(([family, stretch]) => new FontFace(family, "url(/assets/fonts/archivo-latin.woff2) format('woff2')", { weight: "100 900", stretch })
    .load().then((f) => document.fonts.add(f)))).catch(() => {});
  return cardFonts;
}
const WIDE = 'CardWide, "Arial Black", sans-serif';
const TEXT = 'CardText, Arial, sans-serif';
const font = (ctx, weight, size, family = TEXT) => { ctx.font = `${weight} ${size}px ${family}`; };
// Largest font size (stepping down from `size`) at which `text` fits in `maxW`.
function fit(ctx, text, maxW, size, weight = 900, family = WIDE) {
  for (; size > 30; size -= 2) {
    font(ctx, weight, size, family);
    if (ctx.measureText(text).width <= maxW) break;
  }
  return size;
}
// Draw an image to fill a box, cropped like CSS object-fit: cover with an object-position of fx/fy (0–1).
function cover(ctx, img, x, y, w, h, fx = 0.5, fy = 0.18) {
  const scale = Math.max(w / img.naturalWidth, h / img.naturalHeight);
  const dw = img.naturalWidth * scale, dh = img.naturalHeight * scale;
  ctx.drawImage(img, x + (w - dw) * fx, y + (h - dh) * fy, dw, dh);
}
function pill(ctx, cx, cy, w, h, fill) {
  ctx.beginPath(); ctx.roundRect(cx - w / 2, cy - h / 2, w, h, h / 2); ctx.fillStyle = fill; ctx.fill();
}

async function drawCard(p) {
  const W = 1080, H = 1920;
  const ink = "#0b1030", blue = "#1f3fd8", cream = "#ffe9bd", lime = "#c8ff5e", orange = "#ff5b2e";
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const ctx = c.getContext("2d");
  const [, photo, ig, yt] = await Promise.all([
    loadCardFonts(),
    p.photo ? loadImg(p.photo).catch(() => null) : null,
    loadImg("/assets/bigg-boss/instagram.svg").catch(() => null),
    loadImg("/assets/bigg-boss/youtube.svg").catch(() => null),
  ]);
  const [fx, fy] = (p.pos || "50% 18%").split(" ").map((v) => parseFloat(v) / 100);
  const total = totalVotes();
  const rank = rankOf(p.id);
  const share = total ? (votes[p.id] || 0) / total : 0;
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";

  // 1. Backdrop: the photo, blurred (shrink then stretch works in every browser), under a deep blue-ink wash.
  ctx.fillStyle = blue;
  ctx.fillRect(0, 0, W, H);
  if (photo) {
    const tiny = document.createElement("canvas");
    tiny.width = 27; tiny.height = 48;
    cover(tiny.getContext("2d"), photo, 0, 0, 27, 48, fx, fy);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(tiny, 0, 0, W, H);
  }
  let g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, "rgba(31,63,216,.55)");
  g.addColorStop(0.45, "rgba(11,16,48,.70)");
  g.addColorStop(1, "rgba(11,16,48,.97)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  // 2. Header pill.
  font(ctx, 800, 30);
  const head = "BIGG BOSS 20   ·   FAN POLL";
  const headW = ctx.measureText(head).width + 70;
  ctx.beginPath(); ctx.roundRect(W / 2 - headW / 2, 120, headW, 64, 32);
  ctx.lineWidth = 3; ctx.strokeStyle = "rgba(255,233,189,.6)"; ctx.stroke();
  ctx.fillStyle = cream;
  ctx.fillText(head, W / 2, 163);

  // 3. Framed photo with a soft shadow.
  const fxp = 160, fyp = 240, fw = 760, fh = 900, r = 52;
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,.55)"; ctx.shadowBlur = 70; ctx.shadowOffsetY = 30;
  ctx.beginPath(); ctx.roundRect(fxp - 12, fyp - 12, fw + 24, fh + 24, r + 12); ctx.fillStyle = cream; ctx.fill();
  ctx.restore();
  ctx.save();
  ctx.beginPath(); ctx.roundRect(fxp, fyp, fw, fh, r); ctx.clip();
  if (photo) cover(ctx, photo, fxp, fyp, fw, fh, fx, fy);
  else {
    ctx.fillStyle = blue; ctx.fillRect(fxp, fyp, fw, fh);
    ctx.fillStyle = cream; font(ctx, 900, 280, WIDE);
    ctx.fillText(p.initials || p.name[0], W / 2, fyp + fh / 2 + 100);
  }
  g = ctx.createLinearGradient(0, fyp + fh * 0.6, 0, fyp + fh);
  g.addColorStop(0, "rgba(11,16,48,0)");
  g.addColorStop(1, "rgba(11,16,48,.55)");
  ctx.fillStyle = g;
  ctx.fillRect(fxp, fyp, fw, fh);
  ctx.restore();

  // 4. Rank sticker, tilted, over the photo's top-right corner.
  if (total) {
    ctx.save();
    ctx.translate(fxp + fw - 20, fyp + 40);
    ctx.rotate(-0.16);
    ctx.shadowColor = "rgba(0,0,0,.35)"; ctx.shadowBlur = 24; ctx.shadowOffsetY = 10;
    ctx.beginPath(); ctx.arc(0, 0, 112, 0, Math.PI * 2); ctx.fillStyle = rank === 1 ? lime : orange; ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.lineWidth = 8; ctx.strokeStyle = ink; ctx.stroke();
    ctx.fillStyle = ink;
    font(ctx, 800, 28);
    ctx.fillText(rank === 1 ? "LEADING" : "RANK", 0, -38);
    font(ctx, 900, rank > 9 ? 78 : 96, WIDE);
    ctx.fillText(`#${rank}`, 0, 52);
    ctx.restore();
  }

  // 5. "I voted for" tag, tilted, across the photo's bottom edge.
  ctx.save();
  ctx.translate(W / 2, fyp + fh + 4);
  ctx.rotate(-0.04);
  font(ctx, 900, 46, WIDE);
  const tag = "I VOTED FOR";
  const tagW = ctx.measureText(tag).width + 80;
  ctx.shadowColor = "rgba(0,0,0,.35)"; ctx.shadowBlur = 20; ctx.shadowOffsetY = 8;
  pill(ctx, 0, 0, tagW, 90, lime);
  ctx.shadowColor = "transparent";
  ctx.lineWidth = 6; ctx.strokeStyle = ink;
  ctx.beginPath(); ctx.roundRect(-tagW / 2, -45, tagW, 90, 45); ctx.stroke();
  ctx.fillStyle = ink;
  ctx.fillText(tag, 0, 17);
  ctx.restore();

  // 6. Name: one line, or two when a long name would get too small.
  const name = p.name.toUpperCase();
  let lines = [name];
  let size = fit(ctx, name, 940, 150);
  const words = name.split(" ");
  if (size < 112 && words.length > 1) {
    let best = null;
    for (let i = 1; i < words.length; i++) {
      const pair = [words.slice(0, i).join(" "), words.slice(i).join(" ")];
      font(ctx, 900, 100, WIDE);
      const widest = Math.max(...pair.map((t) => ctx.measureText(t).width));
      if (!best || widest < best.widest) best = { pair, widest };
    }
    lines = best.pair;
    size = Math.min(118, ...lines.map((t) => fit(ctx, t, 940, 118)));
  }
  font(ctx, 900, size, WIDE);
  ctx.fillStyle = cream;
  let y = lines.length === 1 ? 1305 : 1268;
  lines.forEach((t, i) => { if (i) y += size * 0.98; ctx.fillText(t, W / 2, y); });

  // 7. Standing: label row and a share-of-votes bar.
  const barX = 140, barW = 800;
  y += 72;
  font(ctx, 800, 34);
  ctx.fillStyle = "rgba(255,233,189,.9)";
  if (total) {
    ctx.textAlign = "left";
    ctx.fillText(rank === 1 ? "Leading the poll" : `#${rank} of ${people.length} on the leaderboard`, barX, y);
    ctx.textAlign = "right";
    ctx.fillStyle = lime;
    ctx.fillText(`${(share * 100).toFixed(1)}%`, barX + barW, y);
    ctx.textAlign = "center";
    ctx.beginPath(); ctx.roundRect(barX, y + 22, barW, 22, 11); ctx.fillStyle = "rgba(255,233,189,.18)"; ctx.fill();
    ctx.beginPath(); ctx.roundRect(barX, y + 22, Math.max(22, barW * share), 22, 11); ctx.fillStyle = lime; ctx.fill();
  } else {
    ctx.fillText("Be the first fan to vote!", W / 2, y);
  }

  // 8. Call to action.
  const ctaY = 1540;
  ctx.beginPath(); ctx.roundRect(110, ctaY, 860, 170, 40); ctx.fillStyle = orange; ctx.fill();
  ctx.fillStyle = ink;
  const cta = `VOTE FOR ${name} TOO`;
  font(ctx, 900, fit(ctx, cta, 780, 54), WIDE);
  ctx.fillText(cta, W / 2, ctaY + 76);
  font(ctx, 800, fit(ctx, "ansariatif.tech/bigg-boss-20-voting", 780, 36, 800, TEXT), TEXT);
  ctx.fillText("ansariatif.tech/bigg-boss-20-voting", W / 2, ctaY + 130);

  // 9. Socials: cream pills with the real Instagram and YouTube icons.
  const socials = [[ig, "@bmsutility", 54, 54], [yt, "@techfileshq", 60, 43]];
  font(ctx, 800, 34);
  const pad = 26, gap = 14, between = 24;
  const widths = socials.map(([, t, iw]) => pad + iw + gap + ctx.measureText(t).width + pad);
  let x = (W - widths[0] - between - widths[1]) / 2;
  const sy = 1790;
  socials.forEach(([icon, t, iw, ih], i) => {
    ctx.beginPath(); ctx.roundRect(x, sy - 44, widths[i], 88, 44); ctx.fillStyle = cream; ctx.fill();
    if (icon) ctx.drawImage(icon, x + pad, sy - ih / 2, iw, ih);
    ctx.textAlign = "left"; ctx.fillStyle = ink;
    ctx.fillText(t, x + pad + iw + gap, sy + 12);
    x += widths[i] + between;
  });
  ctx.textAlign = "center";
  ctx.fillStyle = "rgba(255,233,189,.5)";
  font(ctx, 600, 24);
  ctx.fillText("Unofficial fan poll. Not linked to the show.", W / 2, 1878);

  return new Promise((ok, fail) => c.toBlob((b) => (b ? ok(b) : fail(new Error("toBlob failed"))), "image/png"));
}

async function openShare(p) {
  shareFile = null;
  if (shareUrl) URL.revokeObjectURL(shareUrl);
  shareUrl = "";
  shareImg.hidden = true;
  $("bb-share-wait").hidden = false;
  shareGo.hidden = true;
  say(shareMsg, "");
  shareText = `I voted for ${p.name} in the Bigg Boss 20 fan poll! ${rankOf(p.id) === 1 ? `${p.name} is leading.` : `${p.name} is #${rankOf(p.id)} right now.`} Vote here: ${PAGE_URL}`;
  $("bb-share-wa").href = `https://wa.me/?text=${encodeURIComponent(shareText)}`;
  shareDlg.showModal();
  try {
    const blob = await drawCard(p);
    shareFile = new File([blob], `bigg-boss-20-${p.id}.png`, { type: "image/png" });
    shareUrl = URL.createObjectURL(blob);
    shareImg.src = shareUrl;
    shareImg.alt = `Fan card: I voted for ${p.name} in the Bigg Boss 20 fan poll`;
    shareImg.hidden = false;
    $("bb-share-dl").href = shareUrl;
    $("bb-share-dl").download = shareFile.name;
    shareGo.hidden = !navigator.canShare?.({ files: [shareFile] });
    (shareGo.hidden ? $("bb-share-wa") : shareGo).focus();
  } catch (err) {
    console.error(err);
    say(shareMsg, "Couldn't make the card. You can still share the link on WhatsApp.", "bad");
  } finally {
    $("bb-share-wait").hidden = true;
  }
}

shareGo.addEventListener("click", async () => {
  if (!shareFile) return;
  try {
    await navigator.share({ files: [shareFile], text: shareText });
  } catch (err) {
    if (err.name !== "AbortError") say(shareMsg, "Couldn't open sharing. Download the card instead.", "bad");
  }
});
shareDlg.addEventListener("click", (e) => { if (e.target === shareDlg) shareDlg.close(); });

// ---------- start: Firebase Auth remembers the Google sign-in and calls onAuthStateChanged ----------
store.del("bb20.email"); // from the typed-email version
joinBtn.disabled = false;
showJoin();
