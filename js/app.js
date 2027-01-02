const app = document.getElementById('app');

async function router() {
  const content = await window.Data.loadContent();
  const hash = location.hash.slice(1) || '/';
  const parts = hash.split('/').filter(Boolean);

  if (parts.length === 0) {
    renderHome(content);
  } else if (parts[0] === 'theme' && parts[1]) {
    renderTheme(content, parts[1]);
  } else if (parts[0] === 'session' && parts[1] && parts[2]) {
    renderSession(content, parts[1], parts[2]);
  } else if (parts[0] === 'mistakes' && parts[1]) {
    renderMistakesSession(content, parts[1]);
  } else if (parts[0] === 'mistakes') {
    renderMistakesHub(content);
  } else if (parts[0] === 'auto' && parts[1] === 'verbs') {
    renderAutoListening(content, true);
  } else if (parts[0] === 'auto') {
    renderAutoListening(content);
  } else {
    renderHome(content);
  }
}

const EXERCISE_MODES = [
  ['flashcards', '🗂️', 'Tarjetas'],
  ['listen', '🎧', 'Escuchar'],
  ['quiz', '✅', 'Opción múltiple'],
  ['fillblank', '✏️', 'Completar']
];

function modeButtonsHtml(baseHref, modeKeys) {
  return EXERCISE_MODES
    .filter(([key]) => modeKeys.includes(key))
    .map(([key, icon, label]) => `<a class="btn btn-mode btn-mode-icon" href="${baseHref}/${key}" title="${label}" aria-label="${label}">${icon}</a>`)
    .join('');
}

const UPDATED_BADGE_DAYS = 21;

function isRecentlyUpdated(dateStr) {
  if (!dateStr) return false;
  const updated = new Date(dateStr + 'T00:00:00');
  if (isNaN(updated)) return false;
  const diffDays = (Date.now() - updated.getTime()) / 86400000;
  return diffDays >= 0 && diffDays <= UPDATED_BADGE_DAYS;
}

function formatShortDate(dateStr) {
  const [y, m, d] = dateStr.split('-');
  return `${d}/${m}`;
}

function themeProgress(theme) {
  let mastered = 0;
  let total = 0;
  theme.subsections.forEach(sub => {
    const p = window.SRS.subsectionProgress(sub.id, sub.items);
    mastered += p.mastered;
    total += p.total;
  });
  return { mastered, total };
}

function renderHome(content) {
  const mistakeCount = window.Data.collectMistakeItems(content).length;
  app.innerHTML = `
    <header class="app-header">
      <div class="app-header-top">
        <h1>Apprendre l'Espagnol</h1>
        ${window.Direction.toggleHtml()}
      </div>
      <p class="subtitle">Elige un tema para practicar</p>
    </header>
    <a class="theme-card auto-card" href="#/auto">
      <div class="theme-card-title">🔀 Lectura automática</div>
      <div class="theme-card-meta">Escucha secciones al azar, cada una repetida dos veces</div>
    </a>
    <a class="theme-card auto-card" href="#/auto/verbs">
      <div class="theme-card-title">🚗 Modo coche: verbos</div>
      <div class="theme-card-meta">Solo secciones de verbos, para repasar conduciendo</div>
    </a>
    ${mistakeCount ? `
      <a class="theme-card mistakes-card" href="#/mistakes">
        <div class="theme-card-title">⚠️ Errores para repasar</div>
        <div class="theme-card-meta">${mistakeCount} elemento${mistakeCount > 1 ? 's' : ''} para corregir</div>
      </a>` : ''}
    <div class="theme-list">
      ${content.themes.map(theme => {
        const p = themeProgress(theme);
        const pct = p.total ? Math.round((p.mastered / p.total) * 100) : 0;
        return `
          <a class="theme-card" href="#/theme/${theme.id}">
            <div class="theme-card-title">${theme.title}</div>
            <div class="progress-bar"><div class="progress-fill" style="width:${pct}%"></div></div>
            <div class="theme-card-meta">${p.mastered} / ${p.total} dominadas</div>
          </a>
        `;
      }).join('')}
    </div>
  `;
  window.Direction.bindToggle(app, router);
}

