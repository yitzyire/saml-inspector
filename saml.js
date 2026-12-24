// Decoding shared by the background script and the popup.

const MAX_PAYLOAD_LENGTH = 1500000;  // Base64 characters
const MAX_XML_BYTES = 1024 * 1024;

// Stops as soon as the output passes the limit, so a small message can't expand without bound.
async function inflateRaw(bytes) {
  const reader = new Blob([bytes]).stream()
    .pipeThrough(new DecompressionStream('deflate-raw'))
    .getReader();
  const decoder = new TextDecoder();
  let text = '';
  let total = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    total += value.length;
    if (total > MAX_XML_BYTES) {
      reader.cancel().catch(() => {});
      throw new Error('message is too large');
    }
    text += decoder.decode(value, { stream: true });
  }
}

// Returns the XML exactly as it was sent. Throws if the payload can't be decoded.
async function decodeSaml(b64) {
  if (b64.length > MAX_PAYLOAD_LENGTH) throw new Error('message is too large');

  const bytes = Uint8Array.from(atob(b64), (char) => char.charCodeAt(0));
  const xml = new TextDecoder().decode(bytes);

  // Messages sent in a URL (HTTP-Redirect binding) are DEFLATE-compressed; POSTed ones are plain XML.
  if (xml.trimStart().startsWith('<')) {
    if (bytes.length > MAX_XML_BYTES) throw new Error('message is too large');
    return xml;
  }
  return inflateRaw(bytes);
}

// Every SAML 1.x and 2.0 message declares a namespace that starts with this.
function isSamlXml(xml) {
  return xml.includes('urn:oasis:names:tc:SAML:');
}
