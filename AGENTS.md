# ReviewTrust engineering guidance

- Keep Next.js App Router, TypeScript, Tailwind and Recharts at the repository root. FastAPI owns input validation, authentication, analysis, persistence and exports.
- Preserve the fitted Amazon and Ott models, pinned evaluation artifacts, the Amazon cutoff of 49 and supplementary heuristics unless the task explicitly changes the research methodology.
- Detect review language before scoring. Run the existing English classifier on verified English inputs or usable translations. Keep unassessed reviews outside rating, sentiment, and screening aggregates, and disclose coverage. Keep historical and marketplace text local, including provider fallbacks and reports.
- Keep all analysis routes, job status, history, review detail and exports scoped to authenticated account IDs in MongoDB. Reviews are embedded in analysis records. Deletes must include the account owner in the database filter. A legacy browser token can establish ownership only through the explicit one-time claim endpoint.
- Keep the browser on the same origin as the Next.js API rewrite. Use server-issued HTTP-only cookies and validate the configured Origin on private mutations. Keep credentials server-side. Document any new settings in `.env.example` and the README.
- Use only authorized marketplace feeds. Preserve automatic URL, permitted CSV, snapshot and manual input paths. Keep provider transport, billing limits and provenance intact. Treat simulated provider responses as regression coverage.
- Run applicable backend tests with `REVIEWTRUST_TEST_MONGO_URI`, prototype regressions, frontend type checks and the production build. Verify desktop and mobile workflows when changing the interface. Record actual outcomes in `docs/IMPLEMENTATION_STATUS.md`.
- Keep secrets, user review data, provider responses, research corpora, fitted models and generated dependencies out of Git.
- Keep the original prototype on `main`. Use `final-year-v2` for the release checkpoint and preserve the public research files, model fingerprints and licensing disclosures. Deploy with a locked dependency set, private database, read-only trusted model mounts, and the exact configured HTTPS origin.
