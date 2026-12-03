(function (root) {
  "use strict";

  const other = (side) => (side === "host" ? "guest" : "host");

  function moveList(room) {
    const m = (room && room.moves) || {};
    return Object.keys(m).map(Number).sort((a, b) => a - b).map((k) => m[k]);
  }

  function derive(room, side) {
    const r = room || {};
    const moves = moveList(r);
    const res = {
      phase: "waiting",
      left: !!(r.quit && r.quit[other(side)]),
      oppOnline: !(r.online && r.online[other(side)] === false),
      first: r.first || (r.dice && r.dice.host !== r.dice.guest ? (r.dice.host > r.dice.guest ? "host" : "guest") : null),
      dice: r.dice || null,
      oppName: (r.names && typeof r.names[other(side)] === "string" ? r.names[other(side)] : "").slice(0, 8),
      oppFairy: (r.fairies && typeof r.fairies[other(side)] === "string" ? r.fairies[other(side)] : "").slice(0, 12),
      iStarted: !!(r.start && r.start[side]),
      moves,
      myHist: [], oppHist: [],
      round: Math.floor(moves.length / 2) + 1,
      myTurn: false,
      needJudge: null,
      outcome: null,
      oppSecret: r.reveal ? r.reveal[other(side)] || null : null
    };
    if (!r.guestUid) return res;
    if (!(r.ready && r.ready.host && r.ready.guest) || !res.first) { res.phase = "secret"; return res; }
    if (!(r.start && r.start.host && r.start.guest) && !(r.moves)) { res.phase = "dice"; return res; }
    res.phase = "play";
    let solved = { host: false, guest: false }, allDone = true;
    moves.forEach((mv, k) => {
      const done = !!(mv.skip || mv.result);
      if (!done) allDone = false;
      const h = mv.skip ? { skip: true } : { guess: String(mv.guess).split("").map(Number), result: mv.result || null };
      (mv.by === side ? res.myHist : res.oppHist).push(h);
      if (mv.result && mv.result.hit === 4) solved[mv.by] = true;
      if (mv.by === other(side) && !mv.skip && !mv.result) res.needJudge = { k, guess: String(mv.guess) };
    });
    if (allDone && moves.length > 0 && moves.length % 2 === 0 && (solved.host || solved.guest)) {
      res.phase = "over";
      res.oppSecret = res.oppSecret || (r.secrets && r.secrets[other(side)]) || null;
      res.outcome = solved.host && solved.guest ? "draw" : solved[side] ? "win" : "lose";
      return res;
    }
    if (r.surrender) {
      res.phase = "over";
      res.oppSecret = res.oppSecret || (r.secrets && r.secrets[other(side)]) || null;
      res.outcome = r.surrender === side ? "lose" : "win";
      return res;
    }
    const next = moves.length % 2 === 0 ? res.first : other(res.first);
    res.round = Math.floor(moves.length / 2) + 1;
    res.myTurn = allDone && next === side;
    res.waitingJudge = !allDone;
    return res;
  }

  function makeCode(rng = Math.random) {
    return String(Math.floor(rng() * 10000)).padStart(4, "0");
  }

  function newRoom(uid, now) { return { hostUid: uid, createdAt: now }; }
  const STALE_MS = 24 * 3600 * 1000;

  async function createRoom(db, uid, rng = Math.random) {
    for (let i = 0; i < 8; i++) {
      const code = makeCode(rng);
      const r = await db.transact("rooms/" + code, (cur) => {
        if (cur && !(cur.createdAt && db.clientNow() - cur.createdAt > STALE_MS)) return undefined;
        return newRoom(uid, db.now());
      });
      if (r.committed) return code;
    }
    throw new Error("合言葉を作れませんでした。もう一度ためしてね");
  }

  async function joinRoom(db, uid, code) {
    if (!/^[0-9]{4}$/.test(code)) throw new Error("合言葉は4けたの数字だよ");
    const host = await db.get("rooms/" + code + "/hostUid");
    if (!host) throw new Error("その合言葉の部屋はありません");
    if (host === uid) throw new Error("自分の部屋には入れません");
    const r = await db.transact("rooms/" + code + "/guestUid", (cur) => (cur === null || cur === undefined || cur === uid ? uid : undefined));
    if (!r.committed) throw new Error("その部屋はもう2人そろっています");
  }

  function makeClient(db, code, side, judge, onState, rng = Math.random, onError = () => {}) {
    const base = "rooms/" + code;
    let room = null, secret = null, revealed = false, firstAsked = false;
    const judging = new Map();
    const put = (p, v) => Promise.resolve().then(() => db.set(p, v)).catch((e) => onError(e));
    function react() {
      if (!room) return;
      const d = derive(room, side);
      if (side === "host" && room.ready && room.ready.host && room.ready.guest && !room.first && !room.dice && !firstAsked) {
        firstAsked = true;
        const a = 1 + Math.floor(rng() * 6); let b = 1 + Math.floor(rng() * 5); if (b >= a) b++;
        db.transact(base + "/dice", (cur) => cur || { host: a, guest: b });
      }
      if (d.needJudge && secret && !(judging.has(d.needJudge.k) && db.clientNow() - judging.get(d.needJudge.k) < 4000)) {
        judging.set(d.needJudge.k, db.clientNow());
        const r = judge(d.needJudge.guess.split("").map(Number), secret);
        put(base + "/moves/" + d.needJudge.k + "/result", { hit: r.hit, blow: r.blow });
      }
      if (d.phase === "over" && secret && !revealed) { revealed = true; put(base + "/reveal/" + side, secret.join("")); }
    }
    db.presence(base + "/online/" + side);
    const apply = (r) => { room = r; react(); onState(derive(r, side), r); };
    const unsub = db.watch(base, apply);
    let lastJson = "";
    const retry = setInterval(() => {
      react();
      Promise.resolve().then(() => db.get(base)).then((r) => { const j = JSON.stringify(r); if (r && j !== JSON.stringify(room) && j !== lastJson) { lastJson = j; apply(r); } }).catch(() => {});
    }, 2000);
    return {
      setSecret(s) { secret = s.slice(); put(base + "/secrets/" + side, secret.join("")); put(base + "/ready/" + side, true); react(); },
      hasSecret() { return !!secret; },
      start() { put(base + "/start/" + side, true); },
      setName(n) { n = String(n || "").trim().slice(0, 8); if (n) put(base + "/names/" + side, n); },
      setFairy(id) { id = String(id || "").slice(0, 12); if (/^[a-z]+$/.test(id)) put(base + "/fairies/" + side, id); },
      call(guess) {
        const d = derive(room, side);
        if (d.phase !== "play" || !d.myTurn) return false;
        const os = room.secrets && room.secrets[other(side)];
        const mv = { by: side, guess: guess.join("") };
        if (os && /^[0-9]{4}$/.test(os)) { const r = judge(guess, os.split("").map(Number)); mv.result = { hit: r.hit, blow: r.blow }; }
        put(base + "/moves/" + d.moves.length, mv);
        return true;
      },
      skip() {
        const d = derive(room, side);
        if (d.phase !== "play" || !d.myTurn) return false;
        put(base + "/moves/" + d.moves.length, { by: side, skip: true });
        return true;
      },
      surrender() { if (room && !room.surrender) put(base + "/surrender", side); },
      leave() { put(base + "/quit/" + side, true); clearInterval(retry); unsub(); }
    };
  }

  const api = { derive, makeCode, other, moveList, createRoom, joinRoom, makeClient, STALE_MS };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.H1B_ONLINE = api;
})(typeof window !== "undefined" ? window : this);
