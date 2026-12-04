const STORAGE_KEY = "toetsanalyse-data";

let state = loadState();

const questionForm = document.querySelector("#question-form");
const questionType = document.querySelector("#question-type");
const questionPoints = document.querySelector("#question-points");
const questionList = document.querySelector("#question-list");
const studentForm = document.querySelector("#student-form");
const studentName = document.querySelector("#student-name");
const studentList = document.querySelector("#student-list");
const results = document.querySelector("#results");
const clearButton = document.querySelector("#clear-button");

function loadState() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY)) || { questions: [], students: [] };
  } catch {
    return { questions: [], students: [] };
  }
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

questionForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const type = questionType.value.trim();
  const maxPoints = Number(questionPoints.value);

  if (!type || maxPoints <= 0) return;

  state.questions.push({
    id: crypto.randomUUID(),
    type,
    maxPoints
  });

  saveState();
  render();
  questionForm.reset();
  questionType.focus();
});

studentForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const name = studentName.value.trim();
  if (!name) return;

  state.students.push({
    id: crypto.randomUUID(),
    name,
    scores: {}
  });

  saveState();
  render();
  studentForm.reset();
  studentName.focus();
});

function removeQuestion(id) {
  state.questions = state.questions.filter((question) => question.id !== id);
  state.students.forEach((student) => delete student.scores[id]);
  saveState();
  render();
}

function removeStudent(id) {
  state.students = state.students.filter((student) => student.id !== id);
  saveState();
  render();
}

function updateScore(studentId, questionId, value) {
  const student = state.students.find((item) => item.id === studentId);
  if (!student) return;

  const question = state.questions.find((item) => item.id === questionId);
  if (!question) return;

  let score = Number(value);
  if (value === "") {
    delete student.scores[questionId];
  } else if (Number.isFinite(score)) {
    score = Math.max(0, Math.min(score, question.maxPoints));
    student.scores[questionId] = score;
  }

  saveState();
  renderResults();
}

function calculateTypeResults(student) {
  const totals = {};

  state.questions.forEach((question) => {
    if (!Object.prototype.hasOwnProperty.call(student.scores, question.id)) return;

    totals[question.type] ??= { earned: 0, possible: 0 };
    totals[question.type].earned += Number(student.scores[question.id]);
    totals[question.type].possible += question.maxPoints;
  });

  return Object.entries(totals)
    .filter(([, values]) => values.possible > 0)
    .map(([type, values]) => ({
      type,
      percentage: (values.earned / values.possible) * 100,
      earned: values.earned,
      possible: values.possible
    }))
    .sort((a, b) => b.percentage - a.percentage);
}

function formatNumber(value) {
  return Number.isInteger(value) ? String(value) : String(Number(value.toFixed(2)));
}

function renderQuestions() {
  if (state.questions.length === 0) {
    questionList.innerHTML = '<p class="empty">Nog geen vragen toegevoegd.</p>';
    return;
  }

  questionList.innerHTML = state.questions.map((question, index) => `
    <div class="question-chip">
      <span>Vraag ${index + 1}: ${escapeHtml(question.type)} — ${formatNumber(question.maxPoints)} pnt</span>
      <button class="remove-button" type="button" data-remove-question="${question.id}" aria-label="Vraag verwijderen">×</button>
    </div>
  `).join("");
}

function renderStudents() {
  if (state.students.length === 0) {
    studentList.innerHTML = '<p class="empty">Nog geen leerlingen toegevoegd.</p>';
    return;
  }

  studentList.innerHTML = state.students.map((student) => `
    <article class="student-row">
      <div class="student-heading">
        <h3>${escapeHtml(student.name)}</h3>
        <button class="remove-button" type="button" data-remove-student="${student.id}" aria-label="Leerling verwijderen">×</button>
      </div>
      ${state.questions.length ? `
        <div class="score-grid">
          ${state.questions.map((question, index) => `
            <label class="score-field">
              <span>Vraag ${index + 1} · ${escapeHtml(question.type)} (max. ${formatNumber(question.maxPoints)})</span>
              <input
                type="number"
                min="0"
                max="${question.maxPoints}"
                step="0.01"
                value="${student.scores[question.id] ?? ""}"
                placeholder="0"
                data-student-id="${student.id}"
                data-question-id="${question.id}"
                class="score-input"
              >
            </label>
          `).join("")}
        </div>
      ` : '<p class="empty">Voeg eerst een vraag toe.</p>'}
    </article>
  `).join("");

  document.querySelectorAll(".score-input").forEach((input) => {
    input.addEventListener("change", () => {
      updateScore(input.dataset.studentId, input.dataset.questionId, input.value);
    });
  });
}

function renderResults() {
  if (state.students.length === 0) {
    results.innerHTML = '<p class="empty">Voeg eerst vragen en leerlingen toe.</p>';
    return;
  }

  results.innerHTML = state.students.map((student) => {
    const typeResults = calculateTypeResults(student);

    if (typeResults.length === 0) {
      return `
        <article class="result-card">
          <h3>${escapeHtml(student.name)}</h3>
          <p class="empty">Nog geen punten ingevoerd.</p>
        </article>
      `;
    }

    const best = typeResults[0];

    return `
      <article class="result-card">
        <h3>${escapeHtml(student.name)}</h3>
        <p class="best"><strong>Beste vraagtype:</strong> ${escapeHtml(best.type)} (${best.percentage.toFixed(1)}%)</p>
        <div class="type-results">
          ${typeResults.map((item) => `
            <div class="type-result">
              <span>${escapeHtml(item.type)}</span>
              <div class="bar" title="${item.percentage.toFixed(1)}%">
                <div class="bar-fill" style="width: ${Math.max(0, Math.min(100, item.percentage))}%"></div>
              </div>
              <strong>${item.percentage.toFixed(1)}%</strong>
            </div>
          `).join("")}
        </div>
      </article>
    `;
  }).join("");
}

function render() {
  renderQuestions();
  renderStudents();
  renderResults();
}

questionList.addEventListener("click", (event) => {
  const button = event.target.closest("[data-remove-question]");
  if (button) removeQuestion(button.dataset.removeQuestion);
});

studentList.addEventListener("click", (event) => {
  const button = event.target.closest("[data-remove-student]");
  if (button) removeStudent(button.dataset.removeStudent);
});

clearButton.addEventListener("click", () => {
  if (!confirm("Weet je zeker dat je alle vragen, leerlingen en resultaten wilt wissen?")) return;
  state = { questions: [], students: [] };
  saveState();
  render();
});

render();
