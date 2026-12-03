/**
 * 8 to 8 — Google Sheet de secours.
 *
 * À coller dans Extensions › Apps Script de la feuille « 8 to 8 · Sauvegarde course ».
 * Puis lancer `setup` une fois (menu 8 to 8 › Installer). Ensuite, `sync` tourne seul chaque minute.
 *
 * Sens unique : la feuille lit l'application (GET /api/backup), elle ne lui écrit jamais rien.
 * L'adresse et la clé vivent dans les propriétés du script, jamais dans une cellule.
 * Le script n'écrit que les colonnes brutes : les colonnes calculées sont des formules, pour que la
 * saisie à la main continue de fonctionner quand la case « Synchro automatique » est décochée.
 */

// ───────────────────────── Disposition ─────────────────────────

var FIRST_ROW = 6;
var STINT_ROWS = 120;
var RUNNER_ROWS = 12;
var NAVY = '#000064';
var YELLOW = '#ffe600';
var DASHBOARD = 'Tableau de bord';
var META_COL = 'AE'; // colonne masquée : 1 dernière synchro, 2 erreur, 3 statut, 4 heure de fin, 5 km depuis le dernier tour, 6 id équipe, 7 lignes de tours
var FOLDER = '8to8 sauvegardes';

// ───────────────────────── Fonctions pures (testées) ─────────────────────────

