"use strict";

(() => {
  const SCHEMAS = [
    { type: "profiles", label: "Profils", headers: ["parcelle", "type", "numero", "hauteur_m", "diametre_cm"] },
    { type: "items", label: "Tiges", headers: ["parcelle", "type", "numero", "D130_cm", "longueur_m", "diametre_median_cm", "volume_conventionnel_m3"] },
    { type: "couples", label: "Couples h/d", headers: ["parcelle", "numero", "hauteur_m", "D130_cm"] },
  ];
  const PREVIEW_LIMIT = 25;
  const state = { entries: [], selectedId: null };
  const $ = id => document.getElementById(id);

  function parseCsv(text) {
    const rows = [];
    let row = [];
    let field = "";
    let quoted = false;
    const input = text.replace(/^\uFEFF/, "");

    function finishRow() {
      row.push(field);
      if (row.some(value => value.trim() !== "")) rows.push(row);
      row = [];
      field = "";
    }

    for (let index = 0; index < input.length; index++) {
      const character = input[index];
      if (quoted) {
        if (character === '"') {
          if (input[index + 1] === '"') {
            field += '"';
            index++;
          } else {
            quoted = false;
          }
        } else {
          field += character;
        }
      } else if (character === '"') {
        quoted = true;
      } else if (character === ";") {
        row.push(field);
        field = "";
      } else if (character === "\n") {
        finishRow();
      } else if (character === "\r") {
        if (input[index + 1] !== "\n") finishRow();
      } else {
        field += character;
      }
    }

    if (quoted) throw new Error("un guillemet n’est pas fermé");
    if (field.length || row.length) finishRow();
    return rows;
  }

  function identifySchema(headers) {
    return SCHEMAS.find(schema => schema.headers.length === headers.length && schema.headers.every((header, index) => header === headers[index]));
  }

  function fingerprint(file) {
    return `${file.name}|${file.size}|${file.lastModified}`;
  }

  async function readEntry(file) {
    const parsed = parseCsv(await file.text());
    if (!parsed.length) throw new Error("le fichier est vide");
    const headers = parsed[0].map(value => value.trim());
    const schema = identifySchema(headers);
    if (!schema) throw new Error("en-têtes non reconnus");

    let invalidRows = 0;
    const rows = [];
    for (const values of parsed.slice(1)) {
      if (values.length !== headers.length) {
        invalidRows++;
        continue;
      }
      rows.push(Object.fromEntries(headers.map((header, index) => [header, values[index]])));
    }

    return {
      id: fingerprint(file),
      name: file.name,
      type: schema.type,
      label: schema.label,
      headers: schema.headers,
      rows,
      invalidRows,
      accepted: true,
      parcels: new Set(rows.map(row => row.parcelle).filter(Boolean)),
    };
  }

  function element(tag, text, className) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function status(text, className = "") {
    return element("span", text, `file-status ${className}`.trim());
  }

  function renderSummary() {
    const accepted = state.entries.filter(entry => entry.accepted);
    const parcels = new Set();
    let rows = 0;
    let alerts = 0;
    for (const entry of state.entries) {
      if (entry.accepted) {
        rows += entry.rows.length;
        alerts += entry.invalidRows;
        entry.parcels.forEach(parcel => parcels.add(parcel));
      } else {
        alerts++;
      }
    }
    $("statFiles").textContent = accepted.length;
    $("statParcels").textContent = parcels.size;
    $("statRows").textContent = rows;
    $("statErrors").textContent = alerts;
    $("resetAnalysis").hidden = !state.entries.length;
  }

  function renderFiles() {
    const body = $("fileTableBody");
    body.replaceChildren();
    if (!state.entries.length) {
      const row = element("tr");
      const cell = element("td", "Aucun fichier importé.", "empty-row");
      cell.colSpan = 5;
      row.append(cell);
      body.append(row);
      return;
    }

    for (const entry of state.entries) {
      const row = element("tr");
      row.append(element("td", entry.name));
      row.append(element("td", entry.label));
      row.append(element("td", entry.accepted ? String(entry.rows.length) : "—"));
      row.append(element("td", entry.accepted ? String(entry.parcels.size) : "—"));
      const stateCell = element("td");
      if (!entry.accepted) stateCell.append(status("Refusé", "error"));
      else if (entry.invalidRows) stateCell.append(status(`${entry.invalidRows} ligne(s) ignorée(s)`, "warning"));
      else if (!entry.rows.length) stateCell.append(status("Sans données", "warning"));
      else stateCell.append(status("Prêt"));
      row.append(stateCell);
      body.append(row);
    }
  }

  function renderPreview() {
    const select = $("previewFile");
    const accepted = state.entries.filter(entry => entry.accepted);
    if (!accepted.some(entry => entry.id === state.selectedId)) state.selectedId = accepted[0]?.id || null;
    select.replaceChildren();
    for (const entry of accepted) {
      const option = element("option", entry.name);
      option.value = entry.id;
      select.append(option);
    }
    select.disabled = !accepted.length;
    select.value = state.selectedId || "";

    const table = $("previewTable");
    table.replaceChildren();
    const entry = accepted.find(candidate => candidate.id === state.selectedId);
    if (!entry) {
      $("previewInfo").textContent = "Importez un fichier pour afficher ses premières lignes.";
      return;
    }

    const head = element("thead");
    const headerRow = element("tr");
    entry.headers.forEach(header => headerRow.append(element("th", header)));
    head.append(headerRow);
    table.append(head);
    const body = element("tbody");
    for (const values of entry.rows.slice(0, PREVIEW_LIMIT)) {
      const row = element("tr");
      entry.headers.forEach(header => row.append(element("td", values[header] || "—")));
      body.append(row);
    }
    if (!entry.rows.length) {
      const row = element("tr");
      const cell = element("td", "Ce fichier ne contient aucune ligne exploitable.", "empty-row");
      cell.colSpan = entry.headers.length;
      row.append(cell);
      body.append(row);
    }
    table.append(body);
    $("previewInfo").textContent = `${Math.min(PREVIEW_LIMIT, entry.rows.length)} ligne(s) affichée(s) sur ${entry.rows.length} · ${entry.label}`;
  }

  function render() {
    renderSummary();
    renderFiles();
    renderPreview();
  }

  async function importFiles(fileList) {
    const files = [...fileList];
    if (!files.length) return;
    let added = 0;
    let duplicates = 0;
    let rejected = 0;

    for (const file of files) {
      if (state.entries.some(entry => entry.id === fingerprint(file))) {
        duplicates++;
        continue;
      }
      try {
        state.entries.push(await readEntry(file));
        added++;
      } catch (error) {
        state.entries.push({ id: fingerprint(file), name: file.name, label: "Non reconnu", accepted: false, error: error.message });
        rejected++;
      }
    }

    const messages = [`${added} fichier(s) ajouté(s)`];
    if (duplicates) messages.push(`${duplicates} déjà présent(s)`);
    if (rejected) messages.push(`${rejected} refusé(s)`);
    $("importMessage").textContent = `${messages.join(" · ")}. Les aperçus sont disponibles ci-dessous.`;
    render();
  }

  function reset() {
    state.entries = [];
    state.selectedId = null;
    $("csvFiles").value = "";
    $("importMessage").textContent = "Aucun fichier importé.";
    render();
  }

  function init() {
    $("csvFiles").addEventListener("change", event => importFiles(event.target.files));
    $("previewFile").addEventListener("change", event => {
      state.selectedId = event.target.value;
      renderPreview();
    });
    $("resetAnalysis").addEventListener("click", reset);

    const dropZone = $("dropZone");
    ["dragenter", "dragover"].forEach(type => dropZone.addEventListener(type, event => {
      event.preventDefault();
      dropZone.classList.add("dragging");
    }));
    ["dragleave", "drop"].forEach(type => dropZone.addEventListener(type, event => {
      event.preventDefault();
      dropZone.classList.remove("dragging");
    }));
    dropZone.addEventListener("drop", event => importFiles(event.dataTransfer.files));
    render();
  }

  document.addEventListener("DOMContentLoaded", init);
})();
