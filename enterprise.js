/* ==========================================================================
   TRICALE PRO — MODULE ENTREPRISE (PACK PME, BUSINESS SUPERMARCHÉ & CORPORATE)
   ========================================================================== */

const STORAGE_ENT_KEY = "tricale_enterprise_data_v1";

const DEFAULT_ENT_DATA = {
  profil: {
    raisonSociale: "MON ENTREPRISE SARL",
    ifu: "",
    rccm: "",
    telephone: "",
    adresse: "Abomey-Calavi / Cotonou, Bénin"
  },
  securite: {
    pinDirection: "",
    modeCaissierActif: false
  },
  rayons: [
    { id: "r1", nom: "Caisse Principale / Rayon 1", recettesJour: 0, chargesJour: 0 },
    { id: "r2", nom: "Rayon 2 / Annexe", recettesJour: 0, chargesJour: 0 }
  ],
  journalConsolidation: []
};

function chargerDonneesEntreprise() {
  try {
    const raw = localStorage.getItem(STORAGE_ENT_KEY);
    if (!raw) return structuredClone(DEFAULT_ENT_DATA);
    const parsed = JSON.parse(raw);
    return {
      profil: { ...DEFAULT_ENT_DATA.profil, ...(parsed.profil || {}) },
      securite: { ...DEFAULT_ENT_DATA.securite, ...(parsed.securite || {}) },
      rayons: Array.isArray(parsed.rayons) && parsed.rayons.length > 0
        ? parsed.rayons
        : structuredClone(DEFAULT_ENT_DATA.rayons),
      journalConsolidation: Array.isArray(parsed.journalConsolidation)
        ? parsed.journalConsolidation
        : []
    };
  } catch {
    return structuredClone(DEFAULT_ENT_DATA);
  }
}

function sauvegarderDonneesEntreprise(data) {
  localStorage.setItem(STORAGE_ENT_KEY, JSON.stringify(data));
}

// Lit directement dans DB.licencesValidees de app.js
function getNiveauLicenceActif() {
  try {
    const aujourd = todayISO();
    const licences = (typeof DB !== "undefined" && Array.isArray(DB.licencesValidees))
      ? DB.licencesValidees
      : (JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}").licencesValidees || []);

    let niveauMax = "PARTICULIER";
    const ordre = { PARTICULIER: 0, PME: 1, BUSINESS: 2, CORPORATE: 3 };

    for (const lic of licences) {
      if (lic.expiration && aujourd > lic.expiration) continue;
      const mod = (lic.module || "").toUpperCase();
      const code = (lic.codeOffre || "").toUpperCase();

      let niv = "PARTICULIER";
      if (mod === "CORPORATE" || code.includes("CORPORATE")) niv = "CORPORATE";
      else if (mod === "BUSINESS" || code.includes("SUPERMARCHE")) niv = "BUSINESS";
      else if (mod === "PME" || code.includes("PME")) niv = "PME";

      if (ordre[niv] > ordre[niveauMax]) niveauMax = niv;
    }
    return niveauMax;
  } catch {
    return "PARTICULIER";
  }
}

/* --------------------------------------------------------------------------
   MODE CAISSIER / VERROUILLAGE DIRECTION (PIN)
   -------------------------------------------------------------------------- */
function basculerModeCaissier() {
  const data = chargerDonneesEntreprise();

  if (!data.securite.pinDirection) {
    const nouveauPin = prompt(
      "Définissez un Code PIN Direction (minimum 4 chiffres) pour verrouiller les bénéfices et les 3 Calebasses :"
    );
    if (!nouveauPin || nouveauPin.trim().length < 4) {
      alert("Code PIN invalide (minimum 4 chiffres requis).");
      return;
    }
    data.securite.pinDirection = nouveauPin.trim();
    data.securite.modeCaissierActif = true;
    sauvegarderDonneesEntreprise(data);
    appliquerRestrictionsModeCaissier();
    alert("Mode Caissier activé ! Les 3 Calebasses et les soldes globaux sont maintenant masqués.");
    return;
  }

  if (!data.securite.modeCaissierActif) {
    data.securite.modeCaissierActif = true;
    sauvegarderDonneesEntreprise(data);
    appliquerRestrictionsModeCaissier();
    alert("Session verrouillée en Mode Caissier.");
  } else {
    const saisie = prompt("Entrez le Code PIN Direction pour déverrouiller les 3 Calebasses :");
    if (saisie === data.securite.pinDirection) {
      data.securite.modeCaissierActif = false;
      sauvegarderDonneesEntreprise(data);
      appliquerRestrictionsModeCaissier();
      alert("Accès Direction déverrouillé.");
    } else if (saisie !== null) {
      alert("Code PIN incorrect.");
    }
  }
}

