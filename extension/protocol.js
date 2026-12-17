// One runtime contract for the page, isolated world, worker and Node plugin.
(() => {
  const modules =
    "dashboard characters settings changelog cases directory deadlines board interviews evidence timeline snippets summons medics inventory finances minigolf map tasks notes leases time".split(
      " ",
    );
  const commands = {
    navigate: "moduleId",
    switchCharacter: "targetCharacterId",
    openCase: "entityId",
    addTimelineEvent: "label",
    openQuickNote: null,
    getTemplate: "templateId",
  };
  const errors = [
    "not_connected",
    "character_changed",
    "hidden_module",
    "conflict",
    "invalid_input",
    "save_failed",
  ];
  const sites = ["https://shaagmann.github.io/RPHub/", "http://localhost:4173/"];
  function siteOf(input) {
    try {
      const url = new URL(input);
      if (url.username || url.password) return;
      return sites.find(
        (site) => url.origin + url.pathname === site || url.origin + url.pathname === `${site}index.html`,
      );
    } catch {
      return;
    }
  }
  const exact = (value, keys) =>
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    Object.keys(value).length === keys.length &&
    keys.every((key) => Object.hasOwn(value, key));
  const id = (v) => typeof v === "string" && /^[A-Za-z0-9_:.-]{1,128}$/.test(v);
  const label = (v) =>
    typeof v === "string" && v.length <= 120 && v.trim().length > 0 && !/[\p{Cc}]/u.test(v);
  const count = (v) => Number.isSafeInteger(v) && v >= 0;
  const date = (v) =>
    typeof v === "string" &&
    /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(v) &&
    Number.isFinite(Date.parse(v));
  function fits(v) {
    try {
      return new TextEncoder().encode(JSON.stringify(v)).length <= 65536;
    } catch {
      return false;
    }
  }
  function request(v) {
    if (
      !exact(v, [
        "protocol",
        "requestId",
        "instanceId",
        "expectedRevision",
        "characterId",
        "command",
        "payload",
      ]) ||
      v.protocol !== 1 ||
      !id(v.requestId) ||
      !id(v.instanceId) ||
      !count(v.expectedRevision) ||
      (v.characterId !== null && !id(v.characterId)) ||
      typeof v.command !== "string" ||
      !Object.hasOwn(commands, v.command)
    )
      return false;
    const key = commands[v.command];
    if (!key) return exact(v.payload, []);
    if (!exact(v.payload, [key])) return false;
    const value = v.payload[key];
    return key === "label" ? label(value) : key === "moduleId" ? modules.includes(value) : id(value);
  }
  function ack(v) {
    const keys = ["requestId", "ok", "revision"];
    if (v?.ok === false) keys.push("error");
    if (v?.unresolved === true) keys.push("unresolved");
    return (
      exact(v, keys) &&
      id(v.requestId) &&
      count(v.revision) &&
      (v.ok === true || (v.ok === false && errors.includes(v.error) && !v.unresolved))
    );
  }
  function snapshot(v) {
    const fields = [
      "protocol",
      "instanceId",
      "revision",
      "observedAt",
      "characters",
      "activeCharacterId",
      "visibleModules",
      "summary",
    ];
    if (v?.choices !== undefined) fields.push("choices");
    if (
      !exact(v, fields) ||
      v.protocol !== 1 ||
      !id(v.instanceId) ||
      !count(v.revision) ||
      !date(v.observedAt) ||
      !fits(v)
    )
      return false;
    if (
      !Array.isArray(v.characters) ||
      !v.characters.every((c) => exact(c, ["id", "name"]) && id(c.id) && label(c.name)) ||
      new Set(v.characters.map((c) => c.id)).size !== v.characters.length
    )
      return false;
    if (v.activeCharacterId !== null && !v.characters.some((c) => c.id === v.activeCharacterId)) return false;
    const m = v.visibleModules;
    if (!Array.isArray(m) || !m.every((k) => modules.includes(k)) || (!v.activeCharacterId && m.length))
      return false;
    const s = v.summary;
    if (!exact(s, ["openCases", "openTasks", "nextDeadline"])) return false;
    if (s.openCases !== null && (!count(s.openCases) || !m.includes("cases"))) return false;
    if (s.openTasks !== null && (!count(s.openTasks) || !m.includes("tasks"))) return false;
    const d = s.nextDeadline;
    if (
      d !== null &&
      (!m.includes("deadlines") ||
        !exact(d, d?.label === undefined ? ["id", "dueAt"] : ["id", "dueAt", "label"]) ||
        !id(d.id) ||
        !date(d.dueAt) ||
        (d.label !== undefined && !label(d.label)))
    )
      return false;
    const c = v.choices;
    if (!c) return c === undefined;
    if (!exact(c, ["cases", "snippets", "inventory", "lease", "hole"])) return false;
    for (const key of ["cases", "snippets", "inventory"]) {
      if (!Array.isArray(c[key]) || (!m.includes(key) && c[key].length)) return false;
      if (
        !c[key].every((item) =>
          key === "inventory"
            ? exact(item, ["id", "quantity"]) && id(item.id) && count(item.quantity)
            : id(item),
        )
      )
        return false;
    }
    if (
      c.lease !== null &&
      (!m.includes("leases") ||
        !exact(c.lease, ["due", "amount"]) ||
        typeof c.lease.due !== "string" ||
        !/^\d{4}-\d\d-\d\d$/.test(c.lease.due) ||
        !Number.isFinite(c.lease.amount) ||
        c.lease.amount < 0)
    )
      return false;
    return c.hole === null || (m.includes("minigolf") && count(c.hole) && c.hole <= 18);
  }
  const signal = (v, allowed) => exact(v, ["signal"]) && allowed.includes(v.signal);
  const toPage = (v) => request(v) || signal(v, ["ping", "detach", "pause"]);
  const fromPage = (v) =>
    snapshot(v) || ack(v) || signal(v, ["revoked", "conflict", "save_failed", "incompatible"]);
  globalThis.RPDeskWire = Object.freeze({
    modules,
    sites,
    siteOf,
    id,
    label,
    request,
    ack,
    snapshot,
    toPage,
    fromPage,
    fits,
  });
})();
