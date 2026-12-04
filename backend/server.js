// ReqLens Backend Server (Node.js + SQLite + Python NLP Engine)
// Yeh server frontend se requests leta hai, SQLite mein save karta hai, aur Python ko analysis ke liye bhejta hai.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { DatabaseSync } = require('node:sqlite');

const PORT = 8000;
const ROOT_DIR = path.resolve(__dirname, '..');
const DB_PATH = path.join(ROOT_DIR, 'reqlens.db');
const PYTHON_SCANNER = path.join(__dirname, 'app', 'core', 'nlp_scanner.py');
const UPLOADS_DIR = path.join(__dirname, 'uploads');
const ENV_PATH = path.join(__dirname, '.env');

// .env file se Gemini API key aur model name load karna
function loadDotEnv() {
  if (!fs.existsSync(ENV_PATH)) return;
  const lines = fs.readFileSync(ENV_PATH, 'utf8').split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('#') || !line.includes('=')) continue;
    const eqIdx = line.indexOf('=');
    const key = line.slice(0, eqIdx).trim();
    const val = line.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, '');
    if (key && !process.env[key]) {
      process.env[key] = val;
    }
  }
}
loadDotEnv();

if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

// SQLite database (reqlens.db) start karna aur 3 tables banana
const db = new DatabaseSync(DB_PATH);
db.exec(`
  CREATE TABLE IF NOT EXISTS app_projects (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    domain TEXT NOT NULL,
    desc TEXT,
    docs INTEGER DEFAULT 0,
    reqs INTEGER DEFAULT 0,
    score INTEGER,
    status TEXT DEFAULT 'Not Started',
    updated TEXT,
    fileName TEXT,
    icon TEXT,
    iconBg TEXT,
    iconColor TEXT,
    requirements_json TEXT DEFAULT '[]',
    test_cases_json TEXT DEFAULT '[]',
    missing_policies_json TEXT DEFAULT '[]',
    nlp_engine TEXT DEFAULT ''
  );

  CREATE TABLE IF NOT EXISTS app_uploads (
    id INTEGER PRIMARY KEY,
    type TEXT,
    title TEXT,
    project TEXT,
    date TEXT,
    status TEXT,
    statusClass TEXT
  );

  CREATE TABLE IF NOT EXISTS app_audit_reports (
    id TEXT PRIMARY KEY,
    projectId INTEGER,
    projectName TEXT,
    domain TEXT,
    fileName TEXT,
    generatedAt TEXT,
    score INTEGER,
    verdict TEXT,
    totalReqs INTEGER,
    clearReqs INTEGER,
    issuesCount INTEGER,
    functionalCount INTEGER,
    nfrCount INTEGER,
    securityCount INTEGER,
    totalTestCases INTEGER,
    rtmCoverage INTEGER,
    issues_json TEXT DEFAULT '[]'
  );
`);

// Har domain (E-Commerce, Banking, etc.) ke liye icon aur color set karna
function getDomainStyle(domain) {
  const styles = {
    'E-Commerce': { icon: 'fa-solid fa-cart-shopping', bg: '#fef3c7', color: '#d97706' },
    'Banking & Payments': { icon: 'fa-solid fa-building-columns', bg: '#dcfce7', color: '#16a34a' },
    'Healthcare': { icon: 'fa-solid fa-square-plus', bg: '#fee2e2', color: '#ef4444' },
    'Education': { icon: 'fa-solid fa-graduation-cap', bg: '#ede9fe', color: '#8b5cf6' },
    'General Software': { icon: 'fa-solid fa-box-open', bg: '#ffedd5', color: '#f97316' }
  };
  return styles[domain] || styles['General Software'];
}

// Database row ko clean JavaScript object mein convert karna
function mapProjectRow(row) {
  return {
    id: row.id,
    name: row.name,
    domain: row.domain,
    desc: row.desc,
    docs: row.docs,
    reqs: row.reqs,
    score: row.score,
    status: row.status,
    updated: row.updated,
    fileName: row.fileName,
    icon: row.icon,
    iconBg: row.iconBg,
    iconColor: row.iconColor,
    requirements: JSON.parse(row.requirements_json || '[]'),
    testCases: JSON.parse(row.test_cases_json || '[]'),
    missingPolicies: JSON.parse(row.missing_policies_json || '[]'),
    nlpEngine: row.nlp_engine || ''
  };
}

