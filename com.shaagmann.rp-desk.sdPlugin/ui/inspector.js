const el = (id) => document.getElementById(id);
window.connectElgatoStreamDeckSocket = (port, context, registerEvent, _info, actionInfo) => {
  const { action, payload } = JSON.parse(actionInfo);
  const kind = action.split(".").pop();
  const settings = { ...payload.settings };
  const ws = new WebSocket(`ws://127.0.0.1:${Number(port)}`);
  const send = (event, payload) => ws.send(JSON.stringify({ event, action, context, payload }));
  const refresh = () => send("sendToPlugin", { op: "inspect" });
  ws.onopen = () => {
    ws.send(JSON.stringify({ event: registerEvent, uuid: context }));
    refresh();
  };
  el("refresh").onclick = refresh;
  const entities = {
    "case-shortcut": ["cases", "Akten-ID"],
    "template-copy": ["snippets", "Vorlagen-ID"],
    "inventory-count": ["inventory", "Artikel-ID"],
  };
  const hints = {
    "open-desk":
      "Die Startseite gilt für alle Öffnen-Tasten. Der aktive Tab wird separat über die Erweiterung gekoppelt.",
    "duty-timer":
      "Drücken startet oder pausiert die gemeinsame Dienstzeit. Beim Plugin-Neustart beginnt sie wieder bei null.",
    "timeline-marker":
      "Ein Druck speichert die Zeitmarke. Bei fester Bindung muss der gewählte Charakter bereits aktiv sein.",
    "template-copy":
      "Kopiert die unveränderte Vorlage im fokussierten Tab. Offene Platzhalter bleiben im Text.",
    "character-switch": "Nur freigegebene Charaktere stehen zur Auswahl.",
    "bridge-status": "Drücken öffnet die Anleitung auf GitHub.",
    minigolf: "Zeigt die erste Bahn, auf der noch ein Ergebnis fehlt.",
  };
  el("info").textContent =
    hints[kind] ??
    (entities[kind]
      ? "Die Auswahl enthält nur IDs des aktiven Charakters. Ein kurzer Tastentitel erleichtert die Zuordnung."
      : "Ein fester Charakter muss bereits aktiv sein. Die Taste wechselt das Profil nicht.");
  function field(key) {
    const element = el(key);
    element.parentElement.hidden = false;
    element.value = settings[key] ?? "";
    element.onchange = () => {
      const value = element.value.trim();
      if (key === "site") return send("sendToPlugin", { op: "setSite", site: value });
      if (value) settings[key] = value;
      else delete settings[key];
      send("setSettings", settings);
    };
    return element;
  }
  function select(key, pairs, placeholder) {
    const select = field(key);
    select.replaceChildren();
    if (placeholder) select.add(new Option(placeholder, ""));
    for (const [id, label] of pairs) select.add(new Option(label, id));
    const current = settings[key];
    if (current && !pairs.some(([id]) => id === current))
      select.add(new Option(`Gesperrt · ${current}`, current));
    if (current) select.value = current;
  }
  if (entities[kind]) {
    el("entityLabel").textContent = entities[kind][1];
    field("entityId");
  }
  if (kind === "timeline-marker") field("label");
  if (entities[kind] || ["timeline-marker", "module-shortcut", "character-switch"].includes(kind))
    field("alias");
  ws.onmessage = (event) => {
    const { event: type, payload: data } = JSON.parse(event.data);
    if (type !== "sendToPropertyInspector" || !data?.sites) return;
    el("status").textContent = [data.status, data.instance].filter(Boolean).join(" · ");
    if (kind === "open-desk") {
      select(
        "site",
        data.sites.map((s) => [s, s]),
      );
      el("site").value = data.site;
    } else if (!["bridge-status", "duty-timer"].includes(kind)) {
      const profiles = data.characters.map((c) => [c.id, c.name + (c.id === data.active ? " · aktiv" : "")]);
      if (kind === "character-switch") select("target", profiles, "Bitte wählen");
      else select("binding", profiles, "Aktiver Charakter");
      if (kind === "module-shortcut")
        select(
          "moduleId",
          data.modules.map((m) => [m, m]),
          "Bitte wählen",
        );
      if (entities[kind])
        el("items").replaceChildren(...data[entities[kind][0]].map((id) => new Option(id, id)));
    }
  };
  el("settings").onsubmit = (e) => e.preventDefault();
};
