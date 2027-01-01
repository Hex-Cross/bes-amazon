# Desktop architecture

The app provides a local window for importing supported Amazon reports and reviewing the results without an account. Electron displays bundled application assets. The desktop process passes bounded report inputs to a standalone PHP worker and returns the guest-facing results to the window.

```text
Selected local files
  → desktop process
  → local review worker
  → current review in the app
  → summary CSV at the user's chosen destination
```

The app presents financial totals, product estimates, findings and detected report types from the current batch. It uses a native save dialog to export the summary. Closing the app ends the review session. [Local data and privacy](privacy.md)

The renderer is sandboxed and uses a narrow bridge to review files and export the summary. Keep file contents separate from executable markup and use synthetic files in development. [Electron security recommendations](https://www.electronjs.org/docs/latest/tutorial/security)
