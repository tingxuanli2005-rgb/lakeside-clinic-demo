"use strict";

const doctors = ["Dr. Patel", "Dr. Chen", "Dr. Morrison"];
const storageKey = "lakeside-appointment-desk-v1";
const openingHour = 9;
const closingHour = 17;
const slotMinutes = 30;

const form = document.getElementById("appointment-form");
const fields = {
  patientName: document.getElementById("patient-name"),
  birthDate: document.getElementById("birth-date"),
  patientId: document.getElementById("patient-id"),
  contactNumber: document.getElementById("contact-number"),
  email: document.getElementById("email-address"),
  doctor: document.getElementById("doctor"),
  date: document.getElementById("appointment-date"),
  time: document.getElementById("appointment-time"),
  reason: document.getElementById("reason"),
  allergies: document.getElementById("allergies"),
  notes: document.getElementById("notes")
};

const status = document.getElementById("intake-status");
const confirmation = document.getElementById("confirmation-script");
const lookup = document.getElementById("patient-lookup");
const schedule = document.getElementById("schedule");
const scheduleContent = document.getElementById("schedule-content");
const filterDoctor = document.getElementById("filter-doctor");
const filterDate = document.getElementById("filter-date");
const sortOrder = document.getElementById("sort-order");
const appointmentsTable = document.getElementById("appointment-rows");

// Constructor and data management

function Appointment(id, details) {
  this.id = id;
  this.patientName = details.patientName;
  this.birthDate = details.birthDate;
  this.patientId = details.patientId;
  this.contactNumber = details.contactNumber;
  this.email = details.email;
  this.doctor = details.doctor;
  this.date = details.date;
  this.time = details.time;
  this.reason = details.reason;
  this.allergies = details.allergies;
  this.notes = details.notes;
}

let appointments = [];
let highestId = 0;
let storageReady = false;

function loadAppointments() {
  try {
    const stored = localStorage.getItem(storageKey);
    if (stored !== null) {
      const saved = JSON.parse(stored);
      if (!Array.isArray(saved.appointments) || !Number.isSafeInteger(saved.highestId) || saved.highestId < 0) {
        throw new Error("Unexpected appointment data format.");
      }
      appointments = saved.appointments;
      highestId = saved.highestId;
    }
    storageReady = true;
  } catch (error) {
    storageReady = false;
    status.textContent = "Saved appointments could not be loaded. Browser storage is unavailable or the saved data could not be read.";
    console.error("Could not load appointments:", error);
  }
}

function storeAppointments(updatedAppointments, updatedHighestId) {
  if (!storageReady) {
    alert("Appointment storage is unavailable. Refresh the page before making changes.");
    return false;
  }

  try {
    // Save records and the ID counter together so deletion never resets the counter.
    localStorage.setItem(storageKey, JSON.stringify({
      appointments: updatedAppointments,
      highestId: updatedHighestId
    }));
    appointments = updatedAppointments;
    highestId = updatedHighestId;
    return true;
  } catch (error) {
    console.error("Could not update appointments:", error);
    alert("Appointment changes could not be saved. Check that browser storage is available and try again.");
    return false;
  }
}

// Formatting and validation

function localDate() {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return now.getFullYear() + "-" + month + "-" + day;
}

function readableDate(date) {
  return new Date(date + "T12:00:00").toLocaleDateString("en-CA", {
    weekday: "short", month: "short", day: "numeric", year: "numeric"
  });
}

function readableTime(time) {
  const [hour, minute] = time.split(":").map(Number);
  return (hour % 12 || 12) + ":" + String(minute).padStart(2, "0") + (hour < 12 ? " AM" : " PM");
}

function readIntake() {
  return Object.fromEntries(
    Object.entries(fields).map(([name, field]) => [name, field.value.trim()])
  );
}

function fieldError(field, message) {
  alert(message);
  field.focus();
  return false;
}

function validateIntake(details) {
  fields.date.min = localDate();
  if (details.patientName.length < 2) {
    return fieldError(fields.patientName, "Patient name is required (minimum 2 characters)");
  }
  if (!fields.birthDate.reportValidity()) return false;
  if (!/^\d{6}$/.test(details.patientId)) {
    return fieldError(fields.patientId, "Patient ID must be 6 digits (for example 123456)");
  }
  if (!/^\d{10,}$/.test(details.contactNumber)) {
    return fieldError(fields.contactNumber, "Contact number must be 10 or more digits (for example 6135551234)");
  }
  if (!details.email.includes("@")) {
    return fieldError(fields.email, "Please enter a valid email (for example john@example.com)");
  }
  if (!doctors.includes(details.doctor)) {
    return fieldError(fields.doctor, "Please select a doctor");
  }
  if (!fields.date.reportValidity() || !fields.time.reportValidity()) return false;
  if (!details.reason) {
    return fieldError(fields.reason, "Please provide a reason for visit");
  }
  if (!details.allergies) {
    return fieldError(fields.allergies, "Allergies field is required. List allergies or enter 'None known'");
  }
  if (details.notes.length > 200) {
    return fieldError(fields.notes, "Special notes must be 200 characters or fewer.");
  }
  return true;
}

