const STORAGE_KEY = "toetsanalyse-data-v2";
const SESSION_KEY = "toetsanalyse-session-v2";

const emptyState = () => ({ users: [], classes: [] });
let state = loadState();
let currentUser = null;
let activeClassId = null;

const $ = (selector) => document.querySelector(selector);
const authView = $("#auth-view");
const teacherView = $("#teacher-view");
const studentView = $("#student-view");
const sessionActions = $("#session-actions");

function loadState() {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY));
    return parsed && Array.isArray(parsed.users) && Array.isArray(parsed.classes) ? parsed : emptyState();
  } catch {
    return emptyState();
  }
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;"
  })[character]);
}

function id() {
  return crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function formatNumber(value) {
  return Number.isInteger(value) ? String(value) : String(Number(value.toFixed(2)));
}

function normalizedUsername(value) {
  return value.trim().toLowerCase();
}

function usernameExists(username) {
  return state.users.some((user) => normalizedUsername(user.username) === normalizedUsername(username));
}

function getClass(classId = activeClassId) {
  return state.classes.find((item) => item.id === classId && item.teacherId === currentUser?.id);
}

function getStudentUser(studentId) {
  return state.users.find((item) => item.id === studentId && item.role === "student");
}

function calculateGrade(classroom, scores) {
  const questions = classroom.questions;
  if (!questions.length || questions.some((question) => !Object.hasOwn(scores, question.id))) return null;
  const possible = questions.reduce((sum, question) => sum + Number(question.maxPoints), 0);
  const earned = questions.reduce((sum, question) => sum + Number(scores[question.id]), 0);
  if (!possible) return null;
  const grade = (earned / possible) * Number(classroom.multiplier) + Number(classroom.baseGrade);
  return { earned, possible, grade: Math.max(0, Math.min(10, grade)) };
}

function calculateTypeResults(classroom, scores) {
  const totals = new Map();
  classroom.questions.forEach((question) => {
    if (!Object.hasOwn(scores, question.id)) return;
    const total = totals.get(question.type) || { earned: 0, possible: 0 };
    total.earned += Number(scores[question.id]);
    total.possible += Number(question.maxPoints);
    totals.set(question.type, total);
  });
  return [...totals.entries()].map(([type, total]) => ({
    type,
    earned: total.earned,
    possible: total.possible,
    percentage: total.possible ? (total.earned / total.possible) * 100 : 0
  })).sort((a, b) => b.percentage - a.percentage);
}

function renderTypeResults(classroom, scores, target) {
  const items = calculateTypeResults(classroom, scores);
  if (!items.length) {
    target.innerHTML = '<p class="empty">Er zijn nog geen scores ingevoerd.</p>';
    return;
  }
  const best = items[0];
  target.innerHTML = `<p class="best"><strong>Beste vraagtype:</strong> ${escapeHtml(best.type)} (${best.percentage.toFixed(1)}%)</p>
    <div class="type-results">${items.map((item) => `<div class="type-result">
      <span>${escapeHtml(item.type)} <small>(${formatNumber(item.earned)}/${formatNumber(item.possible)})</small></span>
      <div class="bar"><div class="bar-fill" style="width:${Math.max(0, Math.min(100, item.percentage))}%"></div></div>
      <strong>${item.percentage.toFixed(1)}%</strong>
    </div>`).join("")}</div>`;
}

function showMessage(selector, message, isError = false) {
  const element = $(selector);
  element.textContent = message;
  element.classList.toggle("error", isError);
}

function registerAccount({ name, username, password, role }) {
  if (usernameExists(username)) return false;
  const user = { id: id(), name, username: username.trim(), password, role };
  if (role === "student") {
    user.classId = null;
    user.scores = {};
  }
  state.users.push(user);
  saveState();
  return true;
}

$("#register-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const name = $("#register-name").value.trim();
  const username = $("#register-username").value.trim();
  const password = $("#register-password").value;
  if (!registerAccount({ name, username, password, role: "teacher" })) {
    showMessage("#register-message", "Deze gebruikersnaam is al in gebruik.", true);
    return;
  }
  currentUser = state.users.find((user) => normalizedUsername(user.username) === normalizedUsername(username));
  sessionStorage.setItem(SESSION_KEY, currentUser.id);
  $("#register-form").reset();
  showApp();
});

$("#student-register-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const name = $("#student-register-name").value.trim();
  const username = $("#student-register-username").value.trim();
  const password = $("#student-register-password").value;
  if (!registerAccount({ name, username, password, role: "student" })) {
    showMessage("#student-register-message", "Deze gebruikersnaam is al in gebruik.", true);
    return;
  }
  $("#student-register-form").reset();
  showMessage("#student-register-message", "Account aangemaakt. Je kunt nu inloggen.");
});

