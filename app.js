/* DIYM HQ dashboard. Tasks are GitHub issues in a private repo.
   Status: closed = Done; label status:review = Review; label status:doing = In progress; otherwise To do.
   Assignee: label role:<key>. Flags: label blocked, label priority:high.
   Body lines "Due: YYYY-MM-DD" and "Thread: <url>" hold the due date and the Claude thread link.
   Feed posts are comments that start with <!-- feed {"role":"smm","kind":"daily","stats":{...}} -->. */
(function () {
  "use strict";
  const CFG = window.HQ;
  const API = "https://api.github.com";
  const REPO = `/repos/${CFG.owner}/${CFG.repo}`;
  const TOKEN_KEY = "diymhq.token";
  const ROLE = Object.fromEntries(CFG.roles.map(r => [r.key, r]));
  const STATUSES = [
    { key: "todo",   label: "To do",       color: "var(--s-todo)" },
    { key: "doing",  label: "In progress", color: "var(--s-doing)" },
    { key: "review", label: "Review",      color: "var(--s-review)" },
    { key: "done",   label: "Done",        color: "var(--s-done)" }
  ];
  const KINDS = ["update", "done", "blocked", "daily", "report", "decision"];
  const DAY = 86400000;

  const state = {
    token: localStorage.getItem(TOKEN_KEY) || "",
    tasks: [], feedIssue: null, comments: [], issueByUrl: {},
    view: "board", person: "", q: "", onlyBlocked: false,
    projects: [], collapsed: JSON.parse(localStorage.getItem("diymhq.collapsed") || "{}"), openDone: {}, project: "",
    calMonth: null, tables: {}, loadedAt: null
  };

  // ---------- helpers ----------
  const $ = s => document.querySelector(s);
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const safeUrl = u => /^https:\/\//i.test(u || "") ? u : "";
  const initials = n => (n || "?").split(/\s+/).map(w => w[0]).slice(0, 2).join("").toUpperCase();
  const avatar = (key, cls = "") => {
    const r = ROLE[key];
    return r ? `<span class="av ${cls}" style="background:${r.color}" title="${esc(r.name)} · ${esc(r.role)}">${esc(initials(r.name))}</span>`
             : `<span class="av none ${cls}" title="Unassigned">?</span>`;
  };
  const shortRole = key => ROLE[key] ? ROLE[key].role.split(/[\s&]/)[0] : "";
  const firstName = key => ROLE[key] ? `${shortRole(key)} · ${ROLE[key].name.split(" ")[0]}` : "Unassigned";
  const ymd = d => { const x = new Date(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`; };
  const today = () => ymd(new Date());
  const fmtDate = s => { if (!s) return ""; const d = new Date(s + "T00:00:00"); return d.toLocaleDateString(undefined, { day: "numeric", month: "short" }); };
  const ago = iso => {
    const s = (Date.now() - new Date(iso).getTime()) / 1000;
    if (s < 60) return "just now"; if (s < 3600) return `${Math.floor(s / 60)} min ago`;
    if (s < 86400) return `${Math.floor(s / 3600)} h ago`; if (s < 7 * 86400) return `${Math.floor(s / 86400)} d ago`;
    return new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" });
  };
  function toast(msg, err) {
    const t = $("#toast"); t.textContent = msg; t.className = "toast" + (err ? " err" : ""); t.hidden = false;
    clearTimeout(toast.t); toast.t = setTimeout(() => (t.hidden = true), err ? 6000 : 2500);
  }

  async function gh(path, opts = {}) {
    const res = await fetch(API + path, {
      method: opts.method || "GET",
      headers: { Authorization: `Bearer ${state.token}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", ...(opts.body ? { "Content-Type": "application/json" } : {}) },
      body: opts.body ? JSON.stringify(opts.body) : undefined,
      cache: "no-store"
    });
    if (!res.ok) {
      let m = ""; try { m = (await res.json()).message; } catch (e) {}
      const err = new Error(`GitHub ${res.status}${m ? ": " + m : ""}`); err.status = res.status; throw err;
    }
    return res.status === 204 ? null : res.json();
  }

  // ---------- parsing ----------
  function parseTask(i) {
    const labels = i.labels.map(l => typeof l === "string" ? l : l.name);
    const roleLbl = labels.find(l => l.startsWith("role:"));
    let status = "todo";
    if (i.state === "closed") status = "done";
    else if (labels.includes("status:review")) status = "review";
    else if (labels.includes("status:doing")) status = "doing";
    const body = i.body || "";
    const due = (body.match(/^Due:\s*(\d{4}-\d{2}-\d{2})/mi) || [])[1] || "";
    const thread = (body.match(/^Thread:\s*(\S+)/mi) || [])[1] || "";
    const started = (body.match(/^Started:\s*(\S+)/mi) || [])[1] || "";
    const finished = (body.match(/^Finished:\s*(\S+)/mi) || [])[1] || "";
    const note = body.split("\n").filter(l => !/^(Due|Thread|Started|Finished):/i.test(l.trim()) && l.trim() !== "---").join("\n").trim();
    return {
      n: i.number, title: i.title, ms: i.milestone ? i.milestone.number : 0, url: i.html_url, apiUrl: i.url,
      role: roleLbl ? roleLbl.slice(5) : "", status,
      blocked: labels.includes("blocked"), high: labels.includes("priority:high"),
      due, thread, note, labels, comments: i.comments,
      created: started || i.created_at, updated: i.updated_at, closed: i.closed_at ? (finished || i.closed_at) : null,
      extra: body.split("\n").filter(l => /^(Started|Finished):/i.test(l.trim())),
      closedNotPlanned: i.state_reason === "not_planned"
    };
  }
  function buildBody(t) {
    const lines = [];
    if (t.due) lines.push(`Due: ${t.due}`);
    if (t.thread) lines.push(`Thread: ${t.thread}`);
    if (t.extra) lines.push(...t.extra);
    if (lines.length && t.note) lines.push("---");
    if (t.note) lines.push(t.note);
    return lines.join("\n");
  }
  function buildLabels(t, keep = []) {
    const managed = l => l.startsWith("role:") || l.startsWith("status:") || l === "blocked" || l === "priority:high";
    const out = keep.filter(l => !managed(l));
    if (t.role) out.push(`role:${t.role}`);
    if (t.status === "doing") out.push("status:doing");
    if (t.status === "review") out.push("status:review");
    if (t.blocked) out.push("blocked");
    if (t.high) out.push("priority:high");
    return out;
  }
  function parseFeed(c) {
    const m = (c.body || "").match(/^\s*<!--\s*feed\s+(\{[\s\S]*?\})\s*-->/);
    let meta = {};
    if (m) { try { meta = JSON.parse(m[1]); } catch (e) {} }
    const text = (c.body || "").replace(/<!--[\s\S]*?-->/g, "").replace(/\n*-{3,}\s*\n_Generated by \[Claude Code\]\([^)]*\)_\s*$/, "").trim();
    const issueN = Number((c.issue_url || "").split("/").pop());
    return { id: c.id, at: c.created_at, role: meta.role || "", kind: KINDS.includes(meta.kind) ? meta.kind : "update", stats: meta.stats && typeof meta.stats === "object" ? meta.stats : null, text, url: c.html_url, issueN, author: c.user && c.user.login };
  }

  function parseProject(m) {
    const d = m.description || "";
    return {
      n: m.number, title: m.title, open: m.state === "open", due: m.due_on ? m.due_on.slice(0, 10) : "",
      goal: ((d.match(/^Goal:\s*(.+)$/mi) || [])[1] || "").trim().replace(/^to set.*$/i, ""),
      lead: ((d.match(/^Lead:\s*(\S+)/mi) || [])[1] || "").trim(),
      notes: d.split("\n").filter(l => !/^(Goal|Lead):/i.test(l.trim())).join("\n").trim()
    };
  }
  const projDesc = p => [`Goal: ${p.goal || "to set"}`, p.lead ? `Lead: ${p.lead}` : "", p.notes || ""].filter(Boolean).join("\n");
  const projName = n => { const p = state.projects.find(p => p.n === n); return p ? p.title : "No project"; };

  // ---------- loading ----------
  async function load(quiet) {
    try {
      const all = [];
      for (let page = 1; page < 20; page++) {
        const batch = await gh(`${REPO}/issues?state=all&per_page=100&page=${page}&sort=updated&direction=desc`);
        all.push(...batch.filter(i => !i.pull_request));
        if (batch.length < 100) break;
      }
      const ms = await gh(`${REPO}/milestones?state=all&per_page=100&sort=due_on`);
      state.projects = ms.map(parseProject).sort((a, b) => a.n - b.n);
      const feedRaw = all.find(i => i.labels.some(l => (l.name || l) === "feed"));
      state.feedIssue = feedRaw ? feedRaw.number : null;
      state.tasks = all.filter(i => !i.labels.some(l => (l.name || l) === "feed")).map(parseTask);
      const cs = await gh(`${REPO}/issues/comments?sort=created&direction=desc&per_page=100`);
      state.comments = cs.map(parseFeed);
      state.loadedAt = new Date();
      render();
    } catch (e) {
      if (e.status === 401) { localStorage.removeItem(TOKEN_KEY); state.token = ""; showSetup("That key was not accepted by GitHub. Please make a new one."); return; }
      if (e.status === 404) { showSetup(`GitHub could not find ${CFG.owner}/${CFG.repo} with this key. Check that the key has access to that repository.`); return; }
      if (!quiet) toast(e.message, true);
    }
  }

  // ---------- setup screen ----------
  function showSetup(err) {
    $("#app").hidden = true;
    const s = $("#setup"); s.hidden = false;
    const link = `https://github.com/settings/personal-access-tokens/new?name=DIYM+HQ+dashboard&description=Read+and+write+tasks+on+the+DIYM+HQ+dashboard&target_name=${encodeURIComponent(CFG.owner)}&expires_in=366&issues=write`;
    s.innerHTML = `
      <h1>DIYM HQ</h1>
      <p>This dashboard is private. It shows the tasks stored in the private GitHub repo <b>${esc(CFG.owner)}/${esc(CFG.repo)}</b>, so it needs a GitHub key once on each device. The key stays only in this browser.</p>
      <ol>
        <li>Open <a href="${link}" target="_blank" rel="noopener">GitHub: new fine-grained token</a>.</li>
        <li>Under <b>Repository access</b> choose <b>Only select repositories</b> and pick <b>${esc(CFG.repo)}</b>.</li>
        <li>Under <b>Permissions</b>, set <b>Issues</b> to <b>Read and write</b> (Metadata read-only is added automatically).</li>
        <li>Press <b>Generate token</b>, copy it, and paste it here.</li>
      </ol>
      ${err ? `<p class="err">${esc(err)}</p>` : ""}
      <input id="tok" type="password" placeholder="github_pat_..." autocomplete="off">
      <button id="tok-save" class="btn primary">Open dashboard</button>
      <p class="muted">Anyone who opens this page without a key sees only this screen.</p>`;
    $("#tok-save").onclick = () => {
      const v = $("#tok").value.trim(); if (!v) return;
      state.token = v; localStorage.setItem(TOKEN_KEY, v); start();
    };
  }

  // ---------- filtering ----------
  function visible(tasks) {
    const q = state.q.toLowerCase();
    return tasks.filter(t =>
      (!state.person || t.role === state.person) &&
      (!state.project || t.ms === Number(state.project)) &&
      (!state.onlyBlocked || t.blocked) &&
      (!q || t.title.toLowerCase().includes(q) || t.note.toLowerCase().includes(q) || String(t.n) === q.replace("#", "")));
  }
  const isLate = t => t.status !== "done" && t.due && t.due < today();

  // ---------- render ----------
  function render() {
    $("#sync").textContent = state.loadedAt ? `Updated ${state.loadedAt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}` : "";
    renderPeopleFilter();
    const pf = $("#project-filter");
    pf.innerHTML = `<option value="">All projects</option>` + state.projects.filter(p => p.open).map(p => `<option value="${p.n}" ${String(p.n) === state.project ? "selected" : ""}>${esc(p.title)}</option>`).join("");
    document.querySelectorAll(".tab").forEach(b => b.classList.toggle("active", b.dataset.view === state.view));
    document.querySelectorAll(".view").forEach(v => (v.hidden = v.id !== "view-" + state.view));
    $("#filters").hidden = state.view === "people";
    ({ board: renderBoard, people: renderPeople, calendar: renderCalendar, insights: renderInsights, activity: renderActivity })[state.view]();
  }

  function renderPeopleFilter() {
    $("#people-filter").innerHTML =
      `<button class="chip all ${state.person ? "" : "on"}" data-person="">Everyone</button>` +
      CFG.roles.map(r => `<button class="chip ${state.person === r.key ? "on" : ""}" data-person="${r.key}">${avatar(r.key)}<b class="rl">${esc(shortRole(r.key))}</b>${esc(r.name.split(" ")[0])}</button>`).join("");
  }

  function cardHtml(t) {
    const tags = [];
    if (t.blocked) tags.push(`<span class="tag red">Blocked</span>`);
    if (t.high) tags.push(`<span class="tag amber">High priority</span>`);
    if (t.due) tags.push(`<span class="tag ${isLate(t) ? "red" : ""}" title="Due date">${isLate(t) ? "Overdue · " : ""}${esc(fmtDate(t.due))}</span>`);
    if (t.status === "done" && t.closed) tags.push(`<span class="tag">Done ${esc(ago(t.closed))}</span>`);
    if (t.comments) tags.push(`<span title="Comments">💬 ${t.comments}</span>`);
    return `<div class="card ${t.blocked && t.status !== "done" ? "blocked" : ""} ${t.status === "done" ? "is-done" : ""}" draggable="true" data-n="${t.n}">
      <button class="tick ${t.status === "done" ? "done" : ""}" data-tick="${t.n}" title="${t.status === "done" ? "Reopen" : "Mark done"}">✓</button>
      <div class="card-body"><div class="card-title">${esc(t.title)}</div>
      <div class="meta"><span class="who">${avatar(t.role)}${esc(firstName(t.role))}</span>${tags.join("")}</div></div></div>`;
  }

  function sortTasks(list, status) {
    if (status === "done") return list.sort((a, b) => (b.closed || "").localeCompare(a.closed || ""));
    return list.sort((a, b) =>
      (b.blocked - a.blocked) || (b.high - a.high) ||
      ((a.due || "9999") .localeCompare(b.due || "9999")) || b.updated.localeCompare(a.updated));
  }

  function renderBoard() {
    const tasks = visible(state.tasks).filter(t => !t.closedNotPlanned);
    const lanes = state.projects.filter(p => p.open || tasks.some(t => t.ms === p.n && t.status !== "done"))
      .filter(p => !state.project || p.n === Number(state.project)).map(p => ({ ...p }));
    if (tasks.some(t => !t.ms || !state.projects.find(p => p.n === t.ms))) lanes.push({ n: 0, title: "No project", goal: "", lead: "", open: true });
    const filtering = state.person || state.q || state.onlyBlocked;
    const cols = STATUSES.filter(s => s.key !== "done");
    let html = "";
    lanes.forEach(p => {
      const mine = tasks.filter(t => (p.n ? t.ms === p.n : !t.ms || !state.projects.find(x => x.n === t.ms)));
      if (filtering && !mine.length) return;
      const all = state.tasks.filter(t => !t.closedNotPlanned && (p.n ? t.ms === p.n : false));
      const doneAll = all.filter(t => t.status === "done").length, pct = all.length ? Math.round(100 * doneAll / all.length) : 0;
      const open = mine.filter(t => t.status !== "done"), done = sortTasks(mine.filter(t => t.status === "done"), "done");
      const col = p.n in state.collapsed ? !!state.collapsed[p.n] : !open.length;
      const blocked = open.filter(t => t.blocked).length, review = open.filter(t => t.status === "review").length;
      html += `<section class="lane ${col ? "collapsed" : ""}" data-ms="${p.n}">
        <div class="lane-head">
          <button class="caret" data-collapse="${p.n}" title="${col ? "Expand" : "Collapse"}">${col ? "▸" : "▾"}</button>
          <div class="ltitle"><b ${p.n ? `data-proj="${p.n}"` : ""}>${esc(p.title)}</b>${p.goal ? `<span class="goal">🎯 ${esc(p.goal)}</span>` : p.n ? `<span class="goal muted">No goal set</span>` : ""}</div>
          ${p.lead ? `<span class="who">${avatar(p.lead)}${esc(firstName(p.lead))}</span>` : ""}
          ${p.due ? `<span class="tag" title="Project deadline">${esc(fmtDate(p.due))}</span>` : ""}
          ${blocked ? `<span class="tag red">${blocked} blocked</span>` : ""}${review ? `<span class="tag green">${review} to review</span>` : ""}
          ${col && !open.length ? `<span class="tag">No open tasks</span>` : col ? `<span class="tag">${open.length} open</span>` : ""}
          ${p.n ? `<span class="prog" title="${doneAll} of ${all.length} tasks done"><span class="bar"><i style="width:${pct}%"></i></span>${doneAll}/${all.length}</span>` : ""}
          <button class="col-add" data-add="todo" data-addms="${p.n}" title="Add a task to this project">+</button>
        </div>
        ${col ? "" : `<div class="lane-cols">${cols.map(s => {
          const list = sortTasks(open.filter(t => t.status === s.key), s.key);
          return `<div class="column st-${s.key}" data-status="${s.key}" data-ms="${p.n}"><div class="chead"><span class="dot" style="background:${s.color}"></span>${s.label}<span class="count">${list.length}</span></div><div class="cards">${list.map(cardHtml).join("")}</div></div>`;
        }).join("")}
          <div class="column donecol st-done" data-status="done" data-ms="${p.n}">
            <div class="chead"><span class="dot" style="background:var(--s-done)"></span>Done<span class="count">${done.length}</span></div>
            ${done.length ? `<button class="done-toggle" data-opendone="${p.n}">${state.openDone[p.n] ? "Hide finished tasks" : `Show ${done.length} finished`}</button>` : ""}
            ${state.openDone[p.n] ? `<div class="cards">${done.map(cardHtml).join("")}</div>` : ""}
          </div></div>`}
      </section>`;
    });
    if (!lanes.length) html += `<div class="empty">No projects yet. Use “+ New project”.</div>`;
    $("#view-board").innerHTML = `<div class="lanes">${html}</div>`;
    wireBoard();
  }

  function wireBoard() {
    const root = $("#view-board");
    root.querySelectorAll(".card").forEach(c => {
      c.addEventListener("click", e => { if (!e.target.closest(".tick")) openTask(Number(c.dataset.n)); });
      c.addEventListener("dragstart", e => { e.dataTransfer.setData("text/plain", c.dataset.n); c.classList.add("dragging"); });
      c.addEventListener("dragend", () => c.classList.remove("dragging"));
    });
    root.querySelectorAll("[data-tick]").forEach(b => b.addEventListener("click", e => {
      e.stopPropagation(); const t = byN(Number(b.dataset.tick));
      setStatus(t, t.status === "done" ? "todo" : "done");
    }));
    root.querySelectorAll(".column").forEach(col => {
      col.addEventListener("dragover", e => { e.preventDefault(); col.classList.add("drop"); });
      col.addEventListener("dragleave", e => { if (!col.contains(e.relatedTarget)) col.classList.remove("drop"); });
      col.addEventListener("drop", e => {
        e.preventDefault(); col.classList.remove("drop");
        const t = byN(Number(e.dataTransfer.getData("text/plain"))); if (!t) return;
        const ms = Number(col.dataset.ms);
        if (t.status !== col.dataset.status || t.ms !== ms) setStatus(t, col.dataset.status, ms);
      });
    });
    root.querySelectorAll("[data-add]").forEach(b => b.addEventListener("click", () => openNew(b.dataset.add, Number(b.dataset.addms) || 0)));
    root.querySelectorAll("[data-collapse]").forEach(b => b.addEventListener("click", () => {
      const k = b.dataset.collapse; const lane = b.closest(".lane"); state.collapsed[k] = lane.classList.contains("collapsed") ? 0 : 1;
      localStorage.setItem("diymhq.collapsed", JSON.stringify(state.collapsed)); renderBoard();
    }));
    root.querySelectorAll("[data-opendone]").forEach(b => b.addEventListener("click", () => { const k = b.dataset.opendone; state.openDone[k] = !state.openDone[k]; renderBoard(); }));
    root.querySelectorAll("[data-proj]").forEach(b => b.addEventListener("click", () => openProject(Number(b.dataset.proj))));
  }

  const byN = n => state.tasks.find(t => t.n === n);

  function renderPeople() {
    const weekAgo = new Date(Date.now() - 7 * DAY).toISOString();
    $("#view-people").innerHTML = `<div class="people">${CFG.roles.map(r => {
      const mine = state.tasks.filter(t => t.role === r.key && !t.closedNotPlanned);
      const open = mine.filter(t => t.status !== "done");
      const doing = mine.filter(t => t.status === "doing" || t.status === "review");
      const doneWeek = mine.filter(t => t.status === "done" && (t.closed || "") >= weekAgo).length;
      const daily = state.comments.find(c => c.role === r.key && c.stats);
      const last = state.comments.find(c => c.role === r.key);
      const lastAt = [last && last.at, ...mine.map(t => t.updated)].filter(Boolean).sort().pop();
      return `<div class="pcard">
        <div class="phead">${avatar(r.key, "lg")}<div><div class="pname"><span class="tag" style="margin-right:6px">${esc(r.role)}</span>${esc(r.name)}</div><div class="prole">${esc(r.role)} · ${esc(r.area)}</div></div></div>
        <div class="pnums">
          <div class="pnum"><b>${open.filter(t => t.status === "todo").length}</b><span>To do</span></div>
          <div class="pnum"><b>${doing.length}</b><span>Active</span></div>
          <div class="pnum"><b style="${open.some(t => t.blocked) ? "color:var(--danger)" : ""}">${open.filter(t => t.blocked).length}</b><span>Blocked</span></div>
          <div class="pnum"><b>${doneWeek}</b><span>Done 7d</span></div>
        </div>
        ${doing.length ? `<div class="plist">${doing.slice(0, 4).map(t => `<a data-open="${t.n}" class="${t.status}">${esc(t.title)}${t.status === "review" ? " (review)" : ""}</a>`).join("")}</div>` : `<div class="empty" style="padding:4px;text-align:left">Nothing in progress</div>`}
        ${daily ? `<div><div class="hlabel">Latest check-in · ${esc(ago(daily.at))}</div><div class="stats">${Object.entries(daily.stats).map(([k, v]) => `<span class="tag">${esc(k)}: <b>${esc(v)}</b></span>`).join("")}</div></div>` : ""}
        <div class="pfoot"><span>${lastAt ? "Last activity " + esc(ago(lastAt)) : "No activity yet"}</span><a data-filter="${r.key}" href="#">See on board</a></div>
      </div>`;
    }).join("")}</div>`;
    $("#view-people").querySelectorAll("[data-open]").forEach(a => a.addEventListener("click", () => openTask(Number(a.dataset.open))));
    $("#view-people").querySelectorAll("[data-filter]").forEach(a => a.addEventListener("click", e => { e.preventDefault(); state.person = a.dataset.filter; state.view = "board"; render(); }));
  }

  function renderCalendar() {
    if (!state.calMonth) { const d = new Date(); state.calMonth = new Date(d.getFullYear(), d.getMonth(), 1); }
    const m = state.calMonth, first = new Date(m), start = new Date(m);
    start.setDate(1 - ((first.getDay() + 6) % 7)); // Monday first
    const tasks = visible(state.tasks).filter(t => t.due && !t.closedNotPlanned);
    const noDue = visible(state.tasks).filter(t => !t.due && t.status !== "done").length;
    let cells = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map(d => `<div class="dow">${d}</div>`).join("");
    for (let i = 0; i < 42; i++) {
      const d = new Date(start); d.setDate(start.getDate() + i); const key = ymd(d);
      if (i >= 35 && d.getMonth() !== m.getMonth()) break;
      const evs = tasks.filter(t => t.due === key);
      cells += `<div class="day ${d.getMonth() !== m.getMonth() ? "out" : ""} ${key === today() ? "today" : ""}"><span class="dnum">${d.getDate()}</span>
        ${evs.map(t => `<div class="cev ${t.status === "done" ? "done" : ""} ${isLate(t) ? "late" : ""}" style="border-color:${ROLE[t.role] ? ROLE[t.role].color : "#c9ced6"}" data-open="${t.n}" title="${esc(firstName(t.role))}: ${esc(t.title)}">${esc(t.title)}</div>`).join("")}</div>`;
    }
    $("#view-calendar").innerHTML = `<div class="cal-head"><button class="btn" id="cal-prev">‹</button><h2>${m.toLocaleDateString(undefined, { month: "long", year: "numeric" })}</h2><button class="btn" id="cal-next">›</button><button class="btn ghost" id="cal-today">Today</button></div>
      <div class="cal">${cells}</div>
      <div class="nodue">${noDue ? `${noDue} open task${noDue > 1 ? "s have" : " has"} no due date. Open a task to set one.` : "Every open task has a due date."}</div>`;
    $("#cal-prev").onclick = () => { state.calMonth = new Date(m.getFullYear(), m.getMonth() - 1, 1); renderCalendar(); };
    $("#cal-next").onclick = () => { state.calMonth = new Date(m.getFullYear(), m.getMonth() + 1, 1); renderCalendar(); };
    $("#cal-today").onclick = () => { state.calMonth = null; renderCalendar(); };
    $("#view-calendar").querySelectorAll("[data-open]").forEach(a => a.addEventListener("click", () => openTask(Number(a.dataset.open))));
  }

  // ---------- insights ----------
  function renderInsights() {
    const tasks = visible(state.tasks).filter(t => !t.closedNotPlanned);
    const open = tasks.filter(t => t.status !== "done");
    const weekAgo = new Date(Date.now() - 7 * DAY).toISOString();
    const kpis = [
      ["Open tasks", open.length],
      ["In progress", open.filter(t => t.status === "doing").length],
      ["Waiting for review", open.filter(t => t.status === "review").length],
      ["Blocked", open.filter(t => t.blocked).length, true],
      ["Overdue", open.filter(isLate).length, true],
      ["Done last 7 days", tasks.filter(t => t.status === "done" && (t.closed || "") >= weekAgo).length]
    ];
    // weekly throughput, last 8 weeks (weeks start Monday)
    const mon = new Date(); mon.setHours(0, 0, 0, 0); mon.setDate(mon.getDate() - ((mon.getDay() + 6) % 7));
    const weeks = [];
    for (let i = 7; i >= 0; i--) { const s = new Date(mon.getTime() - i * 7 * DAY); weeks.push({ s, e: new Date(s.getTime() + 7 * DAY), v: 0 }); }
    tasks.filter(t => t.status === "done" && t.closed).forEach(t => { const c = new Date(t.closed); const w = weeks.find(w => c >= w.s && c < w.e); if (w) w.v++; });
    const wk = weeks.map(w => ({ label: w.s.toLocaleDateString(undefined, { day: "numeric", month: "short" }), v: w.v, tip: `Week of ${w.s.toLocaleDateString(undefined, { day: "numeric", month: "short" })}: ${w.v} done` }));
    // workload by person
    const people = CFG.roles.map(r => ({ key: r.key, name: firstName(r.key), todo: open.filter(t => t.role === r.key && t.status === "todo").length, doing: open.filter(t => t.role === r.key && t.status === "doing").length, review: open.filter(t => t.role === r.key && t.status === "review").length }))
      .filter(p => !state.person || p.key === state.person);
    // average days to finish per person (closed tasks, last 90 days)
    const since = new Date(Date.now() - 90 * DAY).toISOString();
    const cyc = CFG.roles.map(r => {
      const d = tasks.filter(t => t.role === r.key && t.status === "done" && t.closed >= since).map(t => (new Date(t.closed) - new Date(t.created)) / DAY);
      return { name: firstName(r.key), n: d.length, avg: d.length ? d.reduce((a, b) => a + b, 0) / d.length : null };
    }).filter(x => x.n);

    $("#view-insights").innerHTML = `
      <div class="kpis">${kpis.map(([k, v, bad]) => `<div class="kpi"><div class="k">${k}</div><div class="v ${bad && v ? "bad" : ""}">${v}</div></div>`).join("")}</div>
      <div class="charts">
        <div class="panel"><h3>Tasks finished per week</h3><div class="sub"><span>Last 8 weeks</span><button class="linkbtn" data-table="wk">${state.tables.wk ? "Show chart" : "Show table"}</button></div>
          ${state.tables.wk ? table(["Week of", "Done"], wk.map(w => [w.label, w.v])) : barChart(wk, "var(--s-done)")}</div>
        <div class="panel"><h3>Open work by person</h3><div class="sub"><span>To do, in progress and review</span><button class="linkbtn" data-table="pp">${state.tables.pp ? "Show chart" : "Show table"}</button></div>
          ${state.tables.pp ? table(["Person", "To do", "In progress", "Review"], people.map(p => [p.name, p.todo, p.doing, p.review])) : stackChart(people)}</div>
        <div class="panel"><h3>Project progress</h3><div class="sub"><span>Finished tasks out of all tasks, open projects</span></div>
          ${state.projects.filter(p => p.open).map(p => { const all = state.tasks.filter(t => t.ms === p.n && !t.closedNotPlanned), d = all.filter(t => t.status === "done").length, pct = all.length ? Math.round(100 * d / all.length) : 0;
            return `<div class="prow" data-tip="${esc(`${p.title}: ${d} of ${all.length} done${p.goal ? " · Goal: " + p.goal : ""}`)}"><span class="pn">${esc(p.title)}</span><span class="bar wide"><i style="width:${pct}%"></i></span><span class="pv">${d}/${all.length}</span></div>`; }).join("")}</div>
        <div class="panel"><h3>Average days to finish a task</h3><div class="sub"><span>Tasks closed in the last 90 days</span></div>
          ${cyc.length ? table(["Person", "Tasks", "Avg days"], cyc.map(c => [c.name, c.n, c.avg.toFixed(1)])) : `<div class="empty">No finished tasks yet</div>`}</div>
      </div>`;
    $("#view-insights").querySelectorAll("[data-table]").forEach(b => b.addEventListener("click", () => { state.tables[b.dataset.table] = !state.tables[b.dataset.table]; renderInsights(); }));
    wireTips($("#view-insights"));
  }

  function table(head, rows) {
    return `<table class="data"><thead><tr>${head.map((h, i) => `<th class="${i ? "n" : ""}">${esc(h)}</th>`).join("")}</tr></thead><tbody>${rows.map(r => `<tr>${r.map((c, i) => `<td class="${i ? "n" : ""}">${esc(c)}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
  }
  function niceMax(v) { if (v <= 4) return 4; const p = Math.pow(10, Math.floor(Math.log10(v))); return Math.ceil(v / p) * p; }

  function barChart(data, color) {
    const W = 460, H = 220, L = 28, B = 24, T = 10, R = 6;
    const max = niceMax(Math.max(...data.map(d => d.v), 1));
    const bw = (W - L - R) / data.length, y = v => T + (H - T - B) * (1 - v / max);
    const ticks = [0, max / 2, max];
    let s = ticks.map(t => `<line class="grid" x1="${L}" x2="${W - R}" y1="${y(t)}" y2="${y(t)}"/><text x="${L - 6}" y="${y(t) + 4}" text-anchor="end">${t}</text>`).join("");
    data.forEach((d, i) => {
      const x = L + i * bw + bw * 0.2, w = bw * 0.6, h = H - B - y(d.v);
      if (d.v) s += `<path d="${roundTop(x, y(d.v), w, h, 4)}" fill="${color}"/>`;
      if (d.v) s += `<text x="${x + w / 2}" y="${y(d.v) - 4}" text-anchor="middle">${d.v}</text>`;
      s += `<text x="${x + w / 2}" y="${H - 6}" text-anchor="middle">${esc(d.label)}</text>`;
      s += `<rect class="hit" x="${L + i * bw}" y="${T}" width="${bw}" height="${H - T - B}" data-tip="${esc(d.tip)}"/>`;
    });
    return `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Tasks finished per week">${s}</svg>`;
  }
  function roundTop(x, y, w, h, r) {
    r = Math.min(r, h, w / 2);
    return `M${x},${y + h} V${y + r} Q${x},${y} ${x + r},${y} H${x + w - r} Q${x + w},${y} ${x + w},${y + r} V${y + h} Z`;
  }
  function stackChart(people) {
    const keys = [["todo", "To do", "var(--s-todo)"], ["doing", "In progress", "var(--s-doing)"], ["review", "Review", "var(--s-review)"]];
    const W = 520, row = 26, L = 120, R = 30, H = people.length * row + 8;
    const max = niceMax(Math.max(1, ...people.map(p => p.todo + p.doing + p.review)));
    const x = v => (W - L - R) * v / max;
    let s = "";
    people.forEach((p, i) => {
      const yy = 4 + i * row, h = 16; let cx = L;
      s += `<text x="${L - 8}" y="${yy + 12}" text-anchor="end">${esc(p.name)}</text>`;
      const segs = keys.filter(k => p[k[0]]);
      segs.forEach((k, j) => {
        const w = x(p[k[0]]); const last = j === segs.length - 1;
        const ww = Math.max(w - (last ? 0 : 2), 1);
        s += last ? `<path d="${roundRight(cx, yy, ww, h, 4)}" fill="${k[2]}"/>` : `<rect x="${cx}" y="${yy}" width="${ww}" height="${h}" fill="${k[2]}"/>`;
        cx += w;
      });
      const tot = p.todo + p.doing + p.review;
      if (tot) s += `<text x="${cx + 6}" y="${yy + 12}">${tot}</text>`;
      s += `<rect class="hit" x="0" y="${yy - 4}" width="${W}" height="${row}" data-tip="${esc(`${p.name}: ${p.todo} to do, ${p.doing} in progress, ${p.review} in review`)}"/>`;
    });
    return `<div class="legend">${keys.map(k => `<span><i style="background:${k[2]}"></i>${k[1]}</span>`).join("")}</div>
      <svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Open work by person">${s}</svg>`;
  }
  function roundRight(x, y, w, h, r) {
    r = Math.min(r, w, h / 2);
    return `M${x},${y} H${x + w - r} Q${x + w},${y} ${x + w},${y + r} V${y + h - r} Q${x + w},${y + h} ${x + w - r},${y + h} H${x} Z`;
  }
  function wireTips(root) {
    const tip = $("#tip");
    root.querySelectorAll("[data-tip]").forEach(el => {
      el.addEventListener("mousemove", e => { tip.textContent = el.dataset.tip; tip.hidden = false; tip.style.left = e.clientX + 12 + "px"; tip.style.top = e.clientY + 12 + "px"; });
      el.addEventListener("mouseleave", () => (tip.hidden = true));
    });
  }

  // ---------- activity ----------
  function renderActivity() {
    const q = state.q.toLowerCase();
    const since = new Date(Date.now() - 30 * DAY).toISOString();
    const closes = state.tasks.filter(t => t.status === "done" && !t.closedNotPlanned && (t.closed || "") >= since)
      .map(t => ({ at: t.closed, role: t.role, kind: "done", text: `Finished: ${t.title}`, issueN: t.n, synthetic: true }));
    const items = [...state.comments, ...closes].sort((a, b) => b.at.localeCompare(a.at))
      .filter(c => (!state.person || c.role === state.person) && (!q || c.text.toLowerCase().includes(q)));
    let html = `<div class="post"><select id="post-role">${CFG.roles.map(r => `<option value="${r.key}" ${r.key === "pm" ? "selected" : ""}>${esc(r.name)}</option>`).join("")}</select>
      <select id="post-kind">${KINDS.map(k => `<option>${k}</option>`).join("")}</select>
      <input id="post-text" placeholder="Post an update to the team feed"><button class="btn primary" id="post-go">Post</button></div><div class="feed">`;
    let lastDay = "";
    items.forEach(c => {
      const d = new Date(c.at).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });
      if (d !== lastDay) { html += `<div class="fday">${esc(d)}</div>`; lastDay = d; }
      const task = c.issueN !== state.feedIssue ? byN(c.issueN) : null;
      html += `<div class="fitem">${avatar(c.role)}<div class="fmain">
        <div class="ftop"><b>${esc(ROLE[c.role] ? ROLE[c.role].name : (c.author || "Someone"))}</b><span class="kind ${c.kind}">${c.kind}</span><span>${new Date(c.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
        ${task && !c.synthetic ? `<a data-open="${task.n}" href="#">on: ${esc(task.title)}</a>` : ""}${c.synthetic ? `<a data-open="${task.n}" href="#">open</a>` : ""}</div>
        <div class="ftext">${esc(c.text)}</div>
        ${c.stats ? `<div class="stats" style="margin-top:6px">${Object.entries(c.stats).map(([k, v]) => `<span class="tag">${esc(k)}: <b>${esc(v)}</b></span>`).join("")}</div>` : ""}
      </div></div>`;
    });
    html += items.length ? "</div>" : `<div class="empty">No activity yet</div></div>`;
    $("#view-activity").innerHTML = html;
    $("#view-activity").querySelectorAll("[data-open]").forEach(a => a.addEventListener("click", e => { e.preventDefault(); openTask(Number(a.dataset.open)); }));
    $("#post-go").onclick = postFeed;
    $("#post-text").addEventListener("keydown", e => { if (e.key === "Enter") postFeed(); });
  }
  async function postFeed() {
    const text = $("#post-text").value.trim(); if (!text) return;
    try {
      if (!state.feedIssue) {
        const fi = await gh(`${REPO}/issues`, { method: "POST", body: { title: "📣 Team feed", body: "Team updates and daily check-ins are posted as comments here.", labels: ["feed"] } });
        state.feedIssue = fi.number;
      }
      const meta = { role: $("#post-role").value, kind: $("#post-kind").value };
      await gh(`${REPO}/issues/${state.feedIssue}/comments`, { method: "POST", body: { body: `<!-- feed ${JSON.stringify(meta)} -->\n${text}` } });
      $("#post-text").value = ""; toast("Posted"); load();
    } catch (e) { toast(e.message, true); }
  }

  // ---------- task changes ----------
  async function setStatus(t, status, ms) {
    const prev = t.status, prevMs = t.ms; t.status = status; if (ms !== undefined) t.ms = ms; if (status === "done") { t.closed = new Date().toISOString(); t.blocked = false; }
    render();
    try {
      const body = { labels: buildLabels(t, t.labels), state: status === "done" ? "closed" : "open" };
      if (status === "done") body.state_reason = "completed";
      if (ms !== undefined && ms !== prevMs) body.milestone = ms || null;
      const res = await gh(`${REPO}/issues/${t.n}`, { method: "PATCH", body });
      Object.assign(t, parseTask(res));
      toast(status === "done" ? "Marked done" : `Moved to ${STATUSES.find(s => s.key === status).label}`);
      render();
    } catch (e) { t.status = prev; t.ms = prevMs; render(); toast(e.message, true); }
  }

  function closeDrawer() { $("#drawer").hidden = true; $("#drawer-bg").hidden = true; }

  function drawerFields(t) {
    return `<div class="fields">
      <label for="f-ms">Project</label><select id="f-ms"><option value="0">No project</option>${state.projects.filter(p => p.open || p.n === t.ms).map(p => `<option value="${p.n}" ${t.ms === p.n ? "selected" : ""}>${esc(p.title)}</option>`).join("")}</select>
      <label for="f-role">Assigned to</label><select id="f-role"><option value="">Unassigned</option>${CFG.roles.map(r => `<option value="${r.key}" ${t.role === r.key ? "selected" : ""}>${esc(r.name)} · ${esc(r.role)}</option>`).join("")}</select>
      <label for="f-status">Status</label><select id="f-status">${STATUSES.map(s => `<option value="${s.key}" ${t.status === s.key ? "selected" : ""}>${s.label}</option>`).join("")}</select>
      <label for="f-due">Due date</label><input type="date" id="f-due" value="${esc(t.due)}">
      <label>Flags</label><div><label class="toggle"><input type="checkbox" id="f-blocked" ${t.blocked ? "checked" : ""}> Blocked</label>&nbsp;&nbsp;&nbsp;<label class="toggle"><input type="checkbox" id="f-high" ${t.high ? "checked" : ""}> High priority</label></div>
      <label for="f-thread">Claude thread</label><input type="url" id="f-thread" value="${esc(t.thread)}" placeholder="https://claude.ai/...">
    </div>
    <div><div class="hlabel">Notes</div><textarea class="dnote" id="f-note" placeholder="What needs to happen, links, results">${esc(t.note)}</textarea></div>`;
  }
  function readFields(t) {
    return { ...t, ms: Number($("#f-ms").value), title: $("#f-title").value.trim(), role: $("#f-role").value, status: $("#f-status").value, due: $("#f-due").value, blocked: $("#f-blocked").checked, high: $("#f-high").checked, thread: $("#f-thread").value.trim(), note: $("#f-note").value.trim() };
  }

  function openNew(status = "todo", ms = Number(state.project) || 0) {
    const lead = (state.projects.find(p => p.n === ms) || {}).lead;
    const t = { ms, title: "", role: state.person || lead || "", status, due: "", blocked: false, high: false, thread: "", note: "", labels: [] };
    const d = $("#drawer");
    d.innerHTML = `<div class="dhead"><b>New task</b><span class="grow"></span><button class="btn ghost icon" id="d-close" style="margin-left:auto">✕</button></div>
      <div class="dbody"><textarea class="dtitle" id="f-title" rows="2" placeholder="Task title"></textarea>${drawerFields(t)}</div>
      <div class="dfoot"><span class="grow"></span><button class="btn" id="d-cancel">Cancel</button><button class="btn primary" id="d-save">Create task</button></div>`;
    showDrawer();
    $("#f-title").focus();
    $("#d-save").onclick = async () => {
      const n = readFields(t); if (!n.title) { toast("Give the task a title", true); return; }
      $("#d-save").disabled = true;
      try {
        let res = await gh(`${REPO}/issues`, { method: "POST", body: { title: n.title, body: buildBody(n), labels: buildLabels(n), ...(n.ms ? { milestone: n.ms } : {}) } });
        if (n.status === "done") res = await gh(`${REPO}/issues/${res.number}`, { method: "PATCH", body: { state: "closed", state_reason: "completed" } });
        state.tasks.unshift(parseTask(res)); closeDrawer(); render(); toast("Task created");
      } catch (e) { $("#d-save").disabled = false; toast(e.message, true); }
    };
  }

  async function openTask(n) {
    const t = byN(n); if (!t) return;
    const d = $("#drawer");
    d.innerHTML = `<div class="dhead"><span class="num">#${t.n}</span>${avatar(t.role)}<span>${esc(firstName(t.role))}</span><button class="btn ghost icon" id="d-close" style="margin-left:auto">✕</button></div>
      <div class="dbody"><textarea class="dtitle" id="f-title" rows="2">${esc(t.title)}</textarea>${drawerFields(t)}
        <div class="links"><a href="${esc(t.url)}" target="_blank" rel="noopener">Open on GitHub</a>${safeUrl(t.thread) ? `<a href="${esc(safeUrl(t.thread))}" target="_blank" rel="noopener">Open Claude thread</a>` : ""}<span style="color:var(--text-3)">Created ${esc(ago(t.created))}</span></div>
        <div><div class="hlabel">Comments</div><div id="d-comments" class="cards"><div class="empty">Loading…</div></div>
          <div class="addc"><input id="d-c" placeholder="Write a comment"><button class="btn" id="d-c-go">Send</button></div></div>
      </div>
      <div class="dfoot"><button class="btn danger" id="d-drop" title="Close without finishing">Drop task</button><span class="grow"></span><button class="btn" id="d-cancel">Cancel</button><button class="btn primary" id="d-save">Save</button></div>`;
    showDrawer();
    $("#d-save").onclick = async () => {
      const u = readFields(t); if (!u.title) { toast("Title can't be empty", true); return; }
      $("#d-save").disabled = true;
      try {
        const body = { title: u.title, body: buildBody(u), labels: buildLabels(u, t.labels), state: u.status === "done" ? "closed" : "open", milestone: u.ms || null };
        if (u.status === "done") body.state_reason = "completed";
        Object.assign(t, parseTask(await gh(`${REPO}/issues/${t.n}`, { method: "PATCH", body })));
        closeDrawer(); render(); toast("Saved");
      } catch (e) { $("#d-save").disabled = false; toast(e.message, true); }
    };
    $("#d-drop").onclick = async () => {
      try { Object.assign(t, parseTask(await gh(`${REPO}/issues/${t.n}`, { method: "PATCH", body: { state: "closed", state_reason: "not_planned" } }))); closeDrawer(); render(); toast("Task dropped. Reopen it on GitHub if needed."); }
      catch (e) { toast(e.message, true); }
    };
    const sendC = async () => {
      const v = $("#d-c").value.trim(); if (!v) return;
      try { await gh(`${REPO}/issues/${t.n}/comments`, { method: "POST", body: { body: v } }); $("#d-c").value = ""; t.comments++; loadComments(t); }
      catch (e) { toast(e.message, true); }
    };
    $("#d-c-go").onclick = sendC; $("#d-c").addEventListener("keydown", e => { if (e.key === "Enter") sendC(); });
    loadComments(t);
  }
  async function loadComments(t) {
    try {
      const cs = (await gh(`${REPO}/issues/${t.n}/comments?per_page=100`)).map(parseFeed);
      const box = $("#d-comments"); if (!box) return;
      box.innerHTML = cs.length ? cs.map(c => `<div class="comment"><div class="ctop">${esc(ROLE[c.role] ? ROLE[c.role].name : c.author)} · ${esc(ago(c.at))}${c.role ? ` · ${c.kind}` : ""}</div><div class="ctext">${esc(c.text)}</div></div>`).join("") : `<div class="empty" style="padding:6px">No comments yet</div>`;
    } catch (e) { const box = $("#d-comments"); if (box) box.innerHTML = `<div class="empty">${esc(e.message)}</div>`; }
  }
  function showDrawer() {
    $("#drawer").hidden = false; $("#drawer-bg").hidden = false;
    $("#d-close").onclick = closeDrawer; $("#d-cancel").onclick = closeDrawer;
  }

  // ---------- projects ----------
  function openProject(n) {
    const p = n ? state.projects.find(x => x.n === n) : { n: 0, title: "", goal: "", lead: "", due: "", notes: "", open: true };
    if (!p) return;
    const d = $("#drawer");
    d.innerHTML = `<div class="dhead"><b>${n ? "Project" : "New project"}</b><button class="btn ghost icon" id="d-close" style="margin-left:auto">✕</button></div>
      <div class="dbody"><textarea class="dtitle" id="p-title" rows="1" placeholder="Project name">${esc(p.title)}</textarea>
        <div class="fields">
          <label for="p-goal">Goal</label><input type="url" id="p-goal" value="${esc(p.goal)}" placeholder="e.g. 1,000 Instagram followers">
          <label for="p-lead">Lead</label><select id="p-lead"><option value="">No lead</option>${CFG.roles.map(r => `<option value="${r.key}" ${p.lead === r.key ? "selected" : ""}>${esc(r.name)} · ${esc(r.role)}</option>`).join("")}</select>
          <label for="p-due">Deadline</label><input type="date" id="p-due" value="${esc(p.due)}">
        </div>
        <div><div class="hlabel">Notes</div><textarea class="dnote" id="p-notes" placeholder="Key results, links">${esc(p.notes)}</textarea></div>
        ${n ? `<div class="links"><a href="https://github.com/${esc(CFG.owner)}/${esc(CFG.repo)}/milestone/${n}" target="_blank" rel="noopener">Open on GitHub</a></div>` : ""}
      </div>
      <div class="dfoot">${n ? `<button class="btn" id="p-arch">${p.open ? "Archive project" : "Reopen project"}</button>` : ""}<span class="grow"></span><button class="btn" id="d-cancel">Cancel</button><button class="btn primary" id="p-save">${n ? "Save" : "Create project"}</button></div>`;
    showDrawer();
    $("#p-goal").type = "text";
    $("#p-save").onclick = async () => {
      const u = { ...p, title: $("#p-title").value.trim(), goal: $("#p-goal").value.trim(), lead: $("#p-lead").value, due: $("#p-due").value, notes: $("#p-notes").value.trim() };
      if (!u.title) { toast("Give the project a name", true); return; }
      const body = { title: u.title, description: projDesc(u), due_on: u.due ? `${u.due}T12:00:00Z` : null };
      try { await gh(n ? `${REPO}/milestones/${n}` : `${REPO}/milestones`, { method: n ? "PATCH" : "POST", body }); closeDrawer(); toast("Saved"); load(); }
      catch (e) { toast(e.message, true); }
    };
    if (n) $("#p-arch").onclick = async () => {
      try { await gh(`${REPO}/milestones/${n}`, { method: "PATCH", body: { state: p.open ? "closed" : "open" } }); closeDrawer(); toast(p.open ? "Project archived" : "Project reopened"); load(); }
      catch (e) { toast(e.message, true); }
    };
  }

  // ---------- menu ----------
  function openMenu() {
    const d = $("#drawer");
    d.innerHTML = `<div class="dhead"><b>Settings</b><button class="btn ghost icon" id="d-close" style="margin-left:auto">✕</button></div>
      <div class="dbody">
        <p>Tasks live in the private repo <a href="https://github.com/${esc(CFG.owner)}/${esc(CFG.repo)}/issues" target="_blank" rel="noopener">${esc(CFG.owner)}/${esc(CFG.repo)}</a>. You can also add and close them in the GitHub phone app.</p>
        <p>To rename a person, edit <code>config.js</code> in the repo.</p>
        <button class="btn danger" id="signout">Remove my GitHub key from this browser</button>
      </div><div class="dfoot"><span class="grow"></span><button class="btn" id="d-cancel">Close</button></div>`;
    showDrawer();
    $("#signout").onclick = () => { localStorage.removeItem(TOKEN_KEY); state.token = ""; closeDrawer(); showSetup(); };
  }

  // ---------- start ----------
  function start() {
    $("#setup").hidden = true; $("#app").hidden = false;
    load();
  }
  function wireGlobal() {
    document.querySelectorAll(".tab").forEach(b => b.addEventListener("click", () => { state.view = b.dataset.view; location.hash = state.view; render(); }));
    $("#people-filter").addEventListener("click", e => { const c = e.target.closest("[data-person]"); if (c) { state.person = c.dataset.person; render(); } });
    $("#search").addEventListener("input", e => { state.q = e.target.value; render(); });
    $("#only-blocked").addEventListener("change", e => { state.onlyBlocked = e.target.checked; render(); });
    $("#new-task").onclick = () => openNew();
    $("#new-project").onclick = () => openProject(0);
    $("#project-filter").addEventListener("change", e => { state.project = e.target.value; render(); });
    $("#refresh").onclick = () => load();
    $("#menu").onclick = openMenu;
    $("#drawer-bg").onclick = closeDrawer;
    document.addEventListener("keydown", e => {
      if (e.key === "Escape") closeDrawer();
      if (e.key === "n" && !$("#app").hidden && $("#drawer").hidden && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) { e.preventDefault(); openNew(); }
    });
    window.addEventListener("focus", () => { if (state.token && !$("#app").hidden) load(true); });
    setInterval(() => { if (state.token && !document.hidden && $("#drawer").hidden) load(true); }, 60000);
    const h = location.hash.slice(1); if (["board", "people", "calendar", "insights", "activity"].includes(h)) state.view = h;
  }

  wireGlobal();
  if (state.token) start(); else showSetup();
})();
