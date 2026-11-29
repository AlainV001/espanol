// Exercise session renderers. Each takes a container element and calls onFinish({correct, total}) when done.
// itemId, recordResult, isDue come from srs.js; pickBlankWord, buildBlankSentence,
// keywordPool, shuffle come from data.js — all global top-level functions, used directly below.

function orderForSession(subsectionId, items) {
  // Due items first, then the rest, lightly shuffled within each group.
  // Items from the mistakes review carry their own original _id, so recording
  // a result there updates the same SRS entry as the source subsection.
  const withMeta = items.map((item, i) => ({ item, i, id: item._id || itemId(subsectionId, i) }));
  const due = withMeta.filter(x => window.SRS.isDue(x.id));
  const notDue = withMeta.filter(x => !window.SRS.isDue(x.id));
  return shuffle(due).concat(shuffle(notDue));
}

// lang must be passed explicitly by the caller (es-ES or fr-FR) rather than guessed
// from the text — short vocab words/phrases are too ambiguous to detect reliably,
// but callers always know which field (item.es vs item.fr) they're reading from.
function speakBtn(text, lang = 'es-ES') {
  return `<button class="speak-btn" data-speak="${encodeURIComponent(text)}" data-lang="${lang}" aria-label="Escuchar">🔊</button>`;
}

function progressLabel(pos, total) {
  return `${pos + 1} / ${total}`;
}