function appliquerRestrictionsModeCaissier() {
  const data = chargerDonneesEntreprise();
  const estCaissier = data.securite.modeCaissierActif === true;

  document.querySelectorAll(".direction-only").forEach((el) => {
    el.style.display = estCaissier ? "none" : "";
  });

  const btnPin = document.getElementById("btnToggleModeCaissier");
  if (btnPin) {
    btnPin.textContent = estCaissier
      ? "🔒 Mode Caissier Actif (Déverrouiller Direction)"
      : "🔓 Mode Direction (Activer Verrou Caissier)";
    btnPin.style.background = estCaissier ? "#9B2226" : "#2D6A4F";
  }
}

/* --------------------------------------------------------------------------
   CONSOLIDATION MULTI-RAYONS / MULTI-CAISSES
   -------------------------------------------------------------------------- */
function calculerConsolidationRayons() {
  const data = chargerDonneesEntreprise();
  let totalRecettes = 0;
  let totalCharges = 0;

  data.rayons.forEach((r) => {
    totalRecettes += Number(r.recettesJour) || 0;
    totalCharges += Number(r.chargesJour) || 0;
  });

  const beneficeNetConsolide = Math.max(0, totalRecettes - totalCharges);
  const salaireFixe = Math.round(beneficeNetConsolide * 0.50);
  const epargnes = Math.round(beneficeNetConsolide * 0.30);
  const croissance = beneficeNetConsolide - salaireFixe - epargnes;

  return {
    totalRecettes,
    totalCharges,
    beneficeNetConsolide,
    salaireFixe,
    epargnes,
    croissance
  };
}

function ajouterRayonOuCaisse() {
  const niveau = getNiveauLicenceActif();
  const data = chargerDonneesEntreprise();

  if (niveau === "PME" && data.rayons.length >= 3) {
    alert("Le Pack PME est limité à 3 caisses/activités. Passez au Pack Business Supermarché pour des rayons illimités.");
    return;
  }

  const nom = prompt("Nom du nouveau rayon ou de la nouvelle caisse (ex: Caisse 3, Rayon Boissons) :");
  if (!nom || !nom.trim()) return;

  data.rayons.push({
    id: "r_" + Date.now(),
    nom: nom.trim(),
    recettesJour: 0,
    chargesJour: 0
  });
  sauvegarderDonneesEntreprise(data);
  rendreInterfaceEntreprise();
}

function mettreAJourMontantRayon(id, champ, valeur) {
  const data = chargerDonneesEntreprise();
  const rayon = data.rayons.find((r) => r.id === id);
  if (!rayon) return;
  rayon[champ] = Math.max(0, Number(valeur) || 0);
  sauvegarderDonneesEntreprise(data);
  mettreAJourResumeConsolidationUI();
}

function supprimerRayonOuCaisse(id) {
  const data = chargerDonneesEntreprise();
  if (data.rayons.length <= 1) {
    alert("Vous devez conserver au moins une caisse ou un rayon.");
    return;
  }
  if (!confirm("Supprimer cette caisse ou ce rayon ?")) return;
  data.rayons = data.rayons.filter((r) => r.id !== id);
  sauvegarderDonneesEntreprise(data);
  rendreInterfaceEntreprise();
}

function cloturerJourneeConsolidee() {
  const data = chargerDonneesEntreprise();
  const bilan = calculerConsolidationRayons();

  if (bilan.totalRecettes === 0 && bilan.totalCharges === 0) {
    alert("Veuillez saisir au moins une recette ou une charge avant de clôturer.");
    return;
  }

  const dateJour = new Date().toLocaleDateString("fr-FR");
  data.journalConsolidation.unshift({
    date: dateJour,
    detailsRayons: structuredClone(data.rayons),
    ...bilan
  });

  data.rayons.forEach((r) => {
    r.recettesJour = 0;
    r.chargesJour = 0;
  });

  sauvegarderDonneesEntreprise(data);
  rendreInterfaceEntreprise();
  alert(`Journée du ${dateJour} clôturée et consolidée !`);
}

