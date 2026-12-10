const timeline = document.querySelector("#timeline");
const lifeTimeline = document.querySelector("#life-timeline");
const leftColumn = lifeTimeline?.parentElement || null;
const stickyStack = document.querySelector("[data-sticky-stack]");
const stickyToggles = document.querySelectorAll("[data-sticky-toggle]");
const menuButton = document.querySelector(".menu-button");
const metadataMenu = document.querySelector(".metadata-menu");
const metadataToggles = document.querySelectorAll("[data-metadata-toggle]");
const nowJumpButton = document.querySelector("#timeline .now-jump-button");
const todayJumpButton = document.querySelector("[data-today-jump]");
const exportStateButton = document.querySelector("[data-export-state]");
const importTriggerButton = document.querySelector("[data-import-trigger]");
const importStateInput = document.querySelector("[data-import-state]");
const importConfirmation = document.querySelector("[data-import-confirmation]");
const importCancelButton = document.querySelector("[data-import-cancel]");
const importProceedButton = document.querySelector("[data-import-proceed]");
const STORAGE_KEY = "organiser-state-v1";
let nextTaskId = 1;
let nextHourlyLinkId = 1;
let draggedTaskBlock = [];
let draggedCalendarLinkId = null;
let currentDropTarget = null;
let currentDropPosition = "after";
let selectedCalendarLinkId = null;
let calendarDrag = null;
let calendarCreate = null;
let calendarPreview = null;
let lastDeletedCalendarLink = null;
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
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    organiserState.periods = Object.keys(organiserState.periodById);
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

function parseDateKey(dateKey) {
  const [year, month, day] = dateKey.split("-").map(Number);

  return new Date(year, month - 1, day);
}

// Calendar-day counter that ignores DST/timezone so day arithmetic is exact.
function getDayNumber(date) {
  return Math.round(
    Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / dayMs
  );
}

function dateFromDayNumber(dayNumber) {
  const utc = new Date(dayNumber * dayMs);

  return new Date(utc.getUTCFullYear(), utc.getUTCMonth(), utc.getUTCDate());
}

// Weeks start on Monday; day number 4 (5 Jan 1970) was a Monday.
function getWeekIndex(date) {
  return Math.floor((getDayNumber(date) - 4) / 7);
}

function getWeekStart(weekIndex) {
  return dateFromDayNumber(weekIndex * 7 + 4);
}

function getQuarter(date) {
  return Math.floor(date.getMonth() / 3) + 1;
}

function getPeriodId(type, date) {
  switch (type) {
    case "year":
      return `year-${date.getFullYear()}`;
    case "quarter":
      return `quarter-${date.getFullYear()}-Q${getQuarter(date)}`;
    case "month":
      return `month-${getDateKey(date).slice(0, 7)}`;
    case "week":
      return `week-${getDateKey(getWeekStart(getWeekIndex(date)))}`;
    default:
      return `day-${getDateKey(date)}`;
  }
}

function describePeriod(periodId) {
  const separator = periodId.indexOf("-");
  const type = periodId.slice(0, separator);
  const value = periodId.slice(separator + 1);

  if (type === "year") {
    return { id: periodId, type, label: value, date: null, anchorKey: `${value}-01-01` };
  }

  if (type === "quarter") {
    const [year, quarter] = value.split("-");
    const month = String((Number(quarter.slice(1)) - 1) * 3 + 1).padStart(2, "0");
    return {
      id: periodId,
      type,
      label: `${quarter} ${year}`,
      date: null,
      anchorKey: `${year}-${month}-01`,
    };
  }

  if (type === "month") {
    const [year, month] = value.split("-").map(Number);
    return {
      id: periodId,
      type,
      label: `${monthNames[month - 1]} ${year}`,
      date: null,
      anchorKey: `${value}-01`,
    };
  }

  if (type === "week") {
    const start = parseDateKey(value);
    return {
      id: periodId,
      type,
      label: formatWeekHeading(start, getDateOffset(start, 6)),
      date: null,
      anchorKey: value,
    };
  }

  if (type === "day") {
    const date = parseDateKey(value);
    return {
      id: periodId,
      type,
      label: formatShortDay(date),
      date: date.toISOString(),
      dateKey: value,
      anchorKey: value,
    };
  }

  return null;
}

// Year/quarter/month headings sit directly above the day that starts them.
function getWeekPeriodIds(weekIndex) {
  const start = getWeekStart(weekIndex);
  const ids = [getPeriodId("week", start)];

  for (let offset = 0; offset < 7; offset += 1) {
    const date = getDateOffset(start, offset);

    if (date.getDate() === 1) {
      if (date.getMonth() === 0) {
        ids.push(getPeriodId("year", date));
      }
      if (date.getMonth() % 3 === 0) {
        ids.push(getPeriodId("quarter", date));
      }
      ids.push(getPeriodId("month", date));
    }
    ids.push(getPeriodId("day", date));
  }

  return ids;
}

function ensurePeriodRecord(periodId) {
  if (!organiserState.periodById[periodId]) {
    const descriptor = describePeriod(periodId);

    organiserState.periodById[periodId] = {
      id: periodId,
      label: descriptor?.label || periodId,
      type: descriptor?.type || "unknown",
      date: descriptor?.date || null,
      collapsed: false,
      taskIds: [],
    };
  }

  return organiserState.periodById[periodId];
}

