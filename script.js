const timeline = document.querySelector("#timeline");
const lifeTimeline = document.querySelector("#life-timeline");
const menuButton = document.querySelector(".menu-button");
const metadataMenu = document.querySelector(".metadata-menu");
const metadataToggles = document.querySelectorAll("[data-metadata-toggle]");
const nowJumpButton = document.querySelector(".now-jump-button");
const exportStateButton = document.querySelector("[data-export-state]");
const importTriggerButton = document.querySelector("[data-import-trigger]");
const importStateInput = document.querySelector("[data-import-state]");
const importConfirmation = document.querySelector("[data-import-confirmation]");
const importCancelButton = document.querySelector("[data-import-cancel]");
const importProceedButton = document.querySelector("[data-import-proceed]");
const STORAGE_KEY = "organiser-state-v1";
let nextTaskId = 1;
let nextPeriodId = 1;
let nextHourlyLinkId = 1;
let draggedTaskBlock = [];
let draggedCalendarLinkId = null;
let currentDropTarget = null;
let currentDropPosition = "after";
let selectedCalendarLinkId = null;
let calendarDrag = null;
let calendarPreview = null;
let lastDeletedCalendarLink = null;
let isRestoringState = false;
let saveTimer = null;

const organiserState = {
  periods: [],
  periodById: {},
  tasks: {},
  hourlyLinks: [],
};

function loadSavedState() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY)) || null;
  } catch {
    return null;
  }
}

function scheduleStateSave() {
  if (isRestoringState) {
    return;
  }

  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(organiserState));
  }, 100);
}

const savedOrganiserState = loadSavedState();

function isValidImportedState(state) {
  return (
    state &&
    Array.isArray(state.periods) &&
    state.periodById &&
    typeof state.periodById === "object" &&
    state.tasks &&
    typeof state.tasks === "object" &&
    Array.isArray(state.hourlyLinks)
  );
}

function exportOrganiserState() {
  syncStateFromDom();
  const exportedAt = new Date();
  const exportData = {
    ...organiserState,
    exportedAt: exportedAt.toISOString(),
    exportedTime: exportedAt.toLocaleTimeString(),
    app: "Organiser",
    storageKey: STORAGE_KEY,
  };
  const blob = new Blob([JSON.stringify(exportData, null, 2)], {
    type: "application/json",
  });
  const link = document.createElement("a");
  const date = new Date().toISOString().slice(0, 10);
  const time = exportedAt
    .toLocaleTimeString("en-AU", { hour12: false })
    .replaceAll(":", "-");

  link.href = URL.createObjectURL(blob);
  link.download = `organiser-export-${date}-${time}.json`;
  link.click();
  URL.revokeObjectURL(link.href);
}

function openImportConfirmation() {
  if (importConfirmation) {
    importConfirmation.hidden = false;
  }
}

function closeImportConfirmation() {
  if (importConfirmation) {
    importConfirmation.hidden = true;
  }
}

function importOrganiserState(file) {
  const reader = new FileReader();

  reader.addEventListener("load", () => {
    try {
      const parsed = JSON.parse(reader.result);

      if (!isValidImportedState(parsed)) {
        alert("That file does not look like an Organiser export.");
        return;
      }

      localStorage.setItem(STORAGE_KEY, JSON.stringify(parsed));
      window.location.reload();
    } catch {
      alert("Could not import that file. It needs to be a valid JSON export.");
    }
  });

  reader.readAsText(file);
}

const BRISBANE = {
  latitude: -27.4698,
  longitude: 153.0251,
};

const metadataBars = {
  daylight: ".daylight-bar",
  temperature: ".temperature-bar",
  weather: ".weather-bar",
};

if ("scrollRestoration" in history) {
  history.scrollRestoration = "manual";
}

const dayMs = 1000 * 60 * 60 * 24;
const J1970 = 2440588;
const J2000 = 2451545;
const rad = Math.PI / 180;
const J0 = 0.0009;
const hourLabels = [
  "12am",
  "1am",
  "2am",
  "3am",
  "4am",
  "5am",
  "6am",
  "7am",
  "8am",
  "9am",
  "10am",
  "11am",
  "12pm",
  "1pm",
  "2pm",
  "3pm",
  "4pm",
  "5pm",
  "6pm",
  "7pm",
  "8pm",
  "9pm",
  "10pm",
  "11pm",
];
const dayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const monthNames = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

function toJulian(date) {
  return date.valueOf() / dayMs - 0.5 + J1970;
}

function fromJulian(julianDate) {
  return new Date((julianDate + 0.5 - J1970) * dayMs);
}

function toDays(date) {
  return toJulian(date) - J2000;
}

function rightAscension(longitude, latitude) {
  const earthObliquity = 23.4397 * rad;

  return Math.atan2(
    Math.sin(longitude) * Math.cos(earthObliquity) -
      Math.tan(latitude) * Math.sin(earthObliquity),
    Math.cos(longitude)
  );
}

function declination(longitude, latitude) {
  const earthObliquity = 23.4397 * rad;

  return Math.asin(
    Math.sin(latitude) * Math.cos(earthObliquity) +
      Math.cos(latitude) * Math.sin(earthObliquity) * Math.sin(longitude)
  );
}

function solarMeanAnomaly(days) {
  return rad * (357.5291 + 0.98560028 * days);
}

function eclipticLongitude(meanAnomaly) {
  const equationOfCenter =
    rad *
    (1.9148 * Math.sin(meanAnomaly) +
      0.02 * Math.sin(2 * meanAnomaly) +
      0.0003 * Math.sin(3 * meanAnomaly));
  const perihelion = rad * 102.9372;

  return meanAnomaly + equationOfCenter + perihelion + Math.PI;
}

function julianCycle(days, longitudeWest) {
  return Math.round(days - J0 - longitudeWest / (2 * Math.PI));
}

function approxTransit(hourAngle, longitudeWest, cycle) {
  return J0 + (hourAngle + longitudeWest) / (2 * Math.PI) + cycle;
}

function solarTransitJulian(transit, meanAnomaly, longitude) {
  return (
    J2000 +
    transit +
    0.0053 * Math.sin(meanAnomaly) -
    0.0069 * Math.sin(2 * longitude)
  );
}

function hourAngle(altitude, latitude, declinationValue) {
  return Math.acos(
    (Math.sin(altitude) -
      Math.sin(latitude) * Math.sin(declinationValue)) /
      (Math.cos(latitude) * Math.cos(declinationValue))
  );
}

function getSunEventJulian(
  altitude,
  longitudeWest,
  latitude,
  declinationValue,
  cycle,
  meanAnomaly,
  longitude
) {
  const angle = hourAngle(altitude, latitude, declinationValue);
  const transit = approxTransit(angle, longitudeWest, cycle);

  return solarTransitJulian(transit, meanAnomaly, longitude);
}

