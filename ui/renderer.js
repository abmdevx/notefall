const discoverBtn = document.getElementById('discoverBtn');
const headlessToggle = document.getElementById('headlessToggle');
const runStatus = document.getElementById('runStatus');
const topStatus = document.getElementById('topStatus');
const envGrid = document.getElementById('envGrid');
const eventsList = document.getElementById('eventsList');
const subjectsGrid = document.getElementById('subjectsGrid');
const subjectsCount = document.getElementById('subjectsCount');
const subjectValue = document.getElementById('subjectValue');
const sectionsValue = document.getElementById('sectionsValue');
const downloadedValue = document.getElementById('downloadedValue');
const upToDateValue = document.getElementById('upToDateValue');
const skippedValue = document.getElementById('skippedValue');
const subjectPath = document.getElementById('subjectPath');
const openFolderBtn = document.getElementById('openFolderBtn');

const api = window.botApi;

let currentSubjectPath = '';
let downloadedCount = 0;
let upToDateCount = 0;
let skippedCount = 0;
let running = false;
let scanning = false;
let subjects = [];
let lastEnvStatus = null;

function setTopStatus(message, tone = 'info') {
  topStatus.textContent = message;
  topStatus.className = `top-status ${tone}`;
}

function ensureBridgeOrFail() {
  if (!api || typeof api.getEnvStatus !== 'function') {
    setTopStatus('Bridge error: preload failed. Restart app with npm run ui.', 'error');
    runStatus.textContent = 'Renderer bridge unavailable';
    discoverBtn.disabled = true;
    openFolderBtn.disabled = true;
    addEvent('Bridge error: window.botApi is unavailable. Check preload setup.', 'error');
    return false;
  }
  return true;
}

function addEvent(message, tone = 'info') {
  const li = document.createElement('li');
  li.textContent = `${new Date().toLocaleTimeString()}  ${message}`;
  if (tone === 'warn') li.classList.add('warn');
  if (tone === 'error') li.classList.add('error');

  eventsList.prepend(li);
}

function setRunningUI(isRunning) {
  running = isRunning;
  discoverBtn.disabled = isRunning || scanning;
  for (const button of document.querySelectorAll('[data-role="fetch-subject"]')) {
    button.disabled = isRunning;
  }
  for (const button of document.querySelectorAll('[data-role="scan-subject"]')) {
    button.disabled = isRunning || scanning;
  }
  for (const button of document.querySelectorAll('[data-role="scan-semester"]')) {
    button.disabled = isRunning || scanning;
  }
  runStatus.textContent = isRunning ? 'Running downloader...' : 'Idle';
}

function setScanningUI(isScanning) {
  scanning = isScanning;
  discoverBtn.disabled = isScanning || running;
  for (const button of document.querySelectorAll('[data-role="scan-semester"]')) {
    button.disabled = isScanning || running;
  }
  for (const button of document.querySelectorAll('[data-role="scan-subject"]')) {
    button.disabled = isScanning || running;
  }
  for (const button of document.querySelectorAll('[data-role="fetch-subject"]')) {
    button.disabled = running;
  }
}

function renderEnvItem(label, value) {
  return `<article class="env-item"><strong>${label}</strong><span>${value}</span></article>`;
}

async function loadEnvStatus() {
  const data = await api.getEnvStatus();
  lastEnvStatus = data;
  const rows = [
    renderEnvItem('.env file', data.exists ? 'Found' : 'Missing'),
    renderEnvItem('BASE_URL', data.values.BASE_URL || '(default)'),
    renderEnvItem('DOWNLOAD_PATH', data.values.DOWNLOAD_PATH),
    renderEnvItem('EMAIL', data.values.EMAIL_SET ? 'Set' : 'Missing'),
    renderEnvItem('PASSWORD', data.values.PASSWORD_SET ? 'Set' : 'Missing'),
  ];

  envGrid.innerHTML = rows.join('');

  if (data.missing.length > 0) {
    addEvent(`Missing env values: ${data.missing.join(', ')}`, 'warn');
  }
}