function renderTheme(content, themeId) {
  const theme = window.Data.findTheme(content, themeId);
  if (!theme) { location.hash = '#/'; return; }

  app.innerHTML = `
    <header class="app-header">
      <div class="app-header-top">
        <a class="back-link" href="#/">&larr; Temas</a>
        ${window.Direction.toggleHtml()}
      </div>
      <h1>${theme.title}</h1>
    </header>
    ${theme.diagram ? `<div class="theme-diagram">${theme.diagram}</div>` : ''}
    ${theme.notes && theme.notes.length ? `
      <details class="notes-box">
        <summary>À retenir</summary>
        <ul>${theme.notes.map(n => `<li>${n}</li>`).join('')}</ul>
      </details>` : ''}
    <div class="subsection-list">
      ${theme.subsections.map(sub => {
        const p = window.SRS.subsectionProgress(sub.id, sub.items);
        const fullyMastered = p.total > 0 && p.mastered === p.total;
        const dismissed = window.SRS.isBadgeDismissed(sub.id);
        const modeKeys = sub.kind === 'vocab'
          ? ['flashcards', 'listen', 'quiz']
          : ['flashcards', 'listen', 'quiz', 'fillblank'];
        const badgeHtml = fullyMastered ? `
          <button type="button" class="mastery-badge${dismissed ? ' is-dismissed' : ''}" data-sub="${sub.id}"
            title="${dismissed ? 'Marcada para repasar — clic para restaurar' : 'Dominada — clic para marcar para repasar'}">
            ${dismissed ? '↺' : '🏆'}
          </button>` : '';
        const completions = window.SRS.getCompletionCount(sub.id);
        const runsHtml = completions
          ? `<span class="runs-badge" title="Completada ${completions} vez${completions > 1 ? 'es' : ''}">🔁 ${completions}</span>` : '';
        const starHtml = window.SRS.isStarred(sub.id)
          ? `<span class="star-badge" title="Ronda completa sin errores">⭐</span>` : '';
        const updatedHtml = isRecentlyUpdated(sub.updated)
          ? `<span class="updated-badge" title="Actualizado el ${formatShortDate(sub.updated)}">🆕 ${formatShortDate(sub.updated)}</span>` : '';
        return `
          <div class="subsection-card">
            <div class="subsection-title">${sub.title}${updatedHtml}${runsHtml}${starHtml}${badgeHtml}</div>
            ${sub.diagram ? `<div class="theme-diagram">${sub.diagram}</div>` : ''}
            ${(() => {
              const { notes } = window.Direction.pickExplanation(sub);
              return notes && notes.length
                ? `<ul class="subsection-notes">${notes.map(n => `<li>${n}</li>`).join('')}</ul>`
                : '';
            })()}
            <div class="subsection-meta">${p.mastered} / ${p.total} dominadas ${p.due ? `· ${p.due} para repasar` : ''}</div>
            <div class="mode-buttons">
              ${modeButtonsHtml(`#/session/${sub.id}`, modeKeys)}
            </div>
          </div>
        `;
      }).join('')}
    </div>
  `;
  window.Direction.bindToggle(app, () => renderTheme(content, themeId));
  app.querySelectorAll('.mastery-badge').forEach(btn => {
    btn.addEventListener('click', () => {
      const subId = btn.dataset.sub;
      window.SRS.setBadgeDismissed(subId, !window.SRS.isBadgeDismissed(subId));
      renderTheme(content, themeId);
    });
  });
}

function renderAutoListening(content, verbsOnly) {
  const allSubs = verbsOnly ? window.Data.verbSubsections(content) : window.Data.allSubsections(content);
  const title = verbsOnly ? '🚗 Modo coche: verbos' : '🔀 Lectura automática';
  app.innerHTML = `
    <header class="app-header">
      <div class="app-header-top">
        <a class="back-link btn-stop" href="#/">⏹ Detener</a>
        ${window.Direction.toggleHtml()}
      </div>
      <p class="subtitle session-subtitle">${title}</p>
    </header>
    <div id="session-container"></div>
  `;
  window.Direction.bindToggle(app, () => renderAutoListening(content, verbsOnly));
  if (!allSubs.length) {
    document.getElementById('session-container').innerHTML = `<div class="notes-box">No hay secciones${verbsOnly ? ' de verbos' : ''} para leer.</div>`;
    return;
  }
  window.Exercises.runAutoListening(document.getElementById('session-container'), allSubs);
}