function getSunTimes(date, latitude, longitude) {
  const dayAnchor = new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate(),
    12
  );
  const longitudeWest = -longitude * rad;
  const latitudeRad = latitude * rad;
  const days = toDays(dayAnchor);
  const cycle = julianCycle(days, longitudeWest);
  const transit = approxTransit(0, longitudeWest, cycle);
  const meanAnomaly = solarMeanAnomaly(transit);
  const sunLongitude = eclipticLongitude(meanAnomaly);
  const declinationValue = declination(sunLongitude, 0);
  const solarNoon = solarTransitJulian(transit, meanAnomaly, sunLongitude);

  function eventPair(angle) {
    const setJulian = getSunEventJulian(
      angle * rad,
      longitudeWest,
      latitudeRad,
      declinationValue,
      cycle,
      meanAnomaly,
      sunLongitude
    );

    return {
      morning: fromJulian(solarNoon - (setJulian - solarNoon)),
      evening: fromJulian(setJulian),
    };
  }

  const sunrise = eventPair(-0.833);
  const civil = eventPair(-6);
  const nautical = eventPair(-12);
  const astronomical = eventPair(-18);

  return {
    astronomicalDawn: astronomical.morning,
    nauticalDawn: nautical.morning,
    civilDawn: civil.morning,
    sunrise: sunrise.morning,
    solarNoon: fromJulian(solarNoon),
    sunset: sunrise.evening,
    civilDusk: civil.evening,
    nauticalDusk: nautical.evening,
    astronomicalDusk: astronomical.evening,
  };
}

function getDayProgress(date) {
  const seconds =
    date.getHours() * 60 * 60 + date.getMinutes() * 60 + date.getSeconds();

  return (seconds / (24 * 60 * 60)) * 100;
}

function getDayProgressForGradient(date) {
  return Math.min(100, Math.max(0, getDayProgress(date)));
}

function buildGradient(stops) {
  return `linear-gradient(to bottom, ${stops
    .map(([color, percent]) => `${color} ${percent.toFixed(3)}%`)
    .join(", ")})`;
}

function buildDaylightGradient(events) {
  return buildGradient([
    ["#080808", 0],
    ["#080808", getDayProgressForGradient(events.astronomicalDawn)],
    ["#160824", getDayProgressForGradient(events.nauticalDawn)],
    ["#3d214d", getDayProgressForGradient(events.civilDawn)],
    ["#d76a35", getDayProgressForGradient(events.sunrise)],
    ["#88c7f2", getDayProgressForGradient(events.sunrise) + 1.5],
    ["#a9d9ff", getDayProgressForGradient(events.solarNoon)],
    ["#7dbce8", getDayProgressForGradient(events.sunset) - 1.5],
    ["#df7539", getDayProgressForGradient(events.sunset)],
    ["#41234f", getDayProgressForGradient(events.civilDusk)],
    ["#160824", getDayProgressForGradient(events.nauticalDusk)],
    ["#080808", getDayProgressForGradient(events.astronomicalDusk)],
    ["#080808", 100],
  ]);
}

function buildTemperatureGradient() {
  return buildGradient([
    ["#17428f", 0],
    ["#2f7fd4", 20],
    ["#7fcfff", 35],
    ["#ffe66d", 52],
    ["#f28c28", 67],
    ["#c91f1f", 76],
    ["#f28c28", 84],
    ["#4aa8ee", 100],
  ]);
}

function buildWeatherGradient() {
  return buildGradient([
    ["#1b2240", 0],
    ["#1b2240", 18],
    ["#7e8792", 18],
    ["#7e8792", 31],
    ["#f3d66b", 31],
    ["#f3d66b", 54],
    ["#9fb7c9", 54],
    ["#9fb7c9", 70],
    ["#52616c", 70],
    ["#52616c", 84],
    ["#263247", 84],
    ["#263247", 100],
  ]);
}

function formatClassicTime(date, showColon) {
  const hours = date.getHours();
  const minutes = date.getMinutes().toString().padStart(2, "0");
  const period = hours >= 12 ? "pm" : "am";
  const classicHour = hours % 12 || 12;

  return `${classicHour}<span class="time-separator${
    showColon ? "" : " is-dim"
  }">:</span>${minutes}${period}`;
}

function formatDayHeader(date) {
  return `${dayNames[date.getDay()]} ${date.getDate()} ${
    monthNames[date.getMonth()]
  } ${date.getFullYear()}`;
}

function formatShortDay(date) {
  return `${dayNames[date.getDay()]} ${date.getDate()} ${
    monthNames[date.getMonth()]
  }`;
}

