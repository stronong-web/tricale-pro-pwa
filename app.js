if ("serviceWorker" in navigator && window.location.protocol.startsWith("http")) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  });
}

const PARAM_A = 0.30;
const PARAM_B = 0.06;
const JOURS_ESSAI_TP = 3;
const STORAGE_KEY = "tricale_pro_mobile_db_v1";
const SECRET_OFFLINE = "LESTROISCALEBASSES";

const OFFRES = {
  TP_PROMO_3M: { nom: "Tableau Prospérité — Promo -60% (3 mois)", module: "PROSPERITE" },
  TP_ANNUEL_1A: { nom: "Tableau Prospérité — Abonnement 1 an", module: "PROSPERITE" },
  TR_PROMO_3M: { nom: "Tableau Remboursement — Promo -60% (3 mois)", module: "REMBOURSEMENT" },
  TR_ANNUEL_1A: { nom: "Tableau Remboursement — Abonnement 1 an", module: "REMBOURSEMENT" },
  PACK_COMPLET_1A: { nom: "Pack Intégral (Prospérité + Remboursement — 1 an)", module: "TOUT" },
  PACK_PME_1A: { nom: "Pack TriCale Pro PME (Jusqu'à 3 postes — 1 an)", module: "PME" },
  PACK_SUPERMARCHE_1A: { nom: "Pack Business Supermarché & Clinique (10 postes — 1 an)", module: "BUSINESS" },
  PACK_CORPORATE_1A: { nom: "Édition Corporate & Groupes Multi-Filiales (1 an)", module: "CORPORATE" }
};

const COORDONNEES_PAIEMENT =
  "Moyens de paiement TriCale Pro :\n" +
  "• MTN MoMo : +229 01 97 32 49 71\n" +
  "• MOOV Money : 01 60 99 12 14\n" +
  "• CELTIIS Cash : 01 47 49 72 52\n" +
  "• Banque ECOBANK : 0021543592\n\n" +
  "• Titulaire : Karl Strong COMLAN\n\n" +
  "Tarifs :\n" +
  "• Particuliers : 400 FCFA (3 mois) | 1 000 FCFA / an\n" +
  "• Pack PME (3 postes) : 50 000 à 150 000 FCFA / an\n" +
  "• Pack Business Supermarché : 250 000 à 600 000 FCFA / an";

const MESSAGES_PUB = [
  "🔥 1 000 FCFA/an — RÉDUCTION 60 % PENDANT 3 MOIS (400 FCFA) sur le Tableau de Remboursement !",
  "🏢 Nouveau : Espace Entreprise PME & Supermarchés (Consolidation Multi-Caisses & Code PIN Direction) !",
  "💳 MTN : +229 01 97 32 49 71 | MOOV : 01 60 99 12 14 | CELTIIS : 01 47 49 72 52 | ECOBANK : 0021543592"
];

const todayISO = () => new Date().toISOString().slice(0, 10);
const fmtFCFA = (n) => `${Math.round(n || 0).toLocaleString("fr-FR")} FCFA`;
const fmtInt = (n) => Math.round(n || 0).toLocaleString("fr-FR");

