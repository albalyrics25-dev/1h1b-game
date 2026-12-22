const T = window.H1B_TOURNEY, C = window.H1B_CHARS;
const $ = (id) => document.getElementById(id);
const FB = "https://www.gstatic.com/firebasejs/10.12.2/";
const STATS_KEY = "lblia_1h1b_stats_v1", NAME_KEY = "lblia_1h1b_name_v1", PARTNER_KEY = "lblia_1h1b_partner_v1", DIRTY_KEY = "lblia_1h1b_cloud_dirty_v1";
const ls = { get: (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) {  } } };
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

async function firebaseBackend(config) {
  const [{ initializeApp }, A, D, F] = await Promise.all([import(FB + "firebase-app.js"), import(FB + "firebase-auth.js"), import(FB + "firebase-database.js"), import(FB + "firebase-functions.js")]);
  const app = initializeApp(config);
  const auth = A.getAuth(app); await auth.authStateReady();
  const u = auth.currentUser;
  const db = D.getDatabase(app), fn = F.getFunctions(app, "asia-southeast1");
  let offset = 0; D.onValue(D.ref(db, ".info/serverTimeOffset"), (s) => { offset = s.val() || 0; });
  return {
    uid: u ? u.uid : null, google: !!(u && !u.isAnonymous),
    now: () => Date.now() + offset,
    call: async (name, data) => { try { return (await F.httpsCallable(fn, name)(data)).data; } catch (e) { throw new Error(e.message || String(e)); } },
    watch: (p, cb) => D.onValue(D.ref(db, p), (s) => cb(s.val()), () => cb(null))
  };
}
function backend() {
  if (window.__T_TEST) return window.__T_TEST();
  if (!window.H1B_FIREBASE_CONFIG) return Promise.reject(new Error("準備中です"));
  return firebaseBackend(window.H1B_FIREBASE_CONFIG);
}

let B = null, pub = null, myQual = null, champ = null, week = null, busy = false;
const unsub = [];
function info(t) { $("t-info").textContent = t || ""; }
function err(t) { $("t-err").textContent = t || ""; if (t) { try { $("t-err").scrollIntoView({ behavior: "smooth", block: "center" }); } catch (e) {  } } }
function coins() { try { return (JSON.parse(ls.get(STATS_KEY)) || {}).coins || 0; } catch (e) { return 0; } }
function payFee() {
  try { const st = JSON.parse(ls.get(STATS_KEY)) || {}; st.coins = Math.max(0, (st.coins || 0) - T.CFG.fee); st.tourney = st.tourney || {}; st.tourney[week] = "entered"; ls.set(STATS_KEY, JSON.stringify(st)); ls.set(DIRTY_KEY, "1"); } catch (e) {  }
}
function nameOf(uid) { return (pub && pub.entries && pub.entries[uid] && pub.entries[uid].name) || "―"; }
const fmt = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60; return (h ? h + ":" + String(m).padStart(2, "0") : m) + ":" + String(x).padStart(2, "0"); };
const fmtLong = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)); const d = Math.floor(s / 86400); return d ? `${d}日 ${fmt(ms - d * 86400000)}` : fmt(ms); };
async function act(name, data) {
  if (busy) return null; busy = true; err("");
  try { return await B.call(name, data); } catch (e) { err(e.message); return null; } finally { busy = false; }
}

