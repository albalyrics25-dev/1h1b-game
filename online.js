const O = window.H1B_ONLINE, H = window.H1B;
const $ = (id) => document.getElementById(id);
const FB = "https://www.gstatic.com/firebasejs/10.12.2/";
const TURN_SECONDS = 60;

const info = { net: null, side: "", code: "", uid: "", err: "" };
function showInfo() {
  const el = $("ol-info"); if (!el) return;
  el.textContent = `通信:${info.net === null ? "…" : info.net ? "つながっている" : "切れている"} / ${info.side === "host" ? "部屋を作った人" : info.side === "guest" ? "入った人" : "-"} / 合言葉:${info.code || "-"} / ID:${(info.uid || "").slice(0, 5)}${info.err ? " / エラー:" + info.err : ""}`;
}
function setNet(v) { info.net = v; showInfo(); }
function showErr(e) { info.err = String((e && (e.code || e.message)) || e).slice(0, 60); showInfo(); }
function show(id) { document.querySelectorAll(".screen").forEach((s) => { s.hidden = s.id !== id; }); window.scrollTo(0, 0); }
function err(t) { $("ol-err").textContent = t || ""; }

async function firebaseDb(config) {
  const [{ initializeApp }, A, D] = await Promise.all([import(FB + "firebase-app.js"), import(FB + "firebase-auth.js"), import(FB + "firebase-database.js")]);
  const app = initializeApp(config);
  const auth = A.getAuth(app); await auth.authStateReady();
  const cred = auth.currentUser ? { user: auth.currentUser } : await A.signInAnonymously(auth);
  const db = D.getDatabase(app), r = (p) => D.ref(db, p);
  return {
    uid: cred.user.uid,
    now: () => D.serverTimestamp(), clientNow: () => Date.now(),
    get: async (p) => (await D.get(r(p))).val(),
    set: (p, v) => D.set(r(p), v),
    transact: async (p, fn) => { const t = await D.runTransaction(r(p), (cur) => fn(cur)); return { committed: t.committed, value: t.snapshot.val() }; },
    watch: (p, cb) => D.onValue(r(p), (s) => cb(s.val())),
    presence: (p) => D.onValue(r(".info/connected"), (s) => { setNet(s.val() === true); if (s.val() === true) { D.onDisconnect(r(p)).set(false); D.set(r(p), true).catch(showErr); } })
  };
}

let dbp = null;
function getDb() {
  if (window.__OL_TEST_DB) return (dbp = dbp || window.__OL_TEST_DB());
  if (!window.H1B_FIREBASE_CONFIG) return Promise.reject(new Error("準備中です（Firebaseの設定がまだ入っていません）"));
  return (dbp = dbp || firebaseDb(window.H1B_FIREBASE_CONFIG));
}

const cursor = { secret: 0, guess: 0 };
const filled = (a) => a.filter((v) => v !== undefined).length;
const isFull = (a) => a.length === 4 && filled(a) === 4;
function nextEmpty(a, from) { for (let k = 0; k < 4; k++) { const i = (from + k) % 4; if (a[i] === undefined) return i; } return -1; }
function trim(a) { while (a.length && a[a.length - 1] === undefined) a.pop(); }
function renderSlots(id, input) {
  const kind = id === "ol-guess-slots" ? "guess" : "secret";
  const box = $(id); box.innerHTML = "";
  if (!filled(input) && cursor[kind] < 0) cursor[kind] = 0;
  for (let i = 0; i < 4; i++) {
    const d = document.createElement("button"); d.type = "button";
    d.className = "slot" + (input[i] === undefined ? " empty" : "") + (i === cursor[kind] ? " cur" : "");
    d.textContent = input[i] ?? "＿"; d.setAttribute("aria-label", `${i + 1}桁目`);
    d.onclick = () => { cursor[kind] = cursor[kind] === i ? -1 : i; renderSlots(id, kind === "guess" ? guessIn : secretIn); };
    box.appendChild(d);
  }
}
function keypad(kind, get, onChange, msg) {
  const pad = document.querySelector(`[data-ol-keypad="${kind}"]`);
  [1, 2, 3, 4, 5, 6, 7, 8, 9, 0].forEach((n) => {
    const b = document.createElement("button"); b.type = "button"; b.textContent = n; b.dataset.n = n;
    b.onclick = () => {
      const a = get(); if (!a) return;
      let pos = cursor[kind];
      if (pos < 0 || pos >= 4) pos = nextEmpty(a, 0);
      if (pos < 0) return msg("4桁まで入力できます（変えたいときは枠をタップ）");
      if (a.some((v, i) => v === n && i !== pos)) return msg("同じ数字は使えません");
      if (pos === 0 && n === 0) return msg("先頭に0は使えません");
      a[pos] = n; cursor[kind] = nextEmpty(a, pos + 1); msg(""); onChange();
    };
    pad.appendChild(b);
  });
  const back = document.createElement("button"); back.type = "button"; back.textContent = "↩ 1つ消す"; back.className = "wide";
  back.onclick = () => {
    const a = get(); if (!a || !filled(a)) return;
    let pos = cursor[kind];
    if (!(pos >= 0 && a[pos] !== undefined)) { pos = -1; a.forEach((v, k) => { if (v !== undefined) pos = k; }); }
    a[pos] = undefined; trim(a); cursor[kind] = pos; onChange();
  };
  const clear = document.createElement("button"); clear.type = "button"; clear.textContent = "全消し"; clear.className = "wide clear";
  clear.onclick = () => { const a = get(); if (a) { a.length = 0; cursor[kind] = 0; onChange(); } };
  pad.append(back, clear);
}

