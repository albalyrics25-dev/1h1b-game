(function (root) {
  const CERT_TEXT = {
    "初級生": { from: "新入生", note: "ヒントを読む基本を、しっかりと身につけました" },
    "中級生": { from: "初級生", note: "ヒントを重ねて考える力が、着実に育っています" },
    "上級生": { from: "中級生", note: "少ない手数で答えに迫る推理力を備えています" },
    "優等生": { from: "上級生", note: "その冷静な推理は、全校生徒のお手本です" },
    "特待生": { from: "優等生", note: "あなたの推理こそ、ルミナリア学園の誇りです" }
  };
  function dateText(d) { return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`; }
  function span(cls, text) { const s = document.createElement("span"); s.className = cls; s.textContent = text; return s; }

  function render({ rank, name, date }) {
    const t = CERT_TEXT[rank] || { from: "", note: "" };
    const el = document.createElement("div");
    el.className = "cert";
    const img = document.createElement("img");
    img.src = "assets/cert_blank.webp"; img.alt = ""; img.draggable = false;
    el.appendChild(img);
    el.appendChild(span("cert-title", "進級認定証"));
    el.appendChild(span("cert-sub", `― ${rank} ―`));
    const nm = span("cert-name", `${name || "あなた"}　様`);
    nm.style.fontSize = Math.min(4.4, 34 / ([...(name || "あなた")].length + 2)) + "cqw";
    el.appendChild(nm);
    const body = span("cert-body", "");
    body.innerHTML = "";
    [`あなたは${t.from}の課程を修了し`, `${rank}へ進級することを認定します`].forEach((line) => body.appendChild(span("cert-line", line)));
    el.appendChild(body);
    el.appendChild(span("cert-note", t.note));
    el.appendChild(span("cert-date", dateText(date ? new Date(date) : new Date())));
    el.setAttribute("role", "img");
    el.setAttribute("aria-label", `進級認定証。${name || "あなた"}様。あなたは${t.from}の課程を修了し、${rank}へ進級することを認定します。${t.note}。${dateText(date ? new Date(date) : new Date())}。ルミナリア学園 校長 花井優也`);
    return el;
  }

  const api = { render, CERT_TEXT };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.H1B_CERT = api;
})(typeof window !== "undefined" ? window : this);
