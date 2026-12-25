(function () {
  "use strict";
  var NEW = "https://lbliagames.com/";
  var PREFIX = "lblia_1h1b_";
  var SKIP = /^lblia_1h1b_(cloud_|moved_)/;
  var MOVED = PREFIX + "moved_v1";
  var isOld = /github\.io$/.test(location.hostname);

  function b64(bytes) { var s = ""; for (var i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); }
  function unb64(t) { t = t.replace(/-/g, "+").replace(/_/g, "/"); while (t.length % 4) t += "="; var s = atob(t), a = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return a; }
  async function pipe(bytes, Stream) { return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new Stream("gzip"))).arrayBuffer()); }

  function collect() {
    var out = {};
    for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); if (k && k.indexOf(PREFIX) === 0 && !SKIP.test(k)) out[k] = localStorage.getItem(k); }
    return out;
  }
  async function pack(obj) {
    var bytes = new TextEncoder().encode(JSON.stringify(obj));
    if (typeof CompressionStream === "function") return "z" + b64(await pipe(bytes, CompressionStream));
    return "j" + b64(bytes);
  }
  async function unpack(t) {
    var bytes = unb64(t.slice(1));
    if (t[0] === "z") bytes = await pipe(bytes, DecompressionStream);
    return JSON.parse(new TextDecoder().decode(bytes));
  }

  var m = location.hash.match(/^#move=([zj][A-Za-z0-9_-]+)$/);
  if (m && !isOld) {
    var had = false;
    try { had = !!localStorage.getItem(PREFIX + "stats_v1"); } catch (e) {  }
    var ok = !had || confirm("この端末の新しいアドレスには、もう記録があります。\n前のアドレスの記録で上書きしますか？（上書きすると、こちらの記録は消えます）");
    window.__H1B_MOVING = ok;
    (async function () {
      try {
        if (ok) {
          var data = await unpack(m[1]);
          var old = []; for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); if (k && k.indexOf(PREFIX) === 0 && !SKIP.test(k)) old.push(k); }
          old.forEach(function (k) { localStorage.removeItem(k); });
          Object.keys(data).forEach(function (k) { if (k.indexOf(PREFIX) === 0 && !SKIP.test(k)) localStorage.setItem(k, String(data[k])); });
          sessionStorage.setItem(PREFIX + "moved", "1");
        }
      } catch (e) {
        alert("引っ越しがうまくいきませんでした。前のアドレスに戻って、もう一度ためしてね");
      }
      location.replace(NEW);
    })();
    return;
  }
  try {
    if (!isOld && sessionStorage.getItem(PREFIX + "moved")) {
      sessionStorage.removeItem(PREFIX + "moved");
      window.addEventListener("load", function () { setTimeout(function () { alert("🏠 引っ越し完了！ 前のアドレスの記録を持ってきたよ。これからは lbliagames.com で遊んでね"); }, 300); });
    }
  } catch (e) {  }

  if (!isOld) return;
  window.addEventListener("DOMContentLoaded", function () {
    var btn = document.getElementById("move-btn"), box = document.getElementById("move-box"), done = document.getElementById("move-done");
    if (!btn || !box) return;
    var moved = false; try { moved = !!localStorage.getItem(MOVED); } catch (e) {  }
    box.hidden = false;
    if (moved) {
      box.classList.add("moved");
      box.querySelector("p").innerHTML = "🏠 引っ越し済みです。これからは <b>lbliagames.com</b> で遊んでね（ホーム画面のアイコンも置き直してね）";
      btn.textContent = "新しいアドレスで開く";
      if (done) done.hidden = true;
      btn.addEventListener("click", function () { location.href = NEW; });
      return;
    }
    if (done) done.addEventListener("click", function () { try { localStorage.setItem(MOVED, String(Date.now())); } catch (e) {  } location.reload(); });
    btn.addEventListener("click", async function () {
      btn.disabled = true;
      try { localStorage.setItem(MOVED, String(Date.now())); } catch (e) {  }
      try {
        var url = NEW + "#move=" + (await pack(collect()));
        location.href = url;
      } catch (e) {
        btn.disabled = false;
        alert("引っ越しの準備ができませんでした。この画面を写真に撮ってリアに送ってね（" + e.message + "）");
      }
    });
  });
})();