$("#login-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const username = normalizedUsername($("#login-username").value);
  const password = $("#login-password").value;
  const user = state.users.find((item) => normalizedUsername(item.username) === username && item.password === password);
  if (!user) {
    showMessage("#login-message", "Gebruikersnaam of wachtwoord is niet juist.", true);
    return;
  }
  currentUser = user;
  sessionStorage.setItem(SESSION_KEY, user.id);
  $("#login-form").reset();
  showApp();
});

$("#logout-button").addEventListener("click", () => {
  currentUser = null;
  activeClassId = null;
  sessionStorage.removeItem(SESSION_KEY);
  showApp();
});

function showApp() {
  const loggedIn = Boolean(currentUser);
  authView.hidden = loggedIn;
  teacherView.hidden = !loggedIn || currentUser.role !== "teacher";
  studentView.hidden = !loggedIn || currentUser.role !== "student";
  sessionActions.hidden = !loggedIn;
  $("#current-user").textContent = loggedIn ? `${currentUser.name} · ${currentUser.role === "teacher" ? "docent" : "leerling"}` : "";
  if (!loggedIn) return;
  if (currentUser.role === "teacher") renderTeacher();
  else renderStudent();
}

$("#class-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const name = $("#class-name").value.trim();
  if (!name) return;
  state.classes.push({ id: id(), teacherId: currentUser.id, name, multiplier: 9, baseGrade: 1, questions: [], students: [] });
  saveState();
  $("#class-form").reset();
  renderTeacher();
});

function renderTeacher() {
  const classes = state.classes.filter((item) => item.teacherId === currentUser.id);
  $("#teacher-classes").innerHTML = classes.length ? classes.map((classroom) => `
    <button class="class-card" type="button" data-open-class="${classroom.id}">
      <strong>${escapeHtml(classroom.name)}</strong><span>${classroom.students.length} leerling(en)</span>
    </button>`).join("") : '<p class="empty">Je hebt nog geen klassen aangemaakt.</p>';
  $("#class-workspace").hidden = !activeClassId || !getClass();
  if (activeClassId && getClass()) renderClassWorkspace();
}

$("#teacher-classes").addEventListener("click", (event) => {
  const button = event.target.closest("[data-open-class]");
  if (!button) return;
  activeClassId = button.dataset.openClass;
  renderTeacher();
  $("#class-workspace").scrollIntoView({ behavior: "smooth", block: "start" });
});

$("#close-class-button").addEventListener("click", () => {
  activeClassId = null;
  renderTeacher();
});

$("#grade-settings-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const classroom = getClass();
  if (!classroom) return;
  const multiplier = Number($("#grade-multiplier").value);
  const baseGrade = Number($("#grade-base").value);
  if (!Number.isFinite(multiplier) || !Number.isFinite(baseGrade)) return;
  classroom.multiplier = multiplier;
  classroom.baseGrade = baseGrade;
  saveState();
  renderClassWorkspace();
});

$("#question-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const classroom = getClass();
  const type = $("#question-type").value.trim();
  const maxPoints = Number($("#question-points").value);
  if (!classroom || !type || maxPoints <= 0) return;
  classroom.questions.push({ id: id(), type, maxPoints });
  saveState();
  $("#question-form").reset();
  renderClassWorkspace();
});

$("#question-list").addEventListener("click", (event) => {
  const button = event.target.closest("[data-remove-question]");
  const classroom = getClass();
  if (!button || !classroom) return;
  const questionId = button.dataset.removeQuestion;
  classroom.questions = classroom.questions.filter((question) => question.id !== questionId);
  classroom.students.forEach((studentId) => {
    const student = getStudentUser(studentId);
    if (student) delete student.scores[questionId];
  });
  saveState();
  renderClassWorkspace();
});

$("#add-student-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const classroom = getClass();
  const username = normalizedUsername($("#add-student-username").value);
  if (!classroom || !username) return;
  const student = state.users.find((user) => normalizedUsername(user.username) === username && user.role === "student");
  if (!student) {
    showMessage("#add-student-message", "Geen bestaand leerlingaccount met deze gebruikersnaam gevonden.", true);
    return;
  }
  if (classroom.students.includes(student.id)) {
    showMessage("#add-student-message", "Deze leerling zit al in deze klas.", true);
    return;
  }
  if (student.classId && student.classId !== classroom.id) {
    showMessage("#add-student-message", "Deze leerling is al gekoppeld aan een andere klas.", true);
    return;
  }
  student.classId = classroom.id;
  student.scores ||= {};
  classroom.students.push(student.id);
  saveState();
  $("#add-student-form").reset();
  showMessage("#add-student-message", `${student.name} is toegevoegd aan ${classroom.name}.`);
  renderClassWorkspace();
});

