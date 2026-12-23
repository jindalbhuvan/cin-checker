/*
 * cin.js: reads CINs and LLPINs. No page code in here, so it can be tested on its own.
 *
 * A CIN is 21 characters in six parts:
 *   L      17110     MH     1973  PLC   019786
 *   listed industry  state  year  type  registration number
 *
 * An LLPIN is three letters and four digits: AAA-1234. It carries no state or year.
 */
(function (root) {
  "use strict";

  // ---------- Lookup tables ----------

  // Codes seen in real CINs. These are not the same as number-plate or GST codes.
  const STATES = {
    AN: "Andaman and Nicobar Islands", AP: "Andhra Pradesh", AR: "Arunachal Pradesh",
    AS: "Assam", BR: "Bihar", CH: "Chandigarh", CT: "Chhattisgarh",
    DD: "Daman and Diu", DL: "Delhi", DN: "Dadra and Nagar Haveli",
    GA: "Goa", GJ: "Gujarat", HP: "Himachal Pradesh", HR: "Haryana",
    JH: "Jharkhand", JK: "Jammu and Kashmir", KA: "Karnataka", KL: "Kerala",
    LD: "Lakshadweep", LH: "Ladakh", MH: "Maharashtra", ML: "Meghalaya",
    MN: "Manipur", MP: "Madhya Pradesh", MZ: "Mizoram", NL: "Nagaland",
    OD: "Odisha", OR: "Odisha", PB: "Punjab", PN: "Maharashtra", PY: "Puducherry",
    RJ: "Rajasthan", SK: "Sikkim", TG: "Telangana", TN: "Tamil Nadu", TR: "Tripura",
    TS: "Telangana", TZ: "Tamil Nadu", UP: "Uttar Pradesh",
    UR: "Uttarakhand", UT: "Uttarakhand", WB: "West Bengal",
    // New registrar offices, used in CINs since 16 February 2026
    DC: "Delhi", ME: "Maharashtra", MR: "Maharashtra", UW: "Uttar Pradesh", WR: "West Bengal",
  };

  // Some registrar offices have their own code inside a state.
  const STATE_NOTES = {
    PN: "Pune registrar", TZ: "Coimbatore registrar", DC: "Delhi-II registrar",
    ME: "Nagpur registrar", MR: "Mumbai-II registrar", UW: "Uttar Pradesh-II registrar",
    WR: "Kolkata-II registrar",
  };

  // Codes people expect from number plates and elsewhere, and what CINs use instead.
  const STATE_FIXES = { CG: "CT", LA: "LH", UK: "UT" };

  const TYPES = {
    PTC: { name: "Private", isPrivate: true },
    PLC: { name: "Public" },
    OPC: { name: "One-person company", isPrivate: true },
    GOI: { name: "Central government company" },
    SGC: { name: "State government company" },
    NPL: { name: "Not-for-profit (Section 8)" },
    FTC: { name: "Private, foreign subsidiary", isPrivate: true },
    FLC: {
      name: "Public, FLC class",
      note: "Guides disagree on FLC. Many say “financial lease company”, but it is also used by public companies with a foreign parent, such as SBM Bank (India).",
    },
    ULL: { name: "Public, unlimited liability" },
    ULT: { name: "Private, unlimited liability", isPrivate: true },
    GAP: { name: "Public, guarantee or association" },
    GAT: { name: "Private, guarantee or association", isPrivate: true },
  };
  const TYPE_FIXES = { PVT: "PTC", LTD: "PLC" };

  const CIN_LENGTH = 21;
  const CIN_SHAPE = /^[A-Z]\d{5}[A-Z]{2}\d{4}[A-Z]{3}\d{6}$/;
  const LLPIN_SHAPE = /^[A-Z]{3}\d{4}$/;
  const FIRST_YEAR = 1850; // India's first company registration law
  const PART_SIZES = [1, 5, 2, 4, 3, 6];
  const CIN_PATTERN = "A99999AA9999AAA999999"; // A = letter, 9 = digit
  const LLPIN_PATTERN = "AAA9999";

  // Characters that get mixed up when a number is retyped or scanned.
  const TO_DIGIT = { O: "0", Q: "0", I: "1", L: "1", Z: "2", S: "5", B: "8" };
  const TO_LETTER = { 0: "O", 1: "I", 2: "Z", 5: "S", 8: "B" };

  // Cyrillic and Greek letters that look exactly like A-Z.
  const LOOKALIKES = {
    А: "A", В: "B", С: "C", Е: "E", Н: "H", І: "I", К: "K", М: "M", О: "O", Р: "P", Т: "T", Х: "X", У: "Y",
    Α: "A", Β: "B", Ε: "E", Η: "H", Ι: "I", Κ: "K", Μ: "M", Ν: "N", Ο: "O", Ρ: "P", Τ: "T", Υ: "Y", Χ: "X", Ζ: "Z",
  };

  // ---------- Small helpers ----------

  const count = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
  const isLetter = (ch) => ch >= "A" && ch <= "Z" && ch.length === 1;
  const isDigit = (ch) => ch >= "0" && ch <= "9" && ch.length === 1;

  function currentYearInIndia() {
    return Number(new Intl.DateTimeFormat("en", { timeZone: "Asia/Kolkata", year: "numeric" }).format(new Date()));
  }

  // Makes pasted text plain: full-width letters, odd dashes, invisible characters, lower case.
  function normalise(text) {
    return text
      .normalize("NFKC")
      .replace(/[\u00AD\u200B-\u200F\u202A-\u202E\u2060\uFEFF]/g, "")
      .replace(/[\u2010-\u2015\u2212]/g, "-")
      .toUpperCase()
      .trim();
  }

  // Drops a leading bullet or label, outer punctuation, and spaces or hyphens inside.
  function compact(text) {
    return text
      .replace(/^\(?\d{1,5}[.)\]:]\s*(?=[A-Z])/, "")
      .replace(/^[^A-Z0-9]*(CIN\s*\/\s*LLPIN|LLPIN|CIN)(\s+(NO|NUMBER))?\b[\s.:#=-]*/, "")
      .replace(/^[!-/:-@[-`{-~\s]+|[!-/:-@[-`{-~\s]+$/g, "")
      .replace(/[\s-]+/g, "");
  }

  function splitParts(cin) {
    let at = 0;
    return PART_SIZES.map((size) => cin.slice(at, (at += size)));
  }

  // Compares each character with the kind expected there. fixed is null if any can't be repaired.
  function compareWithPattern(value, pattern) {
    const problems = [];
    let fixed = "";
    [...value].forEach((ch, i) => {
      const wantsDigit = pattern[i] === "9";
      if (wantsDigit ? isDigit(ch) : isLetter(ch)) {
        if (fixed !== null) fixed += ch;
        return;
      }
      let better = LOOKALIKES[ch] || ch;
      if (wantsDigit) better = TO_DIGIT[better];
      else if (!isLetter(better)) better = i === 0 && ch === "1" && pattern === CIN_PATTERN ? "L" : TO_LETTER[ch];
      problems.push({ index: i, ch, wantsDigit, better });
      fixed = better && fixed !== null ? fixed + better : null;
    });
    return { problems, fixed };
  }

  function describeProblem({ index, ch, wantsDigit, better }) {
    const what = LOOKALIKES[ch]
      ? `looks like ${LOOKALIKES[ch]} but comes from another alphabet`
      : isLetter(ch) ? `is the letter ${ch}`
      : isDigit(ch) ? `is the digit ${ch}`
      : `is “${ch}”`;
    const wanted = wantsDigit ? "a digit" : "a letter";
    return `Character ${index + 1} ${what}. It should be ${wanted}${better ? `, probably ${better}` : ""}.`;
  }

  // Turns a value into pieces the page can highlight.
  function markCharacters(value, badIndexes) {
    return [...value].map((ch, i) => ({ text: ch, bad: badIndexes.has(i) }));
  }

  // ---------- CIN ----------

  function checkListing(p) {
    if (p === "L" || p === "U") return null;
    return p === ""
      ? "The first letter is missing. A CIN starts with L (listed) or U (unlisted)."
      : `Starts with “${p}”. A CIN starts with L (listed) or U (unlisted).`;
  }

  const checkIndustry = (p) => (p.length === 5 ? null : `The industry code has ${count(p.length, "digit")}. It needs 5.`);

  function checkState(p) {
    if (Object.hasOwn(STATES, p)) return null;
    if (p.length !== 2) return `The state code “${p}” has ${count(p.length, "letter")}. It needs 2.`;
    const fix = STATE_FIXES[p];
    if (fix) return `“${p}” is not a state code in CINs. ${STATES[fix]} is ${fix}.`;
    return `“${p}” is not a state code.`;
  }

  function checkYear(p) {
    if (p.length !== 4) return `The year has ${count(p.length, "digit")}. It needs 4.`;
    const year = Number(p);
    if (year > currentYearInIndia()) return `The year ${p} is in the future.`;
    if (year < FIRST_YEAR) return `The year ${p} is too early. Company registration in India began in ${FIRST_YEAR}.`;
    return null;
  }

  function fixType(p) {
    const sorted = (s) => [...s].sort().join("");
    return TYPE_FIXES[p] || Object.keys(TYPES).find((code) => sorted(code) === sorted(p));
  }

  function checkType(p) {
    if (Object.hasOwn(TYPES, p)) return null;
    if (p === "LLP") return "“LLP” is not a company type. LLPs have an LLPIN, such as AAA-1234.";
    if (p.length !== 3) return `The company type “${p}” has ${count(p.length, "letter")}. It needs 3.`;
    const fix = fixType(p);
    return `“${p}” is not a company type.${fix ? ` ${TYPES[fix].name} is ${fix}.` : ""}`;
  }

  function checkRegistration(p) {
    if (!p) return "The registration number is missing. It needs 6 digits.";
    if (p.length !== 6) return `The registration number has ${count(p.length, "digit")}. It needs 6.`;
    return p === "000000" ? "The registration number can’t be all zeros." : null;
  }

  const PART_CHECKS = [checkListing, checkIndustry, checkState, checkYear, checkType, checkRegistration];

  // Builds the most likely intended CIN. Only offered if it passes every check.
  function suggestCin(parts) {
    const p = [...parts];
    p[2] = STATE_FIXES[p[2]] || p[2];
    p[4] = Object.hasOwn(TYPES, p[4]) ? p[4] : fixType(p[4]) || p[4];
    // Spreadsheets drop leading zeros: 19786 was probably 019786.
    if (p[5] && p[5].length < 6 && p[5][0] !== "0") p[5] = p[5].padStart(6, "0");
    return p.every((part, i) => PART_CHECKS[i](part) === null) ? p.join("") : null;
  }

  function companyResult(cin) {
    const [listing, , state, year, type] = splitParts(cin);
    const info = TYPES[type];
    const warnings = [];
    if (listing === "L" && info.isPrivate) {
      warnings.push("Says listed, but its type is private, and private companies can’t list their shares. Compare it with the MCA record.");
    }
    return {
      status: warnings.length ? "check" : "valid", kind: "Company", id: cin,
      pieces: splitParts(cin).map((text) => ({ text, bad: false })),
      errors: [], warnings, notes: info.note ? [info.note] : [], suggestion: null,
      facts: {
        type: info.name, typeCode: type,
        listing: listing === "L" ? "Listed" : "Unlisted",
        state: STATES[state], stateNote: STATE_NOTES[state] || "",
        year,
      },
    };
  }

  function invalid(id, kind, errors, pieces, suggestion) {
    return {
      status: "invalid", kind, id, errors, warnings: [], notes: [], facts: null,
      pieces: pieces || [{ text: id, bad: false }],
      suggestion: suggestion && suggestion !== id ? suggestion : null,
    };
  }

  // Splits a badly sized CIN where letters and digits change over, so we can name the wrong part.
  function splitLoosely(value) {
    const match =
      value.match(/^([A-Z]*)(\d+)([A-Z]{1,4})(\d+)([A-Z]{1,5})(\d*)$/) ||
      value.match(/^([A-Z]?)(\d*)([A-Z]{2})(\d*)([A-Z]{3})(\d*)$/);
    return match ? match.slice(1) : null;
  }

  function resultFromParts(value, parts, lengthError) {
    const found = parts.map((part, i) => PART_CHECKS[i](part));
    const errors = found.filter(Boolean);
    if (!errors.length) return companyResult(value);
    if (lengthError) errors.unshift(lengthError);
    const pieces = parts.map((text, i) => ({ text, bad: found[i] !== null }));
    return invalid(value, "Company", errors, pieces, suggestCin(parts));
  }

  // A CIN that is right so far but ends early, such as L17110MH19.
  function describeCutOff(value) {
    const rightSoFar = value.length < CIN_LENGTH && !compareWithPattern(value, CIN_PATTERN).problems.length;
    if (!rightSoFar) return null;
    const names = ["first letter", "industry code", "state code", "year", "company type", "registration number"];
    const at = splitParts(value).findIndex((part, i) => part.length < PART_SIZES[i]);
    return `It stops at the ${names[at]}. Copy the whole number again.`;
  }

  // One character too many. Only reported if removing it leaves exactly one possible valid CIN.
  function findExtraCharacter(chars) {
    if (chars.length !== CIN_LENGTH + 1) return null;
    const options = new Map();
    chars.forEach((_, index) => {
      const fixed = chars.filter((_, i) => i !== index).join("");
      if (CIN_SHAPE.test(fixed) && splitParts(fixed).every((part, i) => PART_CHECKS[i](part) === null)) options.set(fixed, index);
    });
    if (options.size !== 1) return null;
    const [[fixed, index]] = options;
    return { fixed, index };
  }

  function readCin(value) {
    const chars = [...value];
    const lengthError = chars.length === CIN_LENGTH ? null : `Has ${count(chars.length, "character")}. A CIN has ${CIN_LENGTH}.`;

    if (CIN_SHAPE.test(value)) return resultFromParts(value, splitParts(value), null);

    if (!lengthError) {
      const { problems, fixed } = compareWithPattern(value, CIN_PATTERN);
      // Two or more characters with no likely replacement usually means digits slid from
      // one part into another, so naming the parts explains it better than positions do.
      const slid = problems.length > 1 && problems.some((p) => !p.better);
      if ((problems.length <= 3 && !slid) || !splitLoosely(value)) {
        const errors = problems.slice(0, 4).map(describeProblem);
        if (problems.length > 4) errors.push(`${count(problems.length - 4, "more character")} also out of place.`);
        const bad = new Set(problems.map((p) => p.index));
        let suggestion = null;
        if (fixed) {
          // Also report wrong codes that show up once the typos are repaired.
          const parts = splitParts(fixed);
          parts.forEach((part, i) => {
            const error = PART_CHECKS[i](part);
            if (error) errors.push(error);
          });
          suggestion = suggestCin(parts);
        }
        return invalid(value, "Company", errors, markCharacters(value, bad), suggestion);
      }
    }

    const parts = splitLoosely(value);
    if (parts) return resultFromParts(value, parts, lengthError);

    const stopped = describeCutOff(value);
    if (stopped) return invalid(value, "Company", [lengthError, stopped]);

    const extra = findExtraCharacter(chars);
    if (extra) {
      return invalid(value, "Company", [lengthError, `Character ${extra.index + 1}, “${chars[extra.index]}”, doesn’t belong. Remove it.`],
        markCharacters(value, new Set([extra.index])), extra.fixed);
    }

    const strange = new Set(chars.flatMap((ch, i) => (isLetter(ch) || isDigit(ch) ? [] : [i])));
    const errors = [lengthError];
    if (strange.size) {
      const list = [...new Set([...strange].map((i) => chars[i]))].slice(0, 5).join(" ");
      errors.push(`Contains ${list}, which can’t be in a CIN.`);
    } else {
      errors.push("Its letters and digits don’t follow the CIN order, as in L17110MH1973PLC019786.");
    }
    return invalid(value, "Company", errors, markCharacters(value, strange));
  }

  // ---------- LLPIN ----------

  const formatLlpin = (value) => `${value.slice(0, 3)}-${value.slice(3)}`;

  // LLPIN letters are issued in order. ACW was in use in March 2026, and a new set of
  // three letters starts about every five weeks. We allow up to 1.5 a month plus 6 spare.
  function isSeriesReached(letters) {
    const position = (s) => [...s].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 65, 0);
    const now = new Date();
    const months = (now.getFullYear() - 2026) * 12 + now.getMonth() - 2;
    return position(letters) <= position("ACW") + Math.max(0, months) * 1.5 + 6;
  }

  function llpResult(value) {
    const warnings = [];
    if (!isSeriesReached(value.slice(0, 3))) {
      warnings.push(`The format is right, but LLPINs are issued in order and ${value.slice(0, 3)} is probably not in use yet.`);
    }
    if (value.endsWith("0000")) warnings.push("The format is right, but 0000 is an unusual number. Compare it with the MCA record.");
    return {
      status: warnings.length ? "check" : "valid", kind: "LLP", id: formatLlpin(value),
      pieces: [{ text: value.slice(0, 3), bad: false }, { text: "-" + value.slice(3), bad: false }],
      errors: [], warnings, notes: [], suggestion: null,
      facts: {
        type: "Limited liability partnership", typeCode: "", listing: "Unlisted",
        state: "Not in an LLPIN", stateNote: "", year: "Not in an LLPIN",
      },
    };
  }

  function readLlpin(value) {
    if (LLPIN_SHAPE.test(value)) return llpResult(value);

    if ([...value].length === 7) {
      const { problems, fixed } = compareWithPattern(value, LLPIN_PATTERN);
      const bad = new Set(problems.map((p) => p.index));
      const pieces = markCharacters(value, bad);
      pieces.splice(3, 0, { text: "-", bad: false });
      return invalid(formatLlpin(value), "LLP", problems.map(describeProblem), pieces, fixed && formatLlpin(fixed));
    }

    const [, letters, digits] = value.match(/^([A-Z]+)(\d+)$/);
    const errors = [];
    if (letters.length !== 3) errors.push(`Has ${count(letters.length, "letter")} at the start. An LLPIN has 3.`);
    if (digits.length !== 4) errors.push(`Has ${count(digits.length, "digit")} at the end. An LLPIN has 4.`);
    return invalid(`${letters}-${digits}`, "LLP", errors, [
      { text: letters, bad: letters.length !== 3 }, { text: "-", bad: false }, { text: digits, bad: digits.length !== 4 },
    ]);
  }

  // ---------- Deciding what a value is ----------

  const OTHER_NUMBERS = [
    [/^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d]Z[A-Z\d]$/, "This is a GSTIN, a tax registration number. It is not a CIN or LLPIN."],
    [/^[A-Z]{5}\d{4}[A-Z]$/, "This is a PAN, an income tax number. It is not a CIN or LLPIN."],
    [/^\d{8}$/, "This looks like a DIN, which identifies a director. It is not a CIN or LLPIN."],
    [/^F\d{5}$/, "This looks like an FCRN, used for foreign companies with an office in India. It is not a CIN or LLPIN."],
    [/^\d{1,6}$/, "This looks like the registration number alone. Paste the full 21-character CIN."],
  ];

  function read(text) {
    const plain = normalise(text);
    const value = compact(plain);
    const length = [...value].length;

    const other = OTHER_NUMBERS.find(([shape]) => shape.test(value));
    if (other) return invalid(value, null, [other[1]]);

    // The right letters and digits, but joined by something other than a hyphen
    const joined = value.match(/^([A-Z]{3})([^A-Z\d]{1,3})(\d{4})$/);
    if (joined) {
      const [, letters, mark, digits] = joined;
      return invalid(value, "LLP", [`Has “${mark}” in the middle. An LLPIN uses a hyphen.`],
        [{ text: letters, bad: false }, { text: mark, bad: true }, { text: digits, bad: false }], `${letters}-${digits}`);
    }

    const hasDigit = /\d/.test(value);
    const hasLetter = /[A-Z]/.test(value);
    if (hasDigit && hasLetter) {
      // Six digits or more is an attempt at a CIN. Fewer is ordinary text.
      const digits = value.replace(/\D/g, "").length;
      if ((length >= 12 && digits >= 6) || /^[LU]\d{3,}/.test(value)) return readCin(value);
      if (length === 7 && compareWithPattern(value, LLPIN_PATTERN).problems.length <= 3) return readLlpin(value);
      if (/^[A-Z]{1,5}\d{2,7}$/.test(value)) return readLlpin(value);
    }
    return invalid(plain, null, ["Not a CIN or LLPIN. A CIN looks like L17110MH1973PLC019786, an LLPIN like AAA-1234."]);
  }

  // ---------- Reading a whole list ----------

  const HEADINGS = /^(CIN|LLPIN|CIN\s*(\/|OR|AND|&)\s*LLPIN|CINS?|LLPINS?)( NO\.?| NUMBERS?)?:?$/;
  const CIN_IN_TEXT = /(^|[^A-Z0-9-])([A-Z]\d{5}[A-Z]{2}\d{4}[A-Z]{3}\d{6})(?=$|[^A-Z0-9-])/g;
  const LLPIN_IN_TEXT = /(^|[^A-Z0-9-])([A-Z]{3}-\d{4})(?=$|[^A-Z0-9-])/g;
  const findAll = (text, shape) => [...text.matchAll(shape)].map((m) => m[2]);

  const looksLikeNumber = (word) => /\d{3}/.test(word) && word.length >= 7;

  // Finds the numbers on one line. Usually there is just one, but people paste
  // spreadsheet rows ("Reliance Industries, L17110MH1973PLC019786") and comma lists too.
  function findOnLine(line) {
    const plain = normalise(line);
    if (!plain || HEADINGS.test(plain)) return [];

    const whole = compact(plain);
    if (CIN_SHAPE.test(whole) || LLPIN_SHAPE.test(whole)) return [plain];

    const found = [];
    for (const cell of plain.split(/[,;|\t]+/)) {
      const squeezed = compact(cell);
      if (CIN_SHAPE.test(squeezed) || LLPIN_SHAPE.test(squeezed)) {
        found.push(cell);
        continue;
      }
      const exact = [...findAll(cell, CIN_IN_TEXT), ...findAll(cell, LLPIN_IN_TEXT)];
      let rest = cell;
      exact.forEach((id) => (rest = rest.replace(id, " ")));
      const words = rest.split(/\s+/).filter(looksLikeNumber);
      // One broken number may itself contain spaces, so only split when there are several.
      if (exact.length) found.push(...exact, ...words);
      else if (words.length > 1) found.push(...words);
      else if (words.length === 1 && /^[^\d]*$/.test(rest.replace(words[0], ""))) {
        const others = rest.replace(words[0], "").replace(/[^A-Z]/g, "");
        found.push(others.length > 6 ? words[0] : cell);
      } else if (/\d{3}/.test(cell) && /[A-Z]/.test(cell)) found.push(cell);
    }
    return found.length ? found : [plain];
  }

  function readList(text, maxLines = 10000) {
    // Excel on old Macs uses \r alone, so accept every kind of line break.
    const lines = text.split(/\r\n|\n|\r/);
    const results = [];
    const firstSeen = new Map();
    let used = 0;
    let skipped = 0;

    lines.forEach((line, i) => {
      if (!line.trim()) return;
      if (used >= maxLines) { skipped += 1; return; }
      used += 1;
      for (const candidate of findOnLine(line.slice(0, 2000))) {
        const result = read(candidate);
        result.line = i + 1;
        result.duplicateOf = firstSeen.get(result.id) || null;
        if (!result.duplicateOf) firstSeen.set(result.id, i + 1);
        results.push(result);
      }
    });
    return { results, skipped };
  }

  const api = { read, readList, STATES, TYPES };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.CIN = api;
})(typeof self !== "undefined" ? self : this);
