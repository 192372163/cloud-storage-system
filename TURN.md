# Screen sharing across networks

Use one relay option in the production API service environment. Keep all permanent secrets out of Vite and Git. Review provider pricing before enabling a managed service.

* Cloudflare Realtime TURN — create a TURN key following https://developers.cloudflare.com/realtime/turn/generate-credentials/ and set TURN_KEY_ID and TURN_KEY_API_TOKEN to its ID and secret. Do not use an account-wide API token.
* Existing coturn — set TURN_URLS to comma-separated TURN endpoints and TURN_SHARED_SECRET to the server's REST authentication secret. This option takes precedence.

Redeploy the API and check /health. The turnConfigured flag indicates configured settings only. A failed managed request falls back to direct connections and logs a warning. Each paired device gets temporary credentials for 20 minutes for a 15-minute session.

## Acceptance test

1. On a laptop open /screen-share and share a harmless browser tab. Keep the pairing code private.
2. On another device open /watch, enter the code and check that scrolling appears live. Try the viewer pointer and pause, resume and stop on the host.
3. Repeat on separate networks. Look for TURN relay on either endpoint. Direct connection means the test did not need a relay. A blank route label means browser statistics were inconclusive.
4. For a deterministic relay test, use a staging build with iceTransportPolicy set to relay on both peer connections. Verify moving video, cursor and disconnect before calling the provider verified.