/** « Tapis 3 · Atlas Runners », sans caractères qui gêneraient une formule, 30 caractères au plus. */
function teamTabName(t) {
  var name = String(t.name || '').replace(/[\[\]'*?:\/\\]/g, '').trim();
  return ('Tapis ' + t.treadmill + ' · ' + name).slice(0, 30).trim();
}

/** Tableau 1, colonnes brutes : [Tour, Heure saisie, Chiffre tapis, Ajustement, Coureur, Saisi par, Statut, Photo, Heure n°]. */
function roundValues(t) {
  return t.rounds.map(function (r) {
    return [r.due, r.time, r.display === null ? '' : r.display, r.display === null ? '' : r.adjust, r.runner, r.by, r.status, r.photo, r.hour];
  });
}

/** Tableau 2, colonnes brutes : [Coureur, Dossard, Début, Chiffre début, Fin, Chiffre fin, Ajustement]. */
function stintValues(t) {
  return t.stints.map(function (s) {
    return [s.runner, s.bib, s.start, s.startDisplay === null ? '' : s.startDisplay, s.end, s.endDisplay === null ? '' : s.endDisplay, s.adjust];
  });
}

/** Tableau 3, colonnes brutes : [Coureur, Dossard, Minimum (min)]. */
function runnerValues(t) {
  return t.runners.map(function (r) {
    return [r.name, r.bib, r.minMinutes];
  });
}

/** Km ajoutés au tour : chiffre − dernier chiffre rempli au-dessus + ajustement. */
function addedKmFormula(row) {
  if (row === FIRST_ROW) return '=IF(C' + row + '="","",D' + row + ')';
  var above = 'C$' + FIRST_ROW + ':C' + (row - 1);
  return '=IF(C' + row + '="","",C' + row + '-IFERROR(LOOKUP(2,1/(' + above + '<>""),' + above + '),C' + row + ')+D' + row + ')';
}

/** Une réponse qu'on accepte d'écrire : au moins une équipe, chacune avec ses trois listes. */
function isUsable(json) {
  if (!json || typeof json !== 'object' || !Array.isArray(json.teams) || json.teams.length === 0) return false;
  return json.teams.every(function (t) {
    return t && typeof t.id === 'string' && Array.isArray(t.rounds) && t.rounds.length > 0 && Array.isArray(t.stints) && Array.isArray(t.runners);
  });
}

/** Nombre de tours remplis dans toute la réponse. */
function filledCount(json) {
  return json.teams.reduce(function (n, t) {
    return n + t.rounds.filter(function (r) { return r.display !== null; }).length;
  }, 0);
}

/** Ligne de la feuille du dernier tour rempli par la synchro (5 s'il n'y en a aucun). */
function lastFilledRow(t) {
  var last = FIRST_ROW - 1;
  t.rounds.forEach(function (r, i) { if (r.display !== null) last = FIRST_ROW + i; });
  return last;
}

/**
 * Total km de l'onglet. Les km courus depuis le dernier tour (AE5, venus de l'app) ne comptent que tant
 * qu'aucun tour n'a été rempli sous la ligne AE8 : un tour saisi à la main les contient déjà.
 */
function totalFormula(lastRow) {
  return '=ROUND(SUM(E' + FIRST_ROW + ':E' + lastRow + ')+IF(COUNT(INDIRECT("C"&(' + META_COL + '8+1)&":C' + lastRow + '"))>0,0,' + META_COL + '5),2)';
}

/** Ce qui, dans la réponse, change l'onglet d'une équipe (sans l'heure de la lecture). */
function teamSignature(t, json) {
  return JSON.stringify([t, json.status, json.end]);
}

/** Message d'écart quand le total de la feuille ne retombe pas sur celui de l'app ('' si tout va bien). */
function totalsMessage(rows) {
  var bad = rows.filter(function (r) { return typeof r.sheet !== 'number' || Math.abs(r.sheet - r.app) > 0.01; });
  if (!bad.length) return '';
  return 'écart feuille/app : ' + bad.map(function (r) { return r.name + ' (feuille ' + r.sheet + ' km, app ' + r.app + ' km)'; }).join(', ');
}

/** Un seul courriel par panne : au troisième échec de suite. */
function failureAlert(count) {
  return count === 3;
}

function quote(name) {
  return "'" + name + "'";
}

/** Bandeau de fraîcheur : `meta` = colonne où se trouvent l'heure de synchro (ligne 1) et l'erreur (ligne 2). */
function bannerFormula(meta) {
  var at = '(' + meta + '$1/86400000+DATE(1970,1,1))';
  return '=IF(' + meta + '$1="","Jamais synchronisé","Mis à jour à "&TEXT(' + at + ',"HH:MM")&" · il y a "&ROUND((NOW()-' + at + ')*1440)&" min")' +
    '&IF(' + meta + '$2="",""," · ⚠ "&' + meta + '$2)';
}

function staleRule(meta) {
  var at = '($' + meta + '$1/86400000+DATE(1970,1,1))';
  return '=OR($' + meta + '$1="",(NOW()-' + at + ')*1440>3,$' + meta + '$2<>"")';
}

// ───────────────────────── Menu et installation ─────────────────────────

function onOpen() {
  SpreadsheetApp.getUi().createMenu('8 to 8')
    .addItem('Installer / réparer', 'setup')
    .addItem('Synchroniser maintenant', 'sync')
    .addItem('Accepter une course vide (après répétition)', 'acceptEmpty')
    .addToUi();
}

function setup() {
  var ui = SpreadsheetApp.getUi();
  var props = PropertiesService.getScriptProperties();
  var url = props.getProperty('BACKUP_URL');
  var key = props.getProperty('BACKUP_KEY');
  var askUrl = ui.prompt('8 to 8', "Adresse de la sauvegarde (laisser vide pour garder l'actuelle)\n" + (url || 'https://…/api/backup'), ui.ButtonSet.OK_CANCEL);
  if (askUrl.getSelectedButton() !== ui.Button.OK) return;
  if (askUrl.getResponseText().trim()) url = askUrl.getResponseText().trim();
  var askKey = ui.prompt('8 to 8', "Clé de la sauvegarde (laisser vide pour garder l'actuelle)", ui.ButtonSet.OK_CANCEL);
  if (askKey.getSelectedButton() !== ui.Button.OK) return;
  if (askKey.getResponseText().trim()) key = askKey.getResponseText().trim();
  if (!url || !key) { ui.alert('Adresse et clé obligatoires.'); return; }
  props.setProperties({ BACKUP_URL: url, BACKUP_KEY: key });

  var res = fetchBackup_();
  if (!res.json) { ui.alert('Lecture impossible : ' + res.error); return; }
  if (emptyRaceRefused_(res.json)) {
    ui.alert("L'application renvoie une course sans relevé alors que la feuille en contient : rien n'a été modifié. Si c'est voulu (après une répétition), utilisez le menu « Accepter une course vide ».");
    return;
  }

  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  var ss = SpreadsheetApp.getActive();
  forgetSignatures_();
  ss.setSpreadsheetTimeZone('Etc/GMT'); // la course est à l'heure GMT (Maroc, 19 déc. 2026)
  ss.setRecalculationInterval(SpreadsheetApp.RecalculationInterval.ON_CHANGE_AND_MINUTE);
  res.json.teams.forEach(function (t) { teamSheet_(ss, t, res.json); });
  buildDashboard_(ss, res.json);
  ss.getSheets().forEach(function (sh) { if (sh.getName() === 'Feuille 1' || sh.getName() === 'Sheet1') ss.deleteSheet(sh); });

  ScriptApp.getProjectTriggers().forEach(function (tr) {
    if (tr.getHandlerFunction() === 'sync') ScriptApp.deleteTrigger(tr);
  });
  ScriptApp.newTrigger('sync').timeBased().everyMinutes(1).create();
  lock.releaseLock();
  var t0 = Date.now();
  sync();
  var took = Math.round((Date.now() - t0) / 100) / 10;
  ui.alert('Installé. La feuille se met à jour chaque minute (une synchro a pris ' + took + ' s).');
}

/** Après une répétition remise à zéro : autorise à nouveau une course sans relevé. */
function acceptEmpty() {
  PropertiesService.getScriptProperties().deleteProperty('FILLED');
  forgetSignatures_();
  sync();
}

// ───────────────────────── Synchronisation ─────────────────────────

function sync() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(0)) return;
  var ss = SpreadsheetApp.getActive();
  try {
    var dash = ss.getSheetByName(DASHBOARD);
    if (dash && dash.getRange('B2').getValue() !== true) return; // saisie à la main : on ne touche à rien

    var res = fetchBackup_();
    if (!res.json) { fail_(ss, res.error); return; }
    var json = res.json;

    // Jamais de feuille vidée par une course vide : il faut le confirmer par le menu.
    if (emptyRaceRefused_(json)) {
      fail_(ss, "l'application renvoie une course sans relevé — feuille gardée telle quelle (menu 8 to 8 › Accepter une course vide)");
      return;
    }
    var props = PropertiesService.getScriptProperties();
    var filled = filledCount(json);
    if (filled > 0) props.setProperty('FILLED', String(filled));

    // Peu de lectures et rien d'écrit quand une équipe n'a pas changé : le quota de Google
    // (90 min de script par jour sur un compte gratuit) doit tenir toute la journée.
    var sheets = teamSheets_(ss);
    var created = false;
    json.teams.forEach(function (t) {
      var sh = sheets[t.id];
      var sig = digest_(teamSignature(t, json));
      if (!sh) { sheets[t.id] = teamSheet_(ss, t, json); created = true; props.setProperty('SIG_' + t.id, sig); return; }
      if (sh.getName() !== teamTabName(t)) sh.setName(teamTabName(t));
      if (props.getProperty('SIG_' + t.id) === sig) return;
      writeTeam_(sh, t, json);
      props.setProperty('SIG_' + t.id, sig);
    });
    if (created || !dash) buildDashboard_(ss, json);
    dash = ss.getSheetByName(DASHBOARD);

    // Contrôle : le total de chaque onglet doit retomber sur celui de l'app.
    SpreadsheetApp.flush();
    var check = totalsMessage(json.teams.map(function (t) {
      return { name: teamTabName(t), sheet: sheets[t.id].getRange('B3').getValue(), app: t.totalKm };
    }));
    json.teams.forEach(function (t) { sheets[t.id].getRange(META_COL + '1:' + META_COL + '2').setValues([[json.generatedAt], [check]]); });
    dash.getRange('Z1:Z2').setValues([[json.generatedAt], [check]]);
    props.setProperty('FAILS', '0');

    hourlyCopy_(ss, json);
  } catch (e) {
    fail_(ss, 'erreur du script (' + String(e && e.message || e).slice(0, 120) + ')');
  } finally {
    lock.releaseLock();
  }
}

