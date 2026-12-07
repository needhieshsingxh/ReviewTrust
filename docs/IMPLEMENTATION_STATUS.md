# Implementation status

## 1. Prototype inspection

Reviewed the App Router input, processing and results pages, the React analysis context, the TypeScript result contract, and the heuristic modules. The prototype ran scoring in the browser, stored the current analysis in session storage, and offered a synthetic demonstration dataset. Live URL intake, trained inference and persistent history were absent.

Baseline `npm run build` failed because the installed dependencies lacked the Linux Next.js compiler. Python 3.12.3 was available without pip. The Docker CLI could not access its daemon. Dependency and corpus setup are in progress.

## 2. Heuristic port and input validation

Added the Python heuristic engine, lexicons and TypeScript oracle. Missing dates are excluded from timeline baselines, missing reviewer IDs are unavailable, and a reviewer with undated records has no posting-velocity estimate. Six focused intake and missing-data cases passed. Full prototype parity is tracked in the final verification below.

## 3. Supervised training

Installed the pinned Python dependencies in an isolated Python 3.12 environment and ran `python -m backend.train --dataset /tmp/reviewtrust/fredy.zip`. Training finished successfully with 1,596 of 1,600 reviews after deduplication and three hotel-disjoint splits. Linear SVM was selected by validation F1 of 0.8896. Its held-out test accuracy was 0.8495 and its test F1 was 0.8481. The run generated a loadable joblib bundle and a metrics JSON file. Direct inference returned a calibrated ML score from the bundle. Empty input yielded unavailable trust and adjusted-rating values.

## 4. FastAPI, MongoDB and reports

Implemented manual, CSV, demonstration and permitted marketplace input. Added analysis persistence, token-scoped listing and retrieval, evaluation and report endpoints. Ran `REVIEWTRUST_TEST_MONGO_URI=mongodb://127.0.0.1:27027 python -m unittest discover -s backend/tests -v` against a real local MongoDB 4.4.29 instance. All 10 tests passed. The integration tests covered model inference, the score formula, unavailable scores for empty input, both marketplace parsers and snapshot paths, authorization isolation, persistence across API restarts and report output. The host CPU lacks AVX, so this verification used MongoDB 4.4 in a temporary localhost-only environment. There is no live marketplace connector or supplied production snapshot.

## 5. Next.js integration

Connected the existing input, dashboard and review detail screens to FastAPI through a typed result mapping. Added browser history, exports, evaluation and a Recharts timeline. Preserved the TypeScript heuristic engine as a regression reference. `npm run test:engine` passed 9/9, `npm run test:consistency` passed, and `node --import tsx scripts/verifyTestCases.mjs` passed all 10 controlled cases. The Python parity test matched individual signals and scores for all 169 prototype reviews as well as the timeline and topic lists. `npx --no-install tsc --noEmit` passed. Browser and final clean-build checks are tracked below.

## Changed files

| Area | Files |
| --- | --- |
| Training and backend | `backend/train.py`, `backend/requirements.txt`, `backend/heuristics.py`, `backend/lexicons.py`, `backend/schemas.py`, `backend/intake.py`, `backend/pipeline.py`, `backend/main.py`, `backend/reports.py` |
| Application | `app/analyze/page.tsx`, `app/processing/page.tsx`, `app/dashboard/page.tsx`, `app/review/[id]/page.tsx`, `app/history/page.tsx`, `app/evaluation/page.tsx`, `app/page.tsx`, `app/layout.tsx`, `components/Navbar.tsx`, `components/Footer.tsx` |
| Frontend integration | `lib/api.ts`, `context/AnalysisContext.tsx`, `types/analysis.ts`, `types/review.ts`, `next.config.mjs`, `package.json`, `package-lock.json` |
| Tests | `backend/tests/test_api.py`, `backend/tests/test_heuristics.py`, `backend/tests/test_intake.py`, `scripts/heuristicReference.mjs`, `scripts/testEngine.mjs`, `scripts/testConsistency.mjs`, `scripts/verifyTestCases.mjs`, `scripts/testLiveServer.mjs` |
| Reproducibility | `.gitignore`, `README.md`, `docs/RESEARCH.md`, `docs/EVALUATION_RESULTS.json`, `docs/IMPLEMENTATION_STATUS.md` |

## 6. Final verification

- Re-trained with the pinned corpus archive and compared the generated report with `cmp docs/EVALUATION_RESULTS.json /tmp/reviewtrust/reproduced.json`. The files matched byte for byte.
- Ran `npm ci` from the lockfile in a fresh source copy and built with `npm run build`. Compilation, type checking and page generation passed on Next.js 14.2.35. The initial workspace install failure came from restricted esbuild process execution. A clean isolated install succeeded and the workspace dependencies were restored.
- Ran `node scripts/testLiveServer.mjs` against the production build. All seven application routes, the FastAPI proxy, trained evaluation and unauthenticated history rejection passed.
- Verified the production workflow in headless Chrome. Manual input, review explanations, reload, both report downloads, history and a second isolated browser session passed. CSV upload preserved quoted multiline text and rendered the timeline. Both marketplace URL forms used attached review fixtures and retained input on a missing-source error. The 169-review demo, evaluation split selector and mobile checks at 375 px passed.
- Extracted text from the browser-downloaded PDF with `pdftotext` and verified the report heading, input source and ratings.

Live retrieval from Amazon and Flipkart remains unavailable. URL analysis is verified with configured and uploaded fixtures. Marketplace accuracy, the hybrid weights and fraud attribution remain outside the measured experiment.

## Final research validation

### Source audit and reproduction

- Downloaded the authors' March 2026 Amazon CSV ZIP and verified its SHA-256. Inspected Salminen's public OSF file and CC BY 4.0 deposit metadata. The indexed Kaggle source returned HTTP 404 from both the listing and archive requests, so its upstream licensing and label generation could not be verified.
- Preserved the Ott artifact, trainer and reference JSON. The artifact SHA-256 remains `94c1c74dfa9efadcede1fddaa83537231938db61dcbe27ec4d6c5aba89a1575c`. `cmp backend/artifacts/model.json docs/EVALUATION_RESULTS.json` passed.
- Trained from the author-hosted Amazon archive and the preserved Ott bundle. Repeated training after adding source and partition membership digests. The final reproduction used `OPENBLAS_NUM_THREADS=1 python -m backend.train_amazon --dataset backend/datasets/amazon-2026.csv.zip --ott-dataset backend/datasets/ott-v1.4.zip --output /tmp/reviewtrust/validation/amazon-verification.joblib`. Both the candidate artifact report and the final reproduction matched `docs/AMAZON_EVALUATION_RESULTS.json` byte for byte.
- The data audit found no screened five-star comparison reviews after observed campaign onset. The final protocol matched same-ASIN, same-rating positives to earlier screened comparisons. Neither one-class cohort attempt fitted or evaluated any classifier. The final matched cohort yielded 1,716 training, 555 validation and 617 test reviews after author isolation.

### Measured outcomes and acceptance

- The deployed Logistic Regression scored 57.35% Amazon validation AP, compared with 49.48% for the Ott SVM and 47.39% for Dummy. On the same 617 held-out Amazon reviews, the product model's accuracy and F1 were 61.75% and 61.56%, versus 52.19% and 36.83% for Ott. The original hotel holdout stays intact.
- The app's 65/35 hybrid was evaluated on the same proxy labels. At cutoff 70 it measured zero recall with two false positives. At cutoff 50 it measured 1.95% F1. These findings do not establish fraud detection performance. The release lacks independent per-review payment confirmation.
- Reviewed official Amazon and Flipkart routes and third-party review provider documentation, credentials and pricing. The project still lacks a permitted, credentialed, verified live review feed. The current fixture and authorized CSV paths remain available. [Full source, methods and provider assessment](RESEARCH.md)

### Regression checks

| Check | Observed outcome |
| --- | --- |
| `npm run test:engine` | 9/9 passed |
| `npm run test:consistency` | Passed |
| `node --import tsx scripts/verifyTestCases.mjs` | 10/10 passed |
| `npx --no-install tsc --noEmit` | Passed |
| `REVIEWTRUST_TEST_MONGO_URI=mongodb://127.0.0.1:27027 python -m unittest discover -s backend/tests -v` | 13/13 passed against real MongoDB, including the pinned baseline regressions and active Amazon integration. |
| `npm run build` | Next.js production compilation, type check and page generation passed. |
| `REVIEWTRUST_TEST_ORIGIN=http://127.0.0.1:3001 node scripts/testLiveServer.mjs` | Seven routes, evaluation API, proxy and private history rejection passed. |
| Headless Chrome production smoke | Passed manual, CSV and both marketplace fixture flows, report downloads, history isolation, reload, demo analytics, the Amazon/Ott study switch, cross-domain and hybrid tables, and a 375 px layout. |
| Browser-downloaded PDF | Extracted text confirmed Logistic Regression, the Hollenbeck corpus and the recruitment-linked model label. |

### Files changed in the research phase

- Training, deployment and provenance. `backend/train_amazon.py`, `backend/main.py`, `backend/pipeline.py`, `backend/reports.py`
- UI and API types. `app/evaluation/page.tsx`, `app/dashboard/page.tsx`, `app/review/[id]/page.tsx`, `lib/api.ts`, `types/analysis.ts`
- Tests. `backend/tests/test_api.py`, `backend/tests/test_research.py`
- Research and reproduction. `README.md`, `docs/RESEARCH.md`, `docs/AMAZON_EVALUATION_RESULTS.json`, `docs/IMPLEMENTATION_STATUS.md`

**Acceptance** The academic research demonstration and reproducibility checks pass. Production fraud claims and live marketplace intake remain unvalidated.

## Screening correction and release preparation

### Research results

