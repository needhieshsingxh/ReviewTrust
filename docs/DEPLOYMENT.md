# ReviewTrust academic deployment

ReviewTrust has two deployment modes. Use a signed-in loopback demonstration for the pinned Amazon.com research archive and an HTTPS deployment for authorized manual, CSV and snapshot analysis. The live Amazon India and Flipkart adapters remain subject to source authorization. Historical results carry posting dates and aggregate provenance.

## Host and service sizing

| Component | Starting size for a small academic deployment |
| --- | --- |
| Host | Debian 12 x86-64 on its stock 6.1 kernel, 4 vCPU, 8 GiB RAM and 40 GiB SSD. Use an AVX2-capable host that meets MongoDB's CPU requirements, such as Intel Haswell or later Core. |
| FastAPI | One persistent Python 3.12 worker, two CPU threads available to IndicTrans2, and the existing 3 GiB Compose container limit. Mount the fitted models and optional translator read-only. |
| Next.js | One persistent Node 24 standalone server. Budget 1 GiB of host RAM. The same-origin rewrite uses the private FastAPI service. |
| MongoDB | The Compose digest resolves to MongoDB 8.0.38 for the tested image architecture. Use a private persistent volume, allocate 2 GiB of host RAM for a small pilot, and measure database growth before scaling. |
| Host and TLS proxy | Leave the remaining 2 GiB of host RAM for the OS, page cache and reverse proxy. Run image builds separately from the served workload if memory is constrained. |

