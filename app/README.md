# WSLP & MPR Maker (web app)

`index.html` is the whole app in one file: open it in Chrome, Edge, Firefox or Safari 17+,
from a web link or by double-clicking it. Teachers upload their Skyward report and Edgenuity
Group Progress PDF, review each student (MPR part and WSLP part on one card), and download the
`WSLP-MPR DV <LastName> <Month Year>` folder: one `<Student Name> <Month Year>` folder per student
with their MPR and updated WSLP, plus the email list, summaries and verification file.

Everything runs inside the browser tab. No files are uploaded or stored anywhere.

Live site (GitHub Pages): https://angelamtamas-collab.github.io/WSLP-MPR/

## Changing the app
1. Edit the readable files in `source/` (`mpr-core.js` = parsing, rules, the MPR drawing, and the WSLP
   drawing in its last section; `app.js` = screens; `index.html` = page and styles).
2. Rebuild the single file: `python3 scripts/build_standalone.py`
3. Open `app/index.html` and test with real exports before sharing it.

Courses carry two separate flags: `keep` (on this month's MPR) and `plan` (on the WSLP).

The staff password is checked against SHA-256 hashes in `source/index.html` (search for `HASHES`).
The MPR Maker and WSLP Maker passwords both work. To change it, replace the hashes with the hash of
the new password and rebuild.

The WSLP template is `templates/WSLP_26-27_Template.pdf`; the build script embeds it. Text is placed
at fixed positions measured from that file (`WT` in `mpr-core.js`), so a new year's template with a
different layout needs those positions re-measured. The spelling used in WSLP titles and file names
is `DOC_LABEL` in `mpr-core.js`.
