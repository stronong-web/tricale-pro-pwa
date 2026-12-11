if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  });
}

// Constantes identiques à generer_tricale.py
const PARAM_A = 0.30;
const PARAM_B = 0.06;
const STORAGE_KEY = "tricale_pro_mobile_db_v1";

// À remplacer par l'URL de votre Worker / API (ex. Cloudflare Worker, Netlify/Vercel Function)
const LICENCE_API_URL = "https://VOTRE-WORKER.workers.dev/api/verify-licence";

const OFFRES = {
  TP_PROMO_3M: { nom: "Tableau Prospérité — Promo -60% (3 mois)", module: "PROSPERITE" },
  TP_ANNUEL_1A: { nom: "Tableau Prospérité — Abonnement 1 an", module: "PROSPERITE" },
  TR_PROMO_3M: { nom: "Tableau Remboursement — Promo -60% (3 mois)", module: "REMBOURSEMENT" },
  TR_ANNUEL_1A: { nom: "Tableau Remboursement — Abonnement 1 an", module: "REMBOURSEMENT" },
  PACK_COMPLET_1A: { nom: "Pack Intégral (Prospérité + Remboursement — 1 an)", module: "TOUT" }
};

const COORDONNEES_PAIEMENT =
  "Moyens de paiement TriCale Pro :\n" +
  "• MTN MoMo : +229 01 97 32 49 71\n" +
  "• MOOV Money : 01 60 99 12 14\n" +
  "• CELTIIS Cash : 01 47 49 72 52\n" +
  "• Banque ECOBANK : 0021543592\n\n" +
  "• Titulaire : Karl Strong COMLAN\n\n" +
  "Tarifs :\n" +
  "• Promo -60 % (3 mois) : 400 FCFA\n" +
  "• Abonnement annuel (1 an) : 1 000 FCFA";

const MESSAGES_PUB = [
  "🔥 1 000 FCFA/an — RÉDUCTION 60 % PENDANT 3 MOIS (400 FCFA) sur le Tableau de Remboursement !",
  "✓ Inclus : RD Mois & Années ×12 + 3 Calebasses + BN/PV/FT + Historique multi-années.",
  "💳 MTN : +229 01 97 32 49 71 | MOOV : 01 60 99 12 14 | CELTIIS : 01 47 49 72 52 | ECOBANK : 0021543592 | Titulaire : Karl Strong COMLAN"
];

const todayISO = () => new Date().toISOString().slice(0, 10);
const fmtFCFA = (n) => `${Math.round(n || 0).toLocaleString("fr-FR")} FCFA`;
const fmtInt = (n) => Math.round(n || 0).toLocaleString("fr-FR");

function chargerDB() {
  const brut = localStorage.getItem(STORAGE_KEY);
  if (brut) {
    try {
      const db = JSON.parse(brut);
      if (!db.licencesValidees) db.licencesValidees = [];
      const auj = todayISO();
      if (auj < db.derniereDateVue) db.horlogeManipulee = true;
      else if (auj > db.derniereDateVue) db.derniereDateVue = auj;
      sauvegarderDB(db);
      return db;
    } catch (_e) {}
  }
  const rnd = Math.random().toString(16).slice(2, 10).toUpperCase();
  const dbInit = {
    codeAppareil: `TC-${rnd}`,
    dateInstallation: todayISO(),
    derniereDateVue: todayISO(),
    horlogeManipulee: false,
    clesActives: [],
    licencesValidees: [], // { cle, codeOffre, module, nomOffre, expiration, verifieLe }
    nbFamille: 4,
    lignesTP: [
      { id: 1, date: todayISO(), libelle: "Exemple : Laitue (lot)", qte: 50, ppu: 300, pvu: 500 }
    ],
    lignesTR: [
      { id: 1, date: todayISO(), libelle: "Exemple : Téléphone Samsung", qte: 10, ppu: 60000, pvu: 90000 }
    ]
  };
  sauvegarderDB(dbInit);
  return dbInit;
}

function sauvegarderDB(db) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
}

let DB = chargerDB();

