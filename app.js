/* app.js: connects the page to cin.js. It draws results and handles the buttons. */
(function () {
  "use strict";

  const PAGE_SIZE = 100;
  const EXAMPLE = [
    "L17110MH1973PLC019786",
    "U72900KA2010PTC086596",
    "L29269TZ1962PLC000463",
    "U88900TS2024NPL190139",
    "ACW-0885",
    "L1711OMH1973PLC019786",
    "U46109CG2023PTC014669",
    "U72900KA2010PTC08659",
  ].join("\n");

  const STATUS = {
    valid: { label: "Valid", icon: "M3 8.5l3.2 3.2L13 4.8" },
    check: { label: "Valid format, check it", icon: "M8 3v6M8 12.2v.3" },
    invalid: { label: "Not valid", icon: "M4 4l8 8M12 4l-8 8" },
  };
  const FILTERS = [["all", "All"], ["valid", "Valid"], ["check", "To check"], ["invalid", "Not valid"]];

  const $ = (id) => document.getElementById(id);
  const list = $("list");
  let results = [];
  let shown = PAGE_SIZE;
  let filter = "all";

  // Creates an element. Text always goes in as text, never as HTML, so pasted code can't run.
  function el(tag, className, ...children) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    node.append(...children.filter((child) => child !== null && child !== ""));
    return node;
  }

  function button(className, text, onClick) {
    const node = el("button", className, text);
    node.type = "button";
    node.addEventListener("click", onClick);
    return node;
  }

  function statusIcon(path) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 16 16");
    svg.setAttribute("aria-hidden", "true");
    const line = document.createElementNS(svg.namespaceURI, "path");
    Object.entries({ d: path, fill: "none", stroke: "currentColor", "stroke-width": 2.2, "stroke-linecap": "round", "stroke-linejoin": "round" })
      .forEach(([name, value]) => line.setAttribute(name, value));
    svg.append(line);
    return svg;
  }

  // ---------- Drawing one result ----------

  function drawNumber(result) {
    const node = el("span", "number");
    // Six neat parts for a valid CIN. Otherwise the text as typed, with the wrong bits marked.
    const spaced = result.kind === "Company" && result.status !== "invalid";
    let room = 80;
    for (const { text, bad } of result.pieces) {
      if (room <= 0) { node.append("…"); break; }
      const visible = text.slice(0, room);
      room -= text.length;
      if (bad) node.append(el("mark", "", visible));
      else if (spaced) node.append(el("span", "part", visible));
      else node.append(visible);
    }
    if (room < 0) node.append("…");
    return node;
  }

  function drawFacts(result) {
    const { facts, kind } = result;
    const isLlp = kind === "LLP";
    const items = [
      ["Kind", kind],
      ["Type", facts.type],
      ["Listing", facts.listing, "", isLlp],
      ["State", facts.state, facts.stateNote, isLlp],
      ["Incorporated", facts.year, "", isLlp],
    ];
    return el("dl", "facts", ...items.map(([name, value, note, absent]) =>
      el("div", "", el("dt", "", name), el("dd", absent ? "absent" : "", value, note ? el("small", "", note) : null))));
  }

  // FileSure finds the company from the number, and also follows numbers that have since changed.
  function recordLink(id) {
    const link = el("a", "record", "FileSure record");
    link.href = `https://www.filesure.in/company/view/${encodeURIComponent(id)}`;
    link.target = "_blank";
    link.rel = "noopener";
    link.setAttribute("aria-label", `FileSure record for ${id}, opens in a new tab`);
    return link;
  }

  function drawRow(result) {
    const row = el("li", `row is-${result.status}`);
    const status = STATUS[result.status];
    const goToLine = button("line-link", `Line ${result.line}`, () => selectLine(result.line));
    goToLine.setAttribute("aria-label", `Go to line ${result.line} in your list`);
    row.append(el("div", "row-head", drawNumber(result), el("span", "status", statusIcon(status.icon), status.label),
      el("span", "row-links", result.facts ? recordLink(result.id) : null, goToLine)));

    if (result.facts) row.append(drawFacts(result));

    const notes = [...result.notes];
    if (result.duplicateOf) {
      notes.push(result.duplicateOf === result.line ? "Repeated on the same line." : `Same as line ${result.duplicateOf}.`);
    }
    const messages = el("ul", "messages",
      ...result.errors.map((text) => el("li", "", text)),
      ...result.warnings.map((text) => el("li", "message-warning", text)),
      ...notes.map((text) => el("li", "message-note", text)));
    if (messages.children.length) row.append(messages);

    if (result.suggestion) {
      row.append(el("div", "fix", el("span", "", "Did you mean ", el("code", "", result.suggestion), "?"),
        button("button", "Use this", () => applyFix(result))));
    }
    return row;
  }

  // ---------- Drawing the whole page ----------

  const visibleResults = () => (filter === "all" ? results : results.filter((r) => r.status === filter));

  function drawRows() {
    const matching = visibleResults();
    $("rows").replaceChildren(...matching.slice(0, shown).map(drawRow));
    const left = matching.length - shown;
    $("more").hidden = left <= 0;
    $("more").textContent = `Show ${Math.min(left, PAGE_SIZE)} more of ${left.toLocaleString("en-IN")}`;
  }

  function countStatuses() {
    const counts = { all: results.length, valid: 0, check: 0, invalid: 0 };
    results.forEach((r) => (counts[r.status] += 1));
    return counts;
  }

  function drawFilters(counts) {
    if (!counts[filter]) filter = "all";
    const kinds = FILTERS.filter(([key]) => counts[key]);
    $("filters").hidden = kinds.length < 3; // nothing to filter when all are the same
    $("filters").replaceChildren(...kinds.map(([key, label]) => {
      const node = button("", label, () => {
        filter = key;
        shown = PAGE_SIZE;
        [...$("filters").children].forEach((b) => b.setAttribute("aria-pressed", String(b === node)));
        drawRows();
      });
      node.append(el("span", "", counts[key].toLocaleString("en-IN")));
      node.setAttribute("aria-pressed", String(key === filter));
      return node;
    }));
  }

  function headline(counts) {
    const n = (value) => value.toLocaleString("en-IN");
    if (counts.all === 1) return counts.valid ? "This number is valid" : counts.check ? "Valid format, but check it" : "This number is not valid";
    if (counts.valid === counts.all) return `All ${n(counts.all)} numbers are valid`;
    return `${n(counts.valid)} of ${n(counts.all)} valid${counts.check ? `, ${n(counts.check)} to check` : ""}`;
  }

  function showGuide(title, text) {
    $("guide-title").textContent = title;
    $("guide-text").textContent = text;
  }

  function update() {
    const { results: found, skipped } = CIN.readList(list.value);
    results = found;
    shown = PAGE_SIZE;
    const empty = results.length === 0;
    $("clear").hidden = list.value === "";
    $("guide").hidden = !empty;
    $("results").hidden = empty;
    if (empty) {
      filter = "all";
      showGuide("How to read a CIN", "Every company number is six facts in a row. This one belongs to Reliance Industries.");
      $("announce").textContent = "";
      return;
    }
    const counts = countStatuses();
    const title = headline(counts);
    $("headline").textContent = title;
    $("announce").textContent = title;
    $("notice").hidden = !skipped;
    $("notice").textContent = `Checked the first 10,000 lines. ${skipped.toLocaleString("en-IN")} more were left out, so paste those separately.`;
    drawFilters(counts);
    drawRows();
  }

  // ---------- Actions ----------

  function selectLine(number) {
    const lines = list.value.split("\n");
    const start = lines.slice(0, number - 1).reduce((sum, line) => sum + line.length + 1, 0);
    list.focus();
    list.setSelectionRange(start, start + lines[number - 1].length);
    // Browsers don't scroll to a selection by themselves.
    list.scrollTop = Math.max(0, (list.scrollHeight / lines.length) * (number - 3));
  }

  function applyFix(result) {
    const lines = list.value.split("\n");
    const line = lines[result.line - 1];
    const at = line.toUpperCase().indexOf(result.id);
    if (at >= 0) {
      // Swap only the number, so a company name on the same line stays.
      lines[result.line - 1] = line.slice(0, at) + result.suggestion + line.slice(at + result.id.length);
    } else {
      // Typed with spaces or odd characters: rewrite the line as clean numbers.
      const onSameLine = results.filter((r) => r.line === result.line);
      lines[result.line - 1] = onSameLine.map((r) => (r === result ? result.suggestion : r.id)).join(", ");
    }
    list.value = lines.join("\n");
    update();
    $("announce").textContent = `Changed to ${result.suggestion}. ${$("headline").textContent}`;
    $("output").focus({ preventScroll: true });
  }

  function showOutput() {
    $("output").focus({ preventScroll: true });
    if (window.matchMedia("(max-width: 1000px)").matches) $("output").scrollIntoView();
  }

  function tableRows() {
    const header = ["Line", "Number", "Result", "Kind", "Type", "Listing", "State", "Year", "What to know", "Suggested fix"];
    return [header, ...visibleResults().map((r) => {
      const f = r.facts;
      const isCompany = r.kind === "Company";
      return [r.line, r.id, STATUS[r.status].label, r.kind || "", f ? f.type : "",
        f ? (isCompany ? f.listing : "Not applicable") : "", f && isCompany ? f.state : "", f && isCompany ? f.year : "",
        [...r.errors, ...r.warnings].join(" "), r.suggestion || ""];
    })];
  }

  // A cell starting with = + - or @ could run as a formula in Excel, so make it plain text.
  const safeCell = (cell) => String(cell).replace(/[\t\r\n]+/g, " ").replace(/^(?=[=+\-@])/, "'");

  function flash(node, text) {
    const original = node.dataset.label || (node.dataset.label = node.textContent);
    node.textContent = text;
    clearTimeout(node.timer);
    node.timer = setTimeout(() => (node.textContent = original), 1800);
  }

  async function copyTable() {
    try {
      await navigator.clipboard.writeText(tableRows().map((row) => row.map(safeCell).join("\t")).join("\n"));
      flash($("copy"), "Copied");
    } catch {
      flash($("copy"), "Copy blocked, use CSV");
    }
  }

  function downloadCsv() {
    const csv = tableRows().map((row) => row.map((cell) => `"${safeCell(cell).replace(/"/g, '""')}"`).join(",")).join("\r\n");
    // The first character tells Excel the file is UTF-8.
    const url = URL.createObjectURL(new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" }));
    const link = el("a");
    link.href = url;
    link.download = "cin-check.csv";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  let typing;
  list.addEventListener("input", (event) => {
    clearTimeout(typing);
    // Show a paste at once. While someone types, wait for a pause so a half-typed number isn't called wrong.
    const pasted = event.inputType === "insertFromPaste" || list.value === "";
    typing = setTimeout(update, pasted ? 0 : 600);
  });

  $("check").addEventListener("click", () => {
    clearTimeout(typing);
    update();
    if (results.length) return showOutput();
    showGuide("Nothing to check yet", "Paste at least one CIN or LLPIN into the box first. A CIN looks like this:");
    $("announce").textContent = "Nothing to check yet. Paste at least one CIN or LLPIN first.";
    list.focus();
  });
  $("example").addEventListener("click", () => {
    clearTimeout(typing);
    list.value = EXAMPLE;
    filter = "all";
    update();
    showOutput();
  });
  $("clear").addEventListener("click", () => {
    clearTimeout(typing);
    list.value = "";
    update();
    list.focus();
  });
  $("copy").addEventListener("click", copyTable);
  $("download").addEventListener("click", downloadCsv);
  $("more").addEventListener("click", () => {
    const firstNew = shown;
    shown += PAGE_SIZE;
    drawRows();
    $("rows").children[firstNew]?.querySelector("button")?.focus({ preventScroll: true });
  });

  update(); // the browser may have kept the text after a reload
})();
