// Decoding shared by the background script and the popup.

const MAX_PAYLOAD_LENGTH = 1500000;  // Base64 characters
const MAX_XML_BYTES = 1024 * 1024;

// Stops as soon as the output passes the limit, so a small message can't expand without bound.
async function inflateRaw(bytes) {
  const reader = new Blob([bytes]).stream()
    .pipeThrough(new DecompressionStream('deflate-raw'))
    .getReader();
  const chunks = [];
  let total = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > MAX_XML_BYTES) {
      reader.cancel().catch(() => {});
      throw new Error('message is too large');
    }
    chunks.push(value);
  }
  return new Uint8Array(await new Blob(chunks).arrayBuffer());
}

// Reads the bytes using the encoding the XML declares, or UTF-8 if it doesn't name one.
function decodeText(bytes) {
  if (bytes[0] === 0xFF && bytes[1] === 0xFE) return new TextDecoder('utf-16le').decode(bytes);
  if (bytes[0] === 0xFE && bytes[1] === 0xFF) return new TextDecoder('utf-16be').decode(bytes);

  const start = String.fromCharCode(...bytes.subarray(0, 200));
  const declared = start.match(/<\?xml[^>]*\sencoding\s*=\s*["']([\w.-]+)["']/)?.[1];
  // If the declaration was readable as single bytes, the message isn't really UTF-16.
  if (declared && !/^utf-?16/i.test(declared)) {
    try {
      return new TextDecoder(declared).decode(bytes);
    } catch (e) {
      // Unknown encoding name: fall back to UTF-8
    }
  }
  return new TextDecoder().decode(bytes);
}

// Returns the XML exactly as it was sent. Throws if the payload can't be decoded.
async function decodeSaml(b64) {
  if (b64.length > MAX_PAYLOAD_LENGTH) throw new Error('message is too large');

  const bytes = Uint8Array.from(atob(b64), (char) => char.charCodeAt(0));
  const xml = decodeText(bytes);

  // Messages sent in a URL (HTTP-Redirect binding) are DEFLATE-compressed; POSTed ones are plain XML.
  if (xml.trimStart().startsWith('<')) {
    if (bytes.length > MAX_XML_BYTES) throw new Error('message is too large');
    return xml;
  }
  return decodeText(await inflateRaw(bytes));
}

// Every SAML 1.x and 2.0 message declares a namespace that starts with this.
function isSamlXml(xml) {
  return xml.includes('urn:oasis:names:tc:SAML:');
}
