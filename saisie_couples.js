"use strict";

(() => {
  const $ = id => document.getElementById(id);
  const number = value => Number(String(value).trim().replace(/\s/g, "").replace(",", "."));
  const format = value => Number(value).toLocaleString("fr-FR", { maximumFractionDigits: 2 });
  let parcelId = null;
  let couples = [];
  let saving = false;

  function message(text) {
    $("couplesMsg").textContent = text;
  }

  function updateFormState() {
    const disabled = !parcelId || saving;
    $("coupleHeight").disabled = disabled;
    $("coupleDiameter").disabled = disabled;
    $("btnAddCouple").disabled = disabled;
    $("btnSaveCouples").disabled = disabled;
    $("btnOpenCouples").disabled = saving;
  }

  function render() {
    const tbody = $("couplesTable").querySelector("tbody");
    tbody.innerHTML = couples.length
      ? couples.map((couple, index) => `<tr><td>${index + 1}</td><td>${format(couple.hauteur)}</td><td>${format(couple.d130)}</td><td><button type="button" class="light" data-index="${index}">Supprimer</button></td></tr>`).join("")
      : '<tr><td colspan="4">Aucun couple.</td></tr>';

    tbody.querySelectorAll("button[data-index]").forEach(button => {
      button.onclick = () => {
        if (saving) return;
        couples.splice(Number(button.dataset.index), 1);
        render();
        message("Modification non enregistrée.");
      };
    });
  }

  async function open() {
    parcelId = Number($("parcelSelect").value) || null;
    couples = [];
    const selected = $("parcelSelect").selectedOptions[0];
    $("couplesParcel").textContent = parcelId ? `Parcelle : ${selected.textContent}` : "Aucune parcelle sélectionnée.";
    message("");
    updateFormState();
    render();
    window.CubageApp.show("measuresParcelView");

    if (!parcelId) {
      message("Créez ou sélectionnez d’abord une parcelle.");
      return;
    }

    try {
      await DB.open();
      couples = (await DB.all("couples"))
        .filter(couple => couple.parcelId === parcelId)
        .sort((a, b) => (a.numero || 0) - (b.numero || 0) || a.id - b.id);
      render();
    } catch (error) {
      message(`Impossible de charger les couples : ${error.message}`);
    }
  }

  function addCouple() {
    if (!parcelId || saving) return;
    const hauteur = number($("coupleHeight").value);
    const d130 = number($("coupleDiameter").value);

    if (!Number.isFinite(hauteur) || hauteur <= 0) {
      message("Hauteur invalide : saisissez une valeur positive.");
      $("coupleHeight").focus();
      return;
    }
    if (!Number.isFinite(d130) || d130 <= 0) {
      message("D130 invalide : saisissez une valeur positive.");
      $("coupleDiameter").focus();
      return;
    }

    couples.push({ parcelId, hauteur, d130, createdAt: new Date().toISOString() });
    $("coupleHeight").value = "";
    $("coupleDiameter").value = "";
    render();
    message("Couple ajouté. Cliquez sur Enregistrer pour le conserver.");
    $("coupleHeight").focus();
  }

  async function save() {
    if (!parcelId || saving) return;
    saving = true;
    updateFormState();
    message("Enregistrement…");

    try {
      await DB.open();
      const existing = (await DB.all("couples")).filter(couple => couple.parcelId === parcelId);
      const keptIds = new Set(couples.filter(couple => couple.id).map(couple => couple.id));

      for (const couple of existing) {
        if (!keptIds.has(couple.id)) await DB.del("couples", couple.id);
      }

      for (let index = 0; index < couples.length; index++) {
        const couple = { ...couples[index], parcelId, numero: index + 1 };
        if (couple.id) await DB.put("couples", couple);
        else couple.id = await DB.add("couples", couple);
        couples[index] = couple;
      }

      render();
      message(`${couples.length} couple${couples.length > 1 ? "s" : ""} enregistré${couples.length > 1 ? "s" : ""}.`);
    } catch (error) {
      message(`Échec de l’enregistrement : ${error.message}`);
    } finally {
      saving = false;
      updateFormState();
    }
  }

  document.addEventListener("DOMContentLoaded", () => {
    $("btnOpenCouples").onclick = () => open().catch(error => message(error.message));
    $("btnAddCouple").onclick = addCouple;
    $("btnSaveCouples").onclick = save;
    [$("coupleHeight"), $("coupleDiameter")].forEach(input => {
      input.addEventListener("keydown", event => {
        if (event.key === "Enter") {
          event.preventDefault();
          addCouple();
        }
      });
    });
    updateFormState();
    render();
  });
})();