// ==========================================================
// VÉRIFICATION CÔTÉ SERVEUR (AUCUNE SECRET_KEY CÔTÉ CLIENT)
// ==========================================================
async function verifierCleServeur(cle) {
  if (!cle || !cle.trim().toUpperCase().startsWith("TRICALE-")) {
    return { valide: false, raison: "Format de clé invalide" };
  }
  const cleNorm = cle.trim().toUpperCase();

  if (!LICENCE_API_URL || LICENCE_API_URL.includes("VOTRE-WORKER")) {
    return {
      valide: false,
      raison: "Service de licence non configuré (déployez votre Worker et renseignez LICENCE_API_URL)"
    };
  }

  try {
    const res = await fetch(LICENCE_API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        cle: cleNorm,
        codeAppareil: DB.codeAppareil
      })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.valide) {
      return { valide: false, raison: data.raison || "Clé refusée ou déjà utilisée sur un autre appareil" };
    }
    const infoOffre = OFFRES[data.codeOffre] || {
      nom: data.nomOffre || data.codeOffre,
      module: data.module || "PROSPERITE"
    };
    return {
      valide: true,
      cle: cleNorm,
      client: data.client || "CLIENT",
      codeOffre: data.codeOffre,
      module: infoOffre.module,
      nomOffre: infoOffre.nom,
      expiration: data.expiration,
      verifieLe: todayISO()
    };
  } catch (_e) {
    // Repli hors ligne : uniquement si la clé a déjà été validée par le serveur sur cet appareil
    const cache = (DB.licencesValidees || []).find((l) => l.cle === cleNorm);
    if (cache && todayISO() <= cache.expiration) {
      return { ...cache, valide: true, horsLigne: true };
    }
    return { valide: false, raison: "Connexion requise pour vérifier la clé" };
  }
}

async function verifierDroitsUtilisateur() {
  const inst = new Date(DB.dateInstallation + "T00:00:00");
  const auj = new Date(todayISO() + "T00:00:00");
  const joursDepuisInstall = Math.floor((auj - inst) / 86400000);

  const essaiTpActif = !DB.horlogeManipulee && joursDepuisInstall >= 0 && joursDepuisInstall < 30;
  const joursRestants = essaiTpActif ? Math.max(0, 30 - joursDepuisInstall) : 0;

  let tpActif = essaiTpActif;
  let trActif = false;
  let detailTp = essaiTpActif
    ? `Essai gratuit (${joursRestants} jour(s) restant(s) sur 30)`
    : "Expiré (400 FCFA / 3 mois ou 1 000 FCFA / an requis)";
  let detailTr = "Verrouillé (400 FCFA / 3 mois en promo -60 % ou 1 000 FCFA / an)";

  const aujourd = todayISO();
  for (const lic of DB.licencesValidees || []) {
    if (!lic.expiration || aujourd > lic.expiration) continue;
    if (lic.module === "PROSPERITE" || lic.module === "TOUT") {
      tpActif = true;
      detailTp = `Actif (${lic.nomOffre} — expire le ${lic.expiration})`;
    }
    if (lic.module === "REMBOURSEMENT" || lic.module === "TOUT") {
      trActif = true;
      detailTr = `Actif (${lic.nomOffre} — expire le ${lic.expiration})`;
    }
  }
  return { tpActif, trActif, detailTp, detailTr };
}

// ==========================================================
// FORMULES EXACTES DE generer_tricale.py
// ==========================================================
function calculerLigneTP(row, x) {
  const annee = row.date ? Number(row.date.slice(0, 4)) : new Date().getFullYear();
  const rb = row.pvu * row.qte;
  const d = row.ppu * row.qte;
  const bb = rb - d;
  const sf = (bb * PARAM_A) / 3;
  const e = (bb * PARAM_A) / 3;
  const c = (bb * PARAM_A) / 3;
  const bn = bb - (sf + e + c);
  const pv = bn * PARAM_B * x;
  const ft = bn - pv;
  return { ...row, annee, rb, d, bb, sf, e, c, bn, pv, ft };
}