/** Échec : message dans les bandeaux, et un courriel à l'organisateur au troisième échec de suite. */
function fail_(ss, message) {
  try { writeError_(ss, message); } catch (e) { /* le courriel part quand même */ }
  var props = PropertiesService.getScriptProperties();
  var count = Number(props.getProperty('FAILS') || 0) + 1;
  props.setProperty('FAILS', String(count));
  if (failureAlert(count)) {
    MailApp.sendEmail(Session.getEffectiveUser().getEmail(), '8 to 8 : la sauvegarde Google Sheet ne se met plus à jour',
      'Trois échecs de suite. Dernier message : ' + message + '\n\nFeuille : ' + ss.getUrl());
  }
}

function emptyRaceRefused_(json) {
  return filledCount(json) === 0 && Number(PropertiesService.getScriptProperties().getProperty('FILLED') || 0) > 0;
}

function forgetSignatures_() {
  var props = PropertiesService.getScriptProperties();
  props.getKeys().forEach(function (k) { if (k.indexOf('SIG_') === 0) props.deleteProperty(k); });
}

function digest_(text) {
  return Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, text, Utilities.Charset.UTF_8));
}

/** Les onglets de tapis, par identifiant d'équipe (une lecture par onglet). */
function teamSheets_(ss) {
  var map = {};
  ss.getSheets().forEach(function (sh) {
    if (sh.getName() === DASHBOARD) return;
    var id = sh.getRange(META_COL + '6').getValue();
    if (id) map[id] = sh;
  });
  return map;
}

