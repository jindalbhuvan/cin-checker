// Run with: node --test
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { read, readList } = require("../cin.js");

const status = (text) => read(text).status;
const facts = (text) => read(text).facts;
const errors = (text) => read(text).errors.join(" ");

test("reads the example from the brief", () => {
  const r = read("L17110MH1973PLC019786");
  assert.equal(r.status, "valid");
  assert.equal(r.kind, "Company");
  assert.deepEqual([r.facts.listing, r.facts.state, r.facts.year, r.facts.type], ["Listed", "Maharashtra", "1973", "Public"]);
  assert.equal(read("AAA-1234").kind, "LLP");
  assert.equal(status("AAA-1234"), "valid");
});

test("accepts real CINs with unusual state codes", () => {
  const real = {
    L29269TZ1962PLC000463: "Tamil Nadu", // LMW, Coimbatore registrar
    L29100PN2009PLC133351: "Maharashtra", // Kirloskar Oil Engines, Pune registrar
    U15490LH2022PTC011306: "Ladakh",
    U62011TS2024PTC190167: "Telangana",
    U24200TG1986PTC006459: "Telangana",
    U46596OD2023PTC043743: "Odisha",
    U43900UT2023PTC016213: "Uttarakhand",
    U46109CT2023PTC014669: "Chhattisgarh",
    U22209DN2025PTC005842: "Dadra and Nagar Haveli",
    U17299DD2022PTC009929: "Daman and Diu",
    L50403WB1863PLC000114: "West Bengal", // 1863, one of the oldest
  };
  for (const [cin, state] of Object.entries(real)) {
    assert.equal(status(cin), "valid", cin);
    assert.equal(facts(cin).state, state, cin);
  }
});

test("reads every company type", () => {
  const expected = { U46411OD2023OPC043747: /One-person/, U40101DN2022GOI005707: /Central gov/, U49110OD2023SGC043854: /State gov/, U88900TS2024NPL190139: /Not-for-profit/, U65999MH2017FLC293229: /FLC/ };
  for (const [cin, type] of Object.entries(expected)) assert.match(facts(cin).type, type);
});

test("tidies messy but correct input", () => {
  for (const text of ["l17110mh1973plc019786", "  L17110MH1973PLC019786  ", "L17110 MH 1973 PLC 019786", "L-17110-MH-1973-PLC-019786", "CIN: L17110MH1973PLC019786", "CIN No. L17110MH1973PLC019786", "3. L17110MH1973PLC019786", "“L17110MH1973PLC019786”", '"L17110MH1973PLC019786",', "L17110MH1973PLC\u200B019786", "Ｌ17110MH1973PLC019786"]) {
    const { results } = readList(text);
    assert.equal(results.length, 1, text);
    assert.equal(results[0].id, "L17110MH1973PLC019786", text);
    assert.equal(results[0].status, "valid", text);
  }
  for (const text of ["aaa-1234", "AAA1234", "AAA 1234", "AAA–1234", "LLPIN: AAA-1234", "LLPIN AAA-1234"]) {
    assert.equal(readList(text).results[0].id, "AAA-1234", text);
  }
});

