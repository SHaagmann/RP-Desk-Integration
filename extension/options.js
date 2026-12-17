const output = document.getElementById("state");
async function show(message) {
  output.textContent = await chrome.runtime.sendMessage(message);
}
function bind(id, site) {
  document.getElementById(id).onclick = async () => {
    const origins = [new URL(site).origin.replace(":4173", "") + "/*"];
    if (await chrome.permissions.request({ origins })) await show({ op: "connect", site });
    else output.textContent = "Berechtigung fehlt.";
  };
}
bind("pages", globalThis.RPDeskWire.sites[0]);
bind("local", globalThis.RPDeskWire.sites[1]);
document.getElementById("disconnect").onclick = () => show({ op: "disconnect" });
show({ op: "status" });
