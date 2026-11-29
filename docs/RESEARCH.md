# Research validation

## Dataset selection

| Candidate | Availability and rights | What the labels measure |
| --- | --- | --- |
| **Hollenbeck release, March 2026** | The authors' direct CSV ZIP was downloaded and verified. The repository carries the MIT license and the README explicitly offers the release for classifier and feature research. The ZIP has no separate license for the underlying customer review text. The project uses the release locally for research and publishes aggregate metrics. | The source dates campaigns from observed seller recruitment posts and provides rule-labeled or behavior-classified reviewers. A campaign establishes product-level evidence of recruitment. The individual review targets in this study are proxies. A verified purchase, where available from a marketplace, verifies a transaction and says nothing about compensation. |
| **Salminen et al. / joolsa** | The GitHub README points to a public OSF deposit. The OSF API listed a 15,324,616-byte CSV and CC BY 4.0 for the deposit. | The authors generated roughly 20,000 reviews with GPT-2 and paired them with roughly 20,000 original Amazon texts. `CG` identifies generation and `OR` identifies original texts presumed human and authentic by the authors. This is an authorship benchmark. |
| **lievgarcia Amazon Reviews on Kaggle** | The listing is indexed, but the direct page and unauthenticated download returned HTTP 404 from the verification environment. This review could not verify an upstream data license, the original annotation process, or current downloadable files. | The source is cited as supplying fake/real labels. Their rationale and any connection to confirmed deceptive transactions remain unverified. |