test("says which part is wrong", () => {
  assert.match(errors("X17110MH1973PLC019786"), /Starts with “X”/);
  assert.match(errors("17110MH1973PLC019786"), /first letter is missing/);
  assert.match(errors("L1711MH1973PLC019786"), /industry code has 4 digits/);
  assert.match(errors("L17110XX1973PLC019786"), /“XX” is not a state code/);
  assert.match(errors("L17110MH2099PLC019786"), /in the future/);
  assert.match(errors("L17110MH1700PLC019786"), /too early/);
  assert.match(errors("L17110MH1973XYZ019786"), /“XYZ” is not a company type/);
  assert.match(errors("L17110MH1973LLP019786"), /LLPs have an LLPIN/);
  assert.match(errors("L17110MH1973PLC01978"), /registration number has 5 digits/);
  assert.match(errors("L17110MH1973PLC0197866"), /registration number has 7 digits/);
  assert.match(errors("L17110MH1973PLC000000"), /all zeros/);
  assert.match(errors("L1711MH1973PLC0197866"), /industry code has 4.*registration number has 7/);
  assert.match(errors("L17110MH1973"), /Has 12 characters/);
  assert.match(errors("L17#10MH1973PLC019786"), /Character 4 is “#”/);
});

test("reports several mistakes at once", () => {
  assert.equal(read("X17110XX2099XYZ000000").errors.length, 5);
});

test("suggests a fix only when it is a safe guess", () => {
  const fix = (text) => read(text).suggestion;
  assert.equal(fix("L1711OMH1973PLC019786"), "L17110MH1973PLC019786"); // letter O
  assert.equal(fix("117110MH1973PLC019786"), "L17110MH1973PLC019786"); // 1 for L
  assert.equal(fix("L17110MH1973PLC19786"), "L17110MH1973PLC019786"); // lost zero
  assert.equal(fix("U46109CG2023PTC014669"), "U46109CT2023PTC014669"); // number-plate code
  assert.equal(fix("U15490LA2022PTC011306"), "U15490LH2022PTC011306");
  assert.equal(fix("U72900KA2010PVT086596"), "U72900KA2010PTC086596");
  assert.equal(fix("U72900KA2010PCT086596"), "U72900KA2010PTC086596");
  assert.equal(fix("L17110МH1973PLC019786"), "L17110MH1973PLC019786"); // Cyrillic М
  assert.equal(fix("AAA-12O4"), "AAA-1204");
  assert.equal(fix("L17110MH1973PLC01978"), null); // which digit is missing? unknown
  assert.equal(fix("L17110XX1973PLC019786"), null);
});

test("flags numbers that fit the format but look wrong", () => {
  assert.equal(status("L72900KA2010PTC086596"), "check"); // listed private company
  assert.equal(status("ZZZ-9999"), "check");
  assert.equal(status("ACW-0885"), "valid"); // real, March 2026
});

test("explains bad LLPINs", () => {
  assert.match(errors("AAAA-1234"), /4 letters/);
  assert.match(errors("AAA-123"), /3 digits/);
  assert.match(errors("AA-12345"), /2 letters|Character 3/);
});

test("names other Indian numbers", () => {
  assert.match(errors("27AAACR5055K1Z7"), /GSTIN/);
  assert.match(errors("AAACR5055K"), /PAN/);
  assert.match(errors("03287473"), /DIN/);
  assert.match(errors("F02345"), /FCRN/);
  assert.match(errors("hello"), /Not a CIN or LLPIN/);
  assert.match(errors("<img src=x onerror=alert(1)>"), /Not a CIN or LLPIN/);
  assert.match(errors("टाटा"), /Not a CIN or LLPIN/);
});

test("does not trip on built-in object names", () => {
  assert.equal(status("constructor"), "invalid");
  assert.equal(status("__proto__"), "invalid");
});

test("reads lists, rows and separators", () => {
  const ids = (text) => readList(text).results.map((r) => r.id);
  assert.deepEqual(ids(""), []);
  assert.deepEqual(ids("  \n\n\t"), []);
  assert.deepEqual(ids("CIN\nL17110MH1973PLC019786\r\nAAA-1234"), ["L17110MH1973PLC019786", "AAA-1234"]);
  assert.deepEqual(ids("L17110MH1973PLC019786, U72900KA2010PTC086596"), ["L17110MH1973PLC019786", "U72900KA2010PTC086596"]);
  assert.deepEqual(ids("L17110MH1973PLC019786 U72900KA2010PTC086596"), ["L17110MH1973PLC019786", "U72900KA2010PTC086596"]);
  assert.deepEqual(ids("1\tReliance Industries Limited\tL17110MH1973PLC019786\tMumbai"), ["L17110MH1973PLC019786"]);
  assert.deepEqual(ids("Reliance Industries Limited L1711MH1973PLC019786"), ["L1711MH1973PLC019786"]);
  // A broken number next to a good one must not vanish.
  assert.equal(ids("L17110MH1973PLC019786, U7290KA2010PTC086596").length, 2);
  // A valid CIN inside a longer run of characters is not a valid CIN.
  assert.equal(readList("XL17110MH1973PLC019786").results[0].status, "invalid");
  assert.equal(readList("L17110MH1973PLC0197861").results[0].status, "invalid");
});

test("marks repeats and keeps line numbers", () => {
  const { results } = readList("AAA-1234\n\naaa1234");
  assert.equal(results[1].line, 3);
  assert.equal(results[1].duplicateOf, 1);
});

test("handles very long input quickly", () => {
  const start = Date.now();
  const { results, skipped } = readList("L17110MH1973PLC019786\n".repeat(12000));
  assert.equal(results.length, 10000);
  assert.equal(skipped, 2000);
  readList("L1".repeat(500000));
  readList("A".repeat(500000));
  assert.ok(Date.now() - start < 2000);
});

test("accepts every real CIN in real-cins.txt", () => {
  const cins = require("node:fs").readFileSync(require("node:path").join(__dirname, "real-cins.txt"), "utf8").trim().split(/\s+/);
  for (const cin of cins) {
    const r = read(cin);
    assert.equal(r.status, "valid", `${cin}: ${r.errors.concat(r.warnings).join(" ")}`);
    assert.equal(r.facts.year, cin.slice(8, 12));
  }
});

test("damaged numbers never crash, and always get a reason and a sound suggestion", () => {
  const good = ["L17110MH1973PLC019786", "U72900KA2010PTC086596", "ACW-0885"];
  const characters = [..."ABCILOPSUXZ0123589-# .", "М"];
  for (const id of good) {
    for (let i = 0; i <= id.length; i += 1) {
      const variants = [id.slice(0, i) + id.slice(i + 1), id.slice(0, i)];
      for (const ch of characters) variants.push(id.slice(0, i) + ch + id.slice(i + 1), id.slice(0, i) + ch + id.slice(i));
      for (const text of variants) {
        const r = read(text);
        if (r.status === "invalid") assert.ok(r.errors.length > 0, text);
        else assert.match(r.id, /^([LU]\d{5}[A-Z]{2}\d{4}[A-Z]{3}\d{6}|[A-Z]{3}-\d{4})$/, text);
        if (r.suggestion) assert.notEqual(read(r.suggestion).status, "invalid", text);
      }
    }
  }
});

test("accepts the state codes introduced in February 2026", () => {
  const real = {
    U47594DC2026PTC472736: "Delhi", U28192MR2026PTC473804: "Maharashtra",
    U46620ME2026PTC474997: "Maharashtra", U28161UW2026PTC261469: "Uttar Pradesh",
    U29100WR2026PTC296990: "West Bengal",
  };
  for (const [cin, state] of Object.entries(real)) assert.equal(facts(cin).state, state, cin);
});

test("explains numbers that are cut off, shifted or have one character too many", () => {
  assert.match(errors("L17110MH19"), /Has 10 characters.*stops at the year/);
  assert.match(errors("L17110MH1973PL"), /company type/);
  assert.match(errors("L17110MH1973PLC"), /registration number is missing/);
  assert.match(errors("U7290KA20100PTC086596"), /industry code has 4 digits.*year has 5 digits/);
  const extra = read("L17110MH1973PLC019786X");
  assert.match(extra.errors.join(" "), /Character 22, “X”, doesn’t belong/);
  assert.equal(extra.suggestion, "L17110MH1973PLC019786");
  assert.equal(read("L17110MH1973PLC_019786").suggestion, "L17110MH1973PLC019786");
  assert.equal(read("L17110MH1973PLC0197866").suggestion, null); // which digit is extra? unknown
});

test("an LLPIN with the wrong separator gets the right one", () => {
  for (const text of ["AAA_1234", "AAA.1234", "AAA/1234"]) {
    const r = readList(text).results[0];
    assert.equal(r.status, "invalid", text);
    assert.equal(r.suggestion, "AAA-1234", text);
  }
});
