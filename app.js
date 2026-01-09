/* Tablas 10–20 | Entrenador didáctico (sin librerías) */

const $ = (id) => document.getElementById(id);

const el = {
  tableFrom: $("tableFrom"),
  tableTo: $("tableTo"),
  multFrom: $("multFrom"),
  multTo: $("multTo"),

  modeQuiz: $("modeQuiz"),
  modeStudy: $("modeStudy"),
  modeBadge: $("modeBadge"),

  soundOn: $("soundOn"),
  voiceOn: $("voiceOn"),
  btnSpeak: $("btnSpeak"),

  btnStart: $("btnStart"),
  btnReset: $("btnReset"),
  btnCheck: $("btnCheck"),
  btnNext: $("btnNext"),

  expr: $("expr"),
  prompt: $("prompt"),
  answerArea: $("answerArea"),
  feedback: $("feedback"),

  streak: $("streak"),
  ok: $("ok"),
  bad: $("bad"),
  time: $("time"),

  fill: $("fill"),
  qIndex: $("qIndex"),
  qTotal: $("qTotal"),

  viz: $("viz"),
  vizInfo: $("vizInfo"),
  vizExplain: $("vizExplain"),
  history: $("history"),
};

const state = {
  running: false,
  mode: "quiz", // quiz | study
  diff: "easy", // easy | normal | hard
  sound: true,
  voice: false,

  fromTable: 10,
  toTable: 20,
  fromMult: 0,
  toMult: 12,

  total: 15,
  index: 0,

  a: null,
  b: null,
  answer: null,

  // scoring
  streak: 0,
  ok: 0,
  bad: 0,

  // time
  startAt: 0,
  timerId: null,

  // input state
  selectedOption: null,
  locked: false,
};

// ---------- Utils ----------
function clamp(n, min, max) {
  return Math.max(min, Math.min(max, n));
}