let posMemo = [], pmSel = -1;
function buildMemo() {
  const box = $("ol-memo"); box.innerHTML = "";
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].forEach((n) => {
    const b = document.createElement("button"); b.type = "button";
    b.className = "memo-cell"; b.dataset.state = "";
    b.innerHTML = `<span class="d">${n}</span><span class="m"></span>`;
    b.onclick = () => {
      if (pmSel >= 0) { pickPos(n); return; }
      const next = { "": "ok", ok: "ng", ng: "" }[b.dataset.state];
      b.dataset.state = next; b.className = "memo-cell" + (next ? " " + next : "");
      b.querySelector(".m").textContent = { "": "", ok: "○", ng: "×" }[next];
    };
    box.appendChild(b);
  });
  renderPos();
}
function renderPos() {
  const box = $("ol-pm-cells"); box.innerHTML = "";
  for (let i = 0; i < 4; i++) {
    const b = document.createElement("button"); b.type = "button";
    b.className = "pm-cell" + (posMemo[i] === undefined ? " empty" : "") + (i === pmSel ? " sel" : "");
    b.textContent = posMemo[i] ?? "?"; b.setAttribute("aria-label", `${i + 1}桁目の予想`);
    b.onclick = () => { pmSel = pmSel === i ? -1 : i; renderPos(); };
    box.appendChild(b);
  }
  $("ol-memo").classList.toggle("picking", pmSel >= 0);
  $("ol-memo-title").hidden = pmSel >= 0; $("ol-memo-hint").hidden = pmSel < 0;
  $("ol-memo").querySelectorAll(".memo-cell").forEach((c, k) => {
    const d = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9][k];
    c.disabled = pmSel === 0 && d === 0;
    c.classList.toggle("chosen", pmSel >= 0 && posMemo[pmSel] === d);
  });
}
function pickPos(d) {
  if (posMemo[pmSel] === d) posMemo[pmSel] = undefined;
  else { posMemo.forEach((v, k) => { if (v === d && k !== pmSel) posMemo[k] = undefined; }); posMemo[pmSel] = d; }
  pmSel = -1; renderPos();
}
$("ol-pm-use").onclick = () => {
  if (!state || !state.myTurn) return;
  if (!posMemo.some((v) => v !== undefined)) { $("ol-play-msg").textContent = "場所の予想に数字を入れてね"; return; }
  guessIn = posMemo.slice(0, 4); trim(guessIn); cursor.guess = nextEmpty(guessIn, 0); pmSel = -1; renderPos();
  $("ol-play-msg").textContent = isFull(guessIn) ? "" : "空いている枠に数字を入れてね";
  renderSlots("ol-guess-slots", guessIn); markUsed("guess", guessIn);
};
buildMemo();

function markUsed(kind, a) { document.querySelectorAll(`[data-ol-keypad="${kind}"] button[data-n]`).forEach((b) => b.classList.toggle("used", a.includes(Number(b.dataset.n)))); }

let secretIn = [], guessIn = [], client = null, state = null, mySecret = null, timerId = null, timeLeft = 0, timerKey = "";
keypad("secret", () => (mySecret ? null : secretIn), () => { renderSlots("ol-secret-slots", secretIn); markUsed("secret", secretIn); }, (t) => { $("ol-secret-msg").textContent = t; });
keypad("guess", () => (state && state.myTurn ? guessIn : null), () => { renderSlots("ol-guess-slots", guessIn); markUsed("guess", guessIn); }, (t) => { $("ol-play-msg").textContent = t; });
renderSlots("ol-secret-slots", secretIn); renderSlots("ol-guess-slots", guessIn);

