# ReqLens

**An AI-Powered Requirement Intelligence & Software Quality Assurance Platform**

ReqLens scans Software Requirements Specification (SRS) documents (`.pdf`, `.docx`, `.md`, `.txt`) before development begins to detect ambiguous wording, rule contradictions, and missing security/operational policies, rewrites flagged requirements using **Google Gemini AI** (with deterministic IEEE-29148 fallback), computes a 5-metric Quality Score (`0–100`), synthesizes Test Cases & a Requirements Traceability Matrix (RTM), and exports PDF Audit Reports.

---

## Tech Stack

- **Frontend:** React 18 (JSX + Babel), Custom CSS, FontAwesome 6, Chart.js
- **Backend:** Node.js (`node:http`, `node:sqlite`, `node:child_process`) + Python NLP Worker
- **NLP & Validation:** `spaCy`, Regular Expressions (`Regex`), `Pydantic`, `pypdf`, `python-docx`
- **Generative AI:** Google Gemini REST API (`gemini-3-flash-preview`)
- **Database:** SQLite (`reqlens.db`)

---

## Project Structure

```text
├── start.bat                  # 1-click Windows launcher (Backend + Frontend)
├── frontend/
│   ├── index.html
│   ├── app.js                 # React SPA (Projects, Upload, Analysis, AI Rewrite, Test Cases, RTM, Reports)
│   └── style.css
├── backend/
│   ├── server.js              # Node.js REST API + SQLite persistence
│   ├── .env.example           # Copy to .env and add your GEMINI_API_KEY
│   └── app/core/
│       └── nlp_scanner.py     # Python NLP, scoring, test synthesis & Gemini AI engine
├── datasets/                  # Sample multi-domain SRS datasets (E-Commerce, Banking, Healthcare)
└── diagrams/                  # System Architecture, Workflow, ER & Use Case diagrams
```

---

## Getting Started

1. **Configure Gemini API (Optional — offline fallback works without a key):**
   - Copy `backend/.env.example` to `backend/.env` and add your key from [Google AI Studio](https://aistudio.google.com/apikey):
     ```env
     GEMINI_API_KEY=your_api_key_here
     GEMINI_MODEL=gemini-3-flash-preview
     ```

2. **Install Python dependencies (if needed):**
   ```bash
   pip install pydantic pypdf python-docx
   ```

3. **Run with 1 click (Windows):**
   - Double-click `start.bat` — launches the backend (`http://localhost:8000`), frontend (`http://localhost:3000`), and opens ReqLens in your browser.

   **Or run manually in two terminals:**
   ```bash
   node backend/server.js
   python -m http.server 3000 --directory frontend
   ```