const inputs = { qual: [], secret: [], guess: [] };
const slotIds = { qual: "t-qual-slots", secret: "t-secret-slots", guess: "t-guess-slots" };
const msgIds = { qual: "t-qual-msg", secret: "t-secret-msg", guess: "t-guess-msg" };
const cursor = { qual: 0, secret: 0, guess: 0 };
const filledN = (a) => a.filter((v) => v !== undefined).length;
const nextEmpty = (a, from) => { for (let i = from; i < 4; i++) if (a[i] === undefined) return i; for (let i = 0; i < from; i++) if (a[i] === undefined) return i; return -1; };
const trimA = (a) => { while (a.length && a[a.length - 1] === undefined) a.pop(); };
function renderSlots(kind) {
  const box = $(slotIds[kind]); box.innerHTML = ""; const a = inputs[kind];
  if (cursor[kind] >= 0 && a[cursor[kind]] === undefined && filledN(a) >= 4) cursor[kind] = -1;
  for (let i = 0; i < 4; i++) {
    const d = document.createElement("button"); d.type = "button";
    d.className = "slot" + (a[i] === undefined ? " empty" : "") + (i === cursor[kind] ? " cur" : "");
    d.textContent = a[i] ?? "＿";
    d.onclick = () => { cursor[kind] = cursor[kind] === i ? -1 : i; renderSlots(kind); };
    box.appendChild(d);
  }
  document.querySelectorAll(`[data-t-keypad="${kind}"] button[data-n]`).forEach((b) => b.classList.toggle("used", a.includes(Number(b.dataset.n))));
}
function keypad(kind) {
  const pad = document.querySelector(`[data-t-keypad="${kind}"]`), msg = (t) => { $(msgIds[kind]).textContent = t; };
  [1, 2, 3, 4, 5, 6, 7, 8, 9, 0].forEach((n) => {
    const b = document.createElement("button"); b.type = "button"; b.textContent = n; b.dataset.n = n;
    b.onclick = () => {
      const a = inputs[kind]; let pos = cursor[kind];
      if (pos < 0 || pos >= 4) pos = nextEmpty(a, 0);
      if (pos < 0) return msg("4桁まで入力できます（変えたいときは枠をタップ）");
      if (a.some((v, i) => v === n && i !== pos)) return msg("同じ数字は使えません");
      if (pos === 0 && n === 0) return msg("先頭に0は使えません");
      a[pos] = n; cursor[kind] = nextEmpty(a, pos + 1); msg(""); renderSlots(kind);
    };
    pad.appendChild(b);
  });
  const back = document.createElement("button"); back.type = "button"; back.textContent = "↩ 1つ消す"; back.className = "wide";
  back.onclick = () => {
    const a = inputs[kind]; if (!filledN(a)) return;
    let pos = cursor[kind];
    if (!(pos >= 0 && a[pos] !== undefined)) { pos = -1; a.forEach((v, k) => { if (v !== undefined) pos = k; }); }
    a[pos] = undefined; trimA(a); cursor[kind] = pos; renderSlots(kind);
  };
  const clear = document.createElement("button"); clear.type = "button"; clear.textContent = "全消し"; clear.className = "wide clear";
  clear.onclick = () => { inputs[kind].length = 0; cursor[kind] = 0; renderSlots(kind); };
  pad.append(back, clear); renderSlots(kind);
}
["qual", "secret", "guess"].forEach(keypad);
const resetInput = (kind) => { inputs[kind].length = 0; cursor[kind] = 0; renderSlots(kind); };

const memoState = {};
function buildMemo(kind) {
  const st = memoState[kind] = { pos: [], sel: -1 };
  const box = $(`t-${kind}-memo`); box.innerHTML = "";
  for (let n = 0; n <= 9; n++) {
    const b = document.createElement("button"); b.type = "button"; b.className = "memo-cell"; b.dataset.state = "";
    b.innerHTML = `<span class="d">${n}</span><span class="m"></span>`;
    b.onclick = () => {
      if (st.sel >= 0) { if (st.pos[st.sel] === n) st.pos[st.sel] = undefined; else { st.pos.forEach((v, k) => { if (v === n && k !== st.sel) st.pos[k] = undefined; }); st.pos[st.sel] = n; } st.sel = -1; renderPos(kind); return; }
      const next = { "": "ok", ok: "ng", ng: "" }[b.dataset.state];
      b.dataset.state = next; b.className = "memo-cell" + (next ? " " + next : "");
      b.querySelector(".m").textContent = { "": "", ok: "○", ng: "×" }[next];
    };
    box.appendChild(b);
  }
  $(`t-${kind}-pm-use`).onclick = () => {
    if (!st.pos.some((v) => v !== undefined)) { $(msgIds[kind]).textContent = "場所の予想に数字を入れてね"; return; }
    const a = inputs[kind]; a.length = 0; st.pos.slice(0, 4).forEach((v, i) => { a[i] = v; }); trimA(a);
    cursor[kind] = nextEmpty(a, 0); st.sel = -1; renderPos(kind);
    $(msgIds[kind]).textContent = filledN(a) === 4 ? "" : "空いている枠に数字を入れてね"; renderSlots(kind);
  };
  renderPos(kind);
}
function renderPos(kind) {
  const st = memoState[kind], box = $(`t-${kind}-pm-cells`); box.innerHTML = "";
  for (let i = 0; i < 4; i++) {
    const b = document.createElement("button"); b.type = "button";
    b.className = "pm-cell" + (st.pos[i] === undefined ? " empty" : "") + (i === st.sel ? " sel" : "");
    b.textContent = st.pos[i] ?? "?"; b.setAttribute("aria-label", `${i + 1}桁目の予想`);
    b.onclick = () => { st.sel = st.sel === i ? -1 : i; renderPos(kind); };
    box.appendChild(b);
  }
  const row = $(`t-${kind}-memo`); row.classList.toggle("picking", st.sel >= 0);
  $(`t-${kind}-memo-title`).hidden = st.sel >= 0; $(`t-${kind}-memo-hint`).hidden = st.sel < 0;
  row.querySelectorAll(".memo-cell").forEach((c, d) => { c.disabled = st.sel === 0 && d === 0; c.classList.toggle("chosen", st.sel >= 0 && st.pos[st.sel] === d); });
}
buildMemo("qual"); buildMemo("guess");
const take = (kind) => { const a = inputs[kind]; if (filledN(a) !== 4 || a.length !== 4) { $(msgIds[kind]).textContent = "4けた入れてね"; return null; } return a.join(""); };

