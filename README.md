# AI-Based Detection and Analysis of Deceptive Product Reviews for E-Commerce Platforms

> **Final-Year B.Tech Computer Science & Engineering Project Prototype**  
> A transparent, explainable review analysis web application designed for e-commerce reliability evaluation.

---

## 📌 Project Overview

This prototype analyzes product reviews to detect manipulative patterns, bot-generated templates, sentiment inconsistencies, and suspicious reviewer activities. It generates an explainable **Product Trust Score (0–100)** and calculates an **Estimated Adjusted Rating** based on verified genuine customer feedback.

### Core Capabilities:
1. **Product Trust Score (0–100):** Transparent composite reliability index.
2. **Review Credibility Classification:** Categorizes reviews into *Likely Genuine (0–39)*, *Uncertain (40–69)*, and *Suspicious (70–100)*.
3. **Multi-Signal Heuristic Analysis:**
   - **Text Similarity & Duplicates:** Jaccard token and bi-gram overlap clustering.
   - **Sentiment Polarity:** Lexicon-based scoring with negation and intensifier handling.
   - **Rating-Text Mismatch:** Identification of contradictory star ratings vs written reviews.
   - **Temporal Burst Anomalies:** Detection of statistically abnormal review spikes on specific dates.
   - **Reviewer Behaviour & Velocity:** Multi-review posting velocity and rating uniformity.
   - **Promotional Spam & Repetition:** Detection of coupon solicitations and repeated phrases.
4. **Estimated Adjusted Rating:** Dynamic star rating recalculation filtering out flagged anomalous reviews.
5. **Interactive Analytics:** Rating distribution, sentiment breakdown, extracted topic keywords, and filterable review tables.

---

## 🛠️ Technology Stack

- **Framework:** Next.js 14 (App Router) + TypeScript
- **Styling:** Tailwind CSS with CSS Variables supporting persistent **Light & Dark Mode**
- **Icons:** `lucide-react`
- **State Management:** React Context (`AnalysisContext`) + `sessionStorage`
- **Analysis Engine:** Pure deterministic TypeScript modules in `lib/analysis/` (Zero external paid AI APIs, zero Python dependencies for this prototype)

---

## 🚀 How to Run Locally

### 1. Prerequisites
- **Node.js:** v18.0.0 or higher (v20+ recommended)
- **npm:** v9.0.0 or higher

### 2. Installation
```bash
# Clone or navigate to project directory
cd "Final Year Project"

# Install dependencies
npm install
```

### 3. Start Development Server
```bash
npm run dev
```

Open your browser and navigate to:
```
http://localhost:3000
```

### 4. Production Build & Start
```bash
# Create optimized production build
npm run build

# Start production server
npm run start
```

### 5. Run Heuristic Engine Unit Tests
```bash
# Run the 8-suite test pipeline
npm run test:engine

# Run the 169 vs 10 dataset consistency test
npm run test:consistency
```

---

## 🗺️ Application Routes

| Route | Page | Purpose |
|---|---|---|
| `/` | **Home** | Project overview, sample preview card, 3-step workflow, and capability grid |
| `/analyze` | **Analyze** | 3-tab input interface (Manual review editor, CSV drag & drop, Product URL) |
| `/processing` | **Processing** | Honest 8-stage progress pipeline visualizer |
| `/dashboard` | **Dashboard** | Full analysis report: Trust score, adjusted rating, KPI pattern cards, charts, topics, and filterable table |
| `/review/[id]` | **Review Details** | Granular investigation screen with 6 heuristic signal cards and human-readable trigger reasons |

---

## 🎯 Recommended Professor Demonstration Flow

1. **Home (`/`)**:
   - Introduce the project title, problem statement (deceptive reviews on e-commerce platforms), and academic disclaimer.
   - Show the sample Trust Score preview card.
   - Click **"Analyze a Product"**.
2. **Analyze (`/analyze`)**:
   - **Tab 1 (Manual Reviews):** Click **"Load Demo Reviews (15)"** to demonstrate interactive review editing and validation.
   - **Tab 2 (CSV Upload):** Click **"Use Demo CSV (169 Reviews)"** to show CSV schema validation.
   - **Tab 3 (Product URL):** Show the deliberate Phase 2 roadmap guidance explaining planned live scraping.
   - Return to Tab 2 and click **"Analyze CSV Dataset"**.
3. **Processing (`/processing`)**:
   - Watch the 8-stage deterministic progress tracker execute.
4. **Dashboard (`/dashboard`)**:
   - Explain the calculated **Product Trust Score (74/100)** and **Estimated Adjusted Rating (4.1 → 4.4)**.
   - Inspect the **6 Suspicious Pattern KPI Cards** (Duplicates, Mismatches, Temporal Bursts, Unusual Reviewers, Extreme Sentiment, Promotional Phrasing).
   - Show the **Extracted Topic Keywords** (Positive vs Negative).
   - Filter the table by **"Suspicious"** or search for specific terms.
   - Click **"Inspect"** on any flagged review card.
5. **Review Details (`/review/[id]`)**:
   - Walk through the 6 detected heuristic signal cards and the explainable **"Why this review was evaluated"** triggers.
   - Click **"Back to Dashboard"**.
6. **Theme Switcher**:
   - Click the Moon/Sun toggle in the navbar to showcase dark and light themes.

---

## 📋 Limitations & Phase 2 Roadmap

| Current Prototype (Phase 1) | Planned Research System (Phase 2) |
|---|---|
| Deterministic TypeScript heuristic algorithms | Supervised Machine Learning (Scikit-Learn / TF-IDF / SVM / Random Forest) |
| In-memory & `sessionStorage` persistence | MongoDB database with review repository storage |
| Synthetic demo datasets & CSV uploads | Automated marketplace scraping (Amazon / Flipkart) via Headless Chrome |
| Prototype heuristic weights | Scientifically trained and cross-validated research model |

---

## 👥 Team
- Final-Year B.Tech Computer Science & Engineering Team