function calculerLigneTR(row, x) {
  const annee = row.date ? Number(row.date.slice(0, 4)) : new Date().getFullYear();
  const rb = row.pvu * row.qte;
  const d = row.ppu * row.qte;
  const bb = rb - d;
  const rdMois = bb * PARAM_A * (2 / 3);
  const rdAnnees = rdMois * 12;
  const partCalebasses = (bb * PARAM_A * (1 / 3)) / 3;
  const sf = partCalebasses;
  const e = partCalebasses;
  const c = partCalebasses;
  const bn = bb - (rdMois + sf + e + c);
  const pv = bn * PARAM_B * x;
  const ft = bn - pv;
  return { ...row, annee, rb, d, bb, rdMois, rdAnnees, sf, e, c, bn, pv, ft };
}

// ==========================================================
// NAVIGATION & RENDU UI
// ==========================================================
function switchTab(tabId) {
  document.querySelectorAll(".tab-pane").forEach((el) => el.classList.remove("active"));
  document.querySelectorAll("nav.bottom-nav button").forEach((el) => el.classList.remove("active"));
  document.getElementById(`tab-${tabId}`).classList.add("active");
  document.getElementById(`nav-${tabId}`).classList.add("active");
  if (tabId === "graph") renderCharts();
}

async function rafraichirTout() {
  document.getElementById("code-appareil").textContent = DB.codeAppareil;
  document.getElementById("input-x").value = DB.nbFamille;

  const stX = document.getElementById("statut-x");
  if (DB.nbFamille > 16) {
    stX.textContent = "ALERTE : X > 16 dépasse la capacité du Bénéfice Net !";
    stX.className = "err";
  } else {
    stX.textContent = "OK — Configuration valide";
    stX.className = "ok";
  }

  const droits = await verifierDroitsUtilisateur();
  const lblTp = document.getElementById("lbl-tp");
  const lblTr = document.getElementById("lbl-tr");
  lblTp.textContent = `• Tableau Prospérité : ${droits.detailTp}`;
  lblTp.className = `status-line ${droits.tpActif ? "ok" : "err"}`;
  lblTr.textContent = `• Tableau Remboursement : ${droits.detailTr}`;
  lblTr.className = `status-line ${droits.trActif ? "ok" : "warn"}`;

  document.getElementById("tp-lock").style.display = droits.tpActif ? "none" : "block";
  document.getElementById("tp-content").style.display = droits.tpActif ? "block" : "none";
  document.getElementById("tp-lock-reason").textContent = droits.detailTp;

  document.getElementById("tr-lock").style.display = droits.trActif ? "none" : "block";
  document.getElementById("tr-content").style.display = droits.trActif ? "block" : "none";
  document.getElementById("tr-lock-reason").textContent = droits.detailTr;

  renderTP();
  renderTR();
  renderHistorique();
}

