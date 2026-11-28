import * as pdfjsLib from "./lib/pdf.min.js";
import * as core from "./mpr-core.js";

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL("./lib/pdf.worker.min.js", import.meta.url).href;
const $ = id => document.getElementById(id);
const el = (tag, props = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === "text") n.textContent = v; else if (k === "class") n.className = v;
    else if (k.startsWith("on")) n.addEventListener(k.slice(2), v); else if (v !== false && v != null) n.setAttribute(k, v === true ? "" : v);
  }
  for (const c of kids.flat()) if (c != null) n.append(c);
  return n;
};
const MONTHS = ["January","February","March","April","May","June","July","August","September","October","November","December"];
const state = { sky: null, edg: null, students: [], flags: [], built: null, header: null, template: null, previous: new Map() };
let downloads = null, dirty = false;
const TEACHER_KEY = "wslp-mpr-teacher";

// ---------- Step 1 ----------
{
  const now = new Date(), sel = $("month");
  for (let k = -2; k <= 1; k++) {
    const d = new Date(now.getFullYear(), now.getMonth() + k, 1), v = `${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
    sel.append(el("option", { value: v, text: v, selected: k === 0 }));
  }
  const today = new Date(now.getTime() - now.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
  $("taken").value = today; $("shared").value = today; $("evaldate").value = today;
  if (!$("planend").value) $("planend").value = "2027-06-15";
  if (!$("reason").value) $("reason").value = core.DEFAULT_REASON;
  try {   // the earlier MPR Maker and WSLP Maker saved the teacher's name under their own keys
    for (const key of [TEACHER_KEY, "mpr-teacher", "wslp-teacher"]) {
      const saved = JSON.parse(localStorage.getItem(key) || "{}");
      if (saved.name || saved.last) { if (saved.name) $("tname").value = saved.name; if (saved.last) $("tlast").value = saved.last; break; }
    }
  } catch (e) {}
  for (const id of ["tname", "tlast", "month", "taken"]) $(id).addEventListener("input", step1);
  $("month").addEventListener("input", () => { $("semester").value = String(core.semesterFor($("month").value)); });
  // Changing the WSLP revision date moves the month to match (the month is in every file name).
  $("evaldate").addEventListener("change", () => {
    const v = $("evaldate").value; if (!v) return;
    const [y, m] = v.split("-"), label = `${MONTHS[+m - 1]} ${y}`;
    if (![...sel.options].some(o => o.value === label)) sel.append(el("option", { value: label, text: label }));
    sel.value = label; $("semester").value = String(core.semesterFor(label)); step1();
  });
  $("semester").value = String(core.semesterFor($("month").value));
  $("tname").addEventListener("change", () => { for (const st of state.students) { for (const r of st.courses) if (!r.teacherEdited) r.teacher = $("tname").value.trim(); st.rerender && st.rerender(); } });
  $("reason").addEventListener("change", () => { for (const st of state.students) if (!st.reasonEdited) { st.reason = $("reason").value.trim() || core.DEFAULT_REASON; st.rerender && st.rerender(); } });
  step1();
}
function step1() {
  const last = $("tlast").value.trim();
  try { localStorage.setItem(TEACHER_KEY, JSON.stringify({ name: $("tname").value.trim(), last })); } catch (e) {}
  $("folderPreview").textContent = last
    ? `Your folder will be named "${folderName()}", with one folder per student named "Student Name ${$("month").value}" holding that student's MPR and updated WSLP.`
    : "Enter your last name to continue.";
  const ok = !!last;
  mark(1, ok); enable("s2", ok); enable("s3", ok);
  refreshBuild();
}
const monthName = () => $("month").value.split(" ")[0];
const folderName = () => `WSLP-MPR DV ${$("tlast").value.trim()} ${$("month").value}`;
const schoolYear = () => { const b = Number($("planend").value.slice(0, 4)); return b ? `${b - 1}-${String(b).slice(2)}` : ""; };
const usDate = id => { const v = $(id).value; if (!v) return ""; const [y, m, d] = v.split("-"); return `${m}/${d}/${y}`; };
const takenText = () => usDate("taken");
const isoDate = us => { const m = /^(\d\d)\/(\d\d)\/(\d{4})$/.exec(us || ""); return m ? `${m[3]}-${m[1]}-${m[2]}` : ""; };
const usFromIso = v => { if (!v) return ""; const [y, m, d] = v.split("-"); return `${m}/${d}/${y}`; };
function enable(id, on) { $(id).setAttribute("aria-disabled", on ? "false" : "true"); }
function mark(n, done) {
  const sec = $("s" + n), r = $("r" + n);
  sec.classList.toggle("done", done); r.classList.toggle("done", done);
  const firstOpen = [1, 2, 3, 4, 5].find(i => !$("s" + i).classList.contains("done"));
  for (let i = 1; i <= 5; i++) $("r" + i).classList.toggle("now", i === firstOpen);
}

// ---------- Uploads ----------
function wireDrop(dropId, pickId, fileId, handler) {
  const drop = $(dropId), input = $(fileId);
  $(pickId).addEventListener("click", () => input.click());
  input.addEventListener("change", async () => { const f = input.files[0]; if (f) await handler(f); input.value = ""; });
  drop.addEventListener("dragover", e => { e.preventDefault(); drop.classList.add("over"); });
  drop.addEventListener("dragleave", () => drop.classList.remove("over"));
  drop.addEventListener("drop", e => { e.preventDefault(); drop.classList.remove("over"); const f = e.dataTransfer.files[0]; if (f) handler(f); });
}
function status(id, msg, kind) { const s = $(id); s.textContent = msg; s.className = "status" + (kind ? " " + kind : ""); }

const notPdf = f => !/\.pdf$/i.test(f.name) && f.type !== "application/pdf";
wireDrop("dropSky", "pickSky", "fileSky", async f => {
  status("statSky", "Reading " + f.name + "…");
  try {
    if (notPdf(f)) throw new Error(f.name + " is not a PDF. Save the Skyward report as a PDF and upload that.");
    const pages = await core.readPdf(pdfjsLib, new Uint8Array(await f.arrayBuffer()));
    if (!core.looksLikeSkyward(pages)) {
      if (core.looksLikeEdgenuity(pages)) throw new Error("This looks like the Edgenuity page. Upload it in step 3, and upload the Skyward report here.");
      throw new Error("This doesn't look like a Skyward Student Information report. Check the settings in the directions above.");
    }
    const sky = core.parseSkyward(pages);
    if (!sky.length) throw new Error("No students found in this report.");
    state.sky = sky;
    const emails = sky.reduce((n, s) => n + (s.school_email ? 1 : 0) + s.family.filter(f => f.email).length, 0);
    let msg = `Found ${sky.length} students and ${emails} email addresses.`;
    if (!sky.hasAttendance) { msg += " No attendance section was found: turn on Attendance Totals with a date range (step 4 of the directions), or continue and attendance will come from Edgenuity check-ins only."; status("statSky", msg, "bad"); }
    else status("statSky", msg + " Attendance found.", "ok");
    mark(2, true); combine();
  } catch (e) { state.sky = null; mark(2, false); status("statSky", e.message, "bad"); }
});
wireDrop("dropEdg", "pickEdg", "fileEdg", async f => {
  status("statEdg", "Reading " + f.name + "…");
  try {
    if (notPdf(f)) throw new Error(f.name + " is not a PDF. Print the Edgenuity page to PDF and upload that.");
    const pages = await core.readPdf(pdfjsLib, new Uint8Array(await f.arrayBuffer()));
    if (!core.looksLikeEdgenuity(pages)) {
      if (core.looksLikeSkyward(pages)) throw new Error("This looks like the Skyward report. Upload it in step 2, and upload the Edgenuity page here.");
      throw new Error("This doesn't look like the Edgenuity Group Progress Overview. Check the directions above.");
    }
    const edg = core.parseEdgenuity(pages);
    if (!edg.length) throw new Error("No students found. Make sure Records Per Page is ALL and you clicked Search before saving.");
    state.edg = edg;
    status("statEdg", `Found ${edg.length} students and ${edg.reduce((n, s) => n + s.courses.length, 0)} courses.`, "ok");
    mark(3, true); combine();
  } catch (e) { state.edg = null; mark(3, false); status("statEdg", e.message, "bad"); }
});

// ---------- Earlier WSLPs (optional): bring back start dates and course details ----------
{
  const drop = $("dropPrev"), input = $("filePrev");
  $("pickPrev").addEventListener("click", () => input.click());
  input.addEventListener("change", async () => { await importPrevious([...input.files]); input.value = ""; });
  drop.addEventListener("dragover", e => { e.preventDefault(); drop.classList.add("over"); });
  drop.addEventListener("dragleave", () => drop.classList.remove("over"));
  drop.addEventListener("drop", e => { e.preventDefault(); drop.classList.remove("over"); importPrevious([...e.dataTransfer.files]); });
}
async function importPrevious(files) {
  status("statPrev", "Reading " + files.length + " file(s)…");
  let read = 0, skipped = 0;
  const handle = async (name, bytes) => {
    if (!/\.pdf$/i.test(name)) return;
    try { const d = await core.readPreviousWslp(pdfjsLib, bytes); if (d) { core.mergePrevious(state.previous, d); read++; } else skipped++; } catch (e) { skipped++; }
  };
  try {
    for (const f of files) {
      const bytes = new Uint8Array(await f.arrayBuffer());
      if (/\.zip$/i.test(f.name)) {
        // Works with this app's folders (one folder per student) and the older WSLP Maker's flat folder.
        const z = await JSZip.loadAsync(bytes);
        for (const entry of Object.values(z.files)) if (!entry.dir && /(^|\/)Updated [^/]*\.pdf$/i.test(entry.name)) await handle(entry.name, await entry.async("uint8array"));
      } else await handle(f.name, bytes);
    }
  } catch (e) { status("statPrev", "Couldn't read those files: " + e.message, "bad"); return; }
  let applied = 0;
  for (const st of state.students) if (core.applyPrevious(st, state.previous.get(st.name.toLowerCase()))) { applied++; st.rerender && st.rerender(); }
  const withDates = [...state.previous.values()].filter(d => d.startDate).length;
  const msg = `Read ${read} earlier WSLP(s) for ${state.previous.size} student(s); ${withDates} have start dates.` + (skipped ? ` ${skipped} file(s) were not updated WSLPs and were skipped.` : "") +
    (state.students.length ? ` Filled in ${applied} student(s) below.` : " They will be filled in when you upload this month's exports.");
  status("statPrev", msg, read ? "ok" : "bad");
}

// ---------- Step 4: review ----------
const WSLP_KEYS = ["plan", "code", "credit", "teacher", "teacherEdited", "hours", "added", "effective", "standards", "gradReq", "edited", "droppedBefore"];
function combine() {
  if (!state.sky || !state.edg) return;
  const { students, flags } = core.combine(state.edg, state.sky);
  const auto = $("autoCom").checked, prev = new Map(state.students.map(s => [s.key, s]));
  for (const s of students) {
    const old = prev.get(s.key);
    if (old) {   // re-uploading a file keeps everything typed so far
      const extra = old.courses.filter(r => r.contract); if (extra.length) { s.courses.push(...extra); core.proposeChecks(s); }
      s.include = old.include; s.reason = old.reason; s.reasonEdited = old.reasonEdited; s.removedText = old.removedText; s.startDate = old.startDate; s.imported = old.imported;
      const oc = new Map(old.courses.filter(r => !r.contract).map(r => [r.course, r]));
      for (const r of s.courses) { const o = oc.get(r.course); if (o && !r.contract) for (const k of WSLP_KEYS) r[k] = o[k]; }
    }
    if (old && old.commentSource === "edited") { s.comment = old.comment; s.commentSource = "edited"; }
    else { s.comment = auto ? core.draftComment(s) : ""; s.commentSource = auto ? "quick draft" : "not written"; }
    core.prepareWslp(s, { teacher: $("tname").value.trim(), reason: $("reason").value.trim() });
    core.applyPrevious(s, state.previous.get(s.name.toLowerCase()));
  }
  dirty = true;
  state.students = students; state.flags = flags.map(f => f.replace("no report will be made", "no MPR or WSLP will be made"));
  state.built = null; $("result").hidden = true;
  enable("s4", true); enable("s5", true); renderReview(); mark(4, true); refreshBuild();
}

function renderReview() {
  const gf = $("globalFlags"); gf.replaceChildren(...state.flags.map(f => el("li", { text: f })));
  const cards = $("cards"); cards.replaceChildren(...state.students.map(card));
}

function card(st) {
  const chips = el("span", {});
  const summary = el("summary", {}, el("span", { class: "nm", text: st.name }), chips);
  const body = el("div", { class: "body" });
  const d = el("details", { class: "card" }, summary, body);
  const warnBox = el("ul", { class: "flags" });
  const refreshChips = () => {
    const warn = st.include ? core.wslpWarnings(st) : [];
    warnBox.replaceChildren(...warn.map(w => el("li", { text: w.replace(st.name + ": ", "") }))); warnBox.hidden = !warn.length;
    const c = [el("span", { class: "chip", text: st.grade ? "Grade " + st.grade : "No grade" })];
    if (st.flags.length) c.push(el("span", { class: "chip warn", text: st.flags.length + (st.flags.length === 1 ? " flag" : " flags") }));
    c.push(el("span", { class: "chip" + (st.satisfactory ? " good" : ""), text: st.satisfactory ? "Satisfactory" : "Not satisfactory" }));
    c.push(el("span", { class: "chip", text: st.recipients.filter(r => r.send).length + " recipients" }));
    c.push(el("span", { class: "chip", text: "Comment: " + st.commentSource }));
    if (!st.include) c.push(el("span", { class: "chip", text: "MPR only (no WSLP)" }));
    else {
      const ch = core.wslpChanges(st);
      c.push(st.startDate ? el("span", { class: "chip", text: "WSLP start " + st.startDate }) : el("span", { class: "chip warn", text: "No WSLP start date" }));
      if (st.imported) c.push(el("span", { class: "chip good", text: "From WSLP of " + st.imported }));
      if (ch.added.length || ch.removed.length) c.push(el("span", { class: "chip good", text: `WSLP: ${ch.added.length} added, ${ch.removed.length} removed` }));
      if (warn.length) c.push(el("span", { class: "chip warn", text: "WSLP: " + warn.length + " to fix" }));
    }
    chips.replaceChildren(...c);
  };
  const build = () => {
    body.replaceChildren();
    if (st.flags.length) body.append(el("ul", { class: "flags" }, st.flags.map(f => el("li", { text: f }))));
    const regrade = () => {
      core.proposeChecks(st); if (st.commentSource === "quick draft") st.comment = core.draftComment(st);
      setTimeout(() => { const id = document.activeElement && document.activeElement.id; build(); refreshChips(); const n = id && document.getElementById(id); if (n) n.focus(); }, 0);
    };
    const uid = (r, f) => `${f}-${st.key}-${st.courses.indexOf(r)}`.replace(/[^\w-]/g, "_");

    // ----- Part 1: Monthly Progress Report -----
    body.append(el("h3", { class: "part", text: "Monthly Progress Report" }));
    const num = (v, lo, hi) => { if (String(v).trim() === "") return null; const x = parseFloat(v); return isNaN(x) || x < lo || x > hi ? undefined : Math.round(x * 10) / 10; };
    const contractCells = r => [
      el("td", {}, el("input", { type: "checkbox", id: uid(r, "keep"), checked: r.keep, "aria-label": "Include " + r.course + " on the MPR", onchange: e => { r.keep = e.target.checked; regrade(); } }),
        el("button", { type: "button", class: "ghost tiny", id: uid(r, "rm"), onclick: () => { st.courses.splice(st.courses.indexOf(r), 1); regrade(); } }, "Remove")),
      el("td", {}, el("input", { type: "text", class: "namein", id: uid(r, "name"), value: r.course, "aria-label": "Contract class name", onchange: e => { r.course = e.target.value.trim() || "Contract class"; regrade(); } }),
        el("div", { class: "mini", text: "Contract class" })),
      el("td", {}, el("input", { type: "number", class: "gradein", id: uid(r, "grade"), min: "0", max: "110", step: "0.1", placeholder: "Not started", value: r.actual === null ? "" : r.actual.toFixed(1), "aria-label": "Actual grade for " + r.course,
        onchange: e => { const v = num(e.target.value, 0, 110); if (v === undefined) { e.target.value = r.actual === null ? "" : r.actual.toFixed(1); return; } r.actual = v; core.applyContract(r); regrade(); } })),
      el("td", {}, el("input", { type: "checkbox", id: uid(r, "pf"), checked: r.passFail, "aria-label": "Pass/Fail at 50% for " + r.course, onchange: e => { r.passFail = e.target.checked; core.applyContract(r); regrade(); } })),
      el("td", { text: r.letter }), el("td", { class: "mini", text: "—" }),
      el("td", {}, el("input", { type: "number", class: "pctin", id: uid(r, "pct"), min: "0", max: "100", step: "1", value: String(r.percent), "aria-label": "Percent complete for " + r.course,
        onchange: e => { const v = num(e.target.value, 0, 100); if (v === undefined || v === null) { e.target.value = String(r.percent); return; } r.percent = Math.round(v); core.applyContract(r); regrade(); } })),
      el("td", {}, el("input", { type: "number", class: "pctin", id: uid(r, "goal"), min: "0", max: "100", step: "1", placeholder: "on pace", value: r.goal === null ? "" : String(Math.round(r.goal)), "aria-label": "Goal percent for " + r.course,
        onchange: e => { const v = num(e.target.value, 0, 100); if (v === undefined) { e.target.value = r.goal === null ? "" : String(Math.round(r.goal)); return; } r.goal = v; core.applyContract(r); regrade(); } })),
      el("td", { text: r.started ? (r.completeOk ? "Yes" : "No") : "No" })];
    const gradeCell = r => {
      if (!r.started) return el("td", { text: "—" });
      const inp = el("input", { type: "number", class: "gradein", id: uid(r, "grade"), min: "0", max: "110", step: "0.1", value: r.actual.toFixed(1), "aria-label": "Actual grade for " + r.course,
        onchange: e => { const v = parseFloat(e.target.value); if (isNaN(v) || v < 0 || v > 110) { e.target.value = r.actual.toFixed(1); return; } r.actual = Math.round(v * 10) / 10; core.applyGrade(r); regrade(); } });
      return el("td", {}, inp, r.actual !== r.edgActual ? el("div", { class: "mini", text: "Edgenuity: " + r.edgActual.toFixed(1) + "%" }) : null);
    };
    const rows = st.courses.map(r => r.contract ? el("tr", { class: "contract" }, ...contractCells(r)) : el("tr", {},
      el("td", {}, el("input", { type: "checkbox", id: uid(r, "keep"), checked: r.keep, "aria-label": "Include " + r.course + " on the MPR", onchange: e => { r.keep = e.target.checked; regrade(); } })),
      el("td", { text: r.course }), gradeCell(r),
      el("td", {}, r.started ? el("input", { type: "checkbox", id: uid(r, "pf"), checked: r.passFail, "aria-label": "Pass/Fail at 50% for " + r.course, onchange: e => { r.passFail = e.target.checked; core.applyGrade(r); regrade(); } }) : null),
      el("td", { text: r.letter }), el("td", { class: "mini", text: r.started ? r.overall.toFixed(1) + "%" : "—" }),
      el("td", { text: r.started ? r.percent + "%" : "0%" }), el("td", { text: r.goalLabel.replace("Goal: ", "") }),
      el("td", { text: r.started ? (r.completeOk ? "Yes" : "No") : "No" })));
    body.append(el("div", { class: "scroll" }, el("table", { class: "courses" },
      el("thead", {}, el("tr", {}, ["On MPR", "Course", "Actual grade", "P/F", "Grade", "Overall", "Complete", "Goal", "On target"].map(h => el("th", { text: h })))),
      el("tbody", {}, rows))),
      el("div", { class: "toolbar" }, el("button", { type: "button", class: "ghost", id: "addc-" + st.key.replace(/[^\w-]/g, "_"), onclick: () => {
        st.courses.push(core.contractRow()); core.prepareWslp(st, { teacher: $("tname").value.trim(), reason: $("reason").value.trim() }); regrade(); } }, "+ Add contract class")),
      el("p", { class: "mini", text: "Type in the Actual grade box to add extra credit. Tick P/F to grade a course Pass/Fail (passes at 50%). Overall is shown for comparison only and is not on the report. Contract classes are filled in by you: leave the grade blank for Not started, and leave Goal blank if the student is on pace. Unticking On MPR leaves a course off this month's report only; the WSLP below has its own On plan box." }));
    const recips = el("div", { class: "recips" }, el("label", { class: "f", text: "Email recipients for the MPR and WSLP (untick anyone who must not receive them)" }),
      st.recipients.length ? st.recipients.map(r => el("label", {}, el("input", { type: "checkbox", checked: r.send, onchange: e => { r.send = e.target.checked; refreshChips(); } }),
        el("span", { text: `${r.name} (${r.relationship}) ${r.email}` }))) : el("p", { class: "mini", text: "No email on file." }));
    const att = { absent: `Absent${st.noContact ? " with no contact" : ""}: ${core.formatDates(st.absenceDates)}`, post_checkins: "Meets attendance requirements; needs to post check-ins in Edgenuity", ok: "No attendance concerns", unknown: "Unknown (not in Skyward)" }[st.attendance];
    const checks = el("div", { class: "checks" },
      el("label", { class: "f", text: "Satisfactory monthly progress" }),
      el("p", { class: "mini", text: "Proposed by district policy: Yes when passing at least half of the courses on the report (not-started courses count as not passing)." }),
      ...[["Yes", true], ["No", false]].map(([t, v]) => el("label", {}, el("input", { type: "radio", name: "sat-" + st.key, checked: st.satisfactory === v, onchange: () => { st.satisfactory = v; refreshChips(); } }), el("span", { text: t }))),
      el("label", { class: "f", text: "Concerns" }),
      ...core.CONCERNS.map(([k, t]) => el("label", {}, el("input", { type: "checkbox", checked: st.concerns.has(k), onchange: e => { e.target.checked ? st.concerns.add(k) : st.concerns.delete(k); } }), el("span", { text: t }))),
      el("p", { class: "mini", text: "Attendance: " + att }));
    body.append(el("div", { class: "two" }, recips, checks));
    const ta = el("textarea", { id: "c-" + st.key, "aria-label": "Comment for " + st.name, placeholder: "Write your comment for " + st.name + " here, or tick Auto populate comments above.", oninput: e => { st.comment = e.target.value; st.commentSource = "edited"; refreshChips(); } });
    ta.value = st.comment;
    body.append(el("label", { class: "f", for: "c-" + st.key, text: "Additional comments" }), ta,
      el("div", { class: "toolbar" },
        el("button", { type: "button", class: "ghost", onclick: () => { st.comment = core.draftComment(st); st.commentSource = "quick draft"; ta.value = st.comment; refreshChips(); } }, "Quick draft"),
        el("button", { type: "button", class: "ghost", onclick: () => previewOne(st, "mpr") }, "Preview MPR")));

    // ----- Part 2: Updated WSLP -----
    body.append(el("h3", { class: "part", text: "Updated WSLP" }));
    body.append(el("label", { class: "autobox", for: "inc-" + st.key }, el("input", { type: "checkbox", id: "inc-" + st.key, checked: st.include, onchange: e => { st.include = e.target.checked; build(); refreshChips(); } }),
      el("span", {}, el("strong", { text: "Put an updated WSLP in " + st.name + "'s folder" }), el("br"),
        el("span", { class: "mini", text: "Untick when this student's plan isn't changing and you only want the MPR in their folder this month." }))));
    if (st.include) {
      body.append(el("div", { class: "startrow" }, el("label", { class: "f", for: "sd-" + st.key, text: "Student's WSLP start date (enrollment date, typed by you)" }),
        el("input", { type: "date", id: "sd-" + st.key, class: "datein", value: isoDate(st.startDate), onchange: e => { st.startDate = usFromIso(e.target.value); refreshChips(); } }),
        el("p", { class: "mini", text: "Rolling enrollment: type the date this student's plan started. The app never fills in or changes it; it prints on the revision record and on the district form." })));
      const field = (r, key, label, cls, type = "text", onEdit) => el("td", {}, el("input", { type, class: cls, value: r[key] ?? "", "aria-label": label + " for " + r.course, oninput: e => { r[key] = e.target.value; r.edited = true; onEdit && onEdit(); refreshChips(); } }));
      const tick = (r, key, label, after) => el("td", {}, el("input", { type: "checkbox", checked: !!r[key], "aria-label": label + " for " + r.course, onchange: e => { r[key] = e.target.checked; after ? after() : refreshChips(); } }));
      const wrows = st.courses.map(r => el("tr", { class: r.plan ? "" : "removed" },
        tick(r, "plan", "Keep on the plan", () => { r.droppedBefore = false; build(); refreshChips(); }),
        el("td", { text: r.course }),
        field(r, "code", "CEDARS code", "codein"), field(r, "credit", "Credit", "creditin"),
        field(r, "teacher", "Certificated teacher", "teacherin", "text", () => { r.teacherEdited = true; }),
        field(r, "hours", "Estimated weekly hours", "hoursin", "number"),
        tick(r, "added", "Added in this revision", () => { build(); refreshChips(); }),
        el("td", {}, r.added ? el("input", { type: "date", class: "datein", value: isoDate(r.effective), "aria-label": "Start date for " + r.course,
          onchange: e => { r.effective = usFromIso(e.target.value); refreshChips(); } }) : el("span", { class: "mini", text: "—" })),
        tick(r, "standards", "Meets Washington learning standards"), tick(r, "gradReq", "Meets district graduation requirements")));
      body.append(warnBox, el("div", { class: "scroll" }, el("table", { class: "courses wslp" },
        el("thead", {}, el("tr", {}, ["On plan", "Course", "CEDARS code", "Credit", "Certificated teacher", "Hrs/week", "Added now", "Start date", "WA standards", "Grad req."].map(h => el("th", { text: h })))),
        el("tbody", {}, wrows))),
        el("p", { class: "mini", text: "Untick On plan for a course the student is dropping: it is listed as Removed on the revision record. Tick Added now for a new course and set its start date. The first six courses fill the Semester " + $("semester").value + " list on the district form." }));
      const removed = el("textarea", { class: "short", id: "rm-" + st.key, placeholder: "Other courses removed from the plan that are no longer in Edgenuity, one per line", oninput: e => { st.removedText = e.target.value; refreshChips(); } });
      removed.value = st.removedText;
      const reason = el("textarea", { class: "short", id: "rs-" + st.key, oninput: e => { st.reason = e.target.value; st.reasonEdited = true; } });
      reason.value = st.reason;
      body.append(el("label", { class: "f", for: "rs-" + st.key, text: "Reason for this revision" }), reason,
        el("label", { class: "f", for: "rm-" + st.key, text: "Other removed courses" }), removed,
        el("div", { class: "toolbar" }, el("button", { type: "button", class: "ghost", onclick: () => previewOne(st, "wslp") }, "Preview WSLP")));
    }
  };
  st.rerender = () => { if (d.open) build(); refreshChips(); };
  d.addEventListener("toggle", () => { if (d.open && !body.childElementCount) build(); });
  refreshChips();
  return d;
}

$("autoCom").addEventListener("change", e => {
  const on = e.target.checked;
  for (const st of state.students) {
    if (on && !st.comment.trim()) { st.comment = core.draftComment(st); st.commentSource = "quick draft"; }
    else if (!on && st.commentSource === "quick draft") { st.comment = ""; st.commentSource = "not written"; }
    st.rerender && st.rerender(); const ta = $("c-" + st.key); if (ta) ta.value = st.comment;
  }
});
$("allOn").addEventListener("click", () => { for (const st of state.students) { st.include = true; st.rerender && st.rerender(); } });
$("allOff").addEventListener("click", () => { for (const st of state.students) { st.include = false; st.rerender && st.rerender(); } });

// ---------- Build ----------
function refreshBuild() { $("build").disabled = !(state.students.length && $("tlast").value.trim()); }
async function headerPng() {
  if (!state.header) state.header = new Uint8Array(await (await fetch("header.png")).arrayBuffer());
  return state.header;
}
async function templateBytes() {
  if (!state.template) state.template = new Uint8Array(await (await fetch("../../templates/WSLP_26-27_Template.pdf")).arrayBuffer());
  return state.template;
}
const mprOpts = async () => ({ month: $("month").value, subject: `SV - MPR - ${monthName()} Overviews`, dateTaken: takenText(), dateShared: usDate("shared"), teacher: $("tname").value.trim(), headerPng: await headerPng() });
const wslpOpts = async () => ({ month: $("month").value, label: core.DOC_LABEL, subject: `SV - ${core.DOC_LABEL} - Updated Written Student Learning Plan`, dateTaken: takenText(),
  revDate: usDate("evaldate"), planEnd: usDate("planend"), schoolYear: schoolYear(),
  semester: Number($("semester").value), fillGrades: $("fillGrades").checked, teacher: $("tname").value.trim(), templateBytes: await templateBytes() });

$("build").addEventListener("click", async () => {
  const btn = $("build"); btn.disabled = true; $("result").hidden = true;
  const mo = await mprOpts(), wo = await wslpOpts(), month = $("month").value, folder = folderName();
  const zip = new JSZip(), dir = zip.folder(folder), review = await PDFLib.PDFDocument.create();
  const all = state.students, wslpList = all.filter(s => s.include);
  const mprProblems = [], wslpProblems = [], usedFolders = new Set(); let i = 0;
  const addToReview = async bytes => { const src = await PDFLib.PDFDocument.load(bytes); (await review.copyPages(src, src.getPageIndices())).forEach(p => review.addPage(p)); };
  try {
    for (const st of all) {
      status("statBuild", `Building ${st.name} (${++i} of ${all.length})…`);
      $("bar").style.width = (100 * i / all.length) + "%";
      let sub = core.studentFolder(st, month), n = 2;
      while (usedFolders.has(sub.toLowerCase())) sub = `${core.studentFolder(st, month)} (${n++})`;   // two students with the same name
      usedFolders.add(sub.toLowerCase());
      const sdir = dir.folder(sub);
      // Monthly Progress Report (every student)
      if (!st.comment.trim()) mprProblems.push(`${st.name}: comment is empty`);
      if (!st.recipients.some(r => r.send)) mprProblems.push(`${st.name}: no email recipients selected`);
      const mpr = await core.buildReport(PDFLib, st, mo);
      mprProblems.push(...core.verifyText(st, await core.pdfText(pdfjsLib, mpr)));
      sdir.file(core.fileName(st, all, month), mpr); await addToReview(mpr);
      // Updated WSLP (students whose box is ticked)
      if (st.include) {
        wslpProblems.push(...core.wslpWarnings(st));
        const wslp = await core.buildWslp(PDFLib, st, wo);
        wslpProblems.push(...core.verifyWslpText(st, await core.pdfText(pdfjsLib, wslp)));
        sdir.file(core.wslpFileName(st, month), wslp); await addToReview(wslp);
      }
    }
    const verification = [`WSLP & MPR folder for ${month}: ${all.length} student folders, ${all.length} MPRs, ${wslpList.length} updated WSLPs (revision date ${wo.revDate})`, "",
      "MPRs:", mprProblems.length ? mprProblems.join("\n") : "Every grade and percentage matched the uploaded data.", "",
      "Updated WSLPs:", !wslpList.length ? "None this month." : wslpProblems.length ? wslpProblems.join("\n") : "Every course on each plan appears in its PDF, and every course has a CEDARS code, a certificated teacher and weekly hours.",
      ...(state.flags.length ? ["", "Notes:", ...state.flags] : [])].join("\n");
    dir.file(`VERIFICATION ${month}.txt`, verification);
    status("statBuild", "Building the summaries and email list…");
    const summary = await core.buildSummary(PDFLib, all, state.flags, mo);
    dir.file(`MPR SUMMARY ${month}.pdf`, summary);
    const wsummary = await core.buildWslpSummary(PDFLib, all, state.flags, wo);
    dir.file(`WSLP SUMMARY ${month}.pdf`, wsummary);
    const emails = await core.buildEmailList(PDFLib, all, { ...mo, label: "WSLP & MPR" });
    dir.file(`EMAIL LIST ${month}.pdf`, emails);
    const pdf = b => new Blob([b], { type: "application/pdf" });
    state.built = { zip: await zip.generateAsync({ type: "blob" }), review: pdf(await review.save()), summary: pdf(summary), wsummary: pdf(wsummary), emails: pdf(emails), folder };
    const problems = [...mprProblems, ...wslpProblems];
    $("resultText").textContent = `${all.length} student folders built: ${all.length} MPRs and ${wslpList.length} updated WSLPs. ` +
      (problems.length ? `Check these first: ${problems.join("; ")}` : "Every grade and percentage matched your data, and every WSLP course has a CEDARS code, a teacher and weekly hours.");
    $("result").hidden = false; status("statBuild", "", ""); mark(5, true);
    $("dlNote").textContent = "";
  } catch (e) { status("statBuild", "Something went wrong while building: " + e.message, "bad"); }
  btn.disabled = false;
});
async function save(filename, blob) {
  if (!downloads) { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = filename; document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000); $("dlNote").textContent = "Downloaded " + filename + ". Check your Downloads folder."; dirty = false; return; }
  try { await downloads.save({ filename, data: blob }); $("dlNote").textContent = "Saved " + filename + "."; dirty = false; }
  catch (e) { $("dlNote").textContent = e.code === "declined" ? "Download cancelled." : e.code === "rate_limited" ? "Another download is in progress; try again in a moment." : "Couldn't download here (" + (e.code || "error") + "). Try Google Chrome on a computer."; }
}
$("dlZip").addEventListener("click", () => state.built && save(state.built.folder + ".zip", state.built.zip));
$("dlReview").addEventListener("click", () => state.built && save(state.built.folder + " - REVIEW.pdf", state.built.review));
$("dlSummary").addEventListener("click", () => state.built && save(state.built.folder + " - MPR SUMMARY.pdf", state.built.summary));
$("dlWsummary").addEventListener("click", () => state.built && save(state.built.folder + " - WSLP SUMMARY.pdf", state.built.wsummary));
$("dlEmails").addEventListener("click", () => state.built && save(state.built.folder + " - EMAIL LIST.pdf", state.built.emails));