function renderClassWorkspace() {
  const classroom = getClass();
  if (!classroom) return;
  $("#workspace-title").textContent = classroom.name;
  $("#grade-multiplier").value = classroom.multiplier;
  $("#grade-base").value = classroom.baseGrade;
  $("#question-list").innerHTML = classroom.questions.length ? classroom.questions.map((question, index) => `
    <div class="question-chip"><span>Vraag ${index + 1}: ${escapeHtml(question.type)} — ${formatNumber(question.maxPoints)} pnt</span>
    <button class="remove-button" type="button" data-remove-question="${question.id}" aria-label="Vraag verwijderen">×</button></div>`).join("") : '<p class="empty">Nog geen vragen toegevoegd.</p>';

  const students = classroom.students.map(getStudentUser).filter(Boolean);
  $("#student-list").innerHTML = students.length ? students.map((student) => `
    <article class="student-row">
      <div class="student-heading"><div><h4>${escapeHtml(student.name)}</h4><small>Gebruikersnaam: ${escapeHtml(student.username)}</small></div>
        <button type="button" class="remove-button" data-remove-student="${student.id}" aria-label="Leerling uit klas verwijderen">×</button></div>
      ${classroom.questions.length ? `<div class="score-grid">${classroom.questions.map((question, index) => `
        <label class="score-field"><span>Vraag ${index + 1} · ${escapeHtml(question.type)} (max. ${formatNumber(question.maxPoints)})</span>
          <input type="number" min="0" max="${question.maxPoints}" step="0.01" value="${student.scores[question.id] ?? ""}" placeholder="0"
            data-student-id="${student.id}" data-question-id="${question.id}" class="score-input"></label>`).join("")}</div>` : '<p class="empty">Voeg eerst vragen toe.</p>'}
    </article>`).join("") : '<p class="empty">Voeg een bestaand leerlingaccount toe aan deze klas.</p>';

  $("#student-list").querySelectorAll(".score-input").forEach((input) => input.addEventListener("change", () => {
    const student = getStudentUser(input.dataset.studentId);
    const question = classroom.questions.find((item) => item.id === input.dataset.questionId);
    if (!student || !question) return;
    if (input.value === "") delete student.scores[question.id];
    else student.scores[question.id] = Math.max(0, Math.min(Number(input.value), Number(question.maxPoints)));
    saveState();
    renderClassResults(classroom, students);
  }));

  $("#student-list").onclick = (event) => {
    const button = event.target.closest("[data-remove-student]");
    if (!button) return;
    const studentId = button.dataset.removeStudent;
    const student = getStudentUser(studentId);
    classroom.students = classroom.students.filter((item) => item !== studentId);
    if (student) {
      student.classId = null;
      student.scores = {};
    }
    saveState();
    renderClassWorkspace();
    renderTeacher();
  };
  renderClassResults(classroom, students);
}

function renderClassResults(classroom, students) {
  $("#teacher-results").innerHTML = students.map((student) => {
    const grade = calculateGrade(classroom, student.scores);
    return `<article class="result-card"><div class="section-heading"><h4>${escapeHtml(student.name)}</h4>
      <strong class="grade-inline">${grade ? `Cijfer: ${grade.grade.toFixed(1)} (${formatNumber(grade.earned)}/${formatNumber(grade.possible)} punten)` : "Cijfer volgt zodra alle scores zijn ingevoerd"}</strong></div>
      <div class="result-body" data-results-for="${student.id}"></div></article>`;
  }).join("") || '<p class="empty">Nog geen leerlingen in deze klas.</p>';
  students.forEach((student) => renderTypeResults(classroom, student.scores, $(`[data-results-for="${student.id}"]`)));
}

function renderStudent() {
  const classroom = state.classes.find((item) => item.id === currentUser.classId);
  if (!classroom) {
    $("#student-class-name").textContent = "Je account is nog niet aan een klas gekoppeld. Vraag je docent om je gebruikersnaam aan een klas toe te voegen.";
    $("#student-grade").innerHTML = "";
    $("#student-results").innerHTML = "";
    return;
  }
  $("#student-class-name").textContent = `Klas: ${classroom.name}`;
  const grade = calculateGrade(classroom, currentUser.scores || {});
  $("#student-grade").innerHTML = grade
    ? `<span class="grade-number">${grade.grade.toFixed(1)}</span><span>Cijfer · ${formatNumber(grade.earned)} van ${formatNumber(grade.possible)} punten</span><small>Berekening: punten behaald ÷ punten maximaal × ${formatNumber(classroom.multiplier)} + ${formatNumber(classroom.baseGrade)}</small>`
    : '<p class="empty">Je cijfer verschijnt zodra je docent alle scores heeft ingevoerd.</p>';
  renderTypeResults(classroom, currentUser.scores || {}, $("#student-results"));
}

const savedUserId = sessionStorage.getItem(SESSION_KEY);
currentUser = state.users.find((user) => user.id === savedUserId) || null;
showApp();