function fetchBackup_() {
  var props = PropertiesService.getScriptProperties();
  var url = props.getProperty('BACKUP_URL');
  var key = props.getProperty('BACKUP_KEY');
  if (!url || !key) return { error: 'non installé (menu 8 to 8 › Installer)' };
  try {
    var r = UrlFetchApp.fetch(url, { headers: { 'x-backup-key': key }, muteHttpExceptions: true, followRedirects: true });
    var code = r.getResponseCode();
    var json = null;
    try { json = JSON.parse(r.getContentText()); } catch (e) { json = null; }
    if (code !== 200) return { error: 'réponse ' + code + (json && json.error ? ' (' + json.error + ')' : '') };
    if (!isUsable(json)) return { error: 'réponse sans équipe ou incomplète' };
    return { json: json };
  } catch (e) {
    return { error: 'application injoignable (' + String(e && e.message || e).slice(0, 80) + ')' };
  }
}

/** Erreur dans le bandeau de chaque onglet ; les chiffres restent ceux de la dernière bonne lecture. */
function writeError_(ss, message) {
  var text = String(message).slice(0, 200);
  ss.getSheets().forEach(function (sh) {
    if (sh.getName() === DASHBOARD) sh.getRange('Z2').setValue(text);
    else if (sh.getRange(META_COL + '6').getValue()) sh.getRange(META_COL + '2').setValue(text);
  });
}

function findTeamSheet_(ss, teamId) {
  var sheets = ss.getSheets();
  for (var i = 0; i < sheets.length; i++) {
    if (sheets[i].getName() !== DASHBOARD && sheets[i].getRange(META_COL + '6').getValue() === teamId) return sheets[i];
  }
  return null;
}

// ───────────────────────── Onglet d'un tapis ─────────────────────────

function teamSheet_(ss, t, json) {
  var sh = findTeamSheet_(ss, t.id);
  if (!sh) {
    var dash = ss.getSheetByName(DASHBOARD);
    sh = ss.insertSheet(teamTabName(t), dash ? dash.getIndex() - 1 : ss.getSheets().length);
  }
  layoutTeam_(sh, t);
  writeTeam_(sh, t, json);
  return sh;
}

