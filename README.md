# Allianz Cinema UTM Campaign Builder

Static browser application. Open `index.html` locally or serve the folder with a static HTTP server. No backend, analytics account, or advertising API is needed. Clipboard access requires HTTPS or a supported local context.

## Tracking behavior

Enter a complete HTTP(S) destination URL, or a bare domain (HTTPS is added). The source, medium and campaign slots determine the corresponding UTM parameters: existing versions of those three parameters are removed and the selected values are inserted. Unrelated query parameters, UTM fields (such as content/term), and fragments remain intact. A URL must be valid and at least one selected tag must be present before copying.

Select tags with drag and drop or by clicking/using Enter or Space on the native buttons. The most recent 15 copied links are stored locally, if browser storage is available. Do not paste private/token-bearing links into a campaign generator; use the clear-history action to remove local history.

## Regression tests

Requires Node.js 18 or newer; no dependencies or network access.

```sh
node --check app.js
node --test test/utm.test.js
```

Tests use synthetic destinations only and make no network requests. For a manual browser check, confirm keyboard selection, clearing a selected tag, copy/history, invalid destination handling and mobile layout.
