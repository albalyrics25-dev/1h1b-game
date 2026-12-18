(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const FB = "https://www.gstatic.com/firebasejs/10.12.2/";
  const PREFIX = "lblia_1h1b_";
  const SKIP = ["lblia_1h1b_sound_v1", "lblia_1h1b_bgm_v1"];
  const K_ON = "lblia_1h1b_cloud_v1", K_SYNC = "lblia_1h1b_cloud_sync_v1", K_DIRTY = "lblia_1h1b_cloud_dirty_v1";
  const ls = {
    get: (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) {  } },
    del: (k) => { try { localStorage.removeItem(k); } catch (e) {  } }
  };
  const isOwn = (k) => k && k.startsWith(PREFIX) && !SKIP.includes(k) && !k.startsWith("lblia_1h1b_cloud_");

  function snapshot() {
    const d = {};
    try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (isOwn(k)) d[k.slice(PREFIX.length)] = localStorage.getItem(k); } } catch (e) {  }
    return d;
  }
  function apply(d) {
    try { for (let i = localStorage.length - 1; i >= 0; i--) { const k = localStorage.key(i); if (isOwn(k)) localStorage.removeItem(k); } } catch (e) {  }
    Object.keys(d || {}).forEach((k) => ls.set(PREFIX + k, d[k]));
  }
  function summary(d) {
    let st = {}; try { st = JSON.parse((d || {}).stats_v1 || "{}") || {}; } catch (e) { st = {}; }
    const R = (window.H1B_CHARS && window.H1B_CHARS.RANKS) || [];
    const g = Math.max(0, Math.min(R.length - 1, st.grade || 0));
    const wins = Object.values(st.byOpp || {}).reduce((a, o) => a + ((o && o.win) || 0), 0);
    return { name: (d || {}).name_v1 || "（名前なし）", rank: (R[g] && R[g].name) || "新入生", coins: st.coins || 0, wins, fresh: !st.grade && !wins && !(st.practice && st.practice.games) };
  }
  const same = (a, b) => JSON.stringify(a || {}) === JSON.stringify(b || {});

  async function firebaseCloud(config) {
    const [{ initializeApp, getApps }, A, D] = await Promise.all([import(FB + "firebase-app.js"), import(FB + "firebase-auth.js"), import(FB + "firebase-database.js")]);
    const app = getApps().length ? getApps()[0] : initializeApp(config);
    const auth = A.getAuth(app), db = D.getDatabase(app), r = (p) => D.ref(db, p);
    try { await A.getRedirectResult(auth); } catch (e) {  }
    return {
      onUser: (cb) => A.onAuthStateChanged(auth, (u) => cb(u && !u.isAnonymous ? { uid: u.uid, name: u.displayName || "", email: u.email || "" } : null)),
      login: async () => {
        const p = new A.GoogleAuthProvider();
        try { await A.signInWithPopup(auth, p); }
        catch (e) { if (/popup|cancelled|operation-not-supported/.test(String(e && e.code))) await A.signInWithRedirect(auth, p); else throw e; }
      },
      logout: () => A.signOut(auth),
      read: async (uid) => (await D.get(r("users/" + uid + "/save"))).val(),
      write: (uid, v) => D.set(r("users/" + uid + "/save"), v),
      stamp: () => D.serverTimestamp(),
      champion: async () => (await D.get(r("t/champion"))).val()
    };
  }
  let cp = null;
  function cloud() {
    if (window.__CLOUD_TEST) return (cp = cp || Promise.resolve(window.__CLOUD_TEST));
    if (!window.H1B_FIREBASE_CONFIG) return Promise.reject(new Error("準備中です"));
    return (cp = cp || firebaseCloud(window.H1B_FIREBASE_CONFIG));
  }

  let user = null, ready = false, timer = null;
  function status(t) { const el = $("cloud-status"); if (el) el.textContent = t; }
  function render() {
    const b = $("cloud-btn"); if (b) b.innerHTML = user ? "☁<br>ログイン中" : "☁<br>データを守る";
    $("cloud-out").hidden = !user; $("cloud-login").hidden = !!user;
    $("cloud-who").textContent = user ? `ログイン中：${user.name || user.email || "Googleアカウント"}` : "";
  }
  function open() { render(); $("cloud-overlay").hidden = false; cloud().catch(() => {}); }
  function close() { $("cloud-overlay").hidden = true; $("cloud-choose").hidden = true; }

  async function upload() {
    if (!user || !ready) return;
    const c = await cloud();
    const at = Date.now();
    await c.write(user.uid, { data: snapshot(), at });
    ls.set(K_SYNC, String(at)); ls.del(K_DIRTY);
    status("☁ ネットに保存しました");
  }
  function soon() { if (!user || !ready) return; clearTimeout(timer); timer = setTimeout(() => upload().catch((e) => status("保存できませんでした（" + (e.code || e.message || e) + "）")), 2000); }

  function choose(local, remote) {
    return new Promise((res) => {
      const L = summary(local), R = summary(remote);
      const card = (s) => `${s.name}／${s.rank}／🪙${s.coins}／勝ち${s.wins}回`;
      $("cloud-local").textContent = "この端末：" + card(L);
      $("cloud-remote").textContent = "ネット：" + card(R);
      $("cloud-overlay").hidden = false; $("cloud-choose").hidden = false;
      $("cloud-use-local").onclick = () => { $("cloud-choose").hidden = true; res("local"); };
      $("cloud-use-remote").onclick = () => { $("cloud-choose").hidden = true; res("remote"); };
    });
  }

  async function sync() {
    const c = await cloud();
    const remote = await c.read(user.uid), local = snapshot();
    const lastSync = Number(ls.get(K_SYNC) || 0), dirty = ls.get(K_DIRTY) === "1";
    if (!remote || !remote.data) { ready = true; await upload(); return; }
    if (same(remote.data, local)) { ready = true; ls.set(K_SYNC, String(remote.at || Date.now())); ls.del(K_DIRTY); status("☁ ネットの記録と同じです"); return; }
    let pick;
    if (summary(local).fresh) pick = "remote";
    else if (lastSync && (remote.at || 0) <= lastSync) pick = "local";
    else if (lastSync && !dirty) pick = "remote";
    else pick = await choose(local, remote.data);
    if (pick === "remote") { apply(remote.data); ls.set(K_SYNC, String(remote.at || Date.now())); ls.del(K_DIRTY); status("ネットの記録を読みこみました"); setTimeout(() => location.reload(), 600); return; }
    ready = true; await upload();
  }

  async function start(fromClick) {
    const c = await cloud();
    c.onUser(async (u) => {
      const was = user; user = u; render();
      if (!u) { ready = false; return; }
      if (was && was.uid === u.uid) return;
      ls.set(K_ON, "on");
      if (c.champion) c.champion().then((ch) => { ls.set("lblia_1h1b_champion_v1", JSON.stringify({ me: !!(ch && ch.uid === u.uid), week: (ch && ch.week) || "", name: (ch && ch.name) || "" })); window.dispatchEvent(new Event("h1b-champion")); }).catch(() => {});
      try { await sync(); } catch (e) { status("ネットにつながりませんでした（" + (e.code || e.message || e) + "）"); }
    });
    if (fromClick) await c.login();
  }

  function init() {
    if (!$("cloud-overlay")) return;
    $("cloud-btn").addEventListener("click", open);
    $("cloud-close").addEventListener("click", close);
    $("cloud-login").addEventListener("click", () => { status("ログインしています…"); start(true).catch((e) => status("ログインできませんでした（" + (e.code || e.message || e) + "）")); });
    $("cloud-out").addEventListener("click", async () => { const c = await cloud(); await upload().catch(() => {}); await c.logout(); ls.del(K_ON); user = null; ready = false; render(); status("ログアウトしました。記録はこの端末にも残っています"); });
    window.addEventListener("h1b-saved", () => { ls.set(K_DIRTY, "1"); soon(); });
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden" && user && ready && ls.get(K_DIRTY) === "1") upload().catch(() => {}); });
    render();
    if (ls.get(K_ON) === "on") start(false).catch(() => status("ネットにつながりませんでした"));
  }
  window.H1B_CLOUD = { snapshot, summary, upload: () => upload() };
  init();
})();