const RESUME_KEY = "lblia_1h1b_online_v1";
function saveResume(o) { try { localStorage.setItem(RESUME_KEY, JSON.stringify(o)); } catch (e) {  } }
function loadResume() { try { return JSON.parse(localStorage.getItem(RESUME_KEY) || "null"); } catch (e) { return null; } }
function clearResume() { try { localStorage.removeItem(RESUME_KEY); } catch (e) {  } }

async function start(side, code, db, secret) {
  $("ol-code").textContent = code;
  saveResume({ code, side, secret: secret || null, at: Date.now() });
  info.side = side; info.code = code; info.uid = db.uid; showInfo();
  client = O.makeClient(db, code, side, H.judge, (d) => { state = d; render(d); }, Math.random, showErr);
  try { client.setName(localStorage.getItem("lblia_1h1b_name_v1") || ""); client.setFairy(myFairy().id); } catch (e) {  }
  if (secret) { mySecret = secret.slice(); client.setSecret(mySecret); markSecretDone(); }
  show(side === "host" ? "ol-wait" : "ol-secret");
}
function markSecretDone() {
  $("ol-secret-wait").hidden = false; $("ol-secret-ok").disabled = true; $("ol-secret-random").disabled = true;
  $("ol-my-secret").textContent = mySecret.join(""); secretIn = mySecret.slice(); renderSlots("ol-secret-slots", secretIn);
}
(async () => {
  const sv = loadResume();
  if (!sv || Date.now() - sv.at > 6 * 3600 * 1000) return clearResume();
  try {
    const db = await getDb();
    const room = await db.get("rooms/" + sv.code);
    const mine = room && (sv.side === "host" ? room.hostUid : room.guestUid) === db.uid;
    if (!mine || (room.quit && (room.quit.host || room.quit.guest))) return clearResume();
    await start(sv.side, sv.code, db, sv.secret);
  } catch (e) {  }
})();
$("ol-create").onclick = async () => {
  err(""); $("ol-create").disabled = true;
  try { const db = await getDb(); const code = await O.createRoom(db, db.uid); await start("host", code, db); }
  catch (e) { err(e.message || "うまくいきませんでした"); }
  $("ol-create").disabled = false;
};
$("ol-join").onclick = async () => {
  err(""); const code = $("ol-code-in").value.trim();
  try { const db = await getDb(); await O.joinRoom(db, db.uid, code); await start("guest", code, db); }
  catch (e) { err(e.message || "うまくいきませんでした"); }
};
document.querySelectorAll("[data-ol-quit]").forEach((b) => (b.onclick = () => { if (client) client.leave(); clearResume(); location.href = "online.html"; }));

$("ol-secret-random").onclick = () => { if (mySecret) return; secretIn = H.makeSecret(); cursor.secret = -1; renderSlots("ol-secret-slots", secretIn); markUsed("secret", secretIn); };
$("ol-secret-ok").onclick = () => {
  if (mySecret) return;
  if (!H.isValid(secretIn)) { $("ol-secret-msg").textContent = "4桁の秘密の数字を決めてね"; return; }
  mySecret = secretIn.slice(); client.setSecret(mySecret); markSecretDone();
  const sv = loadResume(); if (sv) saveResume(Object.assign(sv, { secret: mySecret }));
};
$("ol-call").onclick = () => {
  if (!state || !state.myTurn) return;
  if (pmSel >= 0) { pmSel = -1; renderPos(); }
  if (!isFull(guessIn)) { $("ol-play-msg").textContent = "4桁入力してね！"; return; }
  if (client.call(guessIn)) { guessIn = []; cursor.guess = 0; renderSlots("ol-guess-slots", guessIn); markUsed("guess", guessIn); $("ol-play-msg").textContent = ""; }
};
$("ol-giveup").onclick = () => { if (confirm("あきらめますか？（負けになります）")) client.surrender(); };
$("ol-back").onclick = () => { clearResume(); location.href = "online.html"; };

const opp = (d) => (d && d.oppName) || "相手";