function resetRunMetrics() {
  downloadedCount = 0;
  upToDateCount = 0;
  skippedCount = 0;
  downloadedValue.textContent = '0';
  upToDateValue.textContent = '0';
  skippedValue.textContent = '0';
  subjectValue.textContent = '-';
  sectionsValue.textContent = '0';
}

function renderSubjects() {
  subjectsCount.textContent = String(subjects.length);

  if (!subjects.length) {
    subjectsGrid.innerHTML = '<p class="empty">No subjects loaded yet. Click "Load Subjects".</p>';
    return;
  }

  const groups = new Map();
  for (const subject of subjects) {
    const key = subject.semester || 'Unassigned';
    if (!groups.has(key)) {
      groups.set(key, []);
    }
    groups.get(key).push(subject);
  }

  const orderedGroups = Array.from(groups.entries()).sort((a, b) => {
    const aFirst = a[1][0];
    const bFirst = b[1][0];
    const aNum = Number.isInteger(aFirst?.semesterNumber) ? aFirst.semesterNumber : Number.MAX_SAFE_INTEGER;
    const bNum = Number.isInteger(bFirst?.semesterNumber) ? bFirst.semesterNumber : Number.MAX_SAFE_INTEGER;
    if (aNum !== bNum) {
      return bNum - aNum;
    }
    return String(a[0]).localeCompare(String(b[0]));
  });

  subjectsGrid.innerHTML = orderedGroups.map(([semesterName, semesterSubjects]) => {
    const indexesCsv = semesterSubjects.map((s) => s.index).join(',');
    const cards = semesterSubjects.map((subject) => {
      const code = subject.courseCode ? `<span class="course-code">${subject.courseCode}</span>` : '';
      const scanState = subject.scanState || 'idle';

      let badgeClass = 'status-pending';
      let badgeText = 'Not scanned yet';
      if (scanState === 'pending') {
        badgeClass = 'status-pending';
        badgeText = 'Checking status...';
      } else if (scanState === 'done') {
        if (Number(subject.missingCount || 0) > 0) {
          badgeClass = 'status-missing';
          badgeText = `${subject.missingCount} lecture(s) missing`;
        } else {
          badgeClass = 'status-ok';
          badgeText = `Up-to-date (${subject.upToDateCount || 0})`;
        }
      } else if (scanState === 'failed') {
        badgeClass = 'status-failed';
        badgeText = 'Status unavailable';
      }

      return `
        <article class="subject-card">
          <header>
            <h3>${subject.title}</h3>
            ${code}
          </header>
          <p class="subject-status ${badgeClass}">${badgeText}</p>
          <p class="course-index">Course Index: ${subject.index}</p>
          <div class="subject-actions">
            <button
              class="btn ghost subject-scan-btn"
              data-role="scan-subject"
              data-course-index="${subject.index}"
              data-subject-title="${subject.title.replace(/"/g, '&quot;')}"
              data-semester="${String(subject.semester || '').replace(/"/g, '&quot;')}"
              ${running || scanning ? 'disabled' : ''}
            >
              Scan Subject
            </button>
          </div>
          <button
            class="btn fetch-btn"
            data-role="fetch-subject"
            data-course-index="${subject.index}"
            ${running ? 'disabled' : ''}
          >
            Fetch Lectures
          </button>
        </article>
      `;
    }).join('');

    return `
      <section class="semester-group">
        <div class="semester-head">
          <h3>${semesterName}</h3>
          <div class="semester-actions">
            <span>${semesterSubjects.length} subject(s)</span>
            <button
              class="btn ghost semester-scan-btn"
              data-role="scan-semester"
              data-semester="${semesterName}"
              data-course-indexes="${indexesCsv}"
              ${running || scanning ? 'disabled' : ''}
            >
              Scan Semester
            </button>
          </div>
        </div>
        <div class="semester-grid">${cards}</div>
      </section>
    `;
  }).join('');

  for (const button of document.querySelectorAll('[data-role="fetch-subject"]')) {
    button.addEventListener('click', async () => {
      const courseIndex = Number.parseInt(button.dataset.courseIndex, 10);
      await startRunForCourse(courseIndex);
    });
  }

  for (const button of document.querySelectorAll('[data-role="scan-subject"]')) {
    button.addEventListener('click', async () => {
      const courseIndex = Number.parseInt(String(button.dataset.courseIndex || ''), 10);
      if (!Number.isInteger(courseIndex)) {
        return;
      }
      const subjectTitle = String(button.dataset.subjectTitle || `Course ${courseIndex}`);
      const semester = String(button.dataset.semester || 'Semester');
      await scanSemester(`${semester} / ${subjectTitle}`, [courseIndex]);
    });
  }

  for (const button of document.querySelectorAll('[data-role="scan-semester"]')) {
    button.addEventListener('click', async () => {
      const semester = String(button.dataset.semester || 'Semester');
      const indexes = String(button.dataset.courseIndexes || '')
        .split(',')
        .map((v) => Number.parseInt(v, 10))
        .filter((v) => Number.isInteger(v));
      await scanSemester(semester, indexes);
    });
  }
}

