# MerryPlate

**Seasonal café planning with measurable gross profit.**

**Live competition demo:** [merryplate.vercel.app](https://merryplate.vercel.app/) — choose Owner demo or Viewer demo; no account or paid key is needed for the local optimization workflow. MerryPlate creates a limited festive menu with existing ingredients, derives recipe costs and suggested prices, and estimates sales cannibalization. Version 2 adds authenticated private café workspaces and server-enforced role-based permissions, with fictional sample datasets and an optional two-step Claude recipe agent.

## Version 2.1: Santa workshop design

- Cranberry red, evergreen, antique gold and warm cream throughout the planner, with the existing festive café and food illustrations.
- Layered snowfall, cinematic hero reveal, staggered page and card entrances, animated forecast bars, button and navigation micro-interactions, and optimizer-step feedback; animations respect reduced-motion preferences and use CSS only.
- Streamlined overview, compact header, accessible mobile export, and expandable planning trace. All forecasting, recipe, access-control and data-management features remain available.

## Try it

- Requires Node.js 20+; the local planner and Node server are dependency-free. The optional Vercel deployment adapter uses `@vercel/blob`. From the project directory, run `npm start` and open http://127.0.0.1:4173. Authentication requires the local server; opening `dist/index.html` directly shows the sign-in design and startup instructions only.
- Choose **Owner demo** to try the complete planner without a password, or **Viewer demo** to check read-only permissions. Demo workspaces use separate fictional data, expire after two hours, and cannot add teammates.
- Select **Create an account** for a permanent owner workspace, and open **Team & access** to create a manager or viewer sign-in. Sign out and sign in using the new member's own credentials to verify shared data and access restrictions.
- Start from the sample dashboard, select **Café data** to edit or import data, and click **Apply & regenerate**.
- Try importing `examples/second-cafe.json` for a different fictional café.
- Use **Generate menu** to change event length, festival, target margin and demand assumptions.
- On **Festive menu**, edit selling prices or swap alternatives. On **Sales impact**, review affected products and lost gross profit. **Stock check** validates combined ingredient usage.
- **Print customer menu** produces a print/PDF layout. **Export plan** downloads a menu CSV.

## Authentication and authorization

| Permission | Owner | Manager | Viewer |
| --- | --- | --- | --- |
| Read shared menu, inventory and forecasts | Yes | Yes | Yes |
| Download / print reports | Yes | Yes | Yes |
| Import and edit café datasets | Yes | Yes | No |
| Generate specials, price edits, scenario changes | Yes | Yes | No |
| Optional Claude recipe agent | Yes | Yes | No |
| Create members, change roles, revoke access | Yes | No | No |

Passwords are salted and hashed with scrypt. Sessions use random opaque tokens whose hashes are stored server-side; the cookie is HttpOnly, SameSite=Strict, and Secure when the site uses HTTPS. Each signed-in request resolves the user's current role and specific workspace on the server. Workspace writes validate inputs and selected recipes and use revision checks to avoid silently overwriting a teammate's changes. Team members can change their own passwords; changing passwords or removing a member invalidates affected sessions. Cross-origin writes are rejected. Sign-in and cost-bearing API routes are rate-limited. Permanent accounts and plans persist in `.local/workspaces.json` (excluded from Git), with atomic file writes through a single Node process.

The owner can create a teammate's initial password and must communicate it privately. The app does not send invitation emails, verify email ownership, or provide a password-recovery flow. Accounts in the local store are not intended for production personal/customer data. For deployment, configure HTTPS and a durable private disk or move the store to a managed database; the single-process file store is not suitable for stateless multi-instance deployments. Use fictional competition data only.

## Data contract

Both fictional competition examples fit the strictest reading of the workshop size limit: Hearth Café uses 30 combined data rows (15 inventory, 5 recipes, 10 sales), and the alternate café uses 29 (14 inventory, 5 recipes, 10 sales). Two historical months are sufficient for a transparent trend estimate. Existing saved workspaces are not silently migrated. To refresh an old demo, use **Reset sample data** after restarting the server.

Three CSV files may be imported independently into the editor before applying them. The examples folder contains templates.
- Inventory: `name,unit,cost,stock,role`. Costs are INR per inventory unit; stock is the portion allocated to specials after regular menu provisioning. Recommended roles: coffee, milk, cream, tea, water, chocolate, flour, butter, egg, sweetener, leavening, spice, fruit, nut, mint, aroma, cookie.
- Recipes: `name,category,price,ingredients` where ingredients use `Milk:140|Espresso:40` and quantities match inventory units.
- Monthly sales: `name,period,units` (period as YYYY-MM). Each recipe needs at least one historical record. Combine duplicate item/month rows beforehand.
- JSON: an object containing inventory, recipes and sales arrays in the same schema as the examples.

## AI and forecast

The core engine is dependency-free and works without API access. It:
1. Validates and normalizes data.
2. Estimates existing sales over the event using recent historical units and a capped trend.
3. Generates seasonal variants using actual recipe quantities and compatible available flavor ingredients. Direct ingredient costing and price constraints reject infeasible ideas.
4. Evaluates a bounded beam search of portfolios, prioritizing incremental gross profit and diversity, and checks shared inventory.
5. Estimates order switching from product category, ingredient overlap and price proximity. It caps the lost units at baseline demand and subtracts displaced contribution from specials' gross profit.

Optional Claude integration: enter your own authorized Stride key in How it works → Configure Claude, select **Test connection** (a minimal streaming request from the [official Stride guide](https://builders.strideschool.ai/ai-api/guide.md)), then save for this session and enable Claude in the generation dialog. The server sends data to Claude Haiku 5.5 to propose candidates, then independently audit/revise them. The Messages API uses Anthropic server-sent events; incomplete streams, output limits, non-JSON responses, and provider HTTP errors result in safe, stage-specific diagnostics. Model responses are validated again by the planning engine. An API failure or expired credential falls back to offline optimization. The provider key is never stored in files or browser storage. All Claude requests require an authenticated owner or manager and their own authorized key. No shared server API key is exposed to registered users or demos.

The forecasts are transparent heuristic estimates, not validated causal predictions. Contribution is based on direct recipe ingredient costs only; rent, labor, packaging, tax, waste and overhead are excluded. Test on sample data only for this competition. Actual demand varies.

## Testing

```sh
npm test
npm run build:worker
```

For a running local server, open a second terminal in the same directory and run `npm run test:live`. This real-network smoke test creates isolated temporary demo workspaces, verifies asset loading, plan generation, persistent writes, viewer permissions and logout. It does not create permanent accounts or use a paid AI key.

The suite checks five-item recommendations, CSV round-tripping, unknown ingredient rejection, stock bounds, price changes, previously unseen input and scenario differences. Claude defense tests mock the provider, verify the streaming connection test and both recipe requests, reject unknown ingredient proposals, and verify malformed and incomplete stream handling. A real provider test requires an authorized key. The HTTP transport suite checks static assets, cookie exchanges and the full import/reprice/swap/save/reload workflow using Node request streams without opening a network port. The frontend component suite exercises the real app navigation and events with a minimal DOM double. Authentication tests exercise the actual request handlers and temporary filesystem store: signup, password validation and changes, session flags, hashing, workspace persistence, role checks, tenant isolation, team management, session revocation, stale writes, cross-origin protection, demo isolation and logout.

### Real browser verification

The optional `npm run test:browser` suite uses Chromium via Playwright and the running local server on port 4173. It creates fictional owner, manager, and viewer accounts, so only run it against a disposable test database. Set `PLAYWRIGHT_MODULE` to the path of an independently installed Playwright package. Set `QA_RESULTS` to an output directory if you want screenshots, downloadable reports, a customer-menu PDF and the machine-readable results outside the project. The local Node server and planner have no npm dependencies. The Vercel deployment adapter has one direct dependency, `@vercel/blob`.

Pre-release testing of the earlier 2.0.1 dataset on December 26, 2026 used a temporary Vercel sandbox (Node.js 24.22.3) with a real localhost HTTP server and Chromium. All six automated suites, the live HTTP smoke test and all nine real-browser workflow groups passed, with zero uncaught browser JavaScript errors. A live paid Claude request was not made: the missing-key fallback and mock provider tests passed. The temporary sandbox and snapshot were deleted after QA. A later private sandbox verified the 2.2.0 competition-sized samples and recorded the complete real browser demo with both datasets: 60.000 seconds, 1.44 MB, H.264 MP4, no browser exceptions. That sandbox and its snapshot were also removed.


Version 2.2.1 live provider verification (26 December 2026): a new, nonpersistent private Vercel Sandbox served the real Node HTTP API on loopback, with no exposed ports. A credential broker restricted the test to the official Stride Anthropic endpoint; no real key entered the sandbox filesystem or app state. The documented streamed connection request passed. In a separate two-stage generation using the previously unseen 29-row café dataset, Claude returned **7 audited, valid recipe proposals**; the constrained portfolio optimizer selected **Mango Coconut Cooler** (Claude source, ₹170 suggested price, 85.1% direct gross margin) among 5 feasible specials. Estimated incremental gross profit was ₹12,715.70; combined stock, sales displacement and save/reload checks passed. The test exited with code 0, the broker was revoked and the sandbox deleted. The machine-readable result is in `docs/claude-live-verification.json`. This is evidence of a real test, not a guarantee of future model availability or forecasts. The 60-second MP4 shows the working offline planner and both example datasets, not the separate live Claude run.

Run the optional paid test only with an authorized key using `npm run test:claude:live` against a local server; supply `MERRYPLATE_TEST_KEY` securely in the process environment. The test makes the guide’s small connection request and one two-stage recipe generation. Do not commit any key. This is separate from the default no-cost test suite.

## Deployment

The full application must use its authenticated Node server. Set `HOST=0.0.0.0`, `PORT`, `PUBLIC_ORIGIN=https://your-domain.example` and a durable, private `MERRYPLATE_DB` path when deploying behind an HTTPS reverse proxy. Do not publish `.local/`. The optional static Sites Worker build is a presentation artifact only: its API routes deliberately return 503 until a persistent authenticated backend is configured. The Vercel deployment routes all API requests through the same authenticated API, including `/api/claude`; no shared provider key is configured.

### Live Vercel competition deployment

The production demo is available at [https://merryplate.vercel.app/](https://merryplate.vercel.app/). The static frontend is served from `dist`, and Vercel functions adapt incoming requests to the existing authenticated Node API. A dedicated **private** Vercel Blob store persists workspaces, salted password hashes and session hashes. The adapter brackets each uncached read with storage metadata requests and uses conditional ETag writes so concurrent updates cannot silently overwrite each other. It retries bounded conflicts and enforces a 5 MiB aggregate competition-store limit. Configure `BLOB_READ_WRITE_TOKEN` automatically by connecting a private Blob store to the Vercel project. Never commit the token or import local account data. The original local file-store and Docker workflow remain unchanged.

Production smoke test on 26 December 2026: HTTPS sign-in screen, Owner demo, five-item menu optimization, editing a recipe price, 15-day scenario generation, verified stock checks, persisted edits after page reload, logout, and a separate read-only Viewer demo all passed. The optional Claude path requires each visitor's authorized Stride key; the hosted smoke test used the no-cost optimizer instead.

This is a small competition deployment, not a production multi-tenant SaaS service. The aggregate JSON store and per-instance rate limiter are designed for limited demo traffic; a production service should use a transactional database, distributed rate limiting, email verification and monitoring. Usage is subject to the hosting plan's quotas. Use fictional café data only.

### Deployment-ready container (not published)

The included Dockerfile packages only the application server, frontend, and public illustrative images. Local workspaces, secrets, examples, and prior QA artifacts are excluded. Run exactly one instance, with a private persistent volume mounted at `/data`. Set the HTTPS origin to the URL assigned by the hosting provider before exposing the service. Example local container test (if Docker is installed):

```sh
docker build -t merryplate:2.2.1 .
docker run --rm -p 4173:4173 -v merryplate-data:/data merryplate:2.2.1
```

For the actual competition link, use a provider offering a long-running Node/container service and durable storage (or replace the single-process store with a managed database for serverless). Configure HTTPS, `PUBLIC_ORIGIN`, and `MERRYPLATE_DB=/data/workspaces.json`; maintain one instance and a private volume. The unauthenticated `/healthz` endpoint is a liveness probe. Test Owner demo and Viewer demo on the assigned HTTPS URL after deployment. Do not use or upload existing local account data. Do not expose a shared Stride key. The free workshop key expires at the deadline, so the independent local optimization must remain available to all reviewers.
