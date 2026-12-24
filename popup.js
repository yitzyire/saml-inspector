let currentIndex = 0;
let payloadsWithTime = [];
let renderId = 0;  // Identifies the latest render, since decoding is asynchronous
let list;  // Declare globally so all functions can access it

function prettyPrintXml(xml) {
  const PADDING = '  ';
  const reg = /(>)(<)(\/*)/g;
  let xmlFormatted = '';
  let pad = 0;

  xml = xml.replace(reg, '$1\r\n$2$3');
  xml.split('\r\n').forEach((node) => {
    let indent = 0;
    if (node.match(/.+<\/\w[^>]*>$/)) indent = 0;
    else if (node.match(/^<\/\w/)) pad = Math.max(pad - 1, 0);
    else if (node.match(/^<\w[^>]*[^\/]>.*$/)) indent = 1;

    const padding = PADDING.repeat(pad);
    xmlFormatted += padding + node + '\r\n';
    pad += indent;
  });

  return xmlFormatted.trim();
}

async function decodeSaml(b64) {
  try {
    // An unescaped "+" in a URL is read as a space, so restore it before decoding.
    const binary = atob(b64.replace(/ /g, '+'));
    let bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    let xml = new TextDecoder().decode(bytes);

    // Messages sent in a URL (HTTP-Redirect binding) are DEFLATE-compressed; POSTed ones are plain XML.
    if (!xml.trimStart().startsWith('<')) {
      const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      xml = await new Response(stream).text();
    }

    return prettyPrintXml(xml);
  } catch (e) {
    return "Failed to decode SAML: " + e.message;
  }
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
      list.appendChild(item);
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
    const decoded = await decodeSaml(payload);
    if (thisRender !== renderId) return;  // Another capture was selected meanwhile

    timestampDiv.textContent = `Captured at: ${time}`;
    payloadDiv.textContent = decoded;
    currentLabel.textContent = `Payload ${currentIndex + 1} @ ${time}`;

    nextBtn.disabled = payloadsWithTime.length <= 1;
    nextBtn.textContent = nextBtn.disabled ? "No More Captures" : "Next";
  } else {
    timestampDiv.textContent = "No captures yet.";
    payloadDiv.textContent = "Waiting for captures...";
    nextBtn.disabled = true;
    nextBtn.textContent = "No Captures";
    currentLabel.textContent = "";
  }
}

document.addEventListener("DOMContentLoaded", () => {
  list = document.getElementById("payloadList");
  const clearBtn = document.getElementById("clearBtn");

  clearBtn.addEventListener("click", () => {
    chrome.storage.session.set({ samlPayloadsWithTime: [] }, () => {
      payloadsWithTime = [];
      currentIndex = 0;
      list.innerHTML = '';
      renderCurrent();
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

  document.getElementById("copyBtn").addEventListener("click", () => {
    const payloadText = document.getElementById("payload").textContent;
    navigator.clipboard.writeText(payloadText).then(() => {
      console.log("Payload copied to clipboard.");
    }).catch(err => {
      console.error("Failed to copy payload:", err);
    });
  });
});