function chargerDB() {
  const brut = localStorage.getItem(STORAGE_KEY);
  if (brut) {
    try {
      const db = JSON.parse(brut);
      if (!Array.isArray(db.clesActives)) db.clesActives = [];
      if (!Array.isArray(db.licencesValidees)) db.licencesValidees = [];
      const auj = todayISO();
      if (db.derniereDateVue && auj < db.derniereDateVue) db.horlogeManipulee = true;
      else if (!db.derniereDateVue || auj > db.derniereDateVue) db.derniereDateVue = auj;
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
    licencesValidees: [],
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
// VÉRIFICATION LOCALE HORS-LIGNE (HMAC-SHA256)
// ==========================================================
async function hmacHex(payload) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(SECRET_OFFLINE),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const buf = await crypto.subtle.sign("HMAC", key, enc.encode(payload));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("")
    .toUpperCase();
}

async function verifierCleServeur(cle) {
  const cleNorm = String(cle || "").trim().toUpperCase();

  // Format 1 : clé Paywall Entreprise (TRICALE-PRO-XXXX-SIG)
  const matchPro = cleNorm.match(/^TRICALE-PRO-([A-F0-9]{4})-([A-F0-9]{4})$/);
  if (matchPro) {
    const expiration = `${new Date().getFullYear() + 1}-${todayISO().slice(5)}`;
    return {
      valide: true,
      cle: cleNorm,
      client: "ENTREPRISE",
      codeOffre: "PACK_CORPORATE_1A",
      module: "CORPORATE",
      nomOffre: OFFRES.PACK_CORPORATE_1A.nom,
      expiration,
      verifieLe: todayISO(),
      horsLigne: true
    };
  }

  // Format 2 : clé modulaire (TRICALE-OFFRE-AAAAMMJJ-SIGNATURE)
  const matchMod = cleNorm.match(/^TRICALE-([A-Z0-9_]+)-(\d{8})-([A-F0-9]{12})$/);
  if (!matchMod) {
    return { valide: false, raison: "Format de clé invalide (TRICALE-OFFRE-AAAAMMJJ-SIG ou TRICALE-PRO-XXXX-SIG)." };
  }

  const [, codeOffre, expCompact, sigRecue] = matchMod;
  const infoOffre = OFFRES[codeOffre];
  if (!infoOffre) {
    return { valide: false, raison: `Offre inconnue : ${codeOffre}` };
  }

  const expiration = `${expCompact.slice(0, 4)}-${expCompact.slice(4, 6)}-${expCompact.slice(6, 8)}`;
  if (todayISO() > expiration) {
    return { valide: false, raison: `Clé expirée le ${expiration}.` };
  }

  const appCode = String(DB.codeAppareil || "").toUpperCase();
  const sigAppareil = (await hmacHex(`${codeOffre}|${expCompact}|${appCode}`)).slice(0, 12);
  const sigGlobale = (await hmacHex(`${codeOffre}|${expCompact}|ALL`)).slice(0, 12);

  if (sigRecue !== sigAppareil && sigRecue !== sigGlobale) {
    return { valide: false, raison: "Signature invalide ou clé générée pour un autre appareil." };
  }

  return {
    valide: true,
    cle: cleNorm,
    client: "CLIENT",
    codeOffre,
    module: infoOffre.module,
    nomOffre: infoOffre.nom,
    expiration,
    verifieLe: todayISO(),
    horsLigne: true
  };
}

async function verifierDroitsUtilisateur() {
  const inst = new Date(`${DB.dateInstallation}T00:00:00`);
  const auj = new Date(`${todayISO()}T00:00:00`);
  const joursDepuisInstall = Math.floor((auj - inst) / 86400000);

  const essaiTpActif = !DB.horlogeManipulee && joursDepuisInstall >= 0 && joursDepuisInstall < JOURS_ESSAI_TP;
  const joursRestants = essaiTpActif ? Math.max(0, JOURS_ESSAI_TP - joursDepuisInstall) : 0;

  let tpActif = essaiTpActif;
  let trActif = false;
  let detailTp = essaiTpActif
    ? `Essai gratuit (${joursRestants} jour(s) restant(s) sur ${JOURS_ESSAI_TP})`
    : "Expiré (400 FCFA / 3 mois ou 1 000 FCFA / an requis)";
  let detailTr = "Verrouillé (400 FCFA / 3 mois en promo -60 % ou 1 000 FCFA / an)";

  const aujourd = todayISO();
  const modulesTousAcces = ["TOUT", "PME", "BUSINESS", "CORPORATE"];

  for (const lic of DB.licencesValidees || []) {
    if (!lic.expiration || aujourd > lic.expiration) continue;
    if (lic.module === "PROSPERITE" || modulesTousAcces.includes(lic.module)) {
      tpActif = true;
      detailTp = `Actif (${lic.nomOffre} — expire le ${lic.expiration})`;
    }
    if (lic.module === "REMBOURSEMENT" || modulesTousAcces.includes(lic.module)) {
      trActif = true;
      detailTr = `Actif (${lic.nomOffre} — expire le ${lic.expiration})`;
    }
  }
  return { tpActif, trActif, detailTp, detailTr };
}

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

function switchTab(tabId) {
  document.querySelectorAll(".tab-pane").forEach((el) => el.classList.remove("active"));
  document.querySelectorAll("nav.bottom-nav button").forEach((el) => el.classList.remove("active"));
  const pane = document.getElementById(`tab-${tabId}`);
  const navBtn = document.getElementById(`nav-${tabId}`);
  if (pane) pane.classList.add("active");
  if (navBtn) navBtn.classList.add("active");
  if (tabId === "graph") renderCharts();
  if (tabId === "ent" && typeof rendreInterfaceEntreprise === "function") {
    rendreInterfaceEntreprise();
  }
}

async function enregistrerLicenceValidee(res) {
  DB.licencesValidees = (DB.licencesValidees || []).filter((l) => l.cle !== res.cle);
  DB.licencesValidees.push(res);
  if (!DB.clesActives.includes(res.cle)) DB.clesActives.push(res.cle);
  sauvegarderDB(DB);
  const paywall = document.getElementById("globalPaywall");
  if (paywall) paywall.classList.add("unlocked");
  await rafraichirTout();
  if (typeof rendreInterfaceEntreprise === "function") rendreInterfaceEntreprise();
}

async function actionActiverCle() {
  const input = document.getElementById("entry-cle");
  const cle = (input?.value || "").trim().toUpperCase();
  if (!cle) {
    alert("Veuillez coller votre clé d'activation TRICALE-...");
    return;
  }
  const res = await verifierCleServeur(cle);
  if (!res.valide) {
    alert(`Activation impossible : ${res.raison}`);
    return;
  }
  await enregistrerLicenceValidee(res);
  if (input) input.value = "";
  alert(`Licence activée !\nOffre : ${res.nomOffre}\nExpiration : ${res.expiration}`);
}

function afficherPaiements() {
  alert(COORDONNEES_PAIEMENT);
}

function copierDemandeCle(formule = "1 000 FCFA / an") {
  const msg =
    `Bonjour Karl Strong COMLAN, je souhaite activer TriCale Pro (${formule}).\n` +
    `Mon Code Appareil : ${DB.codeAppareil}`;
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(msg).then(
      () => alert("Message copié ! Collez-le sur WhatsApp (+229 01 97 32 49 71)."),
      () => prompt("Copiez ce message :", msg)
    );
  } else {
    prompt("Copiez ce message :", msg);
  }
}

function ouvrirPopupPromo() {
  document.getElementById("modal-promo")?.classList.add("open");
}

function fermerPopupPromo() {
  document.getElementById("modal-promo")?.classList.remove("open");
}

function changerX(val) {
  DB.nbFamille = Math.max(1, Math.min(20, Number(val) || 4));
  sauvegarderDB(DB);
  rafraichirTout();
}

function ajouterLigne(type) {
  const prefix = type === "TP" ? "tp" : "tr";
  const date = document.getElementById(`${prefix}-date`)?.value || todayISO();
  const libelle = (document.getElementById(`${prefix}-libelle`)?.value || "").trim();
  const qte = Number(document.getElementById(`${prefix}-qte`)?.value) || 0;
  const ppu = Number(document.getElementById(`${prefix}-ppu`)?.value) || 0;
  const pvu = Number(document.getElementById(`${prefix}-pvu`)?.value) || 0;

  if (!libelle || qte <= 0) {
    alert("Veuillez renseigner un libellé et une quantité supérieure à 0.");
    return;
  }

  const liste = type === "TP" ? DB.lignesTP : DB.lignesTR;
  liste.push({ id: Date.now(), date, libelle, qte, ppu, pvu });
  sauvegarderDB(DB);

  ["libelle", "qte", "ppu", "pvu"].forEach((k) => {
    const el = document.getElementById(`${prefix}-${k}`);
    if (el) el.value = "";
  });
  rafraichirTout();
}

function ajouterLigneTP() { ajouterLigne("TP"); }
function ajouterLigneTR() { ajouterLigne("TR"); }

function supprimerLigneTP(id) {
  DB.lignesTP = DB.lignesTP.filter((r) => r.id !== id);
  sauvegarderDB(DB);
  rafraichirTout();
}

function supprimerLigneTR(id) {
  DB.lignesTR = DB.lignesTR.filter((r) => r.id !== id);
  sauvegarderDB(DB);
  rafraichirTout();
}

let chartInstances = {};

function renderCharts() {
  if (typeof Chart === "undefined") return;
  const calcTP = DB.lignesTP.map((r) => calculerLigneTP(r, DB.nbFamille));
  const calcTR = DB.lignesTR.map((r) => calculerLigneTR(r, DB.nbFamille));
  const sum = (arr, k) => arr.reduce((acc, it) => acc + (it[k] || 0), 0);

  const elCal = document.getElementById("chartCalebasses");
  if (elCal) {
    if (chartInstances.cal) chartInstances.cal.destroy();
    chartInstances.cal = new Chart(elCal, {
      type: "doughnut",
      data: {
        labels: ["Salaire Fixe (SF)", "Épargnes (E)", "Croissances (C)", "Bénéfice Net (BN)"],
        datasets: [{
          data: [
            sum(calcTP, "sf") + sum(calcTR, "sf"),
            sum(calcTP, "e") + sum(calcTR, "e"),
            sum(calcTP, "c") + sum(calcTR, "c"),
            sum(calcTP, "bn") + sum(calcTR, "bn")
          ],
          backgroundColor: ["#1B365D", "#2D6A4F", "#006D77", "#7F4F24"]
        }]
      },
      options: { responsive: true, maintainAspectRatio: false }
    });
  }

  const elFlux = document.getElementById("chartFlux");
  if (elFlux) {
    if (chartInstances.flux) chartInstances.flux.destroy();
    chartInstances.flux = new Chart(elFlux, {
      type: "bar",
      data: {
        labels: ["Revenus Bruts", "Dépenses", "Bénéfices Bruts", "Remb. Dettes (Mois)"],
        datasets: [{
          label: "FCFA",
          data: [
            sum(calcTP, "rb") + sum(calcTR, "rb"),
            sum(calcTP, "d") + sum(calcTR, "d"),
            sum(calcTP, "bb") + sum(calcTR, "bb"),
            sum(calcTR, "rdMois")
          ],
          backgroundColor: ["#006D77", "#9B2226", "#2D6A4F", "#7F4F24"]
        }]
      },
      options: { responsive: true, maintainAspectRatio: false }
    });
  }

  const elHist = document.getElementById("chartHistorique");
  if (elHist) {
    const parAnnee = {};
    [...calcTP, ...calcTR].forEach((r) => {
      if (!parAnnee[r.annee]) parAnnee[r.annee] = { e: 0, c: 0, rd: 0 };
      parAnnee[r.annee].e += r.e || 0;
      parAnnee[r.annee].c += r.c || 0;
      parAnnee[r.annee].rd += r.rdMois || 0;
    });
    const annees = Object.keys(parAnnee).sort();
    if (chartInstances.hist) chartInstances.hist.destroy();
    chartInstances.hist = new Chart(elHist, {
      type: "line",
      data: {
        labels: annees,
        datasets: [
          { label: "Épargnes", data: annees.map((a) => parAnnee[a].e), borderColor: "#2D6A4F" },
          { label: "Croissances", data: annees.map((a) => parAnnee[a].c), borderColor: "#006D77" },
          { label: "RD Mois", data: annees.map((a) => parAnnee[a].rd), borderColor: "#7F4F24" }
        ]
      },
      options: { responsive: true, maintainAspectRatio: false }
    });
  }
}

function exporterExcelXlsx() {
  if (typeof XLSX === "undefined") {
    alert("Module Excel non chargé.");
    return;
  }
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(DB.lignesTP.map((r) => calculerLigneTP(r, DB.nbFamille))), "Tableau_Prosperite");
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(DB.lignesTR.map((r) => calculerLigneTR(r, DB.nbFamille))), "Tableau_Remboursement");
  XLSX.writeFile(wb, `TriCale_Pro_${todayISO()}.xlsx`);
}