function imprimerRapportEntreprisePDF() {
  const data = chargerDonneesEntreprise();
  if (data.securite.modeCaissierActif) {
    alert("Déverrouillez le Mode Direction pour éditer le rapport financier officiel.");
    return;
  }

  const bilan = calculerConsolidationRayons();
  const f = (n) => Number(n || 0).toLocaleString("fr-FR") + " FCFA";

  const lignesRayons = data.rayons
    .map(
      (r) => `
    <tr>
      <td style="padding:8px;border:1px solid #cbd5e1;">${r.nom}</td>
      <td style="padding:8px;border:1px solid #cbd5e1;text-align:right;">${f(r.recettesJour)}</td>
      <td style="padding:8px;border:1px solid #cbd5e1;text-align:right;">${f(r.chargesJour)}</td>
      <td style="padding:8px;border:1px solid #cbd5e1;text-align:right;font-weight:bold;">${f(
        (r.recettesJour || 0) - (r.chargesJour || 0)
      )}</td>
    </tr>`
    )
    .join("");

  const fenetreImpression = window.open("", "_blank");
  if (!fenetreImpression) {
    alert("Veuillez autoriser les fenêtres pop-up pour afficher le rapport PDF.");
    return;
  }

  fenetreImpression.document.write(`
    <!DOCTYPE html>
    <html lang="fr">
    <head>
      <meta charset="UTF-8">
      <title>Rapport Financier Direction — ${data.profil.raisonSociale}</title>
      <style>
        body { font-family: Calibri, Arial, sans-serif; color: #1e293b; padding: 30px; }
        .header { display: flex; justify-content: space-between; border-bottom: 3px solid #1B365D; padding-bottom: 15px; margin-bottom: 25px; }
        .badge { background: #1B365D; color: #FFE66D; padding: 5px 12px; border-radius: 4px; font-size: 12px; font-weight: bold; }
        table { width: 100%; border-collapse: collapse; margin-top: 15px; }
        th { background: #006D77; color: #fff; padding: 10px; border: 1px solid #cbd5e1; text-align: left; }
        .calebasses { display: flex; gap: 15px; margin-top: 25px; }
        .box { flex: 1; border: 2px solid #006D77; border-radius: 8px; padding: 15px; text-align: center; }
        .footer { margin-top: 40px; font-size: 12px; color: #64748b; text-align: center; border-top: 1px solid #e2e8f0; padding-top: 10px; }
      </style>
    </head>
    <body>
      <div class="header">
        <div>
          <h1 style="margin:0;color:#1B365D;">${data.profil.raisonSociale}</h1>
          <p style="margin:4px 0;font-size:13px;">
            ${data.profil.ifu ? "IFU : <strong>" + data.profil.ifu + "</strong> | " : ""}
            ${data.profil.rccm ? "RCCM : <strong>" + data.profil.rccm + "</strong>" : ""}
          </p>
          <p style="margin:2px 0;font-size:13px;">${data.profil.adresse} ${
    data.profil.telephone ? "• Tél : " + data.profil.telephone : ""
  }</p>
        </div>
        <div style="text-align:right;">
          <span class="badge">TRICALE PRO ENTREPRISE</span>
          <p style="margin-top:8px;font-size:13px;">Date d'édition : <strong>${new Date().toLocaleDateString("fr-FR")}</strong></p>
        </div>
      </div>

      <h2>1. Situation Consolidée par Caisse / Rayon</h2>
      <table>
        <thead>
          <tr>
            <th>Rayon / Point de Vente</th>
            <th style="text-align:right;">Recettes</th>
            <th style="text-align:right;">Charges Directes</th>
            <th style="text-align:right;">Solde Net</th>
          </tr>
        </thead>
        <tbody>
          ${lignesRayons}
          <tr style="background:#E2ECE9;font-weight:bold;">
            <td style="padding:10px;border:1px solid #cbd5e1;">TOTAL CONSOLIDÉ</td>
            <td style="padding:10px;border:1px solid #cbd5e1;text-align:right;">${f(bilan.totalRecettes)}</td>
            <td style="padding:10px;border:1px solid #cbd5e1;text-align:right;">${f(bilan.totalCharges)}</td>
            <td style="padding:10px;border:1px solid #cbd5e1;text-align:right;color:#006D77;">${f(
              bilan.beneficeNetConsolide
            )}</td>
          </tr>
        </tbody>
      </table>

      <h2>2. Répartition Stratégique des 3 Calebasses (Direction)</h2>
      <div class="calebasses">
        <div class="box">
          <div style="font-size:13px;color:#475569;">CALEBASSE 1 — SALAIRE FIXE (50%)</div>
          <div style="font-size:20px;font-weight:bold;color:#1B365D;margin-top:6px;">${f(bilan.salaireFixe)}</div>
        </div>
        <div class="box">
          <div style="font-size:13px;color:#475569;">CALEBASSE 2 — ÉPARGNES & HÉRITAGE (30%)</div>
          <div style="font-size:20px;font-weight:bold;color:#2D6A4F;margin-top:6px;">${f(bilan.epargnes)}</div>
        </div>
        <div class="box">
          <div style="font-size:13px;color:#475569;">CALEBASSE 3 — CROISSANCE & INVESTISSEMENT (20%)</div>
          <div style="font-size:20px;font-weight:bold;color:#7F4F24;margin-top:6px;">${f(bilan.croissance)}</div>
        </div>
      </div>

      <div class="footer">
        Document généré par <strong>TriCale Pro</strong> — « Planifier sa vie et celle de sa postérité à travers l'activité qu'on exerce »
      </div>
      <script>window.onload = () => { window.print(); };</script>
    </body>
    </html>
  `);
  fenetreImpression.document.close();
}