function renderTP() {
  const rows = DB.lignesTP.map((r) => calculerLigneTP(r, DB.nbFamille));
  const tot = rows.reduce(
    (acc, r) => {
      acc.qte += r.qte; acc.rb += r.rb; acc.d += r.d; acc.bb += r.bb;
      acc.sf += r.sf; acc.e += r.e; acc.c += r.c; acc.bn += r.bn;
      acc.pv += r.pv; acc.ft += r.ft;
      return acc;
    },
    { qte: 0, rb: 0, d: 0, bb: 0, sf: 0, e: 0, c: 0, bn: 0, pv: 0, ft: 0 }
  );

  document.getElementById("tp-kpis").innerHTML = `
    <div class="kpi"><span>Revenus Brut (RB)</span><strong>${fmtFCFA(tot.rb)}</strong></div>
    <div class="kpi"><span>Dépense (D)</span><strong>${fmtFCFA(tot.d)}</strong></div>
    <div class="kpi"><span>Bénéfices Brut (BB)</span><strong>${fmtFCFA(tot.bb)}</strong></div>
    <div class="kpi gold"><span>Salaire Fixe (SF)</span><strong>${fmtFCFA(tot.sf)}</strong></div>
    <div class="kpi gold"><span>Épargnes (E)</span><strong>${fmtFCFA(tot.e)}</strong></div>
    <div class="kpi gold"><span>Croissances (C)</span><strong>${fmtFCFA(tot.c)}</strong></div>
    <div class="kpi"><span>Bénéfices Net (BN)</span><strong>${fmtFCFA(tot.bn)}</strong></div>
    <div class="kpi"><span>Planif. Vie (PV)</span><strong>${fmtFCFA(tot.pv)}</strong></div>
    <div class="kpi"><span>Fond Trésorerie (FT)</span><strong>${fmtFCFA(tot.ft)}</strong></div>
  `;

  const tbody = document.getElementById("tbody-tp");
  tbody.innerHTML =
    `<tr class="total-row">
      <td class="left">TOTAL GÉNÉRAL</td><td class="center">—</td><td class="center">—</td>
      <td>${fmtInt(tot.qte)}</td><td class="center">—</td><td class="center">—</td>
      <td>${fmtFCFA(tot.rb)}</td><td>${fmtFCFA(tot.d)}</td><td>${fmtFCFA(tot.bb)}</td>
      <td>${fmtFCFA(tot.sf)}</td><td>${fmtFCFA(tot.e)}</td><td>${fmtFCFA(tot.c)}</td>
      <td>${fmtFCFA(tot.bn)}</td><td>${fmtFCFA(tot.pv)}</td><td>${fmtFCFA(tot.ft)}</td><td>—</td>
    </tr>` +
    rows
      .map(
        (r) => `<tr>
          <td class="center">${r.date}</td><td class="center">${r.annee}</td><td class="left">${r.libelle}</td>
          <td>${fmtInt(r.qte)}</td><td>${fmtFCFA(r.ppu)}</td><td>${fmtFCFA(r.pvu)}</td>
          <td>${fmtFCFA(r.rb)}</td><td>${fmtFCFA(r.d)}</td><td>${fmtFCFA(r.bb)}</td>
          <td>${fmtFCFA(r.sf)}</td><td>${fmtFCFA(r.e)}</td><td>${fmtFCFA(r.c)}</td>
          <td>${fmtFCFA(r.bn)}</td><td>${fmtFCFA(r.pv)}</td><td>${fmtFCFA(r.ft)}</td>
          <td class="center"><button class="del-btn" onclick="supprimerLigne('TP', ${r.id})">Suppr.</button></td>
        </tr>`
      )
      .join("");
}

function renderTR() {
  const rows = DB.lignesTR.map((r) => calculerLigneTR(r, DB.nbFamille));
  const tot = rows.reduce(
    (acc, r) => {
      acc.qte += r.qte; acc.rb += r.rb; acc.d += r.d; acc.bb += r.bb;
      acc.rdMois += r.rdMois; acc.rdAnnees += r.rdAnnees;
      acc.sf += r.sf; acc.e += r.e; acc.c += r.c;
      acc.bn += r.bn; acc.pv += r.pv; acc.ft += r.ft;
      return acc;
    },
    { qte: 0, rb: 0, d: 0, bb: 0, rdMois: 0, rdAnnees: 0, sf: 0, e: 0, c: 0, bn: 0, pv: 0, ft: 0 }
  );

  document.getElementById("tr-kpis").innerHTML = `
    <div class="kpi debt-box"><span>RD — Mois</span><strong>${fmtFCFA(tot.rdMois)}</strong></div>
    <div class="kpi debt-box"><span>RD — Années (×12)</span><strong>${fmtFCFA(tot.rdAnnees)}</strong></div>
    <div class="kpi"><span>Bénéfices Brut (BB)</span><strong>${fmtFCFA(tot.bb)}</strong></div>
    <div class="kpi gold"><span>Salaire Fixe (SF)</span><strong>${fmtFCFA(tot.sf)}</strong></div>
    <div class="kpi gold"><span>Épargnes (E)</span><strong>${fmtFCFA(tot.e)}</strong></div>
    <div class="kpi gold"><span>Croissances (C)</span><strong>${fmtFCFA(tot.c)}</strong></div>
    <div class="kpi"><span>Bénéfices Net (BN)</span><strong>${fmtFCFA(tot.bn)}</strong></div>
    <div class="kpi"><span>Planif. Vie (PV)</span><strong>${fmtFCFA(tot.pv)}</strong></div>
    <div class="kpi"><span>Fond Trésorerie (FT)</span><strong>${fmtFCFA(tot.ft)}</strong></div>
  `;

  const tbody = document.getElementById("tbody-tr");
  tbody.innerHTML =
    `<tr class="total-row">
      <td class="left">TOTAL GÉNÉRAL</td><td class="center">—</td><td class="center">—</td>
      <td>${fmtInt(tot.qte)}</td><td class="center">—</td><td class="center">—</td>
      <td>${fmtFCFA(tot.rb)}</td><td>${fmtFCFA(tot.d)}</td><td>${fmtFCFA(tot.bb)}</td>
      <td>${fmtFCFA(tot.rdMois)}</td><td>${fmtFCFA(tot.rdAnnees)}</td>
      <td>${fmtFCFA(tot.sf)}</td><td>${fmtFCFA(tot.e)}</td><td>${fmtFCFA(tot.c)}</td>
      <td>${fmtFCFA(tot.bn)}</td><td>${fmtFCFA(tot.pv)}</td><td>${fmtFCFA(tot.ft)}</td><td>—</td>
    </tr>` +
    rows
      .map(
        (r) => `<tr>
          <td class="center">${r.date}</td><td class="center">${r.annee}</td><td class="left">${r.libelle}</td>
          <td>${fmtInt(r.qte)}</td><td>${fmtFCFA(r.ppu)}</td><td>${fmtFCFA(r.pvu)}</td>
          <td>${fmtFCFA(r.rb)}</td><td>${fmtFCFA(r.d)}</td><td>${fmtFCFA(r.bb)}</td>
          <td>${fmtFCFA(r.rdMois)}</td><td>${fmtFCFA(r.rdAnnees)}</td>
          <td>${fmtFCFA(r.sf)}</td><td>${fmtFCFA(r.e)}</td><td>${fmtFCFA(r.c)}</td>
          <td>${fmtFCFA(r.bn)}</td><td>${fmtFCFA(r.pv)}</td><td>${fmtFCFA(r.ft)}</td>
          <td class="center"><button class="del-btn" onclick="supprimerLigne('TR', ${r.id})">Suppr.</button></td>
        </tr>`
      )
      .join("");
}