function renderMistakesHub(content) {
  const mistakes = window.Data.collectMistakeItems(content);
  const hasBlankable = mistakes.some(it => window.Data.pickBlankWord(it));
  const modeKeys = ['flashcards', 'listen', 'quiz', ...(hasBlankable ? ['fillblank'] : [])];

  app.innerHTML = `
    <header class="app-header">
      <div class="app-header-top">
        <a class="back-link" href="#/">&larr; Inicio</a>
        ${window.Direction.toggleHtml()}
      </div>
      <h1>⚠️ Errores para repasar</h1>
    </header>
    ${mistakes.length === 0 ? `
      <div class="notes-box">¡Genial! No tienes errores pendientes.</div>
    ` : `
      <div class="subsection-list">
        <div class="subsection-card">
          <div class="subsection-title">${mistakes.length} elemento${mistakes.length > 1 ? 's' : ''} para corregir</div>
          <div class="mode-buttons">
            ${modeButtonsHtml('#/mistakes', modeKeys)}
          </div>
        </div>
      </div>
    `}
  `;
  window.Direction.bindToggle(app, () => renderMistakesHub(content));
}

function renderMistakesSession(content, mode) {
  const items = window.Data.collectMistakeItems(content);
  if (!items.length) { location.hash = '#/mistakes'; return; }

  app.innerHTML = `
    <header class="app-header">
      <div class="app-header-top">
        <a class="back-link btn-stop" href="#/mistakes">⏹ Detener</a>
        ${window.Direction.toggleHtml()}
      </div>
    </header>
    <div id="session-container"></div>
  `;
  window.Direction.bindToggle(app, () => renderMistakesSession(content, mode));
  const container = document.getElementById('session-container');

  function onFinish(result) {
    const remaining = window.Data.collectMistakeItems(content).length;
    const scoreHtml = mode === 'listen'
      ? `<div class="results-score">✅ ${result.total} / ${result.total}</div>`
      : `<div class="results-score">${result.correct} / ${result.total}</div>
         <div class="results-pct">${result.total ? Math.round((result.correct / result.total) * 100) : 0}% correcto</div>`;
    container.innerHTML = `
      <div class="results-box">
        ${scoreHtml}
        <div class="results-pct">${remaining ? `${remaining} error${remaining > 1 ? 'es' : ''} pendiente${remaining > 1 ? 's' : ''}` : '¡Ya no quedan errores!'}</div>
        <div class="session-actions">
          ${remaining ? `<a class="btn btn-good" id="btn-repeat" href="#/mistakes/${mode}">Repetir</a>` : ''}
          <a class="btn btn-mode" href="#/mistakes">Volver a errores</a>
        </div>
      </div>
    `;
    if (remaining) {
      container.querySelector('#btn-repeat').addEventListener('click', e => {
        e.preventDefault();
        renderMistakesSession(content, mode);
      });
    }
  }

  if (mode === 'flashcards') {
    window.Exercises.runFlashcards(container, '__mistakes__', items, onFinish);
  } else if (mode === 'listen') {
    window.Exercises.runListening(container, '__mistakes__', items, onFinish);
  } else if (mode === 'quiz') {
    window.Exercises.runMultipleChoice(container, '__mistakes__', items, onFinish);
  } else if (mode === 'fillblank') {
    window.Exercises.runFillBlank(container, '__mistakes__', items, onFinish);
  } else {
    location.hash = '#/mistakes';
  }
}