function getDateKey(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

function formatWeekHeading(startDate, endDate) {
  const sameMonth = startDate.getMonth() === endDate.getMonth();
  const sameYear = startDate.getFullYear() === endDate.getFullYear();
  const start = sameMonth
    ? `${startDate.getDate()}`
    : `${startDate.getDate()} ${monthNames[startDate.getMonth()]}`;
  const end = `${endDate.getDate()} ${monthNames[endDate.getMonth()]}`;
  const year = sameYear
    ? `${endDate.getFullYear()}`
    : `${startDate.getFullYear()} - ${endDate.getFullYear()}`;

  return `Week ${start} - ${end} ${year}`;
}

function getDateOffset(baseDate, offset) {
  return new Date(
    baseDate.getFullYear(),
    baseDate.getMonth(),
    baseDate.getDate() + offset
  );
}

function createTimeRow(label) {
  const row = document.createElement("div");
  const text = document.createElement("span");

  row.className = "time-row";
  text.textContent = label;
  row.append(text);

  return row;
}

function createMetadataBar(className) {
  const bar = document.createElement("div");
  bar.className = `metadata-bar ${className}`;

  return bar;
}

function createDay(date, offset) {
  const day = document.createElement("div");
  const header = document.createElement("div");
  const body = document.createElement("div");
  const metadata = document.createElement("div");
  const hours = document.createElement("div");
  const blockLayer = document.createElement("div");

  day.className = "day";
  day.dataset.dayOffset = String(offset);
  day.dataset.date = getDateKey(date);
  if (offset === 0) {
    day.classList.add("current-day");
    day.id = "current-day";
  }

  header.className = "day-header";
  header.textContent = formatDayHeader(date);

  body.className = "day-body";
  metadata.className = "day-metadata";
  metadata.setAttribute("aria-hidden", "true");
  metadata.append(
    createMetadataBar("daylight-bar"),
    createMetadataBar("temperature-bar"),
    createMetadataBar("weather-bar")
  );

  hours.className = "day-hours";
  hourLabels.forEach((label) => hours.append(createTimeRow(label)));
  blockLayer.className = "calendar-block-layer";
  hours.append(blockLayer);

  if (offset === 0) {
    const nowMarker = document.createElement("div");
    const nowLabel = document.createElement("span");

    nowMarker.className = "now-marker";
    nowMarker.setAttribute("aria-live", "polite");
    nowLabel.className = "now-label";
    nowMarker.append(nowLabel);
    hours.append(nowMarker);
  }

  body.append(metadata, hours);
  day.append(header, body);

  return day;
}

function isSameDate(firstDate, secondDate) {
  return (
    firstDate.getFullYear() === secondDate.getFullYear() &&
    firstDate.getMonth() === secondDate.getMonth() &&
    firstDate.getDate() === secondDate.getDate()
  );
}

function createPeriodSection({ label, type, date }) {
  const section = document.createElement("section");
  const heading = document.createElement("div");
  const title = document.createElement("span");
  const body = document.createElement("div");
  const taskList = document.createElement("div");
  const today = new Date();
  const periodId = `period-${nextPeriodId}`;
  nextPeriodId += 1;

  section.className = `period-section period-${type}`;
  section.dataset.periodId = periodId;
  if (date) {
    section.dataset.date = date.toISOString();
    if (date < new Date(today.getFullYear(), today.getMonth(), today.getDate())) {
      section.classList.add("is-past-day");
    }
  }
  heading.className = "period-heading";
  heading.setAttribute("role", "button");
  heading.setAttribute("tabindex", "0");
  heading.setAttribute("aria-expanded", "true");
  title.className = "period-title";
  title.textContent = label;
  body.className = "period-body";
  taskList.className = "task-list";
  taskList.setAttribute("aria-label", `${label} tasks`);

  organiserState.periods.push(periodId);
  organiserState.periodById[periodId] = {
    id: periodId,
    label,
    type,
    date: date ? date.toISOString() : null,
    collapsed: false,
    taskIds: [],
  };

  heading.append(title);

  if (date && isSameDate(date, today)) {
    const marker = document.createElement("span");
    const time = document.createElement("span");

    section.classList.add("current-period-day");
    marker.className = "period-current-marker";
    marker.textContent = "•";
    time.className = "period-current-time";
    heading.append(marker, time);
  }

  body.append(taskList);
  section.append(heading, body);

  return section;
}

function togglePeriodSection(section) {
  const heading = section.querySelector(".period-heading");
  const isCollapsed = section.classList.toggle("is-collapsed");

  if (heading) {
    heading.setAttribute("aria-expanded", String(!isCollapsed));
  }

  const period = organiserState.periodById[section.dataset.periodId];
  if (period) {
    period.collapsed = isCollapsed;
  }
}

function createTaskItem({ id = null, title = "", description = "", depth = 0 } = {}) {
  const task = document.createElement("div");
  const marker = document.createElement("div");
  const checkbox = document.createElement("button");
  const main = document.createElement("div");
  const titleEl = document.createElement("div");
  const descriptionEl = document.createElement("div");
  const groupToggle = document.createElement("button");
  const moveToday = document.createElement("button");

  task.className = "task-item";
  if (!title && !description) {
    task.classList.add("is-draft-empty");
  }
  task.draggable = true;
  const taskId = id || String(nextTaskId);
  const numericId = Number(taskId);
  task.dataset.taskId = taskId;
  task.dataset.depth = String(depth);
  task.style.setProperty("--task-depth", depth);
  nextTaskId = Number.isFinite(numericId)
    ? Math.max(nextTaskId, numericId + 1)
    : nextTaskId + 1;

  marker.className = "task-marker";
  checkbox.className = "task-checkbox";
  checkbox.type = "button";
  checkbox.setAttribute("aria-label", "Mark task complete");

  main.className = "task-main";
  titleEl.className = "task-title";
  titleEl.contentEditable = "true";
  titleEl.spellcheck = true;
  titleEl.textContent = title;

  descriptionEl.className = "task-description";
  descriptionEl.contentEditable = "true";
  descriptionEl.spellcheck = true;
  descriptionEl.textContent = description;

  groupToggle.className = "task-group-toggle";
  groupToggle.type = "button";
  groupToggle.setAttribute("aria-label", "Toggle task group");

  moveToday.className = "task-move-today";
  moveToday.type = "button";
  moveToday.setAttribute("aria-label", "Move task to today");

  marker.append(checkbox, groupToggle);
  main.append(titleEl, descriptionEl);
  task.append(marker, main, moveToday);
  syncTaskType(task);
  syncTaskState(task);

  return task;
}

function getTaskDepth(task) {
  return Number(task.dataset.depth || 0);
}

function setTaskDepth(task, depth) {
  const nextDepth = Math.max(0, depth);
  task.dataset.depth = String(nextDepth);
  task.style.setProperty("--task-depth", nextDepth);
  syncTaskState(task);
}

function getTaskTitle(task) {
  return task.querySelector(".task-title")?.textContent || "";
}

function getTaskDescription(task) {
  return task.querySelector(".task-description")?.textContent || "";
}

function getTaskPeriodId(task) {
  return task.closest(".period-section")?.dataset.periodId || null;
}

function syncTaskState(task) {
  if (!task?.dataset?.taskId) {
    return;
  }

  const periodId = getTaskPeriodId(task);
  const taskId = task.dataset.taskId;

  organiserState.tasks[taskId] = {
    id: taskId,
    periodId,
    title: getTaskTitle(task),
    description: getTaskDescription(task),
    depth: getTaskDepth(task),
    complete: task.classList.contains("is-complete"),
    isGroup: task.classList.contains("is-group"),
    groupCollapsed: task.classList.contains("is-group-collapsed"),
    hiddenByGroup: task.classList.contains("is-hidden-by-group"),
    childIds: [],
    parentId: null,
  };
}

function syncStateFromDom() {
  const seenTaskIds = new Set();

  document.querySelectorAll(".period-section").forEach((section) => {
    const period = organiserState.periodById[section.dataset.periodId];
    const taskIds = [];
    const stack = [];

    if (!period) {
      return;
    }

    period.collapsed = section.classList.contains("is-collapsed");

    section.querySelectorAll(".task-item").forEach((task) => {
      const taskId = task.dataset.taskId;
      const depth = getTaskDepth(task);

      taskIds.push(taskId);
      seenTaskIds.add(taskId);
      syncTaskState(task);

      while (stack.length > depth) {
        stack.pop();
      }

      const parentId = stack[depth - 1] || null;
      organiserState.tasks[taskId].parentId = parentId;
      if (parentId && organiserState.tasks[parentId]) {
        organiserState.tasks[parentId].childIds.push(taskId);
      }
      stack[depth] = taskId;
    });

    period.taskIds = taskIds;
  });

  Object.keys(organiserState.tasks).forEach((taskId) => {
    if (!seenTaskIds.has(taskId)) {
      delete organiserState.tasks[taskId];
    }
  });

  renderCalendarLinks();
  scheduleStateSave();
}

function syncTaskType(task) {
  const isGroup = getTaskTitle(task).trimStart().startsWith("Group");
  task.classList.toggle("is-group", isGroup);

  if (!isGroup) {
    task.classList.remove("is-group-collapsed");
    updateGroupVisibility(task);
  }

  syncTaskState(task);
}

function escapeHtml(text) {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function normalizeUrl(url) {
  return /^https?:\/\//i.test(url) ? url : `https://${url}`;
}

function linkifyEditable(editable) {
  const text = editable.textContent;
  const urlPattern =
    /((https?:\/\/|www\.)[^\s<]+|[A-Za-z0-9.-]+\.[A-Za-z]{2,}[^\s<]*)/g;

  editable.innerHTML = escapeHtml(text).replace(urlPattern, (match) => {
    const trailing = match.match(/[),.;!?]+$/)?.[0] || "";
    const clean = match.slice(0, match.length - trailing.length);
    const href = normalizeUrl(clean);

    return `<a href="${href}" target="_blank" rel="noopener noreferrer">${clean}</a>${trailing}`;
  });
}

function flattenEditableLinks(editable) {
  if (editable.querySelector("a")) {
    editable.textContent = editable.textContent;
  }
}

function linkifyTask(task) {
  task.querySelectorAll(".task-title, .task-description").forEach(linkifyEditable);
}

function getTaskBlock(task) {
  const block = [task];
  const depth = getTaskDepth(task);
  let next = task.nextElementSibling;

  while (next && next.classList.contains("task-item") && getTaskDepth(next) > depth) {
    block.push(next);
    next = next.nextElementSibling;
  }

  return block;
}

function closestTaskFromNode(node) {
  const element = node?.nodeType === Node.ELEMENT_NODE ? node : node?.parentElement;
  return element?.closest?.(".task-item") || null;
}

function getSelectedTaskBlock(task) {
  const selection = window.getSelection();

  if (!selection || selection.rangeCount === 0 || selection.isCollapsed) {
    return getTaskBlock(task);
  }

  const range = selection.getRangeAt(0);
  const anchorTask = closestTaskFromNode(selection.anchorNode);
  const focusTask = closestTaskFromNode(selection.focusNode);
  const list = (anchorTask || focusTask || task).closest(".task-list");
  const tasks = Array.from(list.querySelectorAll(".task-item"));
  const anchorIndex = anchorTask ? tasks.indexOf(anchorTask) : -1;
  const focusIndex = focusTask ? tasks.indexOf(focusTask) : -1;

  if (anchorIndex >= 0 && focusIndex >= 0 && anchorIndex !== focusIndex) {
    return tasks.slice(
      Math.min(anchorIndex, focusIndex),
      Math.max(anchorIndex, focusIndex) + 1
    );
  }

  const selected = tasks.filter((item) => {
    try {
      return (
        range.intersectsNode(item.querySelector(".task-title")) ||
        range.intersectsNode(item.querySelector(".task-description"))
      );
    } catch {
      return false;
    }
  });

  return selected.length > 0 ? selected : getTaskBlock(task);
}

function moveTaskDepth(task, delta) {
  const block = getSelectedTaskBlock(task);
  const minDepth = Math.min(...block.map(getTaskDepth));

  if (delta < 0 && minDepth === 0) {
    return;
  }

  block.forEach((item) => setTaskDepth(item, getTaskDepth(item) + delta));
  syncStateFromDom();
}

function focusEditable(editable, atStart = false) {
  editable.style.display = "block";
  editable.focus();
  const range = document.createRange();
  const selection = window.getSelection();
  range.selectNodeContents(editable);
  range.collapse(atStart);
  selection.removeAllRanges();
  selection.addRange(range);
}

function getCaretOffset(editable) {
  const selection = window.getSelection();

  if (!selection || selection.rangeCount === 0) {
    return editable.textContent.length;
  }

  const range = selection.getRangeAt(0);
  const clone = range.cloneRange();
  clone.selectNodeContents(editable);
  clone.setEnd(range.endContainer, range.endOffset);

  return clone.toString().length;
}

function splitTaskAtCaret(task, focusDescription = false) {
  const title = task.querySelector(".task-title");
  const offset = getCaretOffset(title);
  const text = title.textContent;
  const before = text.slice(0, offset);
  const after = text.slice(offset);
  const nextTask = createTaskItem({
    title: after,
    depth: getTaskDepth(task),
  });

  task.classList.remove("is-draft-empty");
  nextTask.classList.remove("is-draft-empty");
  title.textContent = before;
  task.after(nextTask);
  linkifyTask(task);
  linkifyTask(nextTask);
  syncTaskType(task);
  syncTaskType(nextTask);
  syncStateFromDom();

  if (focusDescription) {
    nextTask.classList.add("is-editing-description");
    focusEditable(nextTask.querySelector(".task-description"));
  } else {
    focusEditable(nextTask.querySelector(".task-title"), true);
  }
}

function openDescriptionFromTitle(task) {
  const title = task.querySelector(".task-title");
  const offset = getCaretOffset(title);
  const text = title.textContent;
  const before = text.slice(0, offset);
  const after = text.slice(offset);

  task.classList.remove("is-draft-empty");
  title.textContent = before;

  if (after.length > 0) {
    const nextTask = createTaskItem({
      title: after,
      depth: getTaskDepth(task),
    });

    nextTask.classList.remove("is-draft-empty");
    task.after(nextTask);
    linkifyTask(nextTask);
    syncTaskType(nextTask);
  }

  linkifyTask(task);
  syncTaskType(task);
  syncStateFromDom();
  task.classList.add("is-editing-description");
  focusEditable(task.querySelector(".task-description"));
}

function insertTaskAfterBlock(task, title = "") {
  const block = getTaskBlock(task);
  const nextTask = createTaskItem({
    title,
    depth: getTaskDepth(task),
  });

  nextTask.classList.remove("is-draft-empty");
  block[block.length - 1].after(nextTask);
  focusEditable(nextTask.querySelector(".task-title"), true);
  syncStateFromDom();

  return nextTask;
}

function createTaskInList(list, focus = true) {
  const task = createTaskItem();
  list.append(task);

  if (focus) {
    focusEditable(task.querySelector(".task-title"));
  }

  syncStateFromDom();
  return task;
}

function removeEmptyTask(task) {
  const previous = task.previousElementSibling;
  const next = task.nextElementSibling;
  const depth = getTaskDepth(task);
  let child = task.nextElementSibling;

  while (child && child.classList.contains("task-item") && getTaskDepth(child) > depth) {
    setTaskDepth(child, getTaskDepth(child) - 1);
    child = child.nextElementSibling;
  }

  task.remove();
  delete organiserState.tasks[task.dataset.taskId];
  syncStateFromDom();

  const target = previous?.querySelector(".task-title") || next?.querySelector(".task-title");
  if (target) {
    focusEditable(target);
  }
}

function updateGroupVisibility(groupTask) {
  if (!groupTask.classList.contains("is-group")) {
    return;
  }

  const depth = getTaskDepth(groupTask);
  const hidden = groupTask.classList.contains("is-group-collapsed");
  let next = groupTask.nextElementSibling;

  while (next && next.classList.contains("task-item") && getTaskDepth(next) > depth) {
    next.classList.toggle("is-hidden-by-group", hidden);
    syncTaskState(next);
    next = next.nextElementSibling;
  }
  syncTaskState(groupTask);
}

function moveTaskToTierBottom(task) {
  const list = task.closest(".task-list");
  const block = getTaskBlock(task);
  const depth = getTaskDepth(task);
  let insertionPoint = block[block.length - 1].nextElementSibling;

  while (insertionPoint && getTaskDepth(insertionPoint) >= depth) {
    insertionPoint = insertionPoint.nextElementSibling;
  }

  block.forEach((item) => list.insertBefore(item, insertionPoint));
  syncStateFromDom();
}

function moveTaskNearActiveTier(task) {
  const list = task.closest(".task-list");
  const block = getTaskBlock(task);
  const depth = getTaskDepth(task);
  const firstCompletedPeer = Array.from(list.querySelectorAll(".task-item")).find(
    (item) => item !== task && getTaskDepth(item) === depth && item.classList.contains("is-complete")
  );

  block.forEach((item) => list.insertBefore(item, firstCompletedPeer || null));
  syncStateFromDom();
}

function getTodayTaskList() {
  return document.querySelector(".current-period-day .task-list");
}

function restoreCalendarLinkAsTask(linkId, list) {
  const link = organiserState.hourlyLinks.find((item) => item.id === linkId);

  if (!link || !list) {
    return null;
  }

  const task = createTaskItem({
    title: link.title,
    description: link.description,
    depth: 0,
  });

  task.classList.remove("is-draft-empty");
  task.classList.toggle("is-complete", Boolean(link.completeSnapshot));
  list.append(task);
  link.taskId = task.dataset.taskId;
  syncStateFromDom();

  return task;
}

function getTaskSnapshot(taskId) {
  const task = organiserState.tasks[String(taskId)];

  return {
    title: task?.title || "Untitled",
    description: task?.description || "",
    complete: Boolean(task?.complete),
  };
}

function linkTaskToHour(taskId, { date, startMinute, endMinute = startMinute + 30 }) {
  const snapshot = getTaskSnapshot(taskId);
  const link = {
    id: `hour-link-${nextHourlyLinkId}`,
    taskId: String(taskId),
    date,
    startMinute,
    endMinute,
    title: snapshot.title,
    description: snapshot.description,
    completeSnapshot: snapshot.complete,
  };

  nextHourlyLinkId += 1;
  organiserState.hourlyLinks.push(link);
  renderCalendarLinks();
  scheduleStateSave();

  return link;
}

function unlinkTaskFromHour(linkId) {
  organiserState.hourlyLinks = organiserState.hourlyLinks.filter(
    (link) => link.id !== linkId
  );
  renderCalendarLinks();
  scheduleStateSave();
}

function clampMinutes(minutes) {
  return Math.max(0, Math.min(24 * 60, minutes));
}

function snapMinutes(minutes) {
  return clampMinutes(Math.round(minutes / 15) * 15);
}

function minutesToPercent(minutes) {
  return (clampMinutes(minutes) / (24 * 60)) * 100;
}

function minutesToClassicTime(minutes) {
  const hours24 = Math.floor(clampMinutes(minutes) / 60) % 24;
  const mins = String(clampMinutes(minutes) % 60).padStart(2, "0");
  const period = hours24 >= 12 ? "pm" : "am";
  const hour = hours24 % 12 || 12;

  return `${hour}:${mins}${period}`;
}

function formatScheduledText(link) {
  const [year, month, day] = link.date.split("-").map(Number);
  const date = new Date(year, month - 1, day);

  return `Scheduled ${minutesToClassicTime(link.startMinute)} ${formatShortDay(date)}`;
}

function getCalendarLayerForDate(dateKey) {
  return document.querySelector(`.day[data-date="${dateKey}"] .calendar-block-layer`);
}

function getCalendarPositionFromEvent(event, dayHours) {
  const rect = dayHours.getBoundingClientRect();
  const y = event.clientY - rect.top;

  return snapMinutes((y / rect.height) * 24 * 60);
}

function showCalendarPreview(dayHours, startMinute, duration = 30) {
  if (!calendarPreview) {
    calendarPreview = document.createElement("div");
    calendarPreview.className = "calendar-preview";
  }

  calendarPreview.style.top = `${minutesToPercent(startMinute)}%`;
  calendarPreview.style.height = `${minutesToPercent(duration)}%`;
  dayHours.querySelector(".calendar-block-layer")?.append(calendarPreview);
}

function hideCalendarPreview() {
  calendarPreview?.remove();
}

function updateCalendarLink(linkId, updates) {
  const link = organiserState.hourlyLinks.find((item) => item.id === linkId);

  if (!link) {
    return;
  }

  Object.assign(link, updates);
  renderCalendarLinks();
  scheduleStateSave();
}

function deleteSelectedCalendarLink() {
  if (!selectedCalendarLinkId) {
    return;
  }

  const link = organiserState.hourlyLinks.find((item) => item.id === selectedCalendarLinkId);
  if (!link) {
    return;
  }

  lastDeletedCalendarLink = { ...link };
  unlinkTaskFromHour(selectedCalendarLinkId);
  selectedCalendarLinkId = null;
}

function undoDeletedCalendarLink() {
  if (!lastDeletedCalendarLink) {
    return;
  }

  organiserState.hourlyLinks.push(lastDeletedCalendarLink);
  selectedCalendarLinkId = lastDeletedCalendarLink.id;
  lastDeletedCalendarLink = null;
  renderCalendarLinks();
  scheduleStateSave();
}

function renderTaskScheduleLabels() {
  document.querySelectorAll(".task-schedule").forEach((label) => label.remove());

  organiserState.hourlyLinks.forEach((link) => {
    const task = document.querySelector(`.task-item[data-task-id="${link.taskId}"]`);
    const main = task?.querySelector(".task-main");

    if (!main) {
      return;
    }

    const label = document.createElement("div");
    const description = main.querySelector(".task-description");
    label.className = "task-schedule";
    label.textContent = formatScheduledText(link);
    main.insertBefore(label, description);
  });
}

function renderCalendarLinks() {
  document.querySelectorAll(".calendar-block").forEach((block) => block.remove());

  organiserState.hourlyLinks.forEach((link) => {
    const layer = getCalendarLayerForDate(link.date);

    if (!layer) {
      return;
    }

    const task = organiserState.tasks[link.taskId];
    const block = document.createElement("div");
    const title = document.createElement("span");
    const notes = document.createElement("span");
    const topHandle = document.createElement("span");
    const bottomHandle = document.createElement("span");

    block.className = "calendar-block";
    block.draggable = true;
    block.dataset.linkId = link.id;
    block.style.top = `${minutesToPercent(link.startMinute)}%`;
    block.style.height = `${minutesToPercent(link.endMinute - link.startMinute)}%`;
    block.classList.toggle("is-selected", link.id === selectedCalendarLinkId);
    block.classList.toggle("is-complete", Boolean(task?.complete || (!task && link.completeSnapshot)));

    title.className = "calendar-block-title";
    title.textContent = task?.title || link.title || "Untitled";
    notes.className = "calendar-block-notes";
    notes.textContent = task?.description || link.description || "";
    topHandle.className = "calendar-resize-handle top";
    bottomHandle.className = "calendar-resize-handle bottom";

    block.append(topHandle, title, notes, bottomHandle);
    layer.append(block);
  });

  renderTaskScheduleLabels();
}

function restoreSavedOrganiserState(savedState) {
  if (!savedState) {
    return;
  }

  isRestoringState = true;
  organiserState.hourlyLinks = Array.isArray(savedState.hourlyLinks)
    ? savedState.hourlyLinks
    : [];

  const maxTaskId = Math.max(
    0,
    ...Object.keys(savedState.tasks || {})
      .map(Number)
      .filter(Number.isFinite)
  );
  const maxHourlyLinkId = Math.max(
    0,
    ...organiserState.hourlyLinks
      .map((link) => Number(String(link.id).replace("hour-link-", "")))
      .filter(Number.isFinite)
  );
  nextTaskId = Math.max(nextTaskId, maxTaskId + 1);
  nextHourlyLinkId = Math.max(nextHourlyLinkId, maxHourlyLinkId + 1);

  organiserState.periods.forEach((periodId) => {
    const currentPeriod = organiserState.periodById[periodId];
    const savedPeriod = savedState.periodById?.[periodId];
    const section = document.querySelector(`[data-period-id="${periodId}"]`);
    const list = section?.querySelector(".task-list");

    if (!currentPeriod || !savedPeriod || !section || !list) {
      return;
    }

    currentPeriod.collapsed = Boolean(savedPeriod.collapsed);
    section.classList.toggle("is-collapsed", currentPeriod.collapsed);
    section
      .querySelector(".period-heading")
      ?.setAttribute("aria-expanded", String(!currentPeriod.collapsed));

    list.innerHTML = "";
    (savedPeriod.taskIds || []).forEach((taskId) => {
      const savedTask = savedState.tasks?.[taskId];

      if (!savedTask) {
        return;
      }

      const task = createTaskItem({
        id: savedTask.id,
        title: savedTask.title,
        description: savedTask.description,
        depth: savedTask.depth,
      });

      task.classList.remove("is-draft-empty");
      task.classList.toggle("is-complete", Boolean(savedTask.complete));
      task.classList.toggle("is-group-collapsed", Boolean(savedTask.groupCollapsed));
      list.append(task);
      syncTaskType(task);
      linkifyTask(task);
    });
  });

  document.querySelectorAll(".task-item.is-group").forEach(updateGroupVisibility);
  isRestoringState = false;
  syncStateFromDom();
}

function renderLifeTimeline() {
  if (!lifeTimeline) {
    return;
  }

  nextPeriodId = 1;
  organiserState.periods = [];
  organiserState.periodById = {};
  organiserState.tasks = {};

  const sections = [
    { label: "2026", type: "year" },
    { label: "Q3 2026", type: "quarter" },
    { label: "Jul 2026", type: "month" },
  ];

  for (let weekStartDay = 6; weekStartDay <= 13; weekStartDay += 7) {
    const weekStart = new Date(2026, 6, weekStartDay);
    const weekEnd = new Date(2026, 6, weekStartDay + 6);
    sections.push({
      label: formatWeekHeading(weekStart, weekEnd),
      type: "week",
    });

    for (let day = weekStartDay; day <= weekStartDay + 6; day += 1) {
      const date = new Date(2026, 6, day);
      sections.push({
        label: formatShortDay(date),
        type: "day",
        date,
      });
    }
  }

  lifeTimeline.innerHTML = "";
  sections.forEach((section) => {
    lifeTimeline.append(createPeriodSection(section));
  });
}

function renderDays() {
  if (!timeline) {
    return;
  }

  const today = new Date();
  timeline.querySelectorAll(".day").forEach((day) => day.remove());

  for (let offset = -2; offset <= 2; offset += 1) {
    timeline.append(createDay(getDateOffset(today, offset), offset));
  }
}

function updateDayHeaderHeightVariable() {
  const dayHeader = document.querySelector(".day-header");

  if (timeline && dayHeader) {
    timeline.style.setProperty("--day-header-height", `${dayHeader.offsetHeight}px`);
  }
}

function updateNowPosition() {
  const nowMarker = document.querySelector(".now-marker");

  if (nowMarker) {
    nowMarker.style.top = `${getDayProgress(new Date())}%`;
  }
}

function updateNowLabel() {
  const nowLabel = document.querySelector(".now-label");

  if (nowLabel) {
    const now = new Date();
    nowLabel.innerHTML = formatClassicTime(now, now.getSeconds() % 2 === 0);
  }
}

function updateCurrentPeriodTime() {
  const currentPeriodTime = document.querySelector(".period-current-time");

  if (currentPeriodTime) {
    const now = new Date();
    currentPeriodTime.innerHTML = formatClassicTime(
      now,
      now.getSeconds() % 2 === 0
    );
  }
}

function updateNow() {
  updateNowPosition();
  updateNowLabel();
  updateCurrentPeriodTime();
}

function positionLifeTimelineAtToday() {
  const currentPeriod = document.querySelector(".current-period-day");

  if (!lifeTimeline || !currentPeriod) {
    return;
  }

  lifeTimeline.parentElement.scrollTop +=
    currentPeriod.getBoundingClientRect().top -
    lifeTimeline.parentElement.getBoundingClientRect().top;
}

function calibrateDayMetadata() {
  document.querySelectorAll(".day").forEach((day) => {
    const offset = Number(day.dataset.dayOffset || 0);
    const date = getDateOffset(new Date(), offset);
    const daylightBar = day.querySelector(".daylight-bar");
    const temperatureBar = day.querySelector(".temperature-bar");
    const weatherBar = day.querySelector(".weather-bar");

    if (daylightBar) {
      const events = getSunTimes(date, BRISBANE.latitude, BRISBANE.longitude);
      daylightBar.style.background = buildDaylightGradient(events);
    }

    if (temperatureBar) {
      temperatureBar.style.background = buildTemperatureGradient();
    }

    if (weatherBar) {
      weatherBar.style.background = buildWeatherGradient();
    }
  });
}

function updateMetadataVisibility() {
  document.querySelectorAll(".day-metadata").forEach((metadata) => {
    let hasVisibleMetadata = false;
    let visibleMetadataCount = 0;
    const day = metadata.closest(".day");

    metadataToggles.forEach((toggle) => {
      const bar = metadata.querySelector(
        metadataBars[toggle.dataset.metadataToggle]
      );

      if (bar) {
        bar.hidden = !toggle.checked;
        hasVisibleMetadata = hasVisibleMetadata || toggle.checked;
        visibleMetadataCount += toggle.checked ? 1 : 0;
      }
    });

    metadata.classList.toggle("has-metadata", hasVisibleMetadata);

    if (day) {
      const metadataWidth = visibleMetadataCount * 3 + (hasVisibleMetadata ? 1 : 0);
      day.style.setProperty("--metadata-header-offset", `${metadataWidth + 2}px`);
    }
  });
}

function positionTimelineAtCurrentTime() {
  positionNowMarkerAt("top");
}

function positionNowMarkerAt(anchor) {
  const nowMarker = document.querySelector(".now-marker");

  if (!timeline || !nowMarker) {
    return;
  }

  const timelineTop = timeline.getBoundingClientRect().top;
  const markerTop = nowMarker.getBoundingClientRect().top;
  const targetTop =
    anchor === "bottom" ? timeline.clientHeight * 0.7 : timeline.clientHeight * 0.3;

  timeline.scrollTop += markerTop - timelineTop - targetTop;
}

function smoothlyPositionNowMarker(anchor) {
  const nowMarker = document.querySelector(".now-marker");

  if (!timeline || !nowMarker) {
    return;
  }

  const timelineTop = timeline.getBoundingClientRect().top;
  const markerTop = nowMarker.getBoundingClientRect().top;
  const targetTop =
    anchor === "bottom" ? timeline.clientHeight * 0.7 : timeline.clientHeight * 0.3;

  timeline.scrollTo({
    top: timeline.scrollTop + markerTop - timelineTop - targetTop,
    behavior: "smooth",
  });
}

function updateNowJumpButton() {
  const nowMarker = document.querySelector(".now-marker");

  if (!timeline || !nowJumpButton || !nowMarker) {
    return;
  }

  const timelineRect = timeline.getBoundingClientRect();
  const markerRect = nowMarker.getBoundingClientRect();
  const isAbove = markerRect.top < timelineRect.top;
  const isBelow = markerRect.top > timelineRect.bottom;

  nowJumpButton.hidden = false;
  nowJumpButton.classList.toggle("is-visible", isAbove || isBelow);
  nowJumpButton.classList.toggle("is-above", isAbove);
  nowJumpButton.classList.toggle("is-below", isBelow);
  nowJumpButton.dataset.nowDirection = isBelow ? "below" : "above";
  nowJumpButton.setAttribute(
    "aria-label",
    isBelow ? "Jump down to now" : "Jump up to now"
  );
}

function toggleMetadataMenu() {
  if (!metadataMenu || !menuButton) {
    return;
  }

  const isOpen = !metadataMenu.hidden;
  metadataMenu.hidden = isOpen;
  menuButton.setAttribute("aria-expanded", String(!isOpen));
}

if (menuButton) {
  menuButton.addEventListener("click", (event) => {
    event.stopPropagation();
    toggleMetadataMenu();
  });
}

if (metadataMenu) {
  metadataMenu.addEventListener("click", (event) => {
    event.stopPropagation();
  });
}

metadataToggles.forEach((toggle) => {
  toggle.addEventListener("change", updateMetadataVisibility);
});

if (exportStateButton) {
  exportStateButton.addEventListener("click", exportOrganiserState);
}

if (importTriggerButton) {
  importTriggerButton.addEventListener("click", openImportConfirmation);
}

if (importCancelButton) {
  importCancelButton.addEventListener("click", closeImportConfirmation);
}

if (importProceedButton) {
  importProceedButton.addEventListener("click", () => {
    closeImportConfirmation();
    if (metadataMenu && menuButton) {
      metadataMenu.hidden = true;
      menuButton.setAttribute("aria-expanded", "false");
    }
    importStateInput?.click();
  });
}

if (importStateInput) {
  importStateInput.addEventListener("change", () => {
    const file = importStateInput.files?.[0];

    if (file) {
      importOrganiserState(file);
    }

    importStateInput.value = "";
  });
}

if (nowJumpButton) {
  nowJumpButton.addEventListener("click", () => {
    const anchor =
      nowJumpButton.dataset.nowDirection === "below" ? "bottom" : "top";
    smoothlyPositionNowMarker(anchor);
  });
}

if (timeline) {
  timeline.addEventListener("scroll", updateNowJumpButton);

  timeline.addEventListener("dragover", (event) => {
    const dayHours = event.target.closest(".day-hours");

    if (!dayHours || !draggedTaskBlock.length) {
      return;
    }

    event.preventDefault();
    const startMinute = getCalendarPositionFromEvent(event, dayHours);
    showCalendarPreview(dayHours, startMinute);
  });

  timeline.addEventListener("dragleave", (event) => {
    if (!timeline.contains(event.relatedTarget)) {
      hideCalendarPreview();
    }
  });

  timeline.addEventListener("drop", (event) => {
    const dayHours = event.target.closest(".day-hours");
    const day = event.target.closest(".day");

    if (!dayHours || !day || !draggedTaskBlock.length) {
      return;
    }

    event.preventDefault();
    const task = draggedTaskBlock[0];
    const startMinute = getCalendarPositionFromEvent(event, dayHours);
    syncStateFromDom();
    linkTaskToHour(task.dataset.taskId, {
      date: day.dataset.date,
      startMinute,
      endMinute: startMinute + 30,
    });
    hideCalendarPreview();
  });

  timeline.addEventListener("dragstart", (event) => {
    const block = event.target.closest(".calendar-block");

    if (!block) {
      return;
    }

    draggedCalendarLinkId = block.dataset.linkId;
    event.dataTransfer.effectAllowed = "copyMove";
    event.dataTransfer.setData("text/plain", draggedCalendarLinkId);
  });

  timeline.addEventListener("mousedown", (event) => {
    const block = event.target.closest(".calendar-block");

    if (!block) {
      selectedCalendarLinkId = null;
      renderCalendarLinks();
      return;
    }

    const link = organiserState.hourlyLinks.find((item) => item.id === block.dataset.linkId);
    const dayHours = block.closest(".day-hours");
    const handle = event.target.closest(".calendar-resize-handle");

    if (!link || !dayHours) {
      return;
    }

    event.preventDefault();
    selectedCalendarLinkId = link.id;
    calendarDrag = {
      linkId: link.id,
      mode: handle?.classList.contains("top")
        ? "resize-top"
        : handle?.classList.contains("bottom")
          ? "resize-bottom"
          : "move",
      date: block.closest(".day").dataset.date,
      startMinute: link.startMinute,
      endMinute: link.endMinute,
      pointerStartMinute: getCalendarPositionFromEvent(event, dayHours),
    };
    renderCalendarLinks();
  });
}

document.addEventListener("mousemove", (event) => {
  if (!calendarDrag) {
    return;
  }

  const dayHours = event.target.closest(".day-hours") || document.querySelector(
    `.day[data-date="${calendarDrag.date}"] .day-hours`
  );
  const day = event.target.closest(".day") || document.querySelector(
    `.day[data-date="${calendarDrag.date}"]`
  );

  if (!dayHours || !day) {
    return;
  }

  const link = organiserState.hourlyLinks.find((item) => item.id === calendarDrag.linkId);
  const currentMinute = getCalendarPositionFromEvent(event, dayHours);
  const delta = currentMinute - calendarDrag.pointerStartMinute;
  const duration = calendarDrag.endMinute - calendarDrag.startMinute;

  if (!link) {
    return;
  }

  if (calendarDrag.mode === "move") {
    const startMinute = clampMinutes(calendarDrag.startMinute + delta);
    link.startMinute = Math.min(startMinute, 24 * 60 - duration);
    link.endMinute = link.startMinute + duration;
    link.date = day.dataset.date;
  }

  if (calendarDrag.mode === "resize-top") {
    link.startMinute = Math.min(
      snapMinutes(calendarDrag.startMinute + delta),
      link.endMinute - 15
    );
  }

  if (calendarDrag.mode === "resize-bottom") {
    link.endMinute = Math.max(
      snapMinutes(calendarDrag.endMinute + delta),
      link.startMinute + 15
    );
  }

  renderCalendarLinks();
});

document.addEventListener("mouseup", () => {
  if (calendarDrag) {
    calendarDrag = null;
    scheduleStateSave();
  }
});

document.addEventListener("keydown", (event) => {
  if (event.target.closest?.(".task-title, .task-description")) {
    return;
  }

  if ((event.key === "Delete" || event.key === "Backspace") && selectedCalendarLinkId) {
    event.preventDefault();
    deleteSelectedCalendarLink();
  }

  if (event.ctrlKey && event.key.toLowerCase() === "z" && lastDeletedCalendarLink) {
    event.preventDefault();
    undoDeletedCalendarLink();
  }
});

if (lifeTimeline) {
  lifeTimeline.addEventListener("click", (event) => {
    const heading = event.target.closest(".period-heading");

    if (heading) {
      togglePeriodSection(heading.closest(".period-section"));
      return;
    }

    const link = event.target.closest(".task-title a, .task-description a");
    if (link) {
      event.preventDefault();
      window.open(link.href, "_blank", "noopener");
      return;
    }

    const checkbox = event.target.closest(".task-checkbox");
    if (checkbox) {
      const task = checkbox.closest(".task-item");
      task.classList.toggle("is-complete");
      syncTaskState(task);
      if (task.classList.contains("is-complete")) {
        moveTaskToTierBottom(task);
      } else {
        moveTaskNearActiveTier(task);
      }
      syncStateFromDom();
      return;
    }

    const groupToggle = event.target.closest(".task-group-toggle");
    if (groupToggle) {
      const task = groupToggle.closest(".task-item");
      task.classList.toggle("is-group-collapsed");
      updateGroupVisibility(task);
      syncStateFromDom();
      return;
    }

    const moveToday = event.target.closest(".task-move-today");
    if (moveToday) {
      const task = moveToday.closest(".task-item");
      const todayList = getTodayTaskList();
      if (todayList) {
        getTaskBlock(task).forEach((item) => todayList.append(item));
        syncStateFromDom();
      }
      return;
    }

    const list = event.target.closest(".task-list");
    if (list && !event.target.closest(".task-item")) {
      createTaskInList(list);
    }
  });

  lifeTimeline.addEventListener("keydown", (event) => {
    const heading = event.target.closest(".period-heading");

    if (heading && (event.key === "Enter" || event.key === " ")) {
      event.preventDefault();
      togglePeriodSection(heading.closest(".period-section"));
      return;
    }

    const title = event.target.closest(".task-title");
    const description = event.target.closest(".task-description");
    const task = event.target.closest(".task-item");

    if (!task || (!title && !description)) {
      return;
    }

    if (event.key === "Tab") {
      event.preventDefault();
      linkifyTask(task);
      moveTaskDepth(task, event.shiftKey ? -1 : 1);
      return;
    }

    if (title && event.key === "Enter") {
      event.preventDefault();
      if (title.textContent.length === 0) {
      if (getTaskDepth(task) > 0) {
          setTaskDepth(task, getTaskDepth(task) - 1);
          focusEditable(title, true);
          syncStateFromDom();
        } else {
          insertTaskAfterBlock(task);
        }
        return;
      }

      if (event.shiftKey) {
        openDescriptionFromTitle(task);
        return;
      }

      if (task.classList.contains("is-group")) {
        const childTask = createTaskItem({
          depth: getTaskDepth(task) + 1,
        });
        childTask.classList.remove("is-draft-empty");
        task.after(childTask);
        task.classList.remove("is-group-collapsed");
        updateGroupVisibility(task);
        focusEditable(childTask.querySelector(".task-title"), true);
        syncStateFromDom();
        return;
      }

      splitTaskAtCaret(task, event.shiftKey);
      return;
    }

    if (description && event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      linkifyTask(task);
      splitTaskAtCaret(task, false);
      return;
    }

    if (description && event.key === "Backspace" && description.textContent.length === 0) {
      event.preventDefault();
      task.classList.remove("is-editing-description");
      description.style.display = "";
      focusEditable(task.querySelector(".task-title"));
      return;
    }

    if (title && event.key === "Backspace" && title.textContent.length === 0) {
      event.preventDefault();
      if (task.dataset.emptyBackspaceArmed === "true") {
        removeEmptyTask(task);
      } else {
        task.dataset.emptyBackspaceArmed = "true";
      }
      return;
    }

  });

  lifeTimeline.addEventListener("input", (event) => {
    const task = event.target.closest(".task-item");

    if (!task) {
      return;
    }

    task.dataset.emptyBackspaceArmed = "false";
    if (event.target.matches(".task-title, .task-description")) {
      flattenEditableLinks(event.target);
    }
    if (getTaskTitle(task).length > 0) {
      task.classList.remove("is-draft-empty");
    }
    syncTaskType(task);
    syncStateFromDom();
  });

  lifeTimeline.addEventListener("mousedown", (event) => {
    const link = event.target.closest(".task-title a, .task-description a");

    if (link) {
      event.preventDefault();
      window.open(link.href, "_blank", "noopener");
    }
  });

  lifeTimeline.addEventListener("focusin", (event) => {
    const editable = event.target.closest(".task-title, .task-description");

    if (editable) {
      flattenEditableLinks(editable);
    }
  });

  lifeTimeline.addEventListener("focusout", (event) => {
    const task = event.target.closest(".task-item");
    const editable = event.target.closest(".task-title, .task-description");

    if (editable) {
      linkifyEditable(editable);
      syncStateFromDom();
    }

    if (task && !task.contains(document.activeElement)) {
      task.classList.remove("is-editing-description");
    }
  });

  lifeTimeline.addEventListener("paste", (event) => {
    const editable = event.target.closest(".task-title, .task-description");

    if (editable) {
      requestAnimationFrame(() => {
        linkifyEditable(editable);
        syncStateFromDom();
      });
    }
  });

  lifeTimeline.addEventListener("dragstart", (event) => {
    const task = event.target.closest(".task-item");

    if (!task) {
      return;
    }

    draggedTaskBlock = getTaskBlock(task);
    draggedTaskBlock.forEach((item) => item.classList.add("is-dragging"));
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", task.dataset.taskId);
  });

  lifeTimeline.addEventListener("dragover", (event) => {
    const targetTask = event.target.closest(".task-item");
    const targetList = event.target.closest(".task-list");

    if ((!draggedTaskBlock.length && !draggedCalendarLinkId) || (!targetTask && !targetList)) {
      return;
    }

    event.preventDefault();
    if (currentDropTarget) {
      currentDropTarget.classList.remove("is-drop-before", "is-drop-after");
    }

    currentDropTarget = targetTask;
    if (targetTask) {
      const rect = targetTask.getBoundingClientRect();
      currentDropPosition =
        event.clientY < rect.top + rect.height / 2 ? "before" : "after";
      targetTask.classList.add(
        currentDropPosition === "before" ? "is-drop-before" : "is-drop-after"
      );
    }
  });

  lifeTimeline.addEventListener("drop", (event) => {
    const targetTask = event.target.closest(".task-item");
    const targetList = event.target.closest(".task-list");

    if ((!draggedTaskBlock.length && !draggedCalendarLinkId) || (!targetTask && !targetList)) {
      return;
    }

    event.preventDefault();

    if (draggedCalendarLinkId) {
      const list = targetTask?.closest(".task-list") || targetList;
      const restoredTask = restoreCalendarLinkAsTask(draggedCalendarLinkId, list);

      if (restoredTask && targetTask) {
        list.insertBefore(
          restoredTask,
          currentDropPosition === "before" ? targetTask : targetTask.nextElementSibling
        );
        syncStateFromDom();
      }

      draggedCalendarLinkId = null;
      return;
    }

    if (targetTask && draggedTaskBlock.includes(targetTask)) {
      return;
    }

    const parent = targetTask?.parentElement || targetList;
    const reference =
      currentDropPosition === "before" ? targetTask : targetTask?.nextElementSibling;
    draggedTaskBlock.forEach((item) => parent.insertBefore(item, reference || null));
    syncStateFromDom();
  });

  lifeTimeline.addEventListener("dragend", () => {
    draggedTaskBlock.forEach((item) => item.classList.remove("is-dragging"));
    draggedTaskBlock = [];
    draggedCalendarLinkId = null;
    if (currentDropTarget) {
      currentDropTarget.classList.remove("is-drop-before", "is-drop-after");
      currentDropTarget = null;
    }
  });
}

document.addEventListener("click", () => {
  if (metadataMenu && menuButton && !metadataMenu.hidden) {
    metadataMenu.hidden = true;
    menuButton.setAttribute("aria-expanded", "false");
  }
});

renderLifeTimeline();
restoreSavedOrganiserState(savedOrganiserState);
renderDays();
syncStateFromDom();
updateDayHeaderHeightVariable();
calibrateDayMetadata();
updateMetadataVisibility();
updateNow();
requestAnimationFrame(() => {
  positionLifeTimelineAtToday();
  updateDayHeaderHeightVariable();
  positionTimelineAtCurrentTime();
  updateNowJumpButton();
  requestAnimationFrame(() => {
    positionLifeTimelineAtToday();
    positionTimelineAtCurrentTime();
  });
});
window.addEventListener("load", () => {
  positionLifeTimelineAtToday();
  updateDayHeaderHeightVariable();
  positionTimelineAtCurrentTime();
  updateNowJumpButton();
  setTimeout(() => {
    positionLifeTimelineAtToday();
    updateDayHeaderHeightVariable();
    positionTimelineAtCurrentTime();
    updateNowJumpButton();
  }, 0);
});
window.addEventListener("resize", updateDayHeaderHeightVariable);
setInterval(updateNowPosition, 10000);
setInterval(updateNowLabel, 1000);
setInterval(updateCurrentPeriodTime, 1000);
setInterval(updateNowJumpButton, 1000);
setInterval(calibrateDayMetadata, 1000 * 60 * 60);

window.organiserStore = {
  state: organiserState,
  sync: syncStateFromDom,
  save() {
    syncStateFromDom();
    localStorage.setItem(STORAGE_KEY, JSON.stringify(organiserState));
  },
  load: loadSavedState,
  resetSavedState() {
    localStorage.removeItem(STORAGE_KEY);
  },
  getTask(taskId) {
    syncStateFromDom();
    return organiserState.tasks[String(taskId)] || null;
  },
  getPeriod(periodId) {
    return organiserState.periodById[periodId] || null;
  },
  linkTaskToHour,
  unlinkTaskFromHour,
};

window.organiserState = organiserState;