function randInt(min, max) {
  // inclusive
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function formatTime(ms) {
  const s = Math.floor(ms / 1000);
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, "0")}`;
}

function setFeedback(type, text) {
  el.feedback.className = "feedback" + (type ? ` ${type}` : "");
  el.feedback.textContent = text || "";
}

function addHistoryItem(ok, text, extra) {
  const div = document.createElement("div");
  div.className = `item ${ok ? "ok" : "bad"}`;
  div.innerHTML = `<div class="t">${text}</div><div class="m">${extra}</div>`;
  el.history.prepend(div);

  // cap
  while (el.history.children.length > 25) el.history.removeChild(el.history.lastChild);
}

// ---------- Sound (WebAudio) ----------
let audioCtx = null;

function ensureAudio() {
  if (!audioCtx) {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  }
  if (audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
}

function beep({ freq = 440, duration = 0.12, type = "sine", gain = 0.06 } = {}) {
  if (!state.sound) return;
  try {
    ensureAudio();
    const o = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.value = gain;
    o.connect(g);
    g.connect(audioCtx.destination);
    o.start();
    o.stop(audioCtx.currentTime + duration);
  } catch {
    // ignore
  }
}

function sfxOk() {
  beep({ freq: 660, duration: 0.09, type: "triangle", gain: 0.06 });
  setTimeout(() => beep({ freq: 880, duration: 0.10, type: "triangle", gain: 0.055 }), 90);
}

function sfxBad() {
  beep({ freq: 240, duration: 0.14, type: "sawtooth", gain: 0.05 });
  setTimeout(() => beep({ freq: 180, duration: 0.16, type: "sawtooth", gain: 0.045 }), 110);
}

function sfxClick() {
  beep({ freq: 520, duration: 0.05, type: "square", gain: 0.03 });
}

// ---------- Voice (SpeechSynthesis) ----------
function speak(text) {
  if (!state.voice) return;
  if (!("speechSynthesis" in window)) return;

  try {
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = "es-AR";
    u.rate = 1.0;
    u.pitch = 1.0;
    window.speechSynthesis.speak(u);
  } catch {
    // ignore
  }
}

// ---------- Init UI ----------
function fillSelect(select, min, max, initial) {
  select.innerHTML = "";
  for (let i = min; i <= max; i++) {
    const opt = document.createElement("option");
    opt.value = String(i);
    opt.textContent = String(i);
    if (i === initial) opt.selected = true;
    select.appendChild(opt);
  }
}

fillSelect(el.tableFrom, 10, 20, 10);
fillSelect(el.tableTo, 10, 20, 20);

function syncFromUI() {
  state.fromTable = Number(el.tableFrom.value);
  state.toTable = Number(el.tableTo.value);
  if (state.toTable < state.fromTable) state.toTable = state.fromTable;

  state.fromMult = clamp(Number(el.multFrom.value), 0, 20);
  state.toMult = clamp(Number(el.multTo.value), 0, 20);
  if (state.toMult < state.fromMult) state.toMult = state.fromMult;

  el.tableTo.value = String(state.toTable);
  el.multFrom.value = String(state.fromMult);
  el.multTo.value = String(state.toMult);

  state.sound = !!el.soundOn.checked;
  state.voice = !!el.voiceOn.checked;
}

function setMode(mode) {
  state.mode = mode;
  const quiz = mode === "quiz";
  el.modeQuiz.classList.toggle("active", quiz);
  el.modeQuiz.setAttribute("aria-selected", quiz ? "true" : "false");
  el.modeStudy.classList.toggle("active", !quiz);
  el.modeStudy.setAttribute("aria-selected", !quiz ? "true" : "false");

  el.modeBadge.textContent = quiz ? "QUIZ" : "ESTUDIO";
  setFeedback("", "");
  renderAnswerArea();
}

function setDiff(diff) {
  state.diff = diff;
  document.querySelectorAll("[data-diff]").forEach((b) => {
    b.classList.toggle("active", b.dataset.diff === diff);
  });

  // total preguntas según dificultad
  state.total = diff === "easy" ? 12 : diff === "normal" ? 15 : 20;
  renderProgress();
  renderAnswerArea();
}

function renderStats() {
  el.streak.textContent = String(state.streak);
  el.ok.textContent = String(state.ok);
  el.bad.textContent = String(state.bad);
}

function renderProgress() {
  el.qIndex.textContent = String(state.index);
  el.qTotal.textContent = String(state.total);
  const pct = state.total ? (state.index / state.total) * 100 : 0;
  el.fill.style.width = `${pct}%`;
}

function clearViz() {
  el.viz.innerHTML = "";
  el.vizInfo.textContent = "—";
  el.vizExplain.textContent = "—";
}

function renderViz(a, b, ans) {
  // “Docenas/decenas” = cuántas veces entra 10 en el resultado
  const tens = Math.floor(ans / 10);
  const rest = ans % 10;
  const tensValue = tens * 10;

  el.vizInfo.textContent = `${a} × ${b} = ${ans}`;

  // Explicación didáctica (paso a paso)
  el.vizExplain.innerHTML = `
    <div><b>¿De dónde salen las “docenas/decenas”?</b></div>
    <div style="margin-top:6px">
      Tomamos el resultado <span class="k">${ans}</span> y lo separamos en:
    </div>
    <div style="margin-top:6px">
      <span class="k">decenas</span> = ⌊ ${ans} ÷ 10 ⌋ = <b>${tens}</b>
    </div>
    <div style="margin-top:4px">
      <span class="k">valor decenas</span> = ${tens} × 10 = <b>${tensValue}</b>
    </div>
    <div style="margin-top:4px">
      <span class="k">unidades</span> = ${ans} mod 10 = <b>${rest}</b>
    </div>
    <div style="margin-top:8px">
      Entonces: <b>${ans} = ${tensValue} + ${rest}</b>
    </div>
  `;

  // Bloques: 1 bloque = 10 (una decena). Si hay resto, 1 bloque final marca unidades.
  el.viz.innerHTML = "";
  const totalBlocks = tens + (rest > 0 ? 1 : 0);

  for (let i = 0; i < totalBlocks; i++) {
    const block = document.createElement("div");
    block.className = "block";

    // último bloque representa unidades si hay resto
    if (i === totalBlocks - 1 && rest > 0) {
      block.style.background = "rgba(255, 211, 110, .12)";
      block.title = `${rest} unidades`;
    } else {
      block.title = "10 (una decena)";
    }

    el.viz.appendChild(block);
  }
}

function exprText(a, b) {
  return `${a} × ${b}`;
}

function spokenText(a, b, ans) {
  return `${a} por ${b} es ${ans}`;
}

// ---------- Question generation ----------
function nextQuestion() {
  syncFromUI();

  const a = randInt(state.fromTable, state.toTable);
  const b = randInt(state.fromMult, state.toMult);

  state.a = a;
  state.b = b;
  state.answer = a * b;
  state.selectedOption = null;
  state.locked = false;

  el.expr.textContent = exprText(a, b);

  if (state.mode === "study") {
    el.prompt.textContent = `Resultado: ${state.answer}`;
    setFeedback("ok", "Modo estudio: mirá el resultado y la visualización.");
    renderViz(a, b, state.answer);
    speak(spokenText(a, b, state.answer));
  } else {
    el.prompt.textContent =
      state.diff === "easy"
        ? "Elegí la respuesta correcta."
        : "Escribí la respuesta y tocá “Comprobar”.";
    clearViz();
    setFeedback("", "");
  }

  renderAnswerArea();
}

// ---------- Answer UI ----------
function renderAnswerArea() {
  el.answerArea.innerHTML = "";

  if (state.mode === "study") {
    const box = document.createElement("div");
    box.className = "inputRow";
    box.innerHTML = `
      <input id="studyAns" type="text" value="${state.answer ?? ""}" disabled />
    `;
    el.answerArea.appendChild(box);
    return;
  }

  // QUIZ
  if (state.diff === "easy") {
    const opts = makeOptions(state.answer);
    const grid = document.createElement("div");
    grid.className = "options";
    opts.forEach((v, i) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "option";
      b.textContent = String(v);
      b.dataset.value = String(v);
      b.dataset.index = String(i + 1);
      b.addEventListener("click", () => {
        if (state.locked) return;
        sfxClick();
        selectOption(b);
      });
      grid.appendChild(b);
    });
    el.answerArea.appendChild(grid);
  } else {
    const row = document.createElement("div");
    row.className = "inputRow";
    row.innerHTML = `
      <input id="answerInput" inputmode="numeric" autocomplete="off" placeholder="Tu respuesta..." />
    `;
    el.answerArea.appendChild(row);

    const inp = $("answerInput");
    if (inp) inp.focus();
  }
}

function selectOption(btn) {
  document.querySelectorAll(".option").forEach((b) => b.classList.remove("selected"));
  btn.classList.add("selected");
  state.selectedOption = Number(btn.dataset.value);
}

function makeOptions(correct) {
  const set = new Set([correct]);

  while (set.size < 4) {
    const drift = randInt(-20, 20);
    let v = correct + drift;
    if (v < 0) v = Math.abs(v);
    if (v === correct) continue;
    set.add(v);
  }

  const arr = Array.from(set);
  for (let i = arr.length - 1; i > 0; i--) {
    const j = randInt(0, i);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function getUserAnswer() {
  if (state.mode !== "quiz") return null;

  if (state.diff === "easy") {
    return state.selectedOption;
  }
  const inp = $("answerInput");
  if (!inp) return null;
  const raw = inp.value.trim();
  if (raw === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

// ---------- Game flow ----------
function start() {
  syncFromUI();
  state.running = true;
  state.index = 0;
  state.ok = 0;
  state.bad = 0;
  state.streak = 0;
  renderStats();

  // timer
  state.startAt = Date.now();
  if (state.timerId) clearInterval(state.timerId);
  state.timerId = setInterval(() => {
    el.time.textContent = formatTime(Date.now() - state.startAt);
  }, 250);

  el.time.textContent = "0:00";
  el.history.innerHTML = "";
  renderProgress();

  next();
}

function resetAll() {
  state.running = false;
  state.index = 0;
  state.ok = 0;
  state.bad = 0;
  state.streak = 0;
  state.a = null;
  state.b = null;
  state.answer = null;
  state.selectedOption = null;
  state.locked = false;

  if (state.timerId) clearInterval(state.timerId);
  state.timerId = null;
  el.time.textContent = "0:00";

  el.expr.textContent = "—";
  el.prompt.textContent = "Elegí “Empezar”";
  setFeedback("", "");
  clearViz();
  el.history.innerHTML = "";

  renderStats();
  renderProgress();
  renderAnswerArea();
}

function next() {
  if (!state.running) return;

  if (state.index >= state.total) {
    finish();
    return;
  }

  state.index += 1;
  renderProgress();
  nextQuestion();

  if (state.diff === "hard" && state.mode === "quiz") {
    beep({ freq: 520, duration: 0.06, type: "triangle", gain: 0.03 });
  }
}

function finish() {
  state.running = false;
  if (state.timerId) clearInterval(state.timerId);
  state.timerId = null;

  const ms = Date.now() - state.startAt;
  const msg = `Fin 🎉 Correctas: ${state.ok} • Errores: ${state.bad} • Tiempo: ${formatTime(ms)}`;
  setFeedback(state.bad === 0 ? "ok" : "warn", msg);
  speak(msg);
}

function check() {
  if (!state.running) return;
  if (state.locked) return;

  const user = getUserAnswer();
  if (user == null) {
    setFeedback("warn", "Escribí o elegí una respuesta.");
    beep({ freq: 320, duration: 0.08, type: "square", gain: 0.03 });
    return;
  }

  const ok = user === state.answer;
  state.locked = true;

  if (ok) {
    state.ok += 1;
    state.streak += 1;
    renderStats();
    setFeedback("ok", `✅ ¡Bien! ${state.a} × ${state.b} = ${state.answer}`);
    sfxOk();
    renderViz(state.a, state.b, state.answer);
    speak(spokenText(state.a, state.b, state.answer));
    addHistoryItem(true, `${state.a} × ${state.b} = ${state.answer}`, `Tu respuesta: ${user} • Racha: ${state.streak}`);
  } else {
    state.bad += 1;
    state.streak = 0;
    renderStats();
    setFeedback("bad", `❌ No. Era ${state.answer} (vos pusiste ${user}).`);
    sfxBad();

    renderViz(state.a, state.b, state.answer);
    speak(`Incorrecto. ${spokenText(state.a, state.b, state.answer)}`);
    addHistoryItem(false, `${state.a} × ${state.b} = ${state.answer}`, `Tu respuesta: ${user} • Racha reiniciada`);
  }

  if (state.diff === "hard") {
    setTimeout(() => next(), ok ? 550 : 850);
  }
}

// ---------- Events ----------
el.modeQuiz.addEventListener("click", () => setMode("quiz"));
el.modeStudy.addEventListener("click", () => setMode("study"));

document.querySelectorAll("[data-diff]").forEach((b) => {
  b.addEventListener("click", () => setDiff(b.dataset.diff));
});

el.soundOn.addEventListener("change", () => {
  state.sound = !!el.soundOn.checked;
  if (state.sound) sfxClick();
});

el.voiceOn.addEventListener("change", () => {
  state.voice = !!el.voiceOn.checked;
  if (state.voice) speak("Voz activada.");
});

el.btnSpeak.addEventListener("click", () => {
  if (state.a == null || state.b == null || state.answer == null) return;
  speak(spokenText(state.a, state.b, state.answer));
});

["change", "input"].forEach((ev) => {
  el.tableFrom.addEventListener(ev, syncFromUI);
  el.tableTo.addEventListener(ev, syncFromUI);
  el.multFrom.addEventListener(ev, syncFromUI);
  el.multTo.addEventListener(ev, syncFromUI);
});

el.btnStart.addEventListener("click", () => {
  sfxClick();
  start();
});

el.btnReset.addEventListener("click", () => {
  sfxClick();
  resetAll();
});

el.btnCheck.addEventListener("click", () => check());
el.btnNext.addEventListener("click", () => {
  if (!state.running) return;
  sfxClick();
  next();
});

// keyboard
window.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    check();
  } else if (e.key === " ") {
    e.preventDefault();
    if (state.running) next();
  } else if (state.diff === "easy" && ["1", "2", "3", "4"].includes(e.key)) {
    const idx = Number(e.key) - 1;
    const opts = document.querySelectorAll(".option");
    if (opts[idx] && !state.locked) {
      sfxClick();
      selectOption(opts[idx]);
    }
  }
});

// default
setMode("quiz");
setDiff("easy");
resetAll();