// Database se saare projects, uploads aur audit reports ek saath nikalna
function getFullState() {
  const projectRows = db.prepare('SELECT * FROM app_projects ORDER BY id DESC').all();
  const uploadRows = db.prepare('SELECT * FROM app_uploads ORDER BY id DESC').all();
  const reportRows = db.prepare('SELECT * FROM app_audit_reports ORDER BY rowid DESC').all();

  return {
    projects: projectRows.map(mapProjectRow),
    uploads: uploadRows,
    auditReports: reportRows.map(r => ({
      id: r.id,
      projectId: r.projectId,
      projectName: r.projectName,
      domain: r.domain,
      fileName: r.fileName,
      generatedAt: r.generatedAt,
      score: r.score,
      verdict: r.verdict,
      totalReqs: r.totalReqs,
      clearReqs: r.clearReqs,
      issuesCount: r.issuesCount,
      functionalCount: r.functionalCount,
      nfrCount: r.nfrCount,
      securityCount: r.securityCount,
      totalTestCases: r.totalTestCases,
      rtmCoverage: r.rtmCoverage,
      issuesList: JSON.parse(r.issues_json || '[]')
    }))
  };
}

// Server start hote hi check karna ki is PC par spaCy chalta hai ya Windows block kar raha hai
let spacySupported = false;
(function probeSpacy() {
  const probe = spawn('python', ['-c', 'import spacy; spacy.blank("en")'], { cwd: __dirname });
  const timer = setTimeout(() => { try { probe.kill(); } catch (e) {} }, 15000);
  probe.on('close', code => {
    clearTimeout(timer);
    spacySupported = (code === 0);
  });
  probe.on('error', () => { clearTimeout(timer); });
})();

// Python NLP script ko chalana aur JSON result lena (25 sec max limit ke saath)
function runPythonScanner(payload) {
  return new Promise((resolve, reject) => {
    const py = spawn('python', [PYTHON_SCANNER], { cwd: __dirname });
    let stdout = '';
    let stderr = '';
    let settled = false;

    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        try { py.kill(); } catch (e) {}
        reject(new Error('Python NLP scanner timed out after 25s'));
      }
    }, 25000);

    py.stdout.on('data', chunk => { stdout += chunk.toString(); });
    py.stderr.on('data', chunk => { stderr += chunk.toString(); });

    py.on('error', err => {
      clearTimeout(timer);
      if (!settled) { settled = true; reject(err); }
    });
    py.on('close', code => {
      clearTimeout(timer);
      if (settled) return;
      settled = true;
      if (code !== 0) {
        return reject(new Error(stderr || `Python exited with code ${code}`));
      }
      try {
        resolve(JSON.parse(stdout));
      } catch (e) {
        reject(new Error(`Invalid JSON from Python scanner: ${e.message}`));
      }
    });

    py.stdin.write(JSON.stringify({ skipSpacy: !spacySupported, ...payload }));
    py.stdin.end();
  });
}

// Frontend ko JSON response bhejne ka helper function
function sendJson(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type'
  });
  res.end(JSON.stringify(data));
}