async function rafraichirTout() {
  const codeAppEl = document.getElementById("code-appareil");
  if (codeAppEl) codeAppEl.textContent = DB.codeAppareil;

  const inputX = document.getElementById("input-x");
  if (inputX) inputX.value = DB.nbFamille;

  const stX = document.getElementById("statut-x");
  if (stX) {
    stX.textContent = DB.nbFamille > 16
      ? "ALERTE : X > 16 dépasse la capacité du Bénéfice Net !"
      : "OK — Configuration valide";
    stX.className = DB.nbFamille > 16 ? "err" : "ok";
  }

  const droits = await verifierDroitsUtilisateur();
  const lblTp = document.getElementById("lbl-tp");
  const lblTr = document.getElementById("lbl-tr");
  if (lblTp) {
    lblTp.textContent = `• Tableau Prospérité : ${droits.detailTp}`;
    lblTp.className = `status-line ${droits.tpActif ? "ok" : "err"}`;
  }
  if (lblTr) {
    lblTr.textContent = `• Tableau Remboursement : ${droits.detailTr}`;
    lblTr.className = `status-line ${droits.trActif ? "ok" : "warn"}`;
  }

  const setLock = (prefix, actif, detail) => {
    const lock = document.getElementById(`${prefix}-lock`);
    const content = document.getElementById(`${prefix}-content`);
    const reason = document.getElementById(`${prefix}-lock-reason`);
    if (lock) lock.style.display = actif ? "none" : "block";
    if (content) content.style.display = actif ? "block" : "none";
    if (reason) reason.textContent = detail;
  };
  setLock("tp", droits.tpActif, droits.detailTp);
  setLock("tr", droits.trActif, droits.detailTr);

  const calcTP = DB.lignesTP.map((r) => calculerLigneTP(r, DB.nbFamille));
  const sumTP = (k) => calcTP.reduce((s, r) => s + (r[k] || 0), 0);
  const tpKpis = document.getElementById("tp-kpis");
  if (tpKpis) {
    tpKpis.innerHTML = `
      <div class="kpi"><span>Salaire Fixe (SF)</span><strong>${fmtFCFA(sumTP("sf"))}</strong></div>
      <div class="kpi"><span>Épargnes (E)</span><strong>${fmtFCFA(sumTP("e"))}</strong></div>
      <div class="kpi"><span>Croissances (C)</span><strong>${fmtFCFA(sumTP("c"))}</strong></div>
      <div class="kpi gold"><span>Bénéfice Net (BN)</span><strong>${fmtFCFA(sumTP("bn"))}</strong></div>
      <div class="kpi"><span>Planif. Vie (PV)</span><strong>${fmtFCFA(sumTP("pv"))}</strong></div>
      <div class="kpi"><span>Fond Trésorerie (FT)</span><strong>${fmtFCFA(sumTP("ft"))}</strong></div>
    `;
  }

  const tbodyTP = document.getElementById("tbody-tp");
  if (tbodyTP) {
    tbodyTP.innerHTML =
      calcTP.map((r) => `<tr>
        <td class="center">${r.date}</td><td class="center">${r.annee}</td><td class="left">${r.libelle}</td>
        <td>${fmtInt(r.qte)}</td><td>${fmtInt(r.ppu)}</td><td>${fmtInt(r.pvu)}</td>
        <td>${fmtInt(r.rb)}</td><td>${fmtInt(r.d)}</td><td>${fmtInt(r.bb)}</td>
        <td>${fmtInt(r.sf)}</td><td>${fmtInt(r.e)}</td><td>${fmtInt(r.c)}</td>
        <td>${fmtInt(r.bn)}</td><td>${fmtInt(r.pv)}</td><td>${fmtInt(r.ft)}</td>
        <td class="center"><button class="del-btn" onclick="supprimerLigneTP(${r.id})">✕</button></td>
      </tr>`).join("") +
      `<tr class="total-row">
        <td colspan="6" class="left">TOTAL TP</td>
        <td>${fmtInt(sumTP("rb"))}</td><td>${fmtInt(sumTP("d"))}</td><td>${fmtInt(sumTP("bb"))}</td>
        <td>${fmtInt(sumTP("sf"))}</td><td>${fmtInt(sumTP("e"))}</td><td>${fmtInt(sumTP("c"))}</td>
        <td>${fmtInt(sumTP("bn"))}</td><td>${fmtInt(sumTP("pv"))}</td><td>${fmtInt(sumTP("ft"))}</td><td></td>
      </tr>`;
  }

  const calcTR = DB.lignesTR.map((r) => calculerLigneTR(r, DB.nbFamille));
  const sumTR = (k) => calcTR.reduce((s, r) => s + (r[k] || 0), 0);
  const trKpis = document.getElementById("tr-kpis");
  if (trKpis) {
    trKpis.innerHTML = `
      <div class="kpi debt-box"><span>RD — Mois</span><strong>${fmtFCFA(sumTR("rdMois"))}</strong></div>
      <div class="kpi debt-box"><span>RD — Années (×12)</span><strong>${fmtFCFA(sumTR("rdAnnees"))}</strong></div>
      <div class="kpi"><span>Salaire Fixe (SF)</span><strong>${fmtFCFA(sumTR("sf"))}</strong></div>
      <div class="kpi"><span>Épargnes (E)</span><strong>${fmtFCFA(sumTR("e"))}</strong></div>
      <div class="kpi"><span>Croissances (C)</span><strong>${fmtFCFA(sumTR("c"))}</strong></div>
      <div class="kpi gold"><span>Fond Trésorerie (FT)</span><strong>${fmtFCFA(sumTR("ft"))}</strong></div>
    `;
  }

  const tbodyTR = document.getElementById("tbody-tr");
  if (tbodyTR) {
    tbodyTR.innerHTML =
      calcTR.map((r) => `<tr>
        <td class="center">${r.date}</td><td class="center">${r.annee}</td><td class="left">${r.libelle}</td>
        <td>${fmtInt(r.qte)}</td><td>${fmtInt(r.ppu)}</td><td>${fmtInt(r.pvu)}</td>
        <td>${fmtInt(r.rb)}</td><td>${fmtInt(r.d)}</td><td>${fmtInt(r.bb)}</td>
        <td>${fmtInt(r.rdMois)}</td><td>${fmtInt(r.rdAnnees)}</td>
        <td>${fmtInt(r.sf)}</td><td>${fmtInt(r.e)}</td><td>${fmtInt(r.c)}</td>
        <td>${fmtInt(r.bn)}</td><td>${fmtInt(r.pv)}</td><td>${fmtInt(r.ft)}</td>
        <td class="center"><button class="del-btn" onclick="supprimerLigneTR(${r.id})">✕</button></td>
      </tr>`).join("") +
      `<tr class="total-row">
        <td colspan="6" class="left">TOTAL TR</td>
        <td>${fmtInt(sumTR("rb"))}</td><td>${fmtInt(sumTR("d"))}</td><td>${fmtInt(sumTR("bb"))}</td>
        <td>${fmtInt(sumTR("rdMois"))}</td><td>${fmtInt(sumTR("rdAnnees"))}</td>
        <td>${fmtInt(sumTR("sf"))}</td><td>${fmtInt(sumTR("e"))}</td><td>${fmtInt(sumTR("c"))}</td>
        <td>${fmtInt(sumTR("bn"))}</td><td>${fmtInt(sumTR("pv"))}</td><td>${fmtInt(sumTR("ft"))}</td><td></td>
      </tr>`;
  }

  const tbodyHist = document.getElementById("tbody-hist");
  if (tbodyHist) {
    const histMap = {};
    [...calcTP, ...calcTR].forEach((r) => {
      if (!histMap[r.annee]) {
        histMap[r.annee] = { rb: 0, d: 0, bb: 0, rdMois: 0, sf: 0, e: 0, c: 0, bn: 0, pv: 0, ft: 0 };
      }
      const h = histMap[r.annee];
      Object.keys(h).forEach((k) => { h[k] += r[k] || 0; });
    });
    tbodyHist.innerHTML = Object.keys(histMap).sort().map((an) => {
      const h = histMap[an];
      return `<tr>
        <td class="center"><strong>${an}</strong></td>
        <td>${fmtInt(h.rb)}</td><td>${fmtInt(h.d)}</td><td>${fmtInt(h.bb)}</td>
        <td>${fmtInt(h.rdMois)}</td><td>${fmtInt(h.sf)}</td><td>${fmtInt(h.e)}</td>
        <td>${fmtInt(h.c)}</td><td>${fmtInt(h.bn)}</td><td>${fmtInt(h.pv)}</td><td>${fmtInt(h.ft)}</td>
      </tr>`;
    }).join("");
  }
}

