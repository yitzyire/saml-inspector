let currentIndex = 0;
let payloadsWithTime = [];
let renderId = 0;  // Identifies the latest render, since decoding is asynchronous
let currentXml = null;  // The displayed message exactly as sent, or null if there is none
let list;  // Declare globally so all functions can access it

function prettyPrintXml(xml) {
  const PADDING = '  ';
  const MAX_INDENT = 50;  // Keeps deeply nested input from growing without bound
  const reg = /(>)(<)(\/*)/g;
  let xmlFormatted = '';
  let pad = 0;

  xml = xml.replace(reg, '$1\r\n$2$3');
  xml.split('\r\n').forEach((node) => {
    let indent = 0;
    // Look for a closing tag only after the last inner ">", which stays fast on very long lines.
    const tailStart = node.lastIndexOf('>', node.length - 2) + 1;
    const closeTag = tailStart + node.slice(tailStart).search(/<\/\w/);
    if (node.endsWith('>') && closeTag > 0 && closeTag >= tailStart) indent = 0;
    else if (node.match(/^<\/\w/)) pad = Math.max(pad - 1, 0);
    else if (node.match(/^<\w[^>]*[^\/]>.*$/)) indent = 1;

    const padding = PADDING.repeat(Math.min(pad, MAX_INDENT));
    xmlFormatted += padding + node + '\r\n';
    pad += indent;
  });

  return xmlFormatted.trim();
}

function updatePayloadList() {
  if (!list) {
    console.error("Payload list element is not ready yet.");
    return;
  }

  chrome.storage.session.get({ samlPayloadsWithTime: [] }, (result) => {
    payloadsWithTime = result.samlPayloadsWithTime;
    currentIndex = Math.max(payloadsWithTime.length - 1, 0);  // Newest capture is last
    list.innerHTML = '';
    payloadsWithTime.forEach((entry, index) => {
      const item = document.createElement("li");
      const timeLabel = entry.time || "Unknown time";
      item.textContent = `Payload ${index + 1} @ ${timeLabel}`;
      item.addEventListener("click", () => {
        currentIndex = index;
        renderCurrent();
      });
      list.prepend(item);  // Newest first
    });
    renderCurrent();
  });
}

async function renderCurrent() {
  const thisRender = ++renderId;
  const timestampDiv = document.getElementById("timestamp");
  const payloadDiv = document.getElementById("payload");
  const nextBtn = document.getElementById("nextBtn");
  const currentLabel = document.getElementById("currentLabel");

  if (payloadsWithTime.length > 0) {
    const { payload, time } = payloadsWithTime[currentIndex];
    let xml = null;
    let text;
    try {
      xml = await decodeSaml(payload);
      text = prettyPrintXml(xml);
    } catch (e) {
      text = "Failed to decode SAML: " + e.message;
    }
    if (thisRender !== renderId) return;  // Another capture was selected meanwhile

    timestampDiv.textContent = `Captured at: ${time}`;
    payloadDiv.textContent = text;
    currentXml = xml;
    currentLabel.textContent = `Payload ${currentIndex + 1} @ ${time}`;

    nextBtn.disabled = payloadsWithTime.length <= 1;
    nextBtn.textContent = nextBtn.disabled ? "No More Captures" : "Next";
  } else {
    timestampDiv.textContent = "No captures yet.";
    payloadDiv.textContent = "Waiting for captures...";
    currentXml = null;
    nextBtn.disabled = true;
    nextBtn.textContent = "No Captures";
    currentLabel.textContent = "";
  }

  document.getElementById("copyXmlBtn").disabled = currentXml === null;
  document.getElementById("copyOriginalBtn").disabled = payloadsWithTime.length === 0;
}

function copyText(text) {
  navigator.clipboard.writeText(text).catch((err) => {
    console.error("Failed to copy:", err);
  });
}

document.addEventListener("DOMContentLoaded", () => {
  list = document.getElementById("payloadList");
  const clearBtn = document.getElementById("clearBtn");

  clearBtn.addEventListener("click", () => {
    // The background script clears storage, so a save in progress can't undo it.
    chrome.runtime.sendMessage({ type: "clearCaptures" }, () => {
      if (chrome.runtime.lastError) console.error("Failed to clear:", chrome.runtime.lastError.message);
      updatePayloadList();
    });
  });

  updatePayloadList();

  document.getElementById("nextBtn").addEventListener("click", () => {
    if (payloadsWithTime.length > 0) {
      currentIndex = (currentIndex + 1) % payloadsWithTime.length;
      renderCurrent();
    }
  });

  document.getElementById("prevBtn").addEventListener("click", () => {
    if (payloadsWithTime.length > 0) {
      currentIndex = (currentIndex - 1 + payloadsWithTime.length) % payloadsWithTime.length;
      renderCurrent();
    }
  });

  document.getElementById("payload").addEventListener("click", () => {
    document.getElementById("payload").classList.toggle('expanded');
  });

  // The displayed XML is reformatted, which would break its signature, so copy what was sent.
  document.getElementById("copyXmlBtn").addEventListener("click", () => {
    if (currentXml !== null) copyText(currentXml);
  });

  document.getElementById("copyOriginalBtn").addEventListener("click", () => {
    if (payloadsWithTime.length > 0) copyText(payloadsWithTime[currentIndex].payload);
  });
});