function consoliderHistorique() {
  const tpRows = DB.lignesTP.map((r) => calculerLigneTP(r, DB.nbFamille));
  const trRows = DB.lignesTR.map((r) => calculerLigneTR(r, DB.nbFamille));
  const annees = new Set([
    new Date().getFullYear(),
    ...tpRows.map((r) => r.annee),
    ...trRows.map((r) => r.annee)
  ]);

  return Array.from(annees)
    .sort((a, b) => a - b)
    .map((an) => {
      const fTp = tpRows.filter((r) => r.annee === an);
      const fTr = trRows.filter((r) => r.annee === an);
      const sum = (arr, k) => arr.reduce((s, x) => s + (x[k] || 0), 0);
      return {
        annee: an,
        rb: sum(fTp, "rb") + sum(fTr, "rb"),
        d: sum(fTp, "d") + sum(fTr, "d"),
        bb: sum(fTp, "bb") + sum(fTr, "bb"),
        rdMois: sum(fTr, "rdMois"),
        sf: sum(fTp, "sf") + sum(fTr, "sf"),
        e: sum(fTp, "e") + sum(fTr, "e"),
        c: sum(fTp, "c") + sum(fTr, "c"),
        bn: sum(fTp, "bn") + sum(fTr, "bn"),
        pv: sum(fTp, "pv") + sum(fTr, "pv"),
        ft: sum(fTp, "ft") + sum(fTr, "ft")
      };
    });
}

function renderHistorique() {
  const hist = consoliderHistorique();
  document.getElementById("tbody-hist").innerHTML = hist
    .map(
      (h) => `<tr>
        <td class="center"><strong>${h.annee}</strong></td>
        <td>${fmtFCFA(h.rb)}</td><td>${fmtFCFA(h.d)}</td><td>${fmtFCFA(h.bb)}</td>
        <td>${fmtFCFA(h.rdMois)}</td><td>${fmtFCFA(h.sf)}</td><td>${fmtFCFA(h.e)}</td>
        <td>${fmtFCFA(h.c)}</td><td>${fmtFCFA(h.bn)}</td><td>${fmtFCFA(h.pv)}</td><td>${fmtFCFA(h.ft)}</td>
      </tr>`
    )
    .join("");
}