document.addEventListener("DOMContentLoaded", () => {
  const tpDate = document.getElementById("tp-date");
  const trDate = document.getElementById("tr-date");
  if (tpDate) tpDate.value = todayISO();
  if (trDate) trDate.value = todayISO();

  // Connexion du Paywall de index.html en mode hors-ligne
  const btnDebloquer = document.getElementById("btnDebloquerLogiciel");
  if (btnDebloquer) {
    btnDebloquer.addEventListener("click", async () => {
      const input = document.getElementById("paywallCodeInput");
      const errEl = document.getElementById("paywallErreurMsg");
      const code = (input?.value || "").trim().toUpperCase();
      const res = await verifierCleServeur(code);
      if (!res.valide) {
        if (errEl) errEl.textContent = res.raison;
        return;
      }
      if (errEl) errEl.textContent = "";
      await enregistrerLicenceValidee(res);
    });
  }

  // Déverrouillage automatique si une licence active est déjà enregistrée
  const aujourd = todayISO();
  const licenceActive = (DB.licencesValidees || []).some((l) => l.expiration && aujourd <= l.expiration);
  if (licenceActive) {
    document.getElementById("globalPaywall")?.classList.add("unlocked");
  }

  let pubIdx = 0;
  setInterval(() => {
    pubIdx = (pubIdx + 1) % MESSAGES_PUB.length;
    const bar = document.getElementById("bandeau-pub");
    if (bar) bar.textContent = MESSAGES_PUB[pubIdx];
  }, 6000);

  rafraichirTout();
});