/* --------------------------------------------------------------------------
   INTÉGRATION AVEC LES ONGLETS DE index.html
   -------------------------------------------------------------------------- */
function enregistrerProfilEntreprise() {
  const data = chargerDonneesEntreprise();
  data.profil.raisonSociale =
    (document.getElementById("entRaisonSociale")?.value || "").trim() || "MON ENTREPRISE SARL";
  data.profil.ifu = (document.getElementById("entIfu")?.value || "").trim();
  data.profil.rccm = (document.getElementById("entRccm")?.value || "").trim();
  data.profil.telephone = (document.getElementById("entTelephone")?.value || "").trim();
  data.profil.adresse = (document.getElementById("entAdresse")?.value || "").trim();

  sauvegarderDonneesEntreprise(data);
  alert("Profil légal de l'entreprise enregistré avec succès !");
}

function mettreAJourResumeConsolidationUI() {
  const bilan = calculerConsolidationRayons();
  const box = document.getElementById("resumeConsolidationBox");
  if (!box) return;

  const f = (n) => Number(n || 0).toLocaleString("fr-FR") + " FCFA";
  box.innerHTML = `
    <div><strong>Total Recettes Consolidées :</strong> ${f(bilan.totalRecettes)}</div>
    <div><strong>Total Charges Directes :</strong> ${f(bilan.totalCharges)}</div>
    <div style="font-size:16px; color:#006D77; margin:6px 0;">
      <strong>Bénéfice Net à Répartir :</strong> ${f(bilan.beneficeNetConsolide)}
    </div>
    <hr style="border:none; border-top:1px solid #CBE3EA; margin:8px 0;">
    <div>1️⃣ <strong>Salaire Fixe (50%) :</strong> ${f(bilan.salaireFixe)}</div>
    <div>2️⃣ <strong>Épargnes & Héritage (30%) :</strong> ${f(bilan.epargnes)}</div>
    <div>3️⃣ <strong>Croissance & Investissement (20%) :</strong> ${f(bilan.croissance)}</div>
  `;
}

function rendreInterfaceEntreprise() {
  const data = chargerDonneesEntreprise();
  const niveau = getNiveauLicenceActif();

  const lockEl = document.getElementById("ent-lock");
  const contentEl = document.getElementById("ent-content");
  if (!lockEl || !contentEl) return;

  if (niveau === "PARTICULIER") {
    lockEl.style.display = "block";
    contentEl.style.display = "none";
    return;
  }

  lockEl.style.display = "none";
  contentEl.style.display = "block";

  if (document.getElementById("entRaisonSociale"))
    document.getElementById("entRaisonSociale").value = data.profil.raisonSociale || "";
  if (document.getElementById("entIfu"))
    document.getElementById("entIfu").value = data.profil.ifu || "";
  if (document.getElementById("entRccm"))
    document.getElementById("entRccm").value = data.profil.rccm || "";
  if (document.getElementById("entTelephone"))
    document.getElementById("entTelephone").value = data.profil.telephone || "";
  if (document.getElementById("entAdresse"))
    document.getElementById("entAdresse").value = data.profil.adresse || "";

  const btnPin = document.getElementById("btnToggleModeCaissier");
  if (btnPin) {
    btnPin.style.display =
      niveau === "BUSINESS" || niveau === "CORPORATE" ? "inline-block" : "none";
  }

  const container = document.getElementById("listeRayonsContainer");
  if (container) {
    container.innerHTML = data.rayons
      .map(
        (r) => `
      <div style="display:grid; grid-template-columns: 2fr 1fr 1fr auto; gap:6px; align-items:center; padding:8px 0; border-bottom:1px solid #E5E9F0;">
        <strong style="font-size:.85rem;">${r.nom}</strong>
        <input type="number" min="0" value="${r.recettesJour || 0}"
          placeholder="Recettes"
          oninput="mettreAJourMontantRayon('${r.id}', 'recettesJour', this.value)" />
        <input type="number" min="0" value="${r.chargesJour || 0}"
          placeholder="Charges"
          oninput="mettreAJourMontantRayon('${r.id}', 'chargesJour', this.value)" />
        <button class="del-btn" onclick="supprimerRayonOuCaisse('${r.id}')" title="Supprimer">✕</button>
      </div>`
      )
      .join("");
  }

  mettreAJourResumeConsolidationUI();
  appliquerRestrictionsModeCaissier();
}

document.addEventListener("DOMContentLoaded", () => {
  rendreInterfaceEntreprise();
});