async function loadSubjects() {
  if (running || scanning) {
    return;
  }

  if (lastEnvStatus && Array.isArray(lastEnvStatus.missing) && lastEnvStatus.missing.length > 0) {
    addEvent(`Cannot load subjects. Missing env: ${lastEnvStatus.missing.join(', ')}`, 'error');
    runStatus.textContent = 'Fix .env values and retry';
    setTopStatus(`Missing env values: ${lastEnvStatus.missing.join(', ')}`, 'error');
    return;
  }

  discoverBtn.disabled = true;
  runStatus.textContent = 'Loading subjects...';
  setTopStatus('Loading subjects: logging in to LMS...', 'info');
  addEvent('Loading subject list from LMS...');
  subjectsGrid.innerHTML = '<p class="empty">Loading subjects...</p>';

  try {
    const result = await Promise.race([
      api.listSubjects({
        headless: headlessToggle.checked,
      }),
      new Promise((_, reject) => {
        setTimeout(() => reject(new Error('UI timeout while waiting for subject list.')), 120000);
      }),
    ]);

    if (!result.ok) {
      addEvent(result.error || 'Could not load subjects.', 'error');
      subjects = [];
      renderSubjects();
      runStatus.textContent = 'Subject loading failed';
      setTopStatus(result.error || 'Could not load subjects.', 'error');
      return;
    }

    subjects = Array.isArray(result.subjects) ? result.subjects : [];
    for (const subject of subjects) {
      subject.scanState = 'idle';
      subject.missingCount = 0;
      subject.upToDateCount = 0;
      subject.notYetAvailableCount = 0;
    }
    renderSubjects();
    addEvent(`Loaded ${subjects.length} subject(s).`);
    runStatus.textContent = `Loaded ${subjects.length} subject(s)`;
    setTopStatus(`Loaded ${subjects.length} subject(s). Use Scan Semester to check missing lectures.`, 'success');
  } catch (err) {
    addEvent(`Load subjects crashed: ${String(err?.message || err)}`, 'error');
    subjects = [];
    renderSubjects();
    runStatus.textContent = 'Subject loading crashed';
    setTopStatus(`Load subjects crashed: ${String(err?.message || err)}`, 'error');
  } finally {
    discoverBtn.disabled = false;
  }
}

async function scanSemester(semesterName, courseIndexes) {
  if (running || scanning) {
    return;
  }
  if (!courseIndexes.length) {
    addEvent(`No subjects found for ${semesterName}.`, 'warn');
    return;
  }

  for (const idx of courseIndexes) {
    const subject = subjects.find((s) => s.index === idx);
    if (subject) {
      subject.scanState = 'pending';
    }
  }
  renderSubjects();

  setScanningUI(true);
  runStatus.textContent = `Scanning ${semesterName}...`;
  setTopStatus(`Scanning ${semesterName} (${courseIndexes.length} subjects)...`, 'info');
  addEvent(`Scan started for ${semesterName} (${courseIndexes.length} subjects).`);

  const result = await api.scanSemester({
    semester: semesterName,
    courseIndexes,
    headless: headlessToggle.checked,
  });

  if (!result.ok) {
    addEvent(result.error || 'Semester scan failed.', 'error');
    setTopStatus(result.error || 'Semester scan failed.', 'error');
    setScanningUI(false);
    runStatus.textContent = 'Idle';
  }
}