function show(id) { ["t-login", "t-qual", "t-main", "t-match"].forEach((s) => { $(s).hidden = s !== id; }); }
let view = "auto";
function myMatch() {
  if (!pub || !pub.matches || !B.uid) return null;
  const ms = Object.values(pub.matches).filter((m) => m.a === B.uid || m.b === B.uid).sort((x, y) => y.round - x.round);
  return ms[0] || null;
}
function phaseNow() { return T.phase(B.now(), pub); }

function render() {
  if (!B) return;
  const w = T.weekOf(B.now()), ph = phaseNow();
  const d = new Date(w.mainAt + 9 * 3600000);
  $("t-when").textContent = `${d.getUTCMonth() + 1}月${d.getUTCDate()}日（土）${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")} 本戦`;
  document.querySelectorAll(".t-main-time").forEach((e) => { e.textContent = `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`; });
  if (ph === "soon") {
    const nd = T.nextDate(B.now()), hm = `${String(T.CFG.hour).padStart(2, "0")}:${String(T.CFG.minute).padStart(2, "0")}`;
    if (nd) {
      const open = Date.parse(nd + "T00:00:00+09:00") - 6 * 86400000;
      const od = new Date(open + 9 * 3600000);
      $("t-when").textContent = `次の大会：${Number(nd.slice(5, 7))}月${Number(nd.slice(8))}日（土）${hm} 本戦`;
      $("t-phase").textContent = "予選は準備中";
      $("t-count").textContent = `予選の受付は ${od.getUTCMonth() + 1}月${od.getUTCDate()}日（日）0:00 から`;
    } else {
      $("t-when").textContent = ""; $("t-phase").textContent = "次の大会は準備中";
      $("t-count").textContent = "日にちが決まったらお知らせします";
    }
    show("t-qual"); $("t-enter-box").hidden = true; $("t-qual-start-box").hidden = true; $("t-qual-play").hidden = true; $("t-qual-done").hidden = true;
    $("t-rank").innerHTML = "<li>予選が始まったら、ここに順位が出ます</li>"; $("t-rank-note").textContent = "";
    return;
  }
  $("t-phase").textContent = { qual: "予選の受付中", closed: "予選は締め切り・まもなく本戦", main: "本戦中", done: "大会は終わりました" }[ph];
  $("t-count").textContent = ph === "qual" ? `締め切りまで ${fmtLong(w.closeAt - B.now())}` : ph === "closed" ? `本戦まで ${fmt(w.mainAt - B.now())}` : "";
  if (!B.google) { show("t-login"); return; }
  if (ph === "qual" || ph === "closed" || !(pub && pub.bracket)) { renderQual(ph); show("t-qual"); return; }
  const m = myMatch();
  if (m && m.id + m.game !== lastMatchKey) { lastMatchKey = m.id + m.game; buildMemo("guess"); resetInput("guess"); if (m.status !== "over") view = "auto"; }
  if (m && view === "auto" && (m.status !== "over" || shownOver !== m.id)) { renderMatch(m); show("t-match"); return; }
  renderBracket(); show("t-main");
}
let shownOver = "", lastMatchKey = "";