// Conflict detection and doctor schedule

function sameSlot(existing, details) {
  return existing.doctor === details.doctor &&
    existing.date === details.date &&
    existing.time === details.time;
}

function findDuplicate(details) {
  return appointments.find(existing => existing.patientId === details.patientId && sameSlot(existing, details));
}

function findConflict(details) {
  return appointments.find(existing => sameSlot(existing, details));
}

function clinicSlots(date) {
  const weekday = new Date(date + "T12:00:00").getDay();
  if (weekday === 0 || weekday === 6 || date < localDate()) return [];

  const slots = [];
  for (let minute = openingHour * 60; minute < closingHour * 60; minute += slotMinutes) {
    const hour = String(Math.floor(minute / 60)).padStart(2, "0");
    const withinHour = String(minute % 60).padStart(2, "0");
    slots.push(hour + ":" + withinHour);
  }
  return slots;
}

function bookedTimes(doctor, date) {
  return new Set(
    appointments.filter(record => record.doctor === doctor && record.date === date)
      .map(record => record.time)
  );
}

function minutesFromMidnight(time) {
  const [hour, minute] = time.split(":").map(Number);
  return hour * 60 + minute;
}

function nearbyOpenTimes(details) {
  const occupied = bookedTimes(details.doctor, details.date);
  const requested = minutesFromMidnight(details.time);
  return clinicSlots(details.date)
    .filter(time => !occupied.has(time))
    .sort((first, second) =>
      Math.abs(minutesFromMidnight(first) - requested) - Math.abs(minutesFromMidnight(second) - requested)
    )
    .slice(0, 3);
}

function renderSchedule() {
  scheduleContent.replaceChildren();
  const doctor = fields.doctor.value;
  const date = fields.date.value;
  if (!doctor || !date) {
    scheduleContent.textContent = "Select a doctor and a date to view the schedule.";
    return;
  }

  const occupied = bookedTimes(doctor, date);
  const standardSlots = new Set(clinicSlots(date));
  const times = [...new Set([...standardSlots, ...occupied])].sort();
  if (times.length === 0) {
    scheduleContent.textContent = "There are no quick-select slots for this date.";
    return;
  }

  const slotList = document.createElement("div");
  slotList.className = "slots";
  for (const time of times) {
    if (occupied.has(time)) {
      const label = document.createElement("span");
      label.className = "slot-booked";
      label.textContent = readableTime(time) + " · Booked";
      slotList.append(label);
      continue;
    }

    const button = document.createElement("button");
    button.type = "button";
    button.className = "secondary";
    button.textContent = readableTime(time);
    button.setAttribute("aria-label", "Use " + readableTime(time));
    if (time === fields.time.value) button.classList.add("slot-selected");
    button.addEventListener("click", () => {
      fields.time.value = time;
      formChanged();
      fields.time.focus();
    });
    slotList.append(button);
  }
  scheduleContent.append(slotList);
}

// Intake features and appointment actions

function latestPatientRecord(id) {
  // Records are appended in booking order. Dashboard sorting never changes that order.
  if (!/^\d{6}$/.test(id)) return undefined;
  return appointments.findLast(record => record.patientId === id);
}

function renderPatientLookup() {
  const patient = latestPatientRecord(fields.patientId.value.trim());
  lookup.hidden = !patient;
  document.getElementById("patient-match").textContent = patient
    ? patient.patientName + " · " + patient.contactNumber + " · " + patient.email +
      " · Allergies: " + patient.allergies + ". Confirm these details with the caller."
    : "";
}

function usePatientDetails() {
  const patient = latestPatientRecord(fields.patientId.value.trim());
  if (!patient) return;

  for (const name of ["patientName", "birthDate", "contactNumber", "email", "allergies"]) {
    fields[name].value = patient[name];
  }
  formChanged();
  status.textContent = "Returning patient details copied. Confirm them with the caller.";
  fields.contactNumber.focus();
}

function formChanged() {
  confirmation.hidden = true;
  if (storageReady) status.textContent = "";
  renderPatientLookup();
  renderSchedule();
}

function generateConfirmation() {
  const details = readIntake();
  if (!validateIntake(details)) return;
  const notes = details.notes ? " The note I have is: " + details.notes + "." : "";
  confirmation.textContent = "Let me confirm, " + details.patientName + ". I have " + details.doctor +
    " for " + readableDate(details.date) + " at " + readableTime(details.time) +
    " for " + details.reason + ". The contact number I have is " + details.contactNumber +
    " and the email is " + details.email + ". Allergies recorded: " + details.allergies +
    "." + notes + " Is that correct?";
  confirmation.hidden = false;
}

