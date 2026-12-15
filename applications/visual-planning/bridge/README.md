# Local Interego bridge for visual planning

**Experimental, non-normative application outside the Interego protocol.**

This optional entry point uses the Interego monorepo's shared HTTP and MCP bridge. It derives three tools from `../affordances.ts` and passes one validated request per Python process through standard input. For a standalone installation, use the Python stdio server described in the application README.

## Start a private instance

Work from the Interego checkout root with this application in `applications/visual-planning`. Install the monorepo dependencies and the Python dependencies first. The examples use PowerShell, Node 22.22 or later, npm and an activated Python environment.

```powershell
npm.cmd run build:core
npx.cmd --no-install tsc -p applications/visual-planning/bridge/tsconfig.json
$env:VISUAL_PYTHON = (Get-Command python -CommandType Application | Select-Object -First 1).Source
$env:VISUAL_STATE_DIR = Join-Path $env:LOCALAPPDATA 'VisualPlanning\private'
$env:VISUAL_BRIDGE_TOKEN = node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('hex'))"
npx.cmd --no-install tsx applications/visual-planning/bridge/server.ts
```

Run one bridge and one worker at a time per owner. Give each owner a separate absolute state directory with private filesystem permissions, a distinct local token and a separate OS account when sharing a machine. The directory can contain plaintext goals and local episode history. Set `VISUAL_BRIDGE_PORT` to choose another unprivileged port. Keep the listener on loopback.

Configure a local MCP client for `http://127.0.0.1:6116/mcp`. Send the generated token as a bearer credential through the client's secret settings. Anyone holding it can read local history, create episodes and record feedback under this profile. It is separate from Interego authorization. The Python worker controls private graph synchronization according to the application configuration. In offline mode, episodes remain local.

## Inspect the bridge

The shared `GET /health` endpoint returns build and process status without authentication. Other routes require the exact loopback host and the bearer credential. Browser requests must have the same origin as the bridge.

| Route | Purpose |
| --- | --- |
| `GET /affordances` | Discover the three operations and their input schemas |
| `GET /ns/vp` | Read the application ontology as Turtle |
| `POST /vp/status` | Send `{}` to check the active profile and recent episodes |
| `POST /vp/run` | Send `{"goal":"plan a route","variant":"clutter","seed":17}` for a simulated episode |
| `POST /vp/feedback` | Send an episode ID and an explicit `useful` or `incorrect` rating |

The worker accepts a single request up to 16 KiB, with a 120-second timeout and 8 MiB output limit. If a run fails after starting, inspect status before retrying. A new run gets a fresh episode ID.

## Verify offline

The following tests use Node's type stripping and exercise validation, response parsing, and process isolation. The opt-in worker test also executes all three Python tools in an empty temporary directory with Interego and visual configuration cleared. It keeps only the selected Python executable.

```powershell
$env:VISUAL_TEST_WORKER = '1'
node --experimental-strip-types --test applications/visual-planning/bridge/test.mjs
Remove-Item Env:VISUAL_TEST_WORKER
```

The tests can also run in the standalone application directory using `bridge/test.mjs`. The shared HTTP server and the TypeScript type check require the monorepo.
