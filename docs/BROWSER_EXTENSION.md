# ReviewTrust Browser Extension

## Release contents

The browser extension is a Manifest V3 Chromium extension for Brave and Google Chrome. Source lives in `extension/`; the `/extension` website page links to the reproducibly generated v1.0.1 archive at `public/downloads/reviewtrust-extension-1.0.1.zip`.

The extension detects products on Amazon India, Flipkart, AliExpress, Walmart, Target, Wayfair, Meesho and Nykaa. Detection is not a promise of retrieval: the extension checks the authenticated backend's current provider configuration before enabling analysis. Meesho and Nykaa are detected but live retrieval is disabled for them in production. It does not retrieve reviews automatically and does not scrape marketplace pages.

## Install

1. Download the ZIP from the ReviewTrust [Extension page](/extension) and extract it.
2. Open `brave://extensions/` or `chrome://extensions/`.
3. Enable **Developer mode**.
4. Click **Load unpacked** and select the extracted `extension` directory.
5. Pin ReviewTrust, open a supported product page, and select the extension icon.
6. Select **Sign in**, approve the clearly scoped access request on the ReviewTrust website, and click **Analyze Product** only when ready.

The popup's **View Full Dashboard** action opens `/dashboard?analysis=<saved-id>`. It loads that account-owned report and does not submit another retrieval. **View History** opens the shared account history; extension reports support existing comparison and PDF/CSV export.

## Authentication and account isolation

The extension uses Chromium Identity to open `/extension/authorize`. After a signed-in user explicitly approves, the website issues a single-use two-minute authorization code bound to a PKCE SHA-256 challenge and the exact extension redirect URI. Existing Google sign-in safely returns to the pending authorization page before approval. The extension exchanges that code for a scoped credential that expires after eight hours. MongoDB stores only a hash of the extension credential; the website session remains an HTTP-only cookie and is never read by the extension.

The short-lived PKCE verifier and state needed to retry an interrupted flow are held only in Chromium's session storage, which survives service-worker restarts but is cleared when the browser session ends. Authentication errors retain only a safe stage, HTTP status, timestamp, and user-facing message. A rejected `403` does not delete a potentially valid session; only a confirmed `401` clears it. Backend Origin validation remains exact.

`REVIEWTRUST_EXTENSION_ID` must match the stable public key in `extension/manifest.json`. Extension bearer credentials are accepted only on extension-scoped endpoints. Mutations require the exact `chrome-extension://<id>` Origin; read-only requests require a valid scoped bearer token and reject any present mismatched Origin. Read and analyze permissions are separate scopes. The extension does not receive provider API keys, database credentials, or other backend secrets. Signing out revokes the extension session.

Chromium extension service workers omit the `Origin` header on `GET` requests. The backend accepts a missing Origin only for read-only extension `GET`/`HEAD` requests after validating the scoped bearer token; any supplied Origin must still match exactly. Token exchange, revocation, and other mutations continue to require the exact extension Origin.

The extension stores its scoped credential and active request ID in Chromium's extension-local storage. Job state remains available after the popup closes. A lost submission response is retried using the same idempotency key; ambiguous provider attempts are not silently replaced with a new billable attempt.

## Permissions

The manifest requests only:

- `activeTab`: inspect the URL of the active tab when the user opens the popup.
- `identity`: complete the website-mediated sign-in approval.
- `storage`: retain the extension credential, theme choice, active analysis state, and short-lived PKCE retry state in session-only storage.
- ReviewTrust website host access: make authenticated availability, analysis and status requests.
- Loopback host access: local development only.

It does not request browsing history, marketplace host permissions, background page scripts, content scripts, or web-accessible resources. It loads no remote executable code.

## Development

Requirements: Node.js and Python 3.

```sh
npm run package:extension
npm run test:extension
```

The packaging command validates the Manifest V3 version, expected permissions, host allowlist, absence of content scripts and remote code, and that the manifest public key derives the configured extension ID. It creates the icon PNGs and a timestamp-stable ZIP with the unpacked files beneath an `extension/` directory. The downloadable production ZIP contains only the production website host permission; the source manifest retains loopback access for explicit local development. Running it with the same source produces the same archive bytes.

For local website/backend use, configure:

```dotenv
REVIEWTRUST_PUBLIC_ORIGIN=http://127.0.0.1:3000
REVIEWTRUST_EXTENSION_ID=jnidcblgjlgpekhpjgeljhfnifikjagd
```

Keep the Next.js rewrite pointed at the private FastAPI service. Load the extension, open the extension service worker's DevTools console, and configure its local ReviewTrust origin:

```js
chrome.storage.local.set({ reviewtrustSiteOrigin: "http://127.0.0.1:3000" });
```

This setting only accepts the configured production origin or the loopback development origin. The public download targets the production website by default. Local tests mock extension API traffic and do not call production or marketplace providers.

## Limitations

- The extension is not published to either browser store.
- The production website must deploy the matching backend and website routes before the downloadable extension can authenticate there. This code change does not deploy anything.
- Provider availability is dynamic and depends on configured, authorized sources; detection alone is not availability.
- Meesho and Nykaa live retrieval are disabled in production.
- Browser UI compatibility should be separately verified in Brave and Chrome before release.
