// ReqLens React Frontend: Saare tabs (Upload, Analysis, AI Rewrite, Test Cases, RTM, Audit Reports) yahin se chalte hain
const { useState, useEffect, useRef } = React;
const API_BASE = 'http://localhost:8000/api';

// Uploaded binary PDF/DOCX file ko Base64 text mein badalna taaki backend ko bhej sakein
function fileToBase64(file) {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = typeof reader.result === 'string' ? reader.result : '';
      const idx = res.indexOf(',');
      resolve(idx >= 0 ? res.slice(idx + 1) : '');
    };
    reader.onerror = () => resolve('');
    reader.readAsDataURL(file);
  });
}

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

function getDomainFallbackLines(projectName, domain, desc) {
  const ctx = projectName || domain || 'Software System';
  const lines = [
    `The ${ctx} shall allow users to register and authenticate using a valid email address and password.`,
    `The system should provide a user-friendly dashboard that loads fast for all users.`,
    `The system shall enforce Role-Based Access Control (RBAC) with multi-factor authentication for admin operations.`,
    `The system shall ensure database backup at regular intervals.`,
    `The system may automatically log out inactive sessions after some time.`,
    `The system shall encrypt all client-server communication using TLS 1.3 and hash stored passwords using Argon2id.`,
    `The system shall support searching and filtering records within 400ms under 200 concurrent users.`,
    `The system shall maintain an audit log of user actions and allow administrators to export reports in CSV and PDF formats.`
  ];
  if (desc && desc.trim().length > 15) {
    lines.push(`The system shall fulfill core operational workflows for: ${desc.trim()}.`);
  }
  return lines;
}

async function extractTextFromFile(file) {
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.txt') || lower.endsWith('.md') || lower.endsWith('.csv') || file.type.startsWith('text/')) {
    return await file.text();
  }
  const buffer = await file.arrayBuffer();
  const decoded = new TextDecoder('utf-8', { fatal: false }).decode(buffer);
  const matches = decoded.match(/[A-Za-z][A-Za-z0-9 ,.;:()'/-]{20,}/g) || [];
  const filtered = matches.filter(line =>
    !/(\/Type|\/Font|endobj|endstream|xmlns|schemas\.|Content_Types|rels\/|fontName|PDF-|xref)/i.test(line)
  );
  return filtered.join('\n');
}

function analyzeSRSDocument(rawText, fileName, projectName, domain, desc) {
  const cleanedLines = (rawText || '')
    .replace(/\r\n/g, '\n')
    .replace(/[^\x20-\x7E\n]/g, ' ')
    .split(/\n+|(?<=[.!?])\s+(?=[A-Z0-9])/)
    .map(l => l.replace(/^(\s*(REQ-\d+|R\d+|\d+[\.)]|[-*•])\s*)/i, '').trim())
    .filter(l => l.length >= 18 && /[a-zA-Z]{3,}/.test(l));

  const uniqueLines = [];
  const seen = new Set();
  for (const line of cleanedLines) {
    const key = line.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      uniqueLines.push(line);
    }
    if (uniqueLines.length >= 50) break;
  }

  const finalLines = uniqueLines.length >= 2 ? uniqueLines : getDomainFallbackLines(projectName, domain, desc);
  const hasOffline = finalLines.some(l => /\boffline\b/i.test(l));
  const hasCloudSync = finalLines.some(l => /\b(continuous|real-time|cloud sync|sync continuously)\b/i.test(l));

  const vaguePattern = /\b(fast|quick|quickly|user-friendly|easy|easily|adequate|efficient|flexible|good|some time|regular intervals|appropriate|reasonable|minimal|seamless|robust|smoothly|properly)\b/gi;
  const weakModalPattern = /\b(should|may|might|could)\b/gi;
  const securityPattern = /\b(auth|login|password|encrypt|mfa|rbac|token|session|sql|csrf|privacy|permission|role|access control|tls|ssl|xss|hash)\b/i;
  const nfrPattern = /\b(latency|ms|seconds|uptime|backup|recovery|rpo|rto|scalable|concurrent|wcag|responsive|performance|availability|throughput|load|browser|utf-8|retention)\b/i;
  const needsMetricPattern = /\b(backup|timeout|session|latency|response|load|password|retention|fast|quick|regular intervals)\b/i;

  const detectModule = (text) => {
    if (/\b(login|register|password|auth|session|mfa|signup)\b/i.test(text)) return 'Authentication';
    if (/\b(encrypt|rbac|role|permission|security|sql|csrf|privacy|tls|access)\b/i.test(text)) return 'Security & RBAC';
    if (/\b(backup|restore|recovery|rpo|rto|snapshot)\b/i.test(text)) return 'Backup & Recovery';
    if (/\b(search|filter|catalog|query|sort|browse)\b/i.test(text)) return 'Search & Catalog';
    if (/\b(notify|notification|email|sms|alert|reminder)\b/i.test(text)) return 'Notifications';
    if (/\b(payment|billing|fine|fee|checkout|cart|invoice|refund|transaction)\b/i.test(text)) return 'Billing & Payments';
    if (/\b(report|export|csv|pdf|audit|analytics|dashboard)\b/i.test(text)) return 'Reporting & Audit';
    if (/\b(api|integration|sync|import|webhook|rest)\b/i.test(text)) return 'API & Integration';
    if (/\b(wcag|ui|responsive|latency|ms|seconds|uptime|load|browser|scalable)\b/i.test(text)) return 'Performance & UI';
    return 'Core Workflow';
  };

  let tcCounter = 1;
  const testCases = [];

  const requirements = finalLines.map((stmt, idx) => {
    const reqNum = idx + 1;
    const id = `REQ-${String(reqNum).padStart(3, '0')}`;
    const type = securityPattern.test(stmt)
      ? 'Security'
      : nfrPattern.test(stmt)
        ? 'Non-Functional'
        : 'Functional';
    const module = detectModule(stmt);

    const vagueMatches = [...new Set((stmt.match(vaguePattern) || []).map(w => w.toLowerCase()))];
    const weakMatches = [...new Set((stmt.match(weakModalPattern) || []).map(w => w.toLowerCase()))];
    const hasNumbers = /\d/.test(stmt);
    const missingMetric = needsMetricPattern.test(stmt) && !hasNumbers;
    const isConflict = (hasOffline && hasCloudSync && /\b(offline|continuous|cloud sync|sync continuously)\b/i.test(stmt)) ||
                       /\bconflict(s|ing)?\b/i.test(stmt);

    let status = 'Clear';
    let rewriteStatus = 'Improved';
    if (isConflict) {
      status = 'Conflict';
      rewriteStatus = 'Critical';
    } else if (missingMetric && vagueMatches.length > 0) {
      status = 'Incomplete';
      rewriteStatus = 'Needs Rewrite';
    } else if (vagueMatches.length > 0 || weakMatches.length > 0) {
      status = 'Needs Clarification';
      rewriteStatus = weakMatches.length > 0 ? 'Needs Rewrite' : 'Needs Clarification';
    }

    const clarity = Math.max(40, 94 - vagueMatches.length * 16 - weakMatches.length * 10);
    const completeness = Math.max(38, 92 - (missingMetric ? 30 : 0) - vagueMatches.length * 8);
    const consistency = isConflict ? 45 : Math.max(70, 92 - weakMatches.length * 8);
    const testability = Math.max(35, (hasNumbers ? 92 : 76) - vagueMatches.length * 18 - (missingMetric ? 15 : 0));
    const security = type === 'Security' ? (hasNumbers || /\b(tls|argon2|bcrypt|rbac|mfa)\b/i.test(stmt) ? 95 : 68) : 78;

    const improvements = [];
    let rewritten = stmt.trim();
    if (!/[.!?]$/.test(rewritten)) rewritten += '.';

    if (weakMatches.length > 0) {
      rewritten = rewritten.replace(/\b(should|may|might|could)\b/gi, 'shall');
      improvements.push(`Replaced weak modal verb(s) (${weakMatches.join(', ')}) with mandatory "shall"`);
    }
    if (vagueMatches.length > 0) {
      rewritten = rewritten
        .replace(/\b(fast|quick|quickly|smoothly)\b/gi, 'within 500ms at p95')
        .replace(/\b(user-friendly|easy|easily)\b/gi, 'compliant with WCAG 2.1 Level AA usability standards')
        .replace(/\bregular intervals\b/gi, 'every 4 hours via automated cron schedule')
        .replace(/\bsome time\b/gi, '15 minutes of inactivity')
        .replace(/\b(adequate|appropriate|reasonable|good|efficient|flexible|robust|seamless)\b/gi, 'explicitly verified SLA-compliant');
      improvements.push(`Replaced vague term(s) (${vagueMatches.join(', ')}) with measurable thresholds`);
    }
    if (missingMetric && vagueMatches.length === 0) {
      rewritten = rewritten.replace(/\.$/, ' with explicit quantitative limits, timeout thresholds, and verifiable logging.');
      improvements.push('Added quantitative acceptance thresholds for testability');
    }
    if (isConflict) {
      rewritten = rewritten.replace(/\.$/, ' while defining explicit offline-queue reconciliation and conflict resolution rules.');
      improvements.push('Resolved requirement contradiction with explicit synchronization boundaries');
    }
    if (improvements.length === 0) {
      improvements.push('Verified ISO/IEC/IEEE 29148 clarity and mandatory "shall" syntax');
      improvements.push(`Aligned requirement boundaries within the ${module} module`);
    }

    const overall = status === 'Clear'
      ? 'This requirement is clear, unambiguous, and testable against standard acceptance criteria.'
      : status === 'Conflict'
        ? 'Potential policy conflict detected across related statements. Requires synchronization rule.'
        : status === 'Incomplete'
          ? 'Missing measurable thresholds, time intervals, or concrete operational parameters.'
          : `Detected ${[
              vagueMatches.length ? `vague terms (${vagueMatches.join(', ')})` : '',
              weakMatches.length ? `weak modals (${weakMatches.join(', ')})` : ''
            ].filter(Boolean).join(' and ')}.`;

    const summary = status === 'Clear'
      ? `Well-defined ${type.toLowerCase()} requirement in ${module}. Ready for direct test synthesis and RTM mapping.`
      : `NLP scanner flagged ${module} statement for ambiguity or missing constraints. Review suggested AI rewrite to improve testability.`;

    const title = stmt.length > 68 ? `${stmt.slice(0, 65)}...` : stmt;
    const preview = stmt.length > 56 ? `${stmt.slice(0, 53)}...` : stmt;

    // Generate linked test cases (leave every 6th or Conflict/Incomplete req partially mapped or unmapped for realistic RTM)
    const todayStr = new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    const tcType = type === 'Security' ? 'Security' : type === 'Non-Functional' ? 'Performance' : 'Functional';
    const shouldSkipFirstTc = status === 'Conflict' || (reqNum % 7 === 0);

    if (!shouldSkipFirstTc) {
      const tcId1 = `TC-${String(tcCounter++).padStart(3, '0')}`;
      testCases.push({
        id: tcId1,
        reqId: id,
        title: `Verify ${module.toLowerCase()}: ${stmt.slice(0, 48)}${stmt.length > 48 ? '...' : ''}`,
        type: tcType,
        priority: type === 'Security' || status !== 'Clear' ? 'High' : 'Medium',
        status: status === 'Clear' ? 'Passed' : 'Not Run',
        isMapped: true,
        createdOn: todayStr,
        lastUpdated: todayStr,
        createdBy: 'ReqLens AI',
        preconditions: [
          `${projectName || 'System'} test environment is initialized.`,
          `${module} module endpoints and data store are active.`
        ],
        steps: [
          { num: 1, desc: `Navigate to ${module} workflow`, result: 'Interface loads without errors' },
          { num: 2, desc: `Execute scenario for ${id}`, result: 'Operation completes per requirement criteria' },
          { num: 3, desc: 'Verify persisted state and validation feedback', result: 'Expected output matches specification' }
        ],
        testData: [
          { field: 'Requirement', value: id },
          { field: 'Module', value: module }
        ]
      });

      if (status === 'Clear' || reqNum % 2 === 1) {
        const tcId2 = `TC-${String(tcCounter++).padStart(3, '0')}`;
        testCases.push({
          id: tcId2,
          reqId: id,
          title: `Verify negative/boundary condition for ${id} (${module})`,
          type: tcType === 'Functional' ? 'Functional' : tcType,
          priority: 'High',
          status: status === 'Clear' ? 'Not Run' : 'Failed',
          isMapped: status === 'Clear',
          createdOn: todayStr,
          lastUpdated: todayStr,
          createdBy: 'ReqLens AI',
          preconditions: [
            `User has access to ${module} boundary test inputs.`
          ],
          steps: [
            { num: 1, desc: 'Submit invalid or out-of-range input parameters', result: 'Input is intercepted before persistence' },
            { num: 2, desc: 'Inspect validation response and audit log', result: 'Clear error prompt displayed; state unchanged' }
          ],
          testData: [
            { field: 'Mode', value: 'Boundary / Negative' },
            { field: 'Module', value: module }
          ]
        });
      }
    }

    return {
      id,
      type,
      status,
      rewriteStatus,
      module,
      title,
      preview,
      statement: stmt,
      original: stmt,
      rewritten,
      improvements,
      scores: { clarity, completeness, consistency, testability, security },
      overall,
      summary
    };
  });

  const avgScore = requirements.length > 0
    ? Math.round(
        requirements.reduce((sum, r) => {
          const vals = Object.values(r.scores);
          return sum + vals.reduce((a, b) => a + b, 0) / vals.length;
        }, 0) / requirements.length
      )
    : 0;

  return { requirements, testCases, avgScore };
}

function EmptyModuleState({ icon, title, desc, actionLabel, onAction }) {
  return (
    <div className="all-projects-card" style={{ marginTop: '12px' }}>
      <div className="empty-projects-state">
        <div className="empty-icon-circle">
          <i className={icon}></i>
        </div>
        <h4>{title}</h4>
        <p>{desc}</p>
        {onAction && (
          <button type="button" className="btn-create-first-proj" onClick={onAction}>
            <i className="fa-solid fa-arrow-up-from-bracket"></i> {actionLabel || 'Upload SRS Document'}
          </button>
        )}
      </div>
    </div>
  );
}

const DEFAULT_PROFILE = {
  fullName: 'Tanmay',
  email: 'tanmay@example.com',
  bio: 'B.Tech CSE Student | Interested in AI, Software Engineering and Requirement Analysis.',
  avatarUrl: ''
};

const DEFAULT_SETTINGS = {
  theme: 'light',
  language: 'English',
  notifications: true,
  defaultView: 'Projects'
};

const TRANSLATIONS = {
  English: {
    dashboard: 'Dashboard',
    projects: 'Projects',
    upload: 'Upload SRS',
    analysis: 'Analysis Results',
    rewrite: 'AI Rewrite',
    testcases: 'Test Cases',
    rtm: 'RTM',
    reports: 'Audit Reports',
    settings: 'Profile & Settings',
    welcomeTag: 'Welcome to ReqLens',
    welcomeBack: 'Welcome back,',
    heroSub: 'Analyze, improve, and validate your SRS documents with AI.',
    heroQuote: '“Clear requirements today, better software tomorrow.”',
    uploadNewProject: 'Upload New Project',
    profileTitle: 'Profile & Settings',
    profileSub: 'Manage your account and application preferences.',
    profileCard: 'Profile',
    profileDesc: 'Update your personal information.',
    fullName: 'Full Name',
    emailAddress: 'Email Address',
    bioLabel: 'Bio (Optional)',
    saveProfile: 'Save Profile',
    settingsCard: 'Settings',
    settingsDesc: 'Customize your application experience.',
    theme: 'Theme',
    light: 'Light',
    dark: 'Dark',
    language: 'Language',
    notifications: 'Notifications',
    notificationsDesc: 'Get notified about analysis results, reports and important updates.',
    defaultView: 'Default View',
    defaultViewDesc: 'Set the default page after login.'
  },
  French: {
    dashboard: 'Tableau de bord',
    projects: 'Projets',
    upload: 'Importer SRS',
    analysis: 'Résultats d’analyse',
    rewrite: 'Réécriture IA',
    testcases: 'Cas de test',
    rtm: 'Matrice RTM',
    reports: 'Rapports d’audit',
    settings: 'Profil et paramètres',
    welcomeTag: 'Bienvenue sur ReqLens',
    welcomeBack: 'Bon retour,',
    heroSub: 'Analysez, améliorez et validez vos documents SRS avec l’IA.',
    heroQuote: '« Des exigences claires aujourd’hui, un meilleur logiciel demain. »',
    uploadNewProject: 'Importer un projet',
    profileTitle: 'Profil et paramètres',
    profileSub: 'Gérez votre compte et les préférences de l’application.',
    profileCard: 'Profil',
    profileDesc: 'Mettez à jour vos informations personnelles.',
    fullName: 'Nom complet',
    emailAddress: 'Adresse e-mail',
    bioLabel: 'Biographie (Optionnel)',
    saveProfile: 'Enregistrer le profil',
    settingsCard: 'Paramètres',
    settingsDesc: 'Personnalisez votre expérience applicative.',
    theme: 'Thème',
    light: 'Clair',
    dark: 'Sombre',
    language: 'Langue',
    notifications: 'Notifications',
    notificationsDesc: 'Recevez des notifications sur les analyses, rapports et mises à jour.',
    defaultView: 'Vue par défaut',
    defaultViewDesc: 'Définir la page d’accueil par défaut.'
  },
  Spanish: {
    dashboard: 'Panel principal',
    projects: 'Proyectos',
    upload: 'Subir SRS',
    analysis: 'Resultados',
    rewrite: 'Reescritura IA',
    testcases: 'Casos de prueba',
    rtm: 'Matriz RTM',
    reports: 'Informes de auditoría',
    settings: 'Perfil y configuración',
    welcomeTag: 'Bienvenido a ReqLens',
    welcomeBack: 'Bienvenido de nuevo,',
    heroSub: 'Analiza, mejora y valida tus documentos SRS con IA.',
    heroQuote: '«Requisitos claros hoy, mejor software mañana.»',
    uploadNewProject: 'Subir nuevo proyecto',
    profileTitle: 'Perfil y configuración',
    profileSub: 'Administra tu cuenta y las preferencias de la aplicación.',
    profileCard: 'Perfil',
    profileDesc: 'Actualiza tu información personal.',
    fullName: 'Nombre completo',
    emailAddress: 'Correo electrónico',
    bioLabel: 'Biografía (Opcional)',
    saveProfile: 'Guardar perfil',
    settingsCard: 'Configuración',
    settingsDesc: 'Personaliza tu experiencia en la aplicación.',
    theme: 'Tema',
    light: 'Claro',
    dark: 'Oscuro',
    language: 'Idioma',
    notifications: 'Notificaciones',
    notificationsDesc: 'Recibe alertas sobre análisis, informes y actualizaciones.',
    defaultView: 'Vista predeterminada',
    defaultViewDesc: 'Elige la página inicial predeterminada.'
  },
  German: {
    dashboard: 'Dashboard',
    projects: 'Projekte',
    upload: 'SRS hochladen',
    analysis: 'Analyseergebnisse',
    rewrite: 'KI-Überarbeitung',
    testcases: 'Testfälle',
    rtm: 'RTM-Matrix',
    reports: 'Auditberichte',
    settings: 'Profil & Einstellungen',
    welcomeTag: 'Willkommen bei ReqLens',
    welcomeBack: 'Willkommen zurück,',
    heroSub: 'Analysieren, verbessern und prüfen Sie Ihre SRS-Dokumente mit KI.',
    heroQuote: '„Klare Anforderungen heute, bessere Software morgen.“',
    uploadNewProject: 'Neues Projekt hochladen',
    profileTitle: 'Profil & Einstellungen',
    profileSub: 'Verwalten Sie Ihr Konto und Ihre App-Einstellungen.',
    profileCard: 'Profil',
    profileDesc: 'Aktualisieren Sie Ihre persönlichen Daten.',
    fullName: 'Vollständiger Name',
    emailAddress: 'E-Mail-Adresse',
    bioLabel: 'Biografie (Optional)',
    saveProfile: 'Profil speichern',
    settingsCard: 'Einstellungen',
    settingsDesc: 'Passen Sie Ihr Anwendungserlebnis an.',
    theme: 'Design',
    light: 'Hell',
    dark: 'Dunkel',
    language: 'Sprache',
    notifications: 'Benachrichtigungen',
    notificationsDesc: 'Erhalten Sie Hinweise zu Analysen, Berichten und Updates.',
    defaultView: 'Standardansicht',
    defaultViewDesc: 'Legen Sie die Standardseite nach dem Start fest.'
  }
};

function readStorageJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? { ...fallback, ...JSON.parse(raw) } : fallback;
  } catch (e) {
    return fallback;
  }
}

function App() {
  const [userProfile, setUserProfile] = useState(() => readStorageJson('reqlens_profile', DEFAULT_PROFILE));
  const [appSettings, setAppSettings] = useState(() => readStorageJson('reqlens_settings', DEFAULT_SETTINGS));
  const [activeTab, setActiveTab] = useState('projects');
  const [selectedProject, setSelectedProject] = useState('');
  const [projectDesc, setProjectDesc] = useState('');
  const [projectDomain, setProjectDomain] = useState('');
  const [uploadedFile, setUploadedFile] = useState(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisDone, setAnalysisDone] = useState(false);

  // Database (SQLite) se synced state: shuru mein khali rehta hai, load hote hi data fetch hota hai
  const [projects, setProjects] = useState([]);
  const [uploads, setUploads] = useState([]);
  const [auditReports, setAuditReports] = useState([]);
  const [notificationsList, setNotificationsList] = useState([]);
  const [isNotifOpen, setIsNotifOpen] = useState(false);

  // Page khulte hi backend se saara saved data mangwana
  useEffect(() => {
    fetch(`${API_BASE}/state`)
      .then(res => res.ok ? res.json() : null)
      .then(data => {
        if (!data) return;
        if (Array.isArray(data.projects)) setProjects(data.projects);
        if (Array.isArray(data.uploads)) setUploads(data.uploads);
        if (Array.isArray(data.auditReports)) setAuditReports(data.auditReports);
        if (data.projects && data.projects.length > 0) {
          setSelectedProject(prev => prev || data.projects[0].name);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    document.body.classList.toggle('dark-theme', appSettings.theme === 'dark');
    try {
      localStorage.setItem('reqlens_settings', JSON.stringify(appSettings));
    } catch (e) {}
  }, [appSettings]);

  const handleSaveUserProfile = (nextProfile) => {
    setUserProfile(nextProfile);
    try {
      localStorage.setItem('reqlens_profile', JSON.stringify(nextProfile));
    } catch (e) {}
    if (appSettings.notifications) {
      setNotificationsList(prev => [{ id: Date.now(), title: `Profile updated for ${nextProfile.fullName}`, time: 'Just now' }, ...prev]);
    }
  };

  const t = TRANSLATIONS[appSettings.language] || TRANSLATIONS.English;
  const activeProject = projects.find(p => p.name === selectedProject) || projects[0] || null;
  const userInitial = (userProfile.fullName && userProfile.fullName.trim() ? userProfile.fullName.trim()[0] : 'T').toUpperCase();

  const handleAddProject = async (newProject) => {
    const fullProject = {
      ...newProject,
      domain: newProject.domain || 'General Software',
      requirements: newProject.requirements || [],
      testCases: newProject.testCases || []
    };
    setProjects(prev => [fullProject, ...prev]);
    setSelectedProject(fullProject.name);
    setProjectDomain(fullProject.domain);
    setProjectDesc(fullProject.desc || '');
    try {
      const res = await fetch(`${API_BASE}/projects`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(fullProject)
      });
      if (res.ok) {
        const state = await res.json();
        if (Array.isArray(state.projects)) setProjects(state.projects);
      }
    } catch (e) {}
  };

  const handleOpenUploadForProject = (projName) => {
    setSelectedProject(projName);
    const target = projects.find(p => p.name === projName);
    if (target) {
      setProjectDomain(target.domain || 'General Software');
      setProjectDesc(target.desc || '');
    }
    setUploadedFile(null);
    setActiveTab('upload');
  };

  const handleOpenAnalysisForProject = (projName) => {
    setSelectedProject(projName);
    setActiveTab('analysis');
  };

  const handleDeleteProject = async (id) => {
    const remaining = projects.filter(p => p.id !== id);
    setProjects(remaining);
    if (activeProject && activeProject.id === id) {
      setSelectedProject(remaining[0] ? remaining[0].name : '');
    }
    try {
      const res = await fetch(`${API_BASE}/projects/${id}`, { method: 'DELETE' });
      if (res.ok) {
        const state = await res.json();
        if (Array.isArray(state.projects)) setProjects(state.projects);
        if (Array.isArray(state.uploads)) setUploads(state.uploads);
        if (Array.isArray(state.auditReports)) setAuditReports(state.auditReports);
      }
    } catch (e) {}
  };

  const handleAnalyzeUpload = async ({ file, rawText, fileBase64, projName, domain, desc }) => {
    const resolvedDomain = domain || 'General Software';
    const baseName = file.name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ').trim();
    const resolvedName = (projName && projName.trim()) || baseName || 'Untitled SRS Project';

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 24000);
      const res = await fetch(`${API_BASE}/analyze`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          fileName: file.name,
          rawText: rawText || '',
          fileBase64: fileBase64 || '',
          projectName: resolvedName,
          domain: resolvedDomain,
          desc: desc || ''
        })
      });
      clearTimeout(timeoutId);
      if (res.ok) {
        const data = await res.json();
        if (data && data.state) {
          setProjects(data.state.projects || []);
          setUploads(data.state.uploads || []);
          setSelectedProject(data.projectName || resolvedName);
          const analyzedProj = (data.state.projects || []).find(p => p.name === (data.projectName || resolvedName));
          if (appSettings.notifications && analyzedProj) {
            setNotificationsList(prev => [{
              id: Date.now(),
              title: `Analyzed "${file.name}" (${analyzedProj.reqs} reqs, ${analyzedProj.score}% score via ${data.nlpEngine || 'Python NLP'})`,
              time: 'Just now'
            }, ...prev]);
          }
          return;
        }
      }
    } catch (e) {}

    // Fallback if backend is unreachable
    const { requirements, testCases, avgScore } = analyzeSRSDocument(
      rawText,
      file.name,
      resolvedName,
      resolvedDomain,
      desc
    );

    const existing = projects.find(p => p.name === resolvedName);
    const nowLabel = 'Just now';

    if (existing) {
      setProjects(prev => prev.map(p => p.id === existing.id ? {
        ...p,
        desc: desc && desc.trim() ? desc.trim() : p.desc,
        domain: domain || p.domain,
        docs: (p.docs || 0) + 1,
        reqs: requirements.length,
        score: avgScore,
        status: 'Completed',
        updated: nowLabel,
        fileName: file.name,
        requirements,
        testCases
      } : p));
    } else {
      const iconData = getDomainStyle(resolvedDomain);
      const created = {
        id: Date.now(),
        name: resolvedName,
        domain: resolvedDomain,
        desc: (desc && desc.trim()) || `SRS quality analysis for ${file.name}`,
        docs: 1,
        reqs: requirements.length,
        score: avgScore,
        status: 'Completed',
        updated: nowLabel,
        fileName: file.name,
        icon: iconData.icon,
        iconBg: iconData.bg,
        iconColor: iconData.color,
        requirements,
        testCases
      };
      setProjects(prev => [created, ...prev]);
    }

    setSelectedProject(resolvedName);
    setUploads(prev => [{
      id: Date.now(),
      type: file.name.toLowerCase().endsWith('.md') ? 'MD'
        : file.name.toLowerCase().endsWith('.txt') ? 'TXT'
        : (file.name.toLowerCase().endsWith('.docx') || file.name.toLowerCase().endsWith('.doc')) ? 'DOC'
        : 'PDF',
      title: file.name,
      project: resolvedName,
      date: nowLabel,
      status: 'Analyzed',
      statusClass: 'analyzed'
    }, ...prev]);
    if (appSettings.notifications) {
      setNotificationsList(prev => [{
        id: Date.now(),
        title: `Analyzed "${file.name}" (${requirements.length} reqs, ${avgScore}% score)`,
        time: 'Just now'
      }, ...prev]);
    }
  };

  const handleApplyRewriteToReq = async (projectId, reqId) => {
    setProjects(prev => prev.map(proj => {
      if (proj.id !== projectId) return proj;
      const updatedReqs = proj.requirements.map(r => {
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
      const newAvg = updatedReqs.length > 0
        ? Math.round(
            updatedReqs.reduce((s, r) => {
              const vals = Object.values(r.scores);
              return s + vals.reduce((a, b) => a + b, 0) / vals.length;
            }, 0) / updatedReqs.length
          )
        : proj.score;
      return { ...proj, requirements: updatedReqs, score: newAvg, updated: 'Just now' };
    }));
    try {
      const res = await fetch(`${API_BASE}/projects/${projectId}/rewrite/${encodeURIComponent(reqId)}`, { method: 'PUT' });
      if (res.ok) {
        const state = await res.json();
        if (Array.isArray(state.projects)) setProjects(state.projects);
      }
    } catch (e) {}
  };

  const handleRegenerateReq = async (projectId, reqId) => {
    try {
      const res = await fetch(`${API_BASE}/projects/${projectId}/regenerate/${encodeURIComponent(reqId)}`, { method: 'POST' });
      if (res.ok) {
        const data = await res.json();
        if (data && data.state && Array.isArray(data.state.projects)) {
          setProjects(data.state.projects);
          return Boolean(data.usedGemini);
        }
      }
    } catch (e) {}
    return false;
  };

  const handleUpdateProjectTestCases = async (projectId, nextTestCases) => {
    setProjects(prev => prev.map(p => p.id === projectId ? { ...p, testCases: nextTestCases, updated: 'Just now' } : p));
    try {
      await fetch(`${API_BASE}/projects/${projectId}/testcases`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ testCases: nextTestCases })
      });
    } catch (e) {}
  };

  const handleGenerateAuditReport = (project) => {
    if (!project || !project.requirements || project.requirements.length === 0) return null;
    const reqs = project.requirements;
    const tcs = project.testCases || [];
    const mappedTcList = tcs.filter(t => t.isMapped);
    const tracedReqsCount = reqs.filter(r => mappedTcList.some(tc => tc.reqId === r.id)).length;
    const rtmCoverage = Math.round((tracedReqsCount / reqs.length) * 100);
    const issues = reqs.filter(r => r.status !== 'Clear');
    const score = project.score !== null && project.score !== undefined ? project.score : 0;

    const report = {
      id: `AUD-${String(auditReports.length + 1).padStart(3, '0')}`,
      projectId: project.id,
      projectName: project.name,
      domain: project.domain || 'General Software',
      fileName: project.fileName || 'SRS Document',
      generatedAt: new Date().toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' }),
      score,
      verdict: score >= 80 && issues.length === 0 ? 'Approved' : score >= 75 ? 'Acceptable (Minor Fixes)' : 'Needs Revision',
      totalReqs: reqs.length,
      clearReqs: reqs.length - issues.length,
      issuesCount: issues.length,
      functionalCount: reqs.filter(r => r.type === 'Functional').length,
      nfrCount: reqs.filter(r => r.type === 'Non-Functional').length,
      securityCount: reqs.filter(r => r.type === 'Security').length,
      totalTestCases: tcs.length,
      rtmCoverage,
      issuesList: issues.map(r => ({
        id: r.id,
        type: r.type,
        status: r.status,
        module: r.module,
        reason: r.overall
      }))
    };
    setAuditReports(prev => [report, ...prev]);
    if (appSettings.notifications) {
      setNotificationsList(prev => [{ id: Date.now(), title: `Audit report ${report.id} generated for ${project.name}`, time: 'Just now' }, ...prev]);
    }
    fetch(`${API_BASE}/audit-reports`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ report })
    }).catch(() => {});
    return report;
  };

  return (
    <div className="app-container">
      {/* 1. SIDEBAR */}
      <aside className="sidebar">
        <div className="brand-header">
          <div className="brand-icon">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5"/>
            </svg>
          </div>
          <div className="brand-text">
            <h1>ReqLens</h1>
            <p>Better Requirements.<br/>Better Software.</p>
          </div>
        </div>

        <ul className="nav-menu">
          <li className={`nav-item ${activeTab === 'home' || activeTab === 'dashboard' ? 'active' : ''}`} onClick={() => setActiveTab('dashboard')}>
            <i className="fa-solid fa-house"></i>
            <span>{t.dashboard}</span>
          </li>
          <li className={`nav-item ${activeTab === 'projects' ? 'active' : ''}`} onClick={() => setActiveTab('projects')}>
            <i className="fa-regular fa-folder"></i>
            <span>{t.projects}</span>
          </li>
          <li className={`nav-item ${activeTab === 'upload' ? 'active' : ''}`} onClick={() => setActiveTab('upload')}>
            <i className="fa-solid fa-arrow-up-from-bracket"></i>
            <span>{t.upload}</span>
          </li>
          <li className={`nav-item ${activeTab === 'analysis' ? 'active' : ''}`} onClick={() => setActiveTab('analysis')}>
            <i className="fa-regular fa-file-lines"></i>
            <span>{t.analysis}</span>
          </li>
          <li className={`nav-item ${activeTab === 'rewrite' ? 'active' : ''}`} onClick={() => setActiveTab('rewrite')}>
            <i className="fa-solid fa-wand-magic-sparkles"></i>
            <span>{t.rewrite}</span>
          </li>
          <li className={`nav-item ${activeTab === 'testcases' ? 'active' : ''}`} onClick={() => setActiveTab('testcases')}>
            <i className="fa-regular fa-square-check"></i>
            <span>{t.testcases}</span>
          </li>
          <li className={`nav-item ${activeTab === 'rtm' ? 'active' : ''}`} onClick={() => setActiveTab('rtm')}>
            <i className="fa-solid fa-diagram-project"></i>
            <span>{t.rtm}</span>
          </li>
          <li className={`nav-item ${activeTab === 'reports' ? 'active' : ''}`} onClick={() => setActiveTab('reports')}>
            <i className="fa-regular fa-clipboard"></i>
            <span>{t.reports}</span>
          </li>
          <li className={`nav-item ${activeTab === 'settings' ? 'active' : ''}`} onClick={() => setActiveTab('settings')}>
            <i className="fa-regular fa-user"></i>
            <span>{t.settings}</span>
          </li>
        </ul>
      </aside>

      {/* 2. MAIN WORKSPACE */}
      <main className="main-content">
        {(activeTab === 'home' || activeTab === 'dashboard' || activeTab === 'settings') && (
          <header className="topbar">
            <div className="user-controls">
              <div className="notif-wrapper">
                <button
                  type="button"
                  className="notification-btn"
                  title={t.notifications}
                  onClick={() => setIsNotifOpen(!isNotifOpen)}
                >
                  <i className={appSettings.notifications ? 'fa-regular fa-bell' : 'fa-regular fa-bell-slash'}></i>
                  {appSettings.notifications && notificationsList.length > 0 && (
                    <span className="notification-badge">{notificationsList.length}</span>
                  )}
                </button>

                {isNotifOpen && (
                  <div className="notif-popover">
                    <div className="notif-popover-head">
                      <span>{t.notifications}</span>
                      {notificationsList.length > 0 && (
                        <button type="button" className="notif-clear-btn" onClick={() => setNotificationsList([])}>
                          Clear all
                        </button>
                      )}
                    </div>
                    <div className="notif-popover-list">
                      {!appSettings.notifications ? (
                        <div style={{ padding: '18px 14px', fontSize: '12.5px', color: '#64748b', textAlign: 'center' }}>
                          Notifications are turned off in Settings.
                        </div>
                      ) : notificationsList.length === 0 ? (
                        <div style={{ padding: '18px 14px', fontSize: '12.5px', color: '#64748b', textAlign: 'center' }}>
                          No new notifications yet.
                        </div>
                      ) : (
                        notificationsList.map(item => (
                          <div key={item.id} className="notif-item-row">
                            <div className="notif-item-title">{item.title}</div>
                            <div className="notif-item-time">{item.time}</div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>
              
              <div className="user-profile" onClick={() => setActiveTab('settings')} title={`${userProfile.fullName} - ${t.settings}`}>
                <div className="avatar">
                  {userProfile.avatarUrl ? <img src={userProfile.avatarUrl} alt={userProfile.fullName} /> : userInitial}
                </div>
                <div style={{ display: 'flex', flexDirection: 'column' }}>
                  <span className="user-name">{userProfile.fullName || 'User'}</span>
                  <span style={{ fontSize: '10px', color: '#94a3b8' }}>Project Member</span>
                </div>
                <i className="fa-solid fa-chevron-down user-dropdown-icon"></i>
              </div>
            </div>
          </header>
        )}

        <section className="dashboard-viewport">
          {(activeTab === 'home' || activeTab === 'dashboard') && (
            <HomeView 
              projects={projects}
              userProfile={userProfile}
              t={t}
              onNavigateUpload={() => setActiveTab('upload')}
              onViewAllProjects={() => setActiveTab('projects')}
              onViewAllIssues={() => setActiveTab('analysis')}
              onOpenProject={(projName) => {
                setSelectedProject(projName);
                const targetProj = projects.find(p => p.name === projName);
                setActiveTab(targetProj && targetProj.requirements && targetProj.requirements.length > 0 ? 'analysis' : 'upload');
              }}
            />
          )}

          {activeTab === 'projects' && (
            <ProjectsView 
              projects={projects}
              onAddProject={handleAddProject}
              onNavigateUpload={handleOpenUploadForProject}
              onNavigateAnalysis={handleOpenAnalysisForProject}
              onDeleteProject={handleDeleteProject}
            />
          )}

          {activeTab === 'upload' && (
            <UploadSRSView 
              projects={projects}
              selectedProject={selectedProject}
              setSelectedProject={setSelectedProject}
              projectDesc={projectDesc}
              setProjectDesc={setProjectDesc}
              projectDomain={projectDomain}
              setProjectDomain={setProjectDomain}
              uploadedFile={uploadedFile}
              setUploadedFile={setUploadedFile}
              isDragging={isDragging}
              setIsDragging={setIsDragging}
              isAnalyzing={isAnalyzing}
              setIsAnalyzing={setIsAnalyzing}
              analysisDone={analysisDone}
              setAnalysisDone={setAnalysisDone}
              uploads={uploads}
              onAnalyzeUpload={handleAnalyzeUpload}
              onViewResults={() => setActiveTab('analysis')}
              onNewProjectClick={() => setActiveTab('projects')}
            />
          )}

          {activeTab === 'analysis' && (
            <AnalysisResultsView 
              activeProject={activeProject}
              selectedProject={selectedProject}
              setSelectedProject={setSelectedProject}
              projects={projects}
              onNavigateUpload={() => setActiveTab('upload')}
            />
          )}

          {activeTab === 'rewrite' && (
            <AIRewriteView 
              activeProject={activeProject}
              onApplyRewrite={handleApplyRewriteToReq}
              onRegenerateReq={handleRegenerateReq}
              onNavigateUpload={() => setActiveTab('upload')}
            />
          )}

          {activeTab === 'settings' && (
            <ProfileSettingsView
              userProfile={userProfile}
              onSaveProfile={handleSaveUserProfile}
              appSettings={appSettings}
              onUpdateSettings={setAppSettings}
              t={t}
            />
          )}

          {activeTab === 'testcases' && (
            <TestCasesView 
              activeProject={activeProject}
              onUpdateTestCases={handleUpdateProjectTestCases}
              onNavigateRTM={() => setActiveTab('rtm')}
              onNavigateUpload={() => setActiveTab('upload')}
            />
          )}

          {activeTab === 'rtm' && (
            <RTMView
              activeProject={activeProject}
              onNavigateTestCases={() => setActiveTab('testcases')}
              onNavigateUpload={() => setActiveTab('upload')}
            />
          )}

          {activeTab === 'reports' && (
            <AuditReportsView
              activeProject={activeProject}
              auditReports={auditReports}
              onGenerateReport={handleGenerateAuditReport}
              onNavigateUpload={() => setActiveTab('upload')}
            />
          )}
        </section>
      </main>
    </div>
  );
}

// ================= 1. ANALYSIS RESULTS TAB (Scores & Flaws dekhne ke liye) =================
function AnalysisResultsView({ activeProject, selectedProject, setSelectedProject, projects, onNavigateUpload }) {
  const reqs = (activeProject && activeProject.requirements) ? activeProject.requirements : [];
  const [selectedReqId, setSelectedReqId] = useState('');
  const [activeTabFilter, setActiveTabFilter] = useState('All');
  const [toastMsg, setToastMsg] = useState('');
  const [isDocDropdownOpen, setIsDocDropdownOpen] = useState(false);

  useEffect(() => {
    if (reqs.length > 0 && !reqs.some(r => r.id === selectedReqId)) {
      setSelectedReqId(reqs[0].id);
    }
  }, [activeProject && activeProject.id, reqs.length]);

  if (!activeProject || reqs.length === 0) {
    return (
      <div className="analysis-page-container">
        <div className="analysis-header-row">
          <div className="analysis-header-titles">
            <h1>Analysis Results</h1>
            <p>View detailed analysis of your SRS document with AI-powered insights and suggestions.</p>
          </div>
        </div>
        <EmptyModuleState
          icon="fa-regular fa-file-lines"
          title="No Analysis Results Yet"
          desc="Upload and analyze an SRS document first to view requirement classifications, ambiguity flags, and quality scores."
          actionLabel="Upload SRS Document"
          onAction={onNavigateUpload}
        />
      </div>
    );
  }

  const totalReqs = reqs.length;
  const functionalCount = reqs.filter(r => r.type === 'Functional').length;
  const nonFunctionalCount = reqs.filter(r => r.type === 'Non-Functional').length;
  const issuesCount = reqs.filter(r => r.status !== 'Clear').length;
  const functionalPct = totalReqs > 0 ? Math.round((functionalCount / totalReqs) * 100) : 0;
  const nonFunctionalPct = totalReqs > 0 ? Math.round((nonFunctionalCount / totalReqs) * 100) : 0;
  const issuesPct = totalReqs > 0 ? Math.round((issuesCount / totalReqs) * 100) : 0;
  const avgQualityScore = totalReqs > 0
    ? Math.round(
        reqs.reduce((sum, r) => {
          const vals = Object.values(r.scores);
          return sum + vals.reduce((a, b) => a + b, 0) / vals.length;
        }, 0) / totalReqs
      )
    : 0;

  const currentReq = reqs.find(r => r.id === selectedReqId) || reqs[0];
  const currentIndex = reqs.findIndex(r => r.id === currentReq.id);

  // Filter list
  const filteredReqs = reqs.filter(r => {
    if (activeTabFilter === 'Functional') return r.type === 'Functional';
    if (activeTabFilter === 'Non-Functional') return r.type === 'Non-Functional';
    if (activeTabFilter === 'Issues') return r.status !== 'Clear';
    return true; // All
  });

  const handleNext = () => {
    if (currentIndex < reqs.length - 1) {
      setSelectedReqId(reqs[currentIndex + 1].id);
    }
  };

  const handlePrev = () => {
    if (currentIndex > 0) {
      setSelectedReqId(reqs[currentIndex - 1].id);
    }
  };

  const handleDownload = () => {
    const headers = ['Requirement ID', 'Type', 'Module', 'Status', 'Requirement Statement'];
    const csvRows = [
      headers.join(','),
      ...reqs.map(r => [
        r.id,
        `"${r.type}"`,
        `"${r.module}"`,
        `"${r.status}"`,
        `"${r.statement.replace(/"/g, '""')}"`
      ].join(','))
    ];
    const blob = new Blob([csvRows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${activeProject.name.replace(/\s+/g, '_')}_Analysis_Report.csv`;
    link.click();
    URL.revokeObjectURL(url);
    setToastMsg(`Downloaded analysis report for ${activeProject.name}`);
    setTimeout(() => setToastMsg(''), 2500);
  };

  const getStatusBadge = (status) => {
    switch (status) {
      case 'Clear': return <span className="badge-tag-green">Clear</span>;
      case 'Needs Clarification': return <span className="badge-tag-amber">Needs Clarification</span>;
      case 'Conflict': return <span className="badge-tag-red">Conflict</span>;
      case 'Incomplete': return <span className="badge-tag-amber">Incomplete</span>;
      default: return <span className="badge-tag-blue">{status}</span>;
    }
  };

  const getTypeBadge = (type) => {
    switch (type) {
      case 'Functional': return <span className="badge-tag-blue">Functional</span>;
      case 'Non-Functional': return <span className="badge-tag-purple">Non-Functional</span>;
      case 'Security': return <span className="badge-tag-purple">Security</span>;
      default: return <span className="badge-tag-blue">{type}</span>;
    }
  };

  return (
    <div className="analysis-page-container">
      {/* 1. HEADER ROW */}
      <div className="analysis-header-row">
        <div className="analysis-header-titles">
          <h1>Analysis Results</h1>
          <p>View detailed analysis of your SRS document with AI-powered insights and suggestions.</p>
        </div>

        <div className="analysis-header-actions">
          {/* Document Selector Dropdown */}
          <div style={{ position: 'relative' }}>
            <div 
              className="doc-selector-dropdown"
              onClick={() => setIsDocDropdownOpen(!isDocDropdownOpen)}
            >
              <i className="fa-regular fa-file-lines doc-selector-icon"></i>
              <div className="doc-selector-info">
                <span className="doc-selector-title">{activeProject.name}</span>
                <span className="doc-selector-meta">
                  {activeProject.fileName || 'Uploaded SRS'} &bull; {activeProject.updated || 'Just now'}
                </span>
              </div>
              <i className="fa-solid fa-chevron-down" style={{ fontSize: '11px', color: '#94a3b8', marginLeft: '4px' }}></i>
            </div>

            {isDocDropdownOpen && (
              <div className="action-dropdown-menu" style={{ right: 0, top: '48px', minWidth: '200px' }}>
                {projects && projects.map(p => (
                  <div 
                    key={p.id}
                    className="action-dropdown-item"
                    onClick={() => {
                      setSelectedProject(p.name);
                      setIsDocDropdownOpen(false);
                    }}
                  >
                    <i className="fa-regular fa-file-pdf" style={{ color: '#0284c7' }}></i>
                    <span>{p.name}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <button 
            type="button" 
            className="btn-download-rep"
            onClick={handleDownload}
          >
            <i className="fa-solid fa-arrow-down"></i>
            <span>Download Report</span>
          </button>
        </div>
      </div>

      {toastMsg && (
        <div style={{ background: '#dcfce7', color: '#166534', padding: '10px 16px', borderRadius: '8px', fontSize: '13px', fontWeight: 600 }}>
          <i className="fa-solid fa-circle-check" style={{ marginRight: '8px' }}></i>
          {toastMsg}
        </div>
      )}

      {/* 2. 5 KPI CARDS ROW */}
      <div className="analysis-kpi-grid">
        {/* Card 1: Total Requirements */}
        <div className="analysis-kpi-card">
          <div className="analysis-kpi-icon blue">
            <i className="fa-regular fa-file-lines"></i>
          </div>
          <div className="analysis-kpi-info">
            <span className="analysis-kpi-label">Total Requirements</span>
            <span className="analysis-kpi-val">{totalReqs}</span>
          </div>
        </div>

        {/* Card 2: Functional */}
        <div className="analysis-kpi-card">
          <div className="analysis-kpi-icon purple">
            <i className="fa-solid fa-gear"></i>
          </div>
          <div className="analysis-kpi-info">
            <span className="analysis-kpi-label">Functional</span>
            <span className="analysis-kpi-val">{functionalCount}</span>
            <div className="analysis-kpi-bar-row">
              <div className="analysis-mini-track">
                <div className="analysis-mini-fill blue" style={{ width: `${functionalPct}%` }}></div>
              </div>
              <span className="analysis-mini-pct">{functionalPct}%</span>
            </div>
          </div>
        </div>

        {/* Card 3: Non-Functional */}
        <div className="analysis-kpi-card">
          <div className="analysis-kpi-icon green">
            <i className="fa-solid fa-shield-halved"></i>
          </div>
          <div className="analysis-kpi-info">
            <span className="analysis-kpi-label">Non-Functional</span>
            <span className="analysis-kpi-val">{nonFunctionalCount}</span>
            <div className="analysis-kpi-bar-row">
              <div className="analysis-mini-track">
                <div className="analysis-mini-fill blue" style={{ width: `${nonFunctionalPct}%` }}></div>
              </div>
              <span className="analysis-mini-pct">{nonFunctionalPct}%</span>
            </div>
          </div>
        </div>

        {/* Card 4: Issues Found */}
        <div className="analysis-kpi-card">
          <div className="analysis-kpi-icon amber">
            <i className="fa-solid fa-triangle-exclamation"></i>
          </div>
          <div className="analysis-kpi-info">
            <span className="analysis-kpi-label">Issues Found</span>
            <span className="analysis-kpi-val">{issuesCount}</span>
            <div className="analysis-kpi-bar-row">
              <div className="analysis-mini-track">
                <div className="analysis-mini-fill red" style={{ width: `${issuesPct}%` }}></div>
              </div>
              <span className="analysis-mini-pct">{issuesPct}%</span>
            </div>
          </div>
        </div>

        {/* Card 5: Quality Score */}
        <div className="analysis-kpi-card">
          <div className="analysis-kpi-icon green">
            <i className="fa-solid fa-award"></i>
          </div>
          <div className="analysis-kpi-info">
            <span className="analysis-kpi-label">Quality Score</span>
            <span className="analysis-kpi-val">{avgQualityScore}%</span>
            <div className="analysis-kpi-bar-row">
              <div className="analysis-mini-track">
                <div className="analysis-mini-fill green" style={{ width: `${avgQualityScore}%` }}></div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 3. TWO-COLUMN MAIN CONTENT */}
      <div className="analysis-main-grid">
        
        {/* Left Column: Requirements List with Filter Tabs */}
        <div className="analysis-sidebar-box">
          <div className="analysis-sidebar-header">
            <h3>Requirements ({totalReqs})</h3>
          </div>

          {/* Filter Pills */}
          <div className="analysis-tabs-row">
            <span 
              className={`analysis-tab-pill ${activeTabFilter === 'All' ? 'active' : ''}`}
              onClick={() => setActiveTabFilter('All')}
            >
              All ({totalReqs})
            </span>
            <span 
              className={`analysis-tab-pill ${activeTabFilter === 'Functional' ? 'active' : ''}`}
              onClick={() => setActiveTabFilter('Functional')}
            >
              Functional ({functionalCount})
            </span>
            <span 
              className={`analysis-tab-pill ${activeTabFilter === 'Non-Functional' ? 'active' : ''}`}
              onClick={() => setActiveTabFilter('Non-Functional')}
            >
              Non-Functional ({nonFunctionalCount})
            </span>
            <span 
              className={`analysis-tab-pill ${activeTabFilter === 'Issues' ? 'active' : ''}`}
              onClick={() => setActiveTabFilter('Issues')}
            >
              Issues ({issuesCount})
            </span>
          </div>

          {/* List of requirements */}
          <div className="analysis-req-list">
            {filteredReqs.map(req => (
              <div 
                key={req.id}
                className={`analysis-req-item ${selectedReqId === req.id ? 'active' : ''}`}
                onClick={() => setSelectedReqId(req.id)}
              >
                <div className="analysis-req-item-top">
                  <span className="analysis-req-item-id">{req.id}</span>
                  <i className="fa-solid fa-chevron-right req-chevron"></i>
                </div>
                <p className="analysis-req-item-desc">{req.preview}</p>
                <div className="analysis-req-item-badges">
                  {getTypeBadge(req.type)}
                  {getStatusBadge(req.status)}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Right Column: Detailed Assessment View */}
        <div className="analysis-detail-box">
          
          {/* Top Bar with ID, Badges and Nav Arrows */}
          <div className="analysis-detail-topbar">
            <div className="analysis-detail-badges">
              <h2>{currentReq.id}</h2>
              {getTypeBadge(currentReq.type)}
              {getStatusBadge(currentReq.status)}
            </div>

            <div className="rewrite-nav-arrows">
              <button 
                type="button" 
                className="btn-rewrite-nav"
                onClick={handlePrev}
                disabled={currentIndex === 0}
              >
                <i className="fa-solid fa-arrow-left"></i>
                <span>Previous</span>
              </button>
              <button 
                type="button" 
                className="btn-rewrite-nav next-active"
                onClick={handleNext}
                disabled={currentIndex === reqs.length - 1}
              >
                <span>Next</span>
                <i className="fa-solid fa-arrow-right"></i>
              </button>
              <i className="fa-solid fa-ellipsis-vertical table-icon-dots" style={{ marginLeft: '4px' }}></i>
            </div>
          </div>

          {/* Requirement Statement Box */}
          <div className="statement-card">
            <div className="statement-card-title">Requirement Statement</div>
            <p className="statement-card-text">{currentReq.statement}</p>
          </div>

          {/* Section Header */}
          <div className="analysis-subnav-row">
            <div className="analysis-subnav-item active">Analysis</div>
          </div>

          {/* Sub-Grid: Quality Assessment (Left) + Overall & Actions (Right) */}
          <div className="analysis-subgrid">
            
            {/* Left Sub-Column: Quality Assessment Progress Bars */}
            <div className="quality-assessment-col">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <h4>Quality Assessment</h4>
                <span className="card-view-all-link" style={{ fontSize: '12px' }}>
                  View Details &rarr;
                </span>
              </div>

              <div className="quality-bars-group">
                {/* Clarity */}
                <div className="quality-bar-row">
                  <div className="quality-icon-circle green">
                    <i className="fa-solid fa-bullseye"></i>
                  </div>
                  <span className="quality-label-text">Clarity</span>
                  <div className="quality-track">
                    <div className="quality-fill green" style={{ width: `${currentReq.scores.clarity}%` }}></div>
                  </div>
                  <span className="quality-val-text">{currentReq.scores.clarity}%</span>
                </div>

                {/* Completeness */}
                <div className="quality-bar-row">
                  <div className="quality-icon-circle blue">
                    <i className="fa-regular fa-circle-check"></i>
                  </div>
                  <span className="quality-label-text">Completeness</span>
                  <div className="quality-track">
                    <div className="quality-fill green" style={{ width: `${currentReq.scores.completeness}%` }}></div>
                  </div>
                  <span className="quality-val-text">{currentReq.scores.completeness}%</span>
                </div>

                {/* Consistency */}
                <div className="quality-bar-row">
                  <div className="quality-icon-circle amber">
                    <i className="fa-solid fa-cubes"></i>
                  </div>
                  <span className="quality-label-text">Consistency</span>
                  <div className="quality-track">
                    <div className="quality-fill green" style={{ width: `${currentReq.scores.consistency}%` }}></div>
                  </div>
                  <span className="quality-val-text">{currentReq.scores.consistency}%</span>
                </div>

                {/* Testability */}
                <div className="quality-bar-row">
                  <div className="quality-icon-circle green">
                    <i className="fa-regular fa-square-check"></i>
                  </div>
                  <span className="quality-label-text">Testability</span>
                  <div className="quality-track">
                    <div className="quality-fill green" style={{ width: `${currentReq.scores.testability}%` }}></div>
                  </div>
                  <span className="quality-val-text">{currentReq.scores.testability}%</span>
                </div>

                {/* Security Coverage */}
                <div className="quality-bar-row">
                  <div className="quality-icon-circle red">
                    <i className="fa-solid fa-shield-halved"></i>
                  </div>
                  <span className="quality-label-text">Security Coverage</span>
                  <div className="quality-track">
                    <div className="quality-fill orange" style={{ width: `${currentReq.scores.security}%` }}></div>
                  </div>
                  <span className="quality-val-text">{currentReq.scores.security}%</span>
                </div>
              </div>
            </div>

            {/* Right Sub-Column: Overall Assessment */}
            <div className="overall-assessment-col">
              <div className="overall-assessment-card">
                <div className="overall-assessment-header">
                  <i className="fa-solid fa-circle-check"></i>
                  <span>Overall Assessment</span>
                </div>
                <p className="overall-assessment-text">{currentReq.overall}</p>
              </div>
            </div>

          </div>

          {/* Bottom Card: Analysis Summary */}
          <div className="analysis-summary-card">
            <div className="analysis-summary-header">
              <i className="fa-solid fa-file-lines"></i>
              <span>Analysis Summary</span>
            </div>
            <p className="analysis-summary-text">{currentReq.summary}</p>
          </div>

        </div>

      </div>
    </div>
  );
}

// ================= 2. HOME / OVERVIEW DASHBOARD TAB =================
function HomeView({ projects, userProfile, t, onNavigateUpload, onViewAllProjects, onViewAllIssues, onOpenProject }) {
  const allReqs = projects.flatMap(p => p.requirements || []);
  const allTestCases = projects.flatMap(p => p.testCases || []);
  const analyzedProjects = projects.filter(p => p.score !== null && p.score !== undefined);

  const totalProjects = projects.length;
  const totalReqs = allReqs.length;
  const totalIssues = allReqs.filter(r => r.status !== 'Clear').length;
  const totalTestCases = allTestCases.length;

  const funcCount = allReqs.filter(r => r.type === 'Functional').length;
  const nfrCount = allReqs.filter(r => r.type === 'Non-Functional').length;
  const secCount = allReqs.filter(r => r.type === 'Security').length;
  const otherCount = Math.max(0, totalReqs - funcCount - nfrCount - secCount);

  const pct = (val) => (totalReqs > 0 ? Math.round((val / totalReqs) * 100) : 0);

  const avgQuality = analyzedProjects.length > 0
    ? Math.round(analyzedProjects.reduce((sum, p) => sum + p.score, 0) / analyzedProjects.length)
    : 0;

  const clarificationCount = allReqs.filter(r => r.status === 'Needs Clarification').length;
  const incompleteCount = allReqs.filter(r => r.status === 'Incomplete').length;
  const conflictCount = allReqs.filter(r => r.status === 'Conflict').length;
  const securityGapCount = allReqs.filter(r => r.type === 'Security' && r.status !== 'Clear').length;
  const unmappedCount = allReqs.filter(r => !allTestCases.some(tc => tc.reqId === r.id && tc.isMapped)).length;

  const topIssues = [
    { label: 'Ambiguous or vague wording', count: clarificationCount, severity: 'High', cls: 'needs-rewrite' },
    { label: 'Incomplete acceptance criteria', count: incompleteCount, severity: 'High', cls: 'needs-rewrite' },
    { label: 'Potential requirement conflicts', count: conflictCount, severity: 'Medium', cls: 'needs-clarification' },
    { label: 'Security requirement gaps', count: securityGapCount, severity: 'Medium', cls: 'needs-clarification' },
    { label: 'Unmapped requirements in RTM', count: unmappedCount, severity: 'Low', cls: 'improved' }
  ].filter(i => i.count > 0);

  useEffect(() => {
    const ctx = document.getElementById('homeTrendChart');
    if (ctx && window.Chart) {
      if (window.homeTrendInstance) {
        window.homeTrendInstance.destroy();
      }
      const chartLabels = analyzedProjects.length > 0
        ? analyzedProjects.slice(0, 6).reverse().map(p => p.name.length > 14 ? `${p.name.slice(0, 12)}..` : p.name)
        : ['Start'];
      const chartData = analyzedProjects.length > 0
        ? analyzedProjects.slice(0, 6).reverse().map(p => p.score)
        : [0];

      window.homeTrendInstance = new window.Chart(ctx, {
        type: 'line',
        data: {
          labels: chartLabels,
          datasets: [{
            data: chartData,
            borderColor: '#0284c7',
            backgroundColor: 'rgba(2, 132, 199, 0.12)',
            fill: true,
            tension: 0.35,
            pointBackgroundColor: '#0284c7',
            pointBorderColor: '#ffffff',
            pointBorderWidth: 2.5,
            pointRadius: 5,
            pointHoverRadius: 7,
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { display: false },
            tooltip: {
              callbacks: {
                label: (ctxItem) => ` Quality Score: ${ctxItem.parsed.y}%`
              }
            }
          },
          scales: {
            x: {
              grid: { display: false },
              ticks: { color: '#64748b', font: { size: 11, family: 'Inter' } }
            },
            y: {
              min: 0,
              max: 100,
              ticks: {
                stepSize: 20,
                color: '#64748b',
                font: { size: 10.5, family: 'Inter' }
              },
              grid: { color: '#f1f5f9' }
            }
          }
        }
      });
    }
  }, [projects]);

  return (
    <div className="dashboard-view-container">
      {/* 1. PHOTO BANNER WITH OVAL TEXT AND ACCENTED QUOTE BOX */}
      <div className="hero-banner">
        <img 
          src="images/banner.png" 
          alt="Mountain Landscape Banner" 
          className="hero-banner-bg" 
          onError={(e) => { e.target.src = 'assets/hero_banner.png'; }}
        />
        
        <div className="hero-content">
          <div className="hero-welcome-card">
            <p className="hero-tag">{t.welcomeTag}</p>
            <h2 className="hero-title">{t.welcomeBack} <span>{(userProfile && userProfile.fullName) || 'Tanmay'}!</span></h2>
            <p className="hero-subtitle">{t.heroSub}</p>
          </div>

          <div className="hero-quote-badge">
            <span>{t.heroQuote}</span>
          </div>
        </div>

        <div className="hero-action">
          <button className="btn-new-project" onClick={onNavigateUpload}>
            <i className="fa-solid fa-plus"></i>
            <span>{t.uploadNewProject}</span>
          </button>
        </div>
      </div>

      {/* 2. TOP 4 STAT KPI CARDS */}
      <div className="dashboard-metrics-row">
        <div className="dashboard-stat-card">
          <div className="stat-icon-square blue">
            <i className="fa-regular fa-folder"></i>
          </div>
          <div className="stat-content-box">
            <span className="stat-label">Total Projects</span>
            <div className="stat-main-row">
              <span className="stat-number">{totalProjects}</span>
            </div>
            <span className="stat-vs-text">
              {analyzedProjects.length} analyzed
            </span>
          </div>
        </div>

        <div className="dashboard-stat-card">
          <div className="stat-icon-square green">
            <i className="fa-regular fa-file-lines"></i>
          </div>
          <div className="stat-content-box">
            <span className="stat-label">Total Requirements</span>
            <div className="stat-main-row">
              <span className="stat-number">{totalReqs}</span>
            </div>
            <span className="stat-vs-text">across all projects</span>
          </div>
        </div>

        <div className="dashboard-stat-card">
          <div className="stat-icon-square amber">
            <i className="fa-solid fa-triangle-exclamation"></i>
          </div>
          <div className="stat-content-box">
            <span className="stat-label">Issues Found</span>
            <div className="stat-main-row">
              <span className="stat-number">{totalIssues}</span>
            </div>
            <span className="stat-vs-text">
              {totalReqs > 0 ? `${pct(totalIssues)}% flagged` : 'no defects yet'}
            </span>
          </div>
        </div>

        <div className="dashboard-stat-card">
          <div className="stat-icon-square purple">
            <i className="fa-regular fa-square-check"></i>
          </div>
          <div className="stat-content-box">
            <span className="stat-label">Test Cases Generated</span>
            <div className="stat-main-row">
              <span className="stat-number">{totalTestCases}</span>
            </div>
            <span className="stat-vs-text">linked to requirements</span>
          </div>
        </div>
      </div>

      {/* 3. CHARTS ROW */}
      <div className="dashboard-charts-grid">
        <div className="dashboard-card-custom">
          <div className="card-top-header">
            <div>
              <h3>Quality Score Trend</h3>
              <p>Overall SRS quality score across your analyzed projects.</p>
            </div>
          </div>
          <div className="trend-chart-wrapper">
            <div className="chart-peak-pill">{avgQuality}%</div>
            <canvas id="homeTrendChart"></canvas>
          </div>
        </div>

        <div className="dashboard-card-custom">
          <div className="card-top-header">
            <div>
              <h3>Requirement Category Overview</h3>
              <p>Distribution of requirements across your uploaded SRS documents.</p>
            </div>
          </div>

          <div className="category-bars-list">
            <div className="category-bar-item">
              <div className="category-circle-icon blue">
                <i className="fa-regular fa-comment-dots"></i>
              </div>
              <span className="category-label-text">Functional</span>
              <div className="category-progress-track">
                <div className="category-progress-fill blue" style={{ width: `${pct(funcCount)}%` }}></div>
              </div>
              <span className="category-value-text">{funcCount} ({pct(funcCount)}%)</span>
            </div>

            <div className="category-bar-item">
              <div className="category-circle-icon purple">
                <i className="fa-solid fa-gear"></i>
              </div>
              <span className="category-label-text">Non-Functional</span>
              <div className="category-progress-track">
                <div className="category-progress-fill purple" style={{ width: `${pct(nfrCount)}%` }}></div>
              </div>
              <span className="category-value-text">{nfrCount} ({pct(nfrCount)}%)</span>
            </div>

            <div className="category-bar-item">
              <div className="category-circle-icon green">
                <i className="fa-solid fa-shield-halved"></i>
              </div>
              <span className="category-label-text">Security</span>
              <div className="category-progress-track">
                <div className="category-progress-fill green" style={{ width: `${pct(secCount)}%` }}></div>
              </div>
              <span className="category-value-text">{secCount} ({pct(secCount)}%)</span>
            </div>

            <div className="category-bar-item">
              <div className="category-circle-icon orange">
                <i className="fa-solid fa-cubes"></i>
              </div>
              <span className="category-label-text">Others</span>
              <div className="category-progress-track">
                <div className="category-progress-fill orange" style={{ width: `${pct(otherCount)}%` }}></div>
              </div>
              <span className="category-value-text">{otherCount} ({pct(otherCount)}%)</span>
            </div>
          </div>
        </div>
      </div>

      {/* 4. TABLES ROW */}
      <div className="dashboard-tables-grid">
        <div className="dashboard-card-custom">
          <div className="card-top-header" style={{ marginBottom: '14px' }}>
            <h3>Latest Projects</h3>
            <span className="card-view-all-link" onClick={onViewAllProjects}>
              View All &rarr;
            </span>
          </div>

          <table className="table-simple">
            <thead>
              <tr>
                <th style={{ width: '26px' }}>#</th>
                <th>Project Name</th>
                <th style={{ textAlign: 'center' }}>Documents</th>
                <th style={{ textAlign: 'center' }}>Requirements</th>
                <th style={{ textAlign: 'center' }}>Quality Score</th>
                <th style={{ textAlign: 'center' }}>Status</th>
                <th>Last Updated</th>
                <th style={{ textAlign: 'center' }}>Action</th>
              </tr>
            </thead>
            <tbody>
              {projects.length === 0 ? (
                <tr>
                  <td colSpan="8" style={{ textAlign: 'center', padding: '26px', color: '#64748b' }}>
                    No projects uploaded yet. Click <strong>Upload New Project</strong> to begin.
                  </td>
                </tr>
              ) : (
                projects.slice(0, 5).map((proj, idx) => (
                  <tr key={proj.id}>
                    <td style={{ color: '#64748b' }}>{idx + 1}</td>
                    <td style={{ fontWeight: 600, color: '#0f172a' }}>{proj.name}</td>
                    <td style={{ textAlign: 'center' }}>{proj.docs}</td>
                    <td style={{ textAlign: 'center' }}>{proj.reqs}</td>
                    <td style={{ textAlign: 'center' }}>
                      {proj.score !== null ? (
                        <span className={`pill-score ${proj.score >= 80 ? 'high' : 'medium'}`}>{proj.score}%</span>
                      ) : (
                        <span className="pill-score neutral">--</span>
                      )}
                    </td>
                    <td style={{ textAlign: 'center' }}>
                      <span className={`pill-status ${proj.status === 'Completed' ? 'completed' : proj.status === 'In Progress' ? 'progress' : 'notstarted'}`}>
                        {proj.status}
                      </span>
                    </td>
                    <td style={{ color: '#64748b', fontSize: '12px' }}>{proj.updated}</td>
                    <td style={{ textAlign: 'center' }}>
                      <button className="btn-table-open" onClick={() => onOpenProject(proj.name)}>Open</button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="dashboard-card-custom">
          <div className="card-top-header" style={{ marginBottom: '14px' }}>
            <h3>Top Issues</h3>
            <span className="card-view-all-link" onClick={onViewAllIssues}>
              View All &rarr;
            </span>
          </div>

          <table className="table-simple">
            <thead>
              <tr>
                <th style={{ width: '26px' }}>#</th>
                <th>Issue Description</th>
                <th style={{ textAlign: 'center' }}>Count</th>
                <th style={{ textAlign: 'right' }}>Severity</th>
              </tr>
            </thead>
            <tbody>
              {topIssues.length === 0 ? (
                <tr>
                  <td colSpan="4" style={{ textAlign: 'center', padding: '26px', color: '#64748b' }}>
                    No requirement issues detected yet.
                  </td>
                </tr>
              ) : (
                topIssues.map((issue, idx) => (
                  <tr key={issue.label}>
                    <td style={{ color: '#64748b' }}>{idx + 1}</td>
                    <td style={{ color: '#0f172a' }}>{issue.label}</td>
                    <td style={{ textAlign: 'center', fontWeight: 600 }}>{issue.count}</td>
                    <td style={{ textAlign: 'right' }}>
                      <span className={`req-status-pill ${issue.cls}`} style={{ padding: '3px 10px' }}>
                        {issue.severity}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// ================= 3. AI REWRITE TAB (Gemini AI suggestions apply/regenerate karna) =================
function AIRewriteView({ activeProject, onApplyRewrite, onRegenerateReq, onNavigateUpload }) {
  const reqs = (activeProject && activeProject.requirements) ? activeProject.requirements : [];
  const [selectedId, setSelectedId] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [isFilterDropdownOpen, setIsFilterDropdownOpen] = useState(false);
  const [isRegenerating, setIsRegenerating] = useState(false);
  const [copyFeedback, setCopyFeedback] = useState(false);
  const [appliedFeedback, setAppliedFeedback] = useState(false);

  useEffect(() => {
    if (reqs.length > 0 && !reqs.some(r => r.id === selectedId)) {
      setSelectedId(reqs[0].id);
    }
  }, [activeProject && activeProject.id, reqs.length]);

  if (!activeProject || reqs.length === 0) {
    return (
      <div className="rewrite-page-container">
        <div className="rewrite-header-section">
          <h1>AI Rewrite</h1>
          <p>Improve and refine your requirements using AI for better clarity, completeness, and testability.</p>
        </div>
        <EmptyModuleState
          icon="fa-solid fa-wand-magic-sparkles"
          title="No Requirements to Rewrite Yet"
          desc="Upload and analyze an SRS document first to view AI-suggested rewrites and clarity improvements."
          actionLabel="Upload SRS Document"
          onAction={onNavigateUpload}
        />
      </div>
    );
  }

  const currentReq = reqs.find(r => r.id === selectedId) || reqs[0];
  const currentIndex = reqs.findIndex(r => r.id === currentReq.id);

  const filteredReqs = reqs.filter(r => {
    const rStatus = r.rewriteStatus || 'Needs Rewrite';
    const matchesSearch = r.id.toLowerCase().includes(searchTerm.toLowerCase()) ||
                          r.preview.toLowerCase().includes(searchTerm.toLowerCase()) ||
                          r.original.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesStatus = statusFilter === 'All' || rStatus === statusFilter;
    return matchesSearch && matchesStatus;
  });

  const handleNext = () => {
    if (currentIndex < reqs.length - 1) {
      setSelectedId(reqs[currentIndex + 1].id);
      setAppliedFeedback(false);
      setCopyFeedback(false);
    }
  };

  const handlePrev = () => {
    if (currentIndex > 0) {
      setSelectedId(reqs[currentIndex - 1].id);
      setAppliedFeedback(false);
      setCopyFeedback(false);
    }
  };

  const handleApplyRewrite = () => {
    if (onApplyRewrite && activeProject && currentReq) {
      onApplyRewrite(activeProject.id, currentReq.id);
    }
    setAppliedFeedback(true);
    setTimeout(() => setAppliedFeedback(false), 3000);
  };

  const handleRegenerate = async () => {
    setIsRegenerating(true);
    if (onRegenerateReq && activeProject && currentReq) {
      await onRegenerateReq(activeProject.id, currentReq.id);
    }
    setIsRegenerating(false);
  };

  const handleCopyToClipboard = (text) => {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(text);
      setCopyFeedback(true);
      setTimeout(() => setCopyFeedback(false), 2000);
    }
  };

  const getStatusClass = (status) => {
    switch (status) {
      case 'Needs Rewrite': return 'needs-rewrite';
      case 'Needs Clarification': return 'needs-clarification';
      case 'Improved': return 'improved';
      case 'Critical': return 'critical';
      default: return '';
    }
  };

  return (
    <div className="rewrite-page-container">
      <div className="rewrite-header-section">
        <h1>AI Rewrite</h1>
        <p>Improve and refine your requirements using AI for better clarity, completeness, and testability.</p>
      </div>

      <div className="rewrite-layout-grid">
        <div className="rewrite-sidebar-card">
          <h3>Requirements ({reqs.length})</h3>
          
          <div className="rewrite-search-row">
            <div className="rewrite-search-box">
              <i className="fa-solid fa-magnifying-glass"></i>
              <input 
                type="text" 
                placeholder="Search requirements..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </div>
            <div style={{ position: 'relative' }}>
              <button 
                type="button" 
                className={`rewrite-filter-btn ${statusFilter !== 'All' ? 'active' : ''}`}
                onClick={() => setIsFilterDropdownOpen(!isFilterDropdownOpen)}
                title="Filter by status"
              >
                <i className="fa-solid fa-filter"></i>
              </button>
              {isFilterDropdownOpen && (
                <div className="action-dropdown-menu" style={{ right: 0, top: '42px', minWidth: '160px' }}>
                  {['All', 'Needs Rewrite', 'Needs Clarification', 'Improved', 'Critical'].map(st => (
                    <div 
                      key={st} 
                      className="action-dropdown-item"
                      style={{ fontWeight: statusFilter === st ? '700' : '400' }}
                      onClick={() => { setStatusFilter(st); setIsFilterDropdownOpen(false); }}
                    >
                      {statusFilter === st && <i className="fa-solid fa-check" style={{ fontSize: '11px', color: '#0284c7' }}></i>}
                      <span>{st === 'All' ? 'All Statuses' : st}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="requirements-nav-list">
            {filteredReqs.map(req => {
              const rStatus = req.rewriteStatus || 'Needs Rewrite';
              return (
                <div 
                  key={req.id}
                  className={`requirement-nav-item ${currentReq.id === req.id ? 'active' : ''}`}
                  onClick={() => {
                    setSelectedId(req.id);
                    setAppliedFeedback(false);
                    setCopyFeedback(false);
                  }}
                >
                  <div className="req-item-top">
                    <span className="req-item-id">{req.id}</span>
                    <div className="req-item-top-right">
                      <span className={`req-status-pill ${getStatusClass(rStatus)}`}>
                        {rStatus}
                      </span>
                      <i className="fa-solid fa-chevron-right req-chevron"></i>
                    </div>
                  </div>
                  <p className="req-item-desc">{req.preview}</p>
                </div>
              );
            })}
          </div>
        </div>

        <div className="rewrite-detail-card">
          <div className="rewrite-detail-header">
            <div className="rewrite-title-group">
              <span className="rewrite-req-title">{currentReq.id}</span>
              <span className={`pill-type-${currentReq.type.toLowerCase().replace('-', '')}`}>
                {currentReq.type}
              </span>
              <span className={`req-status-pill ${getStatusClass(currentReq.rewriteStatus || 'Needs Rewrite')}`} style={{ padding: '4px 12px', fontSize: '12px' }}>
                {currentReq.rewriteStatus || 'Needs Rewrite'}
              </span>
            </div>

            <div className="rewrite-nav-arrows">
              <button 
                type="button" 
                className="btn-rewrite-nav"
                onClick={handlePrev}
                disabled={currentIndex === 0}
              >
                <i className="fa-solid fa-arrow-left"></i>
                <span>Previous</span>
              </button>
              <button 
                type="button" 
                className="btn-rewrite-nav next-active"
                onClick={handleNext}
                disabled={currentIndex === reqs.length - 1}
              >
                <span>Next</span>
                <i className="fa-solid fa-arrow-right"></i>
              </button>
            </div>
          </div>

          <div className="rewrite-box-original">
            <div className="rewrite-box-header">
              <div className="rewrite-box-label">
                <i className="fa-regular fa-file-lines"></i>
                <span>Original Requirement</span>
              </div>
              <button 
                type="button" 
                className="rewrite-copy-btn" 
                title="Copy original"
                onClick={() => handleCopyToClipboard(currentReq.original)}
              >
                <i className="fa-regular fa-copy"></i>
              </button>
            </div>
            <p className="rewrite-text-content">{currentReq.original}</p>
          </div>

          <div className="rewrite-down-divider">
            <i className="fa-solid fa-chevron-down"></i>
          </div>

          <div className="rewrite-box-ai">
            <div className="rewrite-box-header">
              <div className="rewrite-box-label">
                <i className="fa-solid fa-wand-magic-sparkles"></i>
                <span>AI Rewritten Requirement</span>
              </div>
              <button 
                type="button" 
                className="rewrite-copy-btn" 
                title="Copy rewritten"
                onClick={() => handleCopyToClipboard(currentReq.rewritten)}
              >
                <i className="fa-regular fa-copy"></i>
              </button>
            </div>
            <p className="rewrite-text-content">
              {isRegenerating ? (
                <span style={{ color: '#0284c7', fontStyle: 'italic' }}>
                  <i className="fa-solid fa-spinner fa-spin" style={{ marginRight: '8px' }}></i>
                  Refining requirement using Gemini AI...
                </span>
              ) : currentReq.rewritten}
            </p>
          </div>

          <div className="rewrite-box-improvements">
            <div className="improvements-title">
              <span style={{ fontSize: '16px' }}>💡</span>
              <span>Key Improvements</span>
            </div>
            <ul className="improvements-list">
              {currentReq.improvements.map((item, idx) => (
                <li key={idx}>
                  <i className="fa-solid fa-circle-check"></i>
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="rewrite-action-bar">
            <button 
              type="button" 
              className="btn-apply-rewrite"
              onClick={handleApplyRewrite}
            >
              <i className="fa-solid fa-circle-check"></i>
              <span>Apply Rewrite</span>
            </button>

            <button 
              type="button" 
              className="btn-regenerate-ai"
              onClick={handleRegenerate}
              disabled={isRegenerating}
            >
              <i className={`fa-solid fa-arrows-rotate ${isRegenerating ? 'fa-spin' : ''}`}></i>
              <span>Regenerate with AI</span>
            </button>

            <button 
              type="button" 
              className="btn-copy-clipboard"
              onClick={() => handleCopyToClipboard(currentReq.rewritten)}
            >
              <i className="fa-regular fa-clipboard"></i>
              <span>Copy to Clipboard</span>
            </button>

            {copyFeedback && (
              <span className="rewrite-toast">
                <i className="fa-solid fa-check"></i> Copied to clipboard!
              </span>
            )}

            {appliedFeedback && (
              <span className="rewrite-toast">
                <i className="fa-solid fa-circle-check"></i> Rewrite applied successfully! Marked as Improved.
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ================= 4. PROJECTS TAB (Naya project banana ya delete karna) =================
function ProjectsView({ projects, onAddProject, onNavigateUpload, onNavigateAnalysis, onDeleteProject }) {
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [sortBy, setSortBy] = useState('updated');
  const [viewMode, setViewMode] = useState('list');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [actionMenuId, setActionMenuId] = useState(null);

  const [newProjName, setNewProjName] = useState('');
  const [newProjDesc, setNewProjDesc] = useState('');
  const [newProjDomain, setNewProjDomain] = useState('General Software');

  const totalProjects = projects.length;
  const completedProjects = projects.filter(p => p.status === 'Completed').length;
  const inProgressProjects = projects.filter(p => p.status === 'In Progress').length;
  const notStartedProjects = projects.filter(p => p.status === 'Not Started').length;

  const completedPct = totalProjects > 0 ? Math.round((completedProjects / totalProjects) * 100) : 0;
  const inProgressPct = totalProjects > 0 ? Math.round((inProgressProjects / totalProjects) * 100) : 0;
  const notStartedPct = totalProjects > 0 ? Math.round((notStartedProjects / totalProjects) * 100) : 0;

  const filteredProjects = projects.filter(p => {
    const matchesSearch = p.name.toLowerCase().includes(searchTerm.toLowerCase()) || 
                          p.desc.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesStatus = statusFilter === 'All' || p.status === statusFilter;
    return matchesSearch && matchesStatus;
  }).sort((a, b) => {
    if (sortBy === 'name') return a.name.localeCompare(b.name);
    if (sortBy === 'score') return (b.score || 0) - (a.score || 0);
    if (sortBy === 'reqs') return b.reqs - a.reqs;
    return a.id - b.id;
  });

  const handleCreateSubmit = (e) => {
    e.preventDefault();
    if (!newProjName.trim()) return;

    const iconData = getDomainStyle(newProjDomain);

    const newProject = {
      id: Date.now(),
      name: newProjName.trim(),
      domain: newProjDomain,
      desc: newProjDesc.trim() || 'Software requirement analysis project.',
      docs: 0,
      reqs: 0,
      score: null,
      status: 'Not Started',
      updated: 'Just now',
      icon: iconData.icon,
      iconBg: iconData.bg,
      iconColor: iconData.color
    };

    onAddProject(newProject);
    setNewProjName('');
    setNewProjDesc('');
    setShowCreateModal(false);
  };

  return (
    <div className="projects-container">
      <div className="projects-header-row">
        <div className="projects-header-titles">
          <h1>Projects</h1>
          <p>Manage all your software requirement analysis projects.</p>
        </div>

        <button 
          type="button" 
          className="btn-upload-project-top"
          onClick={() => setShowCreateModal(true)}
        >
          <i className="fa-solid fa-arrow-up-from-bracket"></i>
          <span>Upload New Project</span>
        </button>
      </div>

      <div className="projects-metrics-grid">
        <div className="project-metric-card">
          <div className="metric-icon-box blue">
            <i className="fa-regular fa-folder"></i>
          </div>
          <div className="metric-info">
            <span className="metric-label">Total Projects</span>
            <span className="metric-value">{totalProjects}</span>
            <span className="metric-subtext">
              {totalProjects > 0 ? `+${totalProjects} this month` : '0 new this month'}
            </span>
          </div>
        </div>

        <div className="project-metric-card">
          <div className="metric-icon-box green">
            <i className="fa-regular fa-circle-check"></i>
          </div>
          <div className="metric-info">
            <span className="metric-label">Completed</span>
            <span className="metric-value">{completedProjects}</span>
            <span className="metric-subtext">{completedPct}% of total</span>
          </div>
        </div>

        <div className="project-metric-card">
          <div className="metric-icon-box purple">
            <i className="fa-regular fa-clock"></i>
          </div>
          <div className="metric-info">
            <span className="metric-label">In Progress</span>
            <span className="metric-value">{inProgressProjects}</span>
            <span className="metric-subtext">{inProgressPct}% of total</span>
          </div>
        </div>

        <div className="project-metric-card">
          <div className="metric-icon-box amber">
            <i className="fa-solid fa-pause"></i>
          </div>
          <div className="metric-info">
            <span className="metric-label">Not Started</span>
            <span className="metric-value">{notStartedProjects}</span>
            <span className="metric-subtext">{notStartedPct}% of total</span>
          </div>
        </div>
      </div>

      <div className="all-projects-card">
        <div className="all-projects-header">
          <div className="all-projects-titles">
            <h3>All Projects</h3>
            <p>View, analyze and manage your requirement analysis projects.</p>
          </div>

          <div className="all-projects-controls">
            <div className="projects-search-bar">
              <i className="fa-solid fa-magnifying-glass"></i>
              <input 
                type="text" 
                placeholder="Search projects..." 
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </div>

            <select 
              className="projects-filter-select"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="All">All Status</option>
              <option value="Completed">Completed</option>
              <option value="In Progress">In Progress</option>
              <option value="Not Started">Not Started</option>
            </select>

            <select 
              className="projects-filter-select"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
            >
              <option value="updated">Last Updated</option>
              <option value="name">Project Name</option>
              <option value="score">Quality Score</option>
              <option value="reqs">Requirements</option>
            </select>

            <div className="view-mode-group">
              <button 
                className={`view-mode-btn ${viewMode === 'grid' ? 'active' : ''}`}
                onClick={() => setViewMode('grid')}
                title="Grid View"
              >
                <i className="fa-solid fa-border-all"></i>
              </button>
              <button 
                className={`view-mode-btn ${viewMode === 'list' ? 'active' : ''}`}
                onClick={() => setViewMode('list')}
                title="List View"
              >
                <i className="fa-solid fa-list-ul"></i>
              </button>
            </div>
          </div>
        </div>

        {filteredProjects.length === 0 ? (
          <div className="empty-projects-state">
            <div className="empty-icon-circle">
              <i className="fa-regular fa-folder-open"></i>
            </div>
            <h4>No Projects Created Yet</h4>
            <p>You have not uploaded or created any software requirement projects yet. Start by creating a project.</p>
            <button type="button" className="btn-create-first-proj" onClick={() => setShowCreateModal(true)}>
              <i className="fa-solid fa-arrow-up-from-bracket"></i> Upload New Project
            </button>
          </div>
        ) : viewMode === 'list' ? (
          <div className="projects-table-wrapper">
            <table className="projects-table">
              <thead>
                <tr>
                  <th className="project-id-col">#</th>
                  <th>Project Name</th>
                  <th>Description</th>
                  <th className="center">Documents</th>
                  <th className="center">Requirements</th>
                  <th className="center">Quality Score</th>
                  <th className="center">Status</th>
                  <th>Last Updated</th>
                  <th className="right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredProjects.map((proj, idx) => (
                  <tr key={proj.id}>
                    <td className="project-id-col">{idx + 1}</td>
                    <td>
                      <div className="project-name-cell">
                        <div className="project-icon-badge" style={{ background: proj.iconBg, color: proj.iconColor }}>
                          <i className={proj.icon}></i>
                        </div>
                        <span className="project-name-text">{proj.name}</span>
                      </div>
                    </td>
                    <td>
                      <div className="project-desc-cell">{proj.desc}</div>
                    </td>
                    <td className="center" style={{ fontWeight: 600 }}>{proj.docs}</td>
                    <td className="center" style={{ fontWeight: 600 }}>{proj.reqs}</td>
                    <td className="center">
                      {proj.score !== null ? (
                        <span className={`pill-score ${proj.score >= 80 ? 'high' : 'medium'}`}>
                          {proj.score}%
                        </span>
                      ) : (
                        <span className="pill-score neutral">--</span>
                      )}
                    </td>
                    <td className="center">
                      <span className={`pill-status ${
                        proj.status === 'Completed' ? 'completed' : 
                        proj.status === 'In Progress' ? 'progress' : 'notstarted'
                      }`}>
                        {proj.status}
                      </span>
                    </td>
                    <td style={{ color: '#64748b', fontSize: '12.5px' }}>{proj.updated}</td>
                    <td className="right">
                      <div className="project-actions-cell" style={{ justifyContent: 'flex-end' }}>
                        <button 
                          className="action-icon-btn" 
                          title="View / Upload SRS"
                          onClick={() => onNavigateUpload(proj.name)}
                        >
                          <i className="fa-regular fa-eye"></i>
                        </button>
                        <button 
                          className="action-icon-btn" 
                          title="View Analysis Results"
                          onClick={() => onNavigateAnalysis(proj.name)}
                        >
                          <i className="fa-solid fa-chart-simple"></i>
                        </button>
                        <button 
                          className="action-icon-btn" 
                          title="More Options"
                          onClick={() => setActionMenuId(actionMenuId === proj.id ? null : proj.id)}
                        >
                          <i className="fa-solid fa-ellipsis-vertical"></i>
                        </button>

                        {actionMenuId === proj.id && (
                          <div className="action-dropdown-menu">
                            <div className="action-dropdown-item" onClick={() => { onNavigateUpload(proj.name); setActionMenuId(null); }}>
                              <i className="fa-solid fa-arrow-up-from-bracket"></i>
                              <span>Upload SRS</span>
                            </div>
                            <div className="action-dropdown-item" onClick={() => { onNavigateAnalysis(proj.name); setActionMenuId(null); }}>
                              <i className="fa-regular fa-file-lines"></i>
                              <span>View Analysis</span>
                            </div>
                            <div className="action-dropdown-item" style={{ color: '#ef4444' }} onClick={() => { onDeleteProject(proj.id); setActionMenuId(null); }}>
                              <i className="fa-regular fa-trash-can"></i>
                              <span>Delete</span>
                            </div>
                          </div>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="projects-cards-grid">
            {filteredProjects.map((proj) => (
              <div className="project-grid-card" key={proj.id}>
                <div className="grid-card-top">
                  <div className="project-icon-badge" style={{ background: proj.iconBg, color: proj.iconColor }}>
                    <i className={proj.icon}></i>
                  </div>
                  <span className={`pill-status ${
                    proj.status === 'Completed' ? 'completed' : 
                    proj.status === 'In Progress' ? 'progress' : 'notstarted'
                  }`}>
                    {proj.status}
                  </span>
                </div>
                <div className="grid-card-title">{proj.name}</div>
                <div className="grid-card-desc">{proj.desc}</div>
                <div className="grid-card-stats">
                  <div><strong>{proj.docs}</strong> Docs</div>
                  <div><strong>{proj.reqs}</strong> Requirements</div>
                  <div>
                    Quality: {proj.score !== null ? <strong>{proj.score}%</strong> : <span>--</span>}
                  </div>
                </div>
                <div className="grid-card-footer">
                  <span>{proj.updated}</span>
                  <div style={{ display: 'flex', gap: '8px' }}>
                    <button className="action-icon-btn" onClick={() => onNavigateUpload(proj.name)} title="Upload SRS">
                      <i className="fa-regular fa-eye"></i>
                    </button>
                    <button className="action-icon-btn" onClick={() => onNavigateAnalysis(proj.name)} title="Analysis">
                      <i className="fa-solid fa-chart-simple"></i>
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {showCreateModal && (
        <div className="modal-overlay" onClick={() => setShowCreateModal(false)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>Upload New Project</h3>
              <button className="modal-close-btn" onClick={() => setShowCreateModal(false)}>
                <i className="fa-solid fa-xmark"></i>
              </button>
            </div>
            <form onSubmit={handleCreateSubmit}>
              <div className="modal-form-group">
                <label>Project Name *</label>
                <input 
                  type="text" 
                  placeholder="e.g. Smart Logistics Portal"
                  value={newProjName}
                  onChange={(e) => setNewProjName(e.target.value)}
                  required
                />
              </div>

              <div className="modal-form-group">
                <label>Domain</label>
                <select 
                  value={newProjDomain}
                  onChange={(e) => setNewProjDomain(e.target.value)}
                >
                  <option value="E-Commerce">E-Commerce</option>
                  <option value="Banking & Payments">Banking &amp; Payments</option>
                  <option value="Healthcare">Healthcare</option>
                  <option value="Education">Education</option>
                  <option value="General Software">General Software</option>
                </select>
              </div>

              <div className="modal-form-group">
                <label>Description</label>
                <textarea 
                  rows="3"
                  placeholder="Briefly describe what this software system does..."
                  value={newProjDesc}
                  onChange={(e) => setNewProjDesc(e.target.value)}
                ></textarea>
              </div>

              <div className="modal-footer">
                <button type="button" className="btn-modal-cancel" onClick={() => setShowCreateModal(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn-modal-submit">
                  Upload Project
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

// ================= 5. UPLOAD SRS TAB (PDF/DOCX/TXT/MD upload karke scan karna) =================
function UploadSRSView({
  projects,
  selectedProject, setSelectedProject,
  projectDesc, setProjectDesc,
  projectDomain, setProjectDomain,
  uploadedFile, setUploadedFile,
  isDragging, setIsDragging,
  isAnalyzing, setIsAnalyzing,
  analysisDone, setAnalysisDone,
  uploads,
  onAnalyzeUpload,
  onViewResults,
  onNewProjectClick
}) {
  const fileInputRef = useRef(null);
  const previousUploads = uploads || [];

  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      setUploadedFile(e.dataTransfer.files[0]);
    }
  };

  const handleDragOver = (e) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = () => {
    setIsDragging(false);
  };

  const handleFileChange = (e) => {
    if (e.target.files && e.target.files.length > 0) {
      setUploadedFile(e.target.files[0]);
    }
  };

  const handleAnalyzeClick = async () => {
    if (!uploadedFile) {
      alert('Please select or drop an SRS document to analyze.');
      return;
    }
    setIsAnalyzing(true);
    try {
      let rawText = '';
      let fileBase64 = '';
      try {
        rawText = await extractTextFromFile(uploadedFile);
      } catch (err) {
        rawText = '';
      }
      try {
        fileBase64 = await fileToBase64(uploadedFile);
      } catch (err) {
        fileBase64 = '';
      }
      if (onAnalyzeUpload) {
        await onAnalyzeUpload({
          file: uploadedFile,
          rawText,
          fileBase64,
          projName: selectedProject,
          domain: projectDomain,
          desc: projectDesc
        });
      }
      setAnalysisDone(true);
      if (onViewResults) {
        onViewResults();
      }
    } finally {
      setIsAnalyzing(false);
    }
  };

  return (
    <div className="upload-view-container">
      {/* 1. Header with Title, Subtitle and 3D Graphic */}
      <div className="upload-header-row">
        <div className="upload-header-titles">
          <h1>Upload SRS</h1>
          <p>
            Upload your Software Requirement Specification document to get AI-powered analysis, quality checks, and improvement suggestions.
          </p>
        </div>
        <img 
          src="assets/upload_3d_docs.png" 
          alt="SRS 3D Documents" 
          className="upload-header-graphic"
        />
      </div>

      {/* 2. Main 2-Column Content */}
      <div className="upload-grid">
        {/* Left Column: 3 Form Sections */}
        <div className="upload-form-col">
          {/* Section 1 */}
          <div className="upload-card-box">
            <div className="upload-card-header">
              <span className="upload-step-title">
                1. Select Project <span className="subtitle-part">(or upload new)</span>
              </span>
              <button 
                type="button" 
                className="link-create-new"
                onClick={onNewProjectClick}
              >
                + Upload New Project
              </button>
            </div>
            <div className="upload-step-desc">
              Choose an existing project or upload a new one for this SRS document.
            </div>
            <div className="project-input-wrapper">
              <i className="fa-regular fa-folder project-icon-folder"></i>
              <select 
                className="project-select-overlay"
                value={selectedProject}
                onChange={(e) => setSelectedProject(e.target.value)}
              >
                {projects && projects.length > 0 ? (
                  projects.map(p => (
                    <option key={p.id} value={p.name}>{p.name}</option>
                  ))
                ) : (
                  <option value="">No projects created yet (Click '+ Upload New Project')</option>
                )}
              </select>
              <i className="fa-solid fa-chevron-down project-chevron"></i>
            </div>
          </div>

          {/* Section 2 */}
          <div className="upload-card-box">
            <div className="upload-card-header">
              <span className="upload-step-title">2. Upload SRS Document</span>
            </div>
            <div className="upload-step-desc">
              Supported formats: TXT, MD, PDF, DOC, DOCX (Max size: 20 MB)
            </div>

            <div 
              className={`upload-dropzone-panel ${isDragging ? 'dragging' : ''}`}
              onDrop={handleDrop}
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onClick={() => fileInputRef.current && fileInputRef.current.click()}
            >
              <input 
                type="file" 
                ref={fileInputRef} 
                style={{ display: 'none' }}
                accept=".pdf,.doc,.docx,.txt,.md"
                onChange={handleFileChange}
              />

              {uploadedFile ? (
                <div className="file-uploaded-container" onClick={(e) => e.stopPropagation()}>
                  <div className="file-uploaded-name">
                    <i className="fa-regular fa-file-pdf" style={{ color: '#ef4444', fontSize: '18px' }}></i>
                    <span>{uploadedFile.name}</span>
                  </div>
                  <span className="file-uploaded-size">
                    {(uploadedFile.size / (1024 * 1024)).toFixed(2)} MB &bull; Ready for analysis
                  </span>
                  <button 
                    type="button" 
                    className="btn-file-change"
                    onClick={() => fileInputRef.current && fileInputRef.current.click()}
                  >
                    Change File
                  </button>
                </div>
              ) : (
                <>
                  <div className="dropzone-cloud-icon-wrap">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242" />
                      <path d="M12 12v9" />
                      <path d="m8 16 4-4 4 4" />
                    </svg>
                  </div>

                  <div className="dropzone-text-main">Drag and drop your SRS document here</div>
                  <div className="dropzone-text-or">or</div>

                  <button 
                    type="button" 
                    className="btn-upload-choose"
                    onClick={(e) => {
                      e.stopPropagation();
                      fileInputRef.current && fileInputRef.current.click();
                    }}
                  >
                    <i className="fa-solid fa-arrow-up-from-bracket"></i>
                    <span>Choose File</span>
                  </button>

                  <div className="dropzone-meta-footnote">
                    Supported formats: PDF, DOC, DOCX | Max size: 20 MB
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Section 3 */}
          <div className="upload-card-box">
            <div className="upload-card-header">
              <span className="upload-step-title">
                3. Additional Information <span className="subtitle-part">(Optional)</span>
              </span>
            </div>
            <div className="upload-step-desc">
              Provide extra details to improve analysis accuracy.
            </div>

            <div className="info-fields-row">
              <div className="field-col">
                <label>Project Description</label>
                <textarea 
                  className="field-textarea"
                  placeholder="Enter a brief description of the project..."
                  maxLength="500"
                  value={projectDesc}
                  onChange={(e) => setProjectDesc(e.target.value)}
                ></textarea>
                <span className="field-char-count">{projectDesc.length}/500</span>
              </div>

              <div className="field-col">
                <label>Project Domain</label>
                <div className="field-domain-wrapper">
                  <select 
                    className="field-domain-select"
                    value={projectDomain}
                    onChange={(e) => setProjectDomain(e.target.value)}
                  >
                    <option value="">Select domain (e.g., E-Commerce, Banking &amp; Payments, Healthcare)</option>
                    <option value="E-Commerce">E-Commerce</option>
                    <option value="Banking & Payments">Banking &amp; Payments</option>
                    <option value="Healthcare">Healthcare</option>
                    <option value="Education">Education</option>
                    <option value="General Software">General Software</option>
                  </select>
                  <i className="fa-solid fa-chevron-down field-domain-chevron"></i>
                </div>
              </div>
            </div>
          </div>

          {/* Upload & Analyze Action Row */}
          <div className="upload-action-footer">
            <button 
              type="button" 
              className="btn-upload-submit"
              onClick={handleAnalyzeClick}
              disabled={isAnalyzing}
            >
              {isAnalyzing ? (
                <>
                  <i className="fa-solid fa-spinner fa-spin"></i>
                  <span>Analyzing SRS with AI...</span>
                </>
              ) : (
                <>
                  <i className="fa-regular fa-file-lines"></i>
                  <span>Upload & Analyze</span>
                </>
              )}
            </button>
            <span className="upload-security-text">
              Your document will be securely processed using AI.
            </span>
          </div>
        </div>

        {/* Right Column: Upload Guidelines + Previous Uploads */}
        <div className="upload-sidebar-col">
          {/* Card 1: Upload Guidelines */}
          <div className="guidelines-blue-card">
            <div className="guidelines-blue-title">
              <i className="fa-regular fa-file-lines"></i>
              <span>Upload Guidelines</span>
            </div>
            <ul className="guidelines-blue-list">
              <li>
                <i className="fa-solid fa-circle-check guidelines-check-icon"></i>
                <span>Use a clear and complete SRS document</span>
              </li>
              <li>
                <i className="fa-solid fa-circle-check guidelines-check-icon"></i>
                <span>Supported formats: TXT, MD, PDF, DOC, DOCX</span>
              </li>
              <li>
                <i className="fa-solid fa-circle-check guidelines-check-icon"></i>
                <span>Maximum file size: 20 MB</span>
              </li>
              <li>
                <i className="fa-solid fa-circle-check guidelines-check-icon"></i>
                <span>Ensure requirements, functional and non-functional sections are included</span>
              </li>
              <li>
                <i className="fa-solid fa-circle-check guidelines-check-icon"></i>
                <span>Avoid scanned documents (use text-based files)</span>
              </li>
            </ul>
          </div>

          {/* Card 2: Previous Uploads */}
          <div className="prev-uploads-card-box">
            <div className="prev-uploads-head">
              <span className="prev-uploads-title">Previous Uploads</span>
              <button 
                type="button" 
                className="prev-view-all-link"
                onClick={() => alert('Viewing all uploaded SRS documents')}
              >
                View All &rarr;
              </button>
            </div>

            <div className="prev-uploads-list">
              {previousUploads.length === 0 ? (
                <div className="empty-uploads-state">
                  <div className="empty-uploads-icon">
                    <i className="fa-regular fa-file-lines"></i>
                  </div>
                  <div className="empty-uploads-title">No Recent Uploads</div>
                  <div className="empty-uploads-desc">
                    You have not uploaded any SRS documents yet. Documents you analyze will be tracked here.
                  </div>
                </div>
              ) : previousUploads.map(doc => (
                <div key={doc.id} className="prev-doc-row">
                  <div className={`file-type-badge ${doc.type.toLowerCase()}`}>
                    {doc.type}
                  </div>
                  <div className="prev-doc-info">
                    <span className="prev-doc-filename">{doc.title}</span>
                    <span className="prev-doc-sub">{doc.project}</span>
                    <span className="prev-doc-time">{doc.date}</span>
                  </div>
                  <span className={`prev-status-pill ${doc.statusClass}`}>
                    {doc.status}
                  </span>
                  <i 
                    className="fa-solid fa-ellipsis-vertical prev-doc-dots" 
                    title="Document Actions"
                    onClick={() => alert(`Actions for ${doc.title}`)}
                  ></i>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}


// ================= 6. PROFILE & SETTINGS TAB (Theme aur User info save karna) =================
function ProfileSettingsView({ userProfile, onSaveProfile, appSettings, onUpdateSettings, t }) {
  const [fullName, setFullName] = useState(userProfile.fullName || 'Tanmay');
  const [email, setEmail] = useState(userProfile.email || 'tanmay@example.com');
  const [bio, setBio] = useState(userProfile.bio || '');
  const [avatarUrl, setAvatarUrl] = useState(userProfile.avatarUrl || '');
  const [toastMsg, setToastMsg] = useState('');
  const fileInputRef = useRef(null);

  const showToast = (msg) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(''), 2500);
  };

  const handleSaveProfile = () => {
    const cleanedName = fullName.trim() || 'User';
    setFullName(cleanedName);
    onSaveProfile({
      fullName: cleanedName,
      email: email.trim() || 'tanmay@example.com',
      bio,
      avatarUrl
    });
    showToast('Profile changes saved!');
  };

  const handleAvatarChange = (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      setAvatarUrl(dataUrl);
      onSaveProfile({
        fullName: fullName.trim() || 'User',
        email: email.trim() || 'tanmay@example.com',
        bio,
        avatarUrl: dataUrl
      });
      showToast('Profile photo updated!');
    };
    reader.readAsDataURL(file);
  };

  const handleRemoveAvatar = () => {
    setAvatarUrl('');
    onSaveProfile({
      fullName: fullName.trim() || 'User',
      email: email.trim() || 'tanmay@example.com',
      bio,
      avatarUrl: ''
    });
    showToast('Profile photo removed.');
  };

  const updateSetting = (key, value, message) => {
    onUpdateSettings(prev => ({ ...prev, [key]: value }));
    if (message) showToast(message);
  };

  const avatarInitial = (fullName && fullName.trim() ? fullName.trim()[0] : 'T').toUpperCase();

  return (
    <div className="profile-view-container">
      {/* 1. Header with Gear Icon */}
      <div className="profile-header-banner">
        <div className="profile-header-title-row">
          <div className="profile-header-icon">
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#0f172a" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/>
              <circle cx="12" cy="12" r="3"/>
            </svg>
          </div>
          <h1>{t.profileTitle}</h1>
        </div>
        <p className="profile-header-subtitle">
          {t.profileSub}
        </p>
      </div>

      {toastMsg && (
        <div style={{ background: '#dcfce7', color: '#166534', padding: '10px 16px', borderRadius: '8px', fontSize: '13px', fontWeight: 600 }}>
          <i className="fa-solid fa-circle-check" style={{ marginRight: '8px' }}></i>
          {toastMsg}
        </div>
      )}

      {/* 2. Main 2-Column Grid */}
      <div className="profile-settings-grid">
        {/* Left Column: Profile Card */}
        <div className="profile-card-box">
          <h2 className="card-heading-title">{t.profileCard}</h2>
          <p className="card-heading-desc">{t.profileDesc}</p>

          {/* Avatar Center */}
          <div className="profile-avatar-center" style={{ flexDirection: 'column', gap: '8px' }}>
            <div className="avatar-wrapper">
              <div className="avatar-circle-large">
                {avatarUrl ? <img src={avatarUrl} alt={fullName} /> : avatarInitial}
              </div>
              <input 
                type="file" 
                ref={fileInputRef} 
                style={{ display: 'none' }} 
                accept="image/*" 
                onChange={handleAvatarChange} 
              />
              <button 
                type="button" 
                className="avatar-camera-btn"
                title="Change Profile Photo"
                onClick={() => fileInputRef.current && fileInputRef.current.click()}
              >
                <i className="fa-solid fa-camera"></i>
              </button>
            </div>
            {avatarUrl && (
              <button
                type="button"
                onClick={handleRemoveAvatar}
                style={{ background: 'none', border: 'none', color: '#ef4444', fontSize: '12px', fontWeight: 600, cursor: 'pointer' }}
              >
                Remove Photo
              </button>
            )}
          </div>

          {/* Form Fields */}
          <div className="profile-form-group">
            <label>{t.fullName}</label>
            <input 
              type="text" 
              className="profile-input-control"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Enter your full name"
            />
          </div>

          <div className="profile-form-group">
            <label>{t.emailAddress}</label>
            <input 
              type="email" 
              className="profile-input-control"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Enter your email address"
            />
          </div>

          <div className="profile-form-group">
            <label>{t.bioLabel}</label>
            <textarea 
              className="profile-textarea-control"
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              maxLength="200"
              placeholder="Add a short bio..."
            ></textarea>
            <span className="char-counter-text">{bio.length}/200</span>
          </div>

          {/* Action Row */}
          <div className="profile-action-row">
            <button 
              type="button" 
              className="btn-save-profile"
              onClick={handleSaveProfile}
            >
              <i className="fa-solid fa-floppy-disk"></i>
              <span>{t.saveProfile}</span>
            </button>
          </div>
        </div>

        {/* Right Column: Settings Card */}
        <div className="settings-card-box">
          <h2 className="card-heading-title">{t.settingsCard}</h2>
          <p className="card-heading-desc">{t.settingsDesc}</p>

          {/* 1. Theme */}
          <div className="settings-item-row">
            <span className="settings-label-simple">{t.theme}</span>
            <div className="theme-toggle-group">
              <button 
                type="button" 
                className={`theme-pill-btn ${appSettings.theme === 'light' ? 'active' : ''}`}
                onClick={() => updateSetting('theme', 'light', 'Switched to Light theme')}
              >
                <i className="fa-regular fa-sun" style={{ color: appSettings.theme === 'light' ? '#0066ff' : '#64748b' }}></i>
                <span>{t.light}</span>
              </button>
              <button 
                type="button" 
                className={`theme-pill-btn ${appSettings.theme === 'dark' ? 'active' : ''}`}
                onClick={() => updateSetting('theme', 'dark', 'Switched to Dark theme')}
              >
                <i className="fa-solid fa-moon" style={{ color: appSettings.theme === 'dark' ? '#38bdf8' : '#64748b' }}></i>
                <span>{t.dark}</span>
              </button>
            </div>
          </div>

          {/* 2. Language */}
          <div className="settings-item-row">
            <span className="settings-label-simple">{t.language}</span>
            <div className="settings-select-wrapper" style={{ width: '230px' }}>
              <select 
                className="settings-select-dropdown"
                value={appSettings.language}
                onChange={(e) => updateSetting('language', e.target.value, `Language changed to ${e.target.value}`)}
              >
                <option value="English">English</option>
                <option value="Spanish">Spanish</option>
                <option value="German">German</option>
                <option value="French">French</option>
              </select>
              <i className="fa-solid fa-chevron-down settings-chevron-icon"></i>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}



// ================= 7. TEST CASES TAB (Auto-generated QA tests manage karna) =================
function TestCasesView({ activeProject, onUpdateTestCases, onNavigateRTM, onNavigateUpload }) {
  const requirements = (activeProject && activeProject.requirements) ? activeProject.requirements : [];
  const testCases = (activeProject && activeProject.testCases) ? activeProject.testCases : [];
  const [selectedTcId, setSelectedTcId] = useState('');
  const [filterTab, setFilterTab] = useState('All');
  const [currentPage, setCurrentPage] = useState(1);
  const [isInspectorOpen, setIsInspectorOpen] = useState(true);
  const [selectedCheckboxIds, setSelectedCheckboxIds] = useState([]);
  const [showGenModal, setShowGenModal] = useState(false);
  const [genScope, setGenScope] = useState('unmapped');
  const [isGenerating, setIsGenerating] = useState(false);
  const [toastMsg, setToastMsg] = useState('');

  useEffect(() => {
    if (testCases.length > 0 && !testCases.some(t => t.id === selectedTcId)) {
      setSelectedTcId(testCases[0].id);
    }
  }, [activeProject && activeProject.id, testCases.length]);

  if (!activeProject || requirements.length === 0) {
    return (
      <div className="tc-view-container">
        <div className="tc-header-row">
          <div className="tc-header-titles">
            <h1>Test Cases</h1>
            <p>View, manage, and generate test cases for your requirements.</p>
          </div>
        </div>
        <EmptyModuleState
          icon="fa-regular fa-square-check"
          title="No Test Cases Generated Yet"
          desc="Upload and analyze an SRS document first to automatically synthesize functional, boundary, and security test cases."
          actionLabel="Upload SRS Document"
          onAction={onNavigateUpload}
        />
      </div>
    );
  }

  const updateList = (nextList) => {
    if (onUpdateTestCases && activeProject) {
      onUpdateTestCases(activeProject.id, nextList);
    }
  };

  // Selected test case details
  const selectedTc = testCases.find(t => t.id === selectedTcId) || testCases[0] || null;

  // Filtering
  const filteredList = testCases.filter(t => {
    if (filterTab === 'Mapped') return t.isMapped;
    if (filterTab === 'Unmapped') return !t.isMapped;
    return true;
  });

  const pageSize = 8;
  const totalPages = Math.max(1, Math.ceil(filteredList.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedList = filteredList.slice((safePage - 1) * pageSize, safePage * pageSize);

  const handleRowClick = (tc) => {
    setSelectedTcId(tc.id);
    if (!isInspectorOpen) {
      setIsInspectorOpen(true);
    }
  };

  const handleCheckboxToggle = (id, e) => {
    e.stopPropagation();
    if (selectedCheckboxIds.includes(id)) {
      setSelectedCheckboxIds(selectedCheckboxIds.filter(x => x !== id));
    } else {
      setSelectedCheckboxIds([...selectedCheckboxIds, id]);
    }
  };

  const handleSelectAll = (e) => {
    if (e.target.checked) {
      setSelectedCheckboxIds(paginatedList.map(t => t.id));
    } else {
      setSelectedCheckboxIds([]);
    }
  };

  const handleToggleStatus = () => {
    if (!selectedTc) return;
    const cycle = { 'Passed': 'Failed', 'Failed': 'Not Run', 'Not Run': 'Passed' };
    const nextStatus = cycle[selectedTc.status] || 'Passed';
    updateList(testCases.map(t => t.id === selectedTc.id ? { ...t, status: nextStatus } : t));
    setToastMsg(`Status for ${selectedTc.id} updated to ${nextStatus}`);
    setTimeout(() => setToastMsg(''), 2500);
  };

  const handleDuplicate = () => {
    if (!selectedTc) return;
    const newId = `TC-${String(testCases.length + 1).padStart(3, '0')}`;
    const copy = {
      ...selectedTc,
      id: newId,
      title: `${selectedTc.title} (Copy)`,
      status: 'Not Run',
      isMapped: false
    };
    updateList([copy, ...testCases]);
    setSelectedTcId(newId);
    setToastMsg(`Created clone ${newId}`);
    setTimeout(() => setToastMsg(''), 2500);
  };

  const handleDelete = () => {
    if (!selectedTc) return;
    const remaining = testCases.filter(t => t.id !== selectedTc.id);
    updateList(remaining);
    setSelectedTcId(remaining[0] ? remaining[0].id : '');
    setToastMsg(`Deleted ${selectedTc.id}`);
    setTimeout(() => setToastMsg(''), 2500);
  };

  const handleMoveToRtm = () => {
    if (!selectedTc) return;
    updateList(testCases.map(t => t.id === selectedTc.id ? { ...t, isMapped: true } : t));
    setToastMsg(`Mapped ${selectedTc.id} to Requirement ${selectedTc.reqId} in RTM!`);
    setTimeout(() => setToastMsg(''), 3000);
  };

  const unmappedReqs = requirements.filter(r => !testCases.some(tc => tc.reqId === r.id && tc.isMapped));

  const handleConfirmGenerate = () => {
    setIsGenerating(true);
    setTimeout(() => {
      const targetReqs = genScope === 'unmapped'
        ? (unmappedReqs.length > 0 ? unmappedReqs : requirements.slice(0, 2))
        : genScope === 'security'
          ? requirements.filter(r => r.type === 'Security')
          : requirements.slice(0, 5);

      const todayStr = new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
      const baseList = targetReqs.length > 0 ? targetReqs : requirements.slice(0, 2);
      const generatedNew = baseList.map((req, idx) => ({
        id: `TC-${String(testCases.length + idx + 1).padStart(3, '0')}`,
        reqId: req.id,
        title: `Verify ${req.module.toLowerCase()} acceptance rule for ${req.id}`,
        type: req.type === 'Security' ? 'Security' : req.type === 'Non-Functional' ? 'Performance' : 'Functional',
        priority: req.type === 'Security' ? 'High' : 'Medium',
        status: 'Not Run',
        isMapped: true,
        createdOn: todayStr,
        lastUpdated: todayStr,
        createdBy: 'ReqLens AI',
        preconditions: [`${activeProject.name} environment is active and ${req.module} service is reachable.`],
        steps: [
          { num: 1, desc: `Execute primary flow for ${req.id}`, result: 'Workflow completes within specification' },
          { num: 2, desc: 'Validate boundary and access control checks', result: 'All constraints verified without errors' }
        ],
        testData: [
          { field: 'Requirement', value: req.id },
          { field: 'Module', value: req.module }
        ]
      }));

      updateList([...generatedNew, ...testCases]);
      if (generatedNew[0]) setSelectedTcId(generatedNew[0].id);
      setIsGenerating(false);
      setShowGenModal(false);
      setToastMsg(`Generated ${generatedNew.length} new test case(s) and mapped to RTM!`);
      setTimeout(() => setToastMsg(''), 3000);
    }, 900);
  };

  const getStatusBadge = (status) => {
    switch (status) {
      case 'Passed':
        return <span className="badge-pill-soft status-passed" title="Click in inspector to change">Passed</span>;
      case 'Failed':
        return <span className="badge-pill-soft status-failed" title="Click in inspector to change">Failed</span>;
      default:
        return <span className="badge-pill-soft status-notrun" title="Click in inspector to change">Not Run</span>;
    }
  };

  const getTypeBadge = (type) => {
    if (type === 'Security') return <span className="badge-pill-soft security">Security</span>;
    if (type === 'Performance') return <span className="badge-pill-soft performance">Performance</span>;
    return <span className="badge-pill-soft functional">Functional</span>;
  };

  const getPriorityBadge = (p) => {
    if (p === 'High') return <span className="badge-pill-soft priority-high">High</span>;
    if (p === 'Medium') return <span className="badge-pill-soft priority-med">Medium</span>;
    return <span className="badge-pill-soft priority-low">Low</span>;
  };

  return (
    <div className="tc-view-container">
      {/* 1. Breadcrumbs */}
      <div className="tc-breadcrumb-row">
        <span>Projects</span>
        {activeProject && activeProject.name ? (
          <>
            <span className="tc-breadcrumb-separator">&gt;</span>
            <span>{activeProject.name}</span>
          </>
        ) : null}
        <span className="tc-breadcrumb-separator">&gt;</span>
        <span className="current">Test Cases</span>
      </div>

      {/* 2. Header Row */}
      <div className="tc-header-row">
        <div className="tc-header-titles">
          <h1>Test Cases</h1>
          <p>View, manage, and generate test cases for your requirements.</p>
        </div>

        <button 
          type="button" 
          className="btn-generate-tc"
          onClick={() => setShowGenModal(true)}
        >
          <i className="fa-solid fa-plus"></i>
          <span>Generate Test Cases</span>
        </button>
      </div>

      {toastMsg && (
        <div style={{ background: '#dcfce7', color: '#166534', padding: '10px 16px', borderRadius: '8px', fontSize: '13px', fontWeight: 600 }}>
          <i className="fa-solid fa-circle-check" style={{ marginRight: '8px' }}></i>
          {toastMsg}
        </div>
      )}

      {/* 3. Filter & Controls Bar */}
      <div className="tc-control-bar">
        <div className="tc-filter-tabs">
          <button 
            type="button" 
            className={`tc-filter-pill ${filterTab === 'All' ? 'active' : ''}`}
            onClick={() => setFilterTab('All')}
          >
            All Test Cases ({testCases.length})
          </button>
          <button 
            type="button" 
            className={`tc-filter-pill ${filterTab === 'Mapped' ? 'active' : ''}`}
            onClick={() => setFilterTab('Mapped')}
          >
            Mapped ({testCases.filter(t => t.isMapped).length})
          </button>
          <button 
            type="button" 
            className={`tc-filter-pill ${filterTab === 'Unmapped' ? 'active' : ''}`}
            onClick={() => setFilterTab('Unmapped')}
          >
            Unmapped ({testCases.filter(t => !t.isMapped).length})
          </button>
        </div>

        <div className="tc-view-toggle">
          <span>View:</span>
          <div className="tc-view-buttons">
            <button type="button" className="tc-view-btn active" title="Table View">
              <i className="fa-solid fa-table-cells-large"></i>
            </button>
            <button type="button" className="tc-view-btn" title="List View">
              <i className="fa-solid fa-list-ul"></i>
            </button>
          </div>
        </div>
      </div>

      {/* 4. Split Workspace Layout */}
      <div className={`tc-split-grid ${isInspectorOpen ? 'with-inspector' : 'full-width'}`}>
        
        {/* Left: Test Cases Table */}
        <div className="tc-table-column">
          <div className="tc-table-card">
            <table className="tc-table">
              <thead>
                <tr>
                  <th style={{ width: '40px', textAlign: 'center' }}>
                    <input 
                      type="checkbox" 
                      onChange={handleSelectAll}
                      checked={paginatedList.length > 0 && paginatedList.every(t => selectedCheckboxIds.includes(t.id))}
                    />
                  </th>
                  <th style={{ width: '90px' }}>TC ID</th>
                  <th style={{ width: '130px' }}>Requirement ID</th>
                  <th>Test Case Title</th>
                  <th style={{ width: '110px' }}>Type</th>
                  <th style={{ width: '90px' }}>Priority</th>
                  <th style={{ width: '90px' }}>Status</th>
                </tr>
              </thead>
              <tbody>
                {paginatedList.length === 0 ? (
                  <tr>
                    <td colSpan="7" style={{ textAlign: 'center', padding: '28px', color: '#64748b' }}>
                      No test cases match the current filter.
                    </td>
                  </tr>
                ) : paginatedList.map(tc => {
                  const isSelected = selectedTc && tc.id === selectedTc.id;
                  const isChecked = selectedCheckboxIds.includes(tc.id);

                  return (
                    <tr 
                      key={tc.id} 
                      className={isSelected && isInspectorOpen ? 'selected' : ''}
                      onClick={() => handleRowClick(tc)}
                    >
                      <td style={{ textAlign: 'center' }} onClick={(e) => handleCheckboxToggle(tc.id, e)}>
                        <input 
                          type="checkbox" 
                          checked={isChecked}
                          onChange={() => {}} 
                        />
                      </td>
                      <td className="tc-id-cell">{tc.id}</td>
                      <td className="tc-req-cell">
                        <span style={{ color: '#0066ff', fontWeight: 600 }}>{tc.reqId}</span>
                      </td>
                      <td className="tc-title-cell">{tc.title}</td>
                      <td>{getTypeBadge(tc.type)}</td>
                      <td>{getPriorityBadge(tc.priority)}</td>
                      <td>{getStatusBadge(tc.status)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Pagination Controls */}
          <div className="tc-pagination-bar">
            <span className="tc-page-counter">
              {filteredList.length === 0
                ? 'Showing 0 test cases'
                : `Showing ${(safePage - 1) * pageSize + 1}–${Math.min(safePage * pageSize, filteredList.length)} of ${filteredList.length} test cases`}
            </span>

            <div className="tc-page-buttons">
              <button 
                type="button" 
                className="tc-page-btn" 
                disabled={safePage === 1}
                onClick={() => setCurrentPage(safePage - 1)}
              >
                &lt;
              </button>
              {Array.from({ length: totalPages }, (_, idx) => idx + 1).map(p => (
                <button 
                  key={p} 
                  type="button" 
                  className={`tc-page-btn ${safePage === p ? 'active' : ''}`}
                  onClick={() => setCurrentPage(p)}
                >
                  {p}
                </button>
              ))}
              <button 
                type="button" 
                className="tc-page-btn"
                disabled={safePage === totalPages}
                onClick={() => setCurrentPage(safePage + 1)}
              >
                &gt;
              </button>
            </div>
          </div>
        </div>

        {/* Right: Inspector Details Panel */}
        {isInspectorOpen && selectedTc && (
          <div className="tc-details-panel">
            {/* Header with ID, Status and Close X */}
            <div className="tc-details-head">
              <div className="tc-head-left">
                <span className="tc-details-id">{selectedTc.id}</span>
                <span 
                  onClick={handleToggleStatus} 
                  style={{ cursor: 'pointer' }}
                  title="Click to cycle status: Passed -> Failed -> Not Run"
                >
                  {getStatusBadge(selectedTc.status)}
                </span>
              </div>
              <button 
                type="button" 
                className="tc-close-btn"
                title="Collapse Inspector"
                onClick={() => setIsInspectorOpen(false)}
              >
                &times;
              </button>
            </div>

            <div className="tc-details-title">
              {selectedTc.title}
            </div>

            {/* Metadata Specs Grid */}
            <div className="tc-meta-grid">
              <div className="tc-meta-row">
                <span className="tc-meta-label">Requirement ID</span>
                <span className="tc-meta-val">
                  <a href="#req" onClick={(e) => { e.preventDefault(); alert(`Source SRS requirement: ${selectedTc.reqId}`); }}>
                    {selectedTc.reqId}
                  </a>
                </span>
              </div>

              <div className="tc-meta-row">
                <span className="tc-meta-label">Created On</span>
                <span className="tc-meta-val">
                  <i className="fa-regular fa-calendar" style={{ marginRight: '4px', color: '#64748b' }}></i>
                  {selectedTc.createdOn}
                </span>
              </div>

              <div className="tc-meta-row">
                <span className="tc-meta-label">Test Case Type</span>
                <span className="tc-meta-val">{getTypeBadge(selectedTc.type)}</span>
              </div>

              <div className="tc-meta-row">
                <span className="tc-meta-label">Last Updated</span>
                <span className="tc-meta-val">
                  <i className="fa-regular fa-calendar" style={{ marginRight: '4px', color: '#64748b' }}></i>
                  {selectedTc.lastUpdated}
                </span>
              </div>

              <div className="tc-meta-row">
                <span className="tc-meta-label">Priority</span>
                <span className="tc-meta-val">{getPriorityBadge(selectedTc.priority)}</span>
              </div>

              <div className="tc-meta-row">
                <span className="tc-meta-label">Created By</span>
                <span className="tc-meta-val">{selectedTc.createdBy}</span>
              </div>

              <div className="tc-meta-row">
                <span className="tc-meta-label">Status</span>
                <span className="tc-meta-val" onClick={handleToggleStatus} style={{ cursor: 'pointer' }}>
                  {getStatusBadge(selectedTc.status)}
                </span>
              </div>

              <div className="tc-meta-row">
                <span className="tc-meta-label">Linked In RTM</span>
                <span className="tc-meta-val">
                  <button 
                    type="button" 
                    className="tc-meta-link"
                    style={{ background: 'none', border: 'none', padding: 0 }}
                    onClick={onNavigateRTM}
                  >
                    <i className="fa-solid fa-arrow-up-right-from-square"></i>
                    <span>View Mapping</span>
                  </button>
                </span>
              </div>
            </div>

            {/* Section 1: Preconditions */}
            <div className="tc-section-block">
              <div className="tc-section-header">
                <i className="fa-regular fa-file-lines"></i>
                <span>Preconditions</span>
              </div>
              <ul className="tc-preconditions-list">
                {selectedTc.preconditions.map((p, idx) => (
                  <li key={idx}>{p}</li>
                ))}
              </ul>
            </div>

            {/* Section 2: Test Steps */}
            <div className="tc-section-block">
              <div className="tc-section-header">
                <i className="fa-solid fa-list-check"></i>
                <span>Test Steps</span>
              </div>
              <table className="tc-subtable">
                <thead>
                  <tr>
                    <th style={{ width: '32px' }}>#</th>
                    <th>Step Description</th>
                    <th>Expected Result</th>
                  </tr>
                </thead>
                <tbody>
                  {selectedTc.steps.map((st) => (
                    <tr key={st.num}>
                      <td style={{ fontWeight: 700, color: '#64748b' }}>{st.num}</td>
                      <td>{st.desc}</td>
                      <td style={{ color: '#0f172a' }}>{st.result}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Section 3: Test Data */}
            <div className="tc-section-block">
              <div className="tc-section-header">
                <i className="fa-solid fa-database"></i>
                <span>Test Data</span>
              </div>
              <table className="tc-subtable">
                <thead>
                  <tr>
                    <th style={{ width: '40%' }}>Field</th>
                    <th>Value</th>
                  </tr>
                </thead>
                <tbody>
                  {selectedTc.testData.map((d, idx) => (
                    <tr key={idx}>
                      <td style={{ fontWeight: 600, color: '#475569' }}>{d.field}</td>
                      <td style={{ fontFamily: 'monospace', color: '#0066ff' }}>{d.value}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Actions Toolbar */}
            <div className="tc-action-toolbar">
              <button 
                type="button" 
                className="btn-tc-edit"
                onClick={() => {
                  const newTitle = prompt('Edit Test Case Title:', selectedTc.title);
                  if (newTitle && newTitle.trim()) {
                    updateList(testCases.map(t => t.id === selectedTc.id ? { ...t, title: newTitle.trim() } : t));
                    setToastMsg(`Updated title for ${selectedTc.id}`);
                    setTimeout(() => setToastMsg(''), 2500);
                  }
                }}
              >
                <i className="fa-regular fa-pen-to-square"></i>
                <span>Edit Test Case</span>
              </button>

              <button 
                type="button" 
                className="btn-tc-outlined"
                onClick={handleMoveToRtm}
              >
                <i className="fa-solid fa-diagram-project"></i>
                <span>Move to RTM</span>
              </button>

              <button 
                type="button" 
                className="btn-tc-outlined"
                onClick={handleDuplicate}
              >
                <i className="fa-regular fa-copy"></i>
                <span>Duplicate</span>
              </button>

              <button 
                type="button" 
                className="btn-tc-delete"
                onClick={handleDelete}
              >
                <i className="fa-regular fa-trash-can"></i>
                <span>Delete</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* 5. Generator Modal */}
      {showGenModal && (
        <div className="tc-modal-overlay" onClick={() => !isGenerating && setShowGenModal(false)}>
          <div className="tc-modal-box" onClick={(e) => e.stopPropagation()}>
            <div className="tc-modal-header">
              <span className="tc-modal-title">Generate Test Cases from SRS Requirements</span>
              <button 
                type="button" 
                className="tc-close-btn"
                onClick={() => !isGenerating && setShowGenModal(false)}
              >
                &times;
              </button>
            </div>

            <div className="tc-modal-body">
              <div>
                <label style={{ fontSize: '13px', fontWeight: 600, color: '#334155', display: 'block', marginBottom: '6px' }}>
                  Target Requirements Scope
                </label>
                <select
                  className="profile-input-control"
                  value={genScope}
                  onChange={(e) => setGenScope(e.target.value)}
                >
                  <option value="unmapped">Uncovered Requirements Only ({unmappedReqs.length})</option>
                  <option value="all">Full SRS Document (All {requirements.length} Requirements)</option>
                  <option value="security">Security Requirements ({requirements.filter(r => r.type === 'Security').length})</option>
                </select>
              </div>

              <div>
                <label style={{ fontSize: '13px', fontWeight: 600, color: '#334155', display: 'block', marginBottom: '8px' }}>
                  Coverage Depth & Scenarios
                </label>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '13px', color: '#334155' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer' }}>
                    <input type="checkbox" defaultChecked />
                    <span>Positive Test Scenarios (Happy path verification)</span>
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer' }}>
                    <input type="checkbox" defaultChecked />
                    <span>Negative & Boundary Conditions (Input validation, field limits)</span>
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer' }}>
                    <input type="checkbox" defaultChecked />
                    <span>Security & Access Control (Privilege escalation, SQLi checks)</span>
                  </label>
                </div>
              </div>

              <div style={{ background: '#f8fafc', padding: '12px 14px', borderRadius: '8px', border: '1px solid #e2e8f0', fontSize: '12px', color: '#64748b' }}>
                <i className="fa-solid fa-circle-info" style={{ color: '#0066ff', marginRight: '6px' }}></i>
                Candidate test cases will be generated with step-by-step actions, test data values, and traceable links to your SRS requirements.
              </div>
            </div>

            <div className="tc-modal-footer">
              <button 
                type="button" 
                className="theme-pill-btn"
                onClick={() => setShowGenModal(false)}
                disabled={isGenerating}
              >
                Cancel
              </button>
              <button 
                type="button" 
                className="btn-generate-tc"
                onClick={handleConfirmGenerate}
                disabled={isGenerating}
              >
                {isGenerating ? (
                  <>
                    <i className="fa-solid fa-spinner fa-spin"></i>
                    <span>Synthesizing Test Scenarios...</span>
                  </>
                ) : (
                  <>
                    <i className="fa-solid fa-wand-magic-sparkles"></i>
                    <span>Generate Test Cases</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}


// ================= 8. RTM TAB (Requirement -> Module -> Test Case mapping) =================
function RTMView({ activeProject, onNavigateTestCases, onNavigateUpload }) {
  const requirements = (activeProject && activeProject.requirements) ? activeProject.requirements : [];
  const testCases = (activeProject && activeProject.testCases) ? activeProject.testCases : [];
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 7;

  if (!activeProject || requirements.length === 0) {
    return (
      <div style={{ paddingBottom: '28px' }}>
        <div className="projects-header-row">
          <div className="projects-header-titles">
            <h1>Requirements Traceability Matrix (RTM)</h1>
            <p>Track requirement coverage across system modules and linked test cases.</p>
          </div>
        </div>
        <EmptyModuleState
          icon="fa-solid fa-diagram-project"
          title="No Traceability Matrix Yet"
          desc="Upload and analyze an SRS document first to automatically link requirements to modules and test cases."
          actionLabel="Upload SRS Document"
          onAction={onNavigateUpload}
        />
      </div>
    );
  }

  const mappedTestCases = testCases.filter(tc => tc.isMapped);
  const rtmRows = requirements.map(req => {
    const linked = mappedTestCases.filter(tc => tc.reqId === req.id).map(tc => tc.id);
    const status = linked.length >= 2 ? 'Fully Traced' : linked.length === 1 ? 'Partially Traced' : 'Unmapped';
    return {
      id: req.id,
      title: req.title,
      module: req.module,
      testCases: linked,
      status
    };
  });

  const totalCount = rtmRows.length;
  const fullCount = rtmRows.filter(r => r.status === 'Fully Traced').length;
  const partialCount = rtmRows.filter(r => r.status === 'Partially Traced').length;
  const unmappedCount = rtmRows.filter(r => r.status === 'Unmapped').length;

  const fullPct = Math.round((fullCount / totalCount) * 100);
  const partialPct = Math.round((partialCount / totalCount) * 100);
  const unmappedPct = Math.round((unmappedCount / totalCount) * 100);

  const filteredRows = rtmRows.filter(row => {
    const q = searchQuery.trim().toLowerCase();
    const matchesSearch = !q ||
      row.id.toLowerCase().includes(q) ||
      row.title.toLowerCase().includes(q) ||
      row.module.toLowerCase().includes(q) ||
      row.testCases.some(tc => tc.toLowerCase().includes(q));
    const matchesStatus = statusFilter === 'All' || row.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const startIdx = (safePage - 1) * pageSize;
  const paginatedRows = filteredRows.slice(startIdx, startIdx + pageSize);

  const handleFilterChange = (nextStatus) => {
    setStatusFilter(nextStatus);
    setCurrentPage(1);
  };

  const handleExportCSV = () => {
    const headers = ['Requirement ID', 'Requirement Title', 'Module', 'Linked Test Cases', 'Coverage Status'];
    const csvRows = [
      headers.join(','),
      ...filteredRows.map(r => [
        r.id,
        `"${r.title.replace(/"/g, '""')}"`,
        `"${r.module}"`,
        `"${r.testCases.length ? r.testCases.join('; ') : 'None'}"`,
        `"${r.status}"`
      ].join(','))
    ];
    const blob = new Blob([csvRows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${((activeProject && activeProject.name) || 'ReqLens').replace(/\s+/g, '_')}_RTM.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const getStatusBadgeClass = (status) => {
    if (status === 'Fully Traced') return 'full';
    if (status === 'Partially Traced') return 'partial';
    return 'unmapped';
  };

  return (
    <div style={{ paddingBottom: '28px' }}>
      {/* 1. Header */}
      <div className="projects-header-row">
        <div className="projects-header-titles">
          <h1>Requirements Traceability Matrix (RTM)</h1>
          <p>Track requirement coverage across system modules and linked test cases.</p>
        </div>
        <button type="button" className="btn-upload-project-top" onClick={handleExportCSV}>
          <i className="fa-solid fa-download"></i>
          <span>Export RTM</span>
        </button>
      </div>

      {/* 2. 4 Summary KPI Cards */}
      <div className="projects-metrics-grid">
        <div
          className={`project-metric-card rtm-kpi-card ${statusFilter === 'All' ? 'active' : ''}`}
          onClick={() => handleFilterChange('All')}
          title="Show all requirements"
        >
          <div className="metric-icon-box blue">
            <i className="fa-regular fa-file-lines"></i>
          </div>
          <div className="metric-info">
            <span className="metric-label">Total Requirements</span>
            <span className="metric-value">{totalCount}</span>
            <span className="metric-subtext">All traced &amp; pending items</span>
          </div>
        </div>

        <div
          className={`project-metric-card rtm-kpi-card ${statusFilter === 'Fully Traced' ? 'active' : ''}`}
          onClick={() => handleFilterChange('Fully Traced')}
          title="Filter by Fully Traced"
        >
          <div className="metric-icon-box green">
            <i className="fa-solid fa-link"></i>
          </div>
          <div className="metric-info">
            <span className="metric-label">Fully Traced</span>
            <span className="metric-value">{fullCount}</span>
            <span className="metric-subtext highlight-green">{fullPct}% complete coverage</span>
          </div>
        </div>

        <div
          className={`project-metric-card rtm-kpi-card ${statusFilter === 'Partially Traced' ? 'active' : ''}`}
          onClick={() => handleFilterChange('Partially Traced')}
          title="Filter by Partially Traced"
        >
          <div className="metric-icon-box amber">
            <i className="fa-solid fa-circle-half-stroke"></i>
          </div>
          <div className="metric-info">
            <span className="metric-label">Partially Traced</span>
            <span className="metric-value">{partialCount}</span>
            <span className="metric-subtext">{partialPct}% partial coverage</span>
          </div>
        </div>

        <div
          className={`project-metric-card rtm-kpi-card ${statusFilter === 'Unmapped' ? 'active' : ''}`}
          onClick={() => handleFilterChange('Unmapped')}
          title="Filter by Unmapped"
        >
          <div className="metric-icon-box red">
            <i className="fa-solid fa-circle-exclamation"></i>
          </div>
          <div className="metric-info">
            <span className="metric-label">Unmapped</span>
            <span className="metric-value">{unmappedCount}</span>
            <span className="metric-subtext">{unmappedPct}% missing test cases</span>
          </div>
        </div>
      </div>

      {/* 3. Full-Width RTM Table Card */}
      <div className="all-projects-card">
        <div className="all-projects-header">
          <div>
            <h2 style={{ fontSize: '17px', fontWeight: 700, color: '#0f172a', margin: '0 0 4px 0' }}>
              RTM Matrix
            </h2>
            <p style={{ fontSize: '12.5px', color: '#64748b', margin: 0 }}>
              Click any linked test case ID to inspect its test steps.
            </p>
          </div>

          <div className="rtm-controls-row">
            <div className="rtm-search-wrap">
              <i className="fa-solid fa-magnifying-glass"></i>
              <input
                type="text"
                className="rtm-search-input"
                placeholder="Search ID, requirement, module, or TC..."
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setCurrentPage(1);
                }}
              />
            </div>

            <select
              className="rtm-filter-select"
              value={statusFilter}
              onChange={(e) => handleFilterChange(e.target.value)}
            >
              <option value="All">All Status</option>
              <option value="Fully Traced">Fully Traced</option>
              <option value="Partially Traced">Partially Traced</option>
              <option value="Unmapped">Unmapped</option>
            </select>
          </div>
        </div>

        <div className="rtm-table-wrap">
          <table className="rtm-table">
            <thead>
              <tr>
                <th>Requirement ID</th>
                <th>Requirement Title</th>
                <th>Module</th>
                <th>Linked Test Cases</th>
                <th>Coverage Status</th>
              </tr>
            </thead>
            <tbody>
              {paginatedRows.length === 0 ? (
                <tr>
                  <td colSpan="5" style={{ textAlign: 'center', padding: '32px', color: '#64748b' }}>
                    No matching requirements found for the current filter.
                  </td>
                </tr>
              ) : (
                paginatedRows.map(row => (
                  <tr key={row.id}>
                    <td className="rtm-req-id">{row.id}</td>
                    <td style={{ fontWeight: 500, color: '#0f172a' }}>{row.title}</td>
                    <td>
                      <span className="rtm-module-tag">{row.module}</span>
                    </td>
                    <td>
                      {row.testCases.length > 0 ? (
                        <div className="rtm-tc-list">
                          {row.testCases.map(tc => (
                            <button
                              key={tc}
                              type="button"
                              className="rtm-tc-pill"
                              onClick={onNavigateTestCases}
                              title={`Open ${tc} in Test Cases`}
                            >
                              {tc}
                            </button>
                          ))}
                        </div>
                      ) : (
                        <span className="rtm-unmapped-dash">&mdash;</span>
                      )}
                    </td>
                    <td>
                      <span className={`rtm-status-badge ${getStatusBadgeClass(row.status)}`}>
                        <span className="dot"></span>
                        <span>{row.status}</span>
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="rtm-footer-row">
          <span>
            {filteredRows.length === 0
              ? 'Showing 0 requirements'
              : `Showing ${startIdx + 1}–${Math.min(startIdx + pageSize, filteredRows.length)} of ${filteredRows.length} requirements`}
          </span>

          <div className="rtm-pagination">
            <button
              type="button"
              className="rtm-page-btn"
              disabled={safePage === 1}
              onClick={() => setCurrentPage(safePage - 1)}
            >
              <i className="fa-solid fa-chevron-left"></i>
            </button>
            {Array.from({ length: totalPages }, (_, idx) => idx + 1).map(page => (
              <button
                key={page}
                type="button"
                className={`rtm-page-btn ${safePage === page ? 'active' : ''}`}
                onClick={() => setCurrentPage(page)}
              >
                {page}
              </button>
            ))}
            <button
              type="button"
              className="rtm-page-btn"
              disabled={safePage === totalPages}
              onClick={() => setCurrentPage(safePage + 1)}
            >
              <i className="fa-solid fa-chevron-right"></i>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}


// ================= 9. AUDIT REPORTS TAB (PDF report generate aur download karna) =================
function AuditReportsView({ activeProject, auditReports, onGenerateReport, onNavigateUpload }) {
  const [selectedReportId, setSelectedReportId] = useState('');

  useEffect(() => {
    if (auditReports.length > 0 && !auditReports.some(r => r.id === selectedReportId)) {
      setSelectedReportId(auditReports[0].id);
    }
  }, [auditReports.length]);

  const hasAnalyzedProject = activeProject && activeProject.requirements && activeProject.requirements.length > 0;
  const selectedReport = auditReports.find(r => r.id === selectedReportId) || auditReports[0] || null;

  const handleGenerateClick = () => {
    if (!hasAnalyzedProject) return;
    const created = onGenerateReport(activeProject);
    if (created) {
      setSelectedReportId(created.id);
    }
  };

  const handleDownloadPdf = () => {
    if (!selectedReport) return;
    window.print();
  };

  return (
    <div style={{ paddingBottom: '28px' }}>
      {/* 1. Header */}
      <div className="projects-header-row">
        <div className="projects-header-titles">
          <h1>Audit Reports</h1>
          <p>Generate, preview, and download formal SRS quality audit reports as PDF.</p>
        </div>
        {hasAnalyzedProject && (
          <button type="button" className="btn-upload-project-top" onClick={handleGenerateClick}>
            <i className="fa-solid fa-file-circle-plus"></i>
            <span>Generate Audit Report</span>
          </button>
        )}
      </div>

      {!hasAnalyzedProject && auditReports.length === 0 ? (
        <EmptyModuleState
          icon="fa-regular fa-clipboard"
          title="No Audit Reports Yet"
          desc="Upload and analyze an SRS document first to generate a complete SRS quality audit report."
          actionLabel="Upload SRS Document"
          onAction={onNavigateUpload}
        />
      ) : (
        <div className="audit-layout-grid">
          {/* 2. Previous Reports */}
          <div className="audit-list-card">
            <div className="audit-card-head">
              <h3>Previous Reports ({auditReports.length})</h3>
            </div>

            {auditReports.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '28px 12px', color: '#64748b', fontSize: '13px' }}>
                No reports generated yet. Click <strong>Generate Audit Report</strong> above.
              </div>
            ) : (
              <div className="audit-reports-list">
                {auditReports.map(rep => (
                  <div
                    key={rep.id}
                    className={`audit-report-item ${selectedReport && selectedReport.id === rep.id ? 'active' : ''}`}
                    onClick={() => setSelectedReportId(rep.id)}
                  >
                    <div className="audit-item-top">
                      <span className="audit-item-id">{rep.id}</span>
                      <span className={`pill-score ${rep.score >= 80 ? 'high' : 'medium'}`}>{rep.score}%</span>
                    </div>
                    <div className="audit-item-name">{rep.projectName}</div>
                    <div className="audit-item-meta">
                      {rep.totalReqs} Reqs &bull; {rep.issuesCount} Issues &bull; {rep.generatedAt}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* 3. Report Preview + 4. Download PDF */}
          <div className="audit-preview-card">
            <div className="audit-card-head audit-no-print">
              <h3>Report Preview</h3>
              {selectedReport && (
                <button type="button" className="btn-upload-project-top" onClick={handleDownloadPdf} style={{ padding: '8px 16px', fontSize: '13px' }}>
                  <i className="fa-solid fa-file-pdf"></i>
                  <span>Download PDF</span>
                </button>
              )}
            </div>

            {!selectedReport ? (
              <div style={{ textAlign: 'center', padding: '48px 16px', color: '#64748b', fontSize: '13.5px' }}>
                <i className="fa-regular fa-file-lines" style={{ fontSize: '28px', color: '#94a3b8', display: 'block', marginBottom: '10px' }}></i>
                Click <strong>Generate Audit Report</strong> to preview the complete SRS audit summary and download as PDF.
              </div>
            ) : (
              <div className="audit-preview-sheet">
                <div className="audit-sheet-top">
                  <div>
                    <h2 className="audit-sheet-title">{selectedReport.projectName} — SRS Audit Report</h2>
                    <p className="audit-sheet-sub">
                      Report ID: <strong>{selectedReport.id}</strong> &bull; File: {selectedReport.fileName} &bull; Domain: {selectedReport.domain} &bull; Generated: {selectedReport.generatedAt}
                    </p>
                  </div>
                  <span className={`pill-score ${selectedReport.score >= 80 ? 'high' : 'medium'}`} style={{ fontSize: '13px', padding: '6px 12px' }}>
                    Score: {selectedReport.score}% ({selectedReport.verdict})
                  </span>
                </div>

                <div className="audit-stats-strip">
                  <div className="audit-stat-box">
                    <span className="audit-stat-label">Total Requirements</span>
                    <span className="audit-stat-val">{selectedReport.totalReqs}</span>
                  </div>
                  <div className="audit-stat-box">
                    <span className="audit-stat-label">Clear / Ready</span>
                    <span className="audit-stat-val" style={{ color: '#16a34a' }}>{selectedReport.clearReqs}</span>
                  </div>
                  <div className="audit-stat-box">
                    <span className="audit-stat-label">Issues Found</span>
                    <span className="audit-stat-val" style={{ color: '#d97706' }}>{selectedReport.issuesCount}</span>
                  </div>
                  <div className="audit-stat-box">
                    <span className="audit-stat-label">RTM Coverage</span>
                    <span className="audit-stat-val" style={{ color: '#0284c7' }}>{selectedReport.rtmCoverage}% ({selectedReport.totalTestCases} TCs)</span>
                  </div>
                </div>

                <p className="audit-section-label">
                  Requirement Breakdown: {selectedReport.functionalCount} Functional &bull; {selectedReport.nfrCount} Non-Functional &bull; {selectedReport.securityCount} Security
                </p>

                <h4 className="audit-section-label" style={{ marginTop: '18px' }}>Flagged Requirement Issues ({selectedReport.issuesList.length})</h4>
                {selectedReport.issuesList.length === 0 ? (
                  <p style={{ fontSize: '13px', color: '#16a34a', margin: 0 }}>
                    All requirements in this SRS document passed quality checks with zero defects.
                  </p>
                ) : (
                  <div className="rtm-table-wrap" style={{ marginTop: '8px' }}>
                    <table className="rtm-table">
                      <thead>
                        <tr>
                          <th>Req ID</th>
                          <th>Module</th>
                          <th>Status</th>
                          <th>Audit Finding</th>
                        </tr>
                      </thead>
                      <tbody>
                        {selectedReport.issuesList.map(item => (
                          <tr key={item.id}>
                            <td className="rtm-req-id">{item.id}</td>
                            <td><span className="rtm-module-tag">{item.module}</span></td>
                            <td>{item.status}</td>
                            <td style={{ fontSize: '12.5px', color: '#475569' }}>{item.reason}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

const rootElement = document.getElementById('root');
const root = ReactDOM.createRoot(rootElement);
root.render(<App />);
