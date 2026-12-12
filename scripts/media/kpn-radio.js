/**
 * ============================================================
 * KPN RADIO V1.0
 * ============================================================
 *
 * Doel:
 * - Het KPN TV+ kastje (Sagemcom DIW7022) snel naar een
 *   radiozender sturen via de Homey Android TV-app.
 *
 * Waarom een script:
 * - Losse flowkaarten per cijfer zijn te traag: het kastje
 *   wacht maar kort op het volgende cijfer. Dit script stuurt
 *   de cijfers direct na elkaar.
 *
 * Argument:
 * - zendernummer, bijvoorbeeld 810 (standaard: CFG.defaultChannel)
 *
 * Flow:
 * - Harmony activiteit "Radio" gestart -> KPN-kastje aanzetten
 *   (als het uit stond) -> dit script met argument 810.
 */

const CFG = {

  version:
    '1.0',

  defaultChannel:
    '810',

  /* Naam van het apparaat in Homey (deel van de naam is genoeg). */
  deviceName:
    'KPN',

  /* Driver van de Homey Android TV-app. */
  driverMatch:
    'com.android.tv',

  /* Pauze tussen cijfers in ms (0 = zo snel mogelijk). */
  gapMs:
    150,

  /* Na de cijfers op OK drukken? */
  pressOk:
    false
};


function log(message) {
  const time = new Date().toLocaleTimeString('nl-NL', {
    timeZone: 'Europe/Amsterdam'
  });
  console.log(`[${time}] ${message}`);
}


const rawArg =
  Array.isArray(args) ? args[0] : args;

const channel =
  String(rawArg ?? '').replace(/\D/g, '') ||
  CFG.defaultChannel;


const devices =
  Object.values(await Homey.devices.getDevices());

const device =
  devices.find(d =>
    String(d.driverId || d.driverUri || '').includes(CFG.driverMatch) &&
    String(d.name || '').toLowerCase().includes(CFG.deviceName.toLowerCase())
  ) ||
  devices.find(d =>
    String(d.driverId || d.driverUri || '').includes(CFG.driverMatch)
  );

if (!device) {
  throw new Error('Geen Android TV-apparaat gevonden in Homey');
}


const cardId =
  `homey:device:${device.id}:press_key`;


/*
 * De keuzelijst van de kaart verwacht een object { key: ... }.
 * Werkt dat niet, dan wordt de platte waarde geprobeerd.
 */
let argStyle =
  null;

async function pressKey(key) {

  const styles =
    argStyle
      ? [argStyle]
      : ['object', 'string'];

  let lastError = null;

  for (const style of styles) {
    try {
      await Homey.flow.runFlowCardAction({
        id: cardId,
        args: {
          option:
            style === 'object'
              ? { key }
              : key
        }
      });
      argStyle = style;
      return;
    } catch (error) {
      lastError = error;
    }
  }

  throw lastError;
}


log(`KPN RADIO V${CFG.version} | ${device.name} | zender ${channel}`);

const started = Date.now();

for (const digit of channel) {
  await pressKey(`key_digit_${digit}`);
  if (CFG.gapMs > 0) await wait(CFG.gapMs);
}

if (CFG.pressOk) {
  await pressKey('key_confirm');
}

log(`KLAAR | ${channel} verstuurd in ${Date.now() - started} ms`);

return {
  success: true,
  channel,
  device: device.name,
  ms: Date.now() - started
};