function layoutTeam_(sh, t) {
  var n = t.rounds.length;
  var last = FIRST_ROW + n - 1;
  sh.setTabColor(t.color || NAVY);
  sh.setHiddenGridlines(true);

  // Bandeau et en-tête
  sh.getRange('A1:K1').merge().setFormula(bannerFormula(META_COL)).setFontWeight('bold').setFontColor('#ffffff').setBackground(NAVY);
  sh.getRange('A2').setFontSize(18).setFontWeight('bold').setFontColor(NAVY);
  sh.getRange('F2').setValue('Tapis').setFontColor('#666666');
  sh.getRange('I2').setValue('Arbitres').setFontColor('#666666');
  sh.getRange('A3').setValue('Total km').setFontWeight('bold');
  sh.getRange('B3').setFormula(totalFormula(last))
    .setFontSize(16).setFontWeight('bold').setBackground(YELLOW).setNumberFormat('0.00');
  sh.getRange('F3').setValue('En cours').setFontColor('#666666');
  sh.getRange('I3').setValue('depuis').setFontColor('#666666');

  // Heures écrites en texte « HH:MM » : les formules les lisent avec TIMEVALUE.
  sh.getRange('A' + FIRST_ROW + ':B' + last).setNumberFormat('@');
  sh.getRange('O' + FIRST_ROW + ':O' + (FIRST_ROW + STINT_ROWS - 1)).setNumberFormat('@');
  sh.getRange('Q' + FIRST_ROW + ':Q' + (FIRST_ROW + STINT_ROWS - 1)).setNumberFormat('@');
  sh.getRange('J3').setNumberFormat('@');
  sh.getRange(META_COL + '4').setNumberFormat('@');

  // Titres des trois tableaux
  [['A4', 'Tours de 15 min'], ['M4', 'Relais'], ['W4', 'Par coureur']].forEach(function (x) {
    sh.getRange(x[0]).setValue(x[1]).setFontWeight('bold').setFontColor(NAVY).setFontSize(12);
  });
  var head = function (a1, labels) {
    sh.getRange(a1).setValues([labels]).setFontWeight('bold').setBackground(NAVY).setFontColor('#ffffff').setWrap(true);
  };
  head('A5:K5', ['Tour', 'Heure saisie', 'Chiffre tapis (km)', 'Ajustement (km)', 'Km ajoutés', 'Coureur', 'Saisi par', 'Statut', 'Photo', 'Heure n°', 'Cumul (km)']);
  head('M5:U5', ['Coureur', 'Dossard', 'Début', 'Chiffre début', 'Fin', 'Chiffre fin', 'Ajustement', 'Km', 'Durée (min)']);
  head('W5:AC5', ['Coureur', 'Dossard', 'Minimum (min)', 'Km', 'Temps (min)', 'Relais', 'Sous le minimum']);

  // Formules du tableau 1
  var added = [], cumul = [];
  for (var r = FIRST_ROW; r <= last; r++) {
    added.push([addedKmFormula(r)]);
    cumul.push(['=IF(E' + r + '="","",ROUND(SUM(E$' + FIRST_ROW + ':E' + r + '),2))']);
  }
  sh.getRange('E' + FIRST_ROW + ':E' + last).setFormulas(added).setNumberFormat('0.00').setBackground('#fffbd6');
  sh.getRange('K' + FIRST_ROW + ':K' + last).setFormulas(cumul).setNumberFormat('0.00');
  sh.getRange('C' + FIRST_ROW + ':D' + last).setNumberFormat('0.00');

  // Formules du tableau 2
  var lastStint = FIRST_ROW + STINT_ROWS - 1;
  var km = [], dur = [];
  for (var s = FIRST_ROW; s <= lastStint; s++) {
    km.push(['=IF(OR(P' + s + '="",R' + s + '=""),"",ROUND(R' + s + '-P' + s + '+S' + s + ',2))']);
    dur.push(['=IF(O' + s + '="","",ROUND((IF(Q' + s + '="",MIN(MOD(NOW(),1),TIMEVALUE($' + META_COL + '$4)),TIMEVALUE(Q' + s + '))-TIMEVALUE(O' + s + '))*1440,0))']);
  }
  sh.getRange('T' + FIRST_ROW + ':T' + lastStint).setFormulas(km).setNumberFormat('0.00').setBackground('#fffbd6');
  sh.getRange('U' + FIRST_ROW + ':U' + lastStint).setFormulas(dur).setBackground('#fffbd6');
  sh.getRange('P' + FIRST_ROW + ':S' + lastStint).setNumberFormat('0.00');

  // Formules du tableau 3
  var lastRunner = FIRST_ROW + RUNNER_ROWS - 1;
  var st = '$M$' + FIRST_ROW + ':$M$' + lastStint;
  var per = [];
  for (var p = FIRST_ROW; p <= lastRunner; p++) {
    per.push([
      '=IF(W' + p + '="","",ROUND(SUMIF(' + st + ',W' + p + ',$T$' + FIRST_ROW + ':$T$' + lastStint + '),2))',
      '=IF(W' + p + '="","",SUMIF(' + st + ',W' + p + ',$U$' + FIRST_ROW + ':$U$' + lastStint + '))',
      '=IF(W' + p + '="","",COUNTIF(' + st + ',W' + p + '))',
      '=IF(W' + p + '="","",IF(AA' + p + '<Y' + p + ',"Oui","Non"))',
    ]);
  }
  sh.getRange('Z' + FIRST_ROW + ':AC' + lastRunner).setFormulas(per).setBackground('#fffbd6');
  sh.getRange('Z' + FIRST_ROW + ':Z' + lastRunner).setNumberFormat('0.00');

  // Mises en forme conditionnelles
  var rows = sh.getRange('A' + FIRST_ROW + ':K' + last);
  var status = sh.getRange('H' + FIRST_ROW + ':H' + last);
  var under = sh.getRange('AC' + FIRST_ROW + ':AC' + lastRunner);
  sh.setConditionalFormatRules([
    SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied(staleRule(META_COL)).setBackground('#c62828').setRanges([sh.getRange('A1:K1')]).build(),
    SpreadsheetApp.newConditionalFormatRule()
      .whenFormulaSatisfied('=AND($A' + FIRST_ROW + '<>"Départ",$C' + FIRST_ROW + '="",$' + META_COL + '$3<>"before",TIMEVALUE($A' + FIRST_ROW + ')<=MOD(NOW(),1))')
      .setBackground('#f8c4c4').setRanges([rows]).build(),
    SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo('douteux').setBackground('#ffb74d').setRanges([status]).build(),
    SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo('en attente').setBackground('#fff59d').setRanges([status]).build(),
    SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo('annulé').setFontColor('#888888').setStrikethrough(true).setRanges([status]).build(),
    SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo('Oui').setBackground('#f8c4c4').setRanges([under]).build(),
  ]);

  sh.setFrozenRows(5);
  sh.setColumnWidths(1, 11, 92);
  sh.setColumnWidth(6, 140);
  sh.setColumnWidth(9, 70);
  sh.setColumnWidths(12, 1, 24);
  sh.setColumnWidths(13, 9, 88);
  sh.setColumnWidth(13, 140);
  sh.setColumnWidths(22, 1, 24);
  sh.setColumnWidth(23, 140);
  sh.hideColumns(10); // Heure n°, utile au tableau de bord
  sh.hideColumns(31); // AE : données techniques
  sh.getRange(META_COL + '7').setValue(n);
}

