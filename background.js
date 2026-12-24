const MAX_CAPTURES = 50;

// Saves run one at a time so that simultaneous captures don't overwrite each other.
let saveQueue = Promise.resolve();

function saveCapture(entry) {
  saveQueue = saveQueue
    .then(async () => {
      const { samlPayloadsWithTime } = await chrome.storage.session.get({ samlPayloadsWithTime: [] });
      const updated = samlPayloadsWithTime.concat([entry]).slice(-MAX_CAPTURES);
      await chrome.storage.session.set({ samlPayloadsWithTime: updated });
    })
    .catch((err) => console.error("Failed to save SAML capture:", err));
}

// Versions before 0.3 kept captures on disk. Remove any that are left over.
chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.local.remove("samlPayloadsWithTime");
});

chrome.webRequest.onBeforeRequest.addListener(
  function(details) {
    let captured = null;

    if (details.method === "POST" && details.requestBody) {
      const formData = details.requestBody.formData;
      if (formData && (formData.SAMLRequest || formData.SAMLResponse)) {
        captured = formData.SAMLRequest ? formData.SAMLRequest[0] : formData.SAMLResponse[0];
      }
    } else if (details.url.includes("SAMLRequest=") || details.url.includes("SAMLResponse=")) {
      const url = new URL(details.url);
      captured = url.searchParams.get("SAMLRequest") || url.searchParams.get("SAMLResponse");
    }

    if (captured) {
      saveCapture({ payload: captured, time: new Date().toLocaleString() });
    }
  },
  { urls: ["<all_urls>"] },
  ["requestBody"]
);
