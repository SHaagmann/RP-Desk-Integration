(() => {
  const wire = globalThis.RPDeskWire;
  if (window !== window.top || !wire.siteOf(location.href) || globalThis.deskConnected) return;
  globalThis.deskConnected = true;
  let port, timeout, retry;
  const channel = "rp-desk-v1";
  function forward(event) {
    const data = event.data;
    if (
      event.source !== window ||
      event.origin !== location.origin ||
      !wire.siteOf(location.href) ||
      data?.channel !== channel ||
      data.direction !== "fromDesk" ||
      !wire.fromPage(data.message)
    )
      return;
    clearTimeout(timeout);
    port?.postMessage(data.message);
  }
  function close() {
    globalThis.deskConnected = false;
    clearTimeout(timeout);
    clearTimeout(retry);
    window.removeEventListener("message", forward);
    window.removeEventListener("pagehide", close);
    port?.disconnect();
    port = null;
  }
  function connect() {
    if (!chrome.runtime.id || !wire.siteOf(location.href)) return close();
    port = chrome.runtime.connect({ name: "desk-v1" });
    port.onMessage.addListener((message) => {
      if (!wire.siteOf(location.href)) return close();
      if (!wire.toPage(message)) return;
      window.postMessage({ channel, direction: "toDesk", message }, location.origin);
      if (message.signal === "detach") return close();
      if (message.signal === "ping") {
        clearTimeout(timeout);
        timeout = setTimeout(() => port?.postMessage({ signal: "incompatible" }), 3500);
      }
    });
    port.onDisconnect.addListener(() => {
      void chrome.runtime.lastError;
      window.postMessage({ channel, direction: "toDesk", message: { signal: "pause" } }, location.origin);
      port = null;
      if (globalThis.deskConnected) retry = setTimeout(connect, 2500);
    });
  }
  window.addEventListener("message", forward);
  window.addEventListener("pagehide", close);
  connect();
})();