let charts = {};
function renderCharts() {
  if (typeof Chart === "undefined") return;
  const hist = consoliderHistorique();
  const tot = hist.reduce(
    (a, h) => {
      a.rb += h.rb; a.d += h.d; a.bb += h.bb; a.rdMois += h.rdMois;
      a.sf += h.sf; a.e += h.e; a.c += h.c; a.bn += h.bn;
      return a;
    },
    { rb: 0, d: 0, bb: 0, rdMois: 0, sf: 0, e: 0, c: 0, bn: 0 }
  );

  Object.values(charts).forEach((ch) => ch && ch.destroy());

  charts.calebasses = new Chart(document.getElementById("chartCalebasses"), {
    type: "doughnut",
    data: {
      labels: ["Salaire Fixe (SF)", "Épargnes (E)", "Croissances (C)", "Remboursement (RD)", "Bénéfice Net (BN)"],
      datasets: [{
        data: [tot.sf, tot.e, tot.c, tot.rdMois, Math.max(0, tot.bn)],
        backgroundColor: ["#006D77", "#2D6A4F", "#FFE66D", "#7F4F24", "#1B365D"]
      }]
    },
    options: { responsive: true, maintainAspectRatio: false }
  });

  charts.flux = new Chart(document.getElementById("chartFlux"), {
    type: "bar",
    data: {
      labels: ["Revenus Bruts", "Dépenses", "Bénéfices Bruts", "Bénéfices Nets"],
      datasets: [{
        label: "Montant (FCFA)",
        data: [tot.rb, tot.d, tot.bb, tot.bn],
        backgroundColor: ["#1B365D", "#9B2226", "#006D77", "#2D6A4F"]
      }]
    },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } } }
  });

  charts.hist = new Chart(document.getElementById("chartHistorique"), {
    type: "line",
    data: {
      labels: hist.map((h) => h.annee),
      datasets: [
        { label: "Épargnes", data: hist.map((h) => h.e), borderColor: "#2D6A4F", tension: 0.25 },
        { label: "Croissances", data: hist.map((h) => h.c), borderColor: "#006D77", tension: 0.25 },
        { label: "RD Mois", data: hist.map((h) => h.rdMois), borderColor: "#7F4F24", tension: 0.25 }
      ]
    },
    options: { responsive: true, maintainAspectRatio: false }
  });
}

function changerX(val) {
  DB.nbFamille = Math.max(1, Number(val || 1));
  sauvegarderDB(DB);
  rafraichirTout();
}

function ajouterLigneTP() {
  const date = document.getElementById("tp-date").value || todayISO();
  const libelle = document.getElementById("tp-libelle").value.trim();
  const qte = Number(document.getElementById("tp-qte").value || 0);
  const ppu = Number(document.getElementById("tp-ppu").value || 0);
  const pvu = Number(document.getElementById("tp-pvu").value || 0);
  if (!libelle || qte <= 0) {
    alert("Veuillez saisir un libellé et une quantité valide.");
    return;
  }
  DB.lignesTP.push({ id: Date.now(), date, libelle, qte, ppu, pvu });
  sauvegarderDB(DB);
  document.getElementById("tp-libelle").value = "";
  document.getElementById("tp-qte").value = "";
  document.getElementById("tp-ppu").value = "";
  document.getElementById("tp-pvu").value = "";
  rafraichirTout();
}

function ajouterLigneTR() {
  const date = document.getElementById("tr-date").value || todayISO();
  const libelle = document.getElementById("tr-libelle").value.trim();
  const qte = Number(document.getElementById("tr-qte").value || 0);
  const ppu = Number(document.getElementById("tr-ppu").value || 0);
  const pvu = Number(document.getElementById("tr-pvu").value || 0);
  if (!libelle || qte <= 0) {
    alert("Veuillez saisir un libellé et une quantité valide.");
    return;
  }
  DB.lignesTR.push({ id: Date.now(), date, libelle, qte, ppu, pvu });
  sauvegarderDB(DB);
  document.getElementById("tr-libelle").value = "";
  document.getElementById("tr-qte").value = "";
  document.getElementById("tr-ppu").value = "";
  document.getElementById("tr-pvu").value = "";
  rafraichirTout();
}