// ---------- Preview ----------
async function previewOne(st, kind) {
  const dlg = $("preview"); $("pvTitle").textContent = `${st.name}: ${kind === "wslp" ? "Updated WSLP" : "MPR"}`; $("pvBody").replaceChildren(el("p", { class: "mini", text: "Drawing preview…", style: "padding:14px" }));
  dlg.showModal();
  try {
    const bytes = kind === "wslp" ? await core.buildWslp(PDFLib, st, await wslpOpts()) : await core.buildReport(PDFLib, st, await mprOpts());
    const doc = await pdfjsLib.getDocument({ data: bytes, verbosity: 0 }).promise;
    const canvases = [];
    for (let p = 1; p <= doc.numPages; p++) {
      const page = await doc.getPage(p), vp = page.getViewport({ scale: 1.6 });
      const c = el("canvas", { width: vp.width, height: vp.height });
      await page.render({ canvasContext: c.getContext("2d"), viewport: vp }).promise; canvases.push(c);
    }
    $("pvBody").replaceChildren(...canvases);
  } catch (e) { $("pvBody").replaceChildren(el("p", { class: "status bad", text: "Couldn't draw this preview: " + e.message, style: "padding:14px" })); }
}
$("pvClose").addEventListener("click", () => $("preview").close());

// ---------- Capabilities ----------
window.addEventListener("beforeunload", e => { if (dirty) { e.preventDefault(); e.returnValue = ""; } });
(async () => {
  if (!window.claude || !window.claude.use) return;
  try { downloads = await window.claude.use("downloads"); } catch (e) { downloads = null; }
})();