function writeTeam_(sh, t, json) {
  var n = t.rounds.length;
  if (Number(sh.getRange(META_COL + '7').getValue()) !== n) layoutTeam_(sh, t); // le nombre de tours a changé

  var rv = roundValues(t);
  var last = FIRST_ROW + n - 1;
  sh.getRange('A' + FIRST_ROW + ':D' + last).setValues(rv.map(function (r) { return r.slice(0, 4); }));
  sh.getRange('F' + FIRST_ROW + ':J' + last).setValues(rv.map(function (r) { return r.slice(4, 9); }));

  writeBlock_(sh, 'M', 'S', stintValues(t), STINT_ROWS);
  writeBlock_(sh, 'W', 'Y', runnerValues(t), RUNNER_ROWS);

  sh.getRange('A2').setValue(t.name);
  sh.getRange('G2').setValue(t.treadmill);
  sh.getRange('J2').setValue(t.referees);
  sh.getRange('G3').setValue(t.currentRunner);
  sh.getRange('J3').setValue(t.since);
  sh.getRange(META_COL + '3:' + META_COL + '6').setValues([[json.status], [json.end], [t.sinceLastRoundKm], [t.id]]);
  sh.getRange(META_COL + '8').setValue(lastFilledRow(t));
}

/** Écrit les lignes et vide les lignes brutes en trop (jamais les colonnes de formules). */
function writeBlock_(sh, fromCol, toCol, values, capacity) {
  var rows = values.slice(0, capacity);
  var range = sh.getRange(fromCol + FIRST_ROW + ':' + toCol + (FIRST_ROW + capacity - 1));
  range.clearContent();
  if (rows.length) sh.getRange(fromCol + FIRST_ROW + ':' + toCol + (FIRST_ROW + rows.length - 1)).setValues(rows);
}

