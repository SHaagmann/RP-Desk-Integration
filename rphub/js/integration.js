(() => {
  const wire = window.RPDeskWire;
  if (!wire.siteOf(window.location?.href)) return;
  const { db, ui, char, toolVisible, scoped, TITLES, esc, integrationProblem, saveMarker } = window.RPDesk;
  const channel = "rp-desk-v1";
  let actions,
    instanceId,
    revision = 0,
    timer,
    dirty = false,
    connected = false,
    busy = false;
  let characters = new Set(),
    modules = new Set();
  const seen = new Set();

  function post(message) {
    window.postMessage({ channel, direction: "fromDesk", message }, location.origin);
  }
  function stop(signal = "revoked") {
    if (connected) post({ signal });
    connected = false;
    instanceId = null;
    characters.clear();
    modules.clear();
    clearTimeout(timer);
    const indicator = document.querySelector("#desk-stop");
    if (indicator) indicator.style.display = "none";
  }
  function allowed(key) {
    return characters.has(char()?.id) && modules.has(key) && toolVisible(key);
  }
  function snapshot() {
    const activeCharacterId = characters.has(char()?.id) ? char().id : null;
    const visibleModules = wire.modules.filter(allowed);
    const entities = (type) =>
      db.entities.filter(
        (e) => e.type === type && e.charId === activeCharacterId && !e.fields.legacyCollection,
      );
    const cases = allowed("cases") ? entities("case") : [];
    const next = allowed("deadlines")
      ? entities("deadline")
          .filter(
            (e) =>
              !["done", "cancelled"].includes(e.fields.status) && Number.isFinite(Date.parse(e.fields.dueAt)),
          )
          .sort((a, b) => Date.parse(a.fields.dueAt) - Date.parse(b.fields.dueAt))[0]
      : null;
    const lease = allowed("leases")
      ? scoped("leases")
          .map(actions.leaseCalc)
          .filter((l) => l.remaining > 0)
          .sort((a, b) => a.next.localeCompare(b.next))[0]
      : null;
    const rounds = allowed("minigolf") ? scoped("minigolf") : [];
    const round = rounds.find((r) => r.id === ui.selection.minigolf) ?? rounds[0];
    const hole = round?.holes?.findIndex((_, i) => round.players.some((p) => !Number(p.scores[i]))) ?? -1;
    return {
      protocol: 1,
      instanceId,
      revision,
      observedAt: new Date().toISOString(),
      characters: db.characters
        .filter((c) => characters.has(c.id))
        .map((c) => ({ id: c.id, name: c.name.slice(0, 120) })),
      activeCharacterId,
      visibleModules,
      summary: {
        openCases: allowed("cases")
          ? cases.filter((e) => !["Abgeschlossen", "Archiviert"].includes(e.fields.status)).length
          : null,
        openTasks: allowed("tasks") ? scoped("tasks").filter((t) => !t.done).length : null,
        nextDeadline: next ? { id: next.id, dueAt: new Date(next.fields.dueAt).toISOString() } : null,
      },
      choices: {
        cases: cases.slice(0, 200).map((e) => e.id),
        snippets: allowed("snippets")
          ? scoped("snippets")
              .slice(0, 200)
              .map((e) => e.id)
          : [],
        inventory: allowed("inventory")
          ? scoped("inventory")
              .slice(0, 200)
              .map(({ id, quantity }) => ({ id, quantity }))
          : [],
        lease: lease ? { due: lease.next, amount: lease.nextDueAmount } : null,
        hole: round ? hole + 1 : null,
      },
    };
  }
  function publish() {
    if (!connected) return;
    if (!wire.siteOf(location.href)) return stop();
    if (!instanceId) return post({ signal: "revoked" });
    const problem = integrationProblem();
    if (problem) return post({ signal: problem });
    try {
      const data = snapshot();
      if (wire.snapshot(data)) return post(data);
    } catch {
      /* Damaged or incompatible data must not reach the bridge. */
    }
    post({ signal: "incompatible" });
  }
  function changed() {
    if (!instanceId) return;
    revision++;
    clearTimeout(timer);
    timer = setTimeout(publish, 250);
  }
  function guard(r) {
    if (!connected || !instanceId || r.instanceId !== instanceId) return "not_connected";
    if (!r.characterId || r.characterId !== char()?.id || !characters.has(r.characterId))
      return "character_changed";
    if (
      r.expectedRevision !== revision ||
      dirty ||
      document.querySelector("dialog[open]") ||
      ui.mapDraft ||
      ui.pendingNodeImage ||
      ui.summonsDraft
    )
      return "conflict";
    const key = {
      navigate: r.payload.moduleId,
      switchCharacter: "characters",
      openCase: "cases",
      addTimelineEvent: "timeline",
      openQuickNote: "notes",
      getTemplate: "snippets",
    }[r.command];
    if (!allowed(key)) return "hidden_module";
    return null;
  }
  async function run(r) {
    const payload = r.payload;
    switch (r.command) {
      case "navigate":
        actions.setPage(payload.moduleId);
        break;
      case "switchCharacter":
        if (
          !characters.has(payload.targetCharacterId) ||
          !db.characters.some((c) => c.id === payload.targetCharacterId)
        )
          return "invalid_input";
        actions.switchCharacter(payload.targetCharacterId);
        break;
      case "openCase":
        if (
          !db.entities.some(
            (e) =>
              e.type === "case" &&
              !e.fields.legacyCollection &&
              e.id === payload.entityId &&
              e.charId === r.characterId,
          )
        )
          return "invalid_input";
        actions.openEntity(payload.entityId);
        break;
      case "openQuickNote":
        actions.quickNote();
        break;
      case "addTimelineEvent": {
        const expires = Date.now() + 4500;
        const error = await saveMarker(payload.label.trim(), () =>
          Date.now() >= expires ? "conflict" : guard(r),
        );
        if (error) return error;
        if (ui.page === "timeline" || ui.page === "dashboard") actions.render();
        break;
      }
      case "getTemplate": {
        // Copy raw text inside the focused page. Shared form variables may belong to another profile.
        const item = scoped("snippets").find((s) => s.id === payload.templateId);
        if (!item?.body) return "invalid_input";
        if (!document.hasFocus()) return "conflict";
        await navigator.clipboard.writeText(item.body);
        return /\[[^\]]+\]|\{\{.+?\}\}/.test(item.body) ? "unresolved" : null;
      }
    }
    return null;
  }
  async function receive(event) {
    const data = event.data;
    if (
      event.source !== window ||
      event.origin !== location.origin ||
      data?.channel !== channel ||
      data.direction !== "toDesk" ||
      !wire.toPage(data.message)
    )
      return;
    const r = data.message;
    if (r.signal === "pause") {
      connected = false;
      changed();
      return;
    }
    if (r.signal === "detach") {
      stop();
      return;
    }
    if (r.signal === "ping") {
      connected = true;
      publish();
      return;
    }
    if (!connected || !wire.siteOf(location.href)) return;
    const respond = (error) =>
      post({
        requestId: r.requestId,
        revision,
        ok: !error || error === "unresolved",
        ...(error === "unresolved" ? { unresolved: true } : error ? { error } : {}),
      });
    if (busy || seen.has(r.requestId) || seen.size >= 4096) return respond("conflict");
    const denied = guard(r) || integrationProblem();
    if (denied) {
      respond(denied);
      publish();
      return;
    }
    seen.add(r.requestId);
    busy = true;
    try {
      respond(await run(r));
    } catch {
      respond("save_failed");
    } finally {
      busy = false;
      publish();
    }
  }
  function settings() {
    const panel = document.createElement("section");
    panel.className = "panel panel-pad mb-18";
    const option = (group, id, name, checked) =>
      `<label class="tool-setting"><input type="checkbox" name="${group}" value="${esc(id)}" ${checked ? "checked" : ""}> ${esc(name)}</label>`;
    panel.innerHTML = `<h2>Stream Deck</h2>
      <p class="hint">Nur dieser Tab, bis zum Trennen oder Neuladen. Freigegebene Namen, IDs und Zähler werden lokal übermittelt. Nur sichtbare Tools sind verfügbar.</p>
      <form id="desk-permissions">
        <div class="section-caption">Charaktere</div>
        <div class="tool-settings">${db.characters.map((c) => option("profiles", c.id, c.name, characters.has(c.id))).join("")}</div>
        <hr class="section-separator">
        <details class="mb-18"><summary>Module auswählen</summary>
          <div class="tool-settings" style="margin-top:14px">${wire.modules.map((k) => option("modules", k, TITLES[k], modules.has(k))).join("")}</div>
        </details>
        <div class="form-actions"><button class="button" type="submit">${instanceId ? "Freigabe ersetzen" : "Stream Deck Integration aktivieren"}</button>
        <output class="hint"></output></div>
      </form>
      <details id="desk-ids" class="mt-12"><summary>IDs für die Tastenbelegung nachschlagen</summary><div></div></details>`;
    const content = document.querySelector("#content");
    content.prepend(panel);
    const lookup = panel.querySelector("#desk-ids");
    lookup.addEventListener("toggle", () => {
      const rows = lookup.querySelector("div");
      rows.replaceChildren();
      if (!lookup.open) return;
      const records = [
        ...(toolVisible("cases")
          ? db.entities
              .filter((e) => e.type === "case" && e.charId === char()?.id)
              .map((e) => [e.id, e.fields.caseNumber || e.fields.title])
          : []),
        ...(toolVisible("snippets") ? scoped("snippets").map((s) => [s.id, s.title]) : []),
        ...(toolVisible("inventory") ? scoped("inventory").map((i) => [i.id, i.name]) : []),
      ];
      for (const [id, name] of records) {
        const row = document.createElement("label");
        row.className = "line-item";
        row.textContent = name;
        const field = document.createElement("input");
        field.readOnly = true;
        field.className = "control";
        field.value = id;
        field.addEventListener("focus", () => field.select());
        row.append(field);
        rows.append(row);
      }
      if (!records.length) rows.textContent = "Keine sichtbaren Akten, Vorlagen oder Lagerartikel.";
    });
    const form = panel.querySelector("form");
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const data = new FormData(form);
      const profiles = data.getAll("profiles"),
        tools = data.getAll("modules");
      if (!profiles.includes(char()?.id) || !tools.length) {
        form.querySelector("output").textContent = "Aktiven Charakter und mindestens ein Modul auswählen.";
        return;
      }
      characters = new Set(profiles);
      modules = new Set(tools);
      instanceId = crypto.randomUUID();
      seen.clear();
      document.querySelector("#desk-stop").style.display = "";
      form.querySelector("button").textContent = "Freigabe ersetzen";
      form.querySelector("output").textContent = "Aktiviert. Diesen Tab in der Erweiterung verbinden.";
      changed();
      publish();
    });
  }
  window.RPDeskIntegration = {
    register(handlers) {
      actions = handlers;
      const stopButton = document.createElement("button");
      stopButton.id = "desk-stop";
      stopButton.className = "button button-danger";
      stopButton.style.display = "none";
      stopButton.textContent = "Deck trennen";
      stopButton.addEventListener("click", () => {
        stop();
        if (ui.page === "settings") actions.render();
      });
      document.querySelector(".topbar-actions").prepend(stopButton);
      window.addEventListener("message", receive);
      window.addEventListener("pagehide", () => stop());
      document.addEventListener("input", (event) => {
        if (event.target.closest("#content form:not(#desk-permissions)")) dirty = true;
      });
    },
    rendered() {
      dirty = false;
      if (ui.page === "settings" && char()) settings();
      changed();
    },
    changed,
  };
})();