function renderSession(content, subsectionId, mode) {
  const found = window.Data.findSubsection(content, subsectionId);
  if (!found) { location.hash = '#/'; return; }
  const { theme, subsection } = found;
  const lockDirection = subsection.lockDirection || null;

  app.innerHTML = `
    <header class="app-header">
      <div class="app-header-top">
        <a class="back-link btn-stop" href="#/theme/${theme.id}">⏹ Detener</a>
        ${lockDirection ? '' : window.Direction.toggleHtml()}
      </div>
      <p class="subtitle session-subtitle">${subsection.title}</p>
    </header>
    <div id="session-container"></div>
  `;
  if (!lockDirection) window.Direction.bindToggle(app, () => renderSession(content, subsectionId, mode));
  const container = document.getElementById('session-container');
  // Tracks whether this visit has covered the whole series at some point (a fresh
  // full run, or "Toda la serie"). The star only appears once that's true AND no
  // mistakes remain — so restarting and slipping up never stars it by itself, but
  // going on to fix the resulting mistakes (via "Repetir errores") does.
  let coveredFull = false;
  // True only while the round in progress is a full pass through every item —
  // set right before each runMode() call below, so onFinish can tell a full
  // completion apart from a mistakes-only retry round.
  let lastRunWasFull = false;

  function runMode(items, cb) {
    if (mode === 'flashcards') {
      window.Exercises.runFlashcards(container, subsectionId, items, cb, lockDirection);
    } else if (mode === 'listen') {
      window.Exercises.runListening(container, subsectionId, items, cb, lockDirection, subsection);
    } else if (mode === 'quiz') {
      window.Exercises.runMultipleChoice(container, subsectionId, items, cb, lockDirection);
    } else if (mode === 'fillblank') {
      window.Exercises.runFillBlank(container, subsectionId, items, cb);
    } else {
      location.hash = `#/theme/${theme.id}`;
    }
  }

  function onFinish(result) {
    const mistakes = result.mistakes || [];
    const scoreHtml = mode === 'listen'
      ? `<div class="results-score">✅ ${result.total} / ${result.total}</div>`
      : `<div class="results-score">${result.correct} / ${result.total}</div>
         <div class="results-pct">${result.total ? Math.round((result.correct / result.total) * 100) : 0}% correcto</div>`;

    if (lastRunWasFull) window.SRS.recordCompletion(subsectionId);

    if (coveredFull && mode !== 'listen') {
      const stillPending = window.Data.subsectionMistakeItems(subsectionId, subsection.items);
      if (!stillPending.length) window.SRS.markStar(subsectionId);
    }

    container.innerHTML = `
      <div class="results-box">
        ${scoreHtml}
        ${mistakes.length ? `<div class="results-pct">${mistakes.length} error${mistakes.length > 1 ? 'es' : ''} en esta ronda</div>` : ''}
        <div class="session-actions">
          ${mistakes.length ? `<a class="btn btn-bad" id="btn-retry-mistakes" href="#">Repetir errores</a>` : ''}
          <a class="btn btn-good" id="btn-repeat" href="#/session/${subsectionId}/${mode}">Repetir</a>
          <a class="btn btn-mode" href="#/theme/${theme.id}">Volver al tema</a>
        </div>
      </div>
    `;
    // Re-bind repeat link since hash may be unchanged (same route) -> force reload
    container.querySelector('#btn-repeat').addEventListener('click', e => {
      e.preventDefault();
      renderSession(content, subsectionId, mode);
    });
    if (mistakes.length) {
      container.querySelector('#btn-retry-mistakes').addEventListener('click', e => {
        e.preventDefault();
        lastRunWasFull = false;
        runMode(mistakes, onFinish);
      });
    }
  }

  function start() {
    const pending = window.Data.subsectionMistakeItems(subsectionId, subsection.items);
    if (!pending.length) {
      coveredFull = true;
      lastRunWasFull = true;
      runMode(subsection.items, onFinish);
      return;
    }
    container.innerHTML = `
      <div class="results-box">
        <p>Tienes ${pending.length} error${pending.length > 1 ? 'es' : ''} pendiente${pending.length > 1 ? 's' : ''} en esta serie.</p>
        <div class="session-actions">
          <a class="btn btn-bad" id="btn-choice-mistakes" href="#">Solo los errores (${pending.length})</a>
          <a class="btn btn-good" id="btn-choice-all" href="#">Toda la serie (${subsection.items.length})</a>
        </div>
      </div>
    `;
    container.querySelector('#btn-choice-mistakes').addEventListener('click', e => {
      e.preventDefault();
      lastRunWasFull = false;
      runMode(pending, onFinish);
    });
    container.querySelector('#btn-choice-all').addEventListener('click', e => {
      e.preventDefault();
      coveredFull = true;
      lastRunWasFull = true;
      runMode(subsection.items, onFinish);
    });
  }

  start();
}

window.addEventListener('hashchange', () => {
  if ('speechSynthesis' in window) window.speechSynthesis.cancel();
  router();
});
window.addEventListener('DOMContentLoaded', () => {
  if (location.hash && location.hash !== '#/') {
    location.hash = '#/';
  } else {
    router();
  }
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('service-worker.js').catch(() => {});
  }
});