const C = window.H1B_CHARS || { FAIRIES: [] };
const SND = window.H1B_SOUND || { play() {}, setEnabled() {}, isEnabled: () => false };
const BGM = window.H1B_BGM || { setScene() {}, setEnabled() {}, jingle() {}, stopJingle() {}, prepareJingles() {} };
function fairyById(id) { return C.FAIRIES.find((f) => f.id === id && f.image) || null; }
function myFairy() { let id = ""; try { id = localStorage.getItem("lblia_1h1b_partner_v1") || ""; } catch (e) {  } return fairyById(id) || C.FAIRIES[0] || { id: "" }; }
function fairyIcon(el, f) {
  el.innerHTML = ""; if (!f || !f.icon) return;
  const img = document.createElement("img"); img.src = f.icon; img.alt = f.name; if (f.iconShift) img.style.transform = f.iconShift; el.appendChild(img);
}
function pickLine(f, kind) {
  const list = ((f.talk && f.talk[kind]) || []).filter((l) => !/\{名前\}/.test(l)).concat(f.lines && f.lines[kind] ? [f.lines[kind]] : []);
  return list.length ? list[Math.floor(Math.random() * list.length)] : "";
}
function renderSound() { const on = SND.isEnabled(); $("ol-sound").textContent = on ? "🔊" : "🔇"; $("ol-sound").setAttribute("aria-label", on ? "音をオフにする" : "音をオンにする"); }
$("ol-sound").onclick = () => { const on = !SND.isEnabled(); SND.setEnabled(on); BGM.setEnabled(on); renderSound(); };
renderSound();
BGM.setScene("main");
let lastSeen = 0;

let diceShown = false;
function showDice(d) {
  show("ol-dice");
  const me = d.dice[info.side], op = d.dice[info.side === "host" ? "guest" : "host"];
  $("ol-dice-opp-name").textContent = opp(d);
  const done = () => {
    $("ol-die-me").textContent = me; $("ol-die-op").textContent = op;
    $("ol-dice-msg").textContent = d.first === info.side ? "あなたが先攻！" : `${opp(d)}が先攻！`;
    $("ol-start").hidden = d.iStarted; $("ol-start-wait").hidden = !d.iStarted;
  };
  if (diceShown) return diceRolled ? done() : undefined;
  diceShown = true; $("ol-start").hidden = true; $("ol-start-wait").hidden = true; $("ol-dice-msg").textContent = "";
  $("ol-roll").hidden = false; $("ol-die-me").textContent = "?"; $("ol-die-op").textContent = "?";
  rollDone = done;
}
let diceRolled = false, rollDone = null;
$("ol-roll").onclick = () => {
  $("ol-roll").hidden = true; diceRolled = true;
  let n = 0; const dm = $("ol-die-me"), dp = $("ol-die-op");
  dm.classList.add("rolling"); dp.classList.add("rolling");
  const spin = setInterval(() => {
    dm.textContent = 1 + Math.floor(Math.random() * 6); dp.textContent = 1 + Math.floor(Math.random() * 6); SND.play("dice");
    if (++n < 12) return;
    clearInterval(spin); dm.classList.remove("rolling"); dp.classList.remove("rolling"); SND.play("diceEnd");
    if (state && state.phase === "dice") showDice(state); else if (rollDone) rollDone();
  }, 70);
};
$("ol-start").onclick = () => { client.start(); $("ol-start").hidden = true; $("ol-start-wait").hidden = false; };

function toast(big, small) {
  const t = $("ol-toast"); t.innerHTML = `${big}<small>${small || ""}</small>`; t.hidden = false;
  clearTimeout(toast.tid); toast.tid = setTimeout(() => { t.hidden = true; }, 2600);
}

