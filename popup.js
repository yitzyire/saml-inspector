let captures = [];
let selectedId = null;  // The capture being viewed
let currentXml = null;  // The displayed message exactly as sent, or null if there is none
let renderId = 0;  // Identifies the latest render, since decoding is asynchronous

const byId = (id) => document.getElementById(id);

function prettyPrintXml(xml) {
  const PADDING = '  ';
  const MAX_INDENT = 50;  // Keeps deeply nested input from growing without bound
  const lines = [];
  let depth = 0;

  // Start a new line only between adjacent tags, so line breaks inside values are left alone.
  for (const node of xml.split(/(?<=>)(?=<)/)) {
    const opened = (node.match(/<[A-Za-z_][^<>]*>/g) || []).filter((tag) => !tag.endsWith('/>')).length;
    let closed = (node.match(/<\/[^<>]*>/g) || []).length;

    if (closed > 0 && node.startsWith('</')) {
      depth = Math.max(depth - 1, 0);
      closed--;
    }
    lines.push(PADDING.repeat(Math.min(depth, MAX_INDENT)) + node);
    depth = Math.max(depth + opened - closed, 0);
  }

  return lines.join('\r\n').trim();
}

function selectedIndex() {
  return captures.findIndex((entry) => entry.id === selectedId);
}

function select(id) {
  selectedId = id;
  renderCurrent();
}

function step(offset) {
  if (captures.length === 0) return;
  select(captures[(selectedIndex() + offset + captures.length) % captures.length].id);
}

async function refresh() {
  const { samlPayloadsWithTime } = await chrome.storage.session.get({ samlPayloadsWithTime: [] });
  captures = samlPayloadsWithTime;
  // Keep the current selection; otherwise show the newest capture, which is last.
  if (selectedIndex() === -1) selectedId = captures.at(-1)?.id ?? null;
  renderList();
  renderCurrent();
}

function renderList() {
  const list = byId("payloadList");
  const scrollTop = list.scrollTop;
  const focusedId = list.contains(document.activeElement) ? document.activeElement.dataset.id : null;

  const rows = captures.map((entry, index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.id = entry.id;
    button.textContent = `Payload ${index + 1} @ ${entry.time}`;
    button.addEventListener("click", () => select(entry.id));
    const item = document.createElement("li");
    item.append(button);
    return item;
  });
  list.replaceChildren(...rows.reverse());  // Newest first

  // Rebuilding the list resets these, so put them back.
  list.scrollTop = scrollTop;
  if (focusedId) list.querySelector(`[data-id="${focusedId}"]`)?.focus({ preventScroll: true });
}

async function renderCurrent() {
  const thisRender = ++renderId;
  const index = selectedIndex();
  const entry = captures[index];
  let xml = null;
  let text = "Waiting for captures...";

  if (entry) {
    try {
      xml = await decodeSaml(entry.payload);
      text = prettyPrintXml(xml);
    } catch (e) {
      text = "Failed to decode SAML: " + e.message;
    }
    if (thisRender !== renderId) return;  // Another capture was selected meanwhile
  }

  currentXml = xml;
  byId("payload").textContent = text;
  byId("timestamp").textContent = entry ? `Captured at: ${entry.time}` : "No captures yet.";
  byId("currentLabel").textContent = entry ? `Payload ${index + 1} @ ${entry.time}` : "";

  for (const button of byId("payloadList").querySelectorAll("button")) {
    if (button.dataset.id === selectedId) button.setAttribute("aria-current", "true");
    else button.removeAttribute("aria-current");
  }

  byId("copyXmlBtn").disabled = xml === null;
  byId("copyOriginalBtn").disabled = !entry;
  byId("clearBtn").disabled = !entry;
  byId("prevBtn").disabled = captures.length <= 1;
  byId("nextBtn").disabled = captures.length <= 1;
}

function toggleExpanded() {
  const expanded = byId("payload").classList.toggle("expanded");
  byId("expandBtn").setAttribute("aria-expanded", String(expanded));
  byId("expandBtn").textContent = expanded ? "Collapse XML" : "Expand XML";
}

function showStatus(text) {
  const status = byId("status");
  status.textContent = text;
  clearTimeout(showStatus.timer);
  showStatus.timer = setTimeout(() => { status.textContent = ""; }, 2000);
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    showStatus("Copied");
  } catch (err) {
    console.error("Failed to copy:", err);
    showStatus("Copy failed");
  }
}

async function clearAll() {
  try {
    // The background script clears storage, so a save in progress can't undo it.
    const response = await chrome.runtime.sendMessage({ type: "clearCaptures" });
    if (!response?.ok) throw new Error("the background script could not clear storage");
  } catch (err) {
    console.error("Failed to clear:", err);
    showStatus("Clear failed");
  }
}

document.addEventListener("DOMContentLoaded", () => {
  byId("prevBtn").addEventListener("click", () => step(-1));
  byId("nextBtn").addEventListener("click", () => step(1));
  byId("payload").addEventListener("click", toggleExpanded);
  byId("expandBtn").addEventListener("click", toggleExpanded);
  byId("clearBtn").addEventListener("click", clearAll);

  // The displayed XML is reformatted, which would break its signature, so copy what was sent.
  byId("copyXmlBtn").addEventListener("click", () => {
    if (currentXml !== null) copyText(currentXml);
  });
  byId("copyOriginalBtn").addEventListener("click", () => {
    const entry = captures[selectedIndex()];
    if (entry) copyText(entry.payload);
  });

  // Show new captures, and clears, while the popup is open.
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "session" && changes.samlPayloadsWithTime) refresh();
  });
  refresh();
});