function renderQual(ph) {
  const e = pub && pub.entries && pub.entries[B.uid];
  $("t-enter-box").hidden = !!e || ph !== "qual";
  $("t-enter").disabled = coins() < T.CFG.fee;
  $("t-coins").textContent = coins() < T.CFG.fee ? `コインが足りません（持っている🪙${coins()}）。進級や広告でもらえるよ` : `持っているコイン 🪙${coins()}`;
  const started = !!(myQual && myQual.start);
  $("t-qual-start-box").hidden = !(e && !e.done && !started && ph === "qual");
  $("t-qual-play").hidden = !(e && !e.done && started && ph === "qual");
  $("t-qual-done").hidden = !(e && e.done);
  if (e && !e.done && started) {
    $("t-qual-clock").textContent = fmt(B.now() - myQual.start);
    const g = T.arr(myQual.guesses);
    $("t-qual-hist").innerHTML = g.map((x, i) => `<li><span>${i + 1}. ${esc(x.g)}</span><span class="r">${x.h}H ${x.b}B</span></li>`).join("");
  }
  const rk = T.ranking(pub);
  if (e && e.done) {
    $("t-qual-result").textContent = `${e.moves}手・${fmt(e.ms)}`;
    const place = rk.findIndex((x) => x.uid === B.uid) + 1;
    const pass = place && place <= T.CFG.size;
    $("t-qual-place").textContent = !place ? "" : ph === "qual"
      ? (pass ? `いまは本戦に進める順位です（上位${T.CFG.size}人）。締め切りまでに順位が下がることもあります` : `いまは本戦に進める順位の外です（上位${T.CFG.size}人が本戦）`)
      : (pass ? `🎉 予選通過！ 土曜 ${String(T.CFG.hour).padStart(2, "0")}:${String(T.CFG.minute).padStart(2, "0")} の本戦に来てね` : "予選通過ならず。次の大会でまた挑戦してね");
  }
  $("t-rank").innerHTML = e && e.done ? "" : "<li>クリアすると、本戦に進めるかどうかがここに出ます</li>";
  const nowMs = B.now(), seen = Object.values((pub && pub.entries) || {}).filter((x) => (x.at || 0) <= nowMs);
  $("t-rank-note").textContent = `参加 ${seen.length}人・クリア ${seen.filter((x) => x.done && (x.at || 0) + (x.ms || 0) <= nowMs).length}人`;
}

function renderBracket() {
  const br = pub.bracket || {}, rounds = T.arr(br.rounds).map(T.arr);
  $("t-champ").hidden = !(pub.status === "done");
  $("t-champ-name").textContent = pub.champion ? pub.champion.name : "（参加者がいませんでした）";
  const m = myMatch();
  $("t-go-match").hidden = !(m && m.status !== "over");
  const finalist = T.arr(pub.seeds).includes(B.uid);
  $("t-main-closed").hidden = finalist;
  if (!finalist) {
    $("t-main-closed-text").textContent = pub.status === "done" ? "今回の大会は終わりました。本戦のトーナメントは、予選を通過した人だけが見られます。次の大会でまた挑戦してね！" : "いま本戦の最中です。本戦のトーナメントは、予選を通過した人だけが見られます。";
    $("t-bracket").innerHTML = ""; return;
  }
  $("t-bracket").innerHTML = rounds.map((ids, r) => `<div class="t-round"><h4>${T.roundName(r, br.size)}</h4>${ids.map((id) => {
    const x = pub.matches[id]; if (!x) return "";
    const p = (s) => { const uid = x[s]; const cls = x.status === "over" ? (x.winner === s ? "win" : "lose") : ""; return `<div class="p ${cls}"><span>${uid ? esc(nameOf(uid)) : "（なし）"}</span><span>${x.winner === s ? "勝ち" : ""}</span></div>`; };
    const st = x.status === "over" ? { solved: "", surrender: "あきらめ", noshow: "不戦勝（来なかった）", noshow_both: "2人とも来なかったため予選の順位で", bye: "不戦勝", draws: "引き分けが続いたため予選の順位で" }[x.reason] || "" : x.status === "play" ? `対戦中（${x.game > 1 ? x.game + "試合目" : ""}）` : "数字を決めているところ";
    return `<div class="t-match${x.a === B.uid || x.b === B.uid ? " mine" : ""}">${p("a")}${p("b")}<div class="st">${st}</div></div>`;
  }).join("")}</div>`).join("");
}

