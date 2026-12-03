/**
 * ============================================================
 * NUKI OPPASHERKENNING V1.2
 * ============================================================
 *
 * Doel:
 * - Wordt de voordeur geopend met de keypadcode (of een andere
 *   Nuki-autorisatie) van een oppas, dan zet dit script de
 *   Killswitch (oppasmodus) automatisch aan.
 *
 * Waarom via Nuki Web:
 * - De Smart Lock Ultra is via Matter aan Homey gekoppeld. Matter
 *   meldt alleen "ontgrendeld", niet wie. Het activiteitenlog van
 *   Nuki Web bevat wél de naam van de keypadcode.
 *
 * Uitvoeren:
 * - Flow: Smart Lock Ultra ontgrendeld -> dit script.
 * - Zelfde flow, tweede kaart met 1 minuut vertraging -> dit
 *   script nog een keer (vangnet als Nuki Web traag synchroniseert).
 *   Een logregel wordt nooit twee keer verwerkt.
 *
 * Vereist:
 * - Nuki Web geactiveerd voor de Smart Lock Ultra.
 * - Nuki Web API-token (web.nuki.io -> Menu -> API) met rechten
 *   om apparaten en het activiteitenlog te lezen.
 * - Homey Logic tekstvariabele "Nuki API token" met dat token.
 *
 * Argument:
 * - geen      -> controleren en zo nodig Killswitch aan
 * - dryrun    -> alleen loggen, niets schakelen
 * - diagnose  -> laatste 8 logregels van Nuki Web tonen
 */

const CFG = {

  version:
    '1.2',

  /*
   * Namen van de keypadcodes / autorisaties in Nuki.
   * Hoofdletters maken niet uit; "Carla oppas" telt ook als Carla.
   */
  babysitters: [
    'Gradarieke',
    'Carla',
    'Warda'
  ],

  tokenVariable:
    'Nuki API token',

  apiBase:
    'https://api.nuki.io',

  killswitchId:
    '8289ad2c-ac79-45be-ac3d-76f2c4e8df7e',

  /* Alleen logregels van de afgelopen zoveel seconden tellen. */
  maxAgeSeconds:
    150,

  /* Nuki Web loopt soms achter: zo vaak opnieuw kijken. */
  attempts:
    3,

  waitBetweenMs:
    6000,

  /* Nuki-acties die als "deur open" tellen: 1 unlock, 3 unlatch. */
  unlockActions: [
    1,
    3
  ],

  stateKey:
    'nuki-oppas-last-log',

  timeline:
    true
};


const argument =
  String(
    Array.isArray(args) ? args[0] : (args ?? '')
  ).trim().toLowerCase();

const dryRun =
  argument === 'dryrun' ||
  argument === 'diagnose';


function localTime(date = new Date()) {
  return date.toLocaleTimeString('nl-NL', {
    timeZone: 'Europe/Amsterdam',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit'
  });
}


function log(message) {
  console.log(`[${localTime()}] ${message}`);
}


async function timeline(text) {
  if (!CFG.timeline) return;
  if (dryRun) { log(`[DRY RUN] Timeline: ${text}`); return; }
  try {
    await Homey.flow.runFlowCardAction({
      uri: 'homey:flowcardaction:homey:manager:notifications:create_notification',
      id: 'homey:manager:notifications:create_notification',
      args: { text }
    });
  } catch (error) {
    log(`Timeline ERROR: ${error.message}`);
  }
}


async function readToken() {
  const variables = await Homey.logic.getVariables();
  const wanted = CFG.tokenVariable.toLowerCase();
  const variable = Object.values(variables || {}).find(
    v => String(v?.name || '').trim().toLowerCase() === wanted
  );
  const token = String(variable?.value || '').trim();
  return token || null;
}


async function nukiGet(token, path) {
  let response;
  try {
    response = await fetch(`${CFG.apiBase}${path}`, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json'
      }
    });
  } catch (error) {
    throw new Error(`Nuki Web niet bereikbaar: ${error.message}`);
  }
  if (response.status === 401 || response.status === 403) {
    throw new Error(`Nuki Web weigert het token voor ${path} (${response.status}); controleer token en rechten`);
  }
  if (!response.ok) {
    throw new Error(`Nuki Web ${response.status} voor ${path}`);
  }
  return response.json();
}


/*
 * Het verzamel-endpoint /smartlock/log geeft bij sommige accounts
 * niets terug; daarom per slot het log ophalen.
 */
async function fetchLog(token) {
  const locks = await nukiGet(token, '/smartlock');
  const list = Array.isArray(locks) ? locks : [];
  const entries = [];
  for (const lock of list) {
    if (!lock?.smartlockId) continue;
    const log = await nukiGet(token, `/smartlock/${lock.smartlockId}/log?limit=15`);
    if (Array.isArray(log)) entries.push(...log);
  }
  entries.sort((a, b) => Date.parse(b?.date) - Date.parse(a?.date));
  return entries;
}


function matchBabysitter(name) {
  const value = String(name || '').trim().toLowerCase();
  if (!value) return null;
  return CFG.babysitters.find(
    sitter => value.includes(sitter.toLowerCase())
  ) || null;
}


