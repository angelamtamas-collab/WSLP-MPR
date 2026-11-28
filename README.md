# Seaview WSLP & MPR Maker

One tool for both monthly jobs at Seaview Academy (Port Angeles School District): the **Monthly
Progress Report (MPR)** for every student, and the **updated Written Student Learning Plan (WSLP)**
for students whose schedule has changed. You upload the same two exports once, review each student
on one card, and download one folder with everything in it.

This repository combines the two earlier pilots:
[SV-MPR-pilot](https://github.com/angelamtamas-collab/SV-MPR-pilot) (MPR Maker) and
[WLSP](https://github.com/angelamtamas-collab/WLSP) (WSLP Maker). New work happens here.

| You provide | Where it comes from | What it supplies |
| --- | --- | --- |
| Skyward **Information Report** (Family Members + Attendance), PDF | Skyward | Grade level, student and family emails, this month's attendance |
| Edgenuity **Group Progress Overview**, saved as PDF | Imagine Edgenuity | Courses, Actual Grades, percent complete (MPR) and the current schedule (WSLP) |
| Earlier updated WSLPs (optional) | Last month's downloaded .zip | Start dates and course details carried forward |

## What you download

```
WSLP-MPR DV <YourLastName> <Month Year>/
├── EMAIL LIST <Month Year>.pdf        every student and family address, ready to paste into BCC
├── MPR SUMMARY <Month Year>.pdf       who needs an intervention plan, watch list, attendance
├── WSLP SUMMARY <Month Year>.pdf      what changed on each plan, and what still needs fixing
├── VERIFICATION <Month Year>.txt      every number and course checked against your data
├── Ana Rivera <Month Year>/
│   ├── Rivera - <Month Year> - MPR.pdf
│   └── Updated WLSP <Month Year> Ana Rivera.pdf
└── Leo Chen <Month Year>/
    ├── Chen - <Month Year> - MPR.pdf
    └── Updated WLSP <Month Year> Leo Chen.pdf
```
(Fictional names.) A separate **REVIEW PDF** download holds every MPR and WSLP in one file for checking.

- **MPR**: the email block (student and family, subject `SV - MPR - <Month> Overviews`), then your
  MPR template filled in: Edgenuity Actual Grade, letter grade, percent complete and pace goal per
  course, Satisfactory progress (district policy: passing at least half of the courses), concerns and
  your comment. Contract classes can be added by hand.
- **Updated WSLP**: the email block (subject `SV - WLSP - Updated Written Student Learning Plan`), a
  revision record (what changed, plus the WAC 392-550-025(1)(d) items) and the district WSLP form
  filled in. The WSLP covers the whole school year; untick it for any student whose plan isn't
  changing and their folder holds the MPR only. Students enroll on a rolling basis, so you type each
  start date once; next month, drop last month's .zip into step 1 and every start date carries forward.

Rules for every field: `docs/RULES.md`. How the WSLP lines up with WAC 392-550-025: `docs/WSLP_COMPLIANCE.md`.

**This repository contains no student data, and it must stay that way.** See "Keeping it clean" below.

## Option A: the web app (any browser, no AI account needed)
Open **https://angelamtamas-collab.github.io/WSLP-MPR/** (it asks for the staff password; the MPR Maker
and WSLP Maker passwords both work). Everything stays in your browser tab. You can also download
`app/index.html` and double-click it to open it in Chrome.

## Option B: with ChatGPT, Gemini or Claude
Create a ChatGPT **Project** or a Gemini **Gem** named "Seaview WSLP & MPR", paste the whole of
`AGENTS.md` into its instructions, and add `docs/RULES.md` and `examples/sample-comments.json` as
files. The assistant walks you through the web app and helps write comments; the web app builds the PDFs.
With Claude, attach your fork of this repository to a chat; `CLAUDE.md` guides the assistant.
OpenAI Codex reads `AGENTS.md` and Gemini CLI reads `GEMINI.md` automatically.

`AGENTS.md`, `GEMINI.md` and `CLAUDE.md` hold the same instructions. If you change one, copy the
change into the other two.

## Option C: MPRs from the command line (Mac/Linux)
The Python scripts in `mpr/` build **MPRs only** (the web app is the way to build WSLPs). One-time setup:
```
brew install python poppler git
git clone https://github.com/<your-account>/<your-fork>.git ~/wslp-mpr
pip3 install -r ~/wslp-mpr/requirements.txt
```
Each month (keep your exports in a folder such as `~/MPR-work/November`, never inside the repository):
```
cd ~/wslp-mpr
python3 mpr/run.py --edgenuity ~/MPR-work/November/progress.pdf --skyward ~/MPR-work/November/skyward.pdf --month "November 2026" --teacher YourLastName --date-taken 11/27/2026 --out ~/MPR-work/November
```
The first run checks your data and writes draft comments to `comments.json`; edit them, then run the
same command again to build the reports. Per-student adjustments go in `comments.json`:
```
"Doe, Jane": {"comment": "...", "satisfactory": true, "concerns": ["time"], "exclude_courses": ["Geometry B"]}
```
Concern keys: `attendance`, `time`, `communications`, `wslp`, `graduation`.

## Keeping it clean (required)
- Never put exports, contact lists, `mpr_data.json`, `comments.json`, MPRs or WSLPs in the repository.
  `run.py` refuses to write inside it, and `.gitignore` blocks those file types.
- Before every push, run `python3 scripts/check_no_student_data.py --all`. It fails on email
  addresses, phone numbers, and data files.
- To run the check automatically on every commit:
  `printf '#!/bin/sh\npython3 scripts/check_no_student_data.py\n' > .git/hooks/pre-commit && chmod +x .git/hooks/pre-commit`
- The parsers ignore Skyward health alerts, birthdates and home addresses, and never print excused-absence reasons.
- Check district policy before using AI tools with student records.

## Contents
| Path | What it does |
| --- | --- |
| `app/index.html` | The WSLP & MPR Maker web app (one file, runs in any browser) |
| `app/source/` | Readable source: `mpr-core.js` (parsing, rules, MPR and WSLP drawing), `app.js` (screens), `index.html` (page) |
| `AGENTS.md`, `GEMINI.md`, `CLAUDE.md` | The same assistant instructions for ChatGPT, Gemini and Claude |
| `mpr/` | Command-line MPR builder (Python) |
| `scripts/build_standalone.py` | Rebuilds `app/index.html` from `app/source/` |
| `scripts/check_no_student_data.py` | Blocks commits that contain student data |
| `docs/RULES.md` | How every field, checkbox and file name is decided |
| `docs/WSLP_COMPLIANCE.md` | WSLP template vs WAC 392-550-025 and district policy |
| `templates/` | The MPR template, the WSLP 26-27 template (and the original with its printed start date) |
| `examples/sample-comments.json` | Comment file format (fictional student) |