// ───────────────────────── Tableau de bord ─────────────────────────

function buildDashboard_(ss, json) {
  var dash = ss.getSheetByName(DASHBOARD);
  var sync = true;
  if (dash) { sync = dash.getRange('B2').getValue() === true; dash.clear(); dash.getCharts().forEach(function (c) { dash.removeChart(c); }); }
  else dash = ss.insertSheet(DASHBOARD, ss.getSheets().length);
  dash.setConditionalFormatRules([]);
  dash.getRange('B2').clearDataValidations();
  ss.setActiveSheet(dash);
  ss.moveActiveSheet(ss.getSheets().length);
  dash.setHiddenGridlines(true);
  dash.setTabColor(YELLOW);

  var tabs = json.teams.map(function (t) { return findTeamSheet_(ss, t.id); }).filter(function (s) { return s; }).map(function (s) { return quote(s.getName()); });
  var n = tabs.length;

  dash.getRange('A1:H1').merge().setFormula(bannerFormula('Z')).setFontWeight('bold').setFontColor('#ffffff').setBackground(NAVY);
  dash.getRange('A2').setValue('Synchro automatique').setFontWeight('bold');
  dash.getRange('B2').insertCheckboxes().setValue(sync);
  dash.getRange('C2').setValue('Décochée : la feuille n’est plus réécrite, saisissez à la main dans les onglets.').setFontColor('#666666');

  // Classement
  dash.getRange('A4').setValue('Classement').setFontWeight('bold').setFontColor(NAVY).setFontSize(12);
  dash.getRange('A5:G5').setValues([['Tapis', 'Équipe', 'Total km', 'Rang', 'Écart au 1er (km)', 'Coureur en cours', 'Arbitres']])
    .setFontWeight('bold').setBackground(NAVY).setFontColor('#ffffff');
  var rank = [];
  var top = 6, bottom = 6 + n - 1;
  tabs.forEach(function (tab, i) {
    var r = top + i;
    rank.push(['=' + tab + '!G2', '=' + tab + '!A2', '=' + tab + '!B3', '=RANK(C' + r + ',C$' + top + ':C$' + bottom + ')',
      '=ROUND(MAX(C$' + top + ':C$' + bottom + ')-C' + r + ',2)', '=' + tab + '!G3', '=' + tab + '!J2']);
  });
  if (n) dash.getRange('A' + top + ':G' + bottom).setFormulas(rank);
  dash.getRange('C' + top + ':C' + bottom).setNumberFormat('0.00').setFontWeight('bold').setBackground(YELLOW);

  // Grille heure par heure
  var g = bottom + 3;
  var hours = Math.max.apply(null, json.teams[0].rounds.map(function (r) { return r.hour; }));
  var startH = Number(String(json.start).slice(0, 2));
  dash.getRange('A' + (g - 1)).setValue('Km par heure').setFontWeight('bold').setFontColor(NAVY).setFontSize(12);
  var header = [['Heure'].concat(tabs.map(function (tab) { return '=' + tab + '!A2'; }))];
  dash.getRange(g, 1, 1, n + 1).setFormulas(header).setFontWeight('bold').setBackground(NAVY).setFontColor('#ffffff');
  var grid = [];
  for (var h = 1; h <= hours; h++) {
    var label = pad_((startH + h - 1) % 24) + 'h–' + pad_((startH + h) % 24) + 'h';
    grid.push([label].concat(tabs.map(function (tab) {
      return '=ROUND(SUMIF(' + tab + '!$J$' + FIRST_ROW + ':$J,' + h + ',' + tab + '!$E$' + FIRST_ROW + ':$E),2)';
    })));
  }
  if (hours > 0) {
    dash.getRange(g + 1, 1, hours, 1).setValues(grid.map(function (r) { return [r[0]]; }));
    dash.getRange(g + 1, 2, hours, n).setFormulas(grid.map(function (r) { return r.slice(1); })).setNumberFormat('0.00');
    var chart = dash.newChart().asColumnChart()
      .addRange(dash.getRange(g, 1, hours + 1, n + 1))
      .setNumHeaders(1)
      .setOption('title', 'Km par heure et par équipe')
      .setPosition(g, n + 3, 0, 0)
      .setOption('width', 720).setOption('height', 360)
      .build();
    dash.insertChart(chart);
  }

  // Tous les coureurs
  var c = g + hours + 3;
  dash.getRange('A' + (c - 1)).setValue('Tous les coureurs').setFontWeight('bold').setFontColor(NAVY).setFontSize(12);
  dash.getRange('A' + c + ':H' + c).setValues([['Équipe', 'Coureur', 'Dossard', 'Minimum (min)', 'Km', 'Temps (min)', 'Relais', 'Sous le minimum']])
    .setFontWeight('bold').setBackground(NAVY).setFontColor('#ffffff');
  var rr = FIRST_ROW + RUNNER_ROWS - 1;
  var parts = tabs.map(function (tab) {
    var w = tab + '!$W$' + FIRST_ROW + ':$W$' + rr;
    return 'IFERROR(FILTER(HSTACK(' + tab + '!$A$2&LEFT(' + w + ',0),' + tab + '!$W$' + FIRST_ROW + ':$AC$' + rr + '),' + w + '<>""),HSTACK("","","","","","","",""))';
  });
  if (n) dash.getRange('A' + (c + 1)).setFormula('=IFERROR(LET(v,VSTACK(' + parts.join(',') + '),SORT(FILTER(v,CHOOSECOLS(v,2)<>""),5,FALSE)),"")');

  dash.getRange('Z1:Z2').setValues([[json.generatedAt], ['']]);
  dash.hideColumns(26);
  dash.setColumnWidths(1, 8, 120);
  dash.setColumnWidth(2, 170);
  dash.setFrozenRows(2);
  dash.setConditionalFormatRules([
    SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied(staleRule('Z')).setBackground('#c62828').setRanges([dash.getRange('A1:H1')]).build(),
    SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo('Oui').setBackground('#f8c4c4').setRanges([dash.getRange('H' + (c + 1) + ':H' + (c + 80))]).build(),
  ]);
}

function pad_(n) {
  return (n < 10 ? '0' : '') + n;
}

// ───────────────────────── Copie horaire ─────────────────────────

/** Une copie par heure pendant la course, et une dernière à l'arrivée. */
function hourlyCopy_(ss, json) {
  if (json.status !== 'running' && json.status !== 'paused' && json.status !== 'finished') return;
  var props = PropertiesService.getScriptProperties();
  // Une copie par heure (date et heure, pour ne pas confondre avec une répétition), plus une à l'arrivée.
  var stamp = json.status === 'finished' ? 'fin ' + json.end : new Date(json.generatedAt).toISOString().slice(0, 13);
  if (props.getProperty('LAST_COPY') === stamp) return;
  var it = DriveApp.getFoldersByName(FOLDER);
  var folder = it.hasNext() ? it.next() : DriveApp.createFolder(FOLDER);
  var name = ss.getName() + ' — ' + Utilities.formatDate(new Date(json.generatedAt), 'Etc/GMT', 'yyyy-MM-dd HH:mm');
  DriveApp.getFileById(ss.getId()).makeCopy(name, folder);
  props.setProperty('LAST_COPY', stamp);
}