function saveAppointment(event) {
  event.preventDefault();
  const details = readIntake();
  if (!validateIntake(details)) return;

  const duplicate = findDuplicate(details);
  if (duplicate) {
    fieldError(fields.time, "Duplicate appointment: This patient already has this booking (" + duplicate.id + ").");
    return;
  }

  if (findConflict(details)) {
    const alternatives = nearbyOpenTimes(details).map(readableTime);
    const suggestion = alternatives.length > 0
      ? " Try " + alternatives.join(", ") + "."
      : " There are no open quick-select slots that day. Try a different date.";
    schedule.open = true;
    renderSchedule();
    fieldError(fields.time, "Error: " + details.doctor + " is already booked at " +
      readableTime(details.time) + " on " + details.date + "." + suggestion);
    return;
  }

  const nextId = highestId + 1;
  const id = "APT" + String(nextId).padStart(3, "0");
  const appointment = new Appointment(id, details);
  if (!storeAppointments([...appointments, appointment], nextId)) return;

  // Show the booked date so a newly saved record is visible even if the prior filter was Today.
  filterDate.value = appointment.date;
  if (filterDoctor.value && filterDoctor.value !== appointment.doctor) filterDoctor.value = "";
  renderDashboard();
  renderSchedule();
  renderPatientLookup();
  status.textContent = id + " saved. Review the details or click Clear for the next call.";
  alert("Appointment saved successfully. Ready for next call.");
}

function deleteAppointment(event) {
  event.preventDefault();
  const idInput = document.getElementById("delete-id");
  const id = idInput.value.trim().toUpperCase();
  if (!id) {
    fieldError(idInput, "Enter an Appointment ID to delete.");
    return;
  }
  if (!appointments.some(record => record.id === id)) {
    fieldError(idInput, "Appointment " + id + " not found.");
    return;
  }
  if (!storeAppointments(appointments.filter(record => record.id !== id), highestId)) return;

  idInput.value = "";
  renderDashboard();
  renderSchedule();
  renderPatientLookup();
  if (status.textContent.startsWith(id + " saved.")) status.textContent = "";
  alert("Appointment deleted.");
}

// Dashboard rendering

function compareByDate(first, second) {
  return (first.date + first.time).localeCompare(second.date + second.time);
}

function renderDashboard() {
  const date = filterDate.value;
  const doctor = filterDoctor.value;
  const visible = appointments.filter(record =>
    (!date || record.date === date) && (!doctor || record.doctor === doctor)
  );

  visible.sort(sortOrder.value === "doctor"
    ? (first, second) => first.doctor.localeCompare(second.doctor) || compareByDate(first, second)
    : compareByDate
  );

  const dateLabel = date === localDate() ? "today" : date ? "on " + readableDate(date) : "across all dates";
  const doctorLabel = doctor ? " for " + doctor : "";
  document.getElementById("appointment-count").textContent =
    "Appointments " + dateLabel + doctorLabel + ": " + visible.length;

  appointmentsTable.replaceChildren();
  for (const record of visible) {
    const row = appointmentsTable.insertRow();
    const values = [record.id, record.patientName, record.birthDate, record.patientId, record.contactNumber,
      record.doctor, record.date + " · " + readableTime(record.time), record.allergies, record.reason];
    for (const value of values) row.insertCell().textContent = value;
  }

  if (!visible.length) {
    const empty = appointmentsTable.insertRow().insertCell();
    empty.colSpan = 9;
    empty.textContent = "No appointments match the current filters.";
  }
  renderWorkload(date || localDate());
}

function renderWorkload(date) {
  const workload = document.getElementById("workload-list");
  workload.replaceChildren();
  document.getElementById("workload-caption").textContent =
    readableDate(date) + " · All doctors";

  for (const doctor of doctors) {
    const daily = appointments.filter(record => record.doctor === doctor && record.date === date);
    const morning = daily.filter(record => record.time < "12:00").length;
    const item = document.createElement("li");
    const name = document.createElement("strong");
    name.textContent = doctor;
    item.append(name, morning + " morning · " + (daily.length - morning) + " noon or later");
    workload.append(item);
  }
}

// Initial setup and event listeners

for (const doctor of doctors) {
  fields.doctor.add(new Option(doctor, doctor));
  filterDoctor.add(new Option(doctor, doctor));
}
fields.date.min = localDate();
filterDate.value = localDate();
form.noValidate = true; // Text fields use the assignment wording. Date/time fields use reportValidity().

loadAppointments();
renderDashboard();
renderSchedule();
form.addEventListener("submit", saveAppointment);
form.addEventListener("input", formChanged);
form.addEventListener("reset", () => {
  // Reset controls first, then update the displays that depend on their values.
  setTimeout(() => {
    schedule.open = false;
    formChanged();
    fields.patientName.focus();
  }, 0);
});
document.getElementById("use-patient-details").addEventListener("click", usePatientDetails);
document.getElementById("generate-script").addEventListener("click", generateConfirmation);
document.getElementById("delete-form").addEventListener("submit", deleteAppointment);
for (const control of [filterDoctor, filterDate, sortOrder]) {
  control.addEventListener("change", renderDashboard);
}
window.addEventListener("storage", event => {
  if (event.key !== storageKey && event.key !== null) return;
  if (event.newValue === null) {
    appointments = [];
    highestId = 0;
  }
  loadAppointments();
  renderDashboard();
  formChanged();
});