function parseLegacyPeriodId(period, position, order, periodById) {
  const label = String(period.label || "");

  if (period.type === "day" && period.date) {
    return getPeriodId("day", new Date(period.date));
  }

  if (period.type === "week") {
    const firstDay = order
      .slice(position + 1)
      .map((id) => periodById[id])
      .find((item) => item?.type === "day" && item.date);
    return firstDay ? getPeriodId("week", new Date(firstDay.date)) : null;
  }

  if (period.type === "month") {
    const [monthName, year] = label.split(" ");
    const month = monthNames.indexOf(monthName);
    return month >= 0 && year ? getPeriodId("month", new Date(Number(year), month, 1)) : null;
  }

  if (period.type === "quarter") {
    const match = label.match(/^Q([1-4]) (\d{4})$/);
    return match ? `quarter-${match[2]}-Q${match[1]}` : null;
  }

  if (period.type === "year" && /^\d{4}$/.test(label)) {
    return `year-${label}`;
  }

  return null;
}

// Older saves used sequential "period-N" ids tied to a fixed July 2026 layout.
function migrateLegacyState(state) {
  const legacyIds = Object.keys(state.periodById || {}).filter((id) =>
    /^period-\d+$/.test(id)
  );

  if (legacyIds.length === 0) {
    return state;
  }

  const order = Array.isArray(state.periods) ? state.periods : legacyIds;
  const idMap = {};
  const periodById = {};

  order.forEach((legacyId, position) => {
    const period = state.periodById[legacyId];
    const newId = period && parseLegacyPeriodId(period, position, order, state.periodById);

    if (newId) {
      idMap[legacyId] = newId;
    }
  });

  Object.entries(state.periodById).forEach(([periodId, period]) => {
    const newId = idMap[periodId] || periodId;
    const existing = periodById[newId];

    if (existing) {
      existing.taskIds.push(...(period.taskIds || []));
      existing.collapsed = existing.collapsed || Boolean(period.collapsed);
      return;
    }

    const descriptor = describePeriod(newId);
    periodById[newId] = {
      ...period,
      id: newId,
      label: descriptor?.label || period.label,
      taskIds: [...(period.taskIds || [])],
    };
  });

  const tasks = {};
  Object.entries(state.tasks || {}).forEach(([taskId, task]) => {
    tasks[taskId] = { ...task, periodId: idMap[task.periodId] || task.periodId };
  });

  return { ...state, periods: Object.keys(periodById), periodById, tasks };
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

function createDay(dayNumber) {
  const date = dateFromDayNumber(dayNumber);
  const day = document.createElement("div");
  const header = document.createElement("div");
  const body = document.createElement("div");
  const metadata = document.createElement("div");
  const hours = document.createElement("div");
  const blockLayer = document.createElement("div");

  day.className = "day";
  day.dataset.date = getDateKey(date);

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

  body.append(metadata, hours);
  day.append(header, body);

  applyTimelineDayStatus(day, getDateKey(new Date()));
  applyDayMetadata(day);
  applyMetadataVisibility(day);
  organiserState.hourlyLinks.forEach((link) => {
    if (link.date === day.dataset.date) {
      blockLayer.append(createCalendarBlock(link));
    }
  });

  return day;
}

function applyTimelineDayStatus(day, todayKey) {
  const isToday = day.dataset.date === todayKey;

  day.classList.toggle("current-day", isToday);
  if (isToday) {
    day.id = "current-day";
  } else if (day.id === "current-day") {
    day.removeAttribute("id");
  }
}

function applyDayPeriodStatus(section, todayKey) {
  const dateKey = section.dataset.dateKey;
  const heading = section.querySelector(".period-heading");

  if (!dateKey || !heading) {
    return;
  }

  const isToday = dateKey === todayKey;
  const existing = heading.querySelectorAll(
    ".period-current-marker, .period-current-time"
  );

  section.classList.toggle("is-past-day", dateKey < todayKey);
  section.classList.toggle("current-period-day", isToday);

  if (isToday && existing.length === 0) {
    const marker = document.createElement("span");
    const time = document.createElement("span");
    const now = new Date();

    marker.className = "period-current-marker";
    marker.textContent = "\u2022";
    time.className = "period-current-time";
    time.innerHTML = formatClassicTime(now, now.getSeconds() % 2 === 0);
    heading.append(marker, time);
  } else if (!isToday) {
    existing.forEach((element) => element.remove());
  }
}

function createPeriodHeading(label, isExpanded = true) {
  const heading = document.createElement("div");
  const title = document.createElement("span");

  heading.className = "period-heading";
  heading.setAttribute("role", "button");
  heading.setAttribute("tabindex", "0");
  heading.setAttribute("aria-expanded", String(isExpanded));
  title.className = "period-title";
  title.textContent = label;
  heading.append(title);

  return heading;
}

function createPeriodBody(label, taskIds) {
  const body = document.createElement("div");
  const taskList = document.createElement("div");

  body.className = "period-body";
  taskList.className = "task-list";
  taskList.setAttribute("aria-label", `${label} tasks`);
  body.append(taskList);
  populateTaskList(taskList, taskIds);

  return body;
}

function createBodyPlaceholder(height) {
  const placeholder = document.createElement("div");

  placeholder.className = "period-body-placeholder";
  placeholder.style.height = `${height}px`;

  return placeholder;
}

function createPeriodSection(periodId, todayKey) {
  const descriptor = describePeriod(periodId);
  const record = organiserState.periodById[periodId];
  const section = document.createElement("section");
  const isCollapsed = Boolean(record?.collapsed);

  section.className = `period-section period-${descriptor.type}`;
  section.dataset.periodId = periodId;
  section.dataset.periodType = descriptor.type;
  section.dataset.anchorDate = descriptor.anchorKey;
  if (descriptor.dateKey) {
    section.dataset.date = descriptor.date;
    section.dataset.dateKey = descriptor.dateKey;
  }
  section.classList.toggle("is-collapsed", isCollapsed);
  section.append(createPeriodHeading(descriptor.label, !isCollapsed));
  applyDayPeriodStatus(section, todayKey);

  // While a sticky heading is expanded it owns the period's task list.
  const stickyBody = getStickyHostBody(periodId);
  if (stickyBody) {
    section.classList.add("is-body-borrowed");
    section.append(createBodyPlaceholder(isCollapsed ? 0 : stickyBody.offsetHeight));
  } else {
    section.append(createPeriodBody(descriptor.label, record?.taskIds || []));
  }

  return section;
}

function getLinksByTaskId() {
  const linksByTaskId = new Map();

  organiserState.hourlyLinks.forEach((link) => {
    if (!linksByTaskId.has(link.taskId)) {
      linksByTaskId.set(link.taskId, []);
    }
    linksByTaskId.get(link.taskId).push(link);
  });

  return linksByTaskId;
}

// Builds task elements from state while detached, so nothing is written back.
function populateTaskList(list, taskIds) {
  const groups = [];
  const linksByTaskId = taskIds.length > 0 ? getLinksByTaskId() : null;

  taskIds.forEach((taskId) => {
    const savedTask = organiserState.tasks[taskId];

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
    syncTaskType(task);
    linkifyTask(task);
    appendScheduleLabels(task, linksByTaskId.get(String(taskId)) || []);
    list.append(task);

    if (task.classList.contains("is-group")) {
      groups.push(task);
    }
  });

  groups.forEach(updateGroupVisibility);
}

function createWeekChunk(weekIndex) {
  const chunk = document.createElement("div");
  const todayKey = getDateKey(new Date());

  chunk.className = "week-chunk";
  chunk.dataset.weekIndex = String(weekIndex);
  getWeekPeriodIds(weekIndex).forEach((periodId) => {
    chunk.append(createPeriodSection(periodId, todayKey));
  });

  return chunk;
}

// Stuck headings expand in place; headings in the list collapse their section.
function togglePeriodHeading(heading) {
  const stickyEntry = heading.closest(".sticky-entry");

  if (stickyEntry) {
    toggleStickyPeriod(stickyEntry.dataset.periodId);
  } else {
    togglePeriodSection(heading.closest(".period-section"));
  }
}

function togglePeriodSection(section) {
  const heading = section.querySelector(".period-heading");
  const isCollapsed = section.classList.toggle("is-collapsed");

  if (heading) {
    heading.setAttribute("aria-expanded", String(!isCollapsed));
  }

  syncPeriodSection(section);
  scheduleStateSave();
  scheduleStickyUpdate();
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
  if (!task?.dataset?.taskId || !task.isConnected) {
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

function syncPeriodSection(section, seenTaskIds = null) {
  const periodId = section.dataset.periodId;
  const taskIds = [];
  const stack = [];
  const isCollapsed = section.classList.contains("is-collapsed");

  section.querySelectorAll(".task-item").forEach((task) => {
    const taskId = task.dataset.taskId;
    const depth = getTaskDepth(task);

    taskIds.push(taskId);
    seenTaskIds?.add(taskId);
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

  // Only periods with content are persisted; empty ones are regenerated on demand.
  if (taskIds.length > 0 || isCollapsed) {
    const period = ensurePeriodRecord(periodId);
    period.collapsed = isCollapsed;
    period.taskIds = taskIds;
  } else {
    delete organiserState.periodById[periodId];
  }
}

// Mounted periods are reconciled from the DOM; unmounted periods keep their stored state.
function syncStateFromDom() {
  const seenTaskIds = new Set();
  const mountedPeriodIds = new Set();

  leftColumn?.querySelectorAll(".period-section:not(.is-body-borrowed)").forEach((section) => {
    mountedPeriodIds.add(section.dataset.periodId);
    syncPeriodSection(section, seenTaskIds);
  });

  Object.entries(organiserState.tasks).forEach(([taskId, task]) => {
    if (!seenTaskIds.has(taskId) && mountedPeriodIds.has(task.periodId)) {
      delete organiserState.tasks[taskId];
    }
  });

  organiserState.periods = Object.keys(organiserState.periodById);
  renderCalendarLinks();
  scheduleStateSave();
  scheduleStickyUpdate();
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
  return leftColumn?.querySelector(".current-period-day .task-list") || null;
}

// Works whether or not the day's task group is currently mounted.
function addUntitledTaskToDay(dateKey) {
  const periodId = `day-${dateKey}`;
  const list = leftColumn?.querySelector(
    `.period-section[data-period-id="${periodId}"] .task-list`
  );

  if (list) {
    const task = createTaskItem({ title: "Untitled" });
    list.append(task);
    syncStateFromDom();
    return task.dataset.taskId;
  }

  const taskId = String(nextTaskId);
  nextTaskId += 1;
  organiserState.tasks[taskId] = {
    id: taskId,
    periodId,
    title: "Untitled",
    description: "",
    depth: 0,
    complete: false,
    isGroup: false,
    groupCollapsed: false,
    hiddenByGroup: false,
    childIds: [],
    parentId: null,
  };
  ensurePeriodRecord(periodId).taskIds.push(taskId);
  scheduleStateSave();
  return taskId;
}

function moveTaskBlockToToday(task) {
  const block = getTaskBlock(task);
  const todayList = getTodayTaskList();

  if (todayList) {
    block.forEach((item) => todayList.append(item));
    syncStateFromDom();
    return;
  }

  syncStateFromDom();
  const todayPeriod = ensurePeriodRecord(getPeriodId("day", new Date()));
  block.forEach((item) => {
    const taskState = organiserState.tasks[item.dataset.taskId];

    item.remove();
    if (taskState) {
      taskState.periodId = todayPeriod.id;
      todayPeriod.taskIds.push(taskState.id);
    }
  });
  syncStateFromDom();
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
  return `Scheduled ${minutesToClassicTime(link.startMinute)} ${formatShortDay(
    parseDateKey(link.date)
  )}`;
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

function appendScheduleLabels(task, links) {
  const main = task.querySelector(".task-main");
  const description = main?.querySelector(".task-description");

  if (!main) {
    return;
  }

  links.forEach((link) => {
    const label = document.createElement("div");
    label.className = "task-schedule";
    label.textContent = formatScheduledText(link);
    main.insertBefore(label, description);
  });
}

function renderTaskScheduleLabels() {
  if (!lifeTimeline) {
    return;
  }

  const linksByTaskId = getLinksByTaskId();

  leftColumn.querySelectorAll(".task-schedule").forEach((label) => label.remove());
  leftColumn.querySelectorAll(".task-item").forEach((task) => {
    const links = linksByTaskId.get(task.dataset.taskId);

    if (links) {
      appendScheduleLabels(task, links);
    }
  });
}

function createCalendarBlock(link) {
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

  return block;
}

function renderCalendarBlocks() {
  if (!timeline) {
    return;
  }

  const layers = new Map();

  timeline.querySelectorAll(".calendar-block").forEach((block) => block.remove());
  timeline.querySelectorAll(".day").forEach((day) => {
    layers.set(day.dataset.date, day.querySelector(".calendar-block-layer"));
  });

  organiserState.hourlyLinks.forEach((link) => {
    layers.get(link.date)?.append(createCalendarBlock(link));
  });
}

function renderCalendarLinks() {
  renderCalendarBlocks();
  renderTaskScheduleLabels();
}

function applySavedState(savedState) {
  if (!savedState) {
    return;
  }

  const state = migrateLegacyState(savedState);

  organiserState.periodById = state.periodById || {};
  organiserState.tasks = state.tasks || {};
  organiserState.hourlyLinks = Array.isArray(state.hourlyLinks)
    ? state.hourlyLinks
    : [];
  organiserState.periods = Object.keys(organiserState.periodById);

  const maxTaskId = Math.max(
    0,
    ...Object.keys(organiserState.tasks)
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
}

// Keeps a contiguous window of index-addressed items mounted around the viewport,
// growing/shrinking at either edge and compensating scrollTop so nothing jumps.
class InfiniteScroller {
  constructor({
    scrollElement,
    contentElement,
    createItem,
    destroyItem = () => {},
    canRemove = () => true,
    afterMount = () => {},
    overscanScreens = 2,
    keepScreens = 4,
    minItems = 3,
  }) {
    Object.assign(this, {
      scrollElement,
      contentElement,
      createItem,
      destroyItem,
      canRemove,
      afterMount,
      overscanScreens,
      keepScreens,
      minItems,
    });
    this.items = [];
    this.frame = 0;
    this.suspendEdgeShiftUntil = 0;
    scrollElement.addEventListener("scroll", () => this.scheduleUpdate(), {
      passive: true,
    });
    window.addEventListener("resize", () => this.scheduleUpdate());
  }

  get firstIndex() {
    return this.items[0]?.index;
  }

  get lastIndex() {
    return this.items[this.items.length - 1]?.index;
  }

  getElement(index) {
    return this.items.find((item) => item.index === index)?.element || null;
  }

  scheduleUpdate() {
    if (!this.frame) {
      this.frame = requestAnimationFrame(() => {
        this.frame = 0;
        this.update();
      });
    }
  }

  // Avoids scrollTop compensation (which cancels smooth scrolling) for a while.
  suspendEdgeShift(ms) {
    this.suspendEdgeShiftUntil = performance.now() + ms;
    setTimeout(() => this.scheduleUpdate(), ms + 20);
  }

  appendItem(index) {
    const item = { index, element: this.createItem(index) };
    this.contentElement.append(item.element);
    this.items.push(item);
    return item;
  }

  prependItem(index) {
    const item = { index, element: this.createItem(index) };
    this.contentElement.insertBefore(item.element, this.items[0]?.element || null);
    this.items.unshift(item);
    return item;
  }

  removeItem(item) {
    this.destroyItem(item);
    item.element.remove();
  }

  resetAround(index, before = 1, after = 1) {
    this.items.forEach((item) => this.removeItem(item));
    this.items = [];
    for (let current = index - before; current <= index + after; current += 1) {
      this.appendItem(current);
    }
    this.afterMount(this.items.slice());
  }

  update() {
    const scroller = this.scrollElement;
    const viewport = scroller.clientHeight;

    if (!viewport || this.items.length === 0) {
      return;
    }

    const overscan = viewport * this.overscanScreens;
    const keep = viewport * this.keepScreens;
    const allowEdgeShift = performance.now() >= this.suspendEdgeShiftUntil;
    const added = [];
    let guard = 0;

    while (
      scroller.scrollHeight - scroller.scrollTop - viewport < overscan &&
      guard < 50
    ) {
      added.push(this.appendItem(this.lastIndex + 1));
      guard += 1;
    }

    guard = 0;
    while (allowEdgeShift && scroller.scrollTop < overscan && guard < 50) {
      const heightBefore = scroller.scrollHeight;
      added.push(this.prependItem(this.firstIndex - 1));
      scroller.scrollTop += scroller.scrollHeight - heightBefore;
      guard += 1;
    }

    const containerTop = scroller.getBoundingClientRect().top;

    while (allowEdgeShift && this.items.length > this.minItems) {
      const first = this.items[0];
      const bottom = first.element.getBoundingClientRect().bottom - containerTop;

      if (bottom >= -keep || !this.canRemove(first)) {
        break;
      }

      const heightBefore = scroller.scrollHeight;
      this.items.shift();
      this.removeItem(first);
      scroller.scrollTop -= heightBefore - scroller.scrollHeight;
    }

    while (this.items.length > this.minItems) {
      const last = this.items[this.items.length - 1];
      const top = last.element.getBoundingClientRect().top - containerTop;

      if (top <= viewport + keep || !this.canRemove(last)) {
        break;
      }

      this.items.pop();
      this.removeItem(last);
    }

    if (added.length > 0) {
      this.afterMount(added);
    }
  }
}

const nowMarker = document.createElement("div");
const nowLabel = document.createElement("span");
nowMarker.className = "now-marker";
nowMarker.setAttribute("aria-live", "polite");
nowLabel.className = "now-label";
nowMarker.append(nowLabel);

function getMountedNowMarker() {
  return nowMarker.isConnected ? nowMarker : null;
}

function placeNowMarker() {
  const hours = timeline?.querySelector(
    `.day[data-date="${getDateKey(new Date())}"] .day-hours`
  );

  if (!hours) {
    nowMarker.remove();
  } else if (nowMarker.parentElement !== hours) {
    hours.append(nowMarker);
  }
}

function elementContainsDraggedContent(element) {
  if (draggedTaskBlock.some((task) => element.contains(task))) {
    return true;
  }

  if (calendarCreate && element.dataset.date === calendarCreate.date) {
    return true;
  }

  const activeLinkId = calendarDrag?.linkId || draggedCalendarLinkId;
  if (!activeLinkId) {
    return false;
  }

  const link = organiserState.hourlyLinks.find((item) => item.id === activeLinkId);
  const date = element.dataset.date;
  return Boolean(date) && (date === link?.date || date === calendarDrag?.date);
}

const leftScroller = lifeTimeline
  ? new InfiniteScroller({
      scrollElement: lifeTimeline.parentElement,
      contentElement: lifeTimeline,
      createItem: createWeekChunk,
      destroyItem(item) {
        item.element
          .querySelectorAll(".period-section:not(.is-body-borrowed)")
          .forEach((section) => syncPeriodSection(section));
        scheduleStateSave();
      },
      canRemove(item) {
        return (
          !item.element.contains(document.activeElement) &&
          !elementContainsDraggedContent(item.element)
        );
      },
      minItems: 2,
      afterMount() {
        updateTodayJumpButton();
        scheduleStickyUpdate();
      },
    })
  : null;

const rightScroller = timeline
  ? new InfiniteScroller({
      scrollElement: timeline,
      contentElement: timeline,
      createItem: createDay,
      canRemove(item) {
        return !elementContainsDraggedContent(item.element);
      },
      afterMount() {
        placeNowMarker();
        updateNowJumpButton();
      },
    })
  : null;

const STICKY_STORAGE_KEY = "organiser-sticky-groups";
const periodTypeOrder = ["year", "quarter", "month", "week", "day"];
const expandedStickyPeriods = new Set();
let stickyFrame = 0;

function loadStickyPreferences() {
  try {
    const saved = JSON.parse(localStorage.getItem(STICKY_STORAGE_KEY));

    if (Array.isArray(saved)) {
      stickyToggles.forEach((toggle) => {
        toggle.checked = saved.includes(toggle.dataset.stickyToggle);
      });
    }
  } catch {
    // Keep the defaults from the markup.
  }
}

function getStickyTypes() {
  const enabled = new Set(
    Array.from(stickyToggles)
      .filter((toggle) => toggle.checked)
      .map((toggle) => toggle.dataset.stickyToggle)
  );

  return periodTypeOrder.filter((type) => enabled.has(type));
}

// Weeks span every heading type (month headings sit mid-week); other types only
// apply to sections at their own level or finer.
function stickyTypeAppliesTo(type, sectionType) {
  return (
    type === "week" ||
    periodTypeOrder.indexOf(sectionType) >= periodTypeOrder.indexOf(type)
  );
}

function getStickyEntry(periodId) {
  return stickyStack?.querySelector(`.sticky-entry[data-period-id="${periodId}"]`) || null;
}

function getStickyHostBody(periodId) {
  return getStickyEntry(periodId)?.querySelector(".sticky-host .period-body") || null;
}

function getInFlowSection(periodId) {
  return lifeTimeline?.querySelector(`.period-section[data-period-id="${periodId}"]`) || null;
}

function createStickyEntry(periodId) {
  const descriptor = describePeriod(periodId);
  const entry = document.createElement("div");

  entry.className = `sticky-entry sticky-${descriptor.type}`;
  entry.dataset.periodId = periodId;
  entry.dataset.periodType = descriptor.type;
  if (descriptor.dateKey) {
    entry.dataset.dateKey = descriptor.dateKey;
  }
  entry.append(createPeriodHeading(descriptor.label, false));
  applyDayPeriodStatus(entry, currentDateKey);

  return entry;
}

// Keeps the first visible section in place while the layout above it changes.
function preserveLeftScroll(mutate, excludePeriodId = null) {
  const viewTop = leftColumn.getBoundingClientRect().top;
  const anchor = Array.from(lifeTimeline.querySelectorAll(".period-section")).find(
    (section) =>
      section.dataset.periodId !== excludePeriodId &&
      section.getBoundingClientRect().top >= viewTop
  );
  const before = anchor?.getBoundingClientRect().top;

  mutate();
  if (anchor) {
    leftColumn.scrollTop += anchor.getBoundingClientRect().top - before;
  }
}

// Moves the period's task list into the sticky entry, leaving a same-height
// placeholder so nothing in the scrolled view moves.
function expandStickyPeriod(periodId) {
  const entry = getStickyEntry(periodId);

  if (!entry || expandedStickyPeriods.has(periodId)) {
    return;
  }

  const descriptor = describePeriod(periodId);
  const host = document.createElement("section");
  const source = getInFlowSection(periodId);
  const sourceBody = source?.querySelector(".period-body");

  host.className = `period-section period-${descriptor.type} sticky-host`;
  host.dataset.periodId = periodId;
  if (descriptor.dateKey) {
    host.classList.toggle("is-past-day", descriptor.dateKey < currentDateKey);
  }

  if (sourceBody) {
    sourceBody.replaceWith(createBodyPlaceholder(sourceBody.offsetHeight));
    source.classList.add("is-body-borrowed");
    host.append(sourceBody);
  } else {
    host.append(
      createPeriodBody(
        descriptor.label,
        organiserState.periodById[periodId]?.taskIds || []
      )
    );
  }

  entry.append(host);
  entry.classList.add("is-expanded");
  entry.querySelector(".period-heading").setAttribute("aria-expanded", "true");
  expandedStickyPeriods.add(periodId);
}

function collapseStickyPeriod(periodId) {
  const entry = getStickyEntry(periodId);
  const host = entry?.querySelector(".sticky-host");
  const body = host?.querySelector(".period-body");
  const source = getInFlowSection(periodId);

  expandedStickyPeriods.delete(periodId);
  entry?.classList.remove("is-expanded");
  entry?.querySelector(".period-heading")?.setAttribute("aria-expanded", "false");

  if (!host || !body) {
    host?.remove();
    return;
  }

  if (source?.classList.contains("is-body-borrowed")) {
    const isUnderStack = source
      .querySelector(".period-heading")
      .classList.contains("is-under-sticky");

    preserveLeftScroll(() => {
      source.querySelector(".period-body-placeholder")?.replaceWith(body);
      source.classList.remove("is-body-borrowed");
    }, isUnderStack ? periodId : null);
  } else {
    syncPeriodSection(host);
    scheduleStateSave();
  }

  host.remove();
}

function toggleStickyPeriod(periodId) {
  if (expandedStickyPeriods.has(periodId)) {
    collapseStickyPeriod(periodId);
  } else {
    expandStickyPeriod(periodId);
  }
  updateStickyStack();
  syncStateFromDom();
}

function scheduleStickyUpdate() {
  if (!stickyFrame) {
    stickyFrame = requestAnimationFrame(() => {
      stickyFrame = 0;
      updateStickyStack();
    });
  }
}

// Works out which heading of each sticky type has reached its slot, stacking
// coarser types above finer ones, then renders them as overlay entries.
function updateStickyStack(allowRelease = true) {
  if (!stickyStack || !leftColumn || !lifeTimeline) {
    return;
  }

  const types = getStickyTypes();
  const viewTop = leftColumn.getBoundingClientRect().top;
  const sections = Array.from(lifeTimeline.querySelectorAll(".period-section")).map(
    (section) => {
      const rect = section.getBoundingClientRect();
      return { section, top: rect.top - viewTop, bottom: rect.bottom - viewTop };
    }
  );
  const headingHeight =
    sections[0]?.section.querySelector(".period-heading").offsetHeight || 42;
  const stack = [];
  const lines = {};
  let line = 0;

  types.forEach((type) => {
    lines[type] = line;

    const hit = sections.find((item) => item.top <= line && item.bottom > line);
    if (!hit || !stickyTypeAppliesTo(type, hit.section.dataset.periodType)) {
      return;
    }

    const periodId = getPeriodId(type, parseDateKey(hit.section.dataset.anchorDate));
    const entry = getStickyEntry(periodId);
    stack.push(periodId);
    line += entry ? entry.offsetHeight : headingHeight;
  });

  const released = Array.from(expandedStickyPeriods).filter((id) => !stack.includes(id));
  if (released.length > 0 && allowRelease) {
    released.forEach(collapseStickyPeriod);
    syncStateFromDom();
    updateStickyStack(false);
    return;
  }

  stack.forEach((periodId, index) => {
    const entry = getStickyEntry(periodId) || createStickyEntry(periodId);

    if (stickyStack.children[index] !== entry) {
      stickyStack.insertBefore(entry, stickyStack.children[index] || null);
    }
  });
  while (stickyStack.children.length > stack.length) {
    stickyStack.lastElementChild.remove();
  }

  sections.forEach(({ section, top }) => {
    const type = section.dataset.periodType;
    section
      .querySelector(".period-heading")
      .classList.toggle("is-under-sticky", type in lines && top <= lines[type]);
  });
}

function getStickyOffsetAbove(type) {
  const typeIndex = periodTypeOrder.indexOf(type);

  return Array.from(stickyStack?.children || [])
    .filter((entry) => periodTypeOrder.indexOf(entry.dataset.periodType) < typeIndex)
    .reduce((total, entry) => total + entry.offsetHeight, 0);
}

function updateNowPosition() {
  nowMarker.style.top = `${getDayProgress(new Date())}%`;
}

function updateNowLabel() {
  const now = new Date();
  nowLabel.innerHTML = formatClassicTime(now, now.getSeconds() % 2 === 0);
}

function updateCurrentPeriodTime() {
  const now = new Date();

  leftColumn?.querySelectorAll(".period-current-time").forEach((time) => {
    time.innerHTML = formatClassicTime(now, now.getSeconds() % 2 === 0);
  });
}

let currentDateKey = getDateKey(new Date());

// Moves "today" styling, markers and the now line across midnight.
function refreshToday() {
  const todayKey = getDateKey(new Date());

  if (todayKey === currentDateKey) {
    return;
  }

  currentDateKey = todayKey;
  lifeTimeline
    ?.querySelectorAll(".period-day")
    .forEach((section) => applyDayPeriodStatus(section, todayKey));
  stickyStack?.querySelectorAll(".sticky-entry").forEach((entry) => {
    applyDayPeriodStatus(entry, todayKey);
    entry
      .querySelector(".sticky-host")
      ?.classList.toggle("is-past-day", Boolean(entry.dataset.dateKey) && entry.dataset.dateKey < todayKey);
  });
  timeline
    ?.querySelectorAll(".day")
    .forEach((day) => applyTimelineDayStatus(day, todayKey));
  placeNowMarker();
}

function updateNow() {
  refreshToday();
  updateNowPosition();
  updateNowLabel();
  updateCurrentPeriodTime();
}

function getTodaySectionScrollTop(section) {
  const scroller = lifeTimeline.parentElement;

  return (
    scroller.scrollTop +
    section.getBoundingClientRect().top -
    scroller.getBoundingClientRect().top -
    getStickyOffsetAbove("day")
  );
}

function positionLifeTimelineAtToday() {
  if (!lifeTimeline || !leftScroller) {
    return;
  }

  let currentPeriod = lifeTimeline.querySelector(".current-period-day");

  if (!currentPeriod) {
    leftScroller.resetAround(getWeekIndex(new Date()));
    currentPeriod = lifeTimeline.querySelector(".current-period-day");
  }

  if (!currentPeriod) {
    return;
  }

  // Second pass: the first scroll can change which coarser headings are stuck.
  lifeTimeline.parentElement.scrollTop = getTodaySectionScrollTop(currentPeriod);
  updateStickyStack();
  lifeTimeline.parentElement.scrollTop = getTodaySectionScrollTop(currentPeriod);
  updateStickyStack();
  leftScroller.update();
}

function smoothlyPositionLifeTimelineAtToday() {
  const currentPeriod = lifeTimeline?.querySelector(".current-period-day");

  if (!currentPeriod) {
    positionLifeTimelineAtToday();
    updateTodayJumpButton();
    return;
  }

  leftScroller.suspendEdgeShift(900);
  lifeTimeline.parentElement.scrollTo({
    top: getTodaySectionScrollTop(currentPeriod),
    behavior: "smooth",
  });
}

function updateTodayJumpButton() {
  if (!lifeTimeline || !todayJumpButton || !leftScroller) {
    return;
  }

  const currentPeriod = lifeTimeline.querySelector(".current-period-day");
  let isAbove;
  let isBelow;

  if (currentPeriod) {
    const viewRect = lifeTimeline.parentElement.getBoundingClientRect();
    const sectionRect = currentPeriod.getBoundingClientRect();
    isAbove = sectionRect.bottom < viewRect.top;
    isBelow = sectionRect.top > viewRect.bottom;
  } else {
    isAbove = getWeekIndex(new Date()) < leftScroller.firstIndex;
    isBelow = !isAbove;
  }

  applyJumpButtonState(todayJumpButton, isAbove, isBelow, "today");
}

function applyDayMetadata(day) {
  const date = parseDateKey(day.dataset.date);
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
}

function calibrateDayMetadata() {
  timeline?.querySelectorAll(".day").forEach(applyDayMetadata);
}

function applyMetadataVisibility(day) {
  const metadata = day.querySelector(".day-metadata");
  let hasVisibleMetadata = false;
  let visibleMetadataCount = 0;

  if (!metadata) {
    return;
  }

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

  const metadataWidth = visibleMetadataCount * 3 + (hasVisibleMetadata ? 1 : 0);
  day.style.setProperty("--metadata-header-offset", `${metadataWidth + 2}px`);
}

function updateMetadataVisibility() {
  timeline?.querySelectorAll(".day").forEach(applyMetadataVisibility);
}

function positionTimelineAtCurrentTime() {
  positionNowMarkerAt("top");
}

function getNowMarkerScrollTop(anchor) {
  const timelineTop = timeline.getBoundingClientRect().top;
  const markerTop = nowMarker.getBoundingClientRect().top;
  const targetTop =
    anchor === "bottom" ? timeline.clientHeight * 0.7 : timeline.clientHeight * 0.3;

  return timeline.scrollTop + markerTop - timelineTop - targetTop;
}

function positionNowMarkerAt(anchor) {
  if (!timeline || !rightScroller) {
    return;
  }

  if (!getMountedNowMarker()) {
    rightScroller.resetAround(getDayNumber(new Date()));
  }

  if (!getMountedNowMarker()) {
    return;
  }

  timeline.scrollTop = getNowMarkerScrollTop(anchor);
  rightScroller.update();
}

function smoothlyPositionNowMarker(anchor) {
  if (!timeline || !rightScroller) {
    return;
  }

  if (!getMountedNowMarker()) {
    positionNowMarkerAt(anchor);
    updateNowJumpButton();
    return;
  }

  rightScroller.suspendEdgeShift(900);
  timeline.scrollTo({
    top: getNowMarkerScrollTop(anchor),
    behavior: "smooth",
  });
}

function updateNowJumpButton() {
  if (!timeline || !nowJumpButton || !rightScroller) {
    return;
  }

  let isAbove;
  let isBelow;

  if (getMountedNowMarker()) {
    const timelineRect = timeline.getBoundingClientRect();
    const markerRect = nowMarker.getBoundingClientRect();
    isAbove = markerRect.top < timelineRect.top;
    isBelow = markerRect.top > timelineRect.bottom;
  } else {
    isAbove = getDayNumber(new Date()) < rightScroller.firstIndex;
    isBelow = !isAbove;
  }

  applyJumpButtonState(nowJumpButton, isAbove, isBelow, "now");
}

function applyJumpButtonState(button, isAbove, isBelow, target) {
  button.hidden = false;
  button.classList.toggle("is-visible", isAbove || isBelow);
  button.classList.toggle("is-above", isAbove);
  button.classList.toggle("is-below", isBelow);
  button.dataset.nowDirection = isBelow ? "below" : "above";
  button.setAttribute(
    "aria-label",
    isBelow ? `Jump down to ${target}` : `Jump up to ${target}`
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

if (todayJumpButton) {
  todayJumpButton.addEventListener("click", smoothlyPositionLifeTimelineAtToday);
  lifeTimeline?.parentElement.addEventListener("scroll", updateTodayJumpButton, {
    passive: true,
  });
}

if (leftColumn) {
  leftColumn.addEventListener("scroll", scheduleStickyUpdate, { passive: true });
  window.addEventListener("resize", scheduleStickyUpdate);
}

stickyToggles.forEach((toggle) => {
  toggle.addEventListener("change", () => {
    localStorage.setItem(STICKY_STORAGE_KEY, JSON.stringify(getStickyTypes()));
    updateStickyStack();
  });
});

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

      const dayHours = event.target.closest(".day-hours");
      if (dayHours && event.button === 0) {
        event.preventDefault();
        const anchorMinute = getCalendarPositionFromEvent(event, dayHours);
        calendarCreate = {
          date: dayHours.closest(".day").dataset.date,
          anchorMinute,
          startMinute: anchorMinute,
          endMinute: anchorMinute,
        };
      }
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
  if (calendarCreate) {
    const dayHours = timeline?.querySelector(
      `.day[data-date="${calendarCreate.date}"] .day-hours`
    );

    if (dayHours) {
      const currentMinute = getCalendarPositionFromEvent(event, dayHours);
      calendarCreate.startMinute = Math.min(calendarCreate.anchorMinute, currentMinute);
      calendarCreate.endMinute = Math.max(calendarCreate.anchorMinute, currentMinute);
      if (calendarCreate.endMinute > calendarCreate.startMinute) {
        showCalendarPreview(
          dayHours,
          calendarCreate.startMinute,
          calendarCreate.endMinute - calendarCreate.startMinute
        );
      } else {
        hideCalendarPreview();
      }
    }
    return;
  }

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
  if (calendarCreate) {
    const { date, startMinute, endMinute } = calendarCreate;

    calendarCreate = null;
    hideCalendarPreview();
    if (endMinute > startMinute) {
      const taskId = addUntitledTaskToDay(date);
      selectedCalendarLinkId = linkTaskToHour(taskId, { date, startMinute, endMinute }).id;
      renderCalendarLinks();
    }
  }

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

if (leftColumn) {
  leftColumn.addEventListener("click", (event) => {
    const heading = event.target.closest(".period-heading");

    if (heading) {
      togglePeriodHeading(heading);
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
      moveTaskBlockToToday(task);
      return;
    }

    const list = event.target.closest(".task-list");
    if (list && !event.target.closest(".task-item")) {
      createTaskInList(list);
    }
  });

  leftColumn.addEventListener("keydown", (event) => {
    const heading = event.target.closest(".period-heading");

    if (heading && (event.key === "Enter" || event.key === " ")) {
      event.preventDefault();
      togglePeriodHeading(heading);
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

  leftColumn.addEventListener("input", (event) => {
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

  leftColumn.addEventListener("mousedown", (event) => {
    const link = event.target.closest(".task-title a, .task-description a");

    if (link) {
      event.preventDefault();
      window.open(link.href, "_blank", "noopener");
    }
  });

  leftColumn.addEventListener("focusin", (event) => {
    const editable = event.target.closest(".task-title, .task-description");

    if (editable) {
      flattenEditableLinks(editable);
    }
  });

  leftColumn.addEventListener("focusout", (event) => {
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

  leftColumn.addEventListener("paste", (event) => {
    const editable = event.target.closest(".task-title, .task-description");

    if (editable) {
      requestAnimationFrame(() => {
        linkifyEditable(editable);
        syncStateFromDom();
      });
    }
  });

  leftColumn.addEventListener("dragstart", (event) => {
    const task = event.target.closest(".task-item");

    if (!task) {
      return;
    }

    draggedTaskBlock = getTaskBlock(task);
    draggedTaskBlock.forEach((item) => item.classList.add("is-dragging"));
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", task.dataset.taskId);
  });

  leftColumn.addEventListener("dragover", (event) => {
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

  leftColumn.addEventListener("drop", (event) => {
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

  leftColumn.addEventListener("dragend", () => {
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

applySavedState(savedOrganiserState);
loadStickyPreferences();
leftScroller?.resetAround(getWeekIndex(new Date()));
rightScroller?.resetAround(getDayNumber(new Date()));
syncStateFromDom();
updateNow();
requestAnimationFrame(() => {
  positionLifeTimelineAtToday();
  positionTimelineAtCurrentTime();
  updateNowJumpButton();
  updateTodayJumpButton();
  requestAnimationFrame(() => {
    positionLifeTimelineAtToday();
    positionTimelineAtCurrentTime();
  });
});
window.addEventListener("load", () => {
  positionLifeTimelineAtToday();
  positionTimelineAtCurrentTime();
  updateNowJumpButton();
  updateTodayJumpButton();
  setTimeout(() => {
    positionLifeTimelineAtToday();
    positionTimelineAtCurrentTime();
    updateNowJumpButton();
    updateTodayJumpButton();
  }, 0);
});
setInterval(updateNowPosition, 10000);
setInterval(updateNowLabel, 1000);
setInterval(refreshToday, 1000);
setInterval(updateCurrentPeriodTime, 1000);
setInterval(updateNowJumpButton, 1000);
setInterval(updateTodayJumpButton, 1000);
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
