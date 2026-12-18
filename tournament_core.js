(function (root) {
  "use strict";

  const CFG = {
    dow: 6, hour: 21, minute: 0,
    tz: 9,
    closeBeforeMin: 10,
    keepAfterH: 3,
    secretMs: 3 * 60 * 1000,
    turnMs: 65 * 1000,
    maxGames: 5,
    fee: 100, size: 8,
    dates: ["2026-12-26"]
  };
  const H = 3600 * 1000, D = 24 * H;

  function jst(ms, cfg = CFG) { return new Date(ms + cfg.tz * H); }
  function ymd(d) { return d.getUTCFullYear() + "-" + String(d.getUTCMonth() + 1).padStart(2, "0") + "-" + String(d.getUTCDate()).padStart(2, "0"); }
  function weekOf(now, cfg = CFG) {
    const j = jst(now - cfg.keepAfterH * H, cfg);
    const base = Date.UTC(j.getUTCFullYear(), j.getUTCMonth(), j.getUTCDate(), cfg.hour, cfg.minute) - cfg.tz * H;
    let add = (cfg.dow - j.getUTCDay() + 7) % 7;
    let mainAt = base + add * D;
    if (mainAt < now - cfg.keepAfterH * H) mainAt += 7 * D;
    return { week: ymd(jst(mainAt, cfg)), mainAt, closeAt: mainAt - cfg.closeBeforeMin * 60 * 1000, endAt: mainAt + cfg.keepAfterH * H };
  }
  function phase(now, pub, cfg = CFG) {
    const w = weekOf(now, cfg);
    if (!cfg.dates.includes(w.week)) return "soon";
    if (pub && pub.status === "done") return "done";
    if (now < w.closeAt) return "qual";
    if (now < w.mainAt) return "closed";
    return "main";
  }

  function valid(s) { return typeof s === "string" && /^[1-9][0-9]{3}$/.test(s) && new Set(s).size === 4; }
  function judge(g, s) { let hit = 0, blow = 0; for (let i = 0; i < 4; i++) { if (g[i] === s[i]) hit++; else if (s.includes(g[i])) blow++; } return { hit, blow }; }
  function randomSecret(rng = Math.random) {
    const d = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
    for (let i = d.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [d[i], d[j]] = [d[j], d[i]]; }
    if (d[0] === 0) [d[0], d[1]] = [d[1], d[0]];
    return d.slice(0, 4).join("");
  }
  const fail = (msg) => { const e = new Error(msg); e.userMessage = true; throw e; };
  const arr = (x) => (Array.isArray(x) ? x : x && typeof x === "object" ? Object.keys(x).map(Number).sort((a, b) => a - b).map((k) => x[k]) : []);

  function init(T, week) {
    T.pub = T.pub || {}; T.priv = T.priv || {};
    T.pub.week = week; T.pub.status = T.pub.status || "qual";
    T.pub.entries = T.pub.entries || {};
    T.priv.qual = T.priv.qual || {}; T.priv.ms = T.priv.ms || {};
    return T;
  }

  function enter(T, uid, name, fairy, now, rng = Math.random, cfg = CFG) {
    if (phase(now, T.pub, cfg) !== "qual") fail("いまは参加の受付をしていません");
    if (T.pub.entries[uid]) fail("もう参加しています");
    if (!T.priv.secret) T.priv.secret = randomSecret(rng);
    T.pub.entries[uid] = { name: String(name || "生徒").slice(0, 8), fairy: String(fairy || "").replace(/[^a-z]/g, "").slice(0, 12), at: now, done: false };
    return T.pub.entries[uid];
  }
  function qualStart(T, uid, now, cfg = CFG) {
    if (phase(now, T.pub, cfg) !== "qual") fail("予選は締め切りました");
    if (!T.pub.entries[uid]) fail("先に参加してね");
    if (!T.priv.qual[uid]) T.priv.qual[uid] = { start: now, guesses: [] };
    return { start: T.priv.qual[uid].start };
  }
  function qualGuess(T, uid, guess, now, cfg = CFG) {
    if (phase(now, T.pub, cfg) !== "qual") fail("予選は締め切りました");
    const e = T.pub.entries[uid]; if (!e) fail("先に参加してね");
    if (e.done) fail("予選はもう終わっています");
    if (!valid(guess)) fail("0〜9を1回ずつ使った4けた（先頭は0以外）で入れてね");
    const q = T.priv.qual[uid] = T.priv.qual[uid] || { start: now, guesses: [] };
    q.guesses = arr(q.guesses);
    const r = judge(guess, T.priv.secret);
    q.guesses.push({ g: guess, h: r.hit, b: r.blow });
    if (r.hit === 4) { e.done = true; e.moves = q.guesses.length; e.ms = Math.max(0, now - q.start); }
    else e.tries = q.guesses.length;
    return { hit: r.hit, blow: r.blow, moves: q.guesses.length, done: e.done, ms: e.ms };
  }
  function ranking(pub) {
    return Object.keys((pub && pub.entries) || {}).map((uid) => Object.assign({ uid }, pub.entries[uid])).filter((e) => e.done)
      .sort((a, b) => a.moves - b.moves || a.ms - b.ms || a.at - b.at);
  }

  function newMatch(id, a, b, round, now, cfg) {
    const m = { id, round, a: a || null, b: b || null, status: "secret", game: 1, ready: { a: false, b: false }, moves: [], games: [], deadline: now + cfg.secretMs, winner: null };
    if (!m.a || !m.b) { m.status = "over"; m.winner = m.a ? "a" : m.b ? "b" : null; m.reason = "bye"; }
    return m;
  }
  function buildBracket(T, now, rng = Math.random, cfg = CFG) {
    if (T.pub.bracket || T.pub.status === "done") return false;
    const top = ranking(T.pub).slice(0, cfg.size);
    T.pub.seeds = top.map((e) => e.uid);
    T.pub.status = "main";
    if (top.length === 0) { T.pub.status = "done"; T.pub.champion = null; T.pub.bracket = { rounds: [] }; return true; }
    if (top.length === 1) { T.pub.status = "done"; T.pub.champion = { uid: top[0].uid, name: top[0].name }; T.pub.bracket = { rounds: [] }; return true; }
    let size = 2; while (size < top.length) size *= 2;
    const slots = top.map((e) => e.uid).concat(Array(size - top.length).fill(null));
    for (let i = slots.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [slots[i], slots[j]] = [slots[j], slots[i]]; }
    const people = slots.filter(Boolean), pairs = size / 2, out = [];
    const byes = size - people.length;
    for (let k = 0; k < pairs; k++) out.push(k < byes ? [people.shift(), null] : [people.shift(), people.shift()]);
    for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
    T.pub.matches = {};
    const ids = out.map((p, k) => { const id = "r0m" + k; T.pub.matches[id] = newMatch(id, p[0], p[1], 0, now, cfg); return id; });
    T.pub.bracket = { rounds: [ids], round: 0, size };
    return true;
  }
  function sideOf(m, uid) { return m.a === uid ? "a" : m.b === uid ? "b" : null; }
  const other = (s) => (s === "a" ? "b" : "a");
  function seedIndex(T, uid) { const i = arr(T.pub.seeds).indexOf(uid); return i < 0 ? 99 : i; }
  function finish(T, m, winner, reason, now) {
    m.status = "over"; m.winner = winner; m.reason = reason; m.endedAt = now;
    const ms = T.priv.ms[m.id + "g" + m.game] || {};
    m.games = arr(m.games); m.games.push({ moves: arr(m.moves), secrets: { a: ms.a || null, b: ms.b || null }, outcome: winner ? winner : "draw" });
    m.moves = [];
  }
  function startTurns(m, now, rng) { m.status = "play"; m.first = rng() < 0.5 ? "a" : "b"; m.moves = []; m.turnDeadline = now + CFG.turnMs; }
  function setSecret(T, mid, uid, secret, now, rng = Math.random) {
    const m = T.pub.matches && T.pub.matches[mid]; if (!m) fail("試合が見つかりません");
    const s = sideOf(m, uid); if (!s) fail("この試合の選手ではありません");
    if (m.status !== "secret") fail("いまは数字を決める時間ではありません");
    if (!valid(secret)) fail("0〜9を1回ずつ使った4けた（先頭は0以外）で入れてね");
    const key = mid + "g" + m.game;
    T.priv.ms[key] = T.priv.ms[key] || {}; T.priv.ms[key][s] = secret;
    m.ready = m.ready || {}; m.ready[s] = true;
    if (m.ready.a && m.ready.b) startTurns(m, now, rng);
    return true;
  }
  function whoseTurn(m) { const n = arr(m.moves).length; return n % 2 === 0 ? m.first : other(m.first); }
  function afterMove(T, m, now, rng) {
    const mv = arr(m.moves); m.moves = mv;
    if (mv.length % 2 === 0) {
      const solved = { a: mv.some((x) => x.by === "a" && x.h === 4), b: mv.some((x) => x.by === "b" && x.h === 4) };
      if (solved.a && solved.b) {
        const ms = T.priv.ms[m.id + "g" + m.game] || {};
        m.games = arr(m.games); m.games.push({ moves: mv, secrets: { a: ms.a || null, b: ms.b || null }, outcome: "draw" });
        if (m.games.length >= CFG.maxGames) { m.moves = []; m.status = "over"; m.winner = seedIndex(T, m.a) <= seedIndex(T, m.b) ? "a" : "b"; m.reason = "draws"; m.endedAt = now; return; }
        m.game += 1; m.moves = []; m.ready = { a: false, b: false }; m.status = "secret"; m.deadline = now + CFG.secretMs; delete m.first; delete m.turnDeadline;
        return;
      }
      if (solved.a || solved.b) { finish(T, m, solved.a ? "a" : "b", "solved", now); return; }
    }
    m.turnDeadline = now + CFG.turnMs;
  }
  function call(T, mid, uid, guess, now, rng = Math.random) {
    const m = T.pub.matches && T.pub.matches[mid]; if (!m) fail("試合が見つかりません");
    const s = sideOf(m, uid); if (!s) fail("この試合の選手ではありません");
    if (m.status !== "play") fail("いまはコールできません");
    if (whoseTurn(m) !== s) fail("相手のターンです");
    if (!valid(guess)) fail("0〜9を1回ずつ使った4けた（先頭は0以外）で入れてね");
    const os = (T.priv.ms[mid + "g" + m.game] || {})[other(s)];
    const r = judge(guess, os);
    m.moves = arr(m.moves); m.moves.push({ by: s, g: guess, h: r.hit, b: r.blow });
    afterMove(T, m, now, rng);
    return { hit: r.hit, blow: r.blow };
  }
  function surrender(T, mid, uid, now) {
    const m = T.pub.matches && T.pub.matches[mid]; if (!m) fail("試合が見つかりません");
    const s = sideOf(m, uid); if (!s) fail("この試合の選手ではありません");
    if (m.status === "over") return false;
    finish(T, m, other(s), "surrender", now); return true;
  }
  function advance(T, now, rng = Math.random, cfg = CFG) {
    let changed = false;
    const w = weekOf(now, cfg);
    if (!cfg.dates.includes(w.week)) return false;
    if (!T.pub.bracket && T.pub.status !== "done" && now >= w.mainAt) changed = buildBracket(T, now, rng, cfg) || changed;
    if (!T.pub.bracket || T.pub.status === "done") return changed;
    Object.values(T.pub.matches || {}).forEach((m) => {
      if (m.status === "secret" && now > m.deadline) {
        const r = m.ready || {};
        if (r.a && !r.b) finish(T, m, "a", "noshow", now);
        else if (r.b && !r.a) finish(T, m, "b", "noshow", now);
        else finish(T, m, seedIndex(T, m.a) <= seedIndex(T, m.b) ? "a" : "b", "noshow_both", now);
        changed = true;
      } else if (m.status === "play" && now > m.turnDeadline) {
        m.moves = arr(m.moves); m.moves.push({ by: whoseTurn(m), skip: true }); afterMove(T, m, now, rng); changed = true;
      }
    });
    const rounds = arr(T.pub.bracket.rounds).map(arr), cur = rounds[rounds.length - 1];
    const ms = cur.map((id) => T.pub.matches[id]);
    if (ms.every((m) => m.status === "over")) {
      const winners = ms.map((m) => (m.winner ? m[m.winner] : null));
      if (winners.length === 1) {
        const uid = winners[0];
        T.pub.status = "done"; T.pub.champion = uid ? { uid, name: (T.pub.entries[uid] || {}).name || "" } : null; T.pub.endedAt = now;
        return true;
      }
      const r = rounds.length, ids = [];
      for (let k = 0; k < winners.length / 2; k++) { const id = "r" + r + "m" + k; T.pub.matches[id] = newMatch(id, winners[2 * k], winners[2 * k + 1], r, now, cfg); ids.push(id); }
      rounds.push(ids); T.pub.bracket.rounds = rounds; T.pub.bracket.round = r;
      changed = true;
      advance(T, now, rng, cfg);
    }
    return changed;
  }
  function view(m, uid) {
    const s = sideOf(m, uid); if (!s) return null;
    const mv = arr(m.moves);
    return {
      side: s, opp: m[other(s)], status: m.status, game: m.game, iReady: !!(m.ready && m.ready[s]), oppReady: !!(m.ready && m.ready[other(s)]),
      myTurn: m.status === "play" && whoseTurn(m) === s, turnDeadline: m.turnDeadline, deadline: m.deadline,
      mine: mv.filter((x) => x.by === s), theirs: mv.filter((x) => x.by !== s), winner: m.winner ? (m.winner === s ? "me" : "opp") : null, reason: m.reason,
      games: arr(m.games)
    };
  }
  function nextDate(now, cfg = CFG) { const wk = weekOf(now, cfg).week; return cfg.dates.filter((d) => d >= wk).sort()[0] || null; }
  function roundName(r, size) { const total = Math.round(Math.log2(size || 8)), left = total - r; return left === 1 ? "決勝" : left === 2 ? "準決勝" : "1回戦"; }

  const api = { CFG, nextDate, weekOf, phase, valid, judge, randomSecret, init, enter, qualStart, qualGuess, ranking, buildBracket, setSecret, call, surrender, advance, view, whoseTurn, roundName, arr, sideOf };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.H1B_TOURNEY = api;
})(typeof window !== "undefined" ? window : this);