The RAM assignments for Next.js, MongoDB and the host are pilot budgets. The API's 3 GiB setting is a container limit. The sizing is not a measured production capacity guarantee. The API's deployed concurrency is three local analyses and one local translation task per worker. The archive index and translator are per process, so adding workers multiplies memory and cold initialization. Avoid autoscaling by request for the translator. The test machine lacks AVX. Its disposable MongoDB 4.4.29 instance was used only for verification. Use a supported database in production. [MongoDB production notes](https://www.mongodb.com/docs/v8.0/administration/production-notes/) · [Docker Compose installation](https://docs.docker.com/compose/install/linux/)

## HTTPS deployment steps

1. Check out the intended release commit from `final-year-v2`. On the host install Docker Engine, the Compose plugin, and the `acl` package. Keep the checkout, private artifacts and Compose environment accessible only to the deployment team.
2. In a fresh checkout, initialize the volume mount directories and an owner-only environment file on a POSIX filesystem (keeping secrets outside non-POSIX mounts such as `fuseblk`/NTFS). If keeping the file in `~/.config/reviewtrust/.env.production`, set `REVIEWTRUST_BACKEND_ENV_FILE` in that file to its exact path.

   ```sh
   install -d backend/artifacts backend/datasets backend/snapshots
   install -d -m 700 ~/.config/reviewtrust
   install -m 600 deploy/production.env.example ~/.config/reviewtrust/.env.production
   ```

3. Edit `~/.config/reviewtrust/.env.production`. Set `REVIEWTRUST_PUBLIC_ORIGIN` to the actual browser-facing HTTPS origin, with no trailing slash, and set `REVIEWTRUST_BACKEND_ENV_FILE` to the file's exact path. Generate independent URL-safe random values for `REVIEWTRUST_MONGO_ROOT_PASSWORD` and `REVIEWTRUST_MONGO_APP_PASSWORD` using `openssl rand -hex 32` twice. Retain port `3000` unless the host already uses it. Leave marketplace authorization flags blank unless the selected feed is approved. If deploying behind a host TLS reverse proxy that overwrites client forwarding headers before forwarding to `127.0.0.1:3000`, set `REVIEWTRUST_TRUSTED_PROXIES` (for example `127.0.0.1/8,::1/128,172.16.0.0/12` on Docker Compose) so unauthenticated rate limits isolate per-client IPs; leave it blank if upstream headers are not sanitized.
4. Put the two trusted fitted model files in a directory outside the repository and export its absolute path as `TRUSTED_ARTIFACT_DIR`. Build and provision the assets. The code verifies the pinned hashes. Omit `--indic` if local translation will be unavailable on that deployment. Keep `backend/datasets` empty for HTTPS deployments.

   ```sh
   docker compose --env-file ~/.config/reviewtrust/.env.production config --quiet
   docker compose --env-file ~/.config/reviewtrust/.env.production build
   docker compose --env-file ~/.config/reviewtrust/.env.production run --rm --no-deps \
     --user "$(id -u):$(id -g)" \
     --volume "$TRUSTED_ARTIFACT_DIR:/trusted:ro" \
     --volume "$PWD/backend/artifacts:/app/backend/artifacts:rw" \
     --entrypoint python api -m backend.release_assets --artifact-dir /trusted --indic
   sudo setfacl -R -m u:10001:rX backend/artifacts
   docker compose --env-file ~/.config/reviewtrust/.env.production up -d --wait
   ```

   The runtime API service reads its files as UID `10001`. The read ACL allows it to use the checkpoint without opening the asset directory to other users. Keep MongoDB and the API port unpublished. The database initializer runs only on an empty volume. Rotate credentials using MongoDB's account procedures for an existing database.
5. Terminate TLS at the host proxy and forward the requested domain to `127.0.0.1:3000`. Keep `127.0.0.1:3000` and the API port unreachable from external interfaces. Pass the browser `Host` and HTTPS scheme, overwrite (do not blindly append) client-supplied `X-Forwarded-For` / `X-Real-IP` headers at the TLS boundary if `REVIEWTRUST_TRUSTED_PROXIES` is configured, and set the upstream read timeout to at least `125s`, above the app's `120s` rewrite timeout. Keep query strings and request bodies out of access logs. The frontend and API remain same-origin from the browser's perspective.
6. Check readiness and confirm the active model and cutoff.

   ```sh
   curl -fsS https://YOUR_HOST/api/reviewtrust/health
   curl -fsS https://YOUR_HOST/api/reviewtrust/evaluation | jq '{selectedModel, activeScreening}'
   ```

   Readiness returns HTTP 200 with `modelReady` and `mongoReady` true. Verify the active Amazon Logistic Regression rule and cutoff 49 before admitting users. If MongoDB was unavailable at startup, restore it and repeat the readiness check. Readiness retries index setup with a bounded wait. Run a private manual analysis and open its saved history and exports as a deployment smoke test.
7. Configure optional integrations on the backend. For Google sign-in, add the exact HTTPS origin and the redirect ending in `/api/reviewtrust/auth/google/callback` to the OAuth Web application, then set `GOOGLE_OAUTH_CLIENT_ID` and `GOOGLE_OAUTH_CLIENT_SECRET`. While Google's OAuth publishing status is Testing, add the authorized Google accounts as test users. Set `GEMINI_API_KEY` if enabling permitted summaries. Keep external review-text processing flags false unless the project and source are approved for it. Restart the API after environment changes.

## Local historical archive

The author's research README expressly offers the ZIP to study review characteristics and assess detection methods. The repository MIT license covers its software and documentation wording. The separately hosted CSV ZIP contains no license document granting reuse of underlying customer review text. The reviewed materials did not establish rights for a public or shared hosted archive. For a shared institutional deployment, obtain documented authorization covering the data sources and hosted analysis, retention, access and aggregate reporting, with institutional review as applicable. The current backend keeps its loopback restriction in either case. [Author release](https://github.com/bretthollenbeck/fake-reviews-data) · [Repository license](https://github.com/bretthollenbeck/fake-reviews-data/blob/main/LICENSE)

For the approved local demonstration, bind both services to loopback, use the exact loopback browser origin, and do not publish that instance through a proxy or tunnel. Install the verified archive with the existing `--archive` option. Sign in and open Analyze after startup to prime the optional index. Readiness checks the fitted classifier and initialized MongoDB. Archive construction and optional translation are lazy. Historical review text stays in the local ZIP and process memory, and saved history and exports contain aggregate results. Current storefront or review availability is outside the archive.

For a host without AVX, connect the native Python and Node services to a supported private MongoDB server over TLS. Follow the native startup commands in the README and set `REVIEWTRUST_MONGO_URI` to the private URI. The bundled MongoDB service requires compatible CPU hardware. [Local setup](../README.md#run-a-local-demonstration)

## Marketplace release controls

Confirm a source-use basis before setting a production marketplace allowlist. Use a restricted provider token, set daily spend limits, and keep the native Apify acknowledgement and completed-run settings out of the production configuration. Compose forces the local pilot off. For an authorized Flipkart EnrichedNow feed, configure `ENRICHEDNOW_AUTHORIZED_MARKETPLACES=flipkart`. A licensed Apify task remains a separate route. At HTTPS termination, enable HSTS for the application host after confirming that the production callback and HTTPS routing work. [Provider configuration](../README.md#input-formats-and-marketplace-access)

During upgrades, check readiness before enabling traffic. It installs the owner-and-product uniqueness index that coalesces live requests. If a previously submitted paid job has an uncertain outcome, fails unexpectedly after starting the provider request, or is cancelled mid-run, ReviewTrust retains the MongoDB job lock (`active: true`, `reconciliationRequired: true`) and preserves provider reconciliation fields (`providerRunId`, `providerStatus`, `providerCostUsd`, `providerUnits`) until expiry so a repeat request cannot create a second charge during reconciliation. Check its provider run history before retrying.

On a low-resource demonstration machine, finish image builds before the demo and allow the background startup warmup (`REVIEWTRUST_INDIC_WARMUP=true`) to complete (or open the local archive catalog once and analyze `backend/tests/fixtures/multilingual_reviews.json`). Concurrent local translations share a bounded queue (`4`) and wait within their shared `55`-second budget for the single translator slot. Any rows that time out or fail translation remain explicitly `unassessed` and stay visible in analysis coverage.
