# ReviewTrust

**AI-Based Detection and Analysis of Deceptive Product Reviews for E-Commerce Platforms**

A final-year B.Tech CSE research application. ReviewTrust screens review text with a calibrated model and presents heuristics as supplementary evidence. Establishing fraud requires independent evidence. The default research model uses Amazon campaign-linked reviewer proxies. The Ott hotel model remains a reproducible baseline. [Research methodology and limitations](docs/RESEARCH.md)

## Run a local demonstration

Use Node.js 22 or 24, a Python 3.12 installation with venv support, and a MongoDB server. The following commands use Bash from the repository root.

For this release, use `bash scripts/setup-local.sh --multilingual --artifact-dir /path/to/trusted-artifacts --archive --indic` to install dependencies, import checksum-pinned fitted artifacts from a trusted local copy, and install the optional archive and translation checkpoint. The checked-in Python constraints pin transitive packages. The script installs from public package registries and pinned asset locations. It does not run training. Step 2 below documents how the research team originally produced the artifacts.

1. Install the locked frontend and Python dependencies.

   ```sh
   npm ci
   python3 -m venv .venv
   . .venv/bin/activate
   python -m pip install -r backend/requirements.txt
   ```

2. Download the research corpora and train both models.

   ```sh
   mkdir -p backend/datasets
   curl -fL 'https://codeload.github.com/fredybotas/Fake-review-detection/zip/0f768e76564ef283e5621539aa5b9c81b2f6fb2a' \
     -o backend/datasets/ott-v1.4.zip
   sha256sum backend/datasets/ott-v1.4.zip
   python -m backend.train --dataset backend/datasets/ott-v1.4.zip
   ```

   The ZIP SHA-256 is `5907ccd8fb0d7d932a521695e8e232403c37cbd1eeab9c283869216f86017c56`. The trainer accepts the complete v1.4 ZIP or an extracted copy and writes `backend/artifacts/model.joblib` and `backend/artifacts/model.json`. The release is CC BY-NC-SA 3.0. [Dataset mirror and original attribution](https://github.com/fredybotas/Fake-review-detection/tree/0f768e76564ef283e5621539aa5b9c81b2f6fb2a)

   The Amazon trainer reads the March 2026 author-published release and the preserved Ott corpus and artifact. Download the author-hosted ZIP directly or open the release page and click the first CSV ZIP link. Save it as `backend/datasets/amazon-2026.csv.zip`. Both downloads are public and worked without credentials in the validation run. [Amazon data release](https://github.com/bretthollenbeck/fake-reviews-data)

   ```sh
   curl -fL --retry 4 -C - \
     'https://bretthollenbeckcom.wordpress.com/wp-content/uploads/2026/03/public_reviews_dataset_cleaned.csv_.zip' \
     -o backend/datasets/amazon-2026.csv.zip
   sha256sum backend/datasets/amazon-2026.csv.zip
   OPENBLAS_NUM_THREADS=1 python -m backend.train_amazon \
     --dataset backend/datasets/amazon-2026.csv.zip \
     --ott-dataset backend/datasets/ott-v1.4.zip
   ```

   The Amazon ZIP SHA-256 is `d8021fa8adb8664324eee2645d14a740e182ec778ef2be423f804a5fa4c5e7a8`. The second trainer writes `backend/artifacts/amazon-model.joblib` and `backend/artifacts/amazon-model.json`. With both artifacts present, FastAPI serves the Amazon model when it beats the Ott and dummy classifiers on Amazon validation average precision. The Ott artifact runs by default if the Amazon artifact is absent or fails that comparison. Set `REVIEWTRUST_MODEL=backend/artifacts/model.joblib` to run the original Ott baseline. Data and fitted models are kept in ignored local directories.

3. Start MongoDB. You can use an existing local instance or start the official container.

   ```sh
   docker run -d --name reviewtrust-mongo --rm -p 127.0.0.1:27017:27017 \
     -v reviewtrust-mongo:/data/db mongo:8.0.16
   ```

   On x86 hosts without AVX, set `REVIEWTRUST_MONGO_URI` to a reachable MongoDB server. The verification host used a temporary MongoDB 4.4.29 instance on loopback.

4. Store secret configuration in an owner-only directory on a POSIX filesystem (`0700` directory, `0600` file) rather than inside a non-POSIX mount (such as `fuseblk`/NTFS/exFAT). Create or update `~/.config/reviewtrust/.env` from `.env.example`, then start FastAPI and Next.js in separate terminals.

   ```sh
   install -d -m 700 ~/.config/reviewtrust
   install -m 600 .env.example ~/.config/reviewtrust/.env
   ```

   ```sh
   . .venv/bin/activate
   python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000 --env-file ~/.config/reviewtrust/.env --no-proxy-headers --no-access-log
   ```

   ```sh
   npm run dev -- --hostname 127.0.0.1
   ```

   Open [ReviewTrust locally](http://127.0.0.1:3000). Check the model and MongoDB connection at [API health](http://127.0.0.1:8000/api/health).

5. Create an account with **Sign in → Create an account**, then open **Analyze**. On localhost, paste an Amazon.com product URL or search the historical catalog and choose **Select URL**, then click **Analyze Product**. Amazon India and Flipkart URLs default to the live source. You can choose the source explicitly. Download the PDF and CSV or reopen the result from **History**. Manual reviews, CSV, configured snapshots and the 169-review synthetic demo remain available. **Evaluation** shows the active deployment and both research studies.

## Browser extension

The Manifest V3 extension supports Brave and Google Chrome. Its `/extension` page documents installation and downloads the built ZIP. Product detection supports Amazon India, Flipkart, AliExpress, Walmart, Target, Wayfair, Meesho and Nykaa; actual analysis availability is checked against the backend's authorized provider configuration. Meesho and Nykaa are currently unavailable for live retrieval in production. No provider request starts until you explicitly click **Analyze Product**.

The extension uses the existing ReviewTrust account, including existing Google sign-in. Website approval creates a two-minute, single-use PKCE code; the extension exchanges it for a scoped credential that expires after eight hours and is stored in Chromium extension storage. The backend stores only a hash of the credential. Analysis jobs and reports remain scoped to the signed-in account and appear in the same history, comparison and exports. Popup closure does not cancel a running job. See [browser extension development and security](docs/BROWSER_EXTENSION.md).

Build the real downloadable ZIP reproducibly with:

```sh
npm run package:extension
npm run test:extension
```

Install by downloading and extracting the ZIP, opening `brave://extensions/` or `chrome://extensions/`, enabling **Developer mode**, choosing **Load unpacked**, and selecting the extracted `extension` directory. Pin ReviewTrust, open a supported product page, and sign in when prompted. The latest deployed website does not support this not-yet-deployed branch's new authorization and extension API routes; use the local development setup below until a deployment is explicitly approved.

For local development, set `REVIEWTRUST_EXTENSION_ID` to the ID derived from the bundled manifest public key (the default above), and set `REVIEWTRUST_PUBLIC_ORIGIN=http://127.0.0.1:3000`. Load the unpacked extension, open its service worker DevTools console, then set the API website origin with `chrome.storage.local.set({reviewtrustSiteOrigin:"http://127.0.0.1:3000"})`. Keep the existing Next.js same-origin API rewrite and backend running. The extension's loopback host permission is only for local development.

## Release deployment

The [academic deployment guide](docs/DEPLOYMENT.md) gives the single-host sizing, exact Compose and asset-provisioning commands, readiness checks, and the conditions for keeping the archive loopback-only.

Use a long-running Node.js service for the Next.js standalone server and a separate long-running FastAPI CPU service with one worker. Keep MongoDB and FastAPI private. For an AVX-capable x86-64 host, `compose.yml` includes MongoDB 8.0, distinct database administrator and application users, readiness checks, and read-only mounts for research assets. On a host without AVX, use an external supported MongoDB deployment over TLS and run the Node and Python services directly or in separate containers. [MongoDB platform requirements](https://www.mongodb.com/docs/v8.0/administration/production-notes/) · [Next.js standalone deployment](https://nextjs.org/docs/app/getting-started/deploying)

1. Use the asset installer above or inject the verified local model files as read-only mounts. Use only trusted files with the expected SHA-256 fingerprints. Joblib artifacts can execute code while loading. Keep the Amazon archive on approved loopback demonstrations and leave the corpus volume empty on a public deployment.
2. Copy `deploy/production.env.example` to an owner-only `0600` file (for example `~/.config/reviewtrust/.env.production` inside a `0700` directory, setting `REVIEWTRUST_BACKEND_ENV_FILE` to that exact path when the checkout is on a non-POSIX mount). Set the browser HTTPS origin and two independent URL-safe MongoDB passwords. Use `docker compose --env-file ~/.config/reviewtrust/.env.production up --build -d`. The MongoDB initializer runs on a fresh volume. Use the database's credential rotation procedures for an existing initialized volume.
3. Terminate TLS at a reverse proxy that forwards to the frontend's loopback port. Allow at least 125 seconds for the upstream analysis response. Keep query strings out of access logs, particularly the Google callback and product URL handoff. Set the registered Google redirect to `<public-origin>/api/reviewtrust/auth/google/callback` and retain the exact same browser-facing origin in FastAPI.
4. For a native standalone Node deployment, run the following commands after dependency installation. Set the private API origin before the build if it differs from the default.

   ```sh
   npm run build
   cp -a .next/static .next/standalone/.next/static
   HOSTNAME=127.0.0.1 PORT=3000 node .next/standalone/server.js
   ```

Reserve 3 GiB for the API container when the local translator is enabled. In the audit, the worker peaked at 1,295 MiB RSS with the archive and IndicTrans2 in the same process and retained about 1,078–1,089 MiB when warm. Each extra worker has its own models and index. Allocate two CPU threads for translation and monitor startup and request times under load. The worker uses one translation slot, bounded batches, and a 55-second wait limit. Three authenticated local analyses can run concurrently. Cloud Gemini calls remain capped and require explicit consent where applicable. [Runtime verification](docs/IMPLEMENTATION_STATUS.md#final-runtime-and-release-audit)

Use the same-origin rewrite when exposing the frontend on a managed Node hosting service, and keep the Python service and database on private networking. FastAPI with local IndicTrans2 is suited to a persistent CPU service with a read-only volume. Short-lived serverless functions face cold-start memory, model-download, and timeout constraints. Public live Amazon India and Flipkart acquisition remains blocked pending authorized review feeds.

## Screening and experimental indicators

New analyses use the unrounded ML score. The released Amazon artifact flags scores at or above **49/100**, selected on the Amazon validation partition. A different model artifact uses a labeled unvalidated cutoff of 50. Missing dates or reviewer activity cannot lower the ML decision. The dashboard and exports show whether supporting heuristic checks had enough observations.

**Experimental Product Trust Score** is 100 minus the mean ML screening score of the submitted batch. **Experimental Adjusted Rating** is the mean rating below the cutoff, or unavailable if no review qualifies. These indicators summarize model output and do not verify review authenticity or product reliability. Saved 65/35 analyses retain their original scoring version.

To reproduce the operating point and the subsequent frozen external check using the original artifacts, run the commands below from the project root. The external CSV is the authors' public CC BY 4.0 deposit, with SHA-256 `c521f868ba929b6839609b47a4911dadc180bfb3d7105eda6a64180e19398b9f`. [Author deposit](https://osf.io/29euc/)

```sh
curl --http1.1 -fL --retry 4 --retry-all-errors -C - 'https://osf.io/download/et8g2/' \
  -o backend/datasets/external-smartphone.csv
OPENBLAS_NUM_THREADS=1 python -m backend.train_screening \
  --dataset backend/datasets/amazon-2026.csv.zip \
  --output backend/artifacts/screening-selection.json
OPENBLAS_NUM_THREADS=1 python -m backend.evaluate_screening_external \
  --dataset backend/datasets/external-smartphone.csv \
  --amazon-dataset backend/datasets/amazon-2026.csv.zip \
  --selection backend/artifacts/screening-selection.json \
  --output backend/artifacts/screening-reproduced.json
cmp docs/SCREENING_EVALUATION_RESULTS.json backend/artifacts/screening-reproduced.json
```

[Screening methodology and experimental results](docs/RESEARCH.md#screening-correction-and-release-decision) · [Machine-readable results](docs/SCREENING_EVALUATION_RESULTS.json)

### Configuration

| Variable | Default | Purpose |
| --- | --- | --- |
| `REVIEWTRUST_MONGO_URI` | `mongodb://127.0.0.1:27017` | Backend connection string |
| `REVIEWTRUST_MONGO_DB` | `reviewtrust` | Backend database name |
| `REVIEWTRUST_MODEL` | Automatic selection | Override with a local artifact path |
| `REVIEWTRUST_SNAPSHOTS` | `backend/snapshots` | Backend path to permitted review snapshots |
| `REVIEWTRUST_API_ORIGIN` | `http://127.0.0.1:8000` | Frontend rewrite target. Set before build and start for a different backend origin |
| `REVIEWTRUST_PUBLIC_ORIGIN` | `http://127.0.0.1:3000` | Exact browser-facing Next.js origin. Use HTTPS outside loopback |
| `REVIEWTRUST_EXTENSION_ID` | Bundled extension ID | Chromium extension identity used for exact-origin authorization and API CORS |
| `REVIEWTRUST_SESSION_HOURS` | `168` | Absolute cookie and server session lifetime, 1–720 hours |
| `REVIEWTRUST_TRUSTED_PROXIES` | Unset | Optional comma-separated trusted proxy IPs/CIDRs; unset ignores all forwarding headers |
| `REVIEWTRUST_CLIENT_IP_HEADER` | `x-forwarded-for` | Header read only from `REVIEWTRUST_TRUSTED_PROXIES`: `x-forwarded-for` or `x-real-ip` |
| `REVIEWTRUST_INDIC_WARMUP` | `true` (server) | Run non-blocking startup warmup for local IndicTrans2 when weights exist |
| `GOOGLE_OAUTH_CLIENT_ID` | Unset | Optional Google Web application client ID |
| `GOOGLE_OAUTH_CLIENT_SECRET` | Unset | Optional server-only Google Web application secret |
| `REVIEWTRUST_LIVE_RETRIEVAL_ENABLED` | `false` | Enables live product URL retrieval using the configured provider |
| `REVIEWTRUST_LIVE_PROVIDER` | `auto` | Prefer EnrichedNow when its key is configured. Set `enrichednow` or `apify` to choose only that provider |
| `ENRICHEDNOW_API_KEY` | Unset | Server-only EnrichedNow API key |
| `ENRICHEDNOW_REVIEW_LIMIT` | `5` | Requested Amazon India review limit, from 1 to 50. Flipkart uses all usable embedded reviews within application limits and AliExpress uses one page of up to 50 |
| `ENRICHEDNOW_DAILY_UNITS` | `50` | Deployment-wide UTC-day reservations in MongoDB, from 1 to 50, with an additional 1,000-unit UTC-month cap. Amazon India reserves 5 units and Flipkart 1 unit per run |
| `ENRICHEDNOW_RUN_TIMEOUT_SECONDS` | `120` | Deadline for provider requests and polling, 75 to 300 seconds |
| `APIFY_API_TOKEN` | Unset | Server-only Apify API token with access to the selected Actor or task and its outputs |
| `APIFY_LOCAL_PILOT` | `false` | Native loopback diagnostic with at most five Amazon India reviews and a US$0.10 per-run and daily ceiling. Compose disables this mode |
| `APIFY_LOCAL_PILOT_SOURCE_BASIS` | Unset | Private reference to the applicable permission for reviewing, storing and reporting data from the pinned Amazon India Actor. Leave blank while unverified |
| `APIFY_LOCAL_PILOT_COMPLETED_RUN_ID` | Unset | Optional completed run to read instead of starting an Actor, used only in the native Amazon India pilot |
| `APIFY_LOCAL_PILOT_COMPLETED_ASIN` | Unset | Binds the optional completed run to one Amazon India product. Other ASINs follow the normal bounded pilot |
| `APIFY_AMAZON_TASK_ID` | Unset | Optional licensed Amazon India task, in place of the pinned public Actor |
| `APIFY_FLIPKART_TASK_ID` | Unset | Licensed Flipkart feed task required for automatic Flipkart analysis |
| `APIFY_MYNTRA_TASK_ID` | Unset | Myntra task for an authorized feed using the existing Apify review task contract |
| `APIFY_MEESHO_TASK_ID` | Unset | Task for an eligible Meesho source using `haketa/meesho-reviews-scraper` |
| `APIFY_NYKAA_TASK_ID` | Unset | Task for an eligible Nykaa source using `silentflow/nykaa-scraper` |
| `APIFY_REVIEW_LIMIT` | `5` | Maximum review rows per product, capped at five |
| `APIFY_MAX_RUN_USD` | `0.50` | Per-run Apify charge limit sent with each Actor or task start |
| `APIFY_DAILY_BUDGET_USD` | `2.00` | Application reservations per UTC day, shared by deployments using this MongoDB database |
| `APIFY_RUN_TIMEOUT_SECONDS` | `160` | Provider execution timeout, configurable from 15 to 300 seconds |
| `APIFY_CACHE_TTL_SECONDS` | `0` | Reuse this browser's authorized completed retrieval for up to this age. Set only where the terms permit reuse |

Model artifacts are loaded at backend startup. Restart FastAPI after training or changing the model. Load only artifacts you generated or obtained from a trusted source. Provide credentials through environment variables.

## Input formats and marketplace access

A UTF-8 CSV needs `review_text` and a whole-number `rating` from 1 to 5. Optional columns are `review_id`, `review_date` (YYYY-MM-DD), `reviewer_id`, `product_id`, `helpful_votes` and `verified_purchase` (`true` or `false`). Use unique review IDs containing letters, digits, dots, hyphens, underscores or tildes, or omit the field to generate IDs. Leave unknown metadata blank. Quoted commas, quotes and multiline text are supported. Limits are 300 reviews, 8,000 characters per review, 600,000 combined review characters and 2 MB per CSV.

**Historical Amazon.com research archive.** The pinned ZIP installed in step 2 contains 3,388 supported Amazon.com ASINs with 381,726 usable historical reviews. Sign in on loopback to search the catalog by product name, ASIN, or full Amazon.com URL. The catalog shows the usable review count and posting-date range for each product and lets you copy a link or select it for analysis. Try `https://www.amazon.com/dp/B01LSUQSB0` or `https://www.amazon.com/dp/B076F5P28T`. Full links using `/dp/`, `/gp/product/`, `/gp/aw/d/` or `/product-reviews/` resolve by ASIN, and tracking parameters are discarded. Short links are unsupported. An unknown ASIN returns an unavailable-data message.

On the first archive request, the backend verifies the ZIP checksum and reads the full archive to build a process-local index. Allow extra time after a restart or archive replacement. Each analysis uses up to 50 of the newest usable, distinct archived reviews for the exact ASIN. Reports identify the authors' collection period and the actual posting dates of the sample. Review bodies remain local in the archive and process memory. MongoDB and exports contain aggregate results. The historical catalog describes Amazon.com, and listing availability and review counts may have changed. [Author release](https://github.com/bretthollenbeck/fake-reviews-data) · [Verified products and timings](docs/IMPLEMENTATION_STATUS.md#indexed-amazoncom-archive-and-catalog)

Run `node scripts/testArchiveCatalogBrowser.mjs` against a disposable loopback demo to verify catalog search, ten URL analyses, account history and exports in Chrome. It uses the same `REVIEWTRUST_TEST_ORIGIN`, `REVIEWTRUST_PLAYWRIGHT_MODULE` and `REVIEWTRUST_CHROME` settings as the comparison browser test.

**Automatic retrieval** accepts HTTPS Amazon India product links with a 10-character ASIN and Flipkart links containing `/p/itm…`, with `pid` for an exact variant. It can expand `amzn.in/d/…`, `amzn.to/…` and `dl.flipkart.com/s/…` when the share link redirects to the supported marketplace. ReviewTrust reads redirect headers from known short-link hosts, strips tracking parameters from the product URL, and never downloads the destination page during link resolution. If a share link requires the marketplace app, paste the full product URL from a browser. Live retrieval is the default when the operator switch and a provider for that marketplace are configured. A successful run shows the provider, retrieval time, usable review count and any available listing metadata.

### EnrichedNow

EnrichedNow's terms leave upstream content rights with the source. The two public scraper APIs accept authenticated metadata requests. Live runs remain unverified. Flipkart's retail terms restrict automated extraction, and the applicable Amazon India retail terms could not be retrieved. A source license, applicable published terms, or written authorization covering the intended use is sufficient. EnrichedNow access alone does not establish those rights. [EnrichedNow terms](https://enrichednow.com/terms/) · [EnrichedNow acceptable use](https://enrichednow.com/acceptable-use/) · [Flipkart retail terms](https://www.flipkart.com/pages/terms) · [Amazon India Conditions of Use](https://www.amazon.in/conditionsofuse)

Set `REVIEWTRUST_LIVE_RETRIEVAL_ENABLED=true` to make live retrieval available to signed-in users for supported product URLs. The switch controls technical availability. Data collection and reuse remain subject to the source's terms and applicable rights. In `auto` mode, ReviewTrust prefers EnrichedNow when its API key is configured. Explicit `enrichednow` and `apify` modes are available. The Amazon model at cutoff 49 and MongoDB readiness remain runtime prerequisites.

For free-only use, keep automatic top-up off in EnrichedNow Billing. ReviewTrust stops before starting a run unless the provider reports the 1,000-unit allowance, enough remaining units for the request and zero top-up units. The key's usage headers do not report whether automatic top-up is enabled.

AliExpress uses one `aliexpress.reviews` page per analysis. It checks the product ID and page number, requires original review text with an individual rating, and uses ReviewTrust's existing language processing. Results can combine variants of one listing. Myntra needs `APIFY_MYNTRA_TASK_ID` and `auto` or `apify` provider mode. EnrichedNow's Myntra product response contains listing ratings and counts but does not provide individual reviews.

For an authorized smoke test, check the provider's runs summary and available monthly units first. Submit one approved URL per marketplace using **Automatic live retrieval**. The backend reserves 5 units for Amazon India and 1 for Flipkart, validates the declared scraper version and unit price before submission, and reuses the idempotency key if the start times out. Its default provider deadline is 120 seconds. The reservation remains on the UTC-day ledger after an uncertain start. Check the provider run and usage ledger before retrying. [Run and idempotency API](https://docs.enrichednow.com/running-a-scraper/) · [Amazon scraper](https://docs.enrichednow.com/scrapers/amazon.reviews/) · [Flipkart scraper](https://docs.enrichednow.com/scrapers/flipkart.product/)

Both scrapers sample reviews visible on the product page. The dashboard separates usable reviews from analyzed reviews, discloses partial results, and shows listing totals when the provider has them. Marketplace text stays local, and EnrichedNow reports contain aggregates. Saved analyses, history, comparison, and downloads require no new provider calls.

### Apify


The marketplace preview adds Walmart, Target and Wayfair to the EnrichedNow route. Walmart and Target take one review page with up to 10 and 50 records respectively. Wayfair uses the first reviews embedded in the product record and honors the selected `piid`. Each run reserves one unit under the existing EnrichedNow daily and monthly caps. Amazon US has no compatible EnrichedNow review endpoint. The local Amazon US archive is independent of live retrieval.

Meesho and Nykaa use their native Apify dataset contracts with one product and at most five reviews. Use `auto` to route these tasks alongside EnrichedNow, and configure an operator-owned task with default input and an eligible source. Check that account billing is limited to existing free credits. Leave both variables blank until the source and task have been verified. In Apify Console, open each listed Actor and choose **Save as a new task**. Save separate tasks without schedules, using one product as input and a five-review limit. For Meesho keep the Apify proxy off. For Nykaa enable individual reviews. Copy the two saved **task IDs** into the corresponding settings. The IDs of the public Actors are not task IDs. The backend verifies Actor identity and pay-per-event pricing before starting, uses the existing charge and time limits, and requests only fields needed for review analysis. Meesho requests direct collection without an Apify proxy. If the source refuses collection, the run ends without an access workaround.

**Local diagnostic.** Set `REVIEWTRUST_LIVE_RETRIEVAL_ENABLED=true` and `APIFY_LOCAL_PILOT=true` and use the existing `APIFY_API_TOKEN` in `~/.config/reviewtrust/.env`. Use `REVIEWTRUST_LIVE_PROVIDER=apify` or `auto`, set `REVIEWTRUST_PUBLIC_ORIGIN=http://127.0.0.1:3000`, and run both native startup commands above with their loopback bindings. Use the signed-in **Automatic retrieval** form. Keep both services private and avoid reverse proxies or tunnels. A source's published terms or a documented agreement still governs acquisition, storage, analysis, and report exports.

The pilot pins `w3crawler/amazon-reviews-scraper` build `0.1.16`, submits one Amazon India URL and one review page without a proxy, and disables cache reuse. It uses Apify's documented total run cap of at most US$0.09 and reserves the remaining US$0.01 of the existing ceiling for capped API reads. It checks the Actor's current pricing and minimum before reserving the budget, and fetches output only after Apify reports a successful run and its cost within the cap. The settings support the Actor's current pricing.

Before reading review bodies or launching the Actor, check that the source-use basis covers the collection or reuse, local analysis, private storage and reporting you intend. Record a private reference in `APIFY_LOCAL_PILOT_SOURCE_BASIS`. Applicable published terms, a source license or an agreement can establish that basis. The setting records the local operator's acknowledgement. Marketplace authorization must come from the applicable basis. Leave it blank while unverified. Flipkart uses its separate authorized task or EnrichedNow route. EnrichedNow requires no Apify task ID. [Pilot evidence](docs/IMPLEMENTATION_STATUS.md#local-apify-pilot) · [Apify Run Actor API](https://docs.apify.com/api/v2/actors-runs-post) · [Apify pricing](https://apify.com/pricing) · [Flipkart Terms of Use](https://www.flipkart.com/pages/terms)

**Read an eligible completed run.** Set `APIFY_LOCAL_PILOT_COMPLETED_RUN_ID` and `APIFY_LOCAL_PILOT_COMPLETED_ASIN` in `~/.config/reviewtrust/.env` and restart FastAPI. Paste the product URL and select Automatic live retrieval. The matching ASIN reads the selected run after verifying the approved Actor build, succeeded status, exact product and dataset. It reads up to five projected rows with a US$0.01 allowance from the existing daily limit. Reopening a saved analysis or reusing the matching completed run within the same account uses the stored review sample. New ASINs follow the bounded fresh path. Set only the run ID if you want the whole pilot to stay read-only. The dashboard and reports show the original collection time and the later read time. New pilot runs request provider-side reviewer identity redaction. Both paths exclude reviewer identity fields at ingestion. Amazon.in listings may include reviews from other countries.

Concurrent submissions for the same account and canonical marketplace product share one job and one spending reservation. If a paid request times out after provider contact, fails unexpectedly after starting, or is cancelled mid-run, later submissions return the existing job (preserving `providerRunId`, status, cost/units, and `reconciliationRequired: true`) until it expires. Check the provider console before re-running. Increasing the spending settings does not release an uncertain job.

**Authorized deployments.**

1. Confirm a published license, documented API terms, or an agreement covers the selected feed and its use for collection, analysis, storage, and export. For Amazon India, the configured public Actor is `codingfrontend/amazon-reviews-scraper` build `1.1.9` with proxy use disabled. Its Store listing is marked under maintenance. A licensed task can replace that Actor. Flipkart's public W3 Actor uses a restricted review-list route. Use an authorized feed exposed through an Apify task for Flipkart. [Amazon Actor](https://apify.com/codingfrontend/amazon-reviews-scraper) · [Flipkart robots rules](https://www.flipkart.com/robots.txt) · [Provider assessment](docs/RESEARCH.md#apify-marketplace-integration)
2. Configure the server environment or add the settings to `~/.config/reviewtrust/.env`, including `APIFY_API_TOKEN`, the live retrieval switch and task IDs as applicable. Start FastAPI with the command in the local setup above. Live retrieval requires the released Amazon Logistic Regression artifact at cutoff 49. Manual, CSV, and snapshot analysis also support the preserved Ott artifact.
3. Keep the paid pilot private. The app reserves the whole per-run cap before each uncached request, including failed or timed-out requests. Confirm provider charges and applicable Apify platform usage and provider account limits in Console. An accepted provider request can incur charges even if no result is saved. Keep reuse disabled unless the feed permits it. The dashboard identifies a reused result and preserves the time it originally came from the provider.

**Licensed task contract.** The task must accept `productUrl`, `productId`, `marketplace` (`amazon-in` or `flipkart`), and `maxReviews`. It should pin its own vetted build in Apify. It writes one row per review to the default dataset with `productId`, `reviewText`, and a whole-number `rating` from 1 to 5. Supply a stable `reviewId`, `reviewDate` (ISO date), `verifiedPurchase` (Boolean), `helpfulVotes`, `productTitle`, `productRating`, `totalReviews`, and `productPrice` when available. Omit unknown fields. A Flipkart item-level row can include `productUrl` containing the requested variant PID. The default Key-value store must contain `OUTPUT_SUMMARY` with `status` (`SUCCEEDED` or `FAILED`), `itemsStored` (review row count), and `isPartial` (Boolean). Use zero rows for a clean no-results response, and report barriers or incomplete data accurately. ReviewTrust rejects incomplete or inconsistent outputs. [Apify task run API](https://docs.apify.com/api/v2/actor-task-runs-post)

**Authorized CSV and snapshot modes** accept the existing supported marketplace HTTPS product URLs, including supported Amazon locales for these offline modes. Select **Authorized CSV** to attach a file or **Configured snapshot** to use an existing server-side snapshot.

**Hosted historical lookup.** Set `REVIEWTRUST_HISTORICAL_REVIEWS` to a private, read-only directory only after verifying the dataset's provenance and rights to host it, analyze the text and publish aggregate results. Use a dataset keyed to actual Amazon India ASINs or Flipkart item IDs and variant PIDs. Public download access or a product name alone is insufficient. Keep the Amazon.com research archive on its existing local-only route.

Under the configured root, install one `manifest.json` and `reviews.csv` in `<site>/<item-id>/<product-id>/`. For Amazon India both IDs are the uppercased ASIN and the site is `amazon.in`. For Flipkart the site is `flipkart.com`, the item ID is the uppercased `itm…`, and the product ID is the uppercased `pid` when present or the item ID for an item-level entry. Each manifest requires `productUrl`, `source`, `sourceUrl`, `licenseUrl`, `release`, `collectedOn` (ISO date), and the `sha256` of the exact CSV bytes. Every review row requires `review_text`, `rating`, `review_date` and the matching `product_id`. The existing file and batch limits apply.

With this directory configured, signed-in users can paste a supported URL and select **Analyze Product** using the default **Automatic historical lookup**. Unmatched listings return a clear unavailable result. No requests are made to a marketplace or review provider. The dashboard and reports record the release and collection date. The backend retains aggregate results only. The repository contains no verified hosted review dataset.

To configure a URL-only lookup, place a permitted CSV and a matching JSON provenance file in the snapshot directory. The JSON must contain a `source` string identifying the data and should include the provider, date and license or permission as applicable.

```text
backend/snapshots/
  amazon/
    <ASIN>.csv
    <ASIN>.json
  flipkart/
    <PID-or-ITM-ID>.csv
    <PID-or-ITM-ID>.json
```

When the CSV contains `product_id`, it must match the URL. Otherwise the uploader or snapshot curator supplies the association. The app records the selected input provenance. The repository includes no marketplace snapshots. The live acceptance status and verification outcomes are in the implementation log. [Implementation status](docs/IMPLEMENTATION_STATUS.md#apify-url-analysis)

## Architecture and privacy

Next.js at the repository root serves the UI and forwards same-origin requests to FastAPI. FastAPI performs validation, TF-IDF model inference, heuristic scoring, aggregation and report generation. The typed frontend mapper supplies the compatibility fields used by the original dashboard. PyMongo stores analysis records with the model name, dataset digest, scoring version and review provenance.

FastAPI owns account registration and session validation. MongoDB stores salted Argon2id password hashes, SHA-256 digests of random 256-bit session tokens, and account-owned analyses. The browser receives a host-only, HTTP-only, SameSite=Lax cookie, marked Secure with a `__Host-` prefix over HTTPS. New logins rotate the current browser session, logout revokes it, and expiry is enforced on each request. Next.js proxies the API under the same browser origin. FastAPI verifies the exact configured Origin for private mutations and scopes analysis, job status, history, detail, reports, and deletes by account ID. Only the account-specific active analysis ID is stored in session storage.

Sign in at the address specified by `REVIEWTRUST_PUBLIC_ORIGIN`. Authenticated analysis, marketplace, summary, translation, and history-claim limits are keyed by authenticated account ID in MongoDB so one user's activity behind the Next.js proxy cannot exhaust another user's allowance. Unauthenticated sign-in and registration limits ignore arbitrary client forwarding headers (`X-Forwarded-For`, `X-Real-IP`) by default; when deploying behind a boundary TLS proxy that overwrites forwarding headers before Next.js, set `REVIEWTRUST_TRUSTED_PROXIES` (and optionally `REVIEWTRUST_CLIENT_IP_HEADER`) so unauthenticated limits isolate per verified client IP via rightmost non-trusted hop parsing. Restrict FastAPI and MongoDB to the private network. Keep API keys on the server. Password registration uses an email as a sign-in identifier and does not send verification or recovery mail.

**Saved analysis history.** Filter by marketplace or inclusive UTC date range, and search by product name or identifier. Reopen an entry or download its CSV/PDF from history. Selection persists across pages within the current filters, up to 200 entries at a time. Single, bulk, and clear-all actions delete the matching MongoDB analysis documents with their embedded review text. Clear all includes reports outside the displayed filters and cancels in-flight marketplace jobs and active local analyses for that account (with an account deletion epoch and job/analysis tombstones) so deleted or cleared in-flight runs cannot reappear in history afterward. Explicit job cancellation is also available via `POST /api/marketplace/jobs/{job_id}/cancel`. Paid marketplace runs cancelled mid-flight preserve provider reconciliation fields and retain their duplicate-charge lock until expiry. Previously downloaded files and independently operated provider storage are outside the local history deletion.

**Product comparison.** Sign in and open **Compare**, choose two entries with **Compare selected** in history, or start from **Compare product** on a dashboard. Each side accepts a URL or a saved analysis. URL inputs use the existing automatic source or the explicitly selected configured snapshot. Saved selections reuse the aggregates loaded from private history without running inference or requesting reviews again. The comparison links to both complete dashboards and exports a PDF and CSV with aggregate results. No extra configuration is needed.

For a local historical comparison with the pinned Amazon archive installed, enter `https://www.amazon.com/dp/B01LSUQSB0` and `https://www.amazon.com/dp/B076F5P28T`. Each sample is historical and has its own review posting dates. Archive topics are unavailable under the aggregate-only workflow. Compare reports distinguish sample collection dates, provider retrieval time, and the analysis timestamp when those dates are available.

Run `node scripts/testComparisonBrowser.mjs` against a disposable local demo database with the pinned archive installed. The script creates two test accounts and uses Chrome at `/usr/bin/google-chrome` by default. Set `REVIEWTRUST_TEST_ORIGIN` to the demo origin and `REVIEWTRUST_PLAYWRIGHT_MODULE` to the installed Playwright Core module if it is outside the project. Set `REVIEWTRUST_CHROME` for a different Chrome path.

Comparability checks use the model name and training data fingerprint, scoring version and cutoff, source provenance, and sample coverage. Coverage is flagged when one sample is at least twice as large and differs by at least 20 reviews, or when shares of the same archive differ by at least 25 percentage points and one is at least twice the other. These are display rules for context. The experimental indicators describe the reviewed samples. Product quality requires separate evidence.

**Legacy browser history.** On the same browser and site origin previously used for ReviewTrust, sign in to the account that should own the old reports. Open **Profile → Import to my account** and confirm. The server matches the original browser token digest and permanently binds the claim to the signed-in account. An interrupted import can be retried by that account. Clearing the original browser token before claiming removes the only supported proof for those records.

### Multilingual review screening

ReviewTrust detects language per review. It uses native-script routing, Hindi and Marathi cues, a conservative Romanized Hindi lexicon and the local `py3langid` classifier. English goes directly to screening. For supported Indic text, offline IndicTrans2 translates into English before the existing classifier and supplementary heuristics run. The dashboard displays coverage, and review details can switch between the original and assessed English text. Review distributions, ratings, sentiment, topics and trust indicators use the assessed subset. An unassessed review retains its original text when permitted and has no model score.

Install the optional local CPU runtime and pinned weights from the repository root using the same Python environment as FastAPI.

```sh
python -m pip install -r backend/requirements.txt -r backend/requirements-multilingual.txt
python -m backend.indic_translation
```

The installer checks SHA-256 hashes and keeps approximately 856 MB of model files in the ignored `backend/artifacts/indictrans2` directory. Set `REVIEWTRUST_INDIC_MODEL_PATH` to use a different directory. When present on server startup, FastAPI launches a non-blocking background warmup (`REVIEWTRUST_INDIC_WARMUP=true`) to load the checkpoint and run a minimal warm inference using CPU INT8 computation with two inference threads. Native-script routes cover Hindi, Bengali, Tamil, Telugu, Marathi, Gujarati, Punjabi in Gurmukhi, Malayalam and Kannada. Hinglish uses a finite Romanized Hindi vocabulary and preserves detected technical terms and numbers. Short, ambiguous or unsupported input can remain unassessed. The backend caps translated reviews at 64 per analysis and 1,200 characters per review, runs offline microbatches of eight, uses a bounded queue of four concurrent translation requests sharing the single translator slot within a 55-second deadline, and leaves timed-out or failed rows explicitly `unassessed`. Eligible manual and CSV translations use an account-scoped, 15-minute in-process cache. [IndicTrans2 checkpoint](https://huggingface.co/adalat-ai/ct2-rotary-indictrans2-indic-en-dist-200M)

Set `GEMINI_ALLOW_TRANSLATION=true` only after approving the paid project for this use. A separate per-batch consent is required for standalone manual and CSV input. Gemini receives eligible text only when local translation fails or is unavailable, up to 16 reviews per analysis. Historical Amazon, marketplace URLs, snapshots and URL-attached CSV reviews always stay local during language processing. The historical archive exports aggregate coverage only.

The classifier was fitted on English reviews. Functional language tests check routing, meaning, numbers, negation and consistency with purpose-written English references. Multilingual fraud detection and translated sentiment accuracy remain unvalidated.

Run `python -m backend.tests.test_multilingual` for the scored fixture and timings. Set `REVIEWTRUST_TEST_INDIC=1` when running the backend suite to include real offline translation. Run `node scripts/testMultilingualBrowser.mjs` against a disposable demo database with Chrome, Playwright Core and `pdftotext`. The browser test uses the shared fixture and makes one aggregate-only Gemini summary request.

### Optional Gemini summaries

Set `GEMINI_API_KEY` in `~/.config/reviewtrust/.env` and start FastAPI with `--env-file ~/.config/reviewtrust/.env`. The default `GEMINI_MODEL` is `gemini-3.5-flash-lite`. Use **Open AI review summary** on a dashboard or **Open AI comparison summary** for a saved pair. Opening checks MongoDB. Successful Gemini summaries are cached for reuse by dashboards, comparisons, and exports. A transient local fallback is not cached, so a later explicit Generate request can retry Gemini. Deleting an analysis removes its summary and summaries of any pair that included it.

The bundled demonstration sends a bounded sample of synthetic review excerpts. Standalone manual and CSV analyses send aggregate sample data by default. To enable excerpts for eligible user-provided reviews, confirm the project uses approved Gemini Paid Services, set `GEMINI_ALLOW_USER_REVIEW_TEXT=true`, restart FastAPI, and obtain authorization from the person requesting generation. They must confirm permission and absence of private or sensitive information before generation. Email addresses, phone-like numbers, URLs and obvious instruction text are filtered, and review IDs stay local. The filters cannot identify every form of private information. Comparisons send aggregate observations only.

Marketplace URL analyses, including browser-extension analyses, use the existing aggregate-only Gemini summary flow for all eight supported marketplaces: Amazon India, Flipkart, AliExpress, Walmart, Target, Wayfair, Meesho and Nykaa. The request contains only the review sample size, sentiment and classification counts, experimental trust score, original and adjusted ratings, rating distribution, and calculated pattern counts. Individual review text, translations, identifiers, product names and URLs stay local, even when `GEMINI_ALLOW_USER_REVIEW_TEXT=true`. Historical archives and unsupported sources remain ineligible. Dashboard and comparison summaries continue to use the existing account-scoped cache and generation flow. Google describes separate data handling for paid and unpaid Gemini services. [Gemini terms](https://ai.google.dev/gemini-api/terms)

Gemini selects exact excerpts and documented observations. The server validates references and choices, renders pattern counts and sentiment from saved results, and uses those results for the review scores and screening decisions. Summaries show examples from the analyzed sample. The feature uses a 40-second provider read timeout, at most 24 review excerpts, and a 1,200-token output cap. There is no automatic retry. New requests are limited to five per account and 20 per server-observed peer in each 10-minute window. Gemini quota and project billing apply separately. [Gemini structured output](https://ai.google.dev/gemini-api/docs/structured-output) · [Gemini pricing](https://ai.google.dev/gemini-api/docs/pricing)

For the live verification, run `node scripts/testAISummaryBrowser.mjs` against a disposable local demo database with the pinned archive installed and Gemini configured. It requires Chrome, Playwright Core and `pdftotext`, creates a test account, makes two Gemini generation requests using demonstration and constructed test data, and reopens both results on a mobile viewport. Use the same test origin and Chrome settings documented for comparison.

### Optional Google sign-in

1. In Google Cloud **Google Auth Platform**, configure **Branding** and **Audience**. If the app is in testing mode, add the Google accounts that will test it.
2. Under **Clients → Create client**, choose **Web application**. Add the exact callback `<REVIEWTRUST_PUBLIC_ORIGIN>/api/reviewtrust/auth/google/callback` under **Authorized redirect URIs**. For the default local origin, use `http://127.0.0.1:3000/api/reviewtrust/auth/google/callback`.
3. Set `GOOGLE_OAUTH_CLIENT_ID` and `GOOGLE_OAUTH_CLIENT_SECRET` in the backend environment or `~/.config/reviewtrust/.env`. Restart FastAPI. The sign-in and registration pages show **Continue with Google** when both are configured.

Google sign-in uses a one-time browser-bound state, PKCE, and a nonce, verifies the signed ID token, and identifies returning Google users by Google subject. A matching email does not automatically link a Google login to a password account. Sign in with the method originally used to register. ReviewTrust keeps no Google access or refresh tokens. [Google web-server setup](https://developers.google.com/identity/protocols/oauth2/web-server) · [Google ID token verification](https://developers.google.com/identity/openid-connect/openid-connect)

## Verification

### Continuous Integration (CI) checks

GitHub Actions (`.github/workflows/ci.yml`) runs reproducible dependency installs (`npm ci` and `pip install -c backend/requirements-lock.txt -r backend/requirements.txt`), prototype regressions, TypeScript type checking, the Next.js production build, Compose config validation, and asset-independent backend unit and MongoDB integration tests without private datasets, fitted `.joblib` artifacts, IndicTrans2 checkpoints, production credentials, or paid API calls:

```sh
npm ci
npm run test:engine
npm run test:consistency
node --import tsx scripts/verifyTestCases.mjs
npm run typecheck
npm run build
REVIEWTRUST_TEST_MONGO_URI=mongodb://127.0.0.1:27017 python -m unittest discover -s backend/tests -v
```

### Asset-dependent local verification

When local fitted artifacts (`backend/artifacts/model.joblib`, `backend/artifacts/amazon-model.joblib`), the pinned Amazon archive (`backend/datasets/amazon-2026.csv.zip`), and the optional IndicTrans2 checkpoint (`backend/artifacts/indictrans2`) are installed, the same `unittest` discovery automatically includes `ApiTests`, `ResearchApiTests`, `ArchiveLookupTests`, `ArchiveApiTests`, `ComparisonApiTests`, `LiveMarketplaceApiTests`, `LiveEndpointTests`, and `LanguageRoutingTests.test_unassessed_rows_excluded_and_exported`; add `REVIEWTRUST_TEST_INDIC=1` to run `OfflineTranslationTests`. On a clean CI runner without those local assets, those classes skip explicitly with `"Asset-dependent local test: ..."`.

```sh
REVIEWTRUST_TEST_MONGO_URI=mongodb://127.0.0.1:27017 REVIEWTRUST_TEST_INDIC=1 python -m unittest discover -s backend/tests -v
node scripts/testLiveServer.mjs
```

For the full pytest run, install pytest in the local verification environment and run `REVIEWTRUST_TEST_MONGO_URI=mongodb://127.0.0.1:27017 REVIEWTRUST_TEST_INDIC=1 python -m pytest backend/tests`. Run `scripts/auditReleaseBrowser.mjs` through Node for desktop, tablet and mobile Chrome route checks.

The real database tests create disposable databases. Install both released model bundles using the trusted-asset procedure in the deployment guide. The original model-specific API regressions use the Ott bundle. Set `REVIEWTRUST_TEST_OTT_MODEL` if it is stored elsewhere. The route smoke test expects both servers on their default ports. [Deployment and model assets](docs/DEPLOYMENT.md) · [Implementation status and verification results](docs/IMPLEMENTATION_STATUS.md) · [Amazon metrics JSON](docs/AMAZON_EVALUATION_RESULTS.json) · [Ott metrics JSON](docs/EVALUATION_RESULTS.json)
