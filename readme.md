# SAML Inspector

SAML Inspector is a Chrome Extension that captures and decodes SAMLRequest and SAMLResponse messages from your browser traffic. It provides a simple popup interface to review, copy, and manage captured SAML payloads.

## Features

- Captures SAMLRequest and SAMLResponse from:
  - URLs with `SAMLRequest=` or `SAMLResponse=`
  - HTTP POST body parameters
- Lists captured payloads with timestamps, newest first, and updates while the popup is open
- Decodes and pretty-prints SAML XML, including compressed messages sent in URLs
- Provides navigation (Next, Previous) through captured payloads
- Allows expanding and collapsing the SAML XML view
- Copies the XML exactly as sent, or the original Base64
- Clear All button to reset capture history
- Fully self-contained in the popup (no DevTools panel required)

## Installation (Developer Mode)

Requires Chrome 112 or later.

1. Clone or download this repository.
2. Open Chrome and go to `chrome://extensions/`.
3. Enable **Developer mode** using the toggle in the top-right.
4. Click **Load unpacked**.
5. Select the folder containing this extension.

## Usage

1. Open any SAML-authenticated website or service.
2. Trigger a SAML login or response action.
3. Click the **SAML Inspector** icon in your Chrome toolbar.
4. Browse captured payloads, view their XML, or copy them.

## File Structure

- `background.js` – Captures SAML data via webRequest API
- `manifest.json` – Chrome extension configuration
- `saml.js` – SAML decoding shared by the background script and popup
- `popup.html` – Popup user interface layout
- `popup.js` – Popup logic and event handling


## Permissions

- `webRequest`: Required to capture SAML data in transit.
- `storage`: Holds captured payloads in memory for the current browser session.
- `host_permissions`: Grants access to all URLs (`*://*/*`).

## Privacy

- Captured SAML messages stay in your browser. The extension does not send them anywhere.
- Captures are held in memory, not written to disk by the extension. They are cleared when you close the browser, reload or disable the extension, or click **Clear All**.
- If you allow the extension in Incognito, private captures are kept separate from normal ones.
- Only the 50 most recent captures are kept, or fewer if they are very large. Messages over about 1 MB, and data that doesn't decode to SAML, are ignored.
- SAML messages can contain personal data and valid login assertions. Take care when copying or sharing them.

## Roadmap

- Dark mode support
- Filtering by SAMLRequest or SAMLResponse
- Download captured payloads as files
- Automatic cleanup options (clear older captures)

## License

Released under the [MIT License](LICENSE).