function secretKey(m) { return `lblia_1h1b_t_secret_${pub.week}_${m.id}_${m.game}`; }
function renderMatch(m) {
  const v = T.view(m, B.uid), opp = nameOf(v.opp), rounds = T.arr(pub.bracket.rounds).length;
  $("t-m-title").textContent = `${T.roundName(m.round, pub.bracket.size)}${m.game > 1 ? `（${m.game}試合目）` : ""}　vs ${opp}`;
  $("t-m-secret").hidden = !(v.status === "secret" && !v.iReady);
  $("t-m-play").hidden = v.status !== "play";
  $("t-m-over").hidden = v.status !== "over";
  $("t-m-wait").hidden = !(v.status === "secret" && v.iReady);
  $("t-m-wait").textContent = `${opp}さんが数字を決めるのを待っています…（あと ${fmt(m.deadline - B.now())}。来なければ不戦勝）`;
  $("t-m-turn").className = "t-turn" + (v.myTurn ? " me" : "");
  if (v.status === "secret") $("t-m-turn").textContent = v.iReady ? "" : `のこり ${fmt(m.deadline - B.now())}`;
  if (v.status === "play") {
    const left = m.turnDeadline - B.now();
    $("t-m-turn").textContent = v.myTurn ? `あなたのターン ⏱ ${Math.max(0, Math.ceil((left - 5000) / 1000))}` : `${opp}さんのターン`;
    $("t-my-secret").textContent = ls.get(secretKey(m)) || "（この端末では見られません）";
    const li = (x) => (x.skip ? "<li><span>時間切れ</span></li>" : `<li><span>${esc(x.g)}</span><span class="r">${x.h}H ${x.b}B</span></li>`);
    $("t-m-me").innerHTML = v.mine.map(li).join(""); $("t-m-op").innerHTML = v.theirs.map(li).join("");
    $("t-m-op-title").textContent = `${opp}のコール`;
    $("t-call").disabled = !v.myTurn;
    if (left < -3000) poke();
  }
  if (v.status === "secret" && m.deadline - B.now() < -3000) poke();
  if (v.status === "over") {
    $("t-m-result").textContent = v.winner === "me" ? "🎉 勝ち！" : "負け…";
    const last = v.games[v.games.length - 1];
    const os = last && last.secrets ? last.secrets[v.side === "a" ? "b" : "a"] : null;
    $("t-m-result-note").textContent = (v.winner === "me" ? (pub.status === "done" ? "優勝！ 次の大会まで首席です👑" : "次の試合が始まるまで待っていてね") : "おつかれさま！ 組み合わせで続きを見られます") + (os ? `（相手の数字は ${os}）` : "");
  }
}
let lastPoke = 0;
function poke() { if (Date.now() - lastPoke < 6000) return; lastPoke = Date.now(); B.call("tPoke", {}).catch(() => {}); }

$("t-enter").onclick = async () => {
  if (coins() < T.CFG.fee) return;
  let fairy = ls.get(PARTNER_KEY) || "";
  const r = await act("tEnter", { name: ls.get(NAME_KEY) || "生徒", fairy });
  if (r) { payFee(); render(); }
};
$("t-qual-start").onclick = async () => { const r = await act("tQualStart", {}); if (r) render(); };
$("t-qual-call").onclick = async () => {
  const g = take("qual"); if (!g) return;
  const r = await act("tQualGuess", { guess: g });
  if (r) { resetInput("qual"); $("t-qual-msg").textContent = r.done ? "🎉 当たり！" : `${r.hit}H ${r.blow}B`; }
};
$("t-secret-random").onclick = () => { inputs.secret = T.randomSecret().split("").map(Number); cursor.secret = -1; renderSlots("secret"); };
$("t-secret-ok").onclick = async () => {
  const m = myMatch(); const s = take("secret"); if (!m || !s) return;
  ls.set(secretKey(m), s);
  const r = await act("tSecret", { match: m.id, secret: s });
  if (r) resetInput("secret");
};
$("t-call").onclick = async () => {
  const m = myMatch(); const g = take("guess"); if (!m || !g) return;
  const r = await act("tCall", { match: m.id, guess: g });
  if (r) { resetInput("guess"); $("t-guess-msg").textContent = ""; }
};
$("t-giveup").onclick = async () => { const m = myMatch(); if (m && confirm("あきらめると負けになります。いいですか？")) await act("tSurrender", { match: m.id }); };
$("t-to-bracket").onclick = () => { view = "bracket"; const m = myMatch(); if (m && m.status === "over") shownOver = m.id; render(); };
$("t-go-match").onclick = () => { view = "auto"; render(); };

function watchWeek() {
  const wk = T.weekOf(B.now()).week; if (wk === week) return;
  week = wk; unsub.splice(0).forEach((u) => { try { u(); } catch (e) {  } });
  pub = null; myQual = null;
  unsub.push(B.watch(`t/${week}/pub`, (v) => { pub = v || { week, entries: {} }; render(); }));
  if (B.uid) unsub.push(B.watch(`t/${week}/priv/qual/${B.uid}`, (v) => { myQual = v; render(); }));
}
(async () => {
  try { B = await backend(); } catch (e) { err(e.message); return; }
  info(`ID:${(B.uid || "-").slice(0, 5)}`);
  B.watch("t/champion", (v) => { champ = v; if (B.uid) ls.set("lblia_1h1b_champion_v1", JSON.stringify({ me: !!(v && v.uid === B.uid), week: (v && v.week) || "", name: (v && v.name) || "" })); });
  watchWeek(); render();
  setInterval(() => { watchWeek(); render(); }, 500);
  setInterval(() => { if (pub && pub.status === "main") poke(); }, 3000);
})();