async function startRunForCourse(courseIndex) {
  if (running || scanning) {
    return;
  }

  resetRunMetrics();
  setRunningUI(true);

  const subject = subjects.find((s) => s.index === courseIndex);
  if (subject) {
    addEvent(`Starting fetch for: ${subject.title}`);
  }

  const result = await api.startRun({
    headless: headlessToggle.checked,
    courseIndex,
  });

  if (!result.ok) {
    addEvent(result.error || 'Could not start run.', 'error');
    setRunningUI(false);
  }
}

if (ensureBridgeOrFail()) {
  api.onRunEvent((evt) => {
    if (!evt || !evt.type) {
      return;
    }

    switch (evt.type) {
      case 'ui-run-starting':
        addEvent('Preparing run...');
        setTopStatus('Preparing fetch run...', 'info');
        break;
      case 'subjects-load-started':
        addEvent('Backend: subject loading started');
        setTopStatus('Backend started subject loading...', 'info');
        break;
      case 'subjects-load-progress':
        if (evt.step === 'login-started') {
          addEvent('Backend: login started for subject loading');
          setTopStatus('Backend login started...', 'info');
        }
        if (evt.step === 'login-success') {
          addEvent('Backend: login successful for subject loading');
          setTopStatus('Backend login successful. Fetching courses...', 'info');
        }
        if (evt.step === 'courses-fetch-started') {
          addEvent('Backend: fetching courses list');
          setTopStatus('Fetching courses list...', 'info');
        }
        break;
      case 'subjects-load-success':
        addEvent(`Backend: courses fetched (${evt.count || 0})`);
        setTopStatus(`Backend fetched ${evt.count || 0} subjects.`, 'success');
        break;
      case 'subjects-list-ready':
        subjects = Array.isArray(evt.subjects) ? evt.subjects : [];
        for (const subject of subjects) {
          subject.scanState = 'idle';
          subject.missingCount = 0;
          subject.upToDateCount = 0;
          subject.notYetAvailableCount = 0;
        }
        renderSubjects();
        addEvent('Subjects visible. Choose a semester and click Scan Semester.');
        break;
      case 'subjects-scan-started':
        setScanningUI(true);
        addEvent(`Status scan started for ${evt.total || 0} subject(s).`);
        if (evt.semester) {
          setTopStatus(`Scanning ${evt.semester} (${evt.total || 0} subjects)...`, 'info');
        } else {
          setTopStatus(`Scanning lecture status for ${evt.total || 0} subject(s)...`, 'info');
        }
        break;
      case 'subjects-scan-progress': {
        const idx = subjects.findIndex((s) => s.index === evt.courseIndex);
        if (idx >= 0) {
          if (evt.stage === 'started') {
            subjects[idx].scanState = 'pending';
          }
          if (evt.stage === 'done') {
            subjects[idx].scanState = 'done';
            subjects[idx].missingCount = evt.missingCount || 0;
            subjects[idx].upToDateCount = evt.upToDateCount || 0;
            subjects[idx].notYetAvailableCount = evt.notYetAvailableCount || 0;
          }
          if (evt.stage === 'failed') {
            subjects[idx].scanState = 'failed';
          }
          renderSubjects();
        }
        if (evt.stage === 'done') {
          addEvent(`Status scanned (${evt.position || '?'} / ${evt.total || '?'}) for course index ${evt.courseIndex}`);
        }
        if (evt.stage === 'failed') {
          addEvent(`Status scan failed for course index ${evt.courseIndex}: ${evt.error || 'Unknown error'}`, 'warn');
        }
        break;
      }
      case 'subjects-scan-finished':
        setScanningUI(false);
        runStatus.textContent = 'Idle';
        if (evt.semester) {
          setTopStatus(`${evt.semester} scan complete (${evt.total || 0} subjects).`, 'success');
          addEvent(`${evt.semester} scan complete for ${evt.total || 0} subject(s).`);
        } else {
          setTopStatus(`Status scan complete for ${evt.total || 0} subject(s).`, 'success');
          addEvent(`Status scan complete for ${evt.total || 0} subject(s).`);
        }
        break;
      case 'subjects-load-failed':
        addEvent(`Backend subject load failed: ${evt.error || 'Unknown error'}`, 'error');
        setTopStatus(`Backend failed: ${evt.error || 'Unknown error'}`, 'error');
        break;
      case 'run-started':
        addEvent(`Run started for course index ${evt.courseIndex}`);
        break;
      case 'login-started':
        addEvent('Logging in...');
        setTopStatus('Fetcher login started...', 'info');
        break;
      case 'login-success':
        addEvent('Login successful');
        setTopStatus('Fetcher login successful.', 'success');
        break;
      case 'subject-selected':
        subjectValue.textContent = evt.subjectFolderName || '-';
        currentSubjectPath = evt.subjectDownloadDir || '';
        subjectPath.textContent = currentSubjectPath || 'No folder yet';
        openFolderBtn.disabled = !currentSubjectPath;
        addEvent(`Subject selected: ${evt.subjectFolderName}`);
        break;
      case 'sections-detected':
        sectionsValue.textContent = String(evt.count || 0);
        addEvent(`Sections found: ${evt.count || 0}`);
        break;
      case 'week-queued':
        if (Number.isInteger(evt.upToDateCount) && evt.upToDateCount > 0) {
          upToDateCount += evt.upToDateCount;
          upToDateValue.textContent = String(upToDateCount);
        }
        break;
      case 'lecture-downloaded':
        downloadedCount = Number(evt.totalDownloaded || downloadedCount + 1);
        downloadedValue.textContent = String(downloadedCount);
        addEvent(`Saved: ${evt.lectureTitle}`);
        break;
      case 'lecture-skipped':
        skippedCount += 1;
        skippedValue.textContent = String(skippedCount);
        addEvent(`Skipped: ${evt.lectureTitle}`, 'warn');
        break;
      case 'run-failed':
        addEvent(`Run failed: ${evt.error || 'Unknown error'}`, 'error');
        setTopStatus(`Run failed: ${evt.error || 'Unknown error'}`, 'error');
        break;
      case 'run-finished':
        addEvent(`Run finished. Downloaded ${evt.totalDownloaded || 0} file(s). Up-to-date: ${evt.totalUpToDate || 0}.`);
        if ((evt.totalDownloaded || 0) === 0 && (evt.totalUpToDate || 0) > 0) {
          setTopStatus(`Up-to-date: ${evt.totalUpToDate} lecture(s) already downloaded.`, 'success');
        } else {
          setTopStatus(`Run finished. Downloaded ${evt.totalDownloaded || 0} file(s). Up-to-date: ${evt.totalUpToDate || 0}.`, 'success');
        }
        break;
      case 'ui-run-ended':
        setRunningUI(false);
        break;
      default:
        break;
    }
  });
}

discoverBtn.addEventListener('click', loadSubjects);

openFolderBtn.addEventListener('click', async () => {
  if (!currentSubjectPath) {
    return;
  }

  const result = await api.openPath(currentSubjectPath);
  if (!result.ok) {
    addEvent(`Could not open folder: ${result.error}`, 'error');
  }
});

if (ensureBridgeOrFail()) {
  loadEnvStatus().then(() => {
    if (!lastEnvStatus || !Array.isArray(lastEnvStatus.missing) || lastEnvStatus.missing.length === 0) {
      return loadSubjects();
    }
    return undefined;
  }).catch((err) => {
    addEvent(`Environment check failed: ${String(err?.message || err)}`, 'error');
  });
}

renderSubjects();