function hist(id, list) {
  const ol = $(id); ol.innerHTML = "";
  list.forEach((h, i) => {
    const li = document.createElement("li");
    if (h.result && h.result.hit === 4) li.className = "solved";
    li.innerHTML = h.skip ? `<span class="n">${i + 1}</span><span class="g">時間切れ</span><span class="r">—</span>`
      : `<span class="n">${i + 1}</span><span class="g">${h.guess.join("")}</span><span class="r">${h.result ? `<span class="hit">${h.result.hit}H</span> <span class="blow">${h.result.blow}B</span>` : "判定中…"}</span>`;
    ol.appendChild(li);
  });
  ol.scrollTop = ol.scrollHeight;
}
function stopTimer() { clearInterval(timerId); timerId = null; timerKey = ""; }
function render(d) {
  if (d.phase === "waiting") { show("ol-wait"); return; }
  if (d.left && d.phase !== "over") { stopTimer(); clearResume(); $("ol-result").textContent = "相手がやめました"; $("ol-result-detail").textContent = "相手が「やめる」を押しました。"; show("ol-over"); return; }
  const away = d.oppOnline ? "" : `📡 ${opp(d)}の通信が切れています。戻ってくるのを待っています…`;
  $("ol-away").textContent = away; $("ol-away").hidden = !away;
  if (d.phase === "secret") { show("ol-secret"); return; }
  if (d.phase === "dice") { showDice(d); return; }
  if (d.phase === "play") {
    if ($("ol-play").hidden) {
      BGM.setScene("battle"); BGM.prepareJingles();
      fairyIcon($("ol-fairy-me"), myFairy()); fairyIcon($("ol-fairy-op"), fairyById(d.oppFairy));
      if (d.moves.length === 0) toast(d.myTurn ? "あなたが先攻！" : `${opp(d)}が先攻！`, d.myTurn ? "数字を入れてコールしよう" : "相手のコールを待とう");
      lastSeen = d.moves.length;
      timerKey = "start";
    }
    show("ol-play");
    for (; lastSeen < d.moves.length; lastSeen++) { const mv = d.moves[lastSeen]; if (mv.skip) SND.play("timeout"); else if (mv.result) SND.play(mv.result.hit === 4 ? "correct" : mv.by === info.side ? "result" : "cpu", mv.result.hit); else break; }
    $("ol-round").textContent = `ラウンド ${d.round}`;
    $("ol-turn").textContent = d.myTurn ? "あなたのターン" : d.waitingJudge ? "判定中…" : `${opp(d)}が考え中…`;
    $("ol-hist-op-title").textContent = `${opp(d)}のコール`;
    $("ol-call").disabled = !d.myTurn;
    hist("ol-hist-me", d.myHist); hist("ol-hist-op", d.oppHist);
    const key = d.myTurn ? "t" + d.moves.length : "";
    if (key !== timerKey) {
      stopTimer(); timerKey = key;
      if (key) {
        timeLeft = TURN_SECONDS; $("ol-timer").textContent = "⏱ " + timeLeft;
        timerId = setInterval(() => { timeLeft--; $("ol-timer").textContent = "⏱ " + timeLeft; if (timeLeft > 0 && timeLeft <= 5) SND.play("tick"); if (timeLeft <= 0) { stopTimer(); guessIn = []; cursor.guess = 0; renderSlots("ol-guess-slots", guessIn); client.skip(); $("ol-play-msg").textContent = "時間切れ！ターンはスキップ"; } }, 1000);
      } else $("ol-timer").textContent = "⏱ --";
    }
    return;
  }
  if (d.phase === "over") {
    stopTimer(); clearResume(); $("ol-away").hidden = true;
    if ($("ol-over").hidden) {
      recordOnline(d);
      setTimeout(() => { if (d.outcome === "draw") SND.play("draw"); else if (SND.isEnabled()) BGM.jingle(d.outcome); }, 300);
      const f = myFairy();
      if (f.image) { $("ol-result-fairy").src = f.image; $("ol-result-fairy").alt = f.name; }
      $("ol-result-line").textContent = f.image ? pickLine(f, d.outcome) : "";
    }
    $("ol-result").textContent = { win: "🎉 勝ち！", lose: "負け…", draw: "引き分け" }[d.outcome];
    hist("ol-over-me", d.myHist || []); hist("ol-over-op", d.oppHist || []); $("ol-over-op-title").textContent = `${opp(d)}のコール`;
    $("ol-result-detail").textContent = d.oppSecret ? `${opp(d)}の数字は ${d.oppSecret}（ラウンド ${Math.max(1, Math.ceil(d.moves.length / 2))}）` : "相手の数字を受け取っています…";
    show("ol-over");
  }
}
function recordOnline(d) {
  const KEY = "lblia_1h1b_online_record_v1";
  try {
    const r = JSON.parse(localStorage.getItem(KEY) || "{}") || {};
    const id = `${info.code}|${d.moves.length}|${d.outcome}`;
    if (r.last === id || !d.outcome) return;
    r.last = id; r[d.outcome] = (r[d.outcome] || 0) + 1;
    const mine = (d.myHist || []).filter((h) => h.result), solved = mine.some((h) => h.result.hit === 4);
    if (solved) { r.solved = (r.solved || 0) + 1; r.moves = (r.moves || 0) + mine.length; r.best = r.best ? Math.min(r.best, mine.length) : mine.length; }
    const nm = opp(d); r.byName = r.byName || {}; const b = r.byName[nm] || (r.byName[nm] = { win: 0, lose: 0, draw: 0 }); b[d.outcome]++;
    const line = (h) => h.skip ? "時間切れ" : h.guess.join("") + (h.result ? ` ${h.result.hit}H${h.result.blow}B` : "");
    r.recent = [{ t: Date.now(), k: "online", opp: nm, o: d.outcome, m: mine.length, s: solved, me: (d.myHist || []).map(line), op: (d.oppHist || []).map(line), ans: d.oppSecret || "" }].concat(r.recent || []).slice(0, 30);
    localStorage.setItem(KEY, JSON.stringify(r));
  } catch (e) {  }
}
window.__ol = { state: () => state };