/**
 * Meest recente ontgrendeling binnen maxAgeSeconds die nog
 * niet verwerkt is.
 */
function latestUnlock(entries, lastProcessedId) {
  const now = Date.now();
  const candidates = entries
    .filter(e => CFG.unlockActions.includes(Number(e?.action)))
    .map(e => ({ ...e, time: Date.parse(e.date) }))
    .filter(e => Number.isFinite(e.time) && now - e.time <= CFG.maxAgeSeconds * 1000)
    .sort((a, b) => b.time - a.time);
  const latest = candidates[0] || null;
  if (!latest) return null;
  if (latest.id && latest.id === lastProcessedId) return { alreadyProcessed: true, entry: latest };
  return { alreadyProcessed: false, entry: latest };
}


async function turnKillswitchOn(sitter) {
  const device = await Homey.devices.getDevice({ id: CFG.killswitchId });
  const isOn = device?.capabilitiesObj?.onoff?.value === true;
  if (isOn) {
    log(`Killswitch staat al aan`);
    return false;
  }
  log(`WRITE | Killswitch: false → true`);
  if (dryRun) return true;
  await Homey.devices.setCapabilityValue({
    deviceId: CFG.killswitchId,
    capabilityId: 'onoff',
    value: true
  });
  return true;
}


log('==============================================');
log(`NUKI OPPASHERKENNING V${CFG.version}${dryRun ? ' | DRY RUN' : ''}`);
log('==============================================');

const token = await readToken();
if (!token) {
  log(`WAARSCHUWING | Logic-variabele "${CFG.tokenVariable}" ontbreekt of is leeg; niets gedaan`);
  return { success: false, reason: 'geen token' };
}

function describeEntry(e) {
  const time = Date.parse(e?.date);
  const age = Number.isFinite(time) ? Math.round((Date.now() - time) / 1000) : null;
  return `${Number.isFinite(time) ? localTime(new Date(time)) : '??'} ` +
    `(${age === null ? '?' : age + ' s geleden'}) | "${String(e?.name || '').trim() || 'onbekend'}" | ` +
    `action=${e?.action} trigger=${e?.trigger} source=${e?.source ?? '-'} state=${e?.state ?? '-'}`;
}

if (argument === 'diagnose') {
  const locks = await nukiGet(token, '/smartlock');
  const list = Array.isArray(locks) ? locks : [];
  log(`DIAGNOSE | ${list.length} slot(en) zichtbaar voor dit token`);
  list.forEach(l => log(`  slot ${l.smartlockId} | "${l.name}" | type=${l.type} | accountId=${l.accountId}`));
  const all = await nukiGet(token, '/smartlock/log?limit=15');
  log(`DIAGNOSE | verzamel-endpoint /smartlock/log: ${Array.isArray(all) ? all.length : 0} regels`);
  const entries = await fetchLog(token);
  log(`DIAGNOSE | per slot opgehaald: ${entries.length} logregels`);
  entries.slice(0, 8).forEach((e, i) => log(`  ${i + 1}. ${describeEntry(e)}`));
  return { success: true, version: CFG.version, diagnose: entries.slice(0, 8) };
}

const lastProcessedId = global.get(CFG.stateKey) || null;
let result = { success: true, version: CFG.version, matched: null, killswitchChanged: false };

for (let attempt = 1; attempt <= CFG.attempts; attempt++) {

  const entries = await fetchLog(token);
  const found = latestUnlock(entries, lastProcessedId);

  if (!found) {
    const newest = entries.find(e => CFG.unlockActions.includes(Number(e?.action)));
    log(
      `Poging ${attempt}/${CFG.attempts} | nog geen recente ontgrendeling in Nuki Web` +
      (newest ? ` | laatste: ${describeEntry(newest)}` : ` | geen ontgrendeling in de laatste ${entries.length} regels`)
    );
    if (attempt < CFG.attempts) await wait(CFG.waitBetweenMs);
    continue;
  }

  const entry = found.entry;
  const name = String(entry.name || '').trim() || 'onbekend';
  log(`Ontgrendeling ${localTime(new Date(entry.time))} | door "${name}" | action=${entry.action} trigger=${entry.trigger} source=${entry.source ?? '-'}`);

  if (found.alreadyProcessed) {
    log('Deze ontgrendeling is al verwerkt');
    result.reason = 'al verwerkt';
    break;
  }

  if (!dryRun && entry.id) global.set(CFG.stateKey, entry.id);

  const sitter = matchBabysitter(name);
  result.matched = sitter;

  if (!sitter) {
    log('Geen oppas; Killswitch ongemoeid');
    result.reason = 'geen oppas';
    break;
  }

  const changed = await turnKillswitchOn(sitter);
  result.killswitchChanged = changed;

  if (changed) {
    await timeline(`🔑 Oppas ${sitter} binnen via Nuki → Killswitch aan`);
  }
  break;
}

log(`KLAAR | oppas=${result.matched || 'geen'} | killswitch gewijzigd=${result.killswitchChanged}`);
return result;
