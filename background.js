importScripts("saml.js");

const MAX_CAPTURES = 50;
const SAML_FIELDS = ["SAMLRequest", "SAMLResponse"];

// Storage changes run one at a time so that they don't overwrite each other.
let storageQueue = Promise.resolve();

function enqueue(task) {
  const result = storageQueue.then(task);
  storageQueue = result.catch(() => {});
  return result;
}

async function saveCapture(entry) {
  // Skip anything that isn't SAML, so other sites' data can't push out real captures.
  if (!isSamlXml(await decodeSaml(entry.payload))) return;

  const { samlPayloadsWithTime } = await chrome.storage.session.get({ samlPayloadsWithTime: [] });
  // A redirected request is reported again under the same ID.
  if (samlPayloadsWithTime.some((saved) => saved.requestId === entry.requestId && saved.payload === entry.payload)) return;

  let updated = samlPayloadsWithTime.concat([entry]).slice(-MAX_CAPTURES);

  while (true) {
    try {
      await chrome.storage.session.set({ samlPayloadsWithTime: updated });
      return;
    } catch (err) {
      // Most likely over the storage quota: drop the oldest capture and try again.
      if (updated.length <= 1) throw err;
      updated = updated.slice(1);
    }
  }
}

function isFilled(value) {
  return typeof value === "string" && value !== "";
}

function findPayloads(details) {
  const formData = details.requestBody?.formData;
  if (formData) {
    const posted = SAML_FIELDS.map((name) => formData[name]?.find(isFilled)).filter(isFilled);
    if (posted.length > 0) return posted;
  }

  if (!SAML_FIELDS.some((name) => details.url.includes(`${name}=`))) return [];
  const params = new URL(details.url).searchParams;
  return SAML_FIELDS
    .map((name) => params.getAll(name).find(isFilled))
    .filter(isFilled)
    // An unescaped "+" in a URL is read as a space, so restore it.
    .map((payload) => payload.replace(/ /g, "+"));
}

// Versions before 0.3 kept captures on disk. Remove any that are left over.
chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.local.remove("samlPayloadsWithTime");
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type !== "clearCaptures") return;
  enqueue(() => chrome.storage.session.remove("samlPayloadsWithTime")).then(
    () => sendResponse({ ok: true }),
    (err) => {
      console.error("Failed to clear SAML captures:", err);
      sendResponse({ ok: false });
    }
  );
  return true;  // The response is sent asynchronously
});

chrome.webRequest.onBeforeRequest.addListener(
  function(details) {
    const time = new Date().toLocaleString();
    for (const payload of findPayloads(details)) {
      enqueue(() => saveCapture({ id: crypto.randomUUID(), requestId: details.requestId, payload, time }))
        .catch((err) => console.warn("SAML capture not saved:", err));
    }
  },
  { urls: ["<all_urls>"] },
  ["requestBody"]
);
