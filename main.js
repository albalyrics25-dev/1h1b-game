(function () {
  "use strict";
  const H = window.H1B;
  const $ = (id) => document.getElementById(id);
  const TURN_SECONDS = 60;
  const CPU_THINK_MS = 900;
  const STATS_KEY = "lblia_1h1b_stats_v1";
  const PARTNER_KEY = "lblia_1h1b_partner_v1";
  const C = window.H1B_CHARS;
  const FEEDBACK_URL = "https://docs.google.com/forms/d/e/1FAIpQLScvvz28U3uoSHag8P7O8I6kNaXPeHzBkB5ozZs5PR_6K0dHjw/viewform";
  const SND = window.H1B_SOUND || { play() {}, setEnabled() {}, isEnabled: () => false };
  const BGM = window.H1B_BGM || { setScene() {}, setEnabled() {}, isEnabled: () => false, duck() {}, jingle() {}, stopJingle() {}, prepareJingles() {} };

  function loadPartnerId() {
    try { return localStorage.getItem(PARTNER_KEY); } catch (e) { return null; }
  }
  let partnerId = loadPartnerId();
  function partner() {
    return C.FAIRIES.find((f) => f.id === partnerId && !isLocked(f)) || C.FAIRIES[0];
  }
  function savePartner(id) {
    partnerId = id;
    try { localStorage.setItem(PARTNER_KEY, id); } catch (e) {  }
  }
  const AVATAR_KEY = "lblia_1h1b_avatar_v1";
  let avatarId = null;
  try { avatarId = localStorage.getItem(AVATAR_KEY); } catch (e) {  }
  function playerAvatar() { return (C.PLAYERS || []).find((p) => p.id === avatarId) || null; }
  function saveAvatar(id) {
    avatarId = id;
    try { localStorage.setItem(AVATAR_KEY, id); } catch (e) {  }
  }
  let setupFlow = false;
  function setupNext() {
    if (!howtoSeen) return show("howto");
    if (!playerAvatar()) return show("avatar");
    if (!nameAsked()) return show("name");
    if (!partnerId) return show("partner");
    setupFlow = false;
    show("room");
  }
  const NAME_KEY = "lblia_1h1b_name_v1";
  const NAME_ASKED_KEY = "lblia_1h1b_name_asked_v1";
  function playerName() { try { return localStorage.getItem(NAME_KEY) || ""; } catch (e) { return ""; } }
  function nameAsked() { try { return localStorage.getItem(NAME_ASKED_KEY) === "yes"; } catch (e) { return true; } }
  function saveName(name) {
    try { localStorage.setItem(NAME_ASKED_KEY, "yes"); if (name) localStorage.setItem(NAME_KEY, name); else localStorage.removeItem(NAME_KEY); } catch (e) {  }
  }
  function say(p, scene, base) {
    const n = playerName();
    let list = [].concat(base ? [base] : [], (p.talk && p.talk[scene]) || []);
    if (!n) list = list.filter((t) => !t.includes("{名前}"));
    if (!list.length) return base || p.greeting || "";
    const t = list[Math.floor(Math.random() * list.length)];
    return t.replace(/\{名前\}/g, n);
  }
  function sayNamed(p, scene, base) {
    const n = playerName(), list = (p.talk && p.talk[scene]) || [];
    const named = list.filter((t) => t.includes("{名前}"));
    if (n && named.length) return named[Math.floor(Math.random() * named.length)].replace(/\{名前\}/g, n);
    return say(p, scene, base);
  }
  function timeScene() { const h = new Date().getHours(); return h >= 5 && h <= 10 ? "morning" : h >= 11 && h <= 17 ? "noon" : "night"; }
  function greet(p) {
    if (hasBond(p.id, "secret") && Math.random() < 0.15) return (C.BOND_SECRET[p.id] || "").replace(/\{名前\}/g, playerName() || "あなた");
    return Math.random() < 0.35 ? say(p, timeScene()) : say(p, "greet", p.greeting);
  }
  const LAST_VISIT_KEY = "lblia_1h1b_last_visit_v1";
  const longTimeNoSee = (() => {
    let last = 0; try { last = Number(localStorage.getItem(LAST_VISIT_KEY)) || 0; localStorage.setItem(LAST_VISIT_KEY, String(Date.now())); } catch (e) {  }
    return last > 0 && Date.now() - last >= 3 * 24 * 60 * 60 * 1000;
  })();
  let longTimeShown = false;
  let backFromPlay = false;

  function rankFor(wins) { let r = C.RANKS[0]; C.RANKS.forEach((x) => { if (wins >= x.min) r = x; }); return r; }
  function bondCount(id, st) { st = st || loadStats(); return ((st.bond || {})[id]) || 0; }
  function bondNext(n) { return C.BOND_REWARDS.find((r) => r.at > n) || null; }
  function hasBond(id, rewardId, st) { const r = C.BOND_REWARDS.find((x) => x.id === rewardId); return !!r && r.ready && bondCount(id, st) >= r.at; }
  function nextRank(wins) { return C.RANKS.find((x) => x.min > wins) || null; }
  function gradeOf(st) {
    st = st || loadStats();
    if (typeof st.grade === "number") return Math.min(st.grade, C.RANKS.length - 1);
    return C.RANKS.indexOf(rankFor(schoolPoints(st)));
  }
  function rankOf(st) { return C.RANKS[gradeOf(st)]; }
  function isChampion() { try { return !!(JSON.parse(localStorage.getItem("lblia_1h1b_champion_v1")) || {}).me; } catch (e) { return false; } }
  const SHUSEKI = { name: "首席", badge: "👑", frame: "rainbow" };
  window.addEventListener("h1b-champion", () => { try { renderProfile(); } catch (e) {  } });
  function nextGrade(st) { return C.RANKS[gradeOf(st) + 1] || null; }
  function testReady(st) { st = st || loadStats(); const nx = nextGrade(st); return !!nx && schoolPoints(st) >= nx.min; }
  function teacherFor(st) {
    const g = gradeOf(st), t = C.TEACHER.tests[Math.min(g, C.TEACHER.tests.length - 1)];
    const nx = C.RANKS[g + 1];
    return Object.assign({}, C.TEACHER, { level: t.level, levelLabel: t.levelLabel, appear: nx ? `${nx.name}への進級テストを始めます。落ち着いていきましょう。` : C.TEACHER.appear, test: true });
  }
  function schoolPoints(st) {
    st = st || loadStats(); let pts = 0;
    Object.entries(st.rankWins || st.byOpp || {}).forEach(([id, r]) => { pts += (typeof r === "number" ? r : (r.win || 0)) * (C.WIN_POINTS[id] || 1); });
    return pts;
  }
  const DAILY_LIMIT = 10, DAY_START_HOUR = 4;
  const ONLINE_KEY = "lblia_1h1b_online_record_v1";
  function today() { const d = new Date(Date.now() - DAY_START_HOUR * 3600 * 1000); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; }
  function dailyCount(st) { st = st || loadStats(); return st.daily && st.daily.day === today() ? st.daily.count : 0; }

  function kanonWins(st) { return (((st || loadStats()).byOpp || {}).soft_true || {}).win || 0; }
  function hasKanon(id, st) { const r = C.KANON_REWARDS.find((x) => x.id === id); return !!r && kanonWins(st) >= r.at; }
  function opponentById(id) { if (id === "teacher") return teacherFor(); return C.OPPONENTS.find((o) => o.id === id) || C.OPPONENTS[0]; }
  function oldUnlocked(o, st) {
    if (!o.unlock) return true;
    const rec = st.byOpp[o.unlock.opponent];
    if (o.unlock.streak) return !!rec && (rec.bestStreak || 0) >= o.unlock.streak;
    return !!rec && rec.win >= o.unlock.wins;
  }
  function isUnlocked(o, st) {
    st = st || loadStats();
    if ((st.keepUnlocked || {})[o.id]) return true;
    return gradeOf(st) >= (C.OPP_GRADE[o.id] || 0);
  }
  function unlockText(o) { return `${C.RANKS[C.OPP_GRADE[o.id] || 0].name}になると登場`; }

  function isLocked(f) { return !!f.locked && !((loadStats().fairy || {})[f.id]); }
  function figureCount(st) { return C.FAIRIES.filter((f) => C.FIGURES[f.id] && hasBond(f.id, "figure", st)).length; }
  function meetReady(f, st) {
    const m = f.meet; if (!m) return false;
    if (rankOf(st).min < m.rank || figureCount(st) < m.figures) return false;
    return !m.beat || ((st.byOpp[m.beat] || {}).win || 0) > 0;
  }
  function checkNewFairies() {
    const st = loadStats(), got = st.fairy || {};
    const arrived = C.FAIRIES.filter((f) => f.locked && !got[f.id] && meetReady(f, st));
    if (!arrived.length) return [];
    st.fairy = Object.assign({}, got); arrived.forEach((f) => { st.fairy[f.id] = true; }); saveStats(st);
    return arrived;
  }
  function showFairyArrive(list) {
    showArrive(list.map((f) => ({ image: f.image, alt: f.name, title: `✦ ${f.element}の妖精 ✦`, name: `「${f.name}」が舞い降りた！`, line: f.greeting, note: "「妖精」の画面で、パートナーに選べるようになりました。", color: f.color })));
  }
  function showArrive(list) {
    if (!list.length) return;
    const a = list[0], ov = $("fairy-arrive");
    const old = $("fa-img"), img = old.cloneNode(false); img.src = a.image; img.alt = a.alt; old.replaceWith(img);
    $("fa-title").textContent = a.title; $("fa-name").textContent = a.name; $("fa-line").textContent = a.line; $("fa-note").textContent = a.note;
    ov.style.setProperty("--c", a.color); ov.hidden = false;
    try { BGM.jingle("chest"); } catch (e) {  }
    $("fa-ok").onclick = () => { ov.hidden = true; showArrive(list.slice(1)); };
  }
  let pendingOpp = [];
  function showOppArrive() {
    if (!pendingOpp.length) return;
    const list = pendingOpp.filter((o) => o.full); pendingOpp = [];
    showArrive(list.map((o) => ({ image: o.full, alt: o.name, title: o.hidden ? "✦ 隠しボス ✦" : "✦ 新しい対戦相手 ✦", name: o.hidden ? `「${o.name}」が解放された！` : `「${o.name}」が現れた！`, line: o.appear || "", note: "「学校へ行く」で対戦できるよ。", color: o.color })));
  }

  function renderAvatar(el, ch, mode = "face") {
    el.style.setProperty("--c", ch.color);
    el.textContent = "";
    el.classList.toggle("is-stand", !!(ch.image && mode === "stand"));
    el.classList.toggle("has-img", !!ch.image);
    if (ch.image) {
      const img = document.createElement("img");
      img.src = ch.image; img.alt = ch.name; img.draggable = false;
      if (mode === "face" && ch.icon && ch.iconFace) {
        const f = ch.iconFace;
        img.src = ch.icon; img.className = "face";
        img.style.width = f.zoom * 100 + "%";
        img.style.left = 50 - f.x * f.zoom * 100 + "%";
        img.style.top = 50 - f.y * f.zoom * 100 * f.aspect + "%";
      } else if (mode === "face" && ch.icon) {
        img.src = ch.icon; img.className = "icon";
        if (ch.iconShift) img.style.transform = ch.iconShift;
      } else if (mode === "face" && ch.face) {
        const f = ch.face, aspect = 724 / 543;
        img.className = "face";
        img.style.width = f.zoom * 100 + "%";
        img.style.left = 50 - f.x * f.zoom * 100 + "%";
        img.style.top = 50 - f.y * f.zoom * 100 * aspect + "%";
      }
      el.appendChild(img);
    } else {
      el.textContent = ch.mark;
    }
    el.title = ch.name;
  }

  function loadStats() {
    const empty = { practice: { games: 0, totalMoves: 0, best: null }, battle: { win: 0, lose: 0, draw: 0 }, byOpp: {} };
    try {
      const raw = localStorage.getItem(STATS_KEY);
      const st = raw ? Object.assign(empty, JSON.parse(raw)) : empty;
      st.byOpp = st.byOpp || {};
      return st;
    } catch (e) {
      return empty;
    }
  }
  function saveStats(stats) {
    try { localStorage.setItem(STATS_KEY, JSON.stringify(stats)); } catch (e) {  }
    try { window.dispatchEvent(new Event("h1b-saved")); } catch (e) {  }
  }

  let S = null;
  let secretInput = [];
  let timerId = null;
  let cpuTimeoutId = null;

  let homeScreen = "title";
  function show(name) {
    if (name === "home") name = homeScreen;
    if (name === "room" && S && S.over) { backFromPlay = true; S = null; }
    if (name === "room" || name === "title") homeScreen = name;
    document.querySelectorAll(".screen").forEach((el) => { el.hidden = el.id !== "screen-" + name; });
    if (name !== "play") { stopTimers(); if ($("coach")) { $("coach").hidden = true; coachStep = 0; document.querySelectorAll(".coach-hl").forEach((e) => e.classList.remove("coach-hl")); } }
    BGM.stopJingle();
    BGM.setScene(name === "practice" ? "battle" : name === "room" ? "avatar" : "main");
    if (name === "stats") { renderStats(); $("reset-confirm").hidden = true; $("reset-btn").hidden = false; }
    if (name === "title") renderTitle();
    if (name === "room") renderRoom();
    if (name !== "play" && name !== "dice") showOppArrive();
    if (name === "partner") renderPartner();
    if (name === "avatar") renderAvatarChoice();
    if (name === "collection") renderCollection();
    if (name === "shop") { shopTab = shopTab || "small"; renderShop(); }
    if (name === "name") { $("name-input").value = playerName(); $("name-msg").textContent = ""; }
    if (name === "howto") renderHowto(0);
    if (name === "battle-setup") { $("chest-remind").hidden = !chestWaiting(); renderOpponentOptions(); secretInput = []; cursor.secret = 0; renderSlots("secret-slots", secretInput); $("setup-msg").textContent = ""; renderKeypadUsed("secret", secretInput); }
    if (name === "dice") resetDice();
    if (name === "practice") { markPracticeDone(); startPractice(); return; }
    window.scrollTo(0, 0);
  }
  document.querySelectorAll("[data-go]").forEach((b) => b.addEventListener("click", () => show(b.dataset.go)));

  function stopTimers() {
    clearInterval(timerId); timerId = null;
    clearTimeout(cpuTimeoutId); cpuTimeoutId = null;
  }

  function buildKeypad(kind, getInput, onChange) {
    const pad = document.querySelector(`[data-keypad="${kind}"]`);
    [1, 2, 3, 4, 5, 6, 7, 8, 9, 0].forEach((n) => {
      const b = document.createElement("button");
      b.textContent = n; b.dataset.n = n;
      b.addEventListener("click", () => {
        const input = getInput();
        if (!input) return;
        const max = slotCount(kind);
        let pos = cursor[kind];
        if (pos < 0 || pos >= max) pos = nextEmpty(input, max, 0);
        if (pos < 0) return msgFor(kind, `${max}桁まで入力できます（変えたいときは枠をタップ）`);
        if (input.some((v, i) => v === n && i !== pos)) return msgFor(kind, "同じ数字は使えません");
        if (pos === 0 && n === 0) return msgFor(kind, "先頭に0は使えません");
        input[pos] = n; cursor[kind] = nextEmpty(input, max, pos + 1);
        msgFor(kind, ""); SND.play("tap"); onChange();
      });
      pad.appendChild(b);
    });
    const back = document.createElement("button");
    back.textContent = "↩ 1つ消す"; back.className = "wide";
    back.addEventListener("click", () => {
      const i = getInput(); if (!i || !filledCount(i)) return;
      let pos = cursor[kind];
      if (!(pos >= 0 && i[pos] !== undefined)) { pos = -1; i.forEach((v, k) => { if (v !== undefined) pos = k; }); }
      i[pos] = undefined; trimInput(i); cursor[kind] = pos;
      SND.play("erase"); onChange();
    });
    const clear = document.createElement("button");
    clear.textContent = "全消し"; clear.className = "wide clear";
    clear.addEventListener("click", () => { const i = getInput(); if (i) { i.length = 0; cursor[kind] = 0; SND.play("erase"); onChange(); } });
    pad.append(back, clear);
  }
  function msgFor(kind, text) { $(kind === "secret" ? "setup-msg" : "play-msg").textContent = text; }
  function renderKeypadUsed(kind, input) {
    document.querySelectorAll(`[data-keypad="${kind}"] button[data-n]`).forEach((b) => {
      b.classList.toggle("used", input.includes(Number(b.dataset.n)));
    });
  }
  function curLen() { return (S && S.mode === "practice" && S.len) || 4; }
  const cursor = { secret: 0, guess: 0 };
  function slotCount(kind) { return kind === "guess" ? curLen() : 4; }
  function filledCount(input) { return input.filter((v) => v !== undefined).length; }
  function isFull(input, n) { return input.length === n && filledCount(input) === n; }
  function nextEmpty(input, n, from) { for (let k = 0; k < n; k++) { const i = (from + k) % n; if (input[i] === undefined) return i; } return -1; }
  function trimInput(input) { while (input.length && input[input.length - 1] === undefined) input.pop(); }
  function renderSlots(id, input) {
    const kind = id === "guess-slots" ? "guess" : "secret";
    const box = $(id); box.innerHTML = "";
    const n = slotCount(kind);
    if (!filledCount(input) && cursor[kind] < 0) cursor[kind] = 0;
    if (cursor[kind] >= n) cursor[kind] = nextEmpty(input, n, 0);
    for (let i = 0; i < n; i++) {
      const d = document.createElement("button");
      d.type = "button";
      d.className = "slot" + (input[i] === undefined ? " empty" : "") + (i === cursor[kind] ? " cur" : "");
      d.textContent = input[i] === undefined ? "＿" : input[i];
      d.setAttribute("aria-label", `${i + 1}桁目`);
      d.addEventListener("click", () => {
        cursor[kind] = cursor[kind] === i ? -1 : i;
        SND.play("tap"); renderSlots(id, input);
      });
      box.appendChild(d);
    }
  }

  buildKeypad("secret", () => secretInput, () => { renderSlots("secret-slots", secretInput); renderKeypadUsed("secret", secretInput); });
  buildKeypad("guess", () => (S && !S.over && S.canInput ? S.input : null), () => { renderSlots("guess-slots", S.input); renderKeypadUsed("guess", S.input); coachInput(); });
  document.querySelector('[data-keypad="guess"]').appendChild($("call-btn"));

  function resetMemo() {
    const box = $("memo"); box.innerHTML = "";
    [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].forEach((n) => {
      const b = document.createElement("button");
      b.className = "memo-cell"; b.dataset.state = "";
      b.innerHTML = `<span class="d">${n}</span><span class="m"></span>`;
      b.addEventListener("click", () => {
        if (pmSel >= 0) { pickPosMemo(n); return; }
        const next = { "": "ok", ok: "ng", ng: "" }[b.dataset.state];
        b.dataset.state = next;
        b.className = "memo-cell" + (next ? " " + next : "");
        b.querySelector(".m").textContent = { "": "", ok: "○", ng: "×" }[next];
      });
      box.appendChild(b);
    });
    resetPosMemo();
  }

  let posMemo = [];
  let pmSel = -1;
  function resetPosMemo() { posMemo = []; pmSel = -1; renderPosMemo(); }
  function renderPosMemo() {
    const box = $("pm-cells"); box.innerHTML = "";
    const n = curLen();
    for (let i = 0; i < n; i++) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "pm-cell" + (posMemo[i] === undefined ? " empty" : "") + (i === pmSel ? " sel" : "");
      b.textContent = posMemo[i] === undefined ? "?" : posMemo[i];
      b.setAttribute("aria-label", `${i + 1}桁目の予想`);
      b.addEventListener("click", () => { pmSel = pmSel === i ? -1 : i; SND.play("tap"); renderPosMemo(); });
      box.appendChild(b);
    }
    $("memo").classList.toggle("picking", pmSel >= 0);
    $("memo-title").hidden = pmSel >= 0;
    $("memo-pick-hint").hidden = pmSel < 0;
    $("memo").querySelectorAll(".memo-cell").forEach((c, k) => {
      const d = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9][k];
      c.disabled = pmSel === 0 && d === 0;
      c.classList.toggle("chosen", pmSel >= 0 && posMemo[pmSel] === d);
    });
  }
  function pickPosMemo(d) {
    if (posMemo[pmSel] === d) { posMemo[pmSel] = undefined; SND.play("erase"); }
    else {
      posMemo.forEach((v, k) => { if (v === d && k !== pmSel) posMemo[k] = undefined; });
      posMemo[pmSel] = d; SND.play("tap");
    }
    pmSel = -1; renderPosMemo();
  }
  $("pm-use").addEventListener("click", () => {
    if (!S || S.over || !S.canInput) return;
    const n = curLen();
    if (!posMemo.slice(0, n).some((v) => v !== undefined)) { $("play-msg").textContent = "場所の予想に数字を入れてね"; return; }
    S.input = posMemo.slice(0, n); trimInput(S.input);
    cursor.guess = nextEmpty(S.input, n, 0);
    pmSel = -1; renderPosMemo();
    $("play-msg").textContent = isFull(S.input, n) ? "" : "空いている枠に数字を入れてね";
    SND.play("tap"); renderSlots("guess-slots", S.input); renderKeypadUsed("guess", S.input); coachInput();
  });

  function renderHistory(listId, hist) {
    const ol = $(listId); ol.innerHTML = "";
    hist.forEach((h, i) => {
      const li = document.createElement("li");
      if (h.result && h.result.hit === h.guess.length) li.className = "solved";
      li.innerHTML = h.skip
        ? `<span class="n">${i + 1}</span><span class="g">時間切れ</span><span class="r">—</span>`
        : `<span class="n">${i + 1}</span><span class="g">${h.guess.join("")}</span><span class="r"><span class="hit">${h.result.hit}H</span> <span class="blow">${h.result.blow}B</span></span>`;
      ol.appendChild(li);
    });
    ol.scrollTop = ol.scrollHeight;
  }

  const PRAC_LEN_KEY = "lblia_1h1b_prac_len_v1";
  function pracLen() {
    try { const v = Number(localStorage.getItem(PRAC_LEN_KEY)); if ([2, 3, 4].includes(v)) return v; } catch (e) {  }
    return loadStats().practice.games ? 4 : 2;
  }
  document.querySelectorAll("#prac-level [data-len]").forEach((b) => b.addEventListener("click", () => {
    try { localStorage.setItem(PRAC_LEN_KEY, b.dataset.len); } catch (e) {  }
    SND.play("select"); startPractice(Number(b.dataset.len));
  }));
  function startPractice(len) {
    stopTimers();
    BGM.stopJingle(); BGM.prepareJingles();
    len = len || pracLen();
    S = { mode: "practice", len, secret: H.makeSecret(Math.random, len), input: [], hist: [], over: false, canInput: true };
    $("prac-level").hidden = false;
    document.querySelectorAll("#prac-level [data-len]").forEach((b) => b.classList.toggle("on", Number(b.dataset.len) === len));
    BGM.setScene("battle");
    document.querySelectorAll(".screen").forEach((el) => { el.hidden = el.id !== "screen-play"; });
    $("mode-label").textContent = "練習モード";
    $("round-label").textContent = "回数制限なし";
    $("turn-label").textContent = `${len}けたの数字を当てよう！`;
    $("timer").hidden = true;
    $("my-secret-box").hidden = true;
    $("hist-cpu-box").hidden = true;
    renderAvatar($("play-fairy"), playerAvatar() || partner());
    $("play-opp").hidden = true;
    document.querySelector(".histories").classList.add("single");
    $("giveup-btn").textContent = "答えを見る";
    resetPlayUI();
    coachStart();
  }

  const COACH_KEY = "lblia_1h1b_coach_v1";
  let coachStep = 0;
  function coachDone() { try { return localStorage.getItem(COACH_KEY) === "done"; } catch (e) { return true; } }
  function coachFinish() { try { localStorage.setItem(COACH_KEY, "done"); } catch (e) {  } coachStep = 0; $("coach").hidden = true; document.querySelectorAll(".coach-hl").forEach((e) => e.classList.remove("coach-hl")); }
  function coachShow(target, html, btn) {
    document.querySelectorAll(".coach-hl").forEach((e) => e.classList.remove("coach-hl"));
    target.classList.add("coach-hl");
    const c = $("coach"); $("coach-text").innerHTML = html;
    $("coach-next").hidden = !btn; if (btn) $("coach-next").textContent = btn;
    c.hidden = false; c.style.visibility = "hidden";
    requestAnimationFrame(() => {
      const r = target.getBoundingClientRect(), cr = c.getBoundingClientRect(), vh = window.innerHeight;
      const above = r.top - cr.height - 14 > 4;
      c.style.top = Math.max(4, above ? r.top - cr.height - 12 : Math.min(vh - cr.height - 4, r.bottom + 12)) + "px";
      c.style.visibility = "";
    });
  }
  function coachStart() {
    if (coachDone() || !S || S.mode !== "practice") { $("coach").hidden = true; coachStep = 0; document.querySelectorAll(".coach-hl").forEach((e) => e.classList.remove("coach-hl")); return; }
    coachStep = 1;
    coachShow(document.querySelector('[data-keypad="guess"]'), `① 下の数字ボタンを押して、<b>${S.len}けた</b>の数字を入れてみよう！<br><small>同じ数字は2回使えないよ。先頭に0は使えないよ</small>`);
  }
  function coachInput() {
    if (!S || S.mode !== "practice") return;
    if (coachStep === 1 && isFull(S.input, S.len)) { coachStep = 2; coachShow($("call-btn"), "② 入れたら「<b>コールする</b>」を押そう！"); }
    else if (coachStep === 2 && !isFull(S.input, S.len)) { coachStep = 1; coachStart(); }
  }
  function coachAfterCall(result) {
    if (coachStep !== 2) return;
    coachStep = 3;
    coachShow($("hist-player"), `③ ここに結果が出るよ。<br><b>H</b>＝数字も場所も合っている数<br><b>B</b>＝数字は入っているけど、場所がちがう数<br>今は <b>${result.hit}H ${result.blow}B</b> だね。${S.len}Hになったら正解！`, "次へ");
  }
  function coachNext() {
    if (coachStep === 3) { coachStep = 4; coachShow(document.querySelector(".memo"), "④ メモには、ありそうな数字に○、ちがう数字に×をつけて考えられるよ（答えには入らないよ）", "わかった！"); return; }
    coachFinish();
  }

  function resetPlayUI() {
    $("result").hidden = true;
    cursor.guess = 0;
    $("play-msg").textContent = "";
    renderSlots("guess-slots", S.input);
    renderKeypadUsed("guess", S.input);
    renderHistory("hist-player", S.mode === "practice" ? S.hist : S.pHist);
    renderHistory("hist-cpu", S.mode === "battle" ? S.cHist : []);
    resetMemo();
    setInputEnabled(S.canInput);
    window.scrollTo(0, 0);
  }

  function setInputEnabled(on) {
    $("call-btn").disabled = !on;
    document.querySelectorAll('[data-keypad="guess"] button').forEach((b) => { b.disabled = !on; });
  }

  $("secret-random").addEventListener("click", () => {
    secretInput = H.makeSecret(); cursor.secret = -1;
    renderSlots("secret-slots", secretInput); renderKeypadUsed("secret", secretInput); $("setup-msg").textContent = "";
  });
  $("secret-ok").addEventListener("click", () => {
    if (!H.isValid(secretInput)) { $("setup-msg").textContent = "4桁の秘密の数字を決めてね"; return; }
    show("dice");
  });

  let dice = null;
  function resetDice() {
    dice = null;
    const oppD = opponentById($("cpu-level").value), me = playerAvatar();
    const setFull = (el, ch) => { el.style.backgroundImage = ch && ch.full ? `url("${ch.full}")` : "none"; el.style.setProperty("--s", (ch && ch.fullScale) || 1); el.classList.remove("in"); void el.offsetWidth; el.classList.add("in"); };
    setFull($("ds-me"), me); setFull($("ds-opp"), oppD);
    $("dice-opp-name").textContent = opponentById($("cpu-level").value).name;
    $("die-player").textContent = "?"; $("die-cpu").textContent = "?";
    $("dice-msg").textContent = "";
    $("dice-roll").hidden = false; $("dice-roll").disabled = false; $("dice-start").hidden = true;
  }
  $("dice-roll").addEventListener("click", () => {
    $("dice-roll").disabled = true;
    const dp = $("die-player"), dc = $("die-cpu");
    dp.classList.add("rolling"); dc.classList.add("rolling");
    let ticks = 0;
    const spin = setInterval(() => {
      dp.textContent = H.rollDie(); dc.textContent = H.rollDie(); SND.play("dice");
      if (++ticks < 10) return;
      clearInterval(spin);
      dp.classList.remove("rolling"); dc.classList.remove("rolling");
      const p = H.rollDie(), c = H.rollDie();
      dp.textContent = p; dc.textContent = c; SND.play("diceEnd");
      if (p === c) { $("dice-msg").textContent = "同じ目！もう一度ふってね"; $("dice-roll").disabled = false; return; }
      dice = p > c ? "player" : "cpu";
      $("dice-msg").textContent = dice === "player" ? "あなたが先攻！" : `${opponentById($("cpu-level").value).name}が先攻！`;
      $("dice-roll").hidden = true; $("dice-start").hidden = false;
    }, 70);
  });
  $("dice-start").addEventListener("click", () => startBattle(dice));

  function startBattle(first) {
    stopTimers();
    $("coach").hidden = true; coachStep = 0; document.querySelectorAll(".coach-hl").forEach((e) => e.classList.remove("coach-hl"));
    const opp = opponentById($("cpu-level").value);
    BGM.setScene("battle"); BGM.prepareJingles();
    S = {
      mode: "battle",
      opp, level: opp.level,
      pSecret: secretInput.slice(),
      cSecret: H.makeSecret(),
      first, current: first, round: 1,
      pHist: [], cHist: [],
      pSolved: false, cSolved: false,
      input: [], over: false, canInput: false
    };
    document.querySelectorAll(".screen").forEach((el) => { el.hidden = el.id !== "screen-play"; });
    $("mode-label").textContent = "対戦中！";
    $("prac-level").hidden = true;
    $("timer").hidden = false;
    $("my-secret-box").hidden = false;
    $("my-secret").textContent = S.pSecret.join("");
    $("hist-cpu-box").hidden = false;
    $("hist-cpu-title").textContent = `${opp.name}のコール`;
    renderAvatar($("play-fairy"), playerAvatar() || partner());
    renderAvatar($("play-opp"), opp); $("play-opp").hidden = false;
    document.querySelector(".histories").classList.remove("single");
    $("giveup-btn").textContent = "あきらめる";
    resetPlayUI();
    startTurn();
  }

  function second() { return S.first === "player" ? "cpu" : "player"; }

  function startTurn() {
    $("round-label").textContent = `ラウンド ${S.round}`;
    if (S.current === "player") {
      S.canInput = true; setInputEnabled(true);
      $("turn-label").textContent = "あなたのターン";
      S.timeLeft = TURN_SECONDS; renderTimer();
      timerId = setInterval(() => {
        S.timeLeft--; renderTimer();
        if (S.timeLeft > 0 && S.timeLeft <= 5) SND.play("tick");
        if (S.timeLeft <= 0) {
          clearInterval(timerId); timerId = null;
          S.pHist.push({ skip: true }); SND.play("timeout");
          S.input = []; cursor.guess = 0; renderSlots("guess-slots", S.input); renderKeypadUsed("guess", S.input);
          renderHistory("hist-player", S.pHist);
          $("play-msg").textContent = "時間切れ！ターンはスキップ";
          endTurn();
        }
      }, 1000);
    } else {
      S.canInput = false; setInputEnabled(false);
      $("turn-label").textContent = `${S.opp.name}が考え中…`;
      $("timer").textContent = "⏱ --"; $("timer").classList.remove("danger");
      cpuTimeoutId = setTimeout(cpuTurn, CPU_THINK_MS);
    }
  }

  function renderTimer() {
    $("timer").textContent = "⏱ " + S.timeLeft;
    $("timer").classList.toggle("danger", S.timeLeft <= 10);
  }

  function cpuTurn() {
    cpuTimeoutId = null;
    const guess = H.cpuGuess(S.level, S.cHist);
    const result = H.judge(guess, S.pSecret);
    S.cHist.push({ guess, result }); SND.play("cpu");
    if (result.hit === 4) S.cSolved = true;
    renderHistory("hist-cpu", S.cHist);
    endTurn();
  }

  function endTurn() {
    if (S.current === second()) {
      const outcome = H.roundOutcome(S.pSolved, S.cSolved);
      if (outcome) return finishBattle(outcome);
      S.round++;
    }
    S.current = S.current === "player" ? "cpu" : "player";
    startTurn();
  }

  $("call-btn").addEventListener("click", () => {
    if (pmSel >= 0) { pmSel = -1; renderPosMemo(); }
    if (!S || S.over || !S.canInput) return;
    if (!isFull(S.input, curLen())) { $("play-msg").textContent = `${curLen()}桁入力してね！`; return; }
    const guess = S.input.slice();
    S.input = []; cursor.guess = 0; renderSlots("guess-slots", S.input); renderKeypadUsed("guess", S.input);
    if (S.mode === "practice") {
      const result = H.judge(guess, S.secret);
      S.hist.push({ guess, result });
      renderHistory("hist-player", S.hist);
      $("play-msg").textContent = "";
      if (result.hit !== S.len) coachAfterCall(result); else if (coachStep) coachFinish();
      SND.play(result.hit === S.len ? "correct" : "result", result.hit);
      if (result.hit === S.len) { setTimeout(() => { if (SND.isEnabled()) BGM.jingle("win"); }, 450); finishPractice(false); }
      return;
    }
    stopTimers();
    const result = H.judge(guess, S.cSecret);
    S.pHist.push({ guess, result });
    if (result.hit === 4) S.pSolved = true;
    SND.play(result.hit === 4 ? "correct" : "result", result.hit);
    renderHistory("hist-player", S.pHist);
    $("play-msg").textContent = "";
    S.canInput = false; setInputEnabled(false);
    endTurn();
  });

  function finishPractice(revealed) {
    S.over = true; S.canInput = false; setInputEnabled(false);
    const moves = S.hist.length;
    if (!revealed) {
      const st = loadStats();
      if (S.len === 4) {
        st.practice.games++; st.practice.totalMoves += moves;
        st.practice.best = st.practice.best === null ? moves : Math.min(st.practice.best, moves);
      } else {
        st.practiceSmall = st.practiceSmall || {};
        const r = st.practiceSmall[S.len] || { games: 0, best: null };
        r.games++; r.best = r.best === null ? moves : Math.min(r.best, moves); st.practiceSmall[S.len] = r;
      }
      saveStats(st);
    }
    const nextTip = !revealed && S.len < 4 ? `\nなれてきたら、上の「${S.len + 1}けた」にも挑戦してみよう！` : "";
    const p = partner();
    showResult(revealed ? "答え" : "正解！🎉",
      revealed ? `答えは ${S.secret.join("")} でした` : `${moves}手で正解！（答え ${S.secret.join("")}）${nextTip}`,
      revealed ? C.REVEAL_LINE : say(p, "correct", p.lines.correct), null, "", { win: !revealed });
  }

  function finishBattle(outcome, gaveUp) {
    stopTimers();
    S.over = true; S.canInput = false; setInputEnabled(false);
    const st = loadStats();
    const before = C.OPPONENTS.filter((o) => isUnlocked(o, st)).map((o) => o.id);
    st.battle[outcome]++;
    st.streak = outcome === "win" ? (st.streak || 0) + 1 : 0;
    const rec = st.byOpp[S.opp.id] || (st.byOpp[S.opp.id] = { win: 0, lose: 0, draw: 0 });
    rec[outcome]++;
    const myMoves = S.pHist.filter((h) => !h.skip).length;
    if (S.pSolved) { rec.solved = (rec.solved || 0) + 1; rec.moves = (rec.moves || 0) + myMoves; rec.best = rec.best ? Math.min(rec.best, myMoves) : myMoves; }
    const line = (h) => h.skip ? "時間切れ" : h.guess.join("") + ` ${h.result.hit}H${h.result.blow}B`;
    st.recent = [{ t: Date.now(), k: "cpu", opp: S.opp.name, o: outcome, m: myMoves, s: !!S.pSolved, me: S.pHist.map(line), op: S.cHist.map(line), ans: S.cSecret.join("") }].concat(st.recent || []).slice(0, 30);
    if (outcome === "win") rec.streak = (rec.streak || 0) + 1; else if (outcome === "lose") rec.streak = 0;
    rec.bestStreak = Math.max(rec.bestStreak || 0, rec.streak || 0);
    if (!st.rankWins) { st.rankWins = {}; Object.entries(st.byOpp).forEach(([id, r]) => { st.rankWins[id] = (r.win || 0) - (id === S.opp.id && outcome === "win" ? 1 : 0); }); }
    const dayCount = dailyCount(st), counts = dayCount < DAILY_LIMIT;
    st.daily = { day: today(), count: dayCount + 1 };
    const pf = partner(); st.bond = st.bond || {};
    const bondBefore = st.bond[pf.id] || 0;
    if (counts) {
      st.bond[pf.id] = bondBefore + (dayCount === 0 ? 2 : 1);
      if (outcome === "win" && !S.opp.test && (C.OPP_GRADE[S.opp.id] || 0) >= gradeOf(st)) st.rankWins[S.opp.id] = (st.rankWins[S.opp.id] || 0) + 1;
    }
    let promoted = null;
    if (S.opp.test && outcome === "win" && testReady(st)) {
      st.grade = gradeOf(st) + 1; promoted = C.RANKS[st.grade];
      st.certs = (st.certs || []).concat([{ rank: promoted.name, date: new Date().toISOString().slice(0, 10) }]);
      st.certNew = true;
      st.coins = (st.coins || 0) + C.COINS_PER_GRADE;
    }
    const bondReward = C.BOND_REWARDS.find((r) => r.at > bondBefore && r.at <= (st.bond[pf.id] || 0)) || null;
    saveStats(st);
    const newly = C.OPPONENTS.filter((o) => isUnlocked(o, st) && !before.includes(o.id));
    pendingOpp = pendingOpp.concat(newly);
    setTimeout(() => { if (outcome === "draw") SND.play("draw"); else if (SND.isEnabled()) BGM.jingle(outcome); }, 350);
    if (newly.length) { setTimeout(() => SND.play("correct"), 1300); renderOpponentOptions(); }
    const title = { win: "勝ち！🎉", lose: gaveUp ? "降参…" : "負け…", draw: "引き分け" }[outcome];
    $("turn-label").textContent = title;
    $("timer").textContent = "⏱ --"; $("timer").classList.remove("danger");
    const oppView = { win: "lose", lose: "win", draw: "draw" }[outcome];
    const lowGrade = outcome === "win" && !S.opp.test && (C.OPP_GRADE[S.opp.id] || 0) < gradeOf(st);
    const rankMsg = promoted ? `\n🎓 「${promoted.name}」に進級しました！ 寮の部屋の机に賞状が届いたよ\n🪙 ${C.COINS_PER_GRADE}コインもらった！（ショップで使えるよ）${st.grade === 1 ? "\n🪶 お祝いに、羽根ペンももらった！" : ""}` :
      S.opp.test ? "\n📝 進級テストは、何度でも挑戦できるよ" :
      (testReady(st) && outcome === "win" ? `\n📝 点がたまった！ 先生の進級テストを受けられるよ（学校へ行く → 先生）` : "") + (lowGrade ? "\n（下の学年の相手なので、点は入らないよ）" : "");
    if (promoted && !newly.length) setTimeout(() => SND.play("correct"), 1300);
    const bondMsg = !bondReward ? "" : bondReward.ready
      ? `\n💗 ${pf.name}との絆が${bondReward.at}回に！ ${{ secret: `${pf.name}が特別な話をしてくれた！`, title: `称号「${pf.name}の相棒」をもらった！`, sparkle: `${pf.name}がキラキラ光るようになった！`, figure: `${pf.name}のフィギュアをもらった！寮の部屋とコレクションに飾ったよ`, wand: "寮の部屋に宝箱が届いたよ！" }[bondReward.id]}`
      : `\n💗 ${pf.name}との絆が${bondReward.at}回に！ ${bondReward.name}は、もうすぐ届くよ`;
    if (bondMsg && bondReward.ready && !promoted && !newly.length) setTimeout(() => SND.play("correct"), 1300);
    const dailyMsg = !counts ? "\n（今日の絆・称号のご褒美はおしまい。対戦は自由に遊べるよ）"
      : dayCount === 0 ? `\n☀ 今日はじめての対戦！ ${pf.name}との絆 +2`
      : dayCount + 1 === DAILY_LIMIT ? `\n🌙 今日のご褒美は${DAILY_LIMIT}回ぶん、たまったよ。続きはまた明日！` : "";
    const kanonGift = outcome === "win" && S.opp.id === "soft_true" ? C.KANON_REWARDS.find((x) => x.at === rec.win) : null;
    const kanonMsg = kanonGift ? `\n🎁 花音・覚醒に${kanonGift.at}勝！ ${kanonGift.text}` : "";
    if (kanonMsg && !promoted && !newly.length) setTimeout(() => SND.play("correct"), 1300);
    const unlockMsg = rankMsg + kanonMsg + bondMsg + dailyMsg + newly.map((o) => o.hidden ? `\n🔓 隠しボス「${o.name}」が解放されました！` : `\n✨ 新しい対戦相手「${o.name}」が現れた！`).join("");
    const games = st.battle.win + st.battle.lose + st.battle.draw;
    let askFeedback = false;
    try { askFeedback = !!FEEDBACK_URL && games >= 3 && localStorage.getItem(ASK_KEY) !== "done"; if (askFeedback) localStorage.setItem(ASK_KEY, "done"); } catch (e) {  }
    showResult(title, `${S.opp.name}の数字は ${S.cSecret.join("")}（ラウンド ${S.round}）${unlockMsg}`,
      counts && dayCount + 1 === DAILY_LIMIT && !bondReward && !promoted ? say(pf, "daily_end", "今日はたくさん遊んだね！続きはまた明日！") :
      bondReward && bondReward.id === "secret" ? (C.BOND_SECRET[pf.id] || "").replace(/\{名前\}/g, playerName() || "あなた") : promoted ? sayNamed(partner(), "rankup") : outcome === "win" && st.streak >= 3 ? sayNamed(partner(), "streak") : say(partner(), outcome, partner().lines[outcome]),
      S.opp, S.opp.lines[oppView] || "",
      { win: outcome === "win", boss: outcome === "win" && !!S.opp.hidden, logo: { win: "victory", lose: "lose" }[outcome], ask: askFeedback && !(bondReward && bondReward.id === "wand"), chest: !!(bondReward && bondReward.id === "wand") });
  }

  function celebrate(fx) {
    const card = document.querySelector("#result .result-card"), box = $("confetti");
    card.classList.remove("win", "boss"); box.innerHTML = "";
    void card.offsetWidth;
    if (!fx || !fx.win) return;
    card.classList.add("win"); if (fx.boss) card.classList.add("boss");
    if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const colors = fx.boss ? ["#f6d36b", "#ffe9a8", "#d4a017", "#ffffff", "#b58cf0"] : ["#f6d36b", "#f29bb8", "#8cc4f2", "#9be28c", "#ffffff", "#f28b82"];
    const n = fx.boss ? 90 : 55;
    for (let i = 0; i < n; i++) {
      const c = document.createElement("i");
      c.className = Math.random() < 0.3 ? "star" : "";
      c.textContent = c.className ? "★" : "";
      c.style.left = Math.random() * 100 + "%";
      c.style.setProperty("--c", colors[i % colors.length]);
      c.style.setProperty("--d", (2.2 + Math.random() * 1.8).toFixed(2) + "s");
      c.style.setProperty("--w", (Math.random() * 1.2).toFixed(2) + "s");
      c.style.setProperty("--x", ((Math.random() - 0.5) * 120).toFixed(0) + "px");
      c.style.setProperty("--r", ((Math.random() - 0.5) * 900).toFixed(0) + "deg");
      box.appendChild(c);
    }
    setTimeout(() => { box.innerHTML = ""; }, 5200);
  }

  const ASK_KEY = "lblia_1h1b_feedback_ask_v1";
  function showResult(title, detail, fairyLine, opp, oppLine, fx) {
    $("feedback-ask").hidden = !(fx && fx.ask);
    $("chest-notice").hidden = !(fx && fx.chest);
    $("result-title").textContent = title;
    const logo = fx && fx.logo;
    $("result-logo").hidden = !logo;
    if (logo) { $("result-logo").src = { victory: "assets/logo_victory.webp", lose: "assets/logo_lose.webp" }[logo]; $("result-logo").alt = title; $("result-logo").className = "result-logo " + logo; }
    $("result-title").classList.toggle("sr-only", !!logo);
    $("result-detail").textContent = detail;
    renderAvatar($("result-fairy"), partner(), "stand");
    $("result-bubble").textContent = fairyLine;
    $("result-opp-row").hidden = !(opp && oppLine);
    if (opp && oppLine) { renderAvatar($("result-opp"), opp); $("result-opp-bubble").textContent = `${opp.name}「${oppLine}」`; }
    $("result").hidden = false;
    celebrate(fx);
  }
  $("result-close").addEventListener("click", () => { $("result").hidden = true; });
  $("result-again").addEventListener("click", () => newGame());

  function newGame() {
    $("result").hidden = true;
    if (!S || S.mode === "practice") startPractice(S && S.len);
    else show("battle-setup");
  }
  $("newgame-btn").addEventListener("click", newGame);

  $("giveup-btn").addEventListener("click", () => {
    if (!S || S.over) return;
    if (S.mode === "practice") finishPractice(true);
    else finishBattle("lose", true);
  });

  function renderStats() {
    const st = loadStats();
    const avg = st.practice.games ? (st.practice.totalMoves / st.practice.games).toFixed(1) : "—";
    const total = st.battle.win + st.battle.lose + st.battle.draw;
    const rate = total ? Math.round((st.battle.win / total) * 100) + "%" : "—";
    const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
    const mv = (r) => r && r.solved ? `（平均 ${(r.moves / r.solved).toFixed(1)}手・最短 ${r.best}手）` : "";
    let ol = {}; try { ol = JSON.parse(localStorage.getItem(ONLINE_KEY) || "{}") || {}; } catch (e) { ol = {}; }
    const olTotal = (ol.win || 0) + (ol.lose || 0) + (ol.draw || 0);
    const recent = (st.recent || []).concat(ol.recent || []).sort((a, b) => b.t - a.t).slice(0, 10);
    const day = (t) => { const d = new Date(t); return `${d.getMonth() + 1}/${d.getDate()}`; };
    const word = { win: "勝ち", lose: "負け", draw: "引き分け" };
    $("stats-body").innerHTML =
      `<p>🎓 称号：${isChampion() ? "首席👑（週末大会の優勝）・学年は" : ""}${rankOf(st).name}（成績 ${schoolPoints(st)}点）</p>` +
      `<p class="sub">自分の学年以上の相手に勝つと点が入る（下の学年の相手は点なし）。点がたまったら先生の進級テスト</p>` +
      `<p>⚔ 対戦：${st.battle.win}勝 ${st.battle.lose}敗 ${st.battle.draw}分（勝率 ${rate}）</p>` +
      C.OPPONENTS.filter((o) => isUnlocked(o, st)).map((o) => {
        const r = st.byOpp[o.id] || { win: 0, lose: 0, draw: 0 };
        return `<p class="sub">・${o.name}：${r.win}勝 ${r.lose}敗 ${r.draw}分${mv(r)}</p>`;
      }).join("") +
      `<p>🤝 友達と対戦：${olTotal ? `${ol.win || 0}勝 ${ol.lose || 0}敗 ${ol.draw || 0}分（勝率 ${Math.round(((ol.win || 0) / olTotal) * 100)}%）${mv(ol)}` : "まだありません"}</p>` +
      Object.entries(ol.byName || {}).map(([n, r]) => `<p class="sub">・${esc(n)}：${r.win}勝 ${r.lose}敗 ${r.draw}分</p>`).join("") +
      `<p>✎ 練習：${st.practice.games}回 正解／平均 ${avg}手／最短 ${st.practice.best ?? "—"}手</p>` +
      (recent.length ? `<p>🕘 最近の対戦（新しい順・タップでコールを見る）</p>` + recent.map((h) => {
        const head = `${day(h.t)} ${h.k === "online" ? "🤝" : ""}${esc(h.opp)}　${word[h.o] || ""}${h.s ? `　${h.m}手で正解` : ""}`;
        if (!h.me) return `<p class="sub">・${head}</p>`;
        const col = (title, list) => `<div><b>${title}</b>${list.map((x, i) => `<span>${i + 1}. ${esc(x)}</span>`).join("") || "<span>—</span>"}</div>`;
        return `<details class="sub recent"><summary>${head}</summary><div class="recent-cols">${col("あなた", h.me)}${col(esc(h.opp), h.op)}</div>${h.ans ? `<p class="recent-ans">${esc(h.opp)}の数字：${esc(h.ans)}</p>` : ""}</details>`;
      }).join("") : "") +
      `<p class="note">成績はこの端末にだけ保存されます</p>`;
  }

  function renderTitle() {
    const p = partner();
    renderAvatar($("title-fairy"), p, "stand");
    $("title-bubble").textContent = longTimeNoSee && !longTimeShown ? (longTimeShown = true, sayNamed(p, "longtime", p.greeting)) : greet(p);
    $("title-partner").textContent = `パートナー：${p.name}（${p.element}の妖精）`;
  }

  function renderRoom() {
    showFairyArrive(checkNewFairies());
    const box = $("room-furniture"); box.innerHTML = "";
    (C.FURNITURE || []).filter((f) => f.image && (f.initial || (f.id === "armchair" && hasKanon("armchair")))).forEach((f) => {
      const img = document.createElement("img");
      img.className = "furn"; img.src = f.image; img.alt = f.name; img.draggable = false;
      img.style.left = f.x + "%"; img.style.top = f.y + "%"; img.style.width = f.w + "%";
      img.style.zIndex = f.z || 1;
      img.dataset.furn = f.id;
      if (f.id === "closet") { img.classList.add("tappable"); img.alt = "クローゼット（着せ替え・準備中）"; }
      if (f.skewY) { img.style.transformOrigin = "left top"; img.style.transform = `skewY(${f.skewY}deg)`; }
      box.appendChild(img);
    });
    if (gradeOf() >= 1) {
      const pen = document.createElement("img"); pen.className = "furn desk-pen"; pen.src = "assets/desk_pen.webp"; pen.alt = "羽根ペン"; pen.draggable = false;
      Object.assign(pen.style, { left: "62%", top: "33.6%", width: "12%", zIndex: 3 }); pen.dataset.furn = "desk"; box.appendChild(pen);
    }
    const stR = loadStats(), owned = stR.items || {};
    const onDesk = deskShown(stR);
    C.SHOP_ITEMS.filter((it) => owned[it.id] && (it.place === "desk" ? onDesk.includes(it.id) : (!it.slot || it.id === shownIn(stR, it.slot)))).forEach((it) => {
      const im = document.createElement("img"); im.className = "furn shop-item"; im.src = it.image; im.alt = it.name; im.draggable = false;
      const x = it.place === "desk" ? C.DESK_SLOTS[onDesk.indexOf(it.id)] - it.w / 2 : it.x;
      Object.assign(im.style, { left: x + "%", top: "auto", bottom: (100 - it.b) + "%", width: it.w + "%", zIndex: it.z || 4 }); box.appendChild(im);
    });
    if (loadStats().certNew) {
      const sc = document.createElement("img"); sc.className = "furn tappable cert-scroll"; sc.src = "assets/cert_scroll.webp"; sc.alt = "届いた賞状"; sc.draggable = false;
      Object.assign(sc.style, { left: "35%", top: "31%", width: "26%", zIndex: 3 }); sc.dataset.furn = "desk"; box.appendChild(sc);
    }
    box.querySelectorAll('[data-furn="desk"]').forEach((d) => d.classList.add("tappable"));
    const p = partner();
    renderAvatar($("room-fairy"), p, "stand");
    renderWandAndChest(p);
    const fig = $("room-figure"); fig.hidden = !hasBond(p.id, "figure"); if (!fig.hidden) { fig.src = C.FIGURES[p.id]; fig.alt = `${p.name}のフィギュア`; }
    $("bond-meter").classList.toggle("hint", !bondSeen());
    const bn = bondCount(p.id), nx = bondNext(bn);
    const dc = Math.min(dailyCount(), DAILY_LIMIT);
    const m = $("bond-meter"); m.innerHTML = "";
    m.appendChild(bondCard(p, { compact: true, tag: "span" }));
    const td = document.createElement("span"); td.className = "bm-today"; td.textContent = `☀${dc}/${DAILY_LIMIT}`; m.appendChild(td);
    $("room-fairy").classList.toggle("sparkle", hasBond(p.id, "sparkle"));
    const guide = !practiceDone();
    let line;
    if (guide) line = ROOM_LINES.guide;
    else if (longTimeNoSee && !longTimeShown) { longTimeShown = true; line = sayNamed(p, "longtime", p.greeting); }
    else if (!bondSeen() && Math.random() < 0.4) line = "みんなとの絆は、右上のカードをタップすると見られるよ！";
    else if (backFromPlay) line = say(p, "back");
    else line = greet(p);
    backFromPlay = false;
    $("room-bubble").textContent = line;
    renderProfile();
    $("room-practice").classList.toggle("guide", guide);
  }
  function renderProfile() {
    const pst = loadStats(), wins = schoolPoints(pst), r0 = rankOf(pst), r = isChampion() ? Object.assign({}, r0, SHUSEKI) : r0, nx = nextGrade(pst);
    const face = $("profile-face");
    renderAvatar(face, playerAvatar() || partner());
    const kst = loadStats();
    face.className = face.className.replace(/\brank-\S+/g, "").trim() + " rank-" + (hasKanon("frame", kst) ? "kanon" : r.frame);
    $("profile-name").textContent = (playerName() || "名前なし") + (hasKanon("mark", kst) ? " ⚜️" : "");
    $("profile-name").title = hasKanon("mark", kst) ? "⚜️ 花音に認められた生徒" : "";
    $("profile-rank").textContent = "🎓 " + r.name + (r.badge ? " " + r.badge : "");
    const pp = partner(), mate = $("profile-mate");
    mate.hidden = !hasBond(pp.id, "title"); mate.textContent = `🤝 ${pp.name}の相棒`;
    const from = r.min, to = nx ? nx.min : r.min;
    $("profile-bar-fill").style.width = nx ? Math.min(100, Math.round(((wins - from) / (to - from)) * 100)) + "%" : "100%";
    $("profile-next").textContent = !nx ? `成績${wins}点・最高の称号！` : testReady(pst) ? `📝 進級テストを受けられる！` : `${nx.name}まで あと${nx.min - wins}点`;
  }
  function wandOpened(id, st) { st = st || loadStats(); return !!(st.wand && st.wand[id]); }
  function placeWand(w, p) {
    const pos = (C.WAND_POS && C.WAND_POS[p.id]) || { x: 55, bottom: 9, h: 24, r: 8 };
    w.style.left = pos.x + "%"; w.style.bottom = pos.bottom + "%"; w.style.height = pos.h + "%"; w.style.setProperty("--r", pos.r + "deg");
  }
  function renderWandAndChest(p) {
    const has = bondCount(p.id) >= 5, opened = wandOpened(p.id);
    const w = $("room-wand");
    w.hidden = !(has && opened);
    if (!w.hidden) { w.src = C.WANDS[p.id]; placeWand(w, p); }
    const ch = $("room-chest");
    ch.hidden = !(has && !opened && C.WANDS[p.id]);
    ch.classList.remove("opening", "opened");
    if (!ch.hidden) $("chest-wand").src = C.WANDS[p.id];
  }
  $("chest-go").addEventListener("click", () => { $("result").hidden = true; show("room"); });
  function chestWaiting() { const p = partner(); return bondCount(p.id) >= 5 && !wandOpened(p.id) && !!C.WANDS[p.id]; }
  $("room-chest").addEventListener("click", () => {
    const ch = $("room-chest"), p = partner();
    if (ch.classList.contains("opening")) return;
    ch.classList.add("opening"); BGM.prepareJingles(); if (SND.isEnabled()) BGM.jingle("chest"); else SND.play("correct");
    setTimeout(() => { ch.classList.add("opened"); }, 450);
    setTimeout(() => {
      const st = loadStats(); st.wand = st.wand || {}; st.wand[p.id] = true; saveStats(st);
      ch.hidden = true; ch.classList.remove("opening", "opened");
      const w = $("room-wand"); w.src = C.WANDS[p.id]; placeWand(w, p); w.hidden = false;
      w.classList.remove("arrive"); void w.offsetWidth; w.classList.add("arrive");
      $("room-bubble").textContent = say(p, "wand") || "わあ、魔法の杖！大切にするね！";
    }, 1700);
  });

  function renderCollection() {
    const box = $("figure-shelf"); box.innerHTML = "";
    C.FAIRIES.filter((f) => !isLocked(f) && C.FIGURES[f.id]).forEach((f) => {
      const have = hasBond(f.id, "figure"), n = bondCount(f.id);
      const cell = document.createElement("div"); cell.className = "figure-cell" + (have ? " have" : "");
      const img = document.createElement("img"); img.src = C.FIGURES[f.id]; img.alt = have ? `${f.name}のフィギュア` : "まだ持っていないフィギュア"; img.draggable = false;
      const cap = document.createElement("p"); cap.className = "figure-cap";
      cap.textContent = have ? `${f.name}` : `？？？　絆 ${n}/100`;
      cell.append(img, cap); box.appendChild(cell);
    });
    C.FAIRIES.filter((f) => isLocked(f) || !C.FIGURES[f.id]).forEach(() => {
      const cell = document.createElement("div"); cell.className = "figure-cell mystery";
      cell.innerHTML = `<span class="figure-q" aria-hidden="true">？</span><p class="figure-cap">まだ出会っていない妖精</p>`;
      box.appendChild(cell);
    });
  }

  function bondCard(f, opts) {
    const bn = bondCount(f.id), nx = bondNext(bn);
    const prevAt = [0].concat(C.BOND_REWARDS.map((r) => r.at)).filter((a) => a <= bn).pop();
    const pct = nx ? Math.round(((bn - prevAt) / (nx.at - prevAt)) * 100) : 100;
    const th = C.BOND_THEME[f.id] || { main: "#f2557f", light: "#ffb3cc", bg: "#fff4f8", ink: "#7a3b52", border: "#f6b6cc" };
    const el = document.createElement(opts && opts.tag || "div");
    el.className = "bond-card" + (opts && opts.compact ? " compact" : "") + (opts && opts.current ? " current" : "");
    ["main", "light", "bg", "ink", "border"].forEach((k) => el.style.setProperty("--bm-" + k, th[k]));
    el.style.setProperty("--pct", pct + "%");
    const fr = C.BOND_FRAME && C.BOND_FRAME[f.id];
    if (fr) { el.classList.add("framed"); el.style.backgroundImage = `url(${fr.image})`; el.style.aspectRatio = `${fr.w} / ${fr.h}`; el.style.setProperty("--dy", fr.dy + "%"); }
    const face = document.createElement("span"); face.className = "avatar bc-face"; renderAvatar(face, f);
    el.innerHTML = `<span class="bc-gem" aria-hidden="true"><b>${bn}</b></span>`
      + `<span class="bc-body"><span class="bc-name">${f.name}</span><span class="bc-bar"><i></i></span>`
      + `<span class="bc-next">${nx ? `あと${nx.at - bn}回` : "ぜんぶ集めた！"}</span></span>`;
    el.prepend(face);
    el.setAttribute("aria-label", `${f.name}との絆 ${bn}回` + (nx ? `、あと${nx.at - bn}回で${nx.name}` : ""));
    return el;
  }
  function fillBondPanel(box) {
    box.innerHTML = "";
    C.FAIRIES.filter((f) => !isLocked(f)).forEach((f) => {
      const card = bondCard(f, { current: f.id === partnerId });
      const nx = bondNext(bondCount(f.id));
      const nt = card.querySelector(".bc-next");
      if (nt && nx) nt.innerHTML = `あと<b>${nx.at - bondCount(f.id)}</b>回`;
      const cell = document.createElement("div"); cell.className = "bond-cell";
      const cap = document.createElement("small"); cap.className = "bond-cap";
      cap.textContent = nx ? `次：${nx.short || nx.name}${nx.ready ? "" : "（準備中）"}` : "ご褒美コンプリート！";
      cell.append(card, cap); box.appendChild(cell);
    });
  }
  const BOND_SEEN_KEY = "lblia_1h1b_bond_seen_v1";
  function bondSeen() { try { return localStorage.getItem(BOND_SEEN_KEY) === "yes"; } catch (e) { return true; } }
  $("bond-meter").addEventListener("click", () => { SND.play("tap"); try { localStorage.setItem(BOND_SEEN_KEY, "yes"); } catch (e) {  } $("bond-meter").classList.remove("hint"); fillBondPanel($("bond-panel-room")); $("bond-overlay").hidden = false; });
  $("bond-overlay-close").addEventListener("click", () => { $("bond-overlay").hidden = true; });
  $("bond-overlay").addEventListener("click", (e) => { if (e.target.id === "bond-overlay") $("bond-overlay").hidden = true; });
  $("profile-card").addEventListener("click", () => { SND.play("tap"); show("avatar"); });

  const ROOM_LINES = { guide: "まずは練習してみよう！", closet: "着せ替えはもうすぐ！楽しみにしててね" };
  const PRACTICE_KEY = "lblia_1h1b_practiced_v1";
  function practiceDone() { try { return localStorage.getItem(PRACTICE_KEY) === "yes"; } catch (e) { return false; } }
  function markPracticeDone() { try { localStorage.setItem(PRACTICE_KEY, "yes"); } catch (e) {  } }
  $("room-furniture").addEventListener("click", (e) => {
    if (e.target.closest('[data-furn="desk"]')) { SND.play("tap"); openCerts(); return; }
    if (!e.target.closest('[data-furn="closet"]')) return;
    SND.play("tap");
    $("room-bubble").textContent = say(partner(), "closet", ROOM_LINES.closet);
  });

  let shopTab = "small", shopPick = null;
  function shownIn(st, slot) {
    const owned = st.items || {}, pick = (st.deco || {})[slot] || (slot === "vase" ? st.vase : null);
    if (pick && owned[pick]) return pick;
    const list = C.SHOP_ITEMS.filter((it) => it.slot === slot && owned[it.id]);
    return list.length ? list[list.length - 1].id : null;
  }
  function deskShown(st) {
    const owned = st.items || {}, d = (st.deco || {}).desk;
    if (Array.isArray(d)) return d.filter((id) => owned[id] && C.SHOP_ITEMS.some((it) => it.id === id && it.place === "desk")).slice(0, C.DESK_LIMIT);
    return C.SHOP_ITEMS.filter((it) => it.place === "desk" && owned[it.id]).map((it) => it.id).slice(0, C.DESK_LIMIT);
  }
  function setDesk(st, list) { st.deco = st.deco || {}; st.deco.desk = list.slice(0, C.DESK_LIMIT); }
  function setShown(st, slot, id) { st.deco = st.deco || {}; st.deco[slot] = id; if (slot === "vase") st.vase = id; }
  function renderShop() {
    const st = loadStats(), coins = st.coins || 0, owned = st.items || {};
    $("shop-coin").textContent = `🪙 ${coins.toLocaleString()}`;
    renderAdCoin(st);
    document.querySelectorAll(".shop-tab").forEach((b) => { const on = b.dataset.tab === shopTab; b.classList.toggle("on", on); b.setAttribute("aria-selected", String(on)); });
    const grid = $("shop-grid"); grid.innerHTML = "";
    const list = shopTab === "room" ? C.SHOP_ITEMS.filter((it) => it.cat === "rug").concat(C.SHOP_SETS) : C.SHOP_ITEMS.filter((it) => it.cat === shopTab);
    list.forEach((it) => {
      const card = document.createElement("div"); card.className = "shop-card" + (owned[it.id] ? " own" : "") + (C.SHOP_SETS.includes(it) ? " set" : "");
      const pic = document.createElement("div"); pic.className = "shop-pic";
      const img = document.createElement("img"); img.src = it.image; img.alt = ""; img.draggable = false; pic.appendChild(img); card.appendChild(pic);
      const body = document.createElement("div"); body.className = "shop-body";
      const nm = document.createElement("p"); nm.className = "shop-name"; nm.textContent = (C.SHOP_SETS.includes(it) ? "🌸 " : "") + it.name; body.appendChild(nm);
      if (it.note) { const n = document.createElement("p"); n.className = "shop-note"; n.textContent = it.note; body.appendChild(n); }
      if (owned[it.id] && it.place === "desk") {
        const on = deskShown(st).includes(it.id);
        const o = document.createElement("p"); o.className = "shop-owned"; o.textContent = on ? "🌷 机に飾っている" : "🗄 引き出しにしまってある"; body.appendChild(o);
        const b = document.createElement("button"); b.type = "button"; b.className = "shop-buy deco"; b.textContent = on ? "しまう" : "机に飾る";
        b.addEventListener("click", () => {
          const s2 = loadStats(), cur = deskShown(s2);
          if (on) { setDesk(s2, cur.filter((id) => id !== it.id)); $("shop-msg").textContent = `「${it.name}」を引き出しにしまったよ`; }
          else if (cur.length >= C.DESK_LIMIT) { SND.play("tap"); $("shop-msg").textContent = `机に飾れるのは${C.DESK_LIMIT}こまで。どれかを「しまう」と飾れるよ`; return; }
          else { setDesk(s2, cur.concat(it.id)); $("shop-msg").textContent = `「${it.name}」を机に飾ったよ`; }
          saveStats(s2); SND.play("select"); renderShop();
        });
        body.appendChild(b);
      } else if (owned[it.id] && it.slot) {
        if (shownIn(st, it.slot) === it.id) { const o = document.createElement("p"); o.className = "shop-owned"; o.textContent = ({ plant: "🌿", rug: "✨" }[it.slot] || "🌷") + " 飾っている"; body.appendChild(o); }
        else {
          const b = document.createElement("button"); b.type = "button"; b.className = "shop-buy deco"; b.textContent = "飾る";
          b.addEventListener("click", () => { const s2 = loadStats(); setShown(s2, it.slot, it.id); saveStats(s2); SND.play("select"); renderShop(); $("shop-msg").textContent = `「${it.name}」を飾ったよ`; });
          body.appendChild(b);
        }
      } else if (owned[it.id]) { const o = document.createElement("p"); o.className = "shop-owned"; o.textContent = "✓ 持っている"; body.appendChild(o); }
      else {
        const b = document.createElement("button"); b.type = "button"; b.className = "shop-buy" + (coins >= it.price && it.ready !== false ? "" : " ng");
        b.textContent = it.ready === false ? `🪙 ${it.price.toLocaleString()}（準備中）` : `🪙 ${it.price.toLocaleString()}`;
        b.addEventListener("click", () => askBuy(it));
        body.appendChild(b);
      }
      card.appendChild(body); grid.appendChild(card);
    });
    $("shop-confirm").hidden = true;
  }
  function askBuy(it) {
    const coins = loadStats().coins || 0;
    SND.play("tap");
    if (it.ready === false) { $("shop-msg").textContent = "このセットは、もうすぐ買えるようになるよ。お楽しみに！"; return; }
    if (coins < it.price) { $("shop-msg").textContent = `コインがあと${(it.price - coins).toLocaleString()}足りないよ。進級するともらえるよ`; return; }
    shopPick = it;
    $("shop-confirm-text").textContent = `「${it.name}」を🪙${it.price.toLocaleString()}で買いますか？（買った物は寮の部屋に飾られます）`;
    $("shop-confirm").hidden = false; $("shop-msg").textContent = "";
  }
  $("shop-no").addEventListener("click", () => { shopPick = null; $("shop-confirm").hidden = true; });
  $("shop-yes").addEventListener("click", () => {
    const it = shopPick; if (!it) return;
    const st = loadStats();
    if ((st.coins || 0) < it.price) return;
    st.coins -= it.price; st.items = st.items || {}; st.items[it.id] = new Date().toISOString().slice(0, 10);
    if (it.slot) setShown(st, it.slot, it.id);
    let full = false;
    if (it.place === "desk") { const cur = deskShown(st).filter((id) => id !== it.id); full = cur.length >= C.DESK_LIMIT; if (!full) setDesk(st, cur.concat(it.id)); else setDesk(st, cur); }
    saveStats(st); shopPick = null;
    SND.play("correct");
    renderShop();
    $("shop-msg").textContent = full ? `「${it.name}」を買ったよ！机がいっぱいなので、引き出しにしまったよ（「しまう」で入れ替えできるよ）` : `「${it.name}」を買ったよ！寮の部屋に飾ったよ`;
  });
  document.querySelectorAll(".shop-tab").forEach((b) => b.addEventListener("click", () => { shopTab = b.dataset.tab; SND.play("select"); $("shop-msg").textContent = ""; renderShop(); }));

  function adLeft(st) { const a = st.adDaily || {}; return a.day === today() ? Math.max(0, C.AD_DAILY - (a.n || 0)) : C.AD_DAILY; }
  function renderAdCoin(st) {
    const b = $("ad-coin-btn"); if (!b) return;
    const ads = window.H1B_ADS; b.hidden = !(ads && ads.ready && ads.ready());
    if (b.hidden) return;
    const left = adLeft(st);
    b.disabled = left <= 0;
    b.textContent = left > 0 ? `🎬 広告を見て 🪙${C.AD_COINS} もらう（今日あと${left}回）` : "🎬 今日の広告は終わり。また明日！";
  }
  let adBusy = false;
  $("ad-coin-btn").addEventListener("click", async () => {
    if (adBusy || !window.H1B_ADS || adLeft(loadStats()) <= 0) return;
    adBusy = true; $("ad-coin-btn").disabled = true; $("shop-msg").textContent = "広告を読みこんでいます…";
    let ok = false;
    try { ok = await window.H1B_ADS.showRewarded(); } catch (e) { ok = false; }
    adBusy = false;
    const st = loadStats();
    if (ok && adLeft(st) > 0) {
      const a = st.adDaily && st.adDaily.day === today() ? st.adDaily : { day: today(), n: 0 };
      a.n++; st.adDaily = a; st.coins = (st.coins || 0) + C.AD_COINS; saveStats(st);
      SND.play("correct"); $("shop-msg").textContent = `🪙${C.AD_COINS}コインもらったよ！`;
    } else $("shop-msg").textContent = "広告を最後まで見るとコインがもらえるよ。また試してね";
    renderShop();
  });

  function openCerts() {
    const st = loadStats(), list = $("cert-list"), certs = st.certs || [];
    list.innerHTML = "";
    certs.forEach((c) => {
      const b = document.createElement("button"); b.type = "button"; b.className = "cert-thumb";
      b.appendChild(H1B_CERT.render({ rank: c.rank, name: playerName(), date: c.date }));
      b.setAttribute("aria-label", `${c.rank}の賞状を大きく見る`);
      b.addEventListener("click", () => showCertBig(c));
      list.appendChild(b);
    });
    $("cert-empty").hidden = certs.length > 0;
    $("cert-overlay").hidden = false;
    if (st.certNew) { st.certNew = false; saveStats(st); renderRoom(); }
  }
  function showCertBig(c) {
    const big = $("cert-big"); big.innerHTML = "";
    big.appendChild(H1B_CERT.render({ rank: c.rank, name: playerName(), date: c.date }));
    big.classList.toggle("rot", innerHeight > innerWidth);
    big.hidden = false;
  }
  $("cert-big").addEventListener("click", () => { $("cert-big").hidden = true; });
  $("cert-close").addEventListener("click", () => { $("cert-overlay").hidden = true; });

  function partnerCard(f) {
    const b = document.createElement("button");
    b.className = "partner-card" + (f.id === partnerId ? " selected" : "");
    b.type = "button";
    const av = document.createElement("span"); av.className = "avatar"; renderAvatar(av, f, "stand");
    const name = document.createElement("span"); name.className = "pname"; name.textContent = (isLocked(f) ? "🔒 " : "") + f.name;
    const elem = document.createElement("span"); elem.className = "pelem"; elem.textContent = `${f.element}の妖精`;
    const trait = document.createElement("span"); trait.className = "ptrait"; trait.textContent = isLocked(f) ? f.unlock : f.trait;
    b.append(av, name, elem, trait);
    if (isLocked(f)) b.disabled = true;
    else b.addEventListener("click", () => { savePartner(f.id); SND.play("select"); setupFlow ? setupNext() : show("home"); });
    return b;
  }

  function renderAvatarChoice() {
    const grid = $("avatar-grid"); grid.innerHTML = "";
    (C.PLAYERS || []).forEach((pl) => {
      const b = document.createElement("button");
      b.className = "partner-card avatar-card" + (pl.id === avatarId ? " selected" : ""); b.type = "button";
      const av = document.createElement("span"); av.className = "avatar"; renderAvatar(av, pl);
      const name = document.createElement("span"); name.className = "pname"; name.textContent = pl.name;
      b.append(av, name);
      b.addEventListener("click", () => {
        saveAvatar(pl.id); SND.play("select");
        setupFlow ? setupNext() : show("home");
      });
      grid.appendChild(b);
    });
    $("avatar-back").hidden = !playerAvatar();
    $("avatar-name-btn").hidden = !playerAvatar() || setupFlow;
  }

  function finishName(name) {
    saveName(name); SND.play("select");
    setupFlow ? setupNext() : show("home");
  }
  $("name-ok").addEventListener("click", () => {
    const name = $("name-input").value.replace(/\s+/g, " ").trim().slice(0, 8);
    if (!name) { $("name-msg").textContent = "名前を入れるか、「あとで決める」を押してね"; return; }
    finishName(name);
  });
  $("name-skip").addEventListener("click", () => finishName(playerName()));
  $("name-input").addEventListener("keydown", (e) => { if (e.key === "Enter") $("name-ok").click(); });

  function renderPartner() {
    const grid = $("partner-grid"), locked = $("partner-locked");
    grid.innerHTML = ""; locked.innerHTML = "";
    C.FAIRIES.forEach((f) => (isLocked(f) ? locked : grid).appendChild(partnerCard(f)));
    fillBondPanel($("bond-panel"));
    $("partner-back").hidden = !partnerId;
  }

  function renderClassOpp() {
    const o = opponentById($("cpu-level").value), el = $("class-opp");
    if (o && o.full) {
      const bg = `url("${o.full}")`;
      el.style.setProperty("--s", o.fullScale || 1);
      if (el.dataset.src !== o.full) { el.dataset.src = o.full; el.style.backgroundImage = bg; el.classList.remove("in"); void el.offsetWidth; el.classList.add("in"); }
      el.setAttribute("aria-label", o.name); el.hidden = false;
    } else el.hidden = true;
    renderOppPick();
  }
  function renderOppPick() {
    const box = $("opp-pick"), st = loadStats(), cur = $("cpu-level").value; box.innerHTML = "";
    let label = "";
    if (testReady(st)) {
      const t = teacherFor(st), b = document.createElement("button"); b.type = "button"; b.className = "opp-pick-btn teacher";
      const av = document.createElement("span"); av.className = "avatar"; renderAvatar(av, t); b.appendChild(av);
      b.setAttribute("role", "radio"); b.setAttribute("aria-checked", String(cur === "teacher")); b.setAttribute("aria-label", `先生（${t.levelLabel}）`);
      b.classList.toggle("on", cur === "teacher");
      b.addEventListener("click", () => { $("cpu-level").value = "teacher"; SND.play("select"); renderClassOpp(); });
      if (cur === "teacher") label = `📝 ${t.levelLabel}<small>先生に勝つと${nextGrade(st).name}に進級</small>`;
      box.appendChild(b);
    }
    C.OPPONENTS.forEach((o) => {
      const b = document.createElement("button"); b.type = "button"; b.className = "opp-pick-btn";
      const open = isUnlocked(o, st), won = (st.byOpp[o.id] || {}).win > 0;
      b.setAttribute("role", "radio"); b.setAttribute("aria-checked", String(o.id === cur));
      if (open) {
        const av = document.createElement("span"); av.className = "avatar"; renderAvatar(av, o); b.appendChild(av);
        b.classList.toggle("won", won);
        b.setAttribute("aria-label", `${o.name}（${o.levelLabel}）`);
        b.classList.toggle("on", o.id === cur);
        b.addEventListener("click", () => { $("cpu-level").value = o.id; SND.play("select"); renderClassOpp(); });
        if (o.id === cur) label = `${o.name}（${o.levelLabel}）${won ? "<small>勝ったことがある相手（金のふち）</small>" : ""}`;
      } else {
        b.classList.add("locked"); b.textContent = "🔒"; b.setAttribute("aria-label", `まだ出会っていない相手（${unlockText(o)}）`);
        b.addEventListener("click", () => { $("opp-pick-label").textContent = `🔒 ？？？：${unlockText(o)}`; });
      }
      box.appendChild(b);
    });
    $("opp-pick-label").innerHTML = label;
  }
  $("cpu-level").addEventListener("change", renderClassOpp);
  function renderOpponentOptions() {
    const sel = $("cpu-level"); const prev = sel.value; const st = loadStats();
    sel.innerHTML = "";
    if (testReady(st)) { const opt = document.createElement("option"); opt.value = "teacher"; opt.textContent = `📝 先生（${teacherFor(st).levelLabel}）`; sel.appendChild(opt); }
    C.OPPONENTS.forEach((o) => {
      const opt = document.createElement("option");
      opt.value = o.id;
      if (isUnlocked(o, st)) { const won = (st.byOpp[o.id] || {}).win > 0; opt.textContent = `${won ? "✅ " : ""}${o.name}（${o.levelLabel}）`; }
      else { opt.textContent = `🔒 ？？？（${unlockText(o)}）`; opt.disabled = true; }
      sel.appendChild(opt);
    });
    const firstNew = C.OPPONENTS.find((o) => isUnlocked(o, st) && !((st.byOpp[o.id] || {}).win > 0));
    const prevOpt = prev && sel.querySelector(`option[value="${prev}"]`);
    sel.value = prevOpt && !prevOpt.disabled ? prev : (firstNew || C.OPPONENTS[0]).id;
    renderClassOpp();
  }
  renderOpponentOptions();

  function renderSoundButtons() {
    $("bgm-btn").textContent = BGM.isEnabled() ? "🎵 BGM：オン" : "🎵 BGM：オフ";
    const on = SND.isEnabled();
    $("sound-btn").textContent = on ? "🔊 音：オン" : "🔇 音：オフ";
    $("sound-btn2").textContent = on ? "🔊" : "🔇";
    $("sound-btn2").setAttribute("aria-label", on ? "音をオフにする" : "音をオンにする");
  }
  ["sound-btn", "sound-btn2"].forEach((id) => $(id).addEventListener("click", () => { SND.setEnabled(!SND.isEnabled()); renderSoundButtons(); }));
  $("bgm-btn").addEventListener("click", () => { BGM.setEnabled(!BGM.isEnabled()); renderSoundButtons(); });
  renderSoundButtons();

  const HOWTO_KEY = "lblia_1h1b_howto_v1";
  const W = (t) => t.replace(/\|/g, "<wbr>");
  const HOWTO = [
    W(`<p class="big-text">相手の|<b>秘密の4桁の数字</b>を|推理して|当てるゲームです。</p>
     <div class="demo secret"><span>？</span><span>？</span><span>？</span><span>？</span></div>
     <p class="ex"><b>先に|当てた方が|勝ち！</b></p>
     <small>あなたも|秘密の数字を|決めて、|相手と|交代で|当て合います。</small>`),
    W(`<p class="big-text">対戦の|流れ</p>
     <ol class="howto-steps">
       <li>あなたの|<b>秘密の数字</b>を|決める|（相手には|見えません）</li>
       <li>サイコロで|先攻・後攻を|決める</li>
       <li>交代で、|相手の数字を|予想して|<b>コール</b>する</li>
       <li>ヒントを|見ながら、|答えを|しぼりこむ</li>
     </ol>`),
    W(`<p class="big-text">数字の|決まり</p>
     <small>0〜9の|数字を|1回ずつ|使います。|同じ数字は|2回|使えません。</small>
     <p class="zero-rule"><b>0</b>だけは|いちばん左に|置けません！<br><span class="ng">✕ 0123</span>　<span class="ok">○ 1023</span></p>`),
    W(`<p class="big-text">コールすると|ヒントが|出ます。</p>
     <p class="ex">❤️ <b class="hit">H（ヒット）</b>…|数字も|場所も|大正解！</p>
     <p class="ex">💙 <b class="blow">B（ブロー）</b>…|数字は|当たり！|でも|場所が|違う</p>
     <div class="hb-example">
       <div class="hb-row"><em>秘密の数字</em><span>1</span><span>3</span><span>5</span><span>7</span></div>
       <div class="hb-row"><em>コール</em><span class="h">1</span><span class="b">5</span><span class="b">3</span><span class="x">2</span></div>
       <p class="hb-result">→ <b class="hit">1H</b>（1）<b class="blow">2B</b>（5と3）</p>
     </div>`),
    W(`<p class="big-text"><b class="hit">4H</b>に|なったら|大正解！🎉</p>
     <small>まずは|「練習モード」で|試してみよう！</small>`)
  ];
  let howtoPage = 0;
  function renderHowto(i) {
    howtoPage = i;
    $("howto-card").innerHTML = HOWTO[i];
    $("howto-dots").innerHTML = HOWTO.map((_, k) => `<i class="${k === i ? "on" : ""}"></i>`).join("");
    $("howto-prev").textContent = i === 0 ? "とばす" : "もどる";
    $("howto-next").textContent = i === HOWTO.length - 1 ? "はじめる！" : "つぎへ";
    const box = $("howto-fairies"); box.innerHTML = "";
    C.FAIRIES.filter((f) => !isLocked(f)).forEach((f) => { const a = document.createElement("span"); a.className = "avatar"; renderAvatar(a, f, "stand"); box.appendChild(a); });
  }
  function finishHowto() {
    try { localStorage.setItem(HOWTO_KEY, "seen"); } catch (e) {  }
    howtoSeen = true;
    setupFlow ? setupNext() : show("home");
  }
  $("howto-next").addEventListener("click", () => { SND.play("tap"); howtoPage < HOWTO.length - 1 ? renderHowto(howtoPage + 1) : finishHowto(); });
  $("howto-prev").addEventListener("click", () => { howtoPage === 0 ? finishHowto() : renderHowto(howtoPage - 1); });
  let howtoSeen = false;
  try { howtoSeen = localStorage.getItem(HOWTO_KEY) === "seen"; } catch (e) {  }

  $("start-btn").addEventListener("click", () => { setupFlow = true; setupNext(); });
  show("title");

  $("reset-btn").addEventListener("click", () => { $("reset-confirm").hidden = false; $("reset-btn").hidden = true; });
  $("reset-no").addEventListener("click", () => { $("reset-confirm").hidden = true; $("reset-btn").hidden = false; });
  $("reset-yes").addEventListener("click", () => {
    try { localStorage.removeItem(STATS_KEY); localStorage.removeItem(ONLINE_KEY); } catch (e) {  }
    $("reset-confirm").hidden = true; $("reset-btn").hidden = false;
    renderStats(); renderOpponentOptions();
  });

  document.querySelectorAll(".feedback-link").forEach((el) => {
    if (FEEDBACK_URL) { el.href = FEEDBACK_URL; el.hidden = false; } else { el.hidden = true; }
  });
  document.querySelectorAll(".feedback-section").forEach((el) => { el.hidden = !FEEDBACK_URL; });

  (function splash() {
    const el = $("splash"); if (!el) return;
    const close = () => { el.classList.add("hide"); setTimeout(() => el.remove(), 600); };
    const t = setTimeout(close, 1800);
    el.addEventListener("click", () => { clearTimeout(t); close(); });
  })();

  (() => {
    const st = loadStats();
    if (st.coinInit) return;
    st.coinInit = true; st.coins = (st.coins || 0) + gradeOf(st) * C.COINS_PER_GRADE;
    saveStats(st);
  })();

  (() => {
    const st = loadStats();
    st.gift = st.gift || {};
    if (st.gift.t1) return;
    st.gift.t1 = today(); st.coins = (st.coins || 0) + 100;
    saveStats(st);
    $("gift-overlay").hidden = false;
    $("gift-close").addEventListener("click", () => { $("gift-overlay").hidden = true; if (typeof renderRoom === "function") try { renderRoom(); } catch (e) {} });
  })();

  (() => {
    const st = loadStats();
    if (typeof st.grade === "number") return;
    st.grade = gradeOf(st); st.keepUnlocked = st.keepUnlocked || {};
    C.OPPONENTS.forEach((o) => { if (o.unlock && oldUnlocked(o, st)) st.keepUnlocked[o.id] = true; });
    saveStats(st);
    renderOpponentOptions();
  })();

  if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) navigator.serviceWorker.register("sw.js").catch(() => {  });
  (() => {
    const standalone = (window.matchMedia && matchMedia("(display-mode: standalone)").matches) || navigator.standalone === true;
    if (standalone) return;
    let deferred = null;
    const ua = navigator.userAgent;
    const ios = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    const inApp = /Line\/|FBAN|FBAV|Instagram|Twitter|Discord|; wv\)|MicroMessenger|KAKAOTALK/i.test(ua);
    $("install-btn").hidden = false;
    window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); deferred = e; });
    window.addEventListener("appinstalled", () => { $("install-btn").hidden = true; });
    $("install-btn").addEventListener("click", () => {
      if (deferred) { deferred.prompt(); deferred.userChoice.finally(() => { deferred = null; }); return; }
      $("install-text").textContent = inApp
        ? (ios ? "いまはアプリ（LINEなど）の中でゲームが開いています。右上か右下のメニューから「Safariで開く」（または「ブラウザで開く」）を選んで、Safari で開き直してから、もう一度このボタンを押してください。"
               : "いまはアプリ（LINEなど）の中でゲームが開いています。右上のメニュー（︙）から「Chromeで開く」（または「ブラウザで開く」）を選んで、Chrome で開き直してから、もう一度このボタンを押してください。")
        : ios
          ? "画面の下（または上）にある「共有」ボタン（□に↑の形）を押して、出てきた一覧を下にずらし、「ホーム画面に追加」を選んでください。1H1B の黒板のマークがホーム画面にできます。"
          : "右上のメニュー（︙）を押して、「ホーム画面に追加」または「アプリをインストール」を選んでください。1H1B の黒板のマークがホーム画面にできます。";
      $("install-help").hidden = false;
    });
    $("install-close").addEventListener("click", () => { $("install-help").hidden = true; });
  })();

  $("coach-next").addEventListener("click", coachNext);
  $("coach-skip").addEventListener("click", coachFinish);
  window.__h1b = { state: () => S };
})();
