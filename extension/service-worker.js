importScripts("protocol.js");
const wire = globalThis.RPDeskWire;
let tab,
  host,
  retry,
  delay = 1000;
let state = "Getrennt";
function status(value) {
  state = value;
  chrome.action.setBadgeText({ text: value === "Verbunden" ? "ON" : value === "Getrennt" ? "" : "!" });
}
function unplug() {
  clearTimeout(retry);
  host?.disconnect();
  host = null;
  tab = null;
  status("Getrennt");
}
function detach() {
  tab?.postMessage({ signal: "detach" });
  host?.postMessage({ signal: "revoked" });
  unplug();
  return chrome.storage.session.remove("selected");
}
function connect() {
  if (!tab || host) return;
  const native = chrome.runtime.connectNative("com.shaagmann.rp_desk");
  host = native;
  status("Warte auf Stream Deck");
  native.onMessage.addListener((message) => {
    if (host !== native || !wire.toPage(message) || ["detach", "pause"].includes(message.signal)) return;
    delay = 1000;
    tab?.postMessage(message);
  });
  native.onDisconnect.addListener(() => {
    void chrome.runtime.lastError;
    if (host !== native) return;
    host = null;
    tab?.postMessage({ signal: "pause" });
    status("Host und Kopplung prüfen");
    retry = setTimeout(connect, delay);
    delay = Math.min(10000, delay * 2);
  });
}
chrome.runtime.onConnect.addListener((port) => {
  const sender = port.sender;
  if (
    port.name !== "desk-v1" ||
    sender?.id !== chrome.runtime.id ||
    sender.frameId !== 0 ||
    !wire.siteOf(sender.url)
  ) {
    port.disconnect();
    return;
  }
  let alive = true;
  port.onDisconnect.addListener(() => {
    alive = false;
    if (tab === port) unplug();
  });
  chrome.storage.session.get("selected").then(({ selected }) => {
    if (!alive) return;
    if (tab || selected?.id !== sender.tab?.id || selected?.document !== sender.documentId) {
      port.postMessage({ signal: "detach" });
      return;
    }
    tab = port;
    port.onMessage.addListener((message) => {
      if (tab !== port || !wire.fromPage(message)) return;
      if (wire.snapshot(message)) status("Verbunden");
      if (message.signal)
        status(
          {
            revoked: "Freigabe in RP Desk fehlt",
            incompatible: "Adapter aktualisieren",
            conflict: "Tab oder Eingabe prüfen",
            save_failed: "Speicher prüfen",
          }[message.signal],
        );
      host?.postMessage(message);
    });
    connect();
  });
});
async function choose(site) {
  if (!wire.sites.includes(site)) throw Error();
  const [active] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (wire.siteOf(active?.url) !== site) throw Error();
  // Pin the exact document, even across a service worker restart.
  const [frame] = await chrome.scripting.executeScript({
    target: { tabId: active.id },
    func: () => location.href,
  });
  if (!frame?.documentId || wire.siteOf(frame.result) !== site) throw Error();
  if (tab?.sender.documentId === frame.documentId) return state;
  await detach();
  await chrome.storage.session.set({ selected: { id: active.id, document: frame.documentId } });
  await chrome.scripting.executeScript({
    target: { tabId: active.id, documentIds: [frame.documentId] },
    files: ["protocol.js", "content-script.js"],
  });
  return "Tab ausgewählt";
}
chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (sender.url !== chrome.runtime.getURL("options.html")) return false;
  if (message.op === "status") {
    respond(state);
    return false;
  }
  const action = message.op === "disconnect" ? detach().then(() => state) : choose(message.site);
  action.then(respond, () => respond("Bitte die passende RP-Desk-Seite öffnen."));
  return true;
});
chrome.permissions.onRemoved.addListener(() => void detach());
