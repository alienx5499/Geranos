Fixtures copied verbatim from public repos via `gh api repos/<repo>/contents/<path>`.

- `wr.do/Dockerfile`, `wr.do/.nvmrc`: https://github.com/oiov/wr.do (MIT)
- `express-typescript/.tool-versions`: https://github.com/edwinhern/express-typescript (MIT)
- `nodejs-cycles.json`: https://endoflife.date/api/nodejs.json saved verbatim (no live network in unit tests)
- `tirion/result.constructed.json`: CONSTRUCTED, not captured: written by hand from the field names documented at https://tirioncode.com/reference/automate/headless/ and https://tirioncode.com/reference/extending/vortex/ (`final_text`, `outcome.status`, `exit_classification`, `usage.turn/session`, `vortex{phase,message,binding,available_tools,analysis{...}}`). The values and the inner shape of `usage` are made up. Replace it with a real `--format result-json` output once Tirion is installed.