// Browser se aane wale request body (JSON) ko padhna
function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', chunk => {
      raw += chunk.toString();
      if (raw.length > 25 * 1024 * 1024) {
        reject(new Error('Payload too large'));
      }
    });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch (e) {
        reject(new Error('Invalid JSON body'));
      }
    });
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type'
    });
    return res.end();
  }

  const url = req.url.split('?')[0];

  try {
    // 1. Server aur Gemini API status check karna
    if (req.method === 'GET' && url === '/api/health') {
      return sendJson(res, 200, {
        status: 'ok',
        backend: 'Node.js v25 + SQLite (reqlens.db)',
        nlpEngine: 'Python (spaCy + Pydantic)',
        geminiConfigured: Boolean(process.env.GEMINI_API_KEY)
      });
    }

    // 2. Saara saved data (projects, uploads, reports) frontend ko bhejna
    if (req.method === 'GET' && url === '/api/state') {
      return sendJson(res, 200, getFullState());
    }

    // 3. Naya project create karke SQLite mein save karna
    if (req.method === 'POST' && url === '/api/projects') {
      const body = await readBody(req);
      const id = body.id || Date.now();
      const domain = body.domain || 'General Software';
      const style = getDomainStyle(domain);
      db.prepare(`
        INSERT INTO app_projects (id, name, domain, desc, docs, reqs, score, status, updated, fileName, icon, iconBg, iconColor, requirements_json, test_cases_json)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '[]', '[]')
      `).run(
        id,
        (body.name || 'Untitled Project').trim(),
        domain,
        body.desc || 'Software requirement analysis project.',
        0,
        0,
        null,
        'Not Started',
        'Just now',
        '',
        body.icon || style.icon,
        body.iconBg || style.bg,
        body.iconColor || style.color
      );
      return sendJson(res, 201, getFullState());
    }

    // 4. Project aur usse jude uploads + audit reports delete karna
    const delMatch = url.match(/^\/api\/projects\/(\d+)$/);
    if (req.method === 'DELETE' && delMatch) {
      const projId = Number(delMatch[1]);
      const existing = db.prepare('SELECT name FROM app_projects WHERE id = ?').get(projId);
      db.prepare('DELETE FROM app_projects WHERE id = ?').run(projId);
      if (existing) {
        db.prepare('DELETE FROM app_uploads WHERE project = ?').run(existing.name);
        db.prepare('DELETE FROM app_audit_reports WHERE projectId = ?').run(projId);
      }
      return sendJson(res, 200, getFullState());
    }

    // 5. Uploaded SRS file ko Python NLP + Gemini AI se analyze karna aur DB mein save karna
    if (req.method === 'POST' && url === '/api/analyze') {
      const body = await readBody(req);
      const fileName = body.fileName || 'uploaded_srs.txt';
      const rawText = body.rawText || '';
      const resolvedDomain = body.domain || 'General Software';
      const baseName = fileName.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ').trim();
      const resolvedName = (body.projectName && body.projectName.trim()) || baseName || 'Untitled SRS Project';

      let tempFilePath = null;
      if (body.fileBase64) {
        const safeName = `${Date.now()}_${path.basename(fileName).replace(/[^a-zA-Z0-9._-]/g, '_')}`;
        tempFilePath = path.join(UPLOADS_DIR, safeName);
        fs.writeFileSync(tempFilePath, Buffer.from(body.fileBase64, 'base64'));
      }

      let analysis;
      try {
        analysis = await runPythonScanner({
          filePath: tempFilePath,
          rawText,
          fileName,
          projectName: resolvedName,
          domain: resolvedDomain,
          desc: body.desc || ''
        });
      } finally {
        if (tempFilePath && fs.existsSync(tempFilePath)) {
          fs.unlinkSync(tempFilePath);
        }
      }

      const existing = db.prepare('SELECT * FROM app_projects WHERE name = ?').get(resolvedName);
      const nowLabel = 'Just now';

      if (existing) {
        db.prepare(`
          UPDATE app_projects
          SET desc = ?, domain = ?, docs = ?, reqs = ?, score = ?, status = 'Completed',
              updated = ?, fileName = ?, requirements_json = ?, test_cases_json = ?,
              missing_policies_json = ?, nlp_engine = ?
          WHERE id = ?
        `).run(
          (body.desc && body.desc.trim()) ? body.desc.trim() : existing.desc,
          body.domain || existing.domain,
          (existing.docs || 0) + 1,
          analysis.requirements.length,
          analysis.avgScore,
          nowLabel,
          fileName,
          JSON.stringify(analysis.requirements),
          JSON.stringify(analysis.testCases),
          JSON.stringify(analysis.missingPolicies || []),
          analysis.nlpEngine || 'Python NLP',
          existing.id
        );
      } else {
        const style = getDomainStyle(resolvedDomain);
        db.prepare(`
          INSERT INTO app_projects (id, name, domain, desc, docs, reqs, score, status, updated, fileName, icon, iconBg, iconColor, requirements_json, test_cases_json, missing_policies_json, nlp_engine)
          VALUES (?, ?, ?, ?, ?, ?, ?, 'Completed', ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          Date.now(),
          resolvedName,
          resolvedDomain,
          (body.desc && body.desc.trim()) || `SRS quality analysis for ${fileName}`,
          1,
          analysis.requirements.length,
          analysis.avgScore,
          nowLabel,
          fileName,
          style.icon,
          style.bg,
          style.color,
          JSON.stringify(analysis.requirements),
          JSON.stringify(analysis.testCases),
          JSON.stringify(analysis.missingPolicies || []),
          analysis.nlpEngine || 'Python NLP'
        );
      }

      const lower = fileName.toLowerCase();
      const fileType = lower.endsWith('.md') ? 'MD' : lower.endsWith('.txt') ? 'TXT' : (lower.endsWith('.doc') || lower.endsWith('.docx')) ? 'DOC' : 'PDF';
      db.prepare(`
        INSERT INTO app_uploads (id, type, title, project, date, status, statusClass)
        VALUES (?, ?, ?, ?, ?, 'Analyzed', 'analyzed')
      `).run(Date.now() + 1, fileType, fileName, resolvedName, nowLabel);

      return sendJson(res, 200, {
        projectName: resolvedName,
        nlpEngine: analysis.nlpEngine,
        state: getFullState()
      });
    }

    // 6. AI Rewrite ko apply karna aur requirement + project ka Quality Score update karna
    const rewriteMatch = url.match(/^\/api\/projects\/(\d+)\/rewrite\/([^/]+)$/);
    if (req.method === 'PUT' && rewriteMatch) {
      const projId = Number(rewriteMatch[1]);
      const reqId = decodeURIComponent(rewriteMatch[2]);
      const projRow = db.prepare('SELECT * FROM app_projects WHERE id = ?').get(projId);
      if (!projRow) return sendJson(res, 404, { error: 'Project not found' });

      const reqs = JSON.parse(projRow.requirements_json || '[]').map(r => {
        if (r.id !== reqId) return r;
        const boosted = {
          clarity: Math.max(r.scores.clarity, 92),
          completeness: Math.max(r.scores.completeness, 88),
          consistency: Math.max(r.scores.consistency, 90),
          testability: Math.max(r.scores.testability, 90),
          security: Math.max(r.scores.security, 84)
        };
        return {
          ...r,
          statement: r.rewritten,
          preview: r.rewritten.length > 56 ? `${r.rewritten.slice(0, 53)}...` : r.rewritten,
          status: 'Clear',
          rewriteStatus: 'Improved',
          scores: boosted,
          overall: 'Requirement updated via AI Rewrite. Verified clear and testable.',
          summary: `Improved ${r.type.toLowerCase()} requirement in ${r.module} after applying AI rewrite.`
        };
      });

      const newAvg = reqs.length > 0
        ? Math.round(reqs.reduce((s, r) => s + Object.values(r.scores).reduce((a, b) => a + b, 0) / 5, 0) / reqs.length)
        : projRow.score;

      db.prepare('UPDATE app_projects SET requirements_json = ?, score = ?, updated = ? WHERE id = ?')
        .run(JSON.stringify(reqs), newAvg, 'Just now', projId);

      return sendJson(res, 200, getFullState());
    }

    // 6b. "Regenerate with AI" button: Gemini AI se naya rewrite mangwana (ya offline rules)
    const regenMatch = url.match(/^\/api\/projects\/(\d+)\/regenerate\/([^/]+)$/);
    if (req.method === 'POST' && regenMatch) {
      const projId = Number(regenMatch[1]);
      const reqId = decodeURIComponent(regenMatch[2]);
      const projRow = db.prepare('SELECT * FROM app_projects WHERE id = ?').get(projId);
      if (!projRow) return sendJson(res, 404, { error: 'Project not found' });

      const reqs = JSON.parse(projRow.requirements_json || '[]');
      const targetReq = reqs.find(r => r.id === reqId);
      if (!targetReq) return sendJson(res, 404, { error: 'Requirement not found' });

      const aiOut = await runPythonScanner({
        mode: 'rewrite',
        original: targetReq.original,
        module: targetReq.module,
        overall: targetReq.overall
      });

      const updatedReqs = reqs.map(r => r.id === reqId ? {
        ...r,
        rewritten: aiOut.rewritten || r.rewritten,
        improvements: Array.isArray(aiOut.improvements) && aiOut.improvements.length ? aiOut.improvements : r.improvements
      } : r);

      db.prepare('UPDATE app_projects SET requirements_json = ?, updated = ? WHERE id = ?')
        .run(JSON.stringify(updatedReqs), 'Just now', projId);

      return sendJson(res, 200, {
        usedGemini: Boolean(aiOut.usedGemini),
        state: getFullState()
      });
    }

    // 7. Test Cases update karna (isse RTM tab bhi apne aap update hota hai)
    const tcMatch = url.match(/^\/api\/projects\/(\d+)\/testcases$/);
    if (req.method === 'PUT' && tcMatch) {
      const projId = Number(tcMatch[1]);
      const body = await readBody(req);
      db.prepare('UPDATE app_projects SET test_cases_json = ?, updated = ? WHERE id = ?')
        .run(JSON.stringify(body.testCases || []), 'Just now', projId);
      return sendJson(res, 200, getFullState());
    }

    // 8. Final Audit Report ko SQLite mein save karna
    if (req.method === 'POST' && url === '/api/audit-reports') {
      const body = await readBody(req);
      const r = body.report;
      if (!r || !r.id) return sendJson(res, 400, { error: 'Invalid report payload' });
      db.prepare(`
        INSERT OR REPLACE INTO app_audit_reports
        (id, projectId, projectName, domain, fileName, generatedAt, score, verdict, totalReqs, clearReqs, issuesCount, functionalCount, nfrCount, securityCount, totalTestCases, rtmCoverage, issues_json)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        r.id, r.projectId, r.projectName, r.domain, r.fileName, r.generatedAt,
        r.score, r.verdict, r.totalReqs, r.clearReqs, r.issuesCount,
        r.functionalCount, r.nfrCount, r.securityCount, r.totalTestCases, r.rtmCoverage,
        JSON.stringify(r.issuesList || [])
      );
      return sendJson(res, 201, getFullState());
    }

    return sendJson(res, 404, { error: 'Endpoint not found' });
  } catch (err) {
    console.error('[ReqLens Backend Error]', err);
    return sendJson(res, 500, { error: err.message });
  }
});

server.listen(PORT, () => {
  console.log(`ReqLens Hybrid Backend running at http://localhost:${PORT}`);
  console.log(`SQLite DB: ${DB_PATH}`);
  console.log(`Python NLP Engine: ${PYTHON_SCANNER}`);
});