function supprimerLigne(type, id) {
  if (type === "TP") DB.lignesTP = DB.lignesTP.filter((r) => r.id !== id);
  else DB.lignesTR = DB.lignesTR.filter((r) => r.id !== id);
  sauvegarderDB(DB);
  rafraichirTout();
}

async function actionActiverCle() {
  const cle = document.getElementById("entry-cle").value.trim().toUpperCase();
  if (!cle.startsWith("TRICALE-")) {
    alert("Collez une clé officielle au format TRICALE-... fournie après paiement.");
    return;
  }
  const res = await verifierCleServeur(cle);
  if (!res.valide) {
    alert(`Clé invalide : ${res.raison}`);
    return;
  }
  if (!DB.clesActives.includes(cle)) DB.clesActives.push(cle);
  DB.licencesValidees = (DB.licencesValidees || []).filter((l) => l.cle !== cle);
  DB.licencesValidees.push({
    cle,
    codeOffre: res.codeOffre,
    module: res.module,
    nomOffre: res.nomOffre,
    expiration: res.expiration,
    verifieLe: res.verifieLe
  });
  sauvegarderDB(DB);
  document.getElementById("entry-cle").value = "";
  alert(`Activation réussie !\n${res.nomOffre}\nValide jusqu'au : ${res.expiration}`);
  rafraichirTout();
}

function afficherPaiements() {
  alert(COORDONNEES_PAIEMENT);
}

function copierDemandeCle(offreSuggeree = "[400 FCFA / 3 mois -60% OU 1 000 FCFA / an]") {
  const texte =
    "Bonjour, je souhaite activer TriCale Pro.\n" +
    `Code appareil : ${DB.codeAppareil}\n` +
    `Offre choisie : ${offreSuggeree}\n` +
    "Référence de paiement : [MTN +229 0197324971 / MOOV 0160991214 / CELTIIS 0147497252 / ECOBANK 0021543592]";
  if (navigator.clipboard) navigator.clipboard.writeText(texte);
  alert("Le message de demande de clé (avec votre code appareil) est copié !");
}

function ouvrirPopupPromo() {
  document.getElementById("modal-promo").classList.add("open");
}
function fermerPopupPromo() {
  document.getElementById("modal-promo").classList.remove("open");
}

async function exporterExcelXlsx() {
  const droits = await verifierDroitsUtilisateur();
  if (!droits.tpActif && !droits.trActif) {
    alert(COORDONNEES_PAIEMENT);
    return;
  }
  if (typeof XLSX === "undefined") {
    alert("Module Excel hors ligne en cours de chargement. Réessayez dans un instant.");
    return;
  }
  const wb = XLSX.utils.book_new();
  const tpData = DB.lignesTP.map((r) => {
    const c = calculerLigneTP(r, DB.nbFamille);
    return {
      Date: c.date, Année: c.annee, Libellé: c.libelle, QTE: c.qte, PPU: c.ppu, PVU: c.pvu,
      RB: c.rb, Dépense: c.d, BB: c.bb, SF: c.sf, Épargnes: c.e, Croissances: c.c,
      BN: c.bn, PV: c.pv, FT: c.ft
    };
  });
  const trData = DB.lignesTR.map((r) => {
    const c = calculerLigneTR(r, DB.nbFamille);
    return {
      Date: c.date, Année: c.annee, Libellé: c.libelle, QTE: c.qte, PPU: c.ppu, PVU: c.pvu,
      RB: c.rb, Dépense: c.d, BB: c.bb, "RD Mois": c.rdMois, "RD Années": c.rdAnnees,
      SF: c.sf, Épargnes: c.e, Croissances: c.c, BN: c.bn, PV: c.pv, FT: c.ft
    };
  });
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(tpData), "Prosperite");
  if (droits.trActif) XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(trData), "Remboursement");
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(consoliderHistorique()), "Historique_Suivi");
  XLSX.writeFile(wb, "Mon_Entreprise_TriCale_Pro.xlsx");
}

let idxPub = 0;
setInterval(() => {
  idxPub = (idxPub + 1) % MESSAGES_PUB.length;
  document.getElementById("bandeau-pub").textContent = MESSAGES_PUB[idxPub];
}, 6000);

document.getElementById("tp-date").value = todayISO();
document.getElementById("tr-date").value = todayISO();
rafraichirTout();