Sources for provenance and rights. [Hollenbeck release and license](https://github.com/bretthollenbeck/fake-reviews-data) · [He et al. study on recruitment](https://doi.org/10.1073/pnas.2211932119) · [He et al. market study](https://doi.org/10.1287/mksc.2022.1353) · [Overgoor et al. on recruited reviewers](https://ssrn.com/abstract=5156231) · [Salminen author repository](https://github.com/joolsa/FakeReviews) · [OSF dataset and license metadata](https://api.osf.io/v2/nodes/tyue9/) · [Kaggle listing](https://www.kaggle.com/datasets/lievgarcia/amazon-reviews)

The Amazon release was selected because the product text and dates come from a marketplace and the recruitment evidence is linked to real seller campaigns. It also provides ASIN and reviewer IDs for group isolation. The underlying studies distinguish undisclosed paid five-star reviews from disclosed incentive programs such as providing a free product for an unrestricted review. Neither the Amazon proxies nor the GPT-2 labels establish that a particular customer review was fraudulent.

The selected file is `public_reviews_dataset_cleaned.csv` in the March 2026 ZIP. Its archive SHA-256 is `d8021fa8adb8664324eee2645d14a740e182ec778ef2be423f804a5fa4c5e7a8`. The author release corrected removal flags after June 15, 2020 and reports removing roughly 75,000 records with missing labels and review IDs. ReviewTrust does not use removal status as a label. The release supplied 381,734 rows. [Download and training commands](../README.md#run-a-local-demonstration)

For manual inspection of the excluded Kaggle option, sign in to Kaggle and open the cited listing. If a Download control is available, inspect its data card and license, then download the listed archive. If Kaggle still returns 404, request a copy and label documentation from the publisher. Access to this file is unnecessary to reproduce ReviewTrust's selected study.

## Amazon experimental protocol

1. Require a text body of 1–8,000 characters, a review ID, a reviewer ID, an ASIN, a review date and an observed campaign date. Use five-star reviews on both sides of the match. Recruit-linked positives carry the authors' reviewer seed flag and were posted on or after the first observed recruitment date. Earlier five-star comparisons come from reviewers the authors' classifier screened as honest, with the fake flags clear and no positive seed evidence anywhere in the release. The broad filter found 14,562 positive and 2,701 comparison candidates. There were zero screened five-star comparisons after the observed start, so a same-period benchmark using those labels was infeasible before any model fitting. The pre-start comparators included 68 honest seeds.
2. Reject normalized texts with conflicting proxy labels and retain one row per normalized text and review ID. Remove 79 conflicting rows, 48 duplicate texts and six tokenless rows. For each ASIN, take equal numbers per class from the eligible reviews nearest the observed date, breaking ties by review ID. This left 3,058 matched rows. Review text on either side of the date can reflect different product versions or purchasing periods. Campaign onset and reviewer classification remain imperfect. The authors’ screening supplies proxies and may use information from outside a ReviewTrust partition. Group isolation applies to ReviewTrust model fitting and cannot make those labels independent review-level annotations.
3. Assign products to five stratified group folds with seed 42. Reserve one for test and one for validation. For overlapping reviewers, retain records in the partition containing the most rows for that reviewer, with seeded hash ties. This removed another 170 rows. The audit confirmed zero shared ASINs, reviewer IDs, review IDs, or normalized texts across partitions. Unknown parent/variant and seller relationships and near-duplicate wording can still cross partitions.
4. Fit each unigram/bigram TF-IDF pipeline only on training subsets. Use four ASIN-grouped cross-validation calibration folds and remove fit rows whose reviewers appear in the corresponding calibration fold. The four folds removed 49, 52, 58 and 45 author-overlap rows. Fit a sigmoid calibrator to training-only out-of-fold base scores and refit the base vectorizer and estimator on the full training partition. Text is the only inference feature. The product forest uses 120 trees, depth at most 24 and at least two rows per leaf. The other classifier settings follow the baseline.
5. Select using validation average precision (AP), with F1 and accuracy as tie-breakers. AP measures ranking across thresholds and is compared with the dummy and Ott model on the same Amazon validation examples. Report threshold metrics using the calibrated binary decision at 0.5 and include AP and Brier score in the machine-readable results. Evaluate the test partitions after choosing the candidate. Brier values evaluate the matched-cohort labels. Population prevalence and marketplace calibration are unknown.

| Partition | Reviews | ASINs | Reviewers | Comparison | Recruitment-linked |
| --- | ---: | ---: | ---: | ---: | ---: |
| Train | 1,716 | 324 | 1,606 | 877 | 839 |
| Validation | 555 | 102 | 550 | 292 | 263 |
| Test | 617 | 114 | 594 | 322 | 295 |

## Amazon results and deployment

Logistic Regression led the Amazon candidates on validation AP with **57.35%**, ahead of Random Forest at 56.84%, the Ott SVM at 49.48%, and Dummy at 47.39%. The product logistic model is the default for research use. The forest achieved the highest test AP and F1. The deployment choice follows validation selection. [Complete Amazon study results](AMAZON_EVALUATION_RESULTS.json)

| Calibrated classifier | Validation AP | Test accuracy | Test precision | Test recall | Test F1 | Test AP | Test confusion matrix `[[TN, FP], [FN, TP]]` |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| Dummy | 47.39% | 52.19% | 0.00% | 0.00% | 0.00% | 47.81% | `[[322, 0], [295, 0]]` |
| Naive Bayes | 54.39% | 59.48% | 56.48% | 66.44% | 61.06% | 57.99% | `[[171, 151], [99, 196]]` |
| **Logistic Regression** | **57.35%** | **61.75%** | **59.25%** | **64.07%** | **61.56%** | **62.43%** | `[[192, 130], [106, 189]]` |
| Linear SVM | 55.70% | 59.48% | 57.63% | 57.63% | 57.63% | 59.49% | `[[197, 125], [125, 170]]` |
| Random Forest | 56.84% | 62.56% | 59.30% | 69.15% | 63.85% | 66.22% | `[[182, 140], [91, 204]]` |

### Cross-domain comparison

Applied both fitted models to both test partitions without refitting or changing thresholds. Normalized overlap between either model's source training text and the opposite test partition was zero. The two test domains measure different positive outcomes, so this experiment compares transfer between datasets and label definitions jointly.

| Training domain | Test domain | Reviews | Accuracy | Precision | Recall | F1 | AP |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Ott hotels | Ott hotels | 319 | 84.95% | 85.90% | 83.75% | 84.81% | 93.87% |
| Amazon products | Ott hotels | 319 | 51.10% | 51.08% | 59.38% | 54.91% | 52.58% |
| Ott hotels | Amazon products | 617 | 52.19% | 50.00% | 29.15% | 36.83% | 48.87% |
| Amazon products | Amazon products | 617 | 61.75% | 59.25% | 64.07% | 61.56% | 62.43% |

On the same Amazon test examples, the product model improved accuracy by 9.56 percentage points and positive F1 by 24.73 points. The comparison provides evidence for domain-specific training against these proxies. It leaves accuracy on ordinary Amazon reviews, Amazon India, and Flipkart unmeasured.

### Historical hybrid experiment

Ran the app's exact 65/35 scoring code on all 617 Amazon test reviews. The inputs included 19,518 dated reviews in 142 ASIN-specific, chronological app-sized batches for the heuristic context. Context excludes reviewers assigned to train or validation and normalized text shared with those measured partitions. Each labeled test review appears in its own batch once. Predictions compare against the same reviewer-based proxies.

| Method at cutoff 70 | Accuracy | Precision | Recall | F1 | AP | Confusion matrix `[[TN, FP], [FN, TP]]` |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| ML only | 52.35% | 54.55% | 2.03% | 3.92% | 62.43% | `[[317, 5], [289, 6]]` |
| Heuristics only | 51.38% | 30.77% | 1.36% | 2.60% | 47.72% | `[[313, 9], [291, 4]]` |
| 65/35 hybrid | 51.86% | 0.00% | 0.00% | 0.00% | 59.77% | `[[320, 2], [295, 0]]` |

The hybrid caught **0 of 295** recruitment-linked test reviews at the app cutoff of 70. At cutoff 50 it caught 3 with 1.95% F1. At the app cutoffs, 220 of the positive proxy reviews fell into Likely Genuine and 75 into Uncertain. The fusion reduced AP relative to text alone, so this experiment gives no evidence of a benefit for the prescribed weights or thresholds. Reviewer behavior and campaign timing contributed to proxy construction, so heuristic agreement can be circular. The file lacks payment confirmation and verified-purchase flags. The study does not validate the hybrid for fraud detection.


## Preserved Ott hotel baseline


The preserved baseline uses the Deceptive Opinion Spam Corpus v1.4 compiled by Myle Ott and colleagues. It contains 1,600 English reviews of 20 Chicago hotels, balanced across truthful/deceptive and positive/negative groups. The `deceptive` label identifies instructed fictitious reviews written by Mechanical Turk contributors. The `truthful` label identifies reviews obtained from travel and review sites under the corpus authors' selection criteria. The original files use CC BY-NC-SA 3.0. No source reviews or trained weights are distributed with this repository. [Positive corpus paper](https://aclanthology.org/P11-1032/) · [Negative corpus paper](https://aclanthology.org/N13-1053/) · [Corpus license](https://creativecommons.org/licenses/by-nc-sa/3.0/)

The full v1.4 release is read from the pinned mirror documented in the README. The logical corpus SHA-256 is `c55b0844ae46f612369f647dc6ea83aa0f19c523dd67b1439319980f39c6ce25`. The digest covers the canonical JSON sequence of source text, class and hotel key before deduplication. The 169 bundled synthetic reviews serve only as a UI and regression fixture.

### Ott experimental protocol

1. Normalize text with Unicode NFKC, case folding and token extraction to identify exact normalized duplicates before splitting. Keep one row per same-label duplicate and discard every row in a conflicting-label group. This run removed four duplicate rows and found zero label conflicts.
2. Split by hotel with seed 42. Training has 957 reviews from 12 hotels, validation has 320 reviews from four hotels and test has 319 reviews from four different hotels.
3. Fit a separate word unigram/bigram TF-IDF pipeline for each classifier. The vectorizer uses sublinear term frequency, minimum document frequency 2 and at most 20,000 features. Fit each sigmoid calibrator to out-of-fold scores from four grouped folds of the training split. Fit the final base estimator and vectorizer on the full training split. Neither external split enters preprocessing, base fitting or calibration.
4. Select the classifier with the highest validation F1, using validation accuracy to resolve ties. Measure all five calibrated classifiers on the reserved test split after selecting the deployment model. The binary reports use `deceptive` as positive and the standard argmax at inference. Accuracy is the fraction of correct labels. Precision measures how many predicted deceptive reviews carry that label, recall measures how many labeled deceptive reviews were flagged, and F1 is their harmonic mean.

The holdout is hotel-disjoint. Author-level isolation is unavailable because this release lacks author identity metadata suitable for grouping. Exact deduplication does not remove all possible near-duplicate phrasing. Corpus construction differences between solicited and site-sourced reviews can influence classification.

### Ott test results

Linear SVM was selected by validation F1 of 88.96%. Naive Bayes had the highest held-out test F1 among the five reported models. The deployed model follows the validation selection. Uses Python 3.12, scikit-learn 1.6.1 and seed 42. [Full metrics and split membership](EVALUATION_RESULTS.json)

| Calibrated classifier | Validation F1 | Test accuracy | Test precision | Test recall | Test F1 | Test confusion matrix `[[TN, FP], [FN, TP]]` |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| Dummy (most frequent) | 66.67% | 50.16% | 50.16% | 100.00% | 66.81% | `[[0, 159], [0, 160]]` |
| Naive Bayes | 87.38% | 86.83% | 87.82% | 85.63% | 86.71% | `[[140, 19], [23, 137]]` |
| Logistic Regression | 88.33% | 84.95% | 85.90% | 83.75% | 84.81% | `[[137, 22], [26, 134]]` |
| Linear SVM | 88.96% | 84.95% | 85.90% | 83.75% | 84.81% | `[[137, 22], [26, 134]]` |
| Random Forest | 84.08% | 81.50% | 83.44% | 78.75% | 81.03% | `[[134, 25], [34, 126]]` |

## Screening correction and release decision

### Why the original rule missed reviews

The preserved rule was `round(0.65 × ML + 0.35 × heuristic)` at cutoff 70. Zero heuristic points cap the score at 65 even when ML is 100. With 20 heuristic points, reaching a rounded score of 70 requires ML of at least 96.15. At ML 50, even 100 heuristic points produce only 67.5 before rounding. The mixture treated the absence of heuristic points as downward evidence even though metadata could be unavailable and its points are not calibrated probabilities.

In the 555-review Amazon validation partition, **223 of 263 recruitment-linked reviews** and **270 of 292 comparisons** earned zero heuristic points. Temporal cadence could be checked on 554 reviews, but none had enough within-batch reviewer observations for rating concentration or posting velocity. Some temporal and text checks ran without firing. These observations are distinct from an unavailable check and from proof of authenticity. The median positive-proxy ML score was 53.35 and the median legacy score was 36. On these validation labels, the historical cutoff flagged one positive and no comparisons. The published original holdout still records zero positives and two false positives. Its scores were excluded from the new fitting and cutoff selection.

### Validation-only comparison

Reconstructed the original Amazon partitions and checked the training and validation membership digests. Used the existing, frozen Logistic Regression for validation probabilities. Reproduced bounded within-ASIN heuristic contexts for each partition, with 49,693 contextual reviews in 385 train batches and 16,470 reviews in 121 validation batches. The code excludes other partitions' assigned reviewers and exact review IDs or normalized text from the other measured partition. Amazon proxy construction and retrospective batch context remain limitations.

- **ML only** uses the original model score on 0–100. **Heuristics only** uses the existing points.
- **Weighted fusion** considers ML weights 90, 75, 65 and 50 percent. It uses the greater of the original ML score and the weighted mixture. A missing check can never lower the ML score.
- **Learned fusion** fits a nonnegative log-odds residual with L2 coefficient 0.01 for five positive evidence features, using nested product-grouped, author-purged out-of-fold ML scores on the 1,716 training reviews. The features are observed similarity, rating mismatch, promotional or repeated phrasing, unusual reviewer activity and temporal burst. Missing checks add zero evidence and leave the unadjusted ML score intact. The fit excluded dates, reviewer IDs and proxy label signals as direct predictor features.

Before scoring candidates, the rule maximized validation F1 across integer cutoffs 5–95 with precision at least that of ML at 50 (54.18%). Recall, precision and the higher cutoff break ties. A fusion was eligible for release only if both optimized F1 and AP improved over selected ML and the two 95% paired ASIN-bootstrap difference intervals stayed above zero. We used 1,000 resamples of ASINs. These intervals use already-selected cutoffs on the same validation data and are descriptive.

| Validation method | Cutoff | Precision | Recall | F1 | AP | Confusion matrix `[[TN, FP], [FN, TP]]` |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| Historical 65/35 | 70 | 100.00% | 0.38% | 0.76% | 58.71% | `[[292, 0], [262, 1]]` |
| **ML only** | **49** | **54.62%** | **71.86%** | **62.07%** | **57.35%** | `[[135, 157], [74, 189]]` |
| Heuristics only | 20 | 64.52% | 15.21% | 24.62% | 50.43% | `[[270, 22], [223, 40]]` |
| Weighted 90/10 | 49 | 54.76% | 72.24% | 62.30% | 57.49% | `[[135, 157], [73, 190]]` |
| Weighted 75/25 | 49 | 54.76% | 72.24% | 62.30% | 57.79% | `[[135, 157], [73, 190]]` |
| Weighted 65/35 | 49 | 54.76% | 72.24% | 62.30% | 57.88% | `[[135, 157], [73, 190]]` |
| Weighted 50/50 | 49 | 54.60% | 72.24% | 62.19% | 58.12% | `[[134, 158], [73, 190]]` |
| Learned nonnegative residual | 49 | 55.06% | 74.52% | 63.33% | 59.57% | `[[132, 160], [67, 196]]` |

The learned rule flagged seven additional positive proxies and three additional comparisons at its optimum. Its paired AP gain interval ranged from **−0.10 to +4.20 percentage points** and includes zero. Every other fusion also failed the joint comparison. This release uses **ML only at 49** with heuristic evidence shown alongside it. The precision floor excludes cutoff 45, where recall reached 80.61% and precision dropped to 52.48%. Cutoff 55 gave 55.72% precision and 42.59% recall. Compared with the reference cutoff 50, cutoff 49 caught 14 additional positives and flagged nine additional comparisons. [Validation results and precision–recall trade-off](SCREENING_EVALUATION_RESULTS.json)

### Supplemental behavior-only and ROC-AUC audit

Recomputed score rankings on the same 555 frozen validation reviews using the pinned ZIP, Amazon artifact, validation membership and existing fusion coefficients. The behavior-only rule uses 40 points for unusual reviewer activity and 20 for temporal burst, with cutoff 20 to flag either signal. The broader heuristics baseline also uses text cues. This diagnostic audit leaves the prior study results and release cutoff intact.

| Validation method | Cutoff | Precision | Recall | F1 | ROC-AUC | Confusion matrix `[[TN, FP], [FN, TP]]` |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| Text-only Logistic Regression | 49 | 54.62% | 71.86% | 62.07% | 61.66% | `[[135, 157], [74, 189]]` |
| Behavior-only rules | 20 | 69.44% | 9.51% | 16.72% | 52.87% | `[[281, 11], [238, 25]]` |
| Heuristics only, including text | 20 | 64.52% | 15.21% | 24.62% | 53.83% | `[[270, 22], [223, 40]]` |
| Historical 65/35 | 70 | 100.00% | 0.38% | 0.76% | 62.88% | `[[292, 0], [262, 1]]` |
| Weighted 65/35, ML floor | 49 | 54.76% | 72.24% | 62.30% | 62.12% | `[[135, 157], [73, 190]]` |
| Learned nonnegative residual | 49 | 55.06% | 74.52% | 63.33% | 63.11% | `[[132, 160], [67, 196]]` |

The behavior-only rule uses the retrospective product-batch context. The recruitment-based proxy and behavioral context may share signals and leave some checks unavailable. An independent evaluation with verified paid recruitment and representative reviewer and timestamp coverage is outstanding. The frozen external check below uses instructed deceptive writing and cannot establish a behavior-only or hybrid improvement. Reproduce the aggregate audit with `python -m backend.audit_screening --dataset backend/datasets/amazon-2026.csv.zip`. [All fixed operating points and rank metrics](SCREENING_METRICS_AUDIT.json)

The project objectives supplied with the engineering brief are covered by the preserved five-classifier benchmark and this text, behavior and fusion comparison. The audit reports precision, recall, F1, ROC-AUC, average precision and confusion matrices against recruitment-linked proxy labels. An independent hybrid efficacy result and live Amazon India or Flipkart acquisition remain outstanding. The submitted synopsis document was unavailable in this workspace, so the checklist uses the requirements supplied in the project instructions.

### Frozen external check

After the validation decision was recorded, applied the frozen Amazon artifact and cutoff to the authors' public CC BY 4.0 smartphone dataset. Predetermined the same-origin condition using only **Prolific smartphone owners** tasked with truthful or deceptive writing, across both authors' sentiment conditions. Excluded the authors' Amazon-origin rows, whose authenticity is assumed. No eligible row was duplicated or overlapped any normalized text in the Hollenbeck release.

| External method | Reviews | Precision | Recall | F1 | AP | Confusion matrix |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| Frozen release rule at 49 | 1,361 | 48.90% | 58.15% | 53.13% | 48.96% | `[[316, 395], [272, 378]]` |
| Reference ML at 50 | 1,361 | 48.88% | 53.54% | 51.10% | 48.96% | `[[347, 364], [302, 348]]` |

The instructed-deceptive prevalence was 47.76%. AP was close to that baseline. Cutoff 49 flagged 30 more instructed-deceptive reviews and 31 more comparison reviews than cutoff 50. This is a previously unused external transfer check on instructed human writing. The population and labels differ from actual paid marketplace recruitment. We found no suitable independent set with review-level payment confirmation and adequate metadata, so detection of paid reviews remains an exploratory proxy claim. The external results neither select the rule nor validate the experimental product indicators. [External experiment](https://doi.org/10.1371/journal.pone.0277869) · [Author deposit](https://osf.io/29euc/)

## Screening and batch indicators

- In `ml-screening-v2`, the unrounded model output scaled to 0–100 is the review score. Flagging is inclusive at 49 for the exact released Amazon artifact. An alternate artifact, including the preserved Ott model, uses the clearly labeled unvalidated cutoff of 50. The model estimates a corpus-specific proxy, and a below-threshold result leaves authenticity unresolved.
- The **experimental Product Trust Score** is `100 − mean(ML score)` for the submitted batch. It reports the average inverse model signal without adding a threshold-dependent term. The **experimental adjusted rating** is the arithmetic mean of ratings strictly below the cutoff. Trust is unavailable for an empty batch and the adjusted rating is unavailable when no review qualifies. Neither measures product quality or verifies authenticity.
- Heuristic points summarize observed triggers. The review breakdown and reports distinguish insufficient observations from assessed checks with zero points. Temporal analysis requires its dated batch baseline. Reviewer rating concentration requires at least five reviews from that reviewer and velocity requires at least four with dates. Similarity requires another comparable text in the batch. Missing reviewer IDs, dates, or contextual observations leave the ML decision intact. Purchase verification and helpful votes contribute no screening points.
- The text explanation shows up to five terms ranked by absolute local TF-IDF contribution for Logistic Regression and Linear SVM. The binary cutoff uses the full model score. Historical saved analyses and baseline metrics retain their original `hybrid-v1` formulas and bands. API compatibility fields still use the stored historical class names, while current screens and exports display **Below threshold** and **Flagged for review**.

## Product lookup in the historical research archive

The March 2026 Hollenbeck release contains 381,734 review records across 3,389 ASINs. All its archived ASIN URLs and review URLs identify `www.amazon.com`. The authors state that the material may be used to assess fake-review detection methods. The repository's MIT license and the author's research invitation provide no separate grant to redistribute the underlying review text. The local archive mode applies the frozen model and supplementary heuristics to an exact Amazon.com product match. It keeps only aggregate scores, distributions, trends, and source metadata in history and exports. It omits reviewer identity fields from inference. Reviews can overlap fitted model training records. This workflow is a local academic demonstration and provides no new model validation.

The authors describe their original collection as 2019–2020 and identify June 15, 2020 as the last main scrape. The released file includes reviews posted after that date. Exact capture dates are unavailable for individual rows. The interface lists the author's collection period, the March 2026 release, and the posting date range of the specific sample separately. It chooses up to 50 newest usable rows for the exact ASIN, removes repeated review IDs, and makes no marketplace or provider request. [Hollenbeck source and collection notes](https://github.com/bretthollenbeck/fake-reviews-data)

For Flipkart, the CC BY 4.0 Zenodo CSV contains product name, price, rating, review and summary, without a product URL or PID. Mendeley's CC BY 4.0 download includes 27,311 linked Flipkart rows. All 13,574 rows with alphabetic review content have a blank rating in the same row, and the linked files have no capture-date column. The CrawlFeeds free download lists product URLs, review text, and scrape dates, with an average product rating and no individual star rating field. Its published terms allow derived analysis and aggregate sharing. A product average cannot serve as an individual review rating. Names from separate files were not treated as product identifiers. [Zenodo release](https://zenodo.org/records/17612521) · [Mendeley release](https://data.mendeley.com/datasets/8cszh3bwbb/1) · [CrawlFeeds sample schema](https://data.crawlfeeds.com/datasets/flipkart-free-reviews-dataset) · [CrawlFeeds terms](https://crawlfeeds.com/terms)

## Marketplace data provider feasibility

Public terms and pricing checked 28 November 2026. An API key or a provider's marketing statement does not establish rights to collect, keep, analyze or export review text. Follow the applicable marketplace and data supply terms for the specific locale and use.

The ReviewTrust allowlist records the operator's basis for using a live feed. Applicable published terms or a license can supply that basis. An individual agreement is necessary only when the applicable permission requires one or the standard offer lacks the required scope. Flipkart restricts its review-list route directly. Amazon India's Creators API covers the catalog, and the Customer Feedback API provides supported-region insights that exclude India. Flipkart's public affiliate API covers catalogs, offers, and reporting. These self-service options supplied no documented, usable stream of individual Amazon India or Flipkart review bodies for this use. [Amazon Creators API](https://affiliate-program.amazon.in/creatorsapi/docs/en-us/introduction) · [Amazon Customer Feedback API](https://developer-docs.amazon/sp-api/docs/customer-feedback-api) · [Flipkart Affiliate API](https://affiliate.flipkart.com/api-docs/affiliate_index.html) · [Flipkart robots rules](https://www.flipkart.com/robots.txt)

| Option | Credentials and published pricing | Practical assessment |
| --- | --- | --- |
| **Amazon Creators API** | Associates enrollment for the target marketplace, regional partner tag, OAuth credential ID and secret. Amazon lists 10 qualifying sales in 30 days and gives no per-review tariff in the API documentation. | Amazon retired PA-API 5 and the supported Creators API documents catalog lookup, search and variants. There is no documented individual review-text feed for this project. The published Associates license restricts content analysis and model training without express approval. [Prerequisites and endpoints](https://affiliate-program.amazon.com/creatorsapi/docs/en-us/introduction) · [License terms](https://affiliate-program.amazon.com/help/operating/policies) |
| **Amazon SP-API Customer Feedback** | Registered developer, authorized seller or vendor application with appropriate roles. Seller-central private applications require a Professional selling account. No per-review price was verified. | Reports topics, trends and insights from reviews. The documented operations do not supply the individual review stream needed for batch scoring. [Customer Feedback API](https://developer-docs.amazon.com/sp-api/docs/customer-feedback-api) · [Registration](https://developer-docs.amazon/sp-api/docs/sp-api-registration-overview) |
| **Rainforest API for Amazon** | Vendor account and API key. The public Starter offer displays US$83/month billed annually for 10,000 credits, with US$0.0118 per extra credit. | Documents review text, rating, timestamp, helpful votes and verified-purchase fields and lists `amazon.in` as a supported domain. Actual review coverage, pagination, Indian ASIN support for that request type, sampling bias and end-use rights require confirmation. [Product and pricing](https://trajectdata.com/ecommerce/rainforest-api/) · [Locale list](https://docs.trajectdata.com/rainforestapi/product-data-api/reference/amazon-domains) |
| **Flipkart Affiliate API** | Registered affiliate and API token. Published terms specify up to 20 calls/sec and give no per-review tariff. | Product feeds, offers and affiliate reports are documented. A customer review-body endpoint is absent from the public specification. New-account eligibility and credentials were not verified. [Affiliate operations](https://affiliate.flipkart.com/api-docs/af_overview.html) · [Token setup](https://affiliate.flipkart.com/api-docs/af_register.html) · [Usage terms](https://affiliate.flipkart.com/api-docs/af_tou.html) |
| **Scrapingdog Flipkart Product API** | Vendor API key. The product endpoint consumes five credits per successful call. Public pricing lists 100 free credits and Lite at US$40/month for 200,000 credits. | The sample returns review text with the product payload. The docs establish neither complete review pagination nor sufficient reliable metadata for this project. The example is vendor documentation and was not used as retrieved data. Written authorization remains necessary. [Flipkart product documentation](https://www.scrapingdog.com/documentation/flipkart-product-api/) · [Pricing](https://www.scrapingdog.com/pricing/) |
| **Bright Data snapshots** | Vendor account and purchase or contract, with API credentials for automated delivery. Published dataset floor is US$250 per 100,000 records. | Amazon offers a dedicated review dataset. The cited Flipkart catalog offer describes product records and does not establish a dated review-body feed. Both would require verifying exact locale, fields, freshness and rights to use and export the content. [Amazon reviews](https://brightdata.com/products/datasets/amazon/reviews) · [Flipkart catalog](https://brightdata.com/products/datasets/flipkart) |

The research Amazon archive is historical. A provider pilot requires rights for storage, screening and report export, plus a representative response demonstrating review text, dates and stable identifiers for the target locale.

### Apify marketplace integration

Both candidates were reachable with the local server token. The Store marked both Actors under maintenance during the check. Authenticated schema validation accepted the two 20-review product-URL inputs for the builds below with HTTP 200 and `valid: true`. The schema endpoint executes no Actor. No live review rows or runtime output were observed. Prices are listed rates in US dollars as checked on 28 November 2026. [Apify schema endpoint](https://docs.apify.com/api/v2/actor-validate-input-post)

| Actor and inspected build | Input and review data | Price and access decision |
| --- | --- | --- |
| `codingfrontend/amazon-reviews-scraper` 1.1.9 | Accepts `productUrls`, `maxReviewsPerProduct` (1–50), pagination, timeout and optional proxy settings. The documented default dataset has review ID, body, rating, date, product ASIN, and optional verified-purchase flag, helpful votes, reviewer profile and listing statistics. `OUTPUT_SUMMARY` records status, count and whether collection was partial. | US$3.99 per 1,000 review events plus a listed US$0.001 start event. The Actor describes direct HTTP, robots checks and stopping on access barriers. ReviewTrust pins the build, disables the proxy and requires feed authorization before starting it. Product review availability remains unverified. [Actor input and output documentation](https://apify.com/codingfrontend/amazon-reviews-scraper) · [Pricing](https://apify.com/codingfrontend/amazon-reviews-scraper/pricing) |
| `w3crawler/flipkart-reviews-scraper` 1.3.14 | Accepts `mode=productUrl`, `productUrls`, `maxItems` and `maxReviewsPerProduct`. Its documented dataset includes review text, ratings when displayed, certification, votes and selected product metadata. `OUTPUT_SUMMARY` distinguishes complete, partial, no-results and failed retrieval. | US$2.99 per 1,000 review events plus a listed US$0.001 start event. It reads Flipkart review-list pages. Flipkart restricts `/product-reviews/` and review pagination in its robots rules and restricts automated extraction in its consumer terms. A licensed data feed exposed as an Apify task is required. [Actor documentation](https://apify.com/w3crawler/flipkart-reviews-scraper) · [Pricing](https://apify.com/w3crawler/flipkart-reviews-scraper/pricing) · [Flipkart robots rules](https://www.flipkart.com/robots.txt) · [Flipkart terms](https://www.flipkart.com/pages/terms) |

The Zebu Amazon Actor documents India support, review-body and badge fields, and a rate from US$3 per 1,000 results. Its listing describes collecting reviews from marketplace pages. Rainforest documents India support; Bright Data offers an Amazon review dataset whose freshness and terms for this use still need confirmation. Insights Data's Flipkart Actor is listed from US$2.45 per 1,000 results and its documentation explicitly uses the restricted review-list path. Scrapingdog documents a Flipkart product response with review excerpts; its published documentation provides no permission for ReviewTrust's storage and export use. The Flipkart Affiliate API has no documented review-body feed. None of these alternatives supplied a licensed, credentialed feed in this verification. Apify's Store and API authentication establish platform access. The operator must separately verify the marketplace and provider terms. [Zebu Actor](https://apify.com/delicious_zebu/amazon-reviews-scraper-with-advanced-filters) · [Insights Data Actor](https://apify.com/insights_data/flipkart-reviews-scraper) · [Scrapingdog](https://www.scrapingdog.com/documentation/flipkart-product-api/) · [Flipkart Affiliate API](https://affiliate.flipkart.com/api-docs/affiliate_index.html) · [Apify shared responsibility](https://docs.apify.com/security/shared-responsibility)

The capped provider sample is availability-dependent. It may favor prominently displayed reviews, and the listing's review count is separate from the count screened. Reviews missing dates or purchase badges retain unknown metadata. Missing heuristic observations leave the 49/100 Amazon ML screening rule intact. A successful pilot would validate transport and data availability for the pilot products. Claims about field accuracy would still require independent labels. [Configuration and licensed task contract](../README.md#input-formats-and-marketplace-access)

The 29 November 2026 native pilot verified the newer Amazon India Actor's bounded input and current pay-per-event pricing. Apify bills platform usage in addition to the Actor's events. ReviewTrust stopped before launching a paid run because it could not establish a US$0.10 total ceiling. The Amazon India retail terms page returned HTTP 403 during this check and an applicable grant covering collection and downstream project use remains unverified. Flipkart's retail terms restrict automated extraction and the reviewed public Actor describes automated review-list collection. [Diagnostic evidence](IMPLEMENTATION_STATUS.md#local-apify-pilot) · [Apify acceptable use](https://docs.apify.com/legal/acceptable-use-policy) · [Flipkart Terms of Use](https://www.flipkart.com/pages/terms)

#### Alternative live review providers

Checked on 28 November 2026. The two alternative Apify Actors had public builds and neither listing showed a maintenance label. Public Apify metadata gives an indication of recent execution, and a successful Actor status can still yield no usable review data. DataBlue and Scrappa endpoint probes used no credentials and no product input. None of these checks started collection.

| Candidate | Availability and review contract | Pricing and pilot input |
| --- | --- | --- |
| **Apify W3 Amazon India** | Authenticated Actor metadata returned HTTP 200. Latest build `0.1.16`, with 22 of 27 public runs reported as succeeded over 30 days. The Actor requests public Amazon.in pages directly. It describes one row per review with `productAsin`, `reviewId`, text and rating, plus date and badge where available. Its separate summary reports blocked, incomplete, and empty collection. The cap is 50 reviews and 10 pages per product. | Use one `productUrls` entry and `maxReviewsPerProduct: 20` after source access is confirmed. The current listed rates are US$0.00299 per dataset row and US$0.001 per start event. [Actor and schema](https://apify.com/w3crawler/amazon-reviews-scraper) · [Pricing](https://apify.com/w3crawler/amazon-reviews-scraper/pricing) |
| **Apify Smart Albatross Flipkart** | Authenticated Actor metadata returned HTTP 200. Latest build `1.0.3`, with 17 of 19 public runs reported as succeeded over 30 days. It merges the site's separate review lists. Its advertised fields include text, rating, review ID, certified-buyer badge, estimated date and precision, and both listing and reviewed-variant PIDs. The published coverage examples come from the developer's tests. | One `products` entry and `maxReviewsPerProduct: 20` would cap returned results. The price metadata lists US$0.001 per review and US$0.00005 per start event. Flipkart's restrictions rule out this collection route without source authorization. [Actor and schema](https://apify.com/smart_albatross/flipkart-reviews-scraper) · [Pricing](https://apify.com/smart_albatross/flipkart-reviews-scraper/pricing) |
| **DataBlue Amazon and Flipkart** | Both review endpoints returned HTTP 401 without credentials. Each uses a DataBlue Bearer key. Amazon supports an ASIN or URL, domain `amazon.in`, and `limit` from 1 to 50. Check `review_access`, `public_reviews_available`, `partial` and `warnings`. Flipkart supports a PID or URL and `limit` from 1 to 50. It documents the response PID, review comments, ratings, dates, buyer certification, and votes. | For a full sample of 20, published rates are 24 credits for Amazon and 42 for Flipkart. The provider advertises 1,000 one-time signup credits. Use one URL and `limit: 20`. [Amazon endpoint](https://www.datablue.dev/ecommerce/amazon-reviews-api) · [Flipkart endpoint](https://www.datablue.dev/ecommerce/flipkart-reviews-scraper-api) · [Pricing](https://www.datablue.dev/pricing) |
| **Scrappa Flipkart** | The review endpoint returned HTTP 402 without credentials. It accepts a Scrappa `X-API-KEY` and either `url` or `pid`. The response includes `data.id`, review text, rating, review ID, certification, and estimated date precision. The documented example has a row review URL with a different variant PID from the response's top-level PID. Verify returned product association before accepting any row. Scrappa documents up to 100 reviews per sort order and 30 per page. | Use `page=1&per_page=20`. One credit per successful request. The provider advertises 500 free monthly credits after email verification. Published credit packs equate to US$0.20–0.30 per 1,000 calls. [Endpoint and response](https://scrappa.co/docs/flipkart-api/flipkart_reviews) · [Pricing](https://scrappa.co/pricing) |

Apify's Community Actor terms leave third-party rights and Actor due diligence with the customer. W3 explicitly conditions usage on Amazon.in terms and robots guidance. Amazon India's robots file was reachable directly, while the retail Conditions of Use endpoint returned HTTP 403 during the direct check. A robots result does not grant storage or report rights. Flipkart's published terms restrict automated extraction and its robots file disallows the review lists. DataBlue's terms preserve existing customer rights as between the customer and DataBlue, and require source compliance. Scrappa Section 8 permits storing, analyzing and reporting lawfully obtained output in the customer's own app, but expressly leaves third-party content rights and authorization to a separate agreement or other valid basis. Neither API vendor published evidence of a licensed supply for ReviewTrust's use. [Apify Actor terms](https://docs.apify.com/legal/actor-terms-and-conditions) · [Amazon India Conditions of Use](https://www.amazon.in/conditionsofuse) · [Flipkart terms](https://www.flipkart.com/pages/terms) · [Flipkart robots rules](https://www.flipkart.com/robots.txt) · [DataBlue terms](https://www.datablue.dev/legal/terms-of-service) · [Scrappa terms](https://scrappa.co/legal/terms-of-service)

**How to obtain access**

- **Amazon India**. Use the project supervisor's institutional contact details on the Amazon.in Associates support form and ask them to route a request for an academic review-text data feed or approval for the W3 Actor's exact collection route. An Associates account or catalog API key alone does not grant this use. W3 is the first candidate for a pilot if that route is authorized. The existing Apify token can authenticate. A licensed private replacement task can use `APIFY_AMAZON_TASK_ID` under the existing task contract. [Amazon.in contact form](https://affiliate-program.amazon.in/home/contact) · [W3 Actor Issues](https://apify.com/w3crawler/amazon-reviews-scraper/issues)
- **Flipkart**. Ask Scrappa at `hello@marin.sh` whether it can provide the Flipkart endpoint under a separate agreement that covers upstream collection and review-text rights. Ask `api-partner-support@flipkart.com`, or the seller/partner portal's API GA support, to route a request for an approved review-text feed. The published affiliate and seller APIs do not document the needed review-body stream. If Scrappa can provide the required source coverage, register, verify email, then use **Dashboard → API Keys → Create**. A licensed feed can also be deployed as a private Apify task using `APIFY_FLIPKART_TASK_ID`. [Scrappa legal contact](https://scrappa.co/legal/terms-of-service) · [Scrappa API key setup](https://scrappa.co/docs/authentication) · [Flipkart partner contact](https://seller.flipkart.com/api-docs/reports-api-docs/RMAPIOverview.html)
- **One provider for both sites**. Ask `info@datablue.dev` to identify the approved upstream method for each review endpoint and supply the agreement covering both storefronts. If available, create a DataBlue account and copy its API key from the dashboard. The DataBlue and Scrappa keys go in local server-only settings once one provider is selected. The current repository has no native DataBlue or Scrappa adapter. [DataBlue signup](https://www.datablue.dev/signup) · [DataBlue contact and terms](https://www.datablue.dev/legal/terms-of-service)

For each access request, specify the storefront, endpoint or Actor, a 20-review cap per product, private academic screening with a frozen model, private MongoDB retention, and private dashboard and PDF/CSV reports that may include review text. Ask which products or variants are covered, what collection route is approved, which fields and excerpts can be stored or exported, and what retention, deletion, attribution, and redistribution conditions apply. The pilot needs readable review bodies, ratings and verifiable product association. It should omit reviewer names, photos and location.

## Functional multilingual screening

The provider's storefront locale and the review's language are separate fields. The completed Amazon.in diagnostic carried `en-IN` storefront metadata and five international review-country labels. ReviewTrust detects language from the review body, and the synthetic completed-run regression leaves an unsupported-language review unassessed even when the storefront label says English. The real sample's review bodies and screening accuracy remain unverified. [Completed-run evidence](IMPLEMENTATION_STATUS.md#completed-amazon-india-actor-run)

ReviewTrust routes languages before the existing English classifier. Native-script detection and Hindi/Marathi lexical cues are combined with a conservative Romanized Hindi vocabulary and the local `py3langid` model for ambiguous Latin input. The selected translator is the MIT-licensed Adalat AI CTranslate2 port of the IndicTrans2 200M Indic-to-English rotary model, pinned to commit `524aade4f724dccbc6cd5ffb5e3c5c832a2baee4`. The installer verifies six file digests. Inference uses two local CPU threads and INT8 compute. The approximately 856 MB download is excluded from version control. [IndicTrans2 paper](https://openreview.net/forum?id=vfT4YuzAYA) · [Pinned checkpoint](https://huggingface.co/adalat-ai/ct2-rotary-indictrans2-indic-en-dist-200M/tree/524aade4f724dccbc6cd5ffb5e3c5c832a2baee4)

AI4Bharat IndicLID covers native and Romanized Indic languages, but its pooled short-text labels do not establish which tokens in Hinglish should be translated. IndicXlit provides word-level Roman-to-native transliteration. Applying it to every word would also transliterate English product identifiers. The shipped implementation therefore uses a finite, inspectable Hinglish vocabulary and leaves other words unchanged. This limits recall for slang, unseen spelling and heavily code-mixed reviews. Devanagari is shared by Hindi and Marathi, and some Indic scripts are shared with languages outside the configured routes. Script labels and lexical cues are operational estimates. [IndicLID paper](https://aclanthology.org/2023.acl-short.71/) · [IndicXlit](https://github.com/AI4Bharat/IndicXlit)

The evaluation fixture comprises 16 purpose-written reviews in [multilingual_reviews.json](../backend/tests/fixtures/multilingual_reviews.json). Run `python -m backend.tests.test_multilingual` after installing the offline checkpoint. The fixture contains English and nine native-script routes, Hinglish, and one undetermined input. It covers positive, negative, neutral and mixed statements, explicit negation, numerical values and technical terms. The English references express the intended meaning and are separate from the translation output.

| Functional measurement | Observed result |
| --- | --- |
| Routing | 16/16 fixture labels matched. |
| Assessment coverage | 3 assessed directly, 12 translated, 1 unassessed. |
| English model decisions at cutoff 49 | 11/12 translations matched their paired English-reference decisions. Including the direct English cases, 14/15 agreed. |
| Batch time and memory | 30.385 s cold, 0.058 s on a same-owner cache hit and about 1,170 MiB peak process RSS in this run. |
| Authorized Gemini fallback | Translated one purpose-written Hinglish excerpt in 5.61 s when the local model was intentionally unavailable. The same fixture without consent was unassessed. |

| Fixture | Actual local English translation |
| --- | --- |
| Hindi mixed | The battery lasted 2 hours, but the cable does not work. |
| Hinglish technical terms | ANC is good, but USB-C cable does not work. |
| Tamil negative | This cable is not working. |
| Gujarati neutral | The battery is said to last for 3 hours. |
| Telugu neutral | There are 2 cables in the box. |

The Telugu example scored 46.888 on the local translation and 51.813 on the English reference (“There are 2 cables in this box.”). That wording difference crossed the existing cutoff. The Punjabi translation used the stronger phrase “works best,” and the Kannada translation introduced “about.” The numeric and negation checks are guardrails. Semantic fidelity, sentiment analysis, calibration and multilingual fraud detection remain experimentally unvalidated. The reference pairs contain no deception labels and the reported agreement is a functional consistency check.

The new coverage rule leaves two records undetermined among the 50 sampled for archive ASIN `B01LSUQSB0`, so 48 enter the English screening model. All 50 sampled for `B076F5P28T` were assessed. Earlier reports and evaluation artifacts remain historical baselines. Archive outputs keep aggregate coverage and omit originals, translations and unassessed text. Marketplace inputs never use Gemini fallback. Standalone input requires operator configuration and explicit per-batch consent.

## Release checkpoint and artifact handling

The final-year-v2 release retains the pinned Amazon and Ott artifact hashes, the Amazon threshold of 49, and the published evaluation JSON. Release verification installs model files from a trusted local source and checks their digests. It does not rerun training. The Ott dataset is distributed under CC BY-NC-SA 3.0, and the release keeps its attribution and published reproducibility instructions. The Hollenbeck archive keeps historical review text local. Earlier and current archive analyses are research demonstrations. The optional IndicTrans2 checkpoint is MIT licensed and downloaded to an ignored directory. The Git branch contains derived research tables, purpose-written fixtures and synthetic demo reviews. Corpora, fitted weights and provider payloads remain outside Git. [Ott release mirror](https://github.com/fredybotas/Fake-review-detection/tree/0f768e76564ef283e5621539aa5b9c81b2f6fb2a) · [Hollenbeck release](https://github.com/bretthollenbeck/fake-reviews-data) · [IndicTrans2 model license](https://huggingface.co/adalat-ai/ct2-rotary-indictrans2-indic-en-dist-200M)

Reading an archive URL fetches no current marketplace review data. Real Amazon India and Flipkart retrieval still requires an approved provider feed. Browser and API regressions exercise the licensed-source guard and documented synthetic provider fixtures separately from historical analysis.