- Preserved the original Amazon and Ott archives, fitted artifacts and published evaluation JSON. The historical Amazon confusion matrix at cutoff 70 is still `[[320, 2], [295, 0]]`.
- On the locked Amazon validation partition, the original fusion showed one true positive and no false positives. Of 263 recruitment-linked validation reviews, 223 had zero observed heuristic points. The original formula caps such reviews at 65.
- Selected ML only at 49 using validation F1 with the precision of ML at 50 as the floor. Validation precision was 54.62%, recall 71.86%, F1 62.07% and AP 57.35%. The learned fusion had higher point estimates, and its paired AP improvement interval included zero. The prior Amazon holdout was excluded from fitting and selection.
- On 1,361 untouched external Prolific smartphone reviews, the frozen rule measured 48.90% precision, 58.15% recall, 53.13% F1 and 48.96% AP. The instructed-writing task and the matched Amazon reviewer-proxy task have different targets. No independent marketplace verification set was available. [Complete study and trade-off](RESEARCH.md#screening-correction-and-release-decision)

### Files changed in this phase

| Area | Files |
| --- | --- |
| Selection and external check | `backend/train_screening.py`, `backend/evaluate_screening_external.py`, `docs/SCREENING_EVALUATION_RESULTS.json` |
| Screening, evidence and reporting | `backend/screening.py`, `backend/pipeline.py`, `backend/main.py`, `backend/heuristics.py`, `backend/reports.py` |
| Interface and data contract | `app/page.tsx`, `app/analyze/page.tsx`, `app/dashboard/page.tsx`, `app/review/[id]/page.tsx`, `app/history/page.tsx`, `app/evaluation/page.tsx`, `lib/api.ts`, `lib/screening.ts`, `types/analysis.ts` |
| Tests and release documentation | `backend/tests/test_api.py`, `backend/tests/test_research.py`, `backend/tests/test_screening.py`, `.gitignore`, `README.md`, `docs/RESEARCH.md`, `docs/IMPLEMENTATION_STATUS.md` |

### Release checklist

- [x] Verify the preserved Amazon and Ott artifacts by SHA-256 and match their evaluation JSON against the baseline files with `cmp`.
- [x] Reconstruct the locked Amazon train and validation membership. Keep the inspected holdout out of fitting and selection.
- [x] Record the fixed external transfer results, provenance, SHA-256 and limited label scope.
- [x] Repeat the documented `backend.train_screening` and `backend.evaluate_screening_external` commands. `cmp docs/SCREENING_EVALUATION_RESULTS.json backend/artifacts/screening-reproduced.json` passed byte for byte.
- [x] Check the exact 49 cutoff, unrounded decisions, missing-evidence display, experimental indicators and historical report exports. All 16 backend tests passed with `REVIEWTRUST_TEST_MONGO_URI=mongodb://127.0.0.1:27027 python -m unittest discover -s backend/tests -v`.
- [x] Run `npm run test:engine` (9/9), `npm run test:consistency`, `node --import tsx scripts/verifyTestCases.mjs` (10/10), and `npx --no-install tsc --noEmit`. All passed.
- [x] Audit the 40 Git index paths, 28 unignored new paths and 40 historical blobs reachable at verification. The audit found no excluded paths and no matches for the checked AWS, GitHub, OpenAI, Slack, MongoDB credential, private key or literal bearer-token patterns. Confirmed the raw research corpora, trained artifacts, snapshots, environment files and generated dependencies are ignored. `data/demoReviews.json` is the bundled synthetic demo and the only bundled review corpus.
- [x] Run `npm run build` from a clean source copy, then `REVIEWTRUST_TEST_ORIGIN=http://127.0.0.1:3002 node scripts/testLiveServer.mjs`. Build, type checking, route smoke checks, API proxy and private-history rejection passed.
- [x] Run desktop and 375 px Chrome checks against the production build. Manual and CSV analysis, both fixture and authorized marketplace intake flows, genuine legacy result replay, history isolation, explanations, CSV/PDF downloads, the frozen transfer table, cutoff comparison and baseline switching passed. PDF text extraction confirmed the experimental labels, cutoff and unavailable evidence.
- [ ] Establish independent verification against paid marketplace reviews before making field-accuracy or product-reliability claims.
- [ ] Obtain authorized, verified live Amazon or Flipkart review access before offering automatic marketplace retrieval. Curated fixtures and authorized CSVs remain the supported paths.

**Release status** Academic demonstration checks passed. Independent marketplace validation and live retrieval remain open.

## Apify URL analysis

### Provider validation

- Authenticated the local Apify token without printing it. Both Store actors were accessible for metadata. Apify's schema endpoint accepted a 20-review Amazon India input on build `1.1.9` and a 20-review Flipkart input on build `1.3.14`, with HTTP 200 and `valid: true` for both. This validation executes no Actor.
- Reviewed the actors' documented inputs, outputs and pricing and assessed alternative providers. The public Amazon actor is configured with a pinned build and direct requests, pending authorized use. The public Flipkart actor reads a route restricted by Flipkart. The Flipkart adapter requires a licensed feed through a private Apify task. The local configuration had an Apify token and no market authorization or licensed task IDs. [Provider assessment](RESEARCH.md#apify-marketplace-integration)

### Implementation

- Added URL normalization, a restricted server-side Apify client, a submit/status API, MongoDB job progress, per-run spending limits, atomic daily budget reservations and optional owner-scoped reuse. The new job runs the released Amazon Logistic Regression model at 49 and saves results only after successful review normalization and inference. The existing fixture, authorized CSV, manual, history and report paths remain usable.
- Made automatic retrieval the default Product URL mode. The desktop and mobile UI show provider progress, usable review count, retrieval time, source link and listing metadata when available. CSV and PDF exports record live retrieval provenance. Live failures surface the provider error and never invoke the offline input paths.
- Backend files `backend/apify_reviews.py`, `backend/acquisition_jobs.py`, `backend/intake.py`, `backend/main.py`, `backend/reports.py`, `backend/requirements.txt` and `backend/tests/test_live_marketplace.py`. Frontend files `app/analyze/page.tsx`, `app/dashboard/page.tsx`, `context/AnalysisContext.tsx`, `lib/api.ts` and `types/analysis.ts`. Documentation `README.md`, `docs/RESEARCH.md` and this log.

### Verification

| Check | Outcome |
| --- | --- |
| `REVIEWTRUST_TEST_MONGO_URI=mongodb://127.0.0.1:27027 python -m unittest discover -s backend/tests -v` | 23 passed on real localhost MongoDB 4.4.29. New tests use mock Apify HTTP responses and the existing fitted model. They cover both marketplace routes, cost/row caps, concurrent reservations, input and metadata validation, privacy, cache reuse, no-results, failures, timeout, reports and history. |
| `npm run test:engine`, `npm run test:consistency`, `node --import tsx scripts/verifyTestCases.mjs` | 9/9 engine tests, all consistency assertions and all 10 controlled data cases passed. |
| `npx --no-install tsc --noEmit` and `npm run build` | Typecheck and clean build from `npm ci` in a temporary source copy passed. |
| `REVIEWTRUST_TEST_ORIGIN=http://127.0.0.1:3003 node scripts/testLiveServer.mjs` | All 7 frontend routes, API health, evaluation and protected history passed on the production frontend. |
| Desktop and 375 px Chrome against the production frontend | Both URL-to-dashboard routes passed with mocked Apify HTTP responses, real screening and MongoDB. Each mocked run delivered 4 rows and screened 2 after validation and deduplication. Verified progress, listing and source details, cutoff 49, review detail, reload, and no-results handling without fallback. Desktop also passed both report downloads, manual and standalone CSV intake, both marketplace snapshot and attached CSV paths, private history and evaluation switching. |
| Backend started with the local `.env` and no authorized source configured | Two URL inputs per marketplace returned the authorized-source error, HTTP 503, before any outbound provider call. History remained empty. |
| Release file audit | `git diff --check` passed. The exact local Apify token was absent from audited Git candidate files and browser bundles. Environment files, raw research inputs, fitted artifacts, snapshots and generated dependencies remain ignored. Both saved model SHA-256 digests and the reproduced screening results matched the existing artifacts. |

**Live acceptance remains open.** Paid runs launched 0. Real reviews retrieved 0 on Amazon India and 0 on Flipkart. Apify charges incurred by these checks US$0.00. The outstanding acceptance test is a 20-review-capped real provider run across unrelated products on each marketplace, with its saved review count and charge checked against Apify Console. Amazon India needs confirmed authorization and a functioning Actor or a licensed replacement. Flipkart needs a permitted review feed deployed as an Apify task.

### Alternative provider investigation

- On 28 November 2026, authenticated Apify metadata checks returned HTTP 200 for W3 Amazon India and Smart Albatross Flipkart. The builds were `0.1.16` and `1.0.3`, respectively. Both listings were available without a maintenance label. DataBlue Amazon and Flipkart review endpoints responded with HTTP 401 and Scrappa Flipkart with HTTP 402 when probed without a product or credential.
- The local configuration contains a working Apify token and no licensed source task IDs, DataBlue key, or Scrappa key. The public terms examined did not establish the necessary permission to collect and reuse reviews for the specific workflow. Scrappa's published application-use grant covers lawfully obtained data and leaves upstream rights separate. [Provider contracts, pricing, and exact access routes](RESEARCH.md#alternative-live-review-providers)
- No product retrievals were started. No provider run IDs issued, zero real review rows collected, and zero charges incurred. Real text, rating and product matching and the live Chrome flow remain unverified. The two documentation files were updated. No application or model changes were made.

## Account authentication and private history

FastAPI owns password registration and login, optional Google OIDC, opaque server-issued sessions, and authorization. Next.js uses its existing same-origin API rewrite. MongoDB enforces unique account email and Google subject, stores Argon2id password hashes and hashed session tokens, and expires session, OAuth and request-limit records. Unsafe API calls validate the exact configured browser origin. Login rotates the current session, logout revokes it, and request-time expiry checks are independent of TTL cleanup. HTTPS uses a Secure host-prefixed cookie. Password registration validates address syntax and uses the address as a sign-in identifier. Email confirmation and recovery mail are outside this milestone.

All new analysis documents and marketplace jobs use the authenticated account ID. Search, marketplace and UTC date filters, report reopening and downloads, individual deletion, cross-page selection, bulk deletion and confirmed Clear All History are available. MongoDB deletion removes the analysis document and embedded review data. In-flight jobs can create a result after an account clears completed history. A completed job can only be reopened while its saved result is present. Earlier anonymous history is preserved in MongoDB and can move only through the signed-in profile's explicit token-possession claim. Interrupted transfers can be retried by the same claiming account.

| Check | Actual outcome |
| --- | --- |
| `REVIEWTRUST_TEST_MONGO_URI=mongodb://127.0.0.1:27027 python -m unittest discover -s backend/tests -v` | 28 passed against loopback MongoDB. Covered account isolation, forged and expired sessions, Origin enforcement, throttling, legacy claims, all delete scopes, Google callback and existing research and acquisition regressions. The Google test uses a locally signed ID token and mocked Google transport. |
| `npm run test:engine`, `npm run test:consistency`, `node --import tsx scripts/verifyTestCases.mjs` | 9/9 engine tests, all consistency assertions, and 10/10 controlled data cases passed. |
| `npx --no-install tsc --noEmit`, `npm run build` | Passed. Production build ran from an isolated source copy with the existing locked dependencies. |
| `REVIEWTRUST_TEST_ORIGIN=http://127.0.0.1:3005 node scripts/testLiveServer.mjs` | All ten application routes, the session and evaluation API reads, and the anonymous history denial passed through the Next.js rewrite. |
| Desktop and 375 px Chrome | Two separately registered accounts remained isolated for read, PDF, and deletion. Verified persistent HttpOnly cookie, mobile logout and login, account profile, history search, marketplace filter, reopen, both report downloads, cancel and confirm, individual delete, bulk delete and clear all. Existing manual, CSV, marketplace snapshot and authorized attachment workflows passed. Both automatic marketplace paths passed with mocked Apify transport, real inference, and real MongoDB. |
| Dependency and artifact checks | `pip check` and `git diff --check` passed. Both fitted model digests match the prior milestone, and the existing reproduced screening results match the saved research JSON. |

**Files changed.** Backend `backend/auth.py`, `backend/google_login.py`, `backend/main.py`, `backend/requirements.txt` and the account, API, research and marketplace tests under `backend/tests/`. Frontend `app/layout.tsx`, the history, login, registration and profile pages, `components/AccountForm.tsx`, `components/ConfirmDialog.tsx`, `components/Navbar.tsx`, `context/AccountContext.tsx`, `context/AnalysisContext.tsx`, `lib/api.ts` and `lib/auth.ts`. Configuration and documentation `.env.example`, `.gitignore`, `AGENTS.md`, `README.md`, this log and `scripts/testLiveServer.mjs`.

**Remaining marketplace verification.** Live marketplace reviews remain blocked on source authorization from the prior milestone. [Local setup and configuration](../README.md#configuration) · [Google setup](../README.md#optional-google-sign-in)

### Live Google browser verification

On 28 November 2026, the registered Google Web client ran through ReviewTrust at `http://127.0.0.1:3000` and FastAPI at `127.0.0.1:8000`. MongoDB responded to a ping at `127.0.0.1:27027`. The frontend was built from an isolated source copy without the secret-bearing environment file. FastAPI loaded credentials from the repository-root `.env` with access logging disabled. The authorized callback `http://127.0.0.1:3000/api/reviewtrust/auth/google/callback` and PKCE matched the live authorization request. Google redirected to account sign-in.

The first interactive Chrome sign-in returned to the real callback and redirected to the profile with HTTP 303. A new MongoDB account with a Google subject and no stored password was created. The seven-day HttpOnly SameSite=Lax cookie mapped to a persisted session. The same account authenticated on repeated session requests and opened private history. Sign-out returned HTTP 204 and deleted the server-side session. History then correctly returned HTTP 401.

The second interactive Chrome sign-in returned HTTP 303 to the profile, reused the same Google-linked MongoDB account and issued a new persisted session. A following session request authenticated that same account. Both sign-ins used live Google OAuth.

The regression suite passed all 28 backend tests against disposable databases on the local MongoDB instance. The clean production build and all ten production route smoke checks passed. The fitted model and research-result checksums match the previous milestone. Exact Google credential strings were absent from the checked Git candidate paths and reachable objects, frontend JavaScript bundles, and local service and end-to-end verification logs. The repository-root `.env` is ignored.

**Acceptance** Live Google sign-in, account creation and reuse, session persistence, private history and logout are verified. This verification changed only this status document.

### Controlled Apify execution diagnostic

On 29 November 2026, the running frontend proxy returned HTTP 200 for API health and evaluation. MongoDB and the fitted model were ready. The active policy was Amazon Logistic Regression, ML-only cutoff 49. Through the real FastAPI application and a disposable MongoDB database, signed-in requests for Amazon India ASIN `B0HFWYS1SZ` and Flipkart PID `MOBHPP59BYSJ98M8` both returned HTTP 503 requiring an authorized review source. The requests wrote zero job, budget or analysis documents. The probe database was removed afterward.

`choose_provider` rejects a marketplace absent from `APIFY_AUTHORIZED_MARKETPLACES` before job creation, spend reservation, or any Apify request. The local environment has the token and neither marketplace authorization nor a licensed task ID. A local plan check using an in-memory hypothetical configuration confirmed that an eligible Amazon request would use the pinned `codingfrontend/amazon-reviews-scraper` build `1.1.9` with five reviews and a US$0.10 cap. Flipkart still requires `APIFY_FLIPKART_TASK_ID` after its authorization flag is set. The plan check did not change the deployment configuration or run an Actor.

Authenticated Apify Actor metadata returned HTTP 200 for both Amazon and both Flipkart candidates. The corresponding account task listing returned HTTP 200 with zero tasks. The pinned Amazon Actor's published listing showed maintenance, and the metadata reported zero successful public executions in the previous 30 days. This is availability information from Apify. No Actor start response was observed. Amazon's robots file returned HTTP 200. Its public Conditions of Use link redirected to the help page, which returned HTTP 403. The verified public resources supplied no approved review collection and reuse route. Flipkart's robots instructions disallow the public review-list path used by the candidate scraper, and its terms restrict automated extraction. [Pinned Amazon Actor](https://apify.com/codingfrontend/amazon-reviews-scraper) · [Amazon India Conditions of Use](https://www.amazon.in/conditionsofuse) · [Flipkart robots rules](https://www.flipkart.com/robots.txt) · [Flipkart terms](https://www.flipkart.com/pages/terms)

After a source is approved for collection and ReviewTrust's storage, analysis and reporting, configure its marketplace in `APIFY_AUTHORIZED_MARKETPLACES`, `APIFY_REVIEW_LIMIT=5`, `APIFY_MAX_RUN_USD=0.10`, and `APIFY_DAILY_BUDGET_USD=0.10` in the backend environment for one capped pilot. Use the approved Apify task's ID in `APIFY_AMAZON_TASK_ID` for a licensed Amazon replacement or `APIFY_FLIPKART_TASK_ID` for Flipkart. The task must satisfy the existing input and output contract. Restart FastAPI after configuration. [Licensed task contract](../README.md#input-formats-and-marketplace-access) · [Apify run spending limit](https://docs.apify.com/api/v2/actors-runs-post)

**Live acceptance remains open.** Actor launches 0, provider run IDs none, real review rows 0, billing charges incurred US$0.00. The signed-in URL diagnostic verified the authorization gate. Real URL-to-analysis acceptance still requires an authorized source response with customer review text. Application code, authentication, scoring and model files were preserved.

### Historical Amazon.com URL demonstration

On 29 November 2026, implemented an authenticated, local Amazon.com product URL lookup against the pinned Hollenbeck research release. The archive has 381,734 records and 3,389 ASINs. Fingerprint verification, exact marketplace and ASIN matching, a 50-review cap, review ID deduplication and date filtering precede real inference. The archive path makes no HTTP requests to the marketplace or Apify. An archive miss returns HTTP 404. The live, authorized CSV and snapshot sources remain explicitly available. Only aggregate results and provenance are saved and exported because the archive has no separate grant to redistribute review bodies.

| ASIN | Usable archived records | Reviews analyzed | Review posting dates | Experimental trust score | Flagged at 49 |
| --- | ---: | ---: | --- | ---: | ---: |
| `B01LSUQSB0` | 2,251 | 50 | 2020-11-10 to 2020-11-18 | 53.37/100 | 22 |
| `B076F5P28T` | 2,095 | 50 | 2020-11-13 to 2020-11-28 | 56.26/100 | 16 |

The selected rows may overlap model training. The table documents successful product lookup and inference, with no claim of independent evaluation. Coverage is Amazon.com. The research release is dated March 2026 and identifies the initial collection as 2019–2020 with the last main scrape on June 15, 2020. The sample posting dates describe the records actually analyzed. [Archive and Flipkart dataset assessment](RESEARCH.md#product-lookup-in-the-historical-research-archive)

Backend tests passed 31/31 against the real ZIP, fitted models, and localhost MongoDB. Type check, production build, prototype engine tests (9/9), controlled cases (10/10), consistency assertions, and all ten production route smoke checks passed. Desktop and mobile Chrome returned HTTP 201 for both real archive URLs, displayed provenance and posting dates, persisted results under the signed-in account, and reopened them from history. Desktop PDF/CSV export checks passed. The mobile archive miss stayed on the form and made no external request. Chrome also confirmed that pasting Amazon India or Flipkart links still selects the live source when the operator has not selected a source explicitly. Fitted models and prior research results were preserved.

Changed `backend/amazon_archive.py`, `backend/main.py`, `backend/reports.py`, `backend/tests/test_amazon_archive.py`, `app/analyze/page.tsx`, `app/dashboard/page.tsx`, `lib/api.ts`, `types/analysis.ts`, `README.md`, `docs/RESEARCH.md` and this status file. Live Amazon India and Flipkart retrieval remain separate. The published self-service API paths assessed did not supply an authorized review-body feed for the required marketplace and scope.

## Private product comparison

On 29 November 2026, added `/compare` with two independent URL or saved-analysis inputs. Automatic URLs use the existing historical Amazon or authorized marketplace pipeline. Configured snapshots can be selected explicitly. The saved picker loads account-owned aggregate projections in pages, with optional pre-selected analyses from history or the dashboard. Changing saved selections makes no request. Reports and dashboard links recheck account ownership in FastAPI. No comparison document or copy of the underlying reviews is persisted.

The comparison shows experimental scores, ratings, review and flag counts, sentiment, topics where available, pattern counts, analysis and source provenance, and relevant sample coverage. Historical Amazon topics remain unavailable under the aggregate-only release policy. Comparison warnings cover differing model identifiers, scoring rules, source types and substantial differences in coverage. A numeric flagged-share difference is shown only when comparability checks pass. A flagged review remains a screening result and product quality requires separate evidence.

The first Chrome run saved both analyses but exceeded Next.js's 30-second proxy timeout before the browser received them. The proxy now allows 120 seconds for the existing API rewrite so the page can receive both archive results.

| Check | Actual outcome |
| --- | --- |
| `REVIEWTRUST_TEST_MONGO_URI=mongodb://127.0.0.1:27028 python -m unittest discover -s backend/tests -v` | 35 tests passed against loopback MongoDB and the real pinned ZIP and model. The new regression checks create both historical analyses, confirm aggregate-only output, exercise both report formats, reject anonymous and cross-account access, validate compatibility warnings, and confirm zero provider jobs or budget reservations. Existing account, signed Google callback, history/deletion and authorized marketplace transport regressions passed. |
| `npm run test:engine`, `npm run test:consistency`, `node --import tsx scripts/verifyTestCases.mjs` | 9/9 engine tests, all consistency assertions and 10/10 controlled cases passed. |
| `npm ci`, `tsc --noEmit`, `npm run build`, `node scripts/testLiveServer.mjs` | Clean dependency install and production type checks and build passed. All 11 smoke routes passed, including `/compare`, along with the proxy, trained evaluation and anonymous access checks. |
| `node scripts/testComparisonBrowser.mjs` | Headless Chrome passed at 1440 × 900 and at a 375 × 812 mobile viewport. Both historical URLs returned HTTP 201 per viewport. The tests covered responsive layouts, PDF and CSV downloads, dashboard links, saved selection, and account isolation. Desktop also exercised unsupported and duplicate URLs, a missing archive result that left the other side available, and an archive-to-Flipkart comparison using an explicitly uploaded CSV fixture. Saved choices sent zero requests after the catalog loaded. Neither browser workflow made a live or external request. MongoDB recorded zero acquisition jobs or spend reservations. |
| Artifact and Git checks | Both model SHA-256 digests and the reproduced screening JSON match their saved baselines. `pip check` passed. The Git candidate paths contain no local environment, corpora, fitted models, snapshots or generated dependencies. |

| Historical ASIN | Reviews | Experimental trust score | Original sample rating | Experimental adjusted rating | Flagged |
| --- | ---: | ---: | ---: | ---: | ---: |
| `B01LSUQSB0` | 50 | 53.37/100 | 2.52/5 | 2.04/5 | 22 (44%) |
| `B076F5P28T` | 50 | 56.26/100 | 2.02/5 | 1.82/5 | 16 (32%) |

Live Amazon India and Flipkart comparison still depends on an authorized review-body source. This verification used the Amazon.com research archive and the existing authorized CSV path.

## Gemini review and comparison summaries

On 29 November 2026, added account-owned AI summaries to the dashboard and comparison page. FastAPI calls Gemini on explicit generation, validates its structured selection of supplied evidence, and caches the result in MongoDB. Review excerpts must match the evidence verbatim and use an eligible reference. Comparison inputs and outputs are constrained to saved aggregates and purchasing considerations. Reports read the cache. Deletion removes both the single summary and any pair that depended on the analysis.

Gemini 3.1 Flash-Lite returned HTTP 200 from the authenticated model endpoint and advertised `generateContent`. The dashboard test submitted bounded excerpts from the bundled synthetic demo. The comparison sent aggregate observations from the demo and a constructed manual test. At that release, historical archives and marketplace sources were ineligible for external generation. Standard manual and CSV inputs use aggregates unless excerpt processing has been explicitly enabled and authorized. [Model documentation](https://ai.google.dev/gemini-api/docs/models/gemini-3.1-flash-lite) · [Gemini terms](https://ai.google.dev/gemini-api/terms)

| Live Gemini check | Input tokens | Output tokens | Outcome |
| --- | ---: | ---: | --- |
| Standalone structured review with two purpose-written test excerpts | 313 | 252 | Validated references and structure. |
| Dashboard generation through Chrome | 1,414 | 437 | HTTP 200, saved and exported. |
| Comparison generation through Chrome | 217 | 53 | HTTP 200, saved and exported. |

The successful calls reported 2,686 tokens in total. At standard paid list rates of US$0.25 per million text input tokens and US$1.50 per million output tokens, that is approximately US$0.00160. The actual project billing tier and charges were not verified. An earlier diagnostic comparison hit the initial 25-second read timeout and produced no usage metadata. The application now uses a 40-second read timeout. [Gemini pricing](https://ai.google.dev/gemini-api/docs/pricing)

| Check | Actual outcome |
| --- | --- |
| `REVIEWTRUST_TEST_MONGO_URI=mongodb://127.0.0.1:27028 python -m unittest discover -s backend/tests -v` | 39 passed with the pinned models, corpus and isolated MongoDB. Covered account ownership, origin and consent, schema validation, ungrounded quote rejection, cache reuse, reversed comparisons, report exports and deletion. |
| `npm run test:engine`, `npm run test:consistency`, `node --import tsx scripts/verifyTestCases.mjs` | 9/9 engine tests, consistency assertions, and 10/10 controlled cases passed. |
| `tsc --noEmit`, `npm run build`, and `node scripts/testLiveServer.mjs` | TypeScript checks and production build passed. All 11 route smoke checks, proxy health, evaluation, session and anonymous access checks passed. |
| `node scripts/testAISummaryBrowser.mjs` | Chrome passed at 1440 × 900 and 375 × 812. Verified live dashboard and comparison generation, PDF and CSV contents, mobile cache reuse with zero generation requests, historical ineligibility, and removal of both cached summaries when deleting one analysis. |
| `node scripts/testComparisonBrowser.mjs` | The historical URL pair, saved comparison, account isolation, and existing reports passed on both viewports. The comparison workflow made no external calls when its AI panel was left unopened. |
| Artifact and key audit | The two fitted model SHA-256 digests and reproduced screening JSON matched the existing baselines. The Gemini key had zero literal matches in Git candidate files and the 28 production JS bundles. |

## Multilingual review screening

Added review-level language routing, offline translation, explicit optional Gemini fallback for authorized standalone input, and assessed-only metrics. The dashboard and comparison show language and coverage. Individual review pages show original and translated text, or explain why a review is unassessed. New PDF and CSV exports carry language and translation provenance. Historical review content stays local and archive exports report aggregate coverage.

The local runtime is the pinned IndicTrans2 Indic-to-English 200M CTranslate2 port at `524aade4f724dccbc6cd5ffb5e3c5c832a2baee4`, with a two-thread CPU INT8 configuration. All six checkpoint hashes passed. The classifier artifact and cutoff 49 were preserved. The shared purpose-written fixture routed 16/16 records, assessed three English reviews directly, translated 12, and left one unassessed. Eleven translated cases agreed with paired English decisions. The Telugu case crossed the cutoff. A cold batch took 30.385 seconds and a cached rerun took 0.058 seconds with about 1,170 MiB peak process RSS. The actual configured Gemini model translated one authorized Hinglish fixture after 5.61 seconds with the local model intentionally unavailable. Without consent the same input was unassessed. [Research method and outputs](RESEARCH.md#functional-multilingual-screening)

The offline worker retains completed microbatches at its deadline. An initial full-suite cold run under concurrent browser testing reached the original 35-second cap and returned eight completed translations. The current local cap is 55 seconds. Standalone translation to Gemini remains disabled by default and requires per-batch consent. Translation fallback regression tests assert no provider invocation on archive, live marketplace, or URL-associated input even when the external provider is configured.

| Check | Actual outcome |
| --- | --- |
| `REVIEWTRUST_TEST_INDIC=1 REVIEWTRUST_TEST_MONGO_URI=mongodb://127.0.0.1:27028 python -m unittest discover -s backend/tests -v` | 44 tests passed in 158.515 seconds with the final 55-second local deadline and pinned model. |
| `npm run test:engine`, `npm run test:consistency`, `node --import tsx scripts/verifyTestCases.mjs` | 9/9 engine cases, all consistency assertions, and 10/10 controlled cases passed. |
| `tsc --noEmit`, `npm run build`, `node scripts/testLiveServer.mjs` | TypeScript and production build passed. All 11 route smoke checks and the FastAPI proxy, session and evaluation checks passed. |
| `node scripts/testMultilingualBrowser.mjs` | Real Chrome at 1440 × 900 and 375 × 812 passed CSV intake, coverage, original/English display, unassessed review display, private history, comparison, and PDF/CSV provenance. The final cold CSV submission took 37.79 seconds. Gemini generated an aggregate-only summary for the assessed subset with 295 input and 77 output tokens. Mobile reopened the cached summary and review records without submitting a new analysis or summary. |
| `node scripts/testComparisonBrowser.mjs` | Both Chrome viewports passed the historical comparison, history reuse, account isolation and report downloads. `B01LSUQSB0` produced 48/50 assessed and 22 flagged, with experimental trust 52.93/100. `B076F5P28T` produced 50/50 assessed and 16 flagged, with experimental trust 56.26/100. |
| Artifact and cache checks | Both screening model SHA-256 digests and the reproduced research JSON match their baselines. `pip check` and `git diff --check` passed. The six offline model files are installed in the ignored artifacts directory. The Gemini key had zero matches in Git candidates or the 29 production JavaScript bundles. |

## Final-year-v2 release checkpoint

The default landing page now starts with a product URL and carries it through authentication to Analyze. The release removes repeated prototype sections, gives analysis metrics higher priority than optional panels on the dashboard, improves focus visibility and touch control sizing, and keeps all scientific disclosures. FastAPI exposes real owner-scoped archive lookup, language detection, translation, inference and save stages. Apify job progress and Gemini loading states retain their separate stage labels.

The release moves the frontend to Next.js 16.4.6 and React 19.3.1 and updates audited Python dependencies. It adds content, framing, referrer and MIME headers to the frontend. The current CSP allows inline scripts and styles for Next.js hydration and dynamic styling. Browser and backend tests cover Argon2id authentication, HTTP-only session cookies, Google OAuth state and PKCE, Origin enforcement on mutations, account ownership, bulk and individual deletion, and refusal of unauthorized marketplace resolution. Formula-like CSV values remain literal even after prefix control characters. The same-origin rewrite keeps provider credentials and MongoDB on the server. Local work is limited to three analysis slots per API process, one offline translation slot, bounded file and text sizes, and per-account and peer request budgets.

| Check | Actual outcome |
| --- | --- |
| `npm audit` and `pip-audit` | Initial npm scan found 4 vulnerable dependencies including a critical finding. The scan of the pinned Python inputs found 118 advisories in 10 packages. Final full npm lock and 75-package Python lock scans returned zero known findings. |
| `python -m unittest discover -s backend/tests -v` with `REVIEWTRUST_TEST_INDIC=1` | 45 tests passed in 182.028 seconds against the isolated MongoDB, including real offline translation. The runtime used the final FastAPI and PyMongo versions. |
| `npm ci`, TypeScript, production build, route smoke | Passed. The standalone build served all 11 routes and the FastAPI rewrite. Engine 9/9, 10 controlled cases and all consistency assertions passed. |
| `auditReleaseBrowser.mjs` and `testReleaseControlsBrowser.mjs` | All routes checked in Chrome at 1440 × 900 and 375 × 812 with no viewport overflow or page errors. URL handoff through registration, password login and logout, date and marketplace filters, PDF and CSV downloads, cancellation and all three deletion controls passed. The configured Google OAuth start produced the expected callback and S256 PKCE challenge. The automated callback test used the existing mocked signed-token exchange. |
| `testMultilingualBrowser.mjs` and `testComparisonBrowser.mjs` | Both viewports passed translated and original review views, real translation stage, protected history, analysis comparison and exports. The release's cold multilingual browser request took 44.398 seconds. Real Gemini aggregate summaries returned HTTP 200. The historical pair returned 48 and 50 assessed reviews. The history workflow made zero provider requests. |
| `testAISummaryBrowser.mjs` | Live dashboard and pair generation, mobile cache reuse, PDF and CSV, archive restriction, and deletion passed. Earlier attempts received Gemini 504 timeouts. The final run displayed the timeout message and passed after one explicit retry. Successful final calls reported 1,850 dashboard tokens and 270 comparison tokens. |
| Asset checks | Both fitted model hashes, reproduced screening JSON, Amazon archive file hash, and all six offline translation model hashes matched. No training was run for the checkpoint. |
| Git and credential audit | No corpora, fitted models, credentials, or generated dependencies were staged. A configured-value scan covered the candidate tree, original prototype, 32 production JavaScript bundles and 9 release logs. It found no matches. |
| Container build and smoke | Both digest-pinned frontend and API images built and passed the 11-route smoke check with an isolated loopback test MongoDB. The bundled MongoDB 8.0 probe exited 132 on this Pentium N3540 without AVX. Full Compose startup with the bundled database requires an AVX-capable host. |

FastAPI RSS measured about 191 MiB at rest before the first translation and about 932–945 MiB after loading and using the local model, from observed samples of the same worker. The earlier fixture measured approximately 1,170 MiB peak RSS. The difference reflects the lazily loaded quantized translator, vocabulary, and its native runtime. One long-running API worker avoids a separate copy per process. Docker reserves 3 GiB for the API as deployment headroom and keeps database memory separate. The tests on this machine used an isolated loopback MongoDB 4.4.29 instance. The public deployment requires a supported MongoDB, HTTPS, and confirmation of the deployment team's data access policy.

Live Amazon India and Flipkart acquisition still needs an authorized provider source. The archive workflow and synthetic adapter regression tests are separately identified throughout the release documentation.

## EnrichedNow marketplace retrieval

On 29 November 2026, the configured key returned HTTP 200 for `GET /v1/usage`, `GET /v1/scrapers/amazon.reviews`, and `GET /v1/scrapers/flipkart.product`. Both scraper catalogs reported a public v1 scraper billed per request. The usage ledger showed 1,000 allowance units, 0 consumed units, and metered billing.

| Marketplace | Verified API contract | Live extraction | Run ID / provider status | Customer reviews / units consumed |
| --- | --- | --- | --- | --- |
| Amazon India | `amazon.reviews` accepts an ASIN, marketplace `in`, and `max_results`. The verified price was 5 units. | No submission. The retail Conditions of Use returned HTTP 403 and applicable permission for this use was not established. | None / not submitted | 0 / 0 |
| Flipkart | `flipkart.product` accepts a canonical product URL and returns one listing record with a nested sample of reviews visible on its page. The verified price was 1 unit. | No submission. Flipkart's retail terms restrict automated extraction, and no applicable license or authorization was available. | None / not submitted | 0 / 0 |

The 6-unit total is the published cost for one billable run per marketplace at the verified rates. Account usage stayed at 0 units. EnrichedNow's terms and acceptable-use policy place source permissions with the customer and grant no new rights to marketplace content. An applicable published license or written authorization covering automated collection, local analysis, private storage, and aggregate reporting would establish the basis for enabling that marketplace. The application allowlist enforces this independently of API-key authentication. HTTP 403 above came from the Amazon India terms page. Neither scraper returned an extraction error because no run was submitted. [Provider terms](https://enrichednow.com/terms/) · [Acceptable use](https://enrichednow.com/acceptable-use/) · [Amazon India retail terms](https://www.amazon.in/conditionsofuse) · [Flipkart retail terms](https://www.flipkart.com/pages/terms)

The same owner-scoped URL job supports EnrichedNow and Apify. EnrichedNow checks version and price before submission, reserves units in MongoDB, uses a stable idempotency key for a timed-out start, bounds polling and result size, and validates the marketplace, identifier, individual rating and review text before screening. Pending, partial and failed statuses never trigger a substitute source. Saved analyses show the retrieval timestamp and sample scope, plus listing totals when available. Marketplace bodies and translations remain local and EnrichedNow exports contain aggregates. Both model artifacts and cutoff 49 are unchanged. [Deployment and pilot configuration](../README.md#enrichednow) · [Provider run API](https://docs.enrichednow.com/running-a-scraper/)

| Verification | Result |
| --- | --- |
| `REVIEWTRUST_TEST_MONGO_URI=… REVIEWTRUST_TEST_INDIC=1 python -m unittest discover -s backend/tests -v` | 50 passed, including all 5 new EnrichedNow tests, on isolated MongoDB 4.4.29 and the release Python 3.12.16 environment. The provider tests simulated network responses and exercised the fitted classifier, account isolation, comparison, exports, unit reservations and timeout idempotency. Local IndicTrans2 regression passed. |
| `npm run typecheck` and `npm run build` | Passed with Next.js 16.4.6. The standalone production server booted with the local FastAPI rewrite. |
| `npm run test:engine`, `npm run test:consistency`, `node --import tsx scripts/verifyTestCases.mjs` | 9/9 engine cases, all consistency assertions, and 10/10 controlled cases passed. |
| `node scripts/testLiveServer.mjs` | All 11 application routes, model and database health, evaluation, anonymous session and private history checks passed. |
| Chrome 158, desktop 1440 px and mobile 375 px | Both signed-in marketplace URL requests gave the expected authorization HTTP 503 and kept the URL in the form. The isolated browser database recorded zero live jobs or budget entries. The real historical Amazon.com comparison and saved-history comparison passed on both viewports, including dashboard links and report downloads. Historical analyses assessed 48 and 50 archived reviews for the two example ASINs respectively. |
| Chrome 158, isolated provider simulation | On both viewports, the production UI completed the workflow against simulated EnrichedNow responses. The fitted model assessed 2 Amazon fixture reviews and 1 Flipkart fixture review at cutoff 49. The dashboard showed the sample and partial retrieval, both exports downloaded, and comparison of the saved results made no new retrieval request. |
| Artifact and credential checks | Both fitted model SHA-256 values match their pinned fingerprints. The reproduced evaluation JSON matches the committed results. The exact EnrichedNow key was absent from Git candidate files and generated browser bundles. `git diff --check` passed. |

**Live acceptance remains open for both marketplaces.** Once the source authorization is documented, configure each approved marketplace independently and perform the capped pilot against real current listings. Acceptance requires actual customer reviews and a verified signed-in URL-to-dashboard workflow for each approved marketplace.

## Gemini URL Context acquisition diagnostic

On 29 November 2026, two real `gemini-3.1-flash-lite:generateContent` calls used the existing server-side key and the URL Context tool alone. Independent HTTPS requests to both control URLs returned HTTP 200.

| Input | Gemini HTTP / candidate finish | URL retrieval status | Prompt / tool input / output / total tokens | Duration |
| --- | --- | --- | --- | --- |
| `https://example.com/` | 200 / `STOP` | `URL_RETRIEVAL_STATUS_ERROR` | 87 / 208 / 70 / 365 | 1.83 s |
| `https://www.rfc-editor.org/rfc/rfc2606.txt` | 200 / `STOP` | `URL_RETRIEVAL_STATUS_SUCCESS` | 108 / 2,701 / 141 / 2,950 | 8.29 s |

The first result had null content fields. The second returned the title, month, RFC number, and four reserved names in the same order as the independently fetched plain text. Both controls contained zero customer reviews. On the successful call, `urlContextMetadata.urlMetadata` reported `https://www.rfc-editor.org/info/rfc2606/`. The model's JSON supplied the original `.txt` URL. Neither tool metadata entry included a cache flag, fetch timestamp, original page body, or row-level evidence. Google documents a cache-first lookup with a live fallback. The successful control therefore confirmed field extraction and a reported source URL, while freshness and review-level verification remain separate requirements. [URL Context documentation](https://ai.google.dev/gemini-api/docs/url-context) · [GenerateContent response reference](https://ai.google.dev/api/generate-content) · [RFC text](https://www.rfc-editor.org/rfc/rfc2606.txt)

Amazon India and Flipkart product URLs were not submitted to Google. The Amazon India retail terms endpoint again returned HTTP 403 and applicable permission remained unverified. Flipkart's terms restrict automated acquisition. Google APIs Terms §5(e) restricts copying, translation and database retention of API-returned content absent express permission from the content owner or applicable law. The academic purpose did not establish an applicable exception. ReviewTrust separately keeps marketplace text out of external summaries and translation. There was no provider retrieval status, no token usage, and zero verified review records for either marketplace. Exact product identity, individual review bodies, ratings, dates, and review source links are therefore unverified. [Amazon India terms](https://www.amazon.in/conditionsofuse) · [Flipkart retail terms](https://www.flipkart.com/pages/terms) · [Google APIs Terms §5](https://developers.google.com/terms#section_5_content)

URL Context was not integrated. The automated URL route needs an authorized feed that supplies original review records keyed by Amazon India ASIN or Flipkart item/PID, with ratings, dates where available, stable review IDs or source links, and a verifiable collection timestamp. The existing EnrichedNow or licensed Apify task route can use such a feed after a bounded pilot and confirmation of rights for analysis, storage and reporting. Amazon's Customer Feedback API lists review topics and trends for supported stores outside India. Flipkart's published Affiliate API index lists product, offer and order operations without an individual-review endpoint. [Amazon Customer Feedback API](https://developer-docs.amazon/sp-api/docs/customer-feedback-api) · [Flipkart Affiliate API](https://affiliate.flipkart.com/api-docs/affiliate_index.html)

## Official marketplace review API feasibility

On 29 November 2026, bounded WooCommerce Store API requests resolved live retailer product slugs and checked the official review collection's `X-WP-Total` via HTTP HEAD. These requests checked catalog identity and availability metadata without retrieving customer review bodies, names, or avatars. The Store API is unauthenticated. A public response confirms technical access, while academic reuse depends on the retailer and the terms that cover its reviews. [Products by slug](https://developer.woocommerce.com/docs/apis/store-api/resources-endpoints/products/#single-product-by-slug) · [Product Reviews API](https://developer.woocommerce.com/docs/apis/store-api/resources-endpoints/product-reviews/)

| Control or retailer | Product lookup | Official review endpoint | Review bodies collected |
| --- | --- | --- | --- |
| Cipher Skincare, Night Shift | HTTP 200, canonical URL matched, ID `319`, product `review_count=61` | HTTP 200, `X-WP-Total: 61` | 0 |
| No Pong Australia, Original 35g | HTTP 200, canonical URL matched, ID `616`, product `review_count=11` | HTTP 200, `X-WP-Total: 12` | 0 |
| No Pong Australia, Spicy Chai Original 85g | HTTP 200, canonical URL matched, ID `1869050`, product `review_count=0` | HTTP 200, `X-WP-Total: 0`. The product page displayed four reviews. | 0 |
| grüum, Revitalising Shampoo Bar | HTTP 403 | Skipped | 0 |
| Barn2 and Flatsome public theme demos | Both product endpoints returned HTTP 403 | Skipped | 0 |

The count differences show that an on-page widget, WooCommerce's catalog count and the Store API collection can represent different samples. Cipher Skincare is the strongest prospective pilot because its product lookup and review collection agree on 61. It has a published partnership enquiry form. No retailer participation or explicit reuse grant was established, and no outreach was sent. [Cipher product](https://cipherskincare.com/product/night-shift/) · [Cipher partnership contact](https://cipherskincare.com/contact/) · [No Pong terms](https://www.nopong.com.au/terms-and-conditions/)

Ask Cipher for permission to retrieve up to ten approved reviews for product `319` via its official Store API, process and translate the text locally for a private academic demonstration, retain a bounded private copy for account history, and include only aggregate results in reports. Ask it to confirm the permission covers review contributors' content and to specify any attribution and retention conditions. A Store API pilot requires the authorized hostname and one product URL, with no WooCommerce credentials. Once approved, verify one real product's original review text, individual stars, dates and product binding before adding an adapter. The app would allowlist the approved public HTTPS origin, restrict outbound requests to the documented Store API paths, reject private or non-global destination IPs at connection time, and reject redirects. Limit the initial page size and discard reviewer identity fields. Treat subsequent aggregate exports and external AI separately according to the agreed scope.

AliExpress's published TOP method `aliexpress.social.product.evaluation.query` lists product ID, pagination and a buyer-country filter, plus feedback text, stars and an epoch date in its response schema. An unsigned probe of its documented HTTPS gateway returned HTTP 200 with API error `28` (`Missing app key`), request ID `15rny0jkdg97a`. No signed call or data return was verified. The public console probe timed out from this environment. The method is marked as requiring no user session, while the gateway requires a signed request using an approved application's App Key and App Secret. Check that the application console grants the group containing the exact method for the declared academic use and markets before provisioning keys. The developer agreement limits reuse, and the Government of India's 2020 listing of the AliExpress mobile app does not establish the current reach of the developer API. Arbitrary product coverage, supported reviewer-country values and academic eligibility remain unverified. [Method reference](https://developer.alibaba.com/docs/api.htm?apiId=54478) · [App registration](https://developer.alibaba.com/docs/doc.htm?articleId=108088&docType=1&treeId=556) · [API permission groups](https://developer.alibaba.com/docs/doc.htm?articleId=120676&docType=1&treeId=727) · [API use agreement](https://terms.alicdn.com/legal-agreement/terms/suit_bu1_aliexpress/suit_bu1_aliexpress202201220006_10755.html) · [India mobile-app announcement](https://www.pib.gov.in/PressReleaseIframePage.aspx?PRID=1675335&lang=2&reg=48)

Lazada documents `/review/seller/list` for an authorized seller's items, with app approval and seller OAuth. A participating seller and approval for research reuse could support a limited pilot. The public Myntra and Alibaba.com developer documentation established seller/catalog or procurement APIs but did not establish a sanctioned individual product-review feed. [Lazada review API announcement](https://open.lazada.com/apps/doc/getting_started) · [Lazada seller authorization](https://open.lazada.com/apps/doc/doc?docId=108260&nodeId=10777) · [Myntra Developer Centre](https://mmip.myntrainfo.com/) · [Alibaba.com developer onboarding](https://openapi.alibaba.com/doc/doc.htm?docId=118729&nodeId=27493)

No new provider was implemented without a source permission and validated original review records. The documentation-only diagnostic left application code, existing acquisition providers, fitted models and cutoff 49 unchanged.

## Indexed Amazon.com archive and catalog

The pinned March 2026 Hollenbeck ZIP contains 381,734 CSV rows and 3,389 syntactically valid ASINs. After validating row identity, exact Amazon.com marketplace and ASIN evidence, original text, individual stars and posting date, and deduplicating accepted review IDs per ASIN, 3,388 products have 381,726 usable reviews. There are 381,726 distinct accepted review IDs across the archive. The index has 1,639 products with enough reviews for the full 50-review input sample. The model may assess fewer than 50 where language processing excludes rows.

A checksum-verified scan builds one index per FastAPI process. Catalog browsing reads metadata while lookup decompresses only the requested ASIN's latest sample. No decompressed corpus or index is written to disk. The catalog and analysis routes require an authenticated loopback deployment. Catalog selection and pasted URL variants resolve exact Amazon.com ASINs. Unknown ASINs return HTTP 404 without creating a history entry or asking a live provider. The dashboard, reports and comparison retain historical provenance and aggregate-only treatment. The archive reflects the authors' research sampling and may contain training overlaps. Its ASINs represent archived listings, whose current availability has not been verified.

### Other archives checked

- Amazon Reviews'23 documents original text, stars, posting time, exact variant ASIN and parent ASIN. The reviewed release pages did not establish applicable content reuse terms or row-level marketplace provenance for this implementation. No records were imported or relabelled as Amazon India. [Publisher documentation](https://amazon-reviews-2023.github.io/) · [Dataset card](https://huggingface.co/datasets/McAuley-Lab/Amazon-Reviews-2023)
- The Amazon US Reviews mirror describes individual bodies, stars and product IDs and reproduces an academic-only license with republication restrictions. The original AWS license object and Beauty archive object returned HTTP 403 in this environment. No source file was imported. [Mirror and license information](https://huggingface.co/datasets/polinaeterna/amazon_us_reviews)
- CrawlFeeds lists 350 Flipkart records collected in February 2022 and includes product URLs, review descriptions and dates. Its published fields show listing average and star-distribution counts without a clearly documented star rating for each review. Applicable upstream reuse rights were also not established. No data was imported. [Publisher field list](https://crawlfeeds.com/datasets/flipkart-free-reviews-dataset)

### Timings and browser evidence

In the release Python container, the previous code's single-ASIN scan took 16.427 seconds. The indexed code took 60.585 seconds to verify and build the complete index during concurrent verification. Its 40 warm lookups had a 5.190 ms median and 10.112 ms maximum. The recorded build peak was 157.6 MiB RSS for the standalone index benchmark, with 14.67 MiB of packed samples in memory. The new and old lookups produced an identical Revlon sample. Accepted review posting dates span 2000-06-12 to 2021-01-19. Posting dates describe the records and differ from the author's reported collection period.

Signed-in Chrome on desktop and at 375 px processed ten distinct product URLs. The test selected and copied links from the catalog, searched by name, ASIN and full URL, paginated, and submitted canonical, slugged, mobile, and review-page URL variants with tracking parameters. Both viewports opened saved history results and downloaded aggregate PDF and CSV. An unknown ASIN returned HTTP 404, retained the entered URL, and created no saved analysis. No browser request contacted a live provider. The cutoff was 49 throughout.

Warm submit-to-dashboard timing ranged from 0.772 to 2.553 seconds, with a 0.925-second median. This includes backend analysis, persistence and rendering.

| Amazon.com product URL | Usable archived reviews | Input sample assessed in Chrome |
| --- | ---: | --- |
| [B01LSUQSB0](https://www.amazon.com/dp/B01LSUQSB0) | 2,251 | 48/50, desktop |
| [B076F5P28T](https://www.amazon.com/dp/B076F5P28T) | 2,095 | 50/50, desktop |
| [B07B7K7N3P](https://www.amazon.com/dp/B07B7K7N3P) | 1,924 | 49/50, desktop |
| [B01H3MTVE8](https://www.amazon.com/dp/B01H3MTVE8) | 1,698 | 49/50, desktop |
| [B07L4Q8913](https://www.amazon.com/dp/B07L4Q8913) | 1,697 | 48/50, desktop |
| [B0725C3RJX](https://www.amazon.com/dp/B0725C3RJX) | 1,696 | 50/50, mobile |
| [B0062IWQVU](https://www.amazon.com/dp/B0062IWQVU) | 1,346 | 48/50, mobile |
| [B07S7DVT33](https://www.amazon.com/dp/B07S7DVT33) | 1,274 | 48/50, mobile |
| [B071S3311M](https://www.amazon.com/dp/B071S3311M) | 1,248 | 50 available for lookup |
| [B014SG66UO](https://www.amazon.com/dp/B014SG66UO) | 1,213 | 49/50, mobile |
| [B083P1HY43](https://www.amazon.com/dp/B083P1HY43) | 1,213 | 49/50, mobile |
| [B07Q34ZKLF](https://www.amazon.com/dp/B07Q34ZKLF) | 1,199 | 50 available for lookup |
| [B001JU81ZG](https://www.amazon.com/dp/B001JU81ZG) | 1,192 | 50 available for lookup |
| [B000BABW5Q](https://www.amazon.com/dp/B000BABW5Q) | 1,175 | 50 available for lookup |
| [B0027LSEPS](https://www.amazon.com/dp/B0027LSEPS) | 1,160 | 50 available for lookup |
| [B0836WQLWR](https://www.amazon.com/dp/B0836WQLWR) | 1,137 | 50 available for lookup |
| [B01M7MDK5S](https://www.amazon.com/dp/B01M7MDK5S) | 1,132 | 50 available for lookup |
| [B006CR9KGA](https://www.amazon.com/dp/B006CR9KGA) | 1,129 | 50 available for lookup |
| [B07D11946L](https://www.amazon.com/dp/B07D11946L) | 1,126 | 50 available for lookup |
| [B00PX5HGPE](https://www.amazon.com/dp/B00PX5HGPE) | 1,124 | 50 available for lookup |
| [B01I76ELYO](https://www.amazon.com/dp/B01I76ELYO) | 1,096 | 50 available for lookup |
| [B07WWG151L](https://www.amazon.com/dp/B07WWG151L) | 1,095 | 50 available for lookup |
| [B083PRCZDM](https://www.amazon.com/dp/B083PRCZDM) | 1,077 | 50 available for lookup |
| [B07MDPL3L3](https://www.amazon.com/dp/B07MDPL3L3) | 1,067 | 50 available for lookup |
| [B000KI111Y](https://www.amazon.com/dp/B000KI111Y) | 1,060 | 50 available for lookup |
| [B001RPL902](https://www.amazon.com/dp/B001RPL902) | 1,025 | 50 available for lookup |
| [B00MUK6M82](https://www.amazon.com/dp/B00MUK6M82) | 1,014 | 50 available for lookup |
| [B000058TJ3](https://www.amazon.com/dp/B000058TJ3) | 985 | 50 available for lookup |
| [B07BDMGMLY](https://www.amazon.com/dp/B07BDMGMLY) | 981 | 50 available for lookup |
| [B07V2YBQN1](https://www.amazon.com/dp/B07V2YBQN1) | 972 | 50 available for lookup |

### Regression results

- `REVIEWTRUST_TEST_MONGO_URI=… REVIEWTRUST_TEST_INDIC=1 python -m unittest discover -s backend/tests -v` passed all 51 tests in an isolated rerun using MongoDB 4.4.29. An earlier run alongside the benchmark and Chrome hit the existing 55-second local translation timeout. The isolated run passed the real IndicTrans2 test with the unchanged model and timeout.
- `npm run typecheck`, `npm run build`, all 11 route smoke checks, 9 prototype engine cases, consistency assertions and 10 controlled cases passed.
- `scripts/testArchiveCatalogBrowser.mjs` and `scripts/testComparisonBrowser.mjs` passed in desktop and mobile Chrome. The browser-test database contained zero marketplace jobs or budget reservations.
- Both fitted model SHA-256 fingerprints and the reproduced screening evaluation matched. The configured-value scan covered 119 Git candidate files and 32 browser JavaScript files with zero matches. The corpus, model artifacts, generated dependencies and local environment remain ignored. No paid services were called.

## Final runtime and release audit

On 29 November 2026, audited both complete commit trees for pinned assets, ignored local dependencies, corpora and configured credential matches. GitHub accepted a fast-forward from `dd022c14b05d20c991653666b3afb7b4f18a4b23` to `f03b3181476c99fc312c388a53d17b4a9260ec46`, including `ec8a766`. Remote and local `main` remained at `8e7f46e72ae15908638bdc7426d21e8c4bf3a642`. [Remote release branch](https://github.com/needhieshsingxh/ReviewTrust/tree/final-year-v2)

The following measurements used the release Python environment, a single FastAPI worker in a 3 GiB container, the real pinned ZIP and IndicTrans2, and an isolated MongoDB 4.4.29 instance. The host was an Intel Pentium N3540 with four logical CPUs and no AVX. Memory is Linux process RSS and high-water RSS, excluding other services.

| Scenario | Observed result |
| --- | --- |
| Worker startup | Uvicorn's application startup completed in 5.65 s in the measured restart. The fresh worker used about 197–201 MiB RSS. Core health was HTTP 200 before loading either optional asset. |
| Cold archive with translator loaded | 43.806 s total. The compressed file hash took about 1.34 s and CSV decode, validation, grouping and packing took 42.469 s. The catalog returned HTTP 200 in 43.977 s. The worker rose from about 966 MiB to 1,089 MiB RSS. |
| Cold archive before translation | 44.922 s to build, including 44.358 s for archive reading and packing. The worker reached 333.09 MiB peak RSS and retained 314.26 MiB before translation. |
| Cold translation before archive | Real HTTP 201 in 52.863 s, with 12 translated, 3 direct and 1 unassessed. Peak 1,182.86 MiB RSS. |
| Cold translation after archive | Real HTTP 201 in 38.338 s, with the same coverage. Combined peak **1,294.70 MiB RSS** and warm worker RSS **1,077.52 MiB**. Same-account cache hit returned in 0.125 s. |
| Concurrent archive traffic | Three signed-in analyses and one catalog request shared one index build. All analyses returned 201 in 45.957–46.199 s and the fourth concurrent analysis returned HTTP 429 in 0.018 s with `Retry-After: 5`. Core readiness stayed HTTP 200 during indexing. Warm HTTP catalog reads took 0.038–0.080 s and repeated lookups recorded no additional build. A new worker built its own index on its first archive request. |
| MongoDB pause and recovery | After pausing the live disposable Mongo container, readiness returned HTTP 503 in 2.014 s with `mongoReady: false`. After unpausing it, the endpoint returned HTTP 200 in 0.017 s. |

The previous 61-second index result was measured under concurrent verification. The same archive took about 44–45 seconds in these controlled workloads. Most time went to processing the 279,920,660-byte CSV member and building the per-product samples. The compressed ZIP is verified before its CSV is read. The reusable index is keyed by the file's path and identity, size, modification time and change time. Normal reads do not affect its cache key, and no copy of the sensitive index is written to disk. The one-worker configuration avoids redundant builds across worker processes. Prime the catalog after a restart before a timed demo.

The translation wait remains 55 seconds. An earlier concurrent test hit the limit, and a controlled slow-initialization regression checks that a timed-out row remains unassessed while the worker keeps its slot until the pending operation exits. The controlled cold run's 52.863 seconds leaves little headroom on this host. Resource allocations and the production smoke procedure are documented in the [academic deployment guide](DEPLOYMENT.md). Designated hosted deployments omit the archive pending suitable rights.

## Local Apify pilot

On 29 November 2026, authenticated, non-executing requests verified the Amazon India candidate `w3crawler/amazon-reviews-scraper`. Actor metadata returned HTTP 200, identified build `0.1.16`, and showed a recent run on 25 November. The pinned build's `validate-input` endpoint returned HTTP 200 with `{"valid":true}` for `https://www.amazon.in/dp/B0DG4WXBCF`, one review page, five reviews and proxy use disabled. The current pricing entry was `PAY_PER_EVENT` with a US$0.001 start event per GB of Actor memory, a US$0.00299 dataset item event and `isPPEPlatformUsagePaidByUser: true`. Apify documents separate platform usage charges for that setting. The event rates alone cannot establish the requested all-in cap. The Amazon India retail conditions URL returned HTTP 403 on the terms check, and the Actor's documentation puts compliance with marketplace terms on the operator. No applicable collection and storage grant was established during the check. [Actor contract](https://apify.com/w3crawler/amazon-reviews-scraper) · [Validate input API](https://docs.apify.com/api/v2/actor-validate-input-post) · [Run pricing contract](https://docs.apify.com/api/v2/actors-runs-post) · [Apify acceptable use](https://docs.apify.com/legal/acceptable-use-policy)

The signed-in local API accepted the Amazon India job with HTTP 202 using an empty production allowlist. One real authenticated Apify metadata GET ran. The job endpoint returned HTTP 200 with `stage: failed` and `errorStatus: 503` for the total billing cap. Neither a spending reservation nor an analysis was written. Authenticated Flipkart Actor metadata for `smart_albatross/flipkart-reviews-scraper` returned HTTP 200 and build `1.0.3`. Its documented review-list automation is subject to Flipkart's posted restriction. The Flipkart pilot route returned HTTP 503 before contacting Apify. Neither marketplace has a submitted run, run ID or execution status. Review count was zero and the diagnostic incurred US$0.00 in Actor charges. Live inference and dashboard acceptance remain open. [Flipkart Actor](https://apify.com/smart_albatross/flipkart-reviews-scraper) · [Flipkart Terms of Use](https://www.flipkart.com/pages/terms)

At the initial verification, the opt-in applied to authenticated loopback requests and a configured loopback origin. The application blocked separately billed platform costs. The success-path regression used simulated Apify responses with real Amazon cutoff-49 inference and isolated MongoDB. The follow-up below records the revised spending controls and the remaining source-permission check.

Backend verification passed 54 tests with `REVIEWTRUST_TEST_MONGO_URI` pointing to isolated MongoDB 4.4.29 and `REVIEWTRUST_TEST_INDIC=1`. The suite included real local translation, archives and the TypeScript prototype parity test. An earlier invocation omitted the installed frontend dependencies from the test container and failed that parity subprocess. The isolated parity test and the full rerun with the dependencies mounted passed. The final pilot integration test also passed independently with the documented Amazon row format, verified billing gating, exact request cap, account isolation and prevention of a second run after that day's reservation. `npm run test:engine` passed all nine cases, `npm run test:consistency` and `npm run typecheck` passed, and the production Compose configuration parsed successfully.

### Recovery audit

Authenticated read-only requests to Apify's account, limits and monthly usage endpoints returned HTTP 200 and confirmed available Free-plan credits. Apify documents suspension at exhaustion for the Free plan. Its account-wide US$5 limit covers more usage than the US$0.10 pilot budget. The billing configuration was left as-is. [Subscription controls](https://docs.apify.com/account/subscriptions) · [Account limits API](https://docs.apify.com/api/v2/users-me-limits-get)

Apify documents `maxTotalChargeUsd` as the run's total cost cap across pricing models. ReviewTrust now sends at most US$0.09 for the existing pinned Amazon India Actor and holds US$0.01 for separate API reads at published rates. The app caps provider response bodies at 256 KB in the pilot. An eligible result must report a terminal successful run with a known cost at or below the Actor cap before the two output reads. The app retains the US$0.10 MongoDB daily reservation ceiling. No Actor pricing changes, additional subscriptions, provider implementations or increases in budget are required by the code. The design uses Apify's published run and API pricing controls. It has no live billing result yet. [Run Actor API](https://docs.apify.com/api/v2/actors-runs-post) · [Apify platform rates](https://apify.com/pricing)

The pilot requires a private `APIFY_LOCAL_PILOT_SOURCE_BASIS` reference before reserving spend and submitting an Actor run. Leave it blank pending the applicable rights to acquisition, analysis, storage and reporting. The existing token and Actor listing establish Apify access and schema compatibility. They do not establish that permission. Flipkart remains restricted to its authorized feed path. No Actor was submitted, no Actor run ID was issued, zero live reviews were obtained, and zero Actor charges were incurred.

The isolated FastAPI worker started while MongoDB was paused. Readiness returned HTTP 503 in 2.100 s and recovered to HTTP 200 in 0.069 s after MongoDB resumed, without restarting the worker. Three simultaneous historical analyses shared one 56.075 s index build while the frontend production build and research audit were also running. All three returned HTTP 201 in 61.484–61.555 s at cutoff 49. A fourth concurrent analysis returned HTTP 429 with `Retry-After: 5`, and three warm catalog calls returned the 3,388-product count in 0.028–0.043 s without rebuilding.

All 55 tests in the full backend run passed with the pinned local IndicTrans2 model and isolated MongoDB 4.4.29. The 11-test Apify regression rerun also passed, including the added missing-cost and over-cap output protection. The frontend prototype engine passed 9 cases, the consistency checks and 10 controlled cases passed, and TypeScript checking passed. The Amazon and Ott model fingerprints matched the release record, and the pinned original evaluation artifacts were unchanged.

The standalone production build passed. Desktop and mobile Chrome checked all 11 routes, ran 10 archived product URLs, compared historical analyses, and verified authentication, private history, report downloads and deletion controls. The URL handoff assertion now waits for both the preserved query parameter and the populated input. The Chrome pilot reached live Apify pricing preflight twice. Both jobs stopped at the Amazon India permission check, and Flipkart returned HTTP 503 before job creation. The browser database recorded zero Actor run IDs, live analyses or spend reservations. The research audit JSON reproduced byte-for-byte against the pinned Amazon dataset and model. The secret scan found zero configured credential matches across the Git candidates and 32 browser bundles, and no tracked archive, model or generated dependency paths.

`npm run build` completed and all 11 application route smoke requests returned HTTP 200 from the built frontend. These requests checked route availability. Live URL-to-dashboard verification remains pending. Compose resolved the pilot flag to false even with a true value set in the shell. Scanning 15 candidate files and 32 generated browser scripts for the four configured provider and OAuth secret values found zero matches.
### Completed Amazon India Actor run

An operator-initiated Apify Console run of `w3crawler/amazon-reviews-scraper` build `0.1.16` for ASIN `B0DG4WXBCF` succeeded in 5.219 s. The authenticated API independently confirmed status, input and storage metadata. Ten reviews were requested. The summary, dataset item counts and projected API row count agreed on **five**. The API reported US$0.01910003 as total run cost and reported four start events and five dataset item events. The diagnostic did not start another Actor.

The dataset field inventory includes `reviewText` and `reviewTitle`. A read-only projection of non-body fields confirmed five integer ratings, exact ASINs, verified-purchase fields, helpful-vote counts, day-precision ISO dates, and body-length metadata from 27 to 903. The source was the Amazon.in listing. Each row reported an international review country, and `en-IN` identified the storefront locale. The existing multilingual pipeline identifies language using the submitted review body. Review content completeness and end-to-end inference on this specific run remain unverified pending permission for the review bodies.

The completed-run pilot uses the pinned Actor and exact-ASIN input, projects away reviewer identity fields, keeps dates with confirmed day precision and labels original collection separately from later reads. Its configuration prevents a fresh run while a completed run is selected. The pinned build OpenAPI exposed `redactReviewerIdentity`, and Apify's authenticated input validator accepted the setting. Future runs request and check this redaction. The inspected Console run had redaction disabled. Keep source permission records separate from the API metadata evidence.

Verification passed 57 backend tests with real MongoDB and local IndicTrans2, plus a 12-test Apify rerun against the final dataset-validation logic. Prototype and consistency checks, TypeScript checking and the production build passed. Desktop and mobile Chrome exercised pasted URL through dashboard and CSV export with simulated Apify responses, real cutoff-49 inference and private MongoDB persistence. The simulation confirmed that an unsupported review remains unassessed even when the provider reports an English storefront locale. It also confirmed separate collection and read labels. Production credentials, private storage identifiers and original marketplace review bodies were excluded from repository changes.

## Final release verification

The release starts from remote checkpoint `6ed1edd` and incorporates the previously local completed-run implementation. A MongoDB partial unique index coalesces simultaneous owner-and-product requests before a budget reservation. An uncertain paid submission retains that job for provider reconciliation. The completed-run selector can bind an ASIN, and eligible repeated reads from the same account reuse its saved sample. The native Amazon pilot no longer intercepts Flipkart requests. The Analyze form shows the detected marketplace, gives the source selector its own accessible label, and explains the selected input mode. Chrome route checks now include tablet and test the skip link and keyboard theme control.

The workspace had provider credentials and no recorded Amazon India source-use basis or Flipkart feed authorization. No marketplace bodies were processed from the real completed run, no marketplace Actor was started during release verification, and the verified five-review Apify run remains technical evidence. Its previously verified total is US$0.01910003. Authenticated read-only checks returned HTTP 200 for the EnrichedNow Flipkart v1 `url` schema at one unit per request and the Apify Flipkart Actor build `1.0.3`. EnrichedNow's documented product sample has listing identity and optional review text, stars and dates. Source permission remains the prerequisite to testing those fields on actual records. The listed EnrichedNow route requires no Apify task ID. [EnrichedNow Flipkart contract](https://docs.enrichednow.com/scrapers/flipkart.product/) · [Flipkart terms](https://www.flipkart.com/pages/terms)

The initial release pytest run passed 58 tests and 222 subtests with MongoDB 4.4.29 and local IndicTrans2. Ruff's fatal and undefined-name checks passed. The nine prototype cases, ten controlled cases, consistency checks, TypeScript, JavaScript syntax checks and native production build passed. A marketplace rerun during simultaneous Docker layer installation, webpack tracing and research evaluation hit two readiness-related failures. The MongoDB initialization deadline prevented paid acquisition while the uniqueness index was unavailable. The logs retain this run as well as the eventual isolated result.

The Amazon and Ott model fingerprints matched and cutoff 49 remained active. The validation audit reproduced byte-for-byte, and the frozen external evaluation ran against the saved selection and existing fitted model. The preserved metrics report still labels the outcomes as proxy-label experiments. npm and pip-audit reported zero known vulnerabilities for the scanned application dependencies, including 75 pinned Python packages. Production Compose resolved the pilot to false and kept both FastAPI and MongoDB off public ports. The local CPU flags lack AVX, so the supported production MongoDB service requires a compatible host or private TLS connection to a supported MongoDB server.

Chrome inspected all 11 routes at desktop, tablet and mobile sizes with no horizontal overflow detected. Desktop and mobile checks covered both marketplace permission gates, invalid-host recovery, registration, login, logout, private history, filtering, individual and bulk deletion, clear-all, comparison, and exports. The archive accepted 10 exact-ASIN URLs with tracking and path variations. One cold index build took 61.603 s while other release work was active. Warm browser analyses took 0.648–1.169 s. The worker peaked at 1,292.9 MiB RSS with both the archive and translator loaded. Prior isolated runtime checks measured warm catalog reads at 28–43 ms and showed three concurrent analyses sharing one build while the fourth received HTTP 429.

The first cold multilingual browser run returned 8 translations, 3 direct assessments and 5 unassessed reviews in 61.556 s while the Docker layer was exporting. It failed the 12-translation coverage assertion. A warm rerun passed desktop and mobile in 24.988 s for the CSV request with 12 translated, 3 direct and 1 unassessed. All 11 supported language labels appeared. The runtime kept its existing translation deadline and returned explicit unassessed rows when the cold workload exceeded it.

Chrome reached the real Google sign-in entry and verified the local callback and PKCE. This pass stopped before account consent. The earlier interactive callback result remains recorded in the authentication milestone. Three real Gemini requests on demonstration or constructed inputs returned 2,492 tokens in total, including the multilingual aggregate summary and dashboard and comparison summaries. Browser tests confirmed summary cache reuse, archive restrictions, report inclusion and deletion. The application records token usage, and monetary charges for those Gemini calls were unavailable. The release test database recorded zero marketplace Actor run IDs and zero marketplace spend reservations.

The two readiness-related tests passed in a separate rerun. After the builds and browser workloads finished, the isolated final pytest run passed **59 tests and 222 subtests** in 200.28 s. Both production Docker images built. Image checks found no local environment, research data or fitted models packaged in the runtime images. The trusted asset installer copied the two pinned bundles into a disposable container and verified them on a second invocation. The tracked-file and 32-bundle credential scan found zero configured secret matches.

The built production images passed a separate smoke check against the isolated local test database. All 11 routes returned HTTP 200, the server-side rewrite reached FastAPI, health and model evaluation responded, anonymous history and comparison stayed protected, and `pip check` found no broken requirements. Production MongoDB 8 and the real HTTPS domain still require a supported deployment host.

## Post-release audit remediations

- **Secret configuration permissions.** Moved the local `.env` off the `fuseblk` (`0777`) repository mount into `/home/needhiesh/.config/reviewtrust/.env` (`0700` directory, `0600` file on `ext4`), removed `.env` from the repository root, and updated `README.md`, `.env.example`, `deploy/production.env.example`, `docs/DEPLOYMENT.md`, and `compose.yml` (`required: false` on fallback `env_file`) to support owner-only secret paths outside non-POSIX mounts.
- **Deletion, cancellation, and job reconciliation.** Added per-account history deletion epochs (`db.history_state`), per-ID cancellation tombstones (`db.cancelled_analyses`), `POST /api/marketplace/jobs/{job_id}/cancel`, in-flight checks before and immediately after `analyses.insert_one`, and abort handling in `context/AnalysisContext.tsx` and `lib/api.ts`. Updated `backend/acquisition_jobs.py`, `backend/apify_reviews.py`, and `backend/enrichednow_reviews.py` so unexpected exceptions, polling/output failures after run creation, EnrichedNow `409`/`5xx`/timeout submission errors, and mid-run cancellations after `paid_started` retain the `active` lock, set `reconciliationRequired: true`, and preserve `providerRunId`, `providerStatus`, `providerCostUsd`, and `providerUnits` while non-billable preflight failures still release `active`.
- **Reverse-proxy rate limiting.** Scoped authenticated `analysis-intake`, `marketplace-intake`, `external-translation`, `ai-summary`, and `claim` limits strictly by authenticated account ID so one user behind Next.js cannot exhaust another user's allowance. Added opt-in `REVIEWTRUST_TRUSTED_PROXIES` and `REVIEWTRUST_CLIENT_IP_HEADER` parsing with right-to-left untrusted hop resolution; forwarding headers (`X-Forwarded-For`, `X-Real-IP`) remain ignored by default and whenever the direct peer is outside `REVIEWTRUST_TRUSTED_PROXIES`.
- **IndicTrans2 warmup and concurrency.** Added non-blocking startup warmup (`warmup_local_translator`, controlled by `REVIEWTRUST_INDIC_WARMUP`) in `backend/main.py` and `backend/multilingual.py`, a bounded queue (`MAX_LOCAL_QUEUE = 4`), shared deadline waiting for `_local_slot` rather than failing after 1 second, cancellation signaling on timeout, thread-safe `@lru_cache` locking in `backend/indic_translation.py`, and explicit `unassessed` preservation on queue overflow, timeout, or translation failure.
- **CI workflow and Docker/MongoDB readiness.** Added `.github/workflows/ci.yml` covering reproducible `npm ci` and `pip install -c backend/requirements-lock.txt -r backend/requirements.txt`, prototype regressions, TypeScript checking, production Next.js build, `docker compose config --quiet`, and CI-safe backend + MongoDB 8.0 tests with zero private datasets, fitted models, or paid API calls. Separated asset-dependent local test classes via explicit `Asset-dependent local test:` skip guards and added an in-memory synthetic fixture fallback in `backend/tests/auth_support.py` for model-agnostic account, AI summary, and job-safety MongoDB tests. Added `ca-certificates` to `deploy/Backend.Dockerfile` for external TLS MongoDB connections and updated `deploy/mongo-init.js` to support both `mongosh` (`process.env`) and legacy `mongo` (`_getEnv`).

| Check | Actual outcome |
| --- | --- |
| Prototype regressions, TypeScript, Next.js build | `scripts/testEngine.mjs` (9/9), `scripts/testConsistency.mjs`, `scripts/verifyTestCases.mjs` (10/10), `tsc --noEmit`, and `next build --webpack` all passed (`0` exit code). |
| CI-mode backend suite (no local artifacts/datasets/IndicTrans2) | `REVIEWTRUST_TEST_MONGO_URI=mongodb://127.0.0.1:27027 python -m unittest discover -s backend/tests -v` ran 68 tests in 44.577 s against MongoDB 4.4.29: 47 passed, 21 asset-dependent tests skipped cleanly. |
| Full local backend suite (`REVIEWTRUST_TEST_INDIC=1`) | Rebuilt `deploy/Backend.Dockerfile`, verified `pip check`, and ran `python -m unittest discover -s backend/tests -v` with real Ott, Amazon (cutoff 49), Hollenbeck archive, IndicTrans2, and MongoDB 4.4.29: all **68 tests passed in 217.223 s** (`0` skipped). |
| Docker, HTTPS, warmup, and authenticated MongoDB | Rebuilt `deploy/Frontend.Dockerfile` and verified `compose.yml` config (`APIFY_LOCAL_PILOT: "false"`), image cleanliness (`ca-certificates.crt` present, no baked `.env`/artifacts/datasets), `scripts/testLiveServer.mjs` (all 11 routes, proxy, evaluation, protected history), HTTPS `__Host-reviewtrust_session` `HttpOnly; Secure; SameSite=lax` cookie and CSP headers, Amazon Logistic Regression cutoff 49, immediate `/api/health` readiness with background IndicTrans2 warmup (first Hindi translation completed in 18.343 s while warmup finished), `ruff check --select E9,F63,F7,F82 backend`, and private authenticated MongoDB initialization via `deploy/mongo-init.js` (`PRIV_MONGO_HEALTH 200`). |
| Model, research, and credential audits | `sha256sum` matched both preserved `model.joblib` (`94c1c74d…`) and `amazon-model.joblib` (`99faf02c…`), `cmp` matched all three `docs/*.json` baselines byte-for-byte, `git diff --check` passed, and the configured-credential scan across 124 Git candidate files and 32 `.next/static/*.js` bundles found zero matches. |

## Hosted product URL review intake

Hosted product URLs default to an authorized CSV. The form provides a blank template, CSV requirements, and a way to keep the product URL when switching from an unavailable live source. Live acquisition still requires an explicit marketplace authorization entry. Provider credentials and catalogue listings do not grant permission to collect, store, analyze, or report reviews from the source. Flipkart's published terms restrict automated extraction, and this release did not establish a grant for the proposed Amazon India review use. Neither hosted provider allowlist was enabled, and no live marketplace jobs were submitted.

The hosted form prevents a second submission while an analysis is pending. API errors provide a recovery action and ask users to check History before submitting again if a live job's outcome is uncertain. Regression cases cover Gemini quota, upstream HTTP 503, and timeout behavior, including the aggregate fallback label, omission of review excerpts, and a single upstream request.

## Operator live pilot and hosted historical lookup

The EnrichedNow route checks a signed-in operator account and an exact product or variant allowlist before checking the independent marketplace authorization setting. It rejects an operator configuration above five reviews or ten daily units. The Amazon request passes the ASIN, the India marketplace and the review cap. The Flipkart request passes the canonical product URL, and normalization caps the page's embedded review sample after validating its item and variant identifiers. Provider metadata validation, UTC-day reservations, idempotent start replay and reconciliation remain in effect.

Hosted historical lookup accepts an exact Amazon India or Flipkart URL against an operator-installed, read-only dataset. The loader verifies source and license references, collection date, exact listing identifiers, and the review file's SHA-256. Only aggregate results are saved or exported. The dashboard labels historical, live and previously retrieved samples separately. The existing Amazon.com research archive remains local-only.

The MongoDB-backed suite completed with 53 passed and 19 asset-dependent skips. The production build, TypeScript and prototype checks passed. Local Chromium drove Amazon India and Flipkart URL submissions from the form through the backend to the dashboard using historical fixtures, simulated EnrichedNow responses and the existing synthetic regression model. The hosted historical path rendered on desktop and at 360 px, both simulated live paths rendered on desktop, and a non-operator live request returned HTTP 403. The checks consumed no provider units. Source authorization, a licensed historical bundle, and real-data end-to-end verification remain outstanding. Production was not changed.

The marketplace registry now supplies supported sites, scraper IDs, unit prices, and approved share-link formats. Short-link tests verified Amazon India and Flipkart expansion, exact variant preservation, cross-site rejection and a three-redirect bound. Local Chromium confirmed that the form defaults to live only for accounts with configured access. The updated MongoDB-backed suite completed with 55 passed and 19 asset-dependent skips. These tests made no real retrieval calls.

## Single live retrieval switch

The operator sets `REVIEWTRUST_LIVE_RETRIEVAL_ENABLED` to control ordinary live URL analysis. When enabled, signed-in users can submit any valid product URL supported by a configured provider. The source capability endpoint and the job route use the same provider selection. The switch does not establish source-use rights. The five-review limit, product identity checks, private results, daily budget and idempotency behavior are retained.

Direct reads of the EnrichedNow public catalogue confirmed version 1 request billing at five units for `amazon.reviews` and one unit for `flipkart.product`. No review runs were started. Actual review ingestion and dashboard verification remain outstanding for both marketplaces. The MongoDB-backed regression suite passed 54 tests, with 19 asset-dependent skips. The Next.js production build passed.

## Independent Myntra and AliExpress adapters

The stable production release remains `457b2fb`. Its last verified Amazon India analysis matched five genuine EnrichedNow reviews to five classified records and surfaced the provider's partial status. The new release branch preserves the sample on `layout_not_recognised`, explains the incomplete read in the dashboard, and includes the provider reason with aggregate exports.

Direct, read-only catalogue checks confirmed that `aliexpress.reviews` supplies text and individual ratings at one unit per page, while `myntra.product` supplies listing rating metadata without individual review text. AliExpress uses one page and verifies the listing and page number. Myntra requires an authorized Apify task implementing the existing review task contract. Flipkart's EnrichedNow path now analyzes usable embedded reviews up to the existing application limits. These adapters are independent. No new live jobs were started in this release check. The MongoDB suite passed 59 tests with 19 asset-dependent skips. Frontend build, TypeScript and prototype checks passed.

## Public website release

The Product URL tab uses live provider routing directly and displays marketplace availability. The standalone CSV and manual tabs remain. Historical lookup, configured snapshot and product-bound CSV routes remain available to existing backend callers. Public branding uses ReviewTrust and the Model Performance page displays the existing metrics and comparison charts for the selected dataset and data split, with the original tables intact.

The MongoDB-backed suite reported 59 passes and 19 asset-dependent skips. Frontend production build, TypeScript and prototype regressions passed. The existing Amazon India genuine analysis remains the live baseline. The provider documents at most 13 product-page Amazon reviews per run despite accepting a request limit of 50. Larger genuine samples and genuine Flipkart, AliExpress and Myntra results remain unverified. No additional retrieval usage was incurred during these checks.

## Final production acceptance

The website release on Azure and Vercel is `8937fbd665cec7478b6a7f238ed68428be703e4c` at `https://reviewtrust-theta.vercel.app`. The production checks verified model and MongoDB readiness, registration and authenticated sessions, rejection of an unsupported product URL before provider submission, manual and CSV analysis, dashboard data, saved history, comparison options, and PDF and CSV exports for individual analyses and comparisons. An authored test batch processed two English reviews directly and translated one Hindi review through the existing pipeline. Gemini generated and cached one actual summary. The audit analyses were deleted and the test session was revoked. The public Model Performance charts rendered with the existing detailed tables. The final regression run recorded 59 passes and 19 asset-dependent skips, and TypeScript passed.

The operator confirmed that no additional marketplace permissions have been obtained. Amazon India retains the prior genuine five-review result for ASIN `B08N5WRWNW`, including the provider's partial-result disclosure. Larger genuine Amazon samples and genuine Flipkart and AliExpress ingestion remain unverified. Production advertises those EnrichedNow routes as technically available. Myntra remains unavailable until a compatible Apify task with an eligible review source is configured. This audit started zero marketplace provider jobs and changed no free-tier limits. The last confirmed EnrichedNow balance was 995 of 1,000 units, with zero top-up units and a 50-unit daily application cap.

## Marketplace coverage preview

The isolated `marketplace-coverage-preview` branch adds Walmart, Target, Wayfair, Meesho and Nykaa while retaining Amazon India, Flipkart and AliExpress. The new adapters share the existing analysis, review provenance, account ownership, budgets and history. Target retains the selected TCIN, Wayfair retains `piid`, and Nykaa filters a selected shade against the returned shade ID. Amazon US is unavailable through EnrichedNow, which excludes its signed-in review pages. Myntra remains unconfigured.

The public EnrichedNow catalogue reported version 1 for each configured endpoint. Walmart, Target, Wayfair and AliExpress are each one unit per charged request. The read-only publication checks normalized one genuine captured Target review and one AliExpress review. The Walmart publication sample is page two and the preview requests page one. The published Wayfair record had no reviews and was correctly rejected as an empty result. These were provider-published captures, not new live runs. The Apify public pricing metadata reported Meesho free-tier pricing of USD 0.0025 per dataset result plus USD 0.00005 Actor start event and Nykaa free-tier pricing of USD 0.00376 per dataset event plus USD 0.005 Actor start event. No provider jobs were launched in this preview. The MongoDB-backed regression suite recorded 62 passes and 19 asset-dependent skips. The build, TypeScript and prototype regressions passed.

## Marketplace release candidate

The Analyze page lists eight marketplace names in two columns. A recognized URL can show an availability message when its route is disabled, and submission failures keep their existing feedback. The list makes no claim about live verification. The adapters, configured Meesho and Nykaa tasks, five-review preview cap, budget controls and fitted models carry forward unchanged. Preview provider credentials stay out of the public backend and any controlled provider work must draw from the existing account budget.

| Marketplace | Evidence and remaining limits |
| --- | --- |
| Amazon India | Earlier genuine end-to-end run scored five reviews from a partial response. The provider can return fewer reviews than requested. |
| Flipkart | Earlier EnrichedNow run supplied three usable reviews. Two were scored during replay with translation disabled. |
| AliExpress | Adapter and published response checked. Genuine retrieval in ReviewTrust remains open. |
| Walmart | Adapter and published response checked. No eligible source confirmed for a live run. |
| Target | Adapter and published response checked. No eligible source confirmed for a live run. |
| Wayfair | Adapter retained. Provider-published product example returned no reviews. Genuine nonempty retrieval remains open. |
| Meesho | Completed Apify run returned 25 review records. The adapter accepted five using the preview cap. |
| Nykaa | Completed Apify run supplied usable base-product reviews. A shade URL requires a matching review `shadeId`. A returned row without it was excluded. Positive matching-shade retrieval remains open. |

No fresh provider jobs were started in the controlled acceptance pass. The isolated Azure preview ran out of memory while loading IndicTrans2 with a 768 MiB container limit. Raising that container to 1,536 MiB on the existing VM resolved the Hindi test. The retest directly scored one English review and translated and scored one Hindi review locally. Dashboard data, history, comparison and individual and comparison CSV/PDF exports passed on authored inputs. Both temporary preview accounts were removed. Production and preview HTTPS health returned ready models and MongoDB after the change.

The names-only candidate passed the production build, TypeScript, all nine prototype engine cases, the consistency checks and all ten controlled cases. Chromium checked the exact eight labels, two columns, contextual availability and no horizontal overflow at 375 and 1,280 px in both themes. The browser checks used controlled capability responses and incurred no provider usage. The isolated MongoDB-backed suite recorded 62 passes and 19 asset-dependent skips.

## Browser extension v1.0.0 (production baseline)

The isolated `reviewtrust-browser-extension` branch is based on production commit `4551817b230b360da71cccdfe9a86f8b09366ab7`. It adds a Manifest V3 popup and worker, eight-marketplace product detection, explicit user-started analysis, account-bound job/result state, PKCE sign-in, revocable short-lived extension sessions, and exact saved-analysis dashboard links. The `/extension` page documents installation, permissions, availability, privacy and limitations; the reproducible package is `public/downloads/reviewtrust-extension-1.0.0.zip`.

### Verification

| Check | Observed outcome |
| --- | --- |
| Extension tests | `npm run test:extension`: 11/11 passed. Includes supported/unsupported URL detection, PKCE callback state, no automatic retrieval, job resumption and duplicate prevention, exact dashboard ID, cross-account cached-result isolation, expiry handling, and logout/revocation failure behavior. |
| Prototype regressions | `npm run test:engine`: 9/9 passed; `npm run test:consistency`: all assertions passed. |
| Frontend | `npm run typecheck` and `npm run build`: passed, including `/extension`, authorization, comparison, dashboard and history pages. |
| Backend | `REVIEWTRUST_TEST_MONGO_URI=mongodb://127.0.0.1:27027 python -m unittest discover -s backend/tests -v`: 83 tests, 64 passed, 19 skipped because optional pinned research/model/translation assets are not present. The isolated MongoDB 4.4.29 container had no volume and was bound only to loopback. |
| Package | `npm run package:extension` generated the v1.0.0 ZIP; ZIP integrity passed and two consecutive builds produced the same SHA-256. `git diff --check` passed. |
| Website and package delivery | Local `/extension` and ZIP routes returned HTTP 200; the standalone frontend asset-copy path was verified. Local Chromium checked the page at 390 px and 1,440 px without horizontal overflow. |
| Deployment packaging | `docker compose config --quiet` passed. The full frontend image build was not verified: `npm ci` stalled for over ten minutes and was stopped. A minimal cached-Node container confirmed the public ZIP asset is copied into the standalone runtime path. |
| GitHub CI | Push workflow `47678899505` passed: dependency installation, prototype regressions, extension tests and deterministic packaging, typecheck, production build, backend tests, and Compose validation. GitHub emitted a Node.js 20 deprecation warning for existing `actions/*@v4/v5` steps. |

No provider retrievals or credits were used. Production `/extension`, the ZIP, and extension API routes returned HTTP 404 during the audit; website sign-in and shared history require a separately approved matching deployment. The popup was not verified in a real Brave or Chrome extension profile: Brave's DevTools endpoint did not respond, and Chrome extension-profile testing was unavailable. Nineteen backend tests remain skipped because pinned research/model/IndicTrans2 assets are absent; all MongoDB-backed account, expiry, history, ownership, and idempotency tests ran against the disposable local database. Feature branch commit `4a5ea82df29c8ae5bfa9fab2ccb7d5bc858d72ba` is pushed; no production deployment was made. The deployed model artifacts were not needed for this feature and remain on Azure.

## Final local security and integration audit

- Reviewed extension authorization, code exchange, session validation and revocation. PKCE authorization codes are single-use, expire after two minutes, bind to the exact redirect URI, and require explicit website approval. Reduced extension bearer-token lifetime from 30 days to **8 hours**; the backend checks expiry on every authenticated extension request and stores only a token hash. The extension also validates the returned token shape/lifetime and drops locally expired credentials. Revocation clears server state; when the server cannot confirm revocation, local credentials are still cleared and the popup reports the warning.
- Verified account scoping for jobs, request IDs, saved summaries and history. Reusing an idempotency key returns its existing owner-bound job before provider selection; the active owner/product uniqueness constraint coalesces overlapping submissions. The popup lifecycle test submits once and verifies reopening/polling does not submit again. MongoDB integration tests passed for PKCE exchange, eight-hour expiry, revocation, owner isolation, exact saved-analysis access, website history/source attribution, and idempotent job reuse. The test exposed and fixed an invalid mixed MongoDB projection and a missing `digest` import in extension request lookup.
- Exact dashboard navigation is covered by the extension lifecycle test (`/dashboard?analysis=<saved-id>`). The website dashboard uses that ID to load its saved account-owned analysis, and history uses the account-scoped `/api/analyses` endpoint, which includes `analysisSource`. No second retrieval is used to open either view.
- `GET_STATE` and polling only read session/availability/job state. A provider request occurs only after the popup's explicit Analyze action; the mocked lifecycle test confirms opening the popup makes no analysis submission.
- Audited the generated ZIP: exactly ten required runtime files; no tests, `.env`, caches, maps, development credentials or credential-pattern matches. The packaged manifest retains only the production website host permission; the source manifest's loopback permission remains for unpacked local development. The ZIP is deterministic and was served by the local production build with HTTP 200 as `application/zip`.
- MongoDB-backed integration tests ran only against a disposable `mongo:4.4.29` container bound to `127.0.0.1:27027`, with no volume. The complete backend suite finished with 83 tests, 64 passed and 19 skipped; skips are due to missing optional pinned research/model/IndicTrans2 artifacts. Provider credential variables were blank during the run, and simulated-provider tests remained mocked. The exact test container was removed afterward.
- The coordinated extension release was promoted after explicit approval. Backend image `reviewtrust-backend:d54d597` (image ID `sha256:a9b86a52bbb6be9a5c73ef8b4a8953500a48bec92c643b55332f6e910819b272`) is active under `reviewtrust-api`; the production website is Vercel deployment `dpl_7aX9PnLH59B97mDbMwg7PxdHJ2vS`, aliased to `https://reviewtrust-theta.vercel.app`. No database, model, marketplace, budget or credential settings were intentionally changed, and no provider retrieval was started.
- Post-promotion smoke checks returned HTTP 200 for `/`, `/extension`, `/analyze`, `/history`, `/dashboard`, `/compare`, `/evaluation`, `/login`, `/register`, and `/profile`. The same-origin health rewrite reports both model and MongoDB ready. The extension session endpoint returns the expected unauthenticated 401 (not 404), and a production CORS preflight permits the stable extension origin, POST, and the `content-type` header. `/extension` contains the extension heading and Brave/Chrome guidance. The production ZIP downloads as `application/zip`, has ten runtime files, passes ZIP integrity, and matches the local artifact SHA-256 `2d4e14dac7d6411821261c8ca877132acef21c8d196f8290c7abff665ab32226`.
- Azure's existing SSH rule was updated by the owner to the current client `/32`; strict-host-checked SSH with the existing key then succeeded. Read-only inspection verified host `reviewtrust-vm`, active systemd service `/etc/systemd/system/reviewtrust-api.service`, and service env-file path `/etc/reviewtrust/preview.env`. No environment values were read.
- Before promotion, `reviewtrust-api` was running `reviewtrust-backend:4551817` with image ID `sha256:d5c4d19c100aaee34103de995687bd122de50fe71d7f64af3d7a229ee8693ec7`. Its OCI revision label was `6650e6a0720fa6b48b300588fba2862a6e37b629`, and it lacked extension routes. The internal health endpoint was ready. Model artifacts were mounted read-only at `/app/backend/artifacts`; datasets and snapshots were mounted read-only from the empty directory. Those mount paths and `/etc/reviewtrust/preview.env` were preserved across the rollout.
- Host inventory showed 55 GiB disk available and 2.5 GiB memory available at inspection; the running API had a 3 GiB memory limit and used about 582 MiB then. The local build candidate was built from the `d54d597e152f1cb73a68457616326156c14e3153` worktree as `reviewtrust-backend:d54d597` (image ID `sha256:a9b86a52bbb6be9a5c73ef8b4a8953500a48bec92c643b55332f6e910819b272`). Candidate inspection confirmed the expected extension routes, stable extension ID default, and non-root UID `10001`. It remains local and was not transferred or deployed.
- The deployed environment has no explicit `REVIEWTRUST_EXTENSION_ID`; the promoted backend uses the matching code default verified against the source and packaged manifest key. The stable extension route was checked without credentials and correctly rejected access. No provider retrieval or credits were used.
- Rollback protection: before restart, copied the exact active systemd unit to `/etc/reviewtrust/rollback-browser-extension-d54d597/reviewtrust-api.service` and recorded the pre-release image ID. The active unit changed only its single image reference. The verified backend rollback is image ID `sha256:d5c4d19c100aaee34103de995687bd122de50fe71d7f64af3d7a229ee8693ec7` with that saved unit. Vercel rollback is deployment `dpl_G4Z9xoHMs1AsgC5ucdD81wJqpdeo`. The older `8937fbd` image remains, but its archived service snapshots point to different old tags and were not used.
- Actual Brave account sign-in, live history contents, and clicking an exact saved dashboard result still require the user's manual extension interaction. No billable analysis was run. Chrome extension-profile verification also remains pending.
- The v1.0.0 feature release was at `d54d597e152f1cb73a68457616326156c14e3153`; its CI passed. Remote `main` remains at `8e7f46e72ae15908638bdc7426d21e8c4bf3a642`, and the original checkout's pre-existing `deploy/production.env.example` change remains untouched.

### Promotion and rollback

1. Production promotion was approved and completed from release source `d54d597e152f1cb73a68457616326156c14e3153`. Backend was deployed first, then the frontend, using the existing VM and Vercel project.
2. No new analysis or provider retrieval was started; readiness and the extension route were checked without credentials. Preserve MongoDB records, fitted models, provider credentials, budgets, and existing marketplace routing.
3. If rollback is needed, restore the saved pre-release systemd unit and backend image ID `sha256:d5c4d19c100aaee34103de995687bd122de50fe71d7f64af3d7a229ee8693ec7` together, then restore Vercel deployment `dpl_G4Z9xoHMs1AsgC5ucdD81wJqpdeo`. Keep the database, model mounts, and budget counters intact.

## Extension sign-in hotfix v1.0.1

### Root cause

- A real Brave 158.1.100.59 extension service worker sent `GET` requests without an `Origin` header, while `POST` requests included the exact `chrome-extension://jnidcblgjlgpekhpjgeljhfnifikjagd` Origin. A loopback-only HTTP fixture recorded only whether Origin was present and matched; it logged no header values or credentials.
- Through the production Vercel rewrite, an invalid dummy-token `GET /extension/session` returned HTTP 403 with no matching CORS response, while an invalid dummy-code token-exchange `POST` reached the backend and returned the expected HTTP 401 with the extension Origin accepted. These requests used no real account credential, code, verifier, or provider endpoint.
- The backend rejected the missing Origin before bearer-token validation. The extension then deleted its stored session on either 401 or 403, turning a request-policy rejection into a sign-in loop; popup refresh also replaced the first error message.

### Hotfix changes

- Read-only extension `GET`/`HEAD` requests may omit Origin because Chromium extension service workers do so. They still require a valid scoped bearer token; if Origin is present it must match exactly. Token exchange, revocation, and all other mutations still require the exact configured extension Origin. CORS remains restricted to the configured extension ID.
- The worker clears a session only after HTTP 401, not 403. Authentication errors retain only a safe stage, status, timestamp, and user-facing message; popup errors are no longer immediately overwritten by a refresh.
- PKCE verifier/state retry data is stored in `chrome.storage.session` for at most the two-minute authorization lifetime, allowing sign-in to resume after a service-worker restart without persisting the verifier to disk.
- The extension manifest and website Extension page now identify v1.0.1. The reproducible package is `public/downloads/reviewtrust-extension-1.0.1.zip`.

### Verification

| Check | Observed outcome |
| --- | --- |
| Browser request headers | Actual Brave extension service-worker GET omitted Origin; POST included the exact extension Origin. Values were reduced to presence/match booleans. |
| Pre-hotfix production probe | The missing-Origin session GET returned 403, while a dummy token-exchange POST with the extension Origin reached validation. No account login, code issuance, or provider retrieval was performed. |
| Extension tests | `npm run test:extension`: 16/16 passed, including 401/403 credential handling, persistent diagnostics, token-exchange failure/retry, expired transactions, and PKCE session-storage survival across worker restart. |
| Backend CORS test | One test passed in the existing local backend image with container networking disabled; exact-origin preflight succeeds and a different extension origin is rejected. |
| MongoDB auth integration | The focused PKCE/scope/ownership/idempotency test passed against a disposable MongoDB 4.4.29 container bound to loopback and removed after the run. It verifies missing-Origin read access with a valid bearer, rejects wrong-Origin reads, and rejects missing-Origin token exchange/revocation. |
| Frontend | `npm run typecheck` and `npm run build`: passed. A first concurrent typecheck raced Next.js route-type generation; rerunning after the successful build passed. |
| Package | v1.0.1 ZIP contains 10 runtime files, only the production host permission, no tests/development files, and is deterministic (SHA-256 `d75299fe3068c5877cb981971ac8c4fb07ec252536f188d860b9102bf7f11bbd`). |
| Chrome profile | Not verified: the local Chrome 158 command-line profile did not load the unpacked extension. Actual Brave website account approval and shared history still require a user-driven test. |

### Production deployment and verification

| Check | Observed outcome |
| --- | --- |
| GitHub CI | Push workflow `47826285142` for `b424e36da6e4eed263fe144f49392281ca201e8b` passed all jobs, including extension packaging, frontend typecheck/build, backend tests, and Compose validation. Existing GitHub Actions emitted a Node.js 20 deprecation warning. |
| Backend | Promoted first on the existing VM as `reviewtrust-backend:b424e36`, image ID `sha256:6d69c6301e6ca1e72d4d94006c4e5739278680ae4a412f7c290380d079d9f852`. `reviewtrust-api` is active; `/api/health` reports `modelReady=True` and `mongoReady=True`. |
| Production auth probe | Through `/api/reviewtrust`, session GET without Origin or a bearer returns 401; token POST without Origin returns 403; a dummy token POST with the configured extension Origin passes the Origin guard and returns 400 for its intentionally invalid redirect. No real credentials, codes, verifiers, or provider endpoints were used. |
| Frontend and ZIP | Vercel production deployment `dpl_GaQUaZM5eeDj1ANSXbkoWp7FnFN6` is READY and aliased to `https://reviewtrust-theta.vercel.app`. `/extension` and `/downloads/reviewtrust-extension-1.0.1.zip` return HTTP 200. The ZIP is `application/zip` and matches the committed artifact SHA-256 `d75299fe3068c5877cb981971ac8c4fb07ec252536f188d860b9102bf7f11bbd`. |
| Rollback | Immediate v1.0.0 backend target `reviewtrust-backend:d54d597` (image ID `sha256:a9b86a52bbb6be9a5c73ef8b4a8953500a48bec92c643b55332f6e910819b272`) and its systemd unit are saved under `/etc/reviewtrust/rollback-browser-extension-v1.0.0/`. The v1.0.0 Vercel deployment `dpl_7aX9PnLH59B97mDbMwg7PxdHJ2vS` remains READY. |
| Preserved resources | The API's read-only model/artifact, dataset, and snapshot mounts and existing `/etc/reviewtrust` configuration files remain unchanged. No database, model, marketplace, budget, or provider credential settings were intentionally modified. |

No provider credits were used. Actual Brave sign-in, user account synchronization, and exact saved-dashboard navigation remain pending the user's manual verification; Chrome profile verification is also pending. Production deployment used the existing Azure VM and Vercel project only.

## Marketplace aggregate Gemini summary eligibility

- The user confirmed that marketplace-derived aggregate statistics may be processed through Gemini. The marketplace-specific Gemini allowlist and its configuration have been removed; all existing marketplace URL analyses, including browser-extension analyses, use the same explicit-generation flow as the dashboard and comparison views.
- Marketplace summaries always use aggregate mode, regardless of `GEMINI_ALLOW_USER_REVIEW_TEXT`. Gemini receives the sample size, sentiment and classification counts, experimental trust score, original and adjusted ratings, rating distribution, and calculated pattern counts. Review text, translations, review IDs, product names and URLs remain local.
- Historical archives and unsupported input sources remain ineligible. Manual, CSV and synthetic demo behavior, account-scoped caching, comparison summaries, exports, rate limits, and the existing transient-error handling remain unchanged.
- Focused regressions cover all eight supported marketplace labels, browser-extension and external URL analyses, aggregate-only payload contents, historical-source exclusion, cached results, and dashboard/comparison API paths. The MongoDB-backed summary API test verifies account isolation, cache reuse, comparison summaries, exports and deletion for an extension-generated analysis.
- Complete backend suite: 86 tests ran; 67 passed and 19 were skipped because optional pinned research, model, archive or IndicTrans2 assets are absent. Tests used a disposable MongoDB 4.4.29 container bound to loopback; it was removed after the run. `npm run typecheck` and `npm run build` passed, including all 14 application routes.
- Gemini request and response behavior was exercised with mocked provider calls. No live Gemini request or provider retrieval was made, and no credits were consumed.
- Initial Gemini-summary rollout: backend image `reviewtrust-backend:fb828cb` (`sha256:63134c4ab6c7133730b153426447fca5e2c8c45241a9fdc3bce7ff7189a872d8`) passed an isolated loopback health check with the existing production configuration and read-only mounts, then was promoted under `reviewtrust-api`. An earlier promotion attempt did not pass its health window and automatically restored the prior image before the isolated check; its cause was not established. The later Gemini generation hotfix and current image are documented below.
- Vercel production deployment `dpl_5UfY66QQpo74uxJYC4P6iZfWkjPy` is READY and aliased to `https://reviewtrust-theta.vercel.app`. The live `/extension` page and `/downloads/reviewtrust-extension-1.0.1.zip` both returned HTTP 200. The ZIP is `application/zip`, contains the expected 10 extension files with no secrets or development dependencies, and matches SHA-256 `d75299fe3068c5877cb981971ac8c4fb07ec252536f188d860b9102bf7f11bbd`.
- At the initial rollout, the rollback target was backend image `reviewtrust-backend:b424e36` (`sha256:6d69c6301e6ca1e72d4d94006c4e5739278680ae4a412f7c290380d079d9f852`) with its saved systemd unit, and Vercel deployment `dpl_GaQUaZM5eeDj1ANSXbkoWp7FnFN6`. The later release supersedes that backend rollback target.
- At the initial rollout, no Gemini generation or marketplace retrieval was run in production. A live provider test and its outcome are recorded below.

## Gemini provider incident and production hotfix

- Production `GEMINI_MODEL` was `gemini-3.6-flash`. The authenticated Gemini model-list API returned HTTP 200 and listed that model with `generateContent` support, proving the configured key was accepted and the model was supported. A real request returned HTTP 503 `UNAVAILABLE` with the provider message that the model was experiencing high demand. This was not an authentication failure, 429 quota/rate-limit response, or request timeout. The configured key value was never displayed or logged.
- A live call to the existing `gemini-3.1-flash-lite` default also returned HTTP 503. `gemini-3.5-flash-lite` is listed as generation-capable and completed real generation with the production key. A live aggregate review-summary call through the production backend code then returned a schema-valid summary with provider `Gemini`, model `gemini-3.5-flash-lite`, and 374 total tokens.
- The previous cache stored local fallback summaries for five minutes. Subsequent POSTs for the same analysis reused that fallback instead of retrying the provider. The backend now ignores and removes legacy fallback cache entries and does not persist newly generated local fallbacks; successful Gemini summaries remain owner-scoped and cached. The existing per-account generation limits are unchanged.
- A separate live response-validation issue was also reproduced: a generated choice did not match the key-only allowlist and was rejected after generation. The prompt now explicitly requests option keys, and validation normalizes only exact supplied descriptions back to their keys; unknown or duplicate choices remain rejected.
- `GEMINI_MODEL` defaults and both environment examples now use `gemini-3.5-flash-lite`. Production configuration was updated without displaying credentials. A protected rollback copy of the previous service unit and environment is at `/etc/reviewtrust/rollback-gemini-generation-42c1d65/`.
- The hotfix is active as `reviewtrust-backend:42c1d65`, image `sha256:0c21683059a5ccd9a1f3575f05ef2fabb7e0f8f03d755f0d184660439234449a`. Local production health reports model and MongoDB ready. The frontend is unchanged; Vercel remains at `dpl_5UfY66QQpo74uxJYC4P6iZfWkjPy`.
- Focused backend tests passed (9 tests) using disposable loopback MongoDB 4.4.29, including a regression proving that an old cached fallback does not block a later Gemini retry. GitHub CI run `47853243454` passed.
- The live generation verification used aggregate-only synthetic metrics and did not retrieve marketplace reviews. The shared browser was signed out, and the user was unavailable to sign in, so the authenticated dashboard rendering could not be manually confirmed in that browser. The production summary function itself was verified to return provider `Gemini`, not `ReviewTrust local fallback`.

## Website and browser extension UI/UX redesign

- Implemented the unified dark (`#101114`, `#18191E`, `#22242B`, `#30323B`, `#F4F4F5`, `#A1A1AA`) and light (`#F8F9FC`, `#FFFFFF`, `#EFF1F5`, `#E2E4EA`, `#18181B`, `#626570`) design system in `app/globals.css`, `tailwind.config.ts`, `tailwind.config.js`, and `extension/popup.css` using primary accent `#6366F1` (WCAG AA interactive primary `#5658EA` and theme-adjusted semantic text tokens `--positive-text`, `--warning-text`, `--negative-text`).
- Added reusable UI primitives under `components/ui/` (`Alert`, `Badge`, `Button`, `Card`, `EmptyState`, `Input`, `Skeleton`, `Tooltip`), `lib/cn.ts`, `components/charts/ChartParts.tsx`, and `components/ConfirmDialog.tsx`.
- Introduced `components/AppShell.tsx` (single DOM `ThemeToggle`, `232px` sidebar on workspace/research routes, responsive horizontal sub-navigation below `lg`, minimal header on public/auth routes) and updated shared presentation components (`Navbar.tsx`, `Footer.tsx`, `ThemeProvider.tsx`, `ThemeToggle.tsx`, `AISummary.tsx`, `ReviewLanguage.tsx`, `AccountForm.tsx`, `ArchiveCatalog.tsx`, and `AccountGate` inside `context/AccountContext.tsx`).
- Redesigned all 13 website routes (`/`, `/analyze`, `/processing`, `/dashboard`, `/compare`, `/history`, `/evaluation`, `/review/[id]`, `/extension`, `/extension/authorize`, `/profile`, `/login`, `/register`) and the `380px` extension popup (`extension/popup.html`, `extension/popup.css`, `extension/popup.mjs`). Added `minWidth={0}` and `initialDimension` alongside explicit numeric height and `isAnimationActive={false}` on Recharts `<ResponsiveContainer>` charts so dashboard, comparison, and evaluation bar charts paint deterministically across navigation and theme changes. Final extension popup refinements removed the redundant provider-availability banner, duplicate signed-in body strip, and separate partial-sample warning banner (retaining compact `assessed` coverage in the card footer and full coverage/warning details on `/dashboard`), while sharpening CTA button visibility.
- Strictly preserved read-only modules relative to commit `430554a`: zero modifications to `backend/`, ML artifacts, `cutoff 49`, `lib/{api,auth,comparison,screening}.ts`, `extension/{service-worker.mjs,marketplaces.mjs,manifest.json}`, `scripts/`, `package.json`, or `package-lock.json`. Documented the system in `docs/DESIGN_SYSTEM.md` and `docs/UI_REDESIGN_PLAN.md`.

### Redesign verification and test results

| Check | Observed outcome |
| --- | --- |
| TypeScript & Next.js build | `npm run typecheck` (`tsc --noEmit`) and `NEXT_TELEMETRY_DISABLED=1 REVIEWTRUST_API_ORIGIN=http://127.0.0.1:8000 npm run build` (`next build --webpack`) passed for all 14 routes. |
| Frontend prototype regressions | `npm run test:engine` (9/9 passed), `npm run test:consistency` (all assertions passed), and `node --import tsx scripts/verifyTestCases.mjs` (10/10 passed). |
| Browser extension tests & package | `npm run test:extension` passed 16/16 tests. `npm run package:extension` produced deterministic 10-file `public/downloads/reviewtrust-extension-1.0.1.zip` across consecutive builds (`sha256sum` matched `20efc94028f3672db3e64a07b4d846ccbf5a980b83d229a2a6873b5d144d55ce`), with zero secrets or dev files. |
| Backend unit & integration tests | `REVIEWTRUST_TEST_MONGO_URI=mongodb://127.0.0.1:27029 .venv/bin/python -m unittest discover -s backend/tests -v` ran 88 tests in 55.554s against a disposable `mongo:4.4.29` container (removed on exit): `OK (skipped=19)` (optional local research/archive/model/IndicTrans2 assets absent in CI worktree). |
| Live server integration | `node scripts/testLiveServer.mjs` against FastAPI + built `next start` passed all 11 routes plus `/api/reviewtrust/health` (`{"modelReady":true,"mongoReady":true}`), `/api/reviewtrust/evaluation`, anonymous session, and protected 401 checks. |
| Headless Chrome CDP visual audit | Audited `1440px`, `1024px`, `768px`, and `390px` viewports across dark and light modes (`68 checks, 0 issues`): zero horizontal overflow (`scrollWidth <= clientWidth`), non-zero rendered Recharts bar geometries on `/dashboard`, `/compare`, and `/evaluation`, working keyboard `Enter` theme toggling, and all 6 extension popup states (`signed-out`, `ready`, `in-progress`, `completed` dark/light, `unsupported`). |
