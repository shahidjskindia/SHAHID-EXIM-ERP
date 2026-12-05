/* SHAHID ERP hybrid browser integration.
   Frontend only calls the secured ERP backend. Provider/Kasm secrets never reach this file. */
(function () {
  "use strict";
  const cfg = () => window.SHAHID_BROWSER_CONFIG || {};
  const apiBase = () => String(cfg().apiBaseUrl || "").replace(/\/+$/, "");
  const token = () => {
    try { return typeof cfg().getAccessToken === "function" ? String(cfg().getAccessToken() || "") : ""; }
    catch (_) { return ""; }
  };
  const $ = id => document.getElementById(id);
  const setText = (id, text) => { const el = $(id); if (el) el.textContent = text; };
  const safeUrl = value => {
    try { const u = new URL(value); return /^https?:$/.test(u.protocol) ? u.href : ""; }
    catch (_) { return ""; }
  };
  async function api(path, options = {}) {
    if (!apiBase()) throw new Error("Backend URL is not configured. Set apiBaseUrl in browser-config.js.");
    const accessToken = token();
    if (!accessToken) throw new Error("Secure ERP API login token is not available. Connect the verified login/JWT provider before using remote browser or AI APIs.");
    const response = await fetch(apiBase() + path, {
      method: options.method || "GET",
      headers: {
        "Content-Type": "application/json",
        "Authorization": "Bearer " + accessToken,
        ...(options.headers || {})
      },
      body: options.body ? JSON.stringify(options.body) : undefined,
      credentials: "omit",
      cache: "no-store"
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || data.message || ("Backend request failed (" + response.status + ")."));
    return data;
  }

  function renderResults(items) {
    const host = $("shahid-web-results");
    if (!host) return;
    host.replaceChildren();
    if (!Array.isArray(items) || !items.length) {
      host.innerHTML = '<div class="sh-browser-empty">No results returned. Check the query or search provider configuration.</div>';
      return;
    }
    items.slice(0, 20).forEach(item => {
      const card = document.createElement("article");
      card.className = "sh-browser-result";
      const title = document.createElement("h4");
      const link = document.createElement("a");
      link.href = safeUrl(item.link || item.url) || "#";
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = item.title || item.name || item.link || "Search result";
      title.appendChild(link);
      const desc = document.createElement("p");
      desc.textContent = item.snippet || item.description || "";
      const source = document.createElement("small");
      source.textContent = item.displayLink || item.source || item.link || "";
      const actions = document.createElement("div");
      actions.className = "sh-browser-result-actions";
      const openButton = document.createElement("button");
      openButton.type = "button";
      openButton.className = "btn btn-sm btn-primary";
      openButton.textContent = "Open in Remote Browser";
      openButton.addEventListener("click", async () => {
        const target = safeUrl(item.link || item.url);
        if (!target) return;
        try { await navigator.clipboard.writeText(target); } catch (_) {}
        const started = await window.shahidStartRemoteBrowser();
        setText("shahid-web-status", started
          ? "The result URL has been copied. Paste it into the address bar inside the remote Chromium workspace."
          : "The result URL has been copied, but the remote browser could not start. Check backend setup and retry.");
      });
      actions.appendChild(openButton);
      card.append(title, desc, source, actions);
      host.appendChild(card);
    });
  }

  async function searchWeb(query) {
    const q = String(query || "").trim();
    if (!q) return;
    setText("shahid-web-status", "Searching the web…");
    const host = $("shahid-web-results");
    if (host) host.innerHTML = '<div class="sh-browser-empty">Searching…</div>';
    try {
      const data = await api("/api/search/web", { method: "POST", body: { query: q } });
      renderResults(data.items || []);
      setText("shahid-web-status", "Search completed. Select a result and open its URL in the remote Chromium workspace.");
      try {
        const key = "shahid_erp_web_history_v2";
        const old = JSON.parse(localStorage.getItem(key) || "[]");
        localStorage.setItem(key, JSON.stringify([q, ...old.filter(x => x !== q)].slice(0, 12)));
      } catch (_) {}
    } catch (error) {
      setText("shahid-web-status", error.message);
      if (host) host.innerHTML = '<div class="sh-browser-empty">' + escapeText(error.message) + '</div>';
    }
  }

  function escapeText(value) {
    return String(value).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  window.shahidWebGo = async function () {
    const query = String($("shahid-web-query")?.value || "").trim();
    const directUrl = safeUrl(query);
    if (directUrl) {
      try { await navigator.clipboard.writeText(directUrl); } catch (_) {}
      const started = await window.shahidStartRemoteBrowser();
      setText("shahid-web-status", started
        ? "Website URL copied. Paste it into the address bar inside the remote Chromium workspace."
        : "Website URL copied, but the remote browser could not start. Check backend setup and retry.");
      return;
    }
    searchWeb(query);
  };
  window.shahidQuickSearch = function (query) {
    const input = $("shahid-web-query");
    if (input) input.value = query;
    searchWeb(query);
  };
  window.shahidOpenBookmark = function (url) {
    const safe = safeUrl(url);
    if (!safe) return;
    const input = $("shahid-web-query");
    if (input) input.value = safe;
    setText("shahid-web-status", "Open this URL in the address bar inside the remote Chromium workspace.");
    window.shahidStartRemoteBrowser();
  };
  window.shahidBrowserNav = function (action) {
    if (action === "reload") window.shahidReloadRemoteBrowser();
    else setText("shahid-web-status", "Use the Back and Forward controls inside the remote Chromium workspace.");
  };
  window.shahidBrowserHome = function () {
    const frame = $("shahid-web-iframe");
    if (frame) { frame.src = "about:blank"; frame.classList.remove("is-active"); }
    const placeholder = $("shahid-browser-placeholder");
    if (placeholder) placeholder.hidden = false;
    setText("shahid-browser-connection-status", "Not connected");
  };
  window.shahidStartRemoteBrowser = async function () {
    const frame = $("shahid-web-iframe");
    const placeholder = $("shahid-browser-placeholder");
    const start = $("shahid-browser-start");
    if (!frame) return;
    if (start) { start.disabled = true; start.textContent = "Starting…"; }
    setText("shahid-browser-connection-status", "Connecting…");
    setText("shahid-web-status", "Requesting an isolated remote Chromium session…");
    try {
      const data = await api("/api/browser/session", { method: "POST", body: {} });
      const connectUrl = safeUrl(data.connectUrl || data.connect_url);
      if (!connectUrl) throw new Error("Backend did not return a valid Kasm connect URL.");
      const kasmOrigin = new URL(connectUrl).origin;
      frame.allow = "autoplay; clipboard-read; clipboard-write; fullscreen; microphone; camera; window-management; self; " + kasmOrigin;
      frame.src = connectUrl;
      frame.classList.add("is-active");
      if (placeholder) placeholder.hidden = true;
      setText("shahid-browser-connection-status", "Session ready");
      setText("shahid-web-status", "Remote Chromium is ready. Navigate to any compatible website using the browser address bar inside the workspace.");
      if ($("shahid-browser-reload")) $("shahid-browser-reload").disabled = false;
      if ($("shahid-browser-close")) $("shahid-browser-close").disabled = false;
      frame.dataset.sessionId = data.sessionId || data.session_id || "";
      return true;
    } catch (error) {
      setText("shahid-browser-connection-status", "Not connected");
      setText("shahid-web-status", error.message);
      if (placeholder) {
        placeholder.hidden = false;
        const p = placeholder.querySelector("p");
        if (p) p.textContent = error.message;
      }
      return false;
    } finally {
      if (start) { start.disabled = false; start.textContent = "▶ Start Browser"; }
    }
  };
  window.shahidReloadRemoteBrowser = function () {
    const frame = $("shahid-web-iframe");
    if (!frame || !frame.src || frame.src === "about:blank") return;
    try { frame.contentWindow.location.reload(); }
    catch (_) { setText("shahid-web-status", "The remote workspace controls its own page refresh. Use Reload inside the remote browser toolbar."); }
  };
  window.shahidCloseRemoteBrowser = function () {
    const frame = $("shahid-web-iframe");
    if (frame) { frame.src = "about:blank"; frame.classList.remove("is-active"); delete frame.dataset.sessionId; }
    const placeholder = $("shahid-browser-placeholder");
    if (placeholder) placeholder.hidden = false;
    setText("shahid-browser-connection-status", "View closed");
    setText("shahid-web-status", "The view was closed. The server-side session may remain active until Kasm session timeout or administrator cleanup.");
    if ($("shahid-browser-reload")) $("shahid-browser-reload").disabled = true;
    if ($("shahid-browser-close")) $("shahid-browser-close").disabled = true;
  };

  const AI_HISTORY_KEY = "shahid_erp_ai_history_v2";
  function aiHistory() { try { return JSON.parse(localStorage.getItem(AI_HISTORY_KEY) || "[]"); } catch (_) { return []; } }
  function renderAIHistory() {
    const host = $("shahid-ai-history");
    if (!host) return;
    const items = aiHistory();
    host.replaceChildren();
    if (!items.length) { host.innerHTML = '<div class="sh-ai-empty">No recent AI searches yet.</div>'; return; }
    items.forEach(prompt => {
      const row = document.createElement("div"); row.className = "sh-ai-history-item";
      const text = document.createElement("span"); text.textContent = prompt;
      text.addEventListener("click", () => window.shahidSetAIPrompt(prompt));
      const gem = document.createElement("button"); gem.className = "btn btn-sm btn-primary"; gem.textContent = "Gemini";
      gem.addEventListener("click", () => { window.shahidSetAIPrompt(prompt); window.shahidLaunchAI("gemini"); });
      const chat = document.createElement("button"); chat.className = "btn btn-sm btn-success"; chat.textContent = "ChatGPT";
      chat.addEventListener("click", () => { window.shahidSetAIPrompt(prompt); window.shahidLaunchAI("chatgpt"); });
      row.append(text, gem, chat); host.appendChild(row);
    });
  }
  window.shahidSetAIPrompt = function (value) { const el = $("shahid-ai-prompt"); if (el) { el.value = value || ""; el.focus(); } };
  window.shahidCopyAIPrompt = async function () {
    const text = String($("shahid-ai-prompt")?.value || "").trim();
    if (!text) return;
    try { await navigator.clipboard.writeText(text); setText("shahid-ai-status", "Prompt copied."); }
    catch (_) { setText("shahid-ai-status", "Clipboard access is unavailable in this browser."); }
  };
  window.shahidClearAIHistory = function () { localStorage.removeItem(AI_HISTORY_KEY); renderAIHistory(); };
  function renderAI(provider, data) {
    const host = $("shahid-ai-result");
    if (!host) return;
    const section = document.createElement("section");
    const heading = document.createElement("h4"); heading.textContent = provider;
    const body = document.createElement("div"); body.className = "sh-ai-answer-text"; body.textContent = data.answer || "No answer text returned.";
    section.append(heading, body);
    const sources = Array.isArray(data.sources) ? data.sources : [];
    if (sources.length) {
      const list = document.createElement("ol"); list.className = "sh-ai-source-list";
      sources.slice(0, 10).forEach(source => {
        const url = safeUrl(source.url || source.uri);
        if (!url) return;
        const li = document.createElement("li"); const a = document.createElement("a");
        a.href = url; a.target = "_blank"; a.rel = "noopener noreferrer"; a.textContent = source.title || url;
        li.appendChild(a); list.appendChild(li);
      });
      section.appendChild(list);
    }
    host.appendChild(section);
  }
  window.shahidLaunchAI = async function (provider) {
    const prompt = String($("shahid-ai-prompt")?.value || "").trim();
    if (!prompt) { setText("shahid-ai-status", "Enter a question first."); return; }
    const selected = provider === "both" ? ["gemini", "openai"] : [provider === "chatgpt" ? "openai" : "gemini"];
    const host = $("shahid-ai-result");
    if (host) { host.replaceChildren(); host.innerHTML = '<div class="sh-ai-empty">Generating response…</div>'; }
    setText("shahid-ai-status", "Requesting " + selected.join(" + ") + "…");
    try {
      const old = aiHistory();
      localStorage.setItem(AI_HISTORY_KEY, JSON.stringify([prompt, ...old.filter(x => x !== prompt)].slice(0, 12)));
      renderAIHistory();
      if (host) host.replaceChildren();
      for (const item of selected) {
        const data = await api("/api/ai/" + item, { method: "POST", body: { prompt } });
        renderAI(item === "openai" ? "ChatGPT" : "Gemini", data);
      }
      setText("shahid-ai-status", "Response received inside SHAHID ERP.");
    } catch (error) {
      if (host) host.innerHTML = '<div class="sh-ai-empty">' + escapeText(error.message) + '</div>';
      setText("shahid-ai-status", "Request failed.");
    }
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", renderAIHistory);
  else renderAIHistory();
})();