function wait(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// Picks which language's grammar explanation to read aloud (and in which base
// voice) for the session's current direction: FR -> ES reads the French
// explanation, ES -> FR reads the Spanish one. A subsection's lockDirection
// (grammar drills that are always ES -> FR) overrides the global toggle.
function explanationForDirection(subsection, lockDirection) {
  const dir = lockDirection || window.Direction.get();
  return dir === 'fr-es'
    ? { notes: subsection.notesFr, baseLang: 'fr-FR', altLang: 'es-ES' }
    : { notes: subsection.notes, baseLang: 'es-ES', altLang: 'fr-FR' };
}

async function speakExplanation(subsection, lockDirection, stillCurrent) {
  const { notes, baseLang, altLang } = explanationForDirection(subsection, lockDirection);
  if (!notes || !notes.length) return;
  for (const note of notes) {
    if (!stillCurrent()) return;
    await window.speakMixed(note, baseLang, altLang);
    if (!stillCurrent()) return;
    await wait(400);
  }
}

function attachSpeakHandlers(container) {
  container.querySelectorAll('[data-speak]').forEach(btn => {
    btn.addEventListener('click', e => {
      e.stopPropagation();
      window.speak(decodeURIComponent(btn.dataset.speak), btn.dataset.lang || 'es-ES');
    });
  });
}

// ---------- Flashcards ----------
function runFlashcards(container, subsectionId, items, onFinish, lockDirection) {
  const order = orderForSession(subsectionId, items);
  let pos = 0;
  let correct = 0;
  let mistakes = [];
  let flipped = false;

  function render() {
    const { item, id } = order[pos];
    flipped = false;
    const esToFr = (lockDirection || window.Direction.get()) === 'es-fr';
    const front = esToFr ? item.es : item.fr;
    const back = esToFr ? item.fr : item.es;
    // lockDirection subsections drill Spanish-only grammar (plural, gender,
    // conjugation...) and reuse the "fr" field for a second Spanish form —
    // it's never actual French there, so both sides must be read as es-ES.
    const frontLang = lockDirection ? 'es-ES' : (esToFr ? 'es-ES' : 'fr-FR');
    const backLang = lockDirection ? 'es-ES' : (esToFr ? 'fr-FR' : 'es-ES');
    const cueHtml = item.cue ? `<div class="pos-cue">${item.cue}</div>` : '';
    const faceHtml = flippedNow => flippedNow
      ? `${cueHtml}<div class="flashcard-text">${front}</div><div class="flashcard-translation">${back}</div>${speakBtn(back, backLang)}`
      : `${cueHtml}<div class="flashcard-text">${front}</div>${speakBtn(front, frontLang)}<div class="flashcard-hint">Toca la tarjeta para ver la traducción</div>`;
    container.innerHTML = `
      <div class="session-progress">${progressLabel(pos, order.length)}</div>
      <div class="flashcard" id="flashcard">
        <div class="flashcard-face">${faceHtml(false)}</div>
      </div>
      <div class="session-actions" id="rate-actions" hidden>
        <button class="btn btn-bad" id="btn-no">❌ No sabía</button>
        <button class="btn btn-good" id="btn-yes">✅ Sabía</button>
      </div>
    `;
    attachSpeakHandlers(container);
    const card = container.querySelector('#flashcard');
    card.addEventListener('click', () => {
      if (flipped) return;
      flipped = true;
      card.querySelector('.flashcard-face').innerHTML = faceHtml(true);
      attachSpeakHandlers(container);
      container.querySelector('#rate-actions').hidden = false;
      window.speak(item.es, 'es-ES');
    });
    container.querySelector('#btn-no').addEventListener('click', () => answer(id, false));
    container.querySelector('#btn-yes').addEventListener('click', () => answer(id, true));
  }

  function answer(id, ok) {
    const item = order[pos].item;
    recordResult(id, ok);
    if (ok) correct += 1;
    else mistakes.push({ ...item, _id: id });
    pos += 1;
    if (pos >= order.length) {
      onFinish({ correct, total: order.length, mistakes });
    } else {
      render();
    }
  }

  render();
}

// ---------- Listening (auto-plays through every card with its translation) ----------
function runListening(container, subsectionId, items, onFinish, lockDirection, subsection) {
  const order = orderForSession(subsectionId, items);
  let pos = 0;
  let playing = true;
  let token = 0;

  function cardInfo() {
    const { item } = order[pos];
    const esToFr = (lockDirection || window.Direction.get()) === 'es-fr';
    // Same lockDirection caveat as in runFlashcards: the "fr" field holds a
    // second Spanish form there, never French, so force es-ES on both sides.
    return {
      front: esToFr ? item.es : item.fr,
      back: esToFr ? item.fr : item.es,
      frontLang: lockDirection ? 'es-ES' : (esToFr ? 'es-ES' : 'fr-FR'),
      backLang: lockDirection ? 'es-ES' : (esToFr ? 'fr-FR' : 'es-ES')
    };
  }

  function render() {
    const { front, back } = cardInfo();
    container.innerHTML = `
      <div class="session-progress">${progressLabel(pos, order.length)}</div>
      <div class="flashcard" id="flashcard">
        <div class="flashcard-face">
          <div class="flashcard-text">${front}</div>
          <div class="flashcard-translation" id="listen-translation" hidden>${back}</div>
        </div>
      </div>
      <div class="session-actions">
        <button class="btn btn-mode" id="btn-prev" ${pos === 0 ? 'disabled' : ''}>⏮</button>
        <button class="btn btn-good" id="btn-toggle">${playing ? '⏸ Pausa' : '▶ Seguir'}</button>
        <button class="btn btn-mode" id="btn-next">⏭</button>
      </div>
      <div class="session-actions speed-actions">
        <button class="btn btn-mode btn-mode-icon" id="btn-speed-down" aria-label="Más tiempo para pensar" ${window.AnswerDelay.get() >= window.AnswerDelay.MAX_DELAY ? 'disabled' : ''}>🐢</button>
        <span class="speed-label">${window.AnswerDelay.get()}s</span>
        <button class="btn btn-mode btn-mode-icon" id="btn-speed-up" aria-label="Menos tiempo para pensar" ${window.AnswerDelay.get() <= window.AnswerDelay.MIN_DELAY ? 'disabled' : ''}>🐇</button>
      </div>
    `;
    container.querySelector('#btn-prev').addEventListener('click', () => goTo(pos - 1));
    container.querySelector('#btn-next').addEventListener('click', () => goTo(pos + 1));
    container.querySelector('#btn-toggle').addEventListener('click', () => {
      playing = !playing;
      window.speechSynthesis.cancel();
      token += 1;
      render();
      if (playing) playSequence();
    });
    container.querySelector('#btn-speed-down').addEventListener('click', () => changeDelay(window.AnswerDelay.DELAY_STEP));
    container.querySelector('#btn-speed-up').addEventListener('click', () => changeDelay(-window.AnswerDelay.DELAY_STEP));
  }

  function changeDelay(delta) {
    window.AnswerDelay.adjust(delta);
    window.speechSynthesis.cancel();
    token += 1;
    render();
    if (playing) playSequence();
  }

  async function playSequence() {
    const myToken = token;
    const { front, back, frontLang, backLang } = cardInfo();
    const stillCurrent = () => container.isConnected && token === myToken && playing;

    await window.speak(front, frontLang);
    if (!stillCurrent()) return;
    await wait(window.AnswerDelay.get() * 1000);
    if (!stillCurrent()) return;
    const tEl = container.querySelector('#listen-translation');
    if (tEl) tEl.hidden = false;
    await window.speak(back, backLang);
    if (!stillCurrent()) return;
    await wait(900);
    if (!stillCurrent()) return;
    goTo(pos + 1);
  }

  function goTo(newPos) {
    token += 1;
    window.speechSynthesis.cancel();
    if (newPos >= order.length) {
      onFinish({ correct: order.length, total: order.length });
      return;
    }
    pos = Math.max(0, newPos);
    render();
    if (playing) playSequence();
  }

  // Reads the grammar explanation aloud once, before the first card, so a
  // driver hears the rule before the drill starts. Read in whichever language
  // is the session's current direction (see explanationForDirection). Only
  // runs at session start — pause/resume and navigation go straight to
  // playSequence().
  async function introAndPlay() {
    const myToken = token;
    const stillCurrent = () => container.isConnected && token === myToken && playing;
    if (playing && subsection) {
      await speakExplanation(subsection, lockDirection, stillCurrent);
      if (!stillCurrent()) return;
    }
    playSequence();
  }

  render();
  introAndPlay();
}

// ---------- Auto-play (random section, read twice, then another section) ----------
function daysSinceDate(dateStr) {
  if (!dateStr) return null;
  const d = new Date(dateStr + 'T00:00:00');
  if (isNaN(d)) return null;
  return Math.max(0, (Date.now() - d.getTime()) / 86400000);
}

// Favors sections updated recently and sections heard less often in auto-play,
// so the random pick drifts toward "new and under-practiced" content instead
// of a flat uniform draw.
function autoWeight(sub) {
  const days = daysSinceDate(sub.updated);
  const recencyBoost = days === null ? 1 : 1 + 30 / (days + 3);
  const rarityBoost = 1 / (window.SRS.getListenPlayCount(sub.id) + 1);
  return recencyBoost * rarityBoost;
}

function pickWeighted(entries, excludeIds) {
  const pool = entries.filter(e => !excludeIds.has(e.subsection.id));
  const candidates = pool.length ? pool : entries;
  const weights = candidates.map(e => autoWeight(e.subsection));
  const total = weights.reduce((a, b) => a + b, 0);
  let r = Math.random() * total;
  for (let i = 0; i < candidates.length; i++) {
    r -= weights[i];
    if (r <= 0) return candidates[i];
  }
  return candidates[candidates.length - 1];
}

function runAutoListening(container, allSubs) {
  const history = [];
  let current = null;
  let repeat = 0;
  let pos = 0;
  let playing = true;
  let token = 0;

  function startSubsection() {
    const excludeIds = new Set(history.slice(-Math.min(2, allSubs.length - 1)));
    const entry = pickWeighted(allSubs, excludeIds);
    history.push(entry.subsection.id);
    current = { theme: entry.theme, subsection: entry.subsection, order: shuffle(entry.subsection.items) };
    repeat = 0;
    pos = 0;
    render();
    announceTitleAndPlay();
  }

  // Announces the category title aloud before the first card plays, so a
  // driver who can't look at the screen still knows what section is starting.
  async function announceTitleAndPlay() {
    const myToken = token;
    const stillCurrent = () => container.isConnected && token === myToken && playing;
    if (playing) {
      await window.speak(current.subsection.title, 'es-ES');
      if (!stillCurrent()) return;
      await wait(500);
      if (!stillCurrent()) return;
      await speakExplanation(current.subsection, current.subsection.lockDirection, stillCurrent);
      if (!stillCurrent()) return;
    }
    playSequence();
  }

  function cardInfo() {
    const item = current.order[pos];
    const esToFr = window.Direction.get() === 'es-fr';
    return {
      front: esToFr ? item.es : item.fr,
      back: esToFr ? item.fr : item.es,
      frontLang: esToFr ? 'es-ES' : 'fr-FR',
      backLang: esToFr ? 'fr-FR' : 'es-ES'
    };
  }

  function render() {
    const { front, back } = cardInfo();
    container.innerHTML = `
      <div class="session-progress">${current.theme.title} &rsaquo; ${current.subsection.title}</div>
      <div class="session-progress">🔁 ${repeat + 1}/2 · ${progressLabel(pos, current.order.length)}</div>
      <div class="flashcard" id="flashcard">
        <div class="flashcard-face">
          <div class="flashcard-text">${front}</div>
          <div class="flashcard-translation" id="listen-translation" hidden>${back}</div>
        </div>
      </div>
      <div class="session-actions">
        <button class="btn btn-good" id="btn-toggle">${playing ? '⏸ Pausa' : '▶ Seguir'}</button>
        <button class="btn btn-mode" id="btn-skip">⏭ Otra sección</button>
      </div>
      <div class="session-actions speed-actions">
        <button class="btn btn-mode btn-mode-icon" id="btn-speed-down" aria-label="Más tiempo para pensar" ${window.AnswerDelay.get() >= window.AnswerDelay.MAX_DELAY ? 'disabled' : ''}>🐢</button>
        <span class="speed-label">${window.AnswerDelay.get()}s</span>
        <button class="btn btn-mode btn-mode-icon" id="btn-speed-up" aria-label="Menos tiempo para pensar" ${window.AnswerDelay.get() <= window.AnswerDelay.MIN_DELAY ? 'disabled' : ''}>🐇</button>
      </div>
    `;
    container.querySelector('#btn-toggle').addEventListener('click', () => {
      playing = !playing;
      window.speechSynthesis.cancel();
      token += 1;
      render();
      if (playing) playSequence();
    });
    container.querySelector('#btn-skip').addEventListener('click', () => {
      window.speechSynthesis.cancel();
      token += 1;
      startSubsection();
    });
    container.querySelector('#btn-speed-down').addEventListener('click', () => changeDelay(window.AnswerDelay.DELAY_STEP));
    container.querySelector('#btn-speed-up').addEventListener('click', () => changeDelay(-window.AnswerDelay.DELAY_STEP));
  }

  function changeDelay(delta) {
    window.AnswerDelay.adjust(delta);
    window.speechSynthesis.cancel();
    token += 1;
    render();
    if (playing) playSequence();
  }

  function goTo(newPos) {
    token += 1;
    window.speechSynthesis.cancel();
    pos = newPos;
    if (pos >= current.order.length) {
      pos = 0;
      repeat += 1;
      if (repeat >= 2) {
        window.SRS.recordListenPlay(current.subsection.id);
        startSubsection();
        return;
      }
    }
    render();
    if (playing) playSequence();
  }

  async function playSequence() {
    const myToken = token;
    const { front, back, frontLang, backLang } = cardInfo();
    const stillCurrent = () => container.isConnected && token === myToken && playing;

    await window.speak(front, frontLang);
    if (!stillCurrent()) return;
    await wait(window.AnswerDelay.get() * 1000);
    if (!stillCurrent()) return;
    const tEl = container.querySelector('#listen-translation');
    if (tEl) tEl.hidden = false;
    await window.speak(back, backLang);
    if (!stillCurrent()) return;
    await wait(900);
    if (!stillCurrent()) return;
    goTo(pos + 1);
  }

  startSubsection();
}

// ---------- Multiple choice ----------
function runMultipleChoice(container, subsectionId, items, onFinish, lockDirection) {
  const order = orderForSession(subsectionId, items);
  let pos = 0;
  let correct = 0;
  let mistakes = [];

  function answerText(it, esToFr) {
    return esToFr ? (it.contextFr || it.fr) : (it.context || it.es);
  }

  function optionsFor(correctItem, esToFr) {
    const correctText = answerText(correctItem, esToFr);
    const pool = items.map(it => answerText(it, esToFr)).filter(text => text !== correctText);
    const distractors = shuffle(pool).slice(0, 3);
    return shuffle([correctText, ...distractors]);
  }

  function render() {
    const { item, id } = order[pos];
    const esToFr = (lockDirection || window.Direction.get()) === 'es-fr';
    const prompt = esToFr ? (item.context || item.es) : (item.contextFr || item.fr);
    const promptLang = esToFr ? 'es-ES' : 'fr-FR';
    const answer = answerText(item, esToFr);
    const options = optionsFor(item, esToFr);
    container.innerHTML = `
      <div class="session-progress">${progressLabel(pos, order.length)}</div>
      <div class="quiz-prompt">
        ${item.cue ? `<div class="pos-cue">${item.cue}</div>` : ''}
        <div class="flashcard-text">${prompt}</div>
        ${speakBtn(prompt, promptLang)}
      </div>
      <div class="quiz-options">
        ${options.map(opt => `<button class="btn btn-option" data-opt="${encodeURIComponent(opt)}">${opt}</button>`).join('')}
      </div>
    `;
    attachSpeakHandlers(container);
    let solved = false;
    let hadMistake = false;
    container.querySelectorAll('.btn-option').forEach(btn => {
      btn.addEventListener('click', async () => {
        if (solved || btn.disabled) return;
        const chosen = decodeURIComponent(btn.dataset.opt);
        const ok = chosen === answer;
        if (!ok) {
          hadMistake = true;
          btn.classList.add('incorrect');
          btn.disabled = true;
          return;
        }
        solved = true;
        btn.classList.add('correct');
        container.querySelectorAll('.btn-option').forEach(b => { b.disabled = true; });
        recordResult(id, !hadMistake);
        if (!hadMistake) correct += 1;
        else mistakes.push({ ...item, _id: id });
        await window.speak(item.context || item.es, 'es-ES');
        pos += 1;
        if (pos >= order.length) onFinish({ correct, total: order.length, mistakes });
        else render();
      });
    });
  }

  render();
}

// ---------- Fill in the blank ----------
function runFillBlank(container, subsectionId, items, onFinish) {
  const usable = items.filter(it => pickBlankWord(it));
  const order = orderForSession(subsectionId, usable);
  const pool = keywordPool(usable);
  let pos = 0;
  let correct = 0;
  let mistakes = [];

  function optionsFor(word, candidatePool) {
    const candidates = shuffle(candidatePool.filter(w => w.toLowerCase() !== word.toLowerCase())).slice(0, 3);
    return shuffle([word, ...candidates]);
  }

  function render() {
    const { item, id } = order[pos];
    const word = pickBlankWord(item);
    const blanked = buildBlankSentence(item, word);
    const options = optionsFor(word, item.blankOptions || pool);
    container.innerHTML = `
      <div class="session-progress">${progressLabel(pos, order.length)}</div>
      <div class="quiz-prompt">
        ${item.cue ? `<div class="pos-cue">${item.cue}</div>` : ''}
        <div class="flashcard-text">${blanked}</div>
        <div class="flashcard-translation">${item.fr}</div>
      </div>
      <div class="quiz-options">
        ${options.map(opt => `<button class="btn btn-option" data-opt="${encodeURIComponent(opt)}">${opt}</button>`).join('')}
      </div>
    `;
    let solved = false;
    let hadMistake = false;
    container.querySelectorAll('.btn-option').forEach(btn => {
      btn.addEventListener('click', async () => {
        if (solved || btn.disabled) return;
        const chosen = decodeURIComponent(btn.dataset.opt);
        const ok = chosen.toLowerCase() === word.toLowerCase();
        if (!ok) {
          hadMistake = true;
          btn.classList.add('incorrect');
          btn.disabled = true;
          return;
        }
        solved = true;
        btn.classList.add('correct');
        container.querySelectorAll('.btn-option').forEach(b => { b.disabled = true; });
        recordResult(id, !hadMistake);
        if (!hadMistake) correct += 1;
        else mistakes.push({ ...item, _id: id });
        await window.speak(item.context || item.es, 'es-ES');
        pos += 1;
        if (pos >= order.length) onFinish({ correct, total: order.length, mistakes });
        else render();
      });
    });
  }

  render();
}

window.Exercises = { runFlashcards, runListening, runAutoListening, runMultipleChoice, runFillBlank };
