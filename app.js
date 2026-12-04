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
  event.preventEvent;
});
