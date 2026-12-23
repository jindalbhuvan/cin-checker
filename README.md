# CIN and LLPIN checker

Paste a list of CINs and LLPINs. See which are valid, what each one means, and exactly what is wrong with the rest.

**Live page:** https://jindalbhuvan.github.io/cin-checker/

Plain HTML, CSS and JavaScript. No build step, no dependencies, no server.

## Run it

Open `index.html` in a browser. To run the tests (Node 20 or later):

```
node --test
```

## Files

| File | What it does |
| --- | --- |
| `cin.js` | Reads and checks numbers. Contains no page code. |
| `app.js` | Draws the results and handles the buttons. |
| `styles.css`, `index.html` | The page. |
| `test/cin.test.js` | Tests, including real CINs from public records. |

## How a number is checked

`L17110MH1973PLC019786` has six parts: listing (L or U), 5-digit industry code, 2-letter state, year, 3-letter company type, 6-digit registration number. An LLPIN is three letters and four digits.

1. **Tidy.** Ignore case, spaces, hyphens, labels like "CIN:", invisible characters and list numbering.
2. **Find.** Pick the number out of a spreadsheet row or comma-separated list.
3. **Check each part** and report every mistake, not just the first.
4. **Suggest a fix**, but only if the corrected number passes every check. For example O for 0, or a leading zero dropped by a spreadsheet.

## Decisions worth knowing

- **State codes come from real CINs**, not number-plate lists. Ladakh is `LH`, Chhattisgarh is `CT`. Odisha, Telangana and Uttarakhand each have two codes in use. `TZ` is Tamil Nadu (Coimbatore registrar) and `PN` is Maharashtra (Pune registrar). `DC`, `ME`, `MR`, `UW` and `WR` came into use on 16 February 2026, when four registrar offices were split. Each was checked against a real company.
- **"Valid" means correctly formed.** It does not prove the company exists. There is no check digit in a CIN, so the page links to the FileSure record instead.
- **Some numbers are "to check".** A listed private company, or an LLPIN series that has probably not been issued yet, fits the format but looks wrong.
- **No industry name is shown.** The same code means different things in different editions of the industry list: 17 was textiles in 2004 and is paper in 2008.
- **FLC is labelled with care.** Published guides disagree on what it stands for, so the page says so.
- **Years before 1850 are rejected**, because that is when company registration law began in India.
- **The first 10,000 lines are checked**, and results appear 100 at a time.
- **Nothing is uploaded.** All checking happens in the browser.

## Credits

Geist and Geist Mono fonts, under the SIL Open Font License (`fonts/OFL-LICENSE.txt`).
