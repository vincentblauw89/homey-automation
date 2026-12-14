// ============================================================
// HOMEY CONTROL CENTER
// Cloudflare Worker with Airzone integration - Dashboard V2.23
// Adres: https://home.vincentblauw.nl/dashboard
// Cron Trigger: */15 * * * * (auto-verbruik)
//
// Required Cloudflare bindings:
// - HOMEY_CLIENT_ID
// - HOMEY_CLIENT_SECRET
// - HOMEY_KV
//
// Routes:
// - /            (-> /dashboard, of /auth/login als Homey niet gekoppeld is)
// - /status
// - /dashboard
// - /api/dashboard
// - /api/devices
// - /api/zones
// - /api/logic
// - /api/homeys
// - /api/session
// - /api/car
// - /api/car/debug
// - /auth/login
// - /auth/callback
// - /auth/status
// - /auth/logout
// - /cache/clear
// ============================================================


// ============================================================
// 1. CONFIGURATION
// ============================================================

// Vaste adres van het dashboard. Inloggen bij Homey (/auth/login) gebeurt
// altijd via dit adres; deze callback moet in de Homey API-client staan.
const PUBLIC_ORIGIN =
  "https://home.vincentblauw.nl";

const REDIRECT_URI =
  PUBLIC_ORIGIN + "/auth/callback";

const HOMEY_AUTHORIZE_URL =
  "https://api.athom.com/oauth2/authorise";

const HOMEY_TOKEN_URL =
  "https://api.athom.com/oauth2/token";

const HOMEY_USER_URL =
  "https://api.athom.com/user/me";

const HOMEY_DELEGATION_URL =
  "https://api.athom.com/delegation/token?audience=homey";

const PATH_DEVICES =
  "/api/manager/devices/device";

const PATH_ZONES =
  "/api/manager/zones/zone";

const PATH_LOGIC =
  "/api/manager/logic/variable";

const PATH_FLOWS =
  "/api/manager/flow/flow";

const OAUTH_TOKEN_KEY =
  "homey_oauth_tokens";

const HOMEY_SESSION_KEY =
  "homey_session";

const DASHBOARD_CACHE_KEY =
  "homey_dashboard_with_airzone_v1";

const TOKEN_REFRESH_MARGIN_MS =
  5 * 60 * 1000;

const DASHBOARD_CACHE_FRESH_MS =
  30 * 1000;

const DASHBOARD_CACHE_STALE_MS =
  15 * 60 * 1000;

const WEATHER_CACHE_KEY =
  "open_meteo_hoorn_1625rc_v2";

const WEATHER_CACHE_FRESH_MS =
  30 * 60 * 1000;

const WEATHER_CACHE_STALE_MS =
  6 * 60 * 60 * 1000;

const OPEN_METEO = {
  location: "Hoorn",
  area: "1625 RC",
  latitude: 52.6425,
  longitude: 5.0597,
  timezone: "Europe/Amsterdam",
  forecastDays: 5
};

// Exact Quick Action identifiers discovered from Homey.
const QUICK_ACTION_COOKING_FLOW_ID =
  "d1704a9a-85ef-49da-a1a4-613d2b9155bb";

const QUICK_ACTION_COOKING_SCENE = {
  id: "MgVNQ5Q21ChKzGj",
  bridgeId: "ecb5fafffe131fa6",
  name: "Koken scène"
};

const KILLSWITCH_DEVICE_ID =
  "8289ad2c-ac79-45be-ac3d-76f2c4e8df7e";


// ============================================================
// 2. AIRZONE CONFIGURATION
// ============================================================

const AIRZONE = {

  devices: {

    master: {
      id:
        "748dc15f-8ce0-48af-a658-f679acc7e8f4",
      label:
        "Master"
    },

    abel: {
      id:
        "a10c5a80-b5ca-461a-a9ce-2640f0a52a30",
      label:
        "Abel"
    },

    hugo: {
      id:
        "e2c377d5-a86e-4d65-9d66-16898a41a03e",
      label:
        "Hugo"
    },

    bathroom: {
      id:
        "137c8071-ef8d-492e-b99a-25bb26619fa6",
      label:
        "Badkamer"
    }
  },

  logicNames: {
    vacation:
      "Vakantie",

    mode:
      "Airzone modus",

    winterActive:
      "Airzone Winter actief",

    masterCycle:
      "Airzone Master verwarmcyclus",

    timeline:
      "Airzone Timeline bericht",

    push:
      "Airzone Push bericht"
  },

  schedule: {
    master:
      "18:00 - 06:00",

    bedrooms:
      "18:00 - 07:30",

    bathroom:
      "18:00 - 07:30"
  },

  thresholds: {

    master: {
      startBelow:
        15.0,
      stopAt:
        17.0,
      target:
        17.0
    },

    bedrooms: {
      startBelow:
        16.7,
      stopAt:
        17.2,
      target:
        17.0
    },

    bathroom: {
      startBelow:
        19.7,
      stopAt:
        20.2,
      target:
        20.0
    },

    vacation: {
      startBelow:
        12.0,
      stopAt:
        12.5,
      target:
        12.5
    }
  }
};


// ============================================================
// 3. RESPONSE HELPERS
// ============================================================

function textResponse(
  text,
  status = 200,
  extraHeaders = {}
) {

  return new Response(
    text,
    {
      status,

      headers: {
        "Content-Type":
          "text/plain; charset=UTF-8",

        "Cache-Control":
          "no-store, no-cache, must-revalidate",

        "X-Content-Type-Options":
          "nosniff",

        ...extraHeaders
      }
    }
  );
}


function jsonResponse(
  data,
  status = 200
) {

  return new Response(
    JSON.stringify(
      data,
      null,
      2
    ),
    {
      status,

      headers: {
        "Content-Type":
          "application/json; charset=UTF-8",

        "Cache-Control":
          "no-store, no-cache, must-revalidate",

        "X-Content-Type-Options":
          "nosniff"
      }
    }
  );
}


function htmlResponse(
  html,
  status = 200
) {

  return new Response(
    html,
    {
      status,

      headers: {
        "Content-Type":
          "text/html; charset=UTF-8",

        "Cache-Control":
          "no-store",

        "X-Content-Type-Options":
          "nosniff",

        "Referrer-Policy":
          "no-referrer"
      }
    }
  );
}


// ============================================================
// 4. GENERAL HELPERS
// ============================================================

function getConfigurationError(env) {

  const missing = [];

  if (!env.HOMEY_CLIENT_ID) {
    missing.push(
      "HOMEY_CLIENT_ID"
    );
  }

  if (!env.HOMEY_CLIENT_SECRET) {
    missing.push(
      "HOMEY_CLIENT_SECRET"
    );
  }

  if (!env.HOMEY_KV) {
    missing.push(
      "HOMEY_KV"
    );
  }

  if (!missing.length) {
    return null;
  }

  return (
    "Missing Cloudflare configuration: " +
    missing.join(", ")
  );
}


function normalizeName(value) {

  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}


function objectValues(rawData) {

  if (!rawData) {
    return [];
  }

  if (Array.isArray(rawData)) {
    return rawData;
  }

  if (
    typeof rawData === "object"
  ) {

    return Object.entries(
      rawData
    ).map(
      ([key, item]) => ({
        ...item,

        id:
          item?.id ||
          item?._id ||
          key
      })
    );
  }

  return [];
}


function safeJsonParse(value) {

  if (
    typeof value !== "string" ||
    !value.trim()
  ) {
    return null;
  }

  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}


function isFiniteNumber(value) {

  return (
    value !== null &&
    value !== undefined &&
    Number.isFinite(
      Number(value)
    )
  );
}


function getCookie(
  request,
  name
) {

  const cookieHeader =
    request.headers.get(
      "Cookie"
    ) || "";

  const match =
    cookieHeader
      .split(";")
      .map(
        value => value.trim()
      )
      .find(
        value =>
          value.startsWith(
            `${name}=`
          )
      );

  if (!match) {
    return null;
  }

  return decodeURIComponent(
    match.substring(
      name.length + 1
    )
  );
}


async function parseJsonResponse(
  response
) {

  const text =
    await response.text();

  if (!text) {
    return null;
  }

  try {
    return JSON.parse(text);
  } catch {
    throw new Error(
      "Expected JSON but received: " +
      text.substring(
        0,
        300
      )
    );
  }
}


// ============================================================
// 5. OAUTH TOKEN STORAGE
// ============================================================

async function loadOAuthTokens(env) {

  const stored =
    await env.HOMEY_KV.get(
      OAUTH_TOKEN_KEY
    );

  if (!stored) {
    return null;
  }

  try {
    return JSON.parse(stored);
  } catch {
    throw new Error(
      "Stored Homey OAuth token data is invalid."
    );
  }
}


async function saveOAuthTokens(
  env,
  tokenData
) {

  const existing =
    await loadOAuthTokens(env);

  const now =
    Date.now();

  const expiresIn =
    Number(
      tokenData.expires_in ||
      existing?.expires_in ||
      3600
    );

  const storedTokens = {

    token_type:
      tokenData.token_type ||
      existing?.token_type ||
      "bearer",

    access_token:
      tokenData.access_token,

    refresh_token:
      tokenData.refresh_token ||
      existing?.refresh_token ||
      null,

    expires_in:
      expiresIn,

    obtained_at:
      now,

    expires_at:
      now +
      expiresIn * 1000
  };

  await env.HOMEY_KV.put(
    OAUTH_TOKEN_KEY,
    JSON.stringify(
      storedTokens
    )
  );

  return storedTokens;
}


async function deleteOAuthTokens(env) {

  await env.HOMEY_KV.delete(
    OAUTH_TOKEN_KEY
  );
}


// ============================================================
// 6. HOMEY SESSION STORAGE
// ============================================================

async function loadHomeySession(env) {

  const stored =
    await env.HOMEY_KV.get(
      HOMEY_SESSION_KEY
    );

  if (!stored) {
    return null;
  }

  try {
    return JSON.parse(stored);
  } catch {

    await env.HOMEY_KV.delete(
      HOMEY_SESSION_KEY
    );

    return null;
  }
}


async function saveHomeySession(
  env,
  session
) {

  await env.HOMEY_KV.put(
    HOMEY_SESSION_KEY,
    JSON.stringify(session)
  );

  return session;
}


async function deleteHomeySession(env) {

  await env.HOMEY_KV.delete(
    HOMEY_SESSION_KEY
  );
}


// ============================================================
// 7. HOMEY OAUTH
// ============================================================

async function requestHomeyOAuthToken(
  env,
  parameters
) {

  const body =
    new URLSearchParams();

  body.set(
    "client_id",
    env.HOMEY_CLIENT_ID
  );

  body.set(
    "client_secret",
    env.HOMEY_CLIENT_SECRET
  );

  for (
    const [key, value]
    of Object.entries(parameters)
  ) {

    if (
      value !== undefined &&
      value !== null
    ) {

      body.set(
        key,
        String(value)
      );
    }
  }

  const response =
    await fetch(
      HOMEY_TOKEN_URL,
      {
        method:
          "POST",

        headers: {
          "Content-Type":
            "application/x-www-form-urlencoded",

          Accept:
            "application/json"
        },

        body:
          body.toString()
      }
    );

  const text =
    await response.text();

  let data;

  try {
    data = JSON.parse(text);
  } catch {
    data = null;
  }

  if (!response.ok) {

    throw new Error(
      "Homey OAuth request failed with HTTP " +
      response.status +
      ": " +
      (
        data
          ? JSON.stringify(data)
          : text
      )
    );
  }

  if (!data?.access_token) {

    throw new Error(
      "Homey did not return an access token."
    );
  }

  return data;
}


function oauthTokenNeedsRefresh(tokens) {

  if (
    !tokens?.access_token ||
    !tokens?.expires_at
  ) {
    return true;
  }

  return (
    Date.now() >=
    Number(tokens.expires_at) -
    TOKEN_REFRESH_MARGIN_MS
  );
}


async function refreshOAuthToken(
  env,
  currentTokens
) {

  if (
    !currentTokens?.refresh_token
  ) {

    throw new Error(
      "No Homey refresh token is available. Open /auth/login."
    );
  }

  const refreshed =
    await requestHomeyOAuthToken(
      env,
      {
        grant_type:
          "refresh_token",

        refresh_token:
          currentTokens.refresh_token
      }
    );

  await deleteHomeySession(env);

  return await saveOAuthTokens(
    env,
    refreshed
  );
}


async function getValidOAuthTokens(env) {

  let tokens =
    await loadOAuthTokens(env);

  if (!tokens) {

    throw new Error(
      "Homey is not connected. Open /auth/login."
    );
  }

  if (
    oauthTokenNeedsRefresh(
      tokens
    )
  ) {

    tokens =
      await refreshOAuthToken(
        env,
        tokens
      );
  }

  return tokens;
}


async function athomCloudFetch(
  env,
  endpoint,
  options = {}
) {

  let tokens =
    await getValidOAuthTokens(env);

  const execute =
    async accessToken => {

      return await fetch(
        endpoint,
        {
          ...options,

          headers: {
            ...(options.headers || {}),

            Authorization:
              `Bearer ${accessToken}`,

            Accept:
              "application/json"
          }
        }
      );
    };

  let response =
    await execute(
      tokens.access_token
    );

  if (
    response.status === 401 &&
    tokens.refresh_token
  ) {

    tokens =
      await refreshOAuthToken(
        env,
        tokens
      );

    response =
      await execute(
        tokens.access_token
      );
  }

  return response;
}


// ============================================================
// 8. HOMEY ACCOUNT AND SESSION
// ============================================================

async function getHomeyUser(env) {

  const response =
    await athomCloudFetch(
      env,
      HOMEY_USER_URL
    );

  const data =
    await parseJsonResponse(
      response
    );

  if (!response.ok) {

    throw new Error(
      "Unable to retrieve Homey account. HTTP " +
      response.status
    );
  }

  return data;
}


function selectHomey(userData) {

  const homeys =
    Array.isArray(
      userData?.homeys
    )
      ? userData.homeys
      : [];

  const selected =
    homeys.find(
      homey =>
        homey.platform === "local" &&
        homey.remoteUrl
    ) ||
    homeys.find(
      homey =>
        Boolean(homey.remoteUrl)
    ) ||
    homeys[0];

  if (!selected) {

    throw new Error(
      "No Homey was found on this account."
    );
  }

  if (!selected.remoteUrl) {

    throw new Error(
      "The selected Homey has no remote URL."
    );
  }

  return selected;
}


async function getDelegationToken(env) {

  const response =
    await athomCloudFetch(
      env,
      HOMEY_DELEGATION_URL,
      {
        method:
          "POST"
      }
    );

  const data =
    await parseJsonResponse(
      response
    );

  if (!response.ok) {

    throw new Error(
      "Unable to obtain delegation token. HTTP " +
      response.status
    );
  }

  if (
    typeof data === "string"
  ) {
    return data;
  }

  if (
    typeof data?.token === "string"
  ) {
    return data.token;
  }

  throw new Error(
    "Unexpected delegation token response."
  );
}


async function createHomeySession(
  env,
  homey
) {

  const delegationToken =
    await getDelegationToken(env);

  const remoteUrl =
    String(homey.remoteUrl)
      .replace(/\/+$/, "");

  const response =
    await fetch(
      `${remoteUrl}/api/manager/users/login`,
      {
        method:
          "POST",

        headers: {
          "Content-Type":
            "application/json",

          Accept:
            "application/json"
        },

        body:
          JSON.stringify({
            token:
              delegationToken
          })
      }
    );

  const data =
    await parseJsonResponse(
      response
    );

  if (!response.ok) {

    throw new Error(
      "Unable to create Homey session. HTTP " +
      response.status
    );
  }

  const sessionToken =
    typeof data === "string"
      ? data
      : data?.token;

  if (!sessionToken) {

    throw new Error(
      "Homey did not return a session token."
    );
  }

  return await saveHomeySession(
    env,
    {
      homeyId:
        homey._id ||
        homey.id ||
        null,

      homeyName:
        homey.name ||
        "Homey",

      platform:
        homey.platform ||
        null,

      softwareVersion:
        homey.softwareVersion ||
        homey.software_version ||
        null,

      remoteUrl,

      sessionToken,

      createdAt:
        Date.now()
    }
  );
}


async function getHomeySession(env) {

  const stored =
    await loadHomeySession(env);

  if (
    stored?.sessionToken &&
    stored?.remoteUrl
  ) {
    return stored;
  }

  const userData =
    await getHomeyUser(env);

  const homey =
    selectHomey(
      userData
    );

  return await createHomeySession(
    env,
    homey
  );
}


async function homeyProFetch(
  env,
  path,
  options = {}
) {

  let session =
    await getHomeySession(env);

  const execute =
    async activeSession => {

      const remoteUrl =
        String(
          activeSession.remoteUrl
        ).replace(/\/+$/, "");

      return await fetch(
        `${remoteUrl}${path}`,
        {
          ...options,

          headers: {
            ...(options.headers || {}),

            Authorization:
              `Bearer ${activeSession.sessionToken}`,

            Accept:
              "application/json"
          }
        }
      );
    };

  let response =
    await execute(session);

  if (
    response.status === 401
  ) {

    await deleteHomeySession(env);

    const homey =
      selectHomey(
        await getHomeyUser(env)
      );

    session =
      await createHomeySession(
        env,
        homey
      );

    response =
      await execute(session);
  }

  return {
    response,
    session
  };
}


async function getManagerData(
  env,
  path
) {

  const {
    response,
    session
  } =
    await homeyProFetch(
      env,
      path
    );

  const data =
    await parseJsonResponse(
      response
    );

  if (!response.ok) {

    throw new Error(
      "Homey request failed for " +
      path +
      ". HTTP " +
      response.status
    );
  }

  return {
    data,
    session
  };
}


// ============================================================
// 9. DEVICE AND LOGIC HELPERS
// ============================================================

function findDeviceByName(
  devices,
  names
) {

  const targets =
    names.map(
      normalizeName
    );

  return (
    devices.find(
      device =>
        targets.includes(
          normalizeName(
            device.name
          )
        )
    ) ||
    null
  );
}


function findDeviceById(
  devices,
  deviceId
) {

  return (
    devices.find(
      device =>
        String(device.id) ===
        String(deviceId)
    ) ||
    null
  );
}


function getCapability(
  device,
  capabilityId
) {

  return (
    device
      ?.capabilitiesObj
      ?.[capabilityId]
      ?.value ??
    null
  );
}


function getCapabilityByTitle(
  device,
  title
) {

  if (
    !device?.capabilitiesObj
  ) {
    return null;
  }

  const wanted =
    normalizeName(title);

  const match =
    Object.values(
      device.capabilitiesObj
    ).find(
      capability =>
        normalizeName(
          capability?.title
        ) === wanted
    );

  return match?.value ?? null;
}


function mapLogicVariable(
  variable
) {

  return {
    id:
      variable.id ||
      variable._id ||
      null,

    name:
      variable.name ||
      "Unnamed variable",

    type:
      variable.type ||
      typeof variable.value,

    value:
      variable.value ?? null,

    lastUpdated:
      variable.lastUpdated ||
      variable.updatedAt ||
      null
  };
}


function findLogicVariable(
  variables,
  names
) {

  const targets =
    names.map(
      normalizeName
    );

  return (
    variables.find(
      variable =>
        targets.includes(
          normalizeName(
            variable.name
          )
        )
    ) ||
    null
  );
}


function logicValue(
  variables,
  names,
  fallback = null
) {

  const variable =
    findLogicVariable(
      variables,
      names
    );

  return variable
    ? variable.value
    : fallback;
}


// ============================================================
// 10. EXISTING AUTOMATION STATE PARSING
// ============================================================

function parseClimateState(
  variables
) {

  const raw =
    logicValue(
      variables,
      ["MHI Climate state"],
      null
    );

  const state =
    safeJsonParse(raw);

  if (!state) {

    return {
      available:
        false,

      history:
        []
    };
  }

  const history =
    Array.isArray(
      state.temperatureHistory
    )
      ? state.temperatureHistory
          .filter(
            item =>
              isFiniteNumber(
                item?.temperature
              )
          )
          .map(
            item => ({
              time:
                Number(item.time) ||
                null,

              timestamp:
                item.time
                  ? new Date(
                      Number(item.time)
                    ).toISOString()
                  : null,

              temperature:
                Number(
                  item.temperature
                )
            })
          )
      : [];

  return {
    available:
      true,

    version:
      state.version ??
      null,

    profile:
      state.lastProfile ??
      null,

    doorOpenSince:
      state.doorOpenSince ??
      null,

    doorOpen:
      state.doorOpenSince !== null &&
      state.doorOpenSince !== undefined,

    lastFanChange:
      state.lastFanChange ??
      null,

    coolingStarted:
      state.coolingStarted ??
      null,

    coolingActive:
      state.coolingStarted !== null &&
      state.coolingStarted !== undefined,

    antiMoldUntil:
      state.antiMoldUntil ??
      null,

    antiMoldActive:
      isFiniteNumber(
        state.antiMoldUntil
      )
        ? Date.now() <
          Number(
            state.antiMoldUntil
          )
        : false,

    smoothedTrendPerHour:
      isFiniteNumber(
        state.smoothedTrendPerHour
      )
        ? Number(
            state.smoothedTrendPerHour
          )
        : null,

    history,

    historyCount:
      history.length
  };
}


function parseLightingState(
  variables
) {

  const raw =
    logicValue(
      variables,
      [
        "Verlichting Script State"
      ],
      null
    );

  const state =
    safeJsonParse(raw);

  if (!state) {

    return {
      available:
        false,

      targets:
        {}
    };
  }

  return {
    available:
      true,

    version:
      state.version ??
      null,

    updated:
      state.updated ??
      null,

    lastForce:
      state.lastForce ??
      null,

    vacationLighting:
      state.vacationLighting ??
      null,

    targets: {
      downstairs:
        state.targets?.downstairs ??
        null,

      hall:
        state.targets?.hall ??
        null,

      outside:
        state.targets?.outside ??
        null,

      frontdoor:
        state.targets?.frontdoor ??
        null
    }
  };
}


function deriveClimateAutomation(
  climateState,
  climateAnalysis,
  mhi,
  sensibo
) {

  const actual =
    getCapabilityByTitle(
      climateAnalysis,
      "Actual temperature"
    );

  const predicted =
    getCapabilityByTitle(
      climateAnalysis,
      "Predicted temperature"
    );

  const comfort =
    getCapabilityByTitle(
      climateAnalysis,
      "Comfort target"
    );

  const compressorActive =
    getCapability(
      mhi,
      "compressor_active"
    ) === true;

  const thermostatMode =
    getCapability(
      mhi,
      "thermostat_mode"
    ) ||
    getCapability(
      sensibo,
      "thermostat_mode"
    );

  let state =
    "IDLE";

  if (
    climateState.antiMoldActive
  ) {

    state =
      "ANTI_MOLD";

  } else if (
    climateState.doorOpen
  ) {

    state =
      "DOOR_OPEN";

  } else if (
    thermostatMode === "cool"
  ) {

    state =
      compressorActive
        ? "COOLING"
        : "COOLING_STANDBY";

  } else if (
    thermostatMode === "heat"
  ) {

    state =
      compressorActive
        ? "HEATING"
        : "HEATING_STANDBY";
  }

  const predictionBoost =
    (
      isFiniteNumber(actual) &&
      isFiniteNumber(predicted) &&
      Number(predicted) <
        Number(actual) - 0.15
    ) ||
    (
      isFiniteNumber(
        climateState.smoothedTrendPerHour
      ) &&
      Number(
        climateState.smoothedTrendPerHour
      ) < -0.3 &&
      isFiniteNumber(actual) &&
      isFiniteNumber(comfort) &&
      Number(actual) <=
        Number(comfort) + 0.3
    );

  return {
    state,

    profile:
      climateState.profile ??
      null,

    version:
      climateState.version ??
      null,

    predictionBoost,

    compressorActive,

    doorOpen:
      climateState.doorOpen === true,

    coolingActive:
      climateState.coolingActive === true,

    antiMoldActive:
      climateState.antiMoldActive === true,

    smoothedTrendPerHour:
      climateState.smoothedTrendPerHour ??
      null
  };
}


// ============================================================
// 11. ZONE HELPERS
// ============================================================

function mapZones(rawZones) {

  return objectValues(
    rawZones
  ).map(
    zone => ({
      id:
        zone.id,

      name:
        zone.name ||
        "Unnamed zone",

      parent:
        zone.parent ||
        null,

      active:
        zone.active ??
        null,

      activeLastUpdated:
        zone.activeLastUpdated ||
        null
    })
  );
}


function buildZoneTree(zones) {

  const nodes = {};

  for (const zone of zones) {

    nodes[zone.id] = {
      ...zone,
      children:
        []
    };
  }

  const roots = [];

  for (
    const zone
    of Object.values(nodes)
  ) {

    if (
      zone.parent &&
      nodes[zone.parent]
    ) {

      nodes[
        zone.parent
      ].children.push(zone);

    } else {

      roots.push(zone);
    }
  }

  return roots;
}


// ============================================================
// 12. AIRZONE HELPERS
// ============================================================

function getAmsterdamTime() {

  const parts =
    new Intl.DateTimeFormat(
      "en-GB",
      {
        timeZone:
          "Europe/Amsterdam",

        hour12:
          false,

        hour:
          "2-digit",

        minute:
          "2-digit"
      }
    ).formatToParts(
      new Date()
    );

  const values = {};

  for (const part of parts) {
    values[part.type] =
      part.value;
  }

  return {
    hour:
      Number(values.hour),

    minute:
      Number(values.minute),

    minutes:
      Number(values.hour) * 60 +
      Number(values.minute)
  };
}


function determineAirzonePhase(
  mode,
  vacation
) {

  if (vacation) {

    return {
      code:
        "vacation",

      label:
        "Vakantie-failsafe",

      icon:
        "🛡️",

      nextChange:
        "12 °C failsafe voor alle zones"
    };
  }

  if (mode === "zomer") {

    return {
      code:
        "summer",

      label:
        "Zomerkoeling",

      icon:
        "❄️",

      nextChange:
        "Cooling actief"
    };
  }

  const time =
    getAmsterdamTime();

  if (
    time.minutes >=
    18 * 60
  ) {

    return {
      code:
        "evening",

      label:
        "Avondregeling",

      icon:
        "🔥",

      nextChange:
        "06:00 Master uit"
    };
  }

  if (
    time.minutes <
    6 * 60
  ) {

    return {
      code:
        "night",

      label:
        "Nachtregeling",

      icon:
        "🌙",

      nextChange:
        "06:00 Master uit"
    };
  }

  if (
    time.minutes <
    7 * 60 + 30
  ) {

    return {
      code:
        "morning",

      label:
        "Ochtendregeling",

      icon:
        "🌅",

      nextChange:
        "07:30 Abel, Hugo en Badkamer uit"
    };
  }

  return {
    code:
      "day",

    label:
      "Dagstand",

    icon:
      "☀️",

    nextChange:
      "18:00 avondregeling"
  };
}


function buildAirzoneZone(
  devices,
  definition
) {

  const device =
    findDeviceById(
      devices,
      definition.id
    );

  if (!device) {

    return {
      id:
        definition.id,

      label:
        definition.label,

      deviceName:
        null,

      available:
        false,

      temperature:
        null,

      target:
        null,

      on:
        false,

      mode:
        null,

      status:
        "Niet beschikbaar",

      statusCode:
        "unavailable"
    };
  }

  const temperature =
    getCapability(
      device,
      "measure_temperature"
    );

  const target =
    getCapability(
      device,
      "target_temperature"
    );

  const on =
    getCapability(
      device,
      "onoff"
    ) === true;

  const mode =
    normalizeName(
      getCapability(
        device,
        "thermostat_mode"
      )
    );

  let status =
    "Uit";

  let statusCode =
    "off";

  if (
    on &&
    mode === "heat"
  ) {

    status =
      "Verwarmen";

    statusCode =
      "heating";

  } else if (
    on &&
    mode === "cool"
  ) {

    status =
      "Koelen";

    statusCode =
      "cooling";

  } else if (on) {

    status =
      "Actief";

    statusCode =
      "active";
  }

  return {
    id:
      device.id,

    label:
      definition.label,

    deviceName:
      device.name,

    available:
      device.available !== false,

    temperature:
      isFiniteNumber(temperature)
        ? Number(temperature)
        : null,

    target:
      isFiniteNumber(target)
        ? Number(target)
        : null,

    on,

    mode:
      mode || null,

    status,

    statusCode,

    zoneId:
      device.zone ||
      null
  };
}


function buildAirzoneDashboard(
  devices,
  variables
) {

  const rawMode =
    normalizeName(
      logicValue(
        variables,
        [
          AIRZONE.logicNames.mode
        ],
        "winter"
      )
    );

  const mode =
    rawMode === "zomer"
      ? "zomer"
      : "winter";

  const vacation =
    Boolean(
      logicValue(
        variables,
        [
          AIRZONE.logicNames.vacation
        ],
        false
      )
    );

  const winterActive =
    Boolean(
      logicValue(
        variables,
        [
          AIRZONE.logicNames.winterActive
        ],
        false
      )
    );

  const masterCycle =
    Boolean(
      logicValue(
        variables,
        [
          AIRZONE.logicNames.masterCycle
        ],
        false
      )
    );

  const phase =
    determineAirzonePhase(
      mode,
      vacation
    );

  const zones = {

    master:
      buildAirzoneZone(
        devices,
        AIRZONE.devices.master
      ),

    abel:
      buildAirzoneZone(
        devices,
        AIRZONE.devices.abel
      ),

    hugo:
      buildAirzoneZone(
        devices,
        AIRZONE.devices.hugo
      ),

    badkamer:
      buildAirzoneZone(
        devices,
        AIRZONE.devices.bathroom
      )
  };

  const zoneList =
    Object.values(zones);

  const activeZones =
    zoneList.filter(
      zone => zone.on
    );

  const unavailableZones =
    zoneList.filter(
      zone =>
        !zone.available
    );

  let headline =
    `${phase.icon} ${phase.label}`;

  if (
    mode === "winter" &&
    !vacation &&
    activeZones.length > 0
  ) {

    headline =
      "🔥 Verwarming boven actief";
  }

  if (
    mode === "zomer" &&
    !vacation
  ) {

    headline =
      activeZones.length > 0
        ? "❄️ Koeling boven actief"
        : "❄️ Zomerkoeling gereed";
  }

  return {
    mode,

    vacation,

    winterActive,

    masterCycle,

    phase,

    headline,

    activeCount:
      activeZones.length,

    activeZones:
      activeZones.map(
        zone => zone.label
      ),

    unavailableCount:
      unavailableZones.length,

    schedule:
      AIRZONE.schedule,

    thresholds:
      AIRZONE.thresholds,

    latestTimelineMessage:
      logicValue(
        variables,
        [
          AIRZONE.logicNames.timeline
        ],
        null
      ),

    latestPushMessage:
      logicValue(
        variables,
        [
          AIRZONE.logicNames.push
        ],
        null
      ),

    zones
  };
}



// ============================================================
// V2.8 QUICK ACTION ARCHITECTURE
// - READ STATE: Homey Logic variables / device capabilities
// - WRITE COMMAND: Logic variables directly when writable; device capabilities directly; flows only where an action is inherently flow-based
// - Homey OAuth now has Logic write scope, so Koken/Slapen/Vakantie/Comfort boost are true direct toggles.
// - UI state always follows refreshed Homey state, optimistic state is temporary feedback only.
// ============================================================
// QUICK ACTIONS
// ============================================================

async function triggerHomeyFlow(env, flowId) {
  const paths = [
    `/api/manager/flow/flow/${encodeURIComponent(flowId)}/trigger`,
    `/api/manager/flow/flow/${encodeURIComponent(flowId)}/trigger/`
  ];

  let lastError = null;

  for (const path of paths) {
    const { response } = await homeyProFetch(env, path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({})
    });

    if (response.ok) {
      const text = await response.text();
      if (!text) return null;
      try { return JSON.parse(text); }
      catch { return text; }
    }

    const text = await response.text();
    lastError = new Error(
      `Homey Flow trigger failed. HTTP ${response.status}` +
      (text ? `: ${text.substring(0, 250)}` : "")
    );

    if (response.status !== 404) break;
  }

  throw lastError || new Error("Homey Flow trigger failed.");
}

async function getAdvancedFlows(env) {
  const result = await getManagerData(env, "/api/manager/flow/advancedflow");
  return objectValues(result.data);
}

async function findAdvancedFlowByNames(env, names) {
  const flows = await getAdvancedFlows(env);
  const wanted = names.map(normalizeName);
  return flows.find(flow =>
    wanted.includes(normalizeName(flow.name || flow.title))
  ) || null;
}

async function triggerAdvancedFlow(env, advancedFlowId) {
  const path =
    "/api/manager/flow/advancedflow/" +
    encodeURIComponent(advancedFlowId) +
    "/trigger";

  const { response } = await homeyProFetch(env, path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ state: {} })
  });

  const text = await response.text();
  if (!response.ok) {
    throw new Error(
      `Homey Advanced Flow trigger failed. HTTP ${response.status}` +
      (text ? `: ${text.substring(0, 350)}` : "")
    );
  }

  if (!text) return null;
  try { return JSON.parse(text); }
  catch { return text; }
}

async function triggerAdvancedFlowByNames(env, names) {
  const flow = await findAdvancedFlowByNames(env, names);
  if (!flow?.id) {
    throw new Error(
      "Homey Advanced Flow niet gevonden. Verwachte naam: " +
      names.join(" / ") + "."
    );
  }
  await triggerAdvancedFlow(env, flow.id);
  return { id: flow.id, name: flow.name || flow.title || names[0] };
}

async function triggerAnyFlowByNames(env, names) {
  try {
    const advancedFlow = await findAdvancedFlowByNames(env, names);
    if (advancedFlow?.id) {
      await triggerAdvancedFlow(env, advancedFlow.id);
      return {
        id: advancedFlow.id,
        name: advancedFlow.name || advancedFlow.title || names[0],
        type: "advanced"
      };
    }
  } catch (error) {
    if (!String(error?.message || "").includes("niet gevonden")) {
      throw error;
    }
  }

  const normalFlow = await findFlowByNames(env, names);
  if (normalFlow?.id) {
    await triggerHomeyFlow(env, normalFlow.id);
    return {
      id: normalFlow.id,
      name: normalFlow.name || normalFlow.title || names[0],
      type: "flow"
    };
  }

  throw new Error(
    "Homey Flow of Advanced Flow niet gevonden. Verwachte naam: " +
    names.join(" / ") + "."
  );
}

async function setDeviceCapability(env, deviceId, capabilityId, value) {
  const path =
    "/api/manager/devices/device/" +
    encodeURIComponent(deviceId) +
    "/capability/" +
    encodeURIComponent(capabilityId);

  const { response } = await homeyProFetch(env, path, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ value })
  });

  const text = await response.text();
  if (!response.ok) {
    throw new Error(
      `Homey capability update failed. HTTP ${response.status}` +
      (text ? `: ${text.substring(0, 250)}` : "")
    );
  }

  if (!text) return null;
  try { return JSON.parse(text); }
  catch { return text; }
}

async function setLogicVariableByName(env, names, value) {
  const result = await getManagerData(env, PATH_LOGIC);
  const variables = objectValues(result.data).map(mapLogicVariable);
  const variable = findLogicVariable(variables, names);

  if (!variable?.id) {
    throw new Error(`Homey Logic-variable niet gevonden: ${names.join(" / ")}.`);
  }

  const path =
    "/api/manager/logic/variable/" +
    encodeURIComponent(variable.id);

  const { response } = await homeyProFetch(env, path, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ value })
  });

  const text = await response.text();
  if (!response.ok) {
    throw new Error(
      `Homey Logic update failed. HTTP ${response.status}` +
      (text ? `: ${text.substring(0, 250)}` : "")
    );
  }

  return {
    id: variable.id,
    name: variable.name,
    previousValue: variable.value,
    value
  };
}

async function findFlowByNames(env, names) {
  const result = await getManagerData(env, PATH_FLOWS);
  const flows = objectValues(result.data);
  const wanted = names.map(normalizeName);

  return flows.find(flow =>
    wanted.includes(normalizeName(flow.name || flow.title))
  ) || null;
}

async function triggerFlowByNames(env, names) {
  const flow = await findFlowByNames(env, names);

  if (!flow?.id) {
    throw new Error(
      "Homey Flow niet gevonden. Verwachte naam: " + names.join(" / ") + "."
    );
  }

  await triggerHomeyFlow(env, flow.id);

  return {
    id: flow.id,
    name: flow.name || flow.title || names[0]
  };
}

async function getActionRequestValue(request) {
  try {
    const body = await request.json();
    return typeof body?.value === "boolean" ? body.value : null;
  } catch {
    return null;
  }
}

async function clearDashboardCache(env) {
  // Alleen de snelle cache: kost geen KV-schrijfactie.
  await deleteEdgeDashboardCache();
}

async function handleLogicToggleAction(env, request, variableName, actionName) {
  try {
    const requested = await getActionRequestValue(request);
    const result = await getManagerData(env, PATH_LOGIC);
    const variables = objectValues(result.data).map(mapLogicVariable);
    const variable = findLogicVariable(variables, [variableName]);
    if (!variable?.id) {
      throw new Error(`Homey Logic-variable niet gevonden: ${variableName}.`);
    }
    if (variable.type !== "boolean") {
      throw new Error(`Homey Logic-variable ${variableName} is geen boolean.`);
    }
    const current = variable.value === true;
    const value = requested === null ? !current : requested;
    const updated = await setLogicVariableByName(env, [variableName], value);
    await clearDashboardCache(env);
    return jsonResponse({
      success: true,
      action: actionName,
      sourceOfTruth: `logic:${variableName}`,
      previousValue: current,
      value: updated.value
    });
  } catch (error) {
    return jsonResponse({ success: false, error: error.message }, 500);
  }
}

async function handleCookingAction(env, request) {
  return await handleLogicToggleAction(env, request, "Koken", "cooking");
}

async function handleKillswitchAction(env, request) {
  try {
    const requested = await getActionRequestValue(request);
    const result = await getManagerData(env, PATH_DEVICES);
    const devices = objectValues(result.data);
    const device = findDeviceById(devices, KILLSWITCH_DEVICE_ID);

    if (!device || !device.capabilitiesObj?.onoff) {
      return jsonResponse({
        success: false,
        error: "Killswitch device is unavailable or has no onoff capability."
      }, 404);
    }

    const previousValue = getCapability(device, "onoff") === true;
    const value = requested === null ? !previousValue : requested;

    await setDeviceCapability(env, KILLSWITCH_DEVICE_ID, "onoff", value);
    await clearDashboardCache(env);

    return jsonResponse({
      success: true,
      action: "killswitch",
      deviceId: KILLSWITCH_DEVICE_ID,
      previousValue,
      value
    });
  } catch (error) {
    return jsonResponse({ success: false, error: error.message }, 500);
  }
}

async function handleSleepAction(env, request) {
  return await handleLogicToggleAction(env, request, "Slapen", "sleep");
}

async function handleVacationAction(env, request) {
  return await handleLogicToggleAction(env, request, "Vakantie", "vacation");
}

async function handleRadioAction(env, request) {
  try {
    const requested = await getActionRequestValue(request);
    const result = await getManagerData(env, PATH_DEVICES);
    const devices = objectValues(result.data);
    const device = devices.find(item =>
      normalizeName(item.name).includes("radio") && item.capabilitiesObj?.onoff
    );

    if (!device) {
      throw new Error("Radio-device met onoff-capability niet gevonden.");
    }

    const previousValue = getCapability(device, "onoff") === true;
    const value = requested === null ? !previousValue : requested;
    await setDeviceCapability(env, device.id, "onoff", value);
    await clearDashboardCache(env);

    return jsonResponse({
      success: true,
      action: "radio",
      deviceId: device.id,
      deviceName: device.name,
      previousValue,
      value
    });
  } catch (error) {
    return jsonResponse({ success: false, error: error.message }, 500);
  }
}

async function handleAllOffAction(env) {
  try {
    const flow = await triggerAnyFlowByNames(env, [
      "Alle lampen uit",
      "Alles uit",
      "Alle verlichting uit",
      "Verlichting uit"
    ]);
    await clearDashboardCache(env);
    return jsonResponse({
      success: true,
      action: "all-off",
      commandOnly: true,
      flow
    });
  } catch (error) {
    return jsonResponse({ success: false, error: error.message }, 500);
  }
}

async function handleComfortBoostAction(env, request) {
  return await handleLogicToggleAction(env, request, "Comfort boost", "comfort-boost");
}

async function handleAutoResumeAction(env) {
  try {
    const results = [];

    try {
      results.push(await setLogicVariableByName(env, ["Koken"], false));
    } catch {}

    try {
      results.push(await setLogicVariableByName(env, ["Comfort boost"], false));
    } catch {}


    try {
      results.push(await setDeviceCapability(
        env,
        KILLSWITCH_DEVICE_ID,
        "onoff",
        false
      ));
    } catch {}

    let flow = null;
    try {
      flow = await triggerFlowByNames(env, [
        "Automatisch hervatten",
        "Auto hervatten",
        "Hervat automation",
        "Automatisch"
      ]);
    } catch {}

    await clearDashboardCache(env);

    return jsonResponse({
      success: true,
      action: "auto-resume",
      resetCount: results.length,
      flow
    });
  } catch (error) {
    return jsonResponse({ success: false, error: error.message }, 500);
  }
}


// ============================================================
// 13. RAW API HANDLERS
// ============================================================

async function handleHomeys(env) {

  try {

    const user =
      await getHomeyUser(env);

    const homeys =
      (
        Array.isArray(
          user.homeys
        )
          ? user.homeys
          : []
      ).map(
        homey => ({
          id:
            homey._id ||
            homey.id ||
            null,

          name:
            homey.name ||
            null,

          platform:
            homey.platform ||
            null,

          softwareVersion:
            homey.softwareVersion ||
            null,

          remoteUrlAvailable:
            Boolean(
              homey.remoteUrl
            )
        })
      );

    return jsonResponse({
      success:
        true,

      homeyCount:
        homeys.length,

      homeys
    });

  } catch (error) {

    return jsonResponse(
      {
        success:
          false,

        error:
          error.message
      },
      500
    );
  }
}


async function handleSession(env) {

  try {

    const session =
      await getHomeySession(env);

    return jsonResponse({
      success:
        true,

      sessionCreated:
        true,

      homey: {
        id:
          session.homeyId,

        name:
          session.homeyName,

        platform:
          session.platform,

        softwareVersion:
          session.softwareVersion,

        remoteConnection:
          Boolean(
            session.remoteUrl
          )
      },

      sessionTokenStored:
        true,

      sessionTokenExposed:
        false
    });

  } catch (error) {

    return jsonResponse(
      {
        success:
          false,

        error:
          error.message
      },
      500
    );
  }
}


async function handleDevices(env) {

  try {

    const result =
      await getManagerData(
        env,
        PATH_DEVICES
      );

    const devices =
      objectValues(
        result.data
      );

    return jsonResponse({
      success:
        true,

      homey: {
        id:
          result.session.homeyId,

        name:
          result.session.homeyName
      },

      deviceCount:
        devices.length,

      devices
    });

  } catch (error) {

    return jsonResponse(
      {
        success:
          false,

        error:
          error.message
      },
      500
    );
  }
}


async function handleZones(env) {

  try {

    const result =
      await getManagerData(
        env,
        PATH_ZONES
      );

    const zones =
      mapZones(
        result.data
      );

    return jsonResponse({
      success:
        true,

      homey: {
        id:
          result.session.homeyId,

        name:
          result.session.homeyName
      },

      zoneCount:
        zones.length,

      zones,

      tree:
        buildZoneTree(zones),

      security: {
        sessionTokenExposed:
          false
      }
    });

  } catch (error) {

    return jsonResponse(
      {
        success:
          false,

        error:
          error.message
      },
      500
    );
  }
}


async function handleLogic(env) {

  try {

    const result =
      await getManagerData(
        env,
        PATH_LOGIC
      );

    const variables =
      objectValues(
        result.data
      )
        .map(
          mapLogicVariable
        )
        .sort(
          (a, b) =>
            a.name.localeCompare(
              b.name,
              "nl"
            )
        );

    return jsonResponse({
      success:
        true,

      homey: {
        id:
          result.session.homeyId,

        name:
          result.session.homeyName
      },

      variableCount:
        variables.length,

      airzone: {
        vacation:
          findLogicVariable(
            variables,
            [
              AIRZONE.logicNames.vacation
            ]
          ),

        mode:
          findLogicVariable(
            variables,
            [
              AIRZONE.logicNames.mode
            ]
          ),

        winterActive:
          findLogicVariable(
            variables,
            [
              AIRZONE.logicNames.winterActive
            ]
          ),

        masterCycle:
          findLogicVariable(
            variables,
            [
              AIRZONE.logicNames.masterCycle
            ]
          ),

        timeline:
          findLogicVariable(
            variables,
            [
              AIRZONE.logicNames.timeline
            ]
          )
      },

      automation: {
        climate:
          parseClimateState(
            variables
          ),

        lighting:
          parseLightingState(
            variables
          )
      },

      variables,

      security: {
        sessionTokenExposed:
          false
      }
    });

  } catch (error) {

    return jsonResponse(
      {
        success:
          false,

        error:
          error.message
      },
      500
    );
  }
}


// ============================================================
// OPEN-METEO WEATHER
// ============================================================

function weatherCodeToDutch(code) {
  const labels = {
    0: "Onbewolkt",
    1: "Overwegend zonnig",
    2: "Licht bewolkt",
    3: "Bewolkt",
    45: "Mist",
    48: "Aanvriezende mist",
    51: "Lichte motregen",
    53: "Motregen",
    55: "Zware motregen",
    56: "Lichte ijzel",
    57: "IJzel",
    61: "Lichte regen",
    63: "Regen",
    65: "Zware regen",
    66: "Lichte ijsregen",
    67: "IJsregen",
    71: "Lichte sneeuw",
    73: "Sneeuw",
    75: "Zware sneeuw",
    77: "Sneeuwkorrels",
    80: "Lichte buien",
    81: "Buien",
    82: "Zware buien",
    85: "Lichte sneeuwbuien",
    86: "Zware sneeuwbuien",
    95: "Onweer",
    96: "Onweer met hagel",
    99: "Zwaar onweer met hagel"
  };

  return labels[Number(code)] || "Onbekend weer";
}

function weatherCodeIcon(code, isDay = true) {
  const value = Number(code);
  if (value === 0) return isDay ? "☀️" : "🌙";
  if (value === 1 || value === 2) return isDay ? "🌤️" : "☁️";
  if (value === 3) return "☁️";
  if (value === 45 || value === 48) return "🌫️";
  if ([51,53,55,56,57,61,63,65,66,67,80,81,82].includes(value)) return "🌧️";
  if ([71,73,75,77,85,86].includes(value)) return "❄️";
  if ([95,96,99].includes(value)) return "⛈️";
  return "🌡️";
}

function weatherArrayValue(object, key, index) {
  const values = object?.[key];
  return Array.isArray(values) ? values[index] ?? null : null;
}

function findNextRain(hourly, currentTime) {
  const times = Array.isArray(hourly?.time) ? hourly.time : [];
  const start = times.findIndex(time => String(time) >= String(currentTime));
  const from = start >= 0 ? start : 0;

  for (let index = from; index < Math.min(times.length, from + 12); index += 1) {
    const probability = Number(weatherArrayValue(hourly, "precipitation_probability", index) || 0);
    const amount = Number(weatherArrayValue(hourly, "precipitation", index) || 0);
    if (probability >= 40 || amount >= 0.2) {
      return {
        time: times[index],
        probability,
        amount
      };
    }
  }

  return null;
}

function mapOpenMeteoPayload(raw) {
  const current = raw?.current || {};
  const hourly = raw?.hourly || {};
  const daily = raw?.daily || {};
  const nextRain = findNextRain(hourly, current.time);
  const times = Array.isArray(hourly.time) ? hourly.time : [];
  const currentHourlyIndex = Math.max(0, times.findIndex(time => String(time) >= String(current.time)));

  const nextHours = [];
  for (let index = currentHourlyIndex; index < Math.min(times.length, currentHourlyIndex + 6); index += 1) {
    const code = weatherArrayValue(hourly, "weather_code", index);
    nextHours.push({
      time: times[index],
      temperature: weatherArrayValue(hourly, "temperature_2m", index),
      precipitationProbability: weatherArrayValue(hourly, "precipitation_probability", index),
      precipitation: weatherArrayValue(hourly, "precipitation", index),
      weatherCode: code,
      condition: weatherCodeToDutch(code),
      icon: weatherCodeIcon(code, true)
    });
  }

  const hours24 = [];
  for (let index = currentHourlyIndex; index < Math.min(times.length, currentHourlyIndex + 25); index += 1) {
    hours24.push({
      time: times[index],
      temperature: weatherArrayValue(hourly, "temperature_2m", index),
      precipitationProbability: weatherArrayValue(hourly, "precipitation_probability", index),
      precipitation: weatherArrayValue(hourly, "precipitation", index)
    });
  }

  const dailyItems = [];
  const dates = Array.isArray(daily.time) ? daily.time : [];
  for (let index = 0; index < dates.length; index += 1) {
    const code = weatherArrayValue(daily, "weather_code", index);
    dailyItems.push({
      date: dates[index],
      weatherCode: code,
      condition: weatherCodeToDutch(code),
      icon: weatherCodeIcon(code, true),
      min: weatherArrayValue(daily, "temperature_2m_min", index),
      max: weatherArrayValue(daily, "temperature_2m_max", index),
      precipitationProbability: weatherArrayValue(daily, "precipitation_probability_max", index),
      precipitation: weatherArrayValue(daily, "precipitation_sum", index),
      sunrise: weatherArrayValue(daily, "sunrise", index),
      sunset: weatherArrayValue(daily, "sunset", index),
      uvIndex: weatherArrayValue(daily, "uv_index_max", index)
    });
  }

  const code = current.weather_code;

  return {
    provider: "Open-Meteo",
    location: OPEN_METEO.location,
    area: OPEN_METEO.area,
    coordinates: {
      latitude: OPEN_METEO.latitude,
      longitude: OPEN_METEO.longitude
    },
    timezone: raw?.timezone || OPEN_METEO.timezone,
    fetchedAt: new Date().toISOString(),
    current: {
      time: current.time || null,
      temperature: current.temperature_2m ?? null,
      apparentTemperature: current.apparent_temperature ?? null,
      humidity: current.relative_humidity_2m ?? null,
      precipitation: current.precipitation ?? null,
      weatherCode: code ?? null,
      condition: weatherCodeToDutch(code),
      icon: weatherCodeIcon(code, current.is_day !== 0),
      cloudCover: current.cloud_cover ?? null,
      windSpeed: current.wind_speed_10m ?? null,
      windGusts: current.wind_gusts_10m ?? null,
      isDay: current.is_day === 1
    },
    today: dailyItems[0] || null,
    nextRain,
    nextHours,
    hours24,
    daily: dailyItems
  };
}

async function loadWeatherCache(env) {
  const raw = await env.HOMEY_KV.get(WEATHER_CACHE_KEY);
  if (!raw) return null;
  try { return JSON.parse(raw); }
  catch { return null; }
}

async function saveWeatherCache(env, payload) {
  const cache = { cachedAt: Date.now(), payload };
  await env.HOMEY_KV.put(
    WEATHER_CACHE_KEY,
    JSON.stringify(cache),
    { expirationTtl: 24 * 60 * 60 }
  );
  return cache;
}

async function fetchOpenMeteoWeather(env, force = false) {
  const cached = await loadWeatherCache(env);
  const age = cached?.cachedAt ? Date.now() - cached.cachedAt : Infinity;

  if (!force && cached?.payload && age < WEATHER_CACHE_FRESH_MS) {
    return { ...cached.payload, source: "weather-cache", stale: false, cacheAgeMs: age };
  }

  const params = new URLSearchParams({
    latitude: String(OPEN_METEO.latitude),
    longitude: String(OPEN_METEO.longitude),
    timezone: OPEN_METEO.timezone,
    forecast_days: String(OPEN_METEO.forecastDays),
    current: [
      "temperature_2m",
      "relative_humidity_2m",
      "apparent_temperature",
      "is_day",
      "precipitation",
      "weather_code",
      "cloud_cover",
      "wind_speed_10m",
      "wind_gusts_10m"
    ].join(","),
    hourly: [
      "temperature_2m",
      "precipitation_probability",
      "precipitation",
      "weather_code"
    ].join(","),
    daily: [
      "weather_code",
      "temperature_2m_max",
      "temperature_2m_min",
      "precipitation_sum",
      "precipitation_probability_max",
      "sunrise",
      "sunset",
      "uv_index_max"
    ].join(",")
  });

  try {
    const response = await fetch(`https://api.open-meteo.com/v1/forecast?${params.toString()}`, {
      headers: { Accept: "application/json" }
    });

    if (!response.ok) {
      throw new Error(`Open-Meteo request failed. HTTP ${response.status}`);
    }

    const raw = await response.json();
    const payload = mapOpenMeteoPayload(raw);
    await saveWeatherCache(env, payload);
    return { ...payload, source: "open-meteo-live", stale: false, cacheAgeMs: 0 };
  } catch (error) {
    if (cached?.payload && age < WEATHER_CACHE_STALE_MS) {
      return {
        ...cached.payload,
        source: "weather-stale-cache",
        stale: true,
        cacheAgeMs: age,
        warning: error.message
      };
    }

    return {
      provider: "Open-Meteo",
      location: OPEN_METEO.location,
      area: OPEN_METEO.area,
      unavailable: true,
      source: "unavailable",
      stale: true,
      warning: error.message,
      current: null,
      today: null,
      nextRain: null,
      nextHours: [],
      daily: []
    };
  }
}


// ============================================================
// 13B. AUTO: VERBRUIK, LAADSESSIES EN VOORSPELD BEREIK
// - Cron (elke 15 min) legt ID.7 + Peblar vast in KV (één sleutel).
// - Verbruik rijden: daling accu% x bruikbare capaciteit / gereden km.
// - Laadbeurt thuis: stijging kWh-meter Peblar; einde na 30 min stilstand.
// - Model: gewogen lineaire regressie kWh/100 km tegen buitentemperatuur.
// ============================================================

const CAR = {
  trackerKey:
    "car_tracker_v1",

  deviceNames:
    ["id.7", "id7"],

  chargerNames:
    ["peblar"],

  // VW ID.7 Pro (77 kWh netto). Pas aan bij een andere accu.
  usableCapacityKwh:
    77,

  // Een dag telt mee voor het model vanaf zoveel km met accudata.
  minModelKm:
    10,

  minModelPoints:
    5,

  // Voorwaarden voor een temperatuurtrend (anders gewogen gemiddelde).
  minTrendPoints:
    10,

  minTrendSpread:
    5,

  minTrendR2:
    0.2,

  modelDays:
    120,

  keepDays:
    400,

  keepSessions:
    60,

  // Laadsessie is klaar als de Peblar-meter zo lang niet meer oploopt.
  sessionIdleMs:
    60 * 60 * 1000,

  // Accu% loopt achter op de Peblar-meter: een stijging binnen deze tijd na
  // thuisladen hoort bij die thuislaadbeurt, niet bij laden onderweg.
  homeSocGraceMs:
    3 * 60 * 60 * 1000,

  // Laden onderweg: accu% stijgt minstens zoveel zonder dat de Peblar oploopt.
  awayMinSocStep:
    2,

  // Laadbeurt onderweg is klaar als accu% zo lang niet meer stijgt
  // (ruimer dan thuis, omdat de auto-app later bijwerkt).
  awayIdleMs:
    60 * 60 * 1000,

  // Na het laden werkt de auto bereik/accu% soms later bij.
  settleMs:
    3 * 60 * 60 * 1000,

  meterStepKwh:
    0.05,

  // Grotere sprongen zijn meetfouten (bijv. auto-app opnieuw gekoppeld).
  maxStepKm:
    1500
};

const CAR_CAPS = {
  range: {
    ids: ["measure_range", "range", "measure_distance.range", "measure_ev_range"],
    titles: ["bereik", "actieradius", "range", "remaining range"]
  },

  odometer: {
    ids: ["meter_odometer", "odometer", "measure_odometer", "meter_distance", "mileage"],
    titles: ["kilometerstand", "odometer", "mileage"]
  },

  soc: {
    ids: ["measure_battery", "measure_battery.soc", "measure_soc", "ev_battery_charge_level", "measure_ev_battery"],
    titles: ["accuniveau", "batterijniveau", "laadniveau", "accu", "batterij", "state of charge", "battery level", "battery"]
  },

  target: {
    ids: ["target_soc", "charge_target", "measure_target_soc"],
    titles: ["doellaadniveau", "laadlimiet", "target soc", "charge limit"]
  },

  outside: {
    ids: ["measure_temperature.outside", "measure_temperature.outdoor", "measure_temperature_outside"],
    titles: ["buitentemperatuur", "outside temperature", "outdoor temperature"]
  },

  plugged: {
    ids: ["plugged_in", "ev_plugged", "alarm_plugged"],
    titles: ["stekker aangesloten", "plugged in"]
  },

  charging: {
    ids: ["ev_charging_state", "charging_state"],
    titles: ["oplaadstatus", "laadstatus", "charging state"]
  },

  dataTime: {
    ids: ["data_timestamp", "car_captured_timestamp"],
    titles: ["gegevens van", "data from"]
  },

  chargedEnergy: {
    ids: ["meter_power.charged", "charged_energy"],
    titles: ["geladen energie", "charged energy"]
  }
};

const CHARGER_CAPS = {
  meter: {
    ids: ["meter_power", "meter_power.total"],
    titles: ["energie", "energy", "totale energie"]
  },

  lastSession: {
    ids: ["meter_power.session", "meter_power.last_session", "last_session_energy"],
    titles: ["laatste laadsessie", "last session", "last charging session"]
  },

  power: {
    ids: ["measure_power"],
    titles: ["vermogen", "power", "laadvermogen"]
  },

  state: {
    ids: ["ev_charging_state", "charging_state", "charger_status"],
    titles: ["oplaadstatus", "laadstatus", "charging state"]
  }
};


function readCap(device, spec) {

  const caps =
    device?.capabilitiesObj;

  if (!caps) {
    return { id: null, value: null };
  }

  for (const id of spec.ids) {
    if (caps[id]) {
      return { id, value: caps[id].value ?? null };
    }
  }

  const wanted =
    spec.titles.map(normalizeName);

  for (const [id, cap] of Object.entries(caps)) {
    if (wanted.includes(normalizeName(cap?.title))) {
      return { id, value: cap.value ?? null };
    }
  }

  return { id: null, value: null };
}


function readNumber(device, spec) {

  const value =
    readCap(device, spec).value;

  return isFiniteNumber(value)
    ? Number(value)
    : null;
}


function findDeviceByNamePart(devices, parts) {

  const wanted =
    parts.map(normalizeName);

  return (
    devices.find(device => {
      const name = normalizeName(device.name);
      return wanted.some(part => name.includes(part));
    }) ||
    null
  );
}


function amsterdamDateKey(timestamp) {

  return new Intl.DateTimeFormat(
    "en-CA",
    {
      timeZone: "Europe/Amsterdam",
      year: "numeric",
      month: "2-digit",
      day: "2-digit"
    }
  ).format(new Date(timestamp));
}


function isChargingState(value) {

  const text =
    normalizeName(value);

  return (
    text.includes("charging") &&
    !text.includes("discharging") &&
    !text.includes("not")
  ) || text === "laden" || text.includes("bezig met laden");
}


function readCarSample(devices, houseOutside) {

  const car =
    findDeviceByNamePart(devices, CAR.deviceNames);

  const charger =
    findDeviceByNamePart(devices, CAR.chargerNames);

  const carOutside =
    readNumber(car, CAR_CAPS.outside);

  const chargingRaw =
    readCap(car, CAR_CAPS.charging).value;

  const chargerStateRaw =
    readCap(charger, CHARGER_CAPS.state).value;

  const pluggedRaw =
    readCap(car, CAR_CAPS.plugged).value;

  return {
    t: Date.now(),
    carFound: Boolean(car),
    chargerFound: Boolean(charger),
    carName: car?.name || null,
    chargerName: charger?.name || null,
    odo: readNumber(car, CAR_CAPS.odometer),
    soc: readNumber(car, CAR_CAPS.soc),
    range: readNumber(car, CAR_CAPS.range),
    target: readNumber(car, CAR_CAPS.target),
    temp: carOutside ?? (isFiniteNumber(houseOutside) ? Number(houseOutside) : null),
    tempSource: carOutside !== null ? "auto" : "huis",
    plugged: pluggedRaw === true || normalizeName(pluggedRaw) === "ja",
    carCharging: isChargingState(chargingRaw),
    chargingText: chargingRaw ?? null,
    dataTime: readCap(car, CAR_CAPS.dataTime).value ?? null,
    carChargedKwh: readNumber(car, CAR_CAPS.chargedEnergy),
    meter: readNumber(charger, CHARGER_CAPS.meter),
    lastSessionKwh: readNumber(charger, CHARGER_CAPS.lastSession),
    chargerPower: readNumber(charger, CHARGER_CAPS.power),
    chargerState: chargerStateRaw ?? null,
    chargerCharging: isChargingState(chargerStateRaw)
  };
}


function emptyCarTracker() {

  return {
    version: 1,
    since: null,
    samples: 0,
    last: null,
    days: {},
    sessions: [],
    active: null,
    away: null,
    sinceSession: { km: 0, tempSum: 0, tempW: 0, awayCharged: false }
  };
}


async function loadCarTracker(env) {

  const raw =
    await env.HOMEY_KV.get(CAR.trackerKey);

  const parsed =
    safeJsonParse(raw);

  return parsed?.version === 1
    ? parsed
    : emptyCarTracker();
}


async function saveCarTracker(env, tracker) {

  await env.HOMEY_KV.put(
    CAR.trackerKey,
    JSON.stringify(tracker)
  );
}


function carDay(tracker, key) {

  if (!tracker.days[key]) {
    tracker.days[key] = {
      km: 0,
      socKm: 0,
      driveKwh: 0,
      homeKwh: 0,
      awayKwh: 0,
      tempSum: 0,
      tempW: 0,
      houseTempSum: 0,
      houseTempN: 0
    };
  }

  return tracker.days[key];
}


function finite(value) {
  return value !== null && value !== undefined && Number.isFinite(Number(value));
}


// Pure functie: verwerkt één meting. Exporteerbaar voor tests.
function applyCarSample(tracker, cur) {

  const prev =
    tracker.last;

  const day =
    carDay(tracker, amsterdamDateKey(cur.t));

  tracker.samples += 1;
  tracker.since = tracker.since || cur.t;

  if (finite(cur.temp)) {
    day.houseTempSum += Number(cur.temp);
    day.houseTempN += 1;
  }

  if (prev) {

    let dOdo =
      finite(cur.odo) && finite(prev.odo)
        ? cur.odo - prev.odo
        : 0;

    if (dOdo < 0 || dOdo > CAR.maxStepKm) {
      dOdo = 0;
    }

    let homeKwh =
      finite(cur.meter) && finite(prev.meter)
        ? cur.meter - prev.meter
        : 0;

    if (homeKwh < 0 || homeKwh > 100) {
      homeKwh = 0;
    }

    const dSoc =
      finite(cur.soc) && finite(prev.soc)
        ? cur.soc - prev.soc
        : null;

    day.km += dOdo;
    day.homeKwh += homeKwh;

    tracker.sinceSession.km += dOdo;

    if (dOdo > 0.5 && finite(cur.temp)) {
      day.tempSum += Number(cur.temp) * dOdo;
      day.tempW += dOdo;
      tracker.sinceSession.tempSum += Number(cur.temp) * dOdo;
      tracker.sinceSession.tempW += dOdo;
    }

    const chargingNow =
      homeKwh >= CAR.meterStepKwh ||
      cur.carCharging ||
      prev.carCharging;

    // De auto werkt kilometerstand en accu% niet altijd tegelijk bij.
    // Daarom per dag optellen: alle km en alle accudaling buiten het laden
    // (stilstandverbruik zoals voorverwarmen telt dus mee).
    if (dSoc !== null && !chargingNow) {

      day.socKm += dOdo;

      if (dSoc < 0) {
        day.driveKwh += -dSoc / 100 * CAR.usableCapacityKwh;
      }
      // dSoc > 0 zonder thuisladen: snellader of late update, niet meetellen.
    }

    // ---- Laadsessies (Peblar-meter) ----

    if (homeKwh >= CAR.meterStepKwh) {

      if (!tracker.active) {
        tracker.active = {
          start: prev.t,
          meterStart: prev.meter,
          socStart: prev.soc ?? null,
          lastIncrease: cur.t
        };
      }

      tracker.active.lastIncrease = cur.t;
      tracker.lastHomeChargeAt = cur.t;
    }

    if (
      tracker.active &&
      cur.t - tracker.active.lastIncrease > CAR.sessionIdleMs
    ) {
      closeCarSession(tracker, cur);
    }

    // ---- Laden onderweg: accu% stijgt, Peblar staat stil ----

    const awayRise =
      dSoc !== null &&
      dSoc >= CAR.awayMinSocStep &&
      homeKwh < CAR.meterStepKwh &&
      !cur.chargerCharging &&
      !tracker.active &&
      !(tracker.lastHomeChargeAt && cur.t - tracker.lastHomeChargeAt < CAR.homeSocGraceMs);

    if (awayRise) {

      if (!tracker.away) {
        tracker.away = {
          start: prev.t,
          socStart: prev.soc,
          lastIncrease: cur.t
        };
      }

      tracker.away.lastIncrease = cur.t;
      tracker.away.socAfter = cur.soc;
      tracker.away.rangeAfter = cur.range;
      tracker.away.odo = cur.odo;
      tracker.away.temp = cur.temp;
      tracker.away.carChargedKwh = cur.carChargedKwh ?? null;

      day.awayKwh += dSoc / 100 * CAR.usableCapacityKwh;
      tracker.sinceSession.awayCharged = true;
    }

    if (
      tracker.away &&
      !awayRise &&
      cur.t - tracker.away.lastIncrease >= CAR.awayIdleMs
    ) {
      closeAwaySession(tracker);
    }
  }

  // Bereik/accu% na laden later bijwerken zodra de auto rapporteert.
  const lastSession =
    tracker.sessions[tracker.sessions.length - 1];

  if (
    lastSession &&
    cur.t <= lastSession.end + CAR.settleMs
  ) {
    if (finite(cur.range) && (!finite(lastSession.rangeAfter) || cur.range > lastSession.rangeAfter)) {
      lastSession.rangeAfter = cur.range;
    }

    if (finite(cur.soc) && (!finite(lastSession.socAfter) || cur.soc > lastSession.socAfter)) {
      lastSession.socAfter = cur.soc;
    }
  }

  tracker.last = {
    t: cur.t,
    odo: cur.odo,
    soc: cur.soc,
    range: cur.range,
    meter: cur.meter,
    temp: cur.temp,
    carCharging: cur.carCharging
  };

  pruneCarTracker(tracker);

  return tracker;
}


function closeCarSession(tracker, cur) {

  const active =
    tracker.active;

  const kwh =
    finite(cur.meter) && finite(active.meterStart)
      ? Math.max(0, cur.meter - active.meterStart)
      : null;

  const since =
    tracker.sinceSession;

  const km =
    since.km;

  tracker.sessions.push({
    where: "thuis",
    start: active.start,
    end: active.lastIncrease,
    kwh: kwh !== null ? Math.round(kwh * 100) / 100 : null,
    socStart: active.socStart,
    socAfter: finite(cur.soc) ? cur.soc : null,
    rangeAfter: finite(cur.range) ? cur.range : null,
    odo: finite(cur.odo) ? cur.odo : null,
    kmSincePrev: Math.round(km * 10) / 10,
    tempSincePrev: since.tempW > 0 ? Math.round(since.tempSum / since.tempW * 10) / 10 : null,
    // Stopcontact-verbruik incl. laadverlies; alleen als er sinds de vorige
    // thuislaadbeurt niet onderweg is geladen.
    kwhPer100SincePrev: kwh !== null && km >= 20 && !since.awayCharged
      ? Math.round(kwh / km * 1000) / 10
      : null
  });

  tracker.active = null;
  tracker.sinceSession = { km: 0, tempSum: 0, tempW: 0, awayCharged: false };
}


function closeAwaySession(tracker) {

  const away =
    tracker.away;

  const socGain =
    finite(away.socAfter) && finite(away.socStart)
      ? away.socAfter - away.socStart
      : null;

  tracker.sessions.push({
    where: "onderweg",
    start: away.start,
    end: away.lastIncrease,
    // Energie in de accu (zonder laadverlies), of wat de auto zelf meldt.
    kwh: finite(away.carChargedKwh) && away.carChargedKwh > 0
      ? round(away.carChargedKwh, 1)
      : socGain !== null ? round(socGain / 100 * CAR.usableCapacityKwh, 1) : null,
    socStart: away.socStart ?? null,
    socAfter: away.socAfter ?? null,
    rangeAfter: away.rangeAfter ?? null,
    odo: away.odo ?? null,
    kmSincePrev: null,
    tempSincePrev: null,
    kwhPer100SincePrev: null
  });

  tracker.away = null;
}


function pruneCarTracker(tracker) {

  const keys =
    Object.keys(tracker.days).sort();

  for (const key of keys.slice(0, Math.max(0, keys.length - CAR.keepDays))) {
    delete tracker.days[key];
  }

  if (tracker.sessions.length > CAR.keepSessions) {
    tracker.sessions = tracker.sessions.slice(-CAR.keepSessions);
  }
}


function round(value, decimals) {

  if (!finite(value)) {
    return null;
  }

  const factor =
    Math.pow(10, decimals);

  return Math.round(Number(value) * factor) / factor;
}


function dayTemperature(day) {

  if (day.tempW > 0) {
    return day.tempSum / day.tempW;
  }

  return day.houseTempN > 0
    ? day.houseTempSum / day.houseTempN
    : null;
}


function fitConsumptionModel(points) {

  // Gewogen (km) lineaire regressie: kWh/100 = a + b * temperatuur.
  const usable =
    points.filter(p => finite(p.temp) && finite(p.kwhPer100) && p.km > 0);

  if (usable.length < CAR.minModelPoints) {
    return { ready: false, n: usable.length, needed: CAR.minModelPoints };
  }

  let sw = 0, sx = 0, sy = 0;

  for (const p of usable) {
    sw += p.km;
    sx += p.km * p.temp;
    sy += p.km * p.kwhPer100;
  }

  const mx = sx / sw;
  const my = sy / sw;

  let sxx = 0, sxy = 0, syy = 0;

  for (const p of usable) {
    sxx += p.km * (p.temp - mx) * (p.temp - mx);
    sxy += p.km * (p.temp - mx) * (p.kwhPer100 - my);
    syy += p.km * (p.kwhPer100 - my) * (p.kwhPer100 - my);
  }

  // Te weinig spreiding in temperatuur: alleen een gemiddelde.
  const slope =
    sxx > 1e-6 && (sxx / sw) >= 1
      ? sxy / sxx
      : 0;

  const intercept =
    my - slope * mx;

  const r2 =
    syy > 0 && slope !== 0
      ? (sxy * sxy) / (sxx * syy)
      : 0;

  const temps =
    usable.map(p => p.temp);

  const tempSpread =
    Math.max(...usable.map(p => p.temp)) - Math.min(...usable.map(p => p.temp));

  // Pas een temperatuurtrend gebruiken als die echt iets zegt; anders het gemiddelde.
  const trusted =
    usable.length >= CAR.minTrendPoints &&
    tempSpread >= CAR.minTrendSpread &&
    r2 >= CAR.minTrendR2;

  return {
    ready: true,
    trusted,
    n: usable.length,
    slope: round(slope, 3),
    intercept: round(intercept, 2),
    r2: round(r2, 2),
    meanConsumption: round(my, 1),
    tempMin: round(Math.min(...temps), 1),
    tempMax: round(Math.max(...temps), 1)
  };
}


function predictConsumption(model, temperature) {

  if (!model.ready || !finite(temperature)) {
    return null;
  }

  // Niet ver buiten het gemeten bereik extrapoleren.
  const t =
    Math.min(model.tempMax + 5, Math.max(model.tempMin - 5, Number(temperature)));

  const value =
    model.trusted
      ? model.intercept + model.slope * t
      : model.meanConsumption;

  return Math.min(40, Math.max(10, value));
}


function sumDays(entries) {

  return entries.reduce(
    (acc, [, day]) => {
      acc.km += day.km;
      acc.socKm += day.socKm;
      acc.driveKwh += day.driveKwh;
      acc.homeKwh += day.homeKwh;
      acc.awayKwh += day.awayKwh || 0;
      return acc;
    },
    { km: 0, socKm: 0, driveKwh: 0, homeKwh: 0, awayKwh: 0 }
  );
}


function periodSummary(tracker, days, nowKey) {

  const all =
    Object.entries(tracker.days).sort((a, b) => a[0].localeCompare(b[0]));

  const cutoff =
    amsterdamDateKey(Date.now() - (days - 1) * 86400000);

  const inPeriod =
    all.filter(([key]) => key >= cutoff && key <= nowKey);

  const firstKey =
    all.length ? all[0][0] : nowKey;

  // Delen door het aantal dagen dat er werkelijk gemeten wordt.
  const startKey =
    firstKey > cutoff ? firstKey : cutoff;

  const dayCount =
    Math.max(1, Math.round((Date.parse(nowKey) - Date.parse(startKey)) / 86400000) + 1);

  const sum =
    sumDays(inPeriod);

  return {
    days: dayCount,
    km: round(sum.km, 0),
    kmPerDay: round(sum.km / dayCount, 1),
    kwhPerDay: round(sum.driveKwh / dayCount, 1),
    homeKwh: round(sum.homeKwh, 1),
    awayKwh: round(sum.awayKwh, 1),
    kwhPer100: sum.socKm >= 5 ? round(sum.driveKwh / sum.socKm * 100, 1) : null
  };
}


function buildCarDashboard(tracker, sample, forecastTemperature) {

  if (!sample.carFound) {
    return {
      available: false,
      message: "Geen apparaat met 'ID.7' in de naam gevonden."
    };
  }

  const nowKey =
    amsterdamDateKey(Date.now());

  const today =
    tracker.days[nowKey] || null;

  const modelCutoff =
    amsterdamDateKey(Date.now() - CAR.modelDays * 86400000);

  let points =
    Object.entries(tracker.days)
      .filter(([key, day]) => key >= modelCutoff && day.socKm >= CAR.minModelKm)
      .map(([key, day]) => ({
        date: key,
        temp: round(dayTemperature(day), 1),
        kwhPer100: round(day.driveKwh / day.socKm * 100, 1),
        km: round(day.socKm, 0)
      }));

  let modelSource =
    "accu";

  // Geen accu% beschikbaar: model op laadbeurten (incl. laadverlies).
  if (!points.length) {
    points =
      tracker.sessions
        .filter(s => finite(s.kwhPer100SincePrev) && finite(s.tempSincePrev))
        .map(s => ({
          date: amsterdamDateKey(s.end),
          temp: s.tempSincePrev,
          kwhPer100: s.kwhPer100SincePrev,
          km: s.kmSincePrev
        }));

    modelSource =
      "laadpaal";
  }

  const model =
    fitConsumptionModel(points);

  const predictionTemp =
    finite(forecastTemperature)
      ? Number(forecastTemperature)
      : sample.temp;

  const predicted =
    predictConsumption(model, predictionTemp);

  const target =
    finite(sample.target) ? sample.target : 80;

  const lastSession =
    tracker.sessions[tracker.sessions.length - 1] || null;

  return {
    available: true,
    name: sample.carName,
    chargerName: sample.chargerName,
    capacityKwh: CAR.usableCapacityKwh,

    live: {
      soc: sample.soc,
      range: sample.range,
      odometer: sample.odo,
      outside: sample.temp,
      outsideSource: sample.tempSource,
      target,
      plugged: sample.plugged,
      charging: sample.carCharging || sample.chargerCharging,
      chargingText: sample.chargingText,
      chargerState: sample.chargerState,
      chargerPowerKw: finite(sample.chargerPower) ? round(sample.chargerPower / 1000, 1) : null,
      dataTime: sample.dataTime
    },

    today: today
      ? {
          km: round(today.km, 0),
          kwhPer100: today.socKm >= 5 ? round(today.driveKwh / today.socKm * 100, 1) : null,
          kwh: round(today.driveKwh, 1)
        }
      : { km: 0, kwhPer100: null, kwh: 0 },

    week: periodSummary(tracker, 7, nowKey),
    month: periodSummary(tracker, 30, nowKey),

    lastSession: lastSession
      ? {
          where: lastSession.where || "thuis",
          end: lastSession.end,
          socStart: lastSession.socStart ?? null,
          kwh: lastSession.kwh,
          socAfter: lastSession.socAfter,
          rangeAfter: lastSession.rangeAfter,
          kmSincePrev: lastSession.kmSincePrev,
          kwhPer100SincePrev: lastSession.kwhPer100SincePrev
        }
      : {
          end: null,
          kwh: sample.lastSessionKwh,
          socAfter: null,
          rangeAfter: null
        },

    sessions:
      tracker.sessions.slice(-5).reverse(),

    charging:
      tracker.active
        ? {
            where: "thuis",
            since: tracker.active.start,
            kwh: finite(sample.meter) && finite(tracker.active.meterStart)
              ? round(sample.meter - tracker.active.meterStart, 1)
              : null
          }
        : tracker.away
          ? {
              where: "onderweg",
              since: tracker.away.start,
              kwh: finite(tracker.away.socAfter) && finite(tracker.away.socStart)
                ? round((tracker.away.socAfter - tracker.away.socStart) / 100 * CAR.usableCapacityKwh, 1)
                : null
            }
          : null,

    model: {
      ...model,
      source: modelSource,
      points: points.slice(-90)
    },

    prediction: {
      temperature: round(predictionTemp, 1),
      temperatureSource: finite(forecastTemperature) ? "verwachting vandaag" : "nu",
      kwhPer100: round(predicted, 1),
      rangeNow: predicted && finite(sample.soc)
        ? Math.round(sample.soc / 100 * CAR.usableCapacityKwh / predicted * 100)
        : null,
      rangeAtTarget: predicted
        ? Math.round(target / 100 * CAR.usableCapacityKwh / predicted * 100)
        : null
    },

    // Wat de auto zelf aangeeft (bereik/accu%): bruikbaar zolang het model nog leert.
    carEstimate:
      finite(sample.soc) && sample.soc > 0 && finite(sample.range) && sample.range > 0
        ? {
            kwhPer100: round(sample.soc / 100 * CAR.usableCapacityKwh / sample.range * 100, 1),
            rangeAtTarget: Math.round(sample.range * target / sample.soc),
            rangeFull: Math.round(sample.range * 100 / sample.soc)
          }
        : null,

    tracking: {
      since: tracker.since,
      samples: tracker.samples,
      lastSample: tracker.last?.t || null,
      socAvailable: finite(sample.soc)
    }
  };
}


function houseOutsideFromDevices(devices) {

  const mhi =
    findDeviceByName(devices, ["Beneden", "MHI Beneden"]);

  return getCapability(mhi, "measure_temperature.outdoor");
}


async function runCarTracker(env) {

  const result =
    await getManagerData(env, PATH_DEVICES);

  const devices =
    objectValues(result.data);

  const sample =
    readCarSample(devices, houseOutsideFromDevices(devices));

  if (!sample.carFound && !sample.chargerFound) {
    return { stored: false, reason: "Auto en laadpaal niet gevonden.", sample };
  }

  let tracker =
    await loadCarTracker(env);

  let backfill =
    null;

  // Eenmalig de geschiedenis uit Homey Insights inlezen.
  if (!tracker.backfillTried) {
    backfill = await buildTrackerFromInsights(env, devices, "last7Days");
    tracker = backfill.tracker || tracker;
    tracker.backfillTried = true;
  }

  tracker =
    applyCarSample(tracker, sample);

  await saveCarTracker(env, tracker);

  return {
    stored: true,
    samples: tracker.samples,
    backfill: backfill ? backfill.summary : null,
    sample
  };
}


// ---- Geschiedenis uit Homey Insights ----

const CAR_INSIGHTS_STEP_MS =
  15 * 60 * 1000;

async function fetchInsightsSeries(env, deviceId, capabilityId, resolution) {

  if (!deviceId || !capabilityId) {
    return { ok: false, error: "capability onbekend", values: [] };
  }

  const uri =
    "homey:device:" + deviceId;

  // Homey Pro 2023 gebruikt het volledige log-id, oudere versies alleen de capability.
  const candidates = [
    uri + ":" + capabilityId,
    capabilityId
  ];

  let lastError =
    null;

  for (const id of candidates) {

    const { response } =
      await homeyProFetch(
        env,
        "/api/manager/insights/log/" + uri + "/" + id + "/entry?resolution=" + encodeURIComponent(resolution)
      );

    if (!response.ok) {
      lastError = "HTTP " + response.status;
      await response.text();
      continue;
    }

    const data =
      await parseJsonResponse(response);

    const raw =
      Array.isArray(data?.values)
        ? data.values
        : Array.isArray(data)
          ? data
          : [];

    const values =
      raw
        .map(entry => ({ t: Date.parse(entry.t), v: entry.v }))
        .filter(entry => Number.isFinite(entry.t) && finite(entry.v))
        .map(entry => ({ t: entry.t, v: Number(entry.v) }))
        .sort((a, b) => a.t - b.t);

    return { ok: true, id, values };
  }

  return { ok: false, error: lastError, values: [] };
}


function valueAt(series, time, state) {

  // Laatste bekende waarde op of vóór `time` (series is gesorteerd).
  while (state.index + 1 < series.length && series[state.index + 1].t <= time) {
    state.index += 1;
  }

  return series[state.index] && series[state.index].t <= time
    ? series[state.index].v
    : null;
}


async function buildTrackerFromInsights(env, devices, resolution) {

  const car =
    findDeviceByNamePart(devices, CAR.deviceNames);

  const charger =
    findDeviceByNamePart(devices, CAR.chargerNames);

  const wanted = {
    soc: [car, readCap(car, CAR_CAPS.soc).id],
    odo: [car, readCap(car, CAR_CAPS.odometer).id],
    range: [car, readCap(car, CAR_CAPS.range).id],
    temp: [car, readCap(car, CAR_CAPS.outside).id],
    meter: [charger, readCap(charger, CHARGER_CAPS.meter).id]
  };

  const keys =
    Object.keys(wanted);

  const results =
    await Promise.all(
      keys.map(key =>
        fetchInsightsSeries(env, wanted[key][0]?.id, wanted[key][1], resolution)
          .catch(error => ({ ok: false, error: error.message, values: [] }))
      )
    );

  const series = {};
  const summary = { resolution, series: {} };

  keys.forEach((key, index) => {
    series[key] = results[index].values;
    summary.series[key] = results[index].ok
      ? { points: results[index].values.length, id: results[index].id }
      : { error: results[index].error };
  });

  if (series.soc.length < 2 || series.odo.length < 1) {
    summary.used = false;
    summary.reason = "Te weinig Insights-data voor accuniveau of kilometerstand.";
    return { tracker: null, summary };
  }

  const start =
    Math.min(...keys.filter(key => series[key].length).map(key => series[key][0].t));

  const end =
    Date.now() - CAR_INSIGHTS_STEP_MS;

  const tracker =
    emptyCarTracker();

  const states = {};
  keys.forEach(key => { states[key] = { index: 0 }; });

  for (let t = Math.ceil(start / CAR_INSIGHTS_STEP_MS) * CAR_INSIGHTS_STEP_MS; t <= end; t += CAR_INSIGHTS_STEP_MS) {
    applyCarSample(tracker, {
      t,
      odo: valueAt(series.odo, t, states.odo),
      soc: valueAt(series.soc, t, states.soc),
      range: valueAt(series.range, t, states.range),
      temp: valueAt(series.temp, t, states.temp),
      meter: valueAt(series.meter, t, states.meter),
      target: null,
      carCharging: false,
      chargerCharging: false,
      plugged: false,
      carChargedKwh: null
    });
  }

  tracker.backfilledAt = Date.now();
  tracker.backfillFrom = start;

  summary.used = true;
  summary.from = new Date(start).toISOString();
  summary.samples = tracker.samples;
  summary.sessions = tracker.sessions.length;

  return { tracker, summary };
}


async function handleCarBackfill(env, url) {

  try {

    const resolution =
      ["last24Hours", "last7Days", "last14Days", "last31Days"].includes(url.searchParams.get("resolution"))
        ? url.searchParams.get("resolution")
        : "last7Days";

    const result =
      await getManagerData(env, PATH_DEVICES);

    const devices =
      objectValues(result.data);

    const backfill =
      await buildTrackerFromInsights(env, devices, resolution);

    if (!backfill.tracker) {
      return jsonResponse({ success: false, ...backfill.summary }, 422);
    }

    const sample =
      readCarSample(devices, houseOutsideFromDevices(devices));

    const tracker =
      applyCarSample({ ...backfill.tracker, backfillTried: true }, sample);

    await saveCarTracker(env, tracker);

    return jsonResponse({ success: true, ...backfill.summary, totalSamples: tracker.samples });

  } catch (error) {

    return jsonResponse({ success: false, error: error.message }, 500);
  }
}


function forecastTemperatureToday(weather) {

  const today =
    weather?.today;

  if (today && finite(today.min) && finite(today.max)) {
    return (Number(today.min) + Number(today.max)) / 2;
  }

  return weather?.current?.temperature ?? null;
}


async function handleCar(env) {

  try {

    const [deviceResult, tracker, weather] =
      await Promise.all([
        getManagerData(env, PATH_DEVICES),
        loadCarTracker(env),
        fetchOpenMeteoWeather(env, false)
      ]);

    const devices =
      objectValues(deviceResult.data);

    const sample =
      readCarSample(devices, houseOutsideFromDevices(devices));

    return jsonResponse({
      success: true,
      car: buildCarDashboard(tracker, sample, forecastTemperatureToday(weather))
    });

  } catch (error) {

    return jsonResponse({ success: false, error: error.message }, 500);
  }
}


async function handleCarDebug(env, url) {

  try {

    const result =
      await getManagerData(env, PATH_DEVICES);

    const devices =
      objectValues(result.data);

    const describe = device =>
      device
        ? {
            name: device.name,
            id: device.id,
            capabilities: Object.entries(device.capabilitiesObj || {}).map(
              ([id, cap]) => ({ id, title: cap?.title ?? null, value: cap?.value ?? null, units: cap?.units ?? null })
            )
          }
        : null;

    const car =
      findDeviceByNamePart(devices, CAR.deviceNames);

    const charger =
      findDeviceByNamePart(devices, CAR.chargerNames);

    const mapping = {};

    for (const [key, spec] of Object.entries(CAR_CAPS)) {
      mapping["car." + key] = readCap(car, spec);
    }

    for (const [key, spec] of Object.entries(CHARGER_CAPS)) {
      mapping["charger." + key] = readCap(charger, spec);
    }

    let sampleResult =
      null;

    if (url.searchParams.get("sample") === "1") {
      sampleResult = await runCarTracker(env);
    }

    return jsonResponse({
      success: true,
      mapping,
      sampleResult,
      car: describe(car),
      charger: describe(charger)
    });

  } catch (error) {

    return jsonResponse({ success: false, error: error.message }, 500);
  }
}


// ============================================================
// 13C. ENERGIE, SLIM LADEN EN EXTRA INFORMATIE (V2.22)
// ============================================================

const ENERGY = {
  trackerKey:
    "energy_tracker_v1",

  pricesKey:
    "energy_prices_v1",

  // Energiebelasting 2026 incl. btw (eerste schijf).
  taxKwh:
    0.11085,

  taxM3:
    0.7268,

  // Inkoopvergoeding Zonneplan incl. btw (stand augustus 2026).
  supplierMarkupKwh:
    0.0199,

  supplierMarkupM3:
    0.08,

  pricesFreshMs:
    60 * 60 * 1000,

  keepDays:
    400,

  // Laadvermogen Peblar (3 fasen, 16 A) en laadrendement.
  chargerKw:
    11,

  chargeEfficiency:
    0.92,

  // Slim laden: auto moet uiterlijk dan klaar zijn.
  readyHour:
    7,

  smartChargeKey:
    "smart_charge_v1",

  lowBatteryPercent:
    20
};

const HOME_LOCATION = {
  query: "1625RC 19",
  latitude: 52.6425,
  longitude: 5.0597
};

const TRAVEL_DESTINATIONS = [
  { label: "Werk", query: "Bijlmerdreef 24, Amsterdam" }
];

const WASTE = {
  baseUrl: "https://inzamelkalender.hvcgroep.nl",
  postcode: "1625RC",
  houseNumber: "19",
  cacheKey: "waste_hvc_v1",
  freshMs: 12 * 60 * 60 * 1000
};

// Isolate-geheugen: overleeft een paar minuten tussen verzoeken, kost geen KV-schrijfacties.
const MEMO = new Map();

async function memo(key, ttlMs, loader) {

  const hit =
    MEMO.get(key);

  if (hit && Date.now() - hit.at < ttlMs) {
    return hit.value;
  }

  const value =
    await loader();

  MEMO.set(key, { at: Date.now(), value });

  return value;
}


// ---- Prijzen (EnergyZero) ----

function amsterdamMidnightUtc(dayOffset) {

  // Middernacht Europe/Amsterdam als UTC-tijdstip.
  const now = new Date(Date.now() + dayOffset * 86400000);
  const key = amsterdamDateKey(now.getTime());
  const probe = Date.parse(key + "T00:00:00Z");
  const local = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Amsterdam", hour: "2-digit", hour12: false }).format(new Date(probe));
  const offsetHours = Number(local) % 24;
  return probe - offsetHours * 3600000;
}

async function fetchEnergyZero(usageType, from, till) {

  const params =
    new URLSearchParams({
      fromDate: new Date(from).toISOString(),
      tillDate: new Date(till).toISOString(),
      interval: "4",
      usageType: String(usageType),
      inclBtw: "true"
    });

  const response =
    await fetch("https://api.energyzero.nl/v1/energyprices?" + params.toString(), {
      headers: { Accept: "application/json" }
    });

  if (!response.ok) {
    throw new Error("EnergyZero HTTP " + response.status);
  }

  const data =
    await response.json();

  return (Array.isArray(data?.Prices) ? data.Prices : [])
    .map(item => ({ start: Date.parse(item.readingDate), spot: Number(item.price) }))
    .filter(item => Number.isFinite(item.start) && Number.isFinite(item.spot))
    .sort((a, b) => a.start - b.start);
}

async function loadPrices(env, force = false) {

  return await memo("prices", force ? 0 : 5 * 60 * 1000, async () => {

    const cached =
      safeJsonParse(await env.HOMEY_KV.get(ENERGY.pricesKey));

    const hasTomorrow =
      cached?.electricity?.some(p => p.start >= amsterdamMidnightUtc(1));

    const afterPublish =
      new Date().getUTCHours() >= 12;

    if (
      !force &&
      cached?.fetchedAt &&
      Date.now() - cached.fetchedAt < ENERGY.pricesFreshMs &&
      (hasTomorrow || !afterPublish)
    ) {
      return cached;
    }

    try {

      const from = amsterdamMidnightUtc(0);
      const till = amsterdamMidnightUtc(2) - 1000;

      const [electricity, gas] =
        await Promise.all([
          fetchEnergyZero(1, from, till),
          fetchEnergyZero(3, from, till).catch(() => [])
        ]);

      const result = {
        fetchedAt: Date.now(),
        electricity: electricity.map(p => ({
          start: p.start,
          spot: round(p.spot, 4),
          total: round(p.spot + ENERGY.taxKwh + ENERGY.supplierMarkupKwh, 4)
        })),
        gas: gas.map(p => ({
          start: p.start,
          spot: round(p.spot, 4),
          total: round(p.spot + ENERGY.taxM3 + ENERGY.supplierMarkupM3, 4)
        }))
      };

      if (result.electricity.length) {
        await env.HOMEY_KV.put(ENERGY.pricesKey, JSON.stringify(result), { expirationTtl: 3 * 86400 });
        return result;
      }

      return cached || result;

    } catch (error) {

      if (cached) {
        return { ...cached, warning: error.message };
      }

      return { electricity: [], gas: [], warning: error.message };
    }
  });
}

function priceAt(series, time) {

  if (!Array.isArray(series) || !series.length) {
    return null;
  }

  let match = null;

  for (const item of series) {
    if (item.start <= time) {
      match = item;
    } else {
      break;
    }
  }

  return match && time - match.start < 3 * 3600000
    ? match.total
    : null;
}


// ---- Energie-tracker (cron, elke 15 minuten) ----

function isHeatingDevice(device) {

  const cls =
    String(device?.class || "").toLowerCase();

  const name =
    normalizeName(device?.name);

  const hasPower =
    Boolean(device?.capabilitiesObj?.measure_power || device?.capabilitiesObj?.meter_power);

  if (!hasPower) {
    return false;
  }

  return (
    ["heater", "thermostat", "airconditioning", "heatpump", "fan"].includes(cls) ||
    ["eurom", "sensibo", "mhi", "airzone", "kachel", "airco", "convector"].some(part => name.includes(part)) ||
    name === "beneden"
  );
}

function readEnergySample(devices) {

  const meter =
    devices.find(device => device.capabilitiesObj?.["meter_power.daily"] && device.capabilitiesObj?.["measure_power.l1"]) || null;

  const charger =
    findDeviceByNamePart(devices, CAR.chargerNames);

  const heaters =
    devices
      .filter(isHeatingDevice)
      .filter(device => device.id !== charger?.id)
      .map(device => ({
        id: device.id,
        name: device.name,
        zone: device.zone || null,
        meter: isFiniteNumber(getCapability(device, "meter_power")) ? Number(getCapability(device, "meter_power")) : null,
        power: isFiniteNumber(getCapability(device, "measure_power")) ? Number(getCapability(device, "measure_power")) : null
      }));

  return {
    t: Date.now(),
    elecDaily: isFiniteNumber(getCapability(meter, "meter_power.daily")) ? Number(getCapability(meter, "meter_power.daily")) : null,
    gasDaily: isFiniteNumber(getCapability(meter, "meter_gas.daily")) ? Number(getCapability(meter, "meter_gas.daily")) : null,
    carMeter: readNumber(charger, CHARGER_CAPS.meter),
    heaters
  };
}

function dailyDelta(cur, prev, prevT, curT) {

  if (!finite(cur) || !finite(prev)) {
    return 0;
  }

  // Dagteller springt rond middernacht terug naar 0.
  if (amsterdamDateKey(prevT) !== amsterdamDateKey(curT) || cur < prev) {
    return Math.max(0, cur);
  }

  return Math.max(0, cur - prev);
}

function applyEnergySample(tracker, sample, prices) {

  const prev =
    tracker.last;

  const key =
    amsterdamDateKey(sample.t);

  if (!tracker.days[key]) {
    tracker.days[key] = { elecKwh: 0, elecCost: 0, gasM3: 0, gasCost: 0, carKwh: 0, carCost: 0, heat: {} };
  }

  const day =
    tracker.days[key];

  if (prev && sample.t - prev.t < 6 * 3600000) {

    const priceE = priceAt(prices.electricity, prev.t + (sample.t - prev.t) / 2);
    const priceG = priceAt(prices.gas, prev.t + (sample.t - prev.t) / 2);

    const elec = dailyDelta(sample.elecDaily, prev.elecDaily, prev.t, sample.t);
    const gas = dailyDelta(sample.gasDaily, prev.gasDaily, prev.t, sample.t);

    let car =
      finite(sample.carMeter) && finite(prev.carMeter) ? sample.carMeter - prev.carMeter : 0;

    if (car < 0 || car > 100) {
      car = 0;
    }

    day.elecKwh += elec;
    day.gasM3 += gas;
    day.carKwh += car;

    if (priceE !== null) {
      day.elecCost += elec * priceE;
      day.carCost += car * priceE;
    }

    if (priceG !== null) {
      day.gasCost += gas * priceG;
    }

    const hours =
      (sample.t - prev.t) / 3600000;

    for (const heater of sample.heaters) {

      const before =
        (prev.heaters || []).find(item => item.id === heater.id);

      let kwh = 0;

      if (finite(heater.meter) && finite(before?.meter) && heater.meter >= before.meter) {
        kwh = heater.meter - before.meter;
      } else if (finite(heater.power) && finite(before?.power)) {
        // Gemiddeld vermogen x tijd (benadering).
        kwh = (heater.power + before.power) / 2 / 1000 * hours;
      }

      if (kwh <= 0 || kwh > 20) {
        continue;
      }

      const entry =
        day.heat[heater.id] || (day.heat[heater.id] = { name: heater.name, zone: heater.zone, kwh: 0, cost: 0 });

      entry.kwh += kwh;
      entry.cost += priceE !== null ? kwh * priceE : 0;
      entry.name = heater.name;
      entry.zone = heater.zone;
    }
  }

  tracker.last = sample;

  const keys =
    Object.keys(tracker.days).sort();

  for (const old of keys.slice(0, Math.max(0, keys.length - ENERGY.keepDays))) {
    delete tracker.days[old];
  }

  return tracker;
}

async function runEnergyTracker(env, devices) {

  const prices =
    await loadPrices(env);

  const tracker =
    safeJsonParse(await env.HOMEY_KV.get(ENERGY.trackerKey)) || { version: 1, days: {}, last: null };

  applyEnergySample(tracker, readEnergySample(devices), prices);

  await env.HOMEY_KV.put(ENERGY.trackerKey, JSON.stringify(tracker));

  return tracker;
}


// ---- Slim laden ----

function findCheapestWindow(prices, hoursNeeded, from, until) {

  const slots =
    (prices.electricity || []).filter(p => p.start + 3600000 > from && p.start < until);

  if (!slots.length || hoursNeeded <= 0) {
    return null;
  }

  const n =
    Math.min(Math.max(1, Math.ceil(hoursNeeded)), slots.length);

  let best = null;

  for (let i = 0; i + n <= slots.length; i += 1) {

    const window =
      slots.slice(i, i + n);

    // Alleen aaneengesloten uren.
    if (window[window.length - 1].start - window[0].start !== (n - 1) * 3600000) {
      continue;
    }

    const avg =
      window.reduce((sum, p) => sum + p.total, 0) / n;

    if (!best || avg < best.avg) {
      best = { start: Math.max(window[0].start, from), end: window[0].start + n * 3600000, avg };
    }
  }

  return best;
}

function buildSmartChargeAdvice(prices, carSample, plan) {

  const target =
    finite(carSample.target) ? carSample.target : 80;

  const soc =
    finite(carSample.soc) ? carSample.soc : null;

  const now =
    Date.now();

  // Uiterlijk 07:00 de eerstvolgende ochtend.
  let deadline =
    amsterdamMidnightUtc(0) + ENERGY.readyHour * 3600000;

  if (deadline <= now + 3600000) {
    deadline = amsterdamMidnightUtc(1) + ENERGY.readyHour * 3600000;
  }

  if (soc === null) {
    return { available: false, reason: "Accuniveau onbekend." };
  }

  const needKwh =
    Math.max(0, (target - soc) / 100 * CAR.usableCapacityKwh / ENERGY.chargeEfficiency);

  const hours =
    needKwh / ENERGY.chargerKw;

  const nowPrice =
    priceAt(prices.electricity, now);

  const window =
    needKwh > 0.5 ? findCheapestWindow(prices, hours, now, deadline) : null;

  return {
    available: true,
    target,
    soc,
    needKwh: round(needKwh, 1),
    hours: round(hours, 1),
    deadline,
    window: window
      ? {
          start: window.start,
          end: window.end,
          avgPrice: round(window.avg, 3),
          cost: round(window.avg * needKwh, 2),
          costNow: nowPrice !== null ? round(nowPrice * needKwh, 2) : null
        }
      : null,
    plan: plan || null
  };
}

async function loadSmartChargePlan(env) {
  return safeJsonParse(await env.HOMEY_KV.get(ENERGY.smartChargeKey));
}

function chargerControlCapability(charger) {

  const caps =
    charger?.capabilitiesObj || {};

  for (const id of ["evcharger_charging", "charging", "onoff"]) {
    if (caps[id] && caps[id].setable !== false) {
      return id;
    }
  }

  return null;
}

async function handleSmartChargeAction(env, request) {

  try {

    const body =
      await request.json().catch(() => ({}));

    if (body?.enable === false) {

      const existing =
        await loadSmartChargePlan(env);

      await env.HOMEY_KV.delete(ENERGY.smartChargeKey);

      // Gepauzeerd voor het plan? Dan de laadpaal weer vrijgeven.
      if (existing && !existing.started) {
        const devices = objectValues((await getManagerData(env, PATH_DEVICES)).data);
        const charger = findDeviceByNamePart(devices, CAR.chargerNames);
        if (charger && existing.capability) {
          await setDeviceCapability(env, charger.id, existing.capability, true);
        }
      }

      await clearDashboardCache(env);
      return jsonResponse({ success: true, action: "smart-charge", enabled: false });
    }

    const [deviceResult, prices] =
      await Promise.all([getManagerData(env, PATH_DEVICES), loadPrices(env)]);

    const devices =
      objectValues(deviceResult.data);

    const charger =
      findDeviceByNamePart(devices, CAR.chargerNames);

    const capability =
      chargerControlCapability(charger);

    if (!capability) {
      return jsonResponse({ success: false, error: "De Peblar kan via Homey niet gestart/gestopt worden (geen evcharger_charging)." }, 422);
    }

    const sample =
      readCarSample(devices, null);

    const advice =
      buildSmartChargeAdvice(prices, sample, null);

    if (!advice.window) {
      return jsonResponse({ success: false, error: "Geen laadvenster nodig of geen prijzen beschikbaar." }, 422);
    }

    const plan = {
      createdAt: Date.now(),
      start: advice.window.start,
      end: advice.window.end,
      deadline: advice.deadline,
      target: advice.target,
      capability,
      started: false
    };

    // Nu niet laden tot het goedkope venster begint.
    if (Date.now() < plan.start && getCapability(charger, capability) === true) {
      await setDeviceCapability(env, charger.id, capability, false);
    }

    await env.HOMEY_KV.put(ENERGY.smartChargeKey, JSON.stringify(plan), { expirationTtl: 2 * 86400 });
    await clearDashboardCache(env);

    return jsonResponse({ success: true, action: "smart-charge", enabled: true, plan });

  } catch (error) {

    return jsonResponse({ success: false, error: error.message }, 500);
  }
}

async function runSmartCharge(env, devices) {

  const plan =
    await loadSmartChargePlan(env);

  if (!plan) {
    return null;
  }

  const charger =
    findDeviceByNamePart(devices, CAR.chargerNames);

  const sample =
    readCarSample(devices, null);

  const now =
    Date.now();

  const reached =
    finite(sample.soc) && sample.soc >= plan.target;

  if (now >= plan.deadline || reached || !charger) {
    await env.HOMEY_KV.delete(ENERGY.smartChargeKey);
    return { done: true, reached };
  }

  if (!plan.started && now >= plan.start - 5 * 60000) {
    await setDeviceCapability(env, charger.id, plan.capability, true);
    plan.started = true;
    await env.HOMEY_KV.put(ENERGY.smartChargeKey, JSON.stringify(plan), { expirationTtl: 2 * 86400 });
    return { started: true };
  }

  return { waiting: true };
}


// ---- Batterijen, offline en tijdlijn ----

function buildAttention(devices, excludeIds) {

  const battery =
    devices
      .filter(device => !excludeIds.includes(device.id))
      .map(device => {
        const level = getCapability(device, "measure_battery");
        const alarm = getCapability(device, "alarm_battery") === true;
        return { id: device.id, name: device.name, level: isFiniteNumber(level) ? Number(level) : null, alarm };
      })
      .filter(item => item.alarm || (item.level !== null && item.level <= ENERGY.lowBatteryPercent))
      .sort((a, b) => (a.level ?? -1) - (b.level ?? -1))
      .slice(0, 10);

  const offline =
    devices
      .filter(device => device.available === false && !excludeIds.includes(device.id))
      .map(device => ({ id: device.id, name: device.name, reason: device.unavailableMessage || null }))
      .slice(0, 10);

  return { battery, offline };
}

async function loadTimeline(env) {

  return await memo("timeline", 60 * 1000, async () => {

    try {

      const { response } =
        await homeyProFetch(env, "/api/manager/notifications/notification");

      if (!response.ok) {
        await response.text();
        return { available: false, error: "HTTP " + response.status };
      }

      const items =
        objectValues(await parseJsonResponse(response))
          .map(item => ({
            time: Date.parse(item.dateCreated || item.date || 0),
            text: String(item.excerpt || item.title || "").replace(/\*\*/g, "").slice(0, 160)
          }))
          .filter(item => item.text && Number.isFinite(item.time))
          .sort((a, b) => b.time - a.time)
          .slice(0, 12);

      return { available: true, items };

    } catch (error) {
      return { available: false, error: error.message };
    }
  });
}


// ---- Buienradar (komende 2 uur) ----

async function loadRain() {

  return await memo("rain", 5 * 60 * 1000, async () => {

    try {

      const response =
        await fetch(
          "https://gadgets.buienradar.nl/data/raintext/?lat=" + HOME_LOCATION.latitude.toFixed(2) + "&lon=" + HOME_LOCATION.longitude.toFixed(2),
          { headers: { "User-Agent": "home-control-center (persoonlijk gebruik)" } }
        );

      if (!response.ok) {
        throw new Error("Buienradar HTTP " + response.status);
      }

      const points =
        (await response.text())
          .trim()
          .split(/\r?\n/)
          .map(line => line.split("|"))
          .filter(parts => parts.length === 2)
          .map(([value, time]) => {
            const level = Number(value);
            // Buienradar: mm/u = 10^((waarde - 109) / 32)
            const mm = level > 0 ? Math.pow(10, (level - 109) / 32) : 0;
            return { time: time.trim(), mm: round(mm, 2) };
          });

      const firstRain =
        points.find(point => point.mm >= 0.1) || null;

      return {
        available: points.length > 0,
        points,
        firstRain,
        maxMm: points.length ? Math.max(...points.map(point => point.mm)) : 0
      };

    } catch (error) {
      return { available: false, error: error.message, points: [] };
    }
  });
}


// ---- Afvalkalender (HVC) ----

async function loadWaste(env) {

  return await memo("waste", 60 * 60 * 1000, async () => {

    const cached =
      safeJsonParse(await env.HOMEY_KV.get(WASTE.cacheKey));

    if (cached?.fetchedAt && Date.now() - cached.fetchedAt < WASTE.freshMs) {
      return cached;
    }

    try {

      let bagId =
        cached?.bagId || null;

      if (!bagId) {
        const address = await (await fetch(WASTE.baseUrl + "/rest/adressen/" + WASTE.postcode + "-" + WASTE.houseNumber)).json();
        bagId = Array.isArray(address) && address[0] ? address[0].bagId : null;
      }

      if (!bagId) {
        throw new Error("Adres niet gevonden bij HVC.");
      }

      const streams =
        await (await fetch(WASTE.baseUrl + "/rest/adressen/" + bagId + "/afvalstromen")).json();

      const items =
        (Array.isArray(streams) ? streams : [])
          .filter(item => item && item.ophaaldatum)
          .map(item => ({
            type: String(item.menu_title || item.title || "Afval").trim(),
            date: item.ophaaldatum
          }))
          .sort((a, b) => a.date.localeCompare(b.date));

      const result = { fetchedAt: Date.now(), bagId, items };

      await env.HOMEY_KV.put(WASTE.cacheKey, JSON.stringify(result), { expirationTtl: 7 * 86400 });

      return result;

    } catch (error) {
      return cached ? { ...cached, warning: error.message } : { items: [], error: error.message };
    }
  });
}


// ---- Reistijd (TomTom, met actueel verkeer) ----

async function geocodePdok(query) {

  const response =
    await fetch("https://api.pdok.nl/bzk/locatieserver/search/v3_1/free?rows=1&q=" + encodeURIComponent(query));

  const data =
    await response.json();

  const point =
    data?.response?.docs?.[0]?.centroide_ll;

  const match =
    /POINT\(([-\d.]+) ([-\d.]+)\)/.exec(point || "");

  return match ? { latitude: Number(match[2]), longitude: Number(match[1]) } : null;
}

async function loadTravel(env) {

  if (!env.TOMTOM_API_KEY) {
    return { available: false, reason: "Geen TOMTOM_API_KEY ingesteld." };
  }

  return await memo("travel", 5 * 60 * 1000, async () => {

    const results = [];

    for (const destination of TRAVEL_DESTINATIONS) {

      try {

        const geoKey =
          "geo_" + destination.query;

        let coords =
          safeJsonParse(await env.HOMEY_KV.get(geoKey));

        if (!coords) {
          coords = await geocodePdok(destination.query);
          if (coords) {
            await env.HOMEY_KV.put(geoKey, JSON.stringify(coords));
          }
        }

        if (!coords) {
          throw new Error("Adres niet gevonden.");
        }

        const url =
          "https://api.tomtom.com/routing/1/calculateRoute/" +
          HOME_LOCATION.latitude + "," + HOME_LOCATION.longitude + ":" +
          coords.latitude + "," + coords.longitude +
          "/json?traffic=true&travelMode=car&routeType=fastest&key=" + encodeURIComponent(env.TOMTOM_API_KEY);

        const response =
          await fetch(url);

        if (!response.ok) {
          throw new Error("TomTom HTTP " + response.status);
        }

        const summary =
          (await response.json())?.routes?.[0]?.summary || {};

        results.push({
          label: destination.label,
          minutes: Math.round((summary.travelTimeInSeconds || 0) / 60),
          delayMinutes: Math.round((summary.trafficDelayInSeconds || 0) / 60),
          km: round((summary.lengthInMeters || 0) / 1000, 0)
        });

      } catch (error) {
        results.push({ label: destination.label, error: error.message });
      }
    }

    return { available: true, routes: results };
  });
}


// ---- Samenvatting voor het dashboard ----

function sumEnergyDays(tracker, fromKey) {

  const total = { elecKwh: 0, elecCost: 0, gasM3: 0, gasCost: 0, carKwh: 0, carCost: 0 };

  for (const [key, day] of Object.entries(tracker?.days || {})) {
    if (key < fromKey) continue;
    for (const field of Object.keys(total)) {
      total[field] += day[field] || 0;
    }
  }

  for (const field of Object.keys(total)) {
    total[field] = round(total[field], 2);
  }

  return total;
}

function buildEnergyDashboard(tracker, prices, devices, zonesById, carSample, plan) {

  const todayKey =
    amsterdamDateKey(Date.now());

  const monthKey =
    todayKey.slice(0, 8) + "01";

  const today =
    sumEnergyDays(tracker, todayKey);

  const month =
    sumEnergyDays(tracker, monthKey);

  const heat = {};

  for (const [key, day] of Object.entries(tracker?.days || {})) {
    if (key < monthKey) continue;
    for (const [id, entry] of Object.entries(day.heat || {})) {
      const device = devices.find(item => item.id === id);
      const room = zonesById[device?.zone || entry.zone]?.name || entry.name;
      const target = heat[room] || (heat[room] = { room, todayKwh: 0, todayCost: 0, monthKwh: 0, monthCost: 0, devices: [] });
      if (!target.devices.includes(entry.name)) target.devices.push(entry.name);
      target.monthKwh += entry.kwh;
      target.monthCost += entry.cost;
      if (key === todayKey) {
        target.todayKwh += entry.kwh;
        target.todayCost += entry.cost;
      }
    }
  }

  const heating =
    Object.values(heat)
      .map(item => ({
        ...item,
        todayKwh: round(item.todayKwh, 2),
        todayCost: round(item.todayCost, 2),
        monthKwh: round(item.monthKwh, 1),
        monthCost: round(item.monthCost, 2)
      }))
      .sort((a, b) => b.monthCost - a.monthCost);

  const now =
    Date.now();

  const from =
    amsterdamMidnightUtc(0);

  const priceSeries =
    (prices.electricity || []).filter(p => p.start >= from).map(p => ({ start: p.start, total: p.total }));

  return {
    pricesAvailable: priceSeries.length > 0,
    priceWarning: prices.warning || null,
    priceNow: priceAt(prices.electricity, now),
    gasPriceNow: priceAt(prices.gas, now),
    prices: priceSeries,
    today,
    month,
    heating,
    trackingSince: tracker?.days ? Object.keys(tracker.days).sort()[0] || null : null,
    smartCharge: buildSmartChargeAdvice(prices, carSample, plan),
    markup: { kwh: ENERGY.supplierMarkupKwh, m3: ENERGY.supplierMarkupM3 }
  };
}


async function runEnergyJobs(env) {

  const result =
    await getManagerData(env, PATH_DEVICES);

  const devices =
    objectValues(result.data);

  await runEnergyTracker(env, devices);

  return await runSmartCharge(env, devices);
}


async function handleEnergyDebug(env) {

  try {

    const result =
      await getManagerData(env, PATH_DEVICES);

    const devices =
      objectValues(result.data);

    const charger =
      findDeviceByNamePart(devices, CAR.chargerNames);

    return jsonResponse({
      success: true,
      sample: readEnergySample(devices),
      chargerControl: chargerControlCapability(charger),
      heatingDevices: devices.filter(isHeatingDevice).map(d => ({ id: d.id, name: d.name, class: d.class, zone: d.zone })),
      prices: await loadPrices(env, true)
    });

  } catch (error) {
    return jsonResponse({ success: false, error: error.message }, 500);
  }
}


// ============================================================
// 14. DASHBOARD DATA
// ============================================================

async function buildDashboardData(env) {

  const [
    deviceResult,
    zoneResult,
    logicResult,
    openMeteoWeather,
    carTracker,
    energyPrices,
    energyTrackerRaw,
    smartChargePlan,
    timeline,
    rain,
    waste,
    travel
  ] =
    await Promise.all([
      getManagerData(
        env,
        PATH_DEVICES
      ),

      getManagerData(
        env,
        PATH_ZONES
      ),

      getManagerData(
        env,
        PATH_LOGIC
      ),

      fetchOpenMeteoWeather(
        env,
        false
      ),

      loadCarTracker(env),

      loadPrices(env).catch(error => ({ electricity: [], gas: [], warning: error.message })),

      env.HOMEY_KV.get(ENERGY.trackerKey).catch(() => null),

      loadSmartChargePlan(env).catch(() => null),

      loadTimeline(env).catch(error => ({ available: false, error: error.message })),

      loadRain().catch(error => ({ available: false, error: error.message, points: [] })),

      loadWaste(env).catch(error => ({ items: [], error: error.message })),

      loadTravel(env).catch(error => ({ available: false, reason: error.message }))
    ]);

  const devices =
    objectValues(
      deviceResult.data
    );

  const zones =
    mapZones(
      zoneResult.data
    );

  const variables =
    objectValues(
      logicResult.data
    ).map(
      mapLogicVariable
    );

  const zonesById = {};

  for (const zone of zones) {
    zonesById[zone.id] =
      zone;
  }

  const climateAnalysis =
    findDeviceByName(
      devices,
      [
        "Klimaat Analyse woonkamer"
      ]
    );

  const mhi =
    findDeviceByName(
      devices,
      [
        "Beneden",
        "MHI Beneden"
      ]
    );

  const sensibo =
    findDeviceByName(
      devices,
      [
        "Sensibo Woonkamer",
        "Sensibo"
      ]
    );

  const vincent =
    findDeviceByName(
      devices,
      ["Vincent"]
    );

  const roos =
    findDeviceByName(
      devices,
      ["Roos"]
    );

  const killswitch =
    findDeviceByName(
      devices,
      ["Killswitch"]
    );

  const slidingDoor =
    findDeviceByName(
      devices,
      [
        "Schuifpui",
        "Schuifpui contact"
      ]
    );

  const frontDoor =
    findDeviceByName(
      devices,
      [
        "Voordeur T1",
        "Voordeur"
      ]
    );

  const garageDoor =
    findDeviceByName(
      devices,
      [
        "Garagedeur",
        "Garage deur"
      ]
    );

  const energyMeter =
    devices.find(
      device =>
        device.capabilitiesObj
          ?.["meter_power.daily"] &&
        device.capabilitiesObj
          ?.["measure_power.l1"]
    ) ||
    null;

  const smartLock =
    devices.find(
      device =>
        device.capabilitiesObj
          ?.locked
    ) ||
    null;


  const radio =
    devices.find(
      device =>
        normalizeName(device.name).includes("radio") &&
        device.capabilitiesObj?.onoff
    ) ||
    null;

  const climateState =
    parseClimateState(
      variables
    );

  const lightingState =
    parseLightingState(
      variables
    );

  const climateAutomation =
    deriveClimateAutomation(
      climateState,
      climateAnalysis,
      mhi,
      sensibo
    );

  const airzone =
    buildAirzoneDashboard(
      devices,
      variables
    );

  const vincentHome =
    getCapability(
      vincent,
      "presence"
    ) === true;

  const roosHome =
    getCapability(
      roos,
      "presence"
    ) === true;

  const logicPresence =
    Boolean(
      logicValue(
        variables,
        ["Aanwezigheid"],
        false
      )
    );

  const actualTemperature =
    getCapabilityByTitle(
      climateAnalysis,
      "Actual temperature"
    );

  const predictedTemperature =
    getCapabilityByTitle(
      climateAnalysis,
      "Predicted temperature"
    );

  const comfortTarget =
    getCapabilityByTitle(
      climateAnalysis,
      "Comfort target"
    );

  const outsideTemperature =
    getCapabilityByTitle(
      climateAnalysis,
      "Outdoor temperature"
    ) ??
    logicValue(
      variables,
      [
        "Actuele temp. buiten"
      ],
      null
    ) ??
    getCapability(
      mhi,
      "measure_temperature.outdoor"
    );

  const car =
    buildCarDashboard(
      carTracker,
      readCarSample(
        devices,
        outsideTemperature
      ),
      forecastTemperatureToday(
        openMeteoWeather
      )
    );

  const carSampleNow =
    readCarSample(
      devices,
      outsideTemperature
    );

  const energyCosts =
    buildEnergyDashboard(
      safeJsonParse(energyTrackerRaw),
      energyPrices,
      devices,
      zonesById,
      carSampleNow,
      smartChargePlan
    );

  const attention = {
    // De auto telt niet mee: zijn "batterij" is de rijaccu.
    ...buildAttention(devices, [findDeviceByNamePart(devices, CAR.deviceNames)?.id].filter(Boolean)),
    timeline
  };

  const temperatureTrend =
    getCapabilityByTitle(
      climateAnalysis,
      "Temperature trend"
    ) ??
    climateState
      .smoothedTrendPerHour;

  const lights =
    devices.filter(
      device =>
        device.class === "light"
    );

  const availableLights =
    lights.filter(
      device =>
        device.available !== false
    );

  const lightsOn =
    availableLights.filter(
      device =>
        getCapability(
          device,
          "onoff"
        ) === true
    );

  const lightingByZone = {};

  for (const light of lights) {

    const zoneName =
      zonesById[
        light.zone
      ]?.name ||
      "Onbekende ruimte";

    if (
      !lightingByZone[
        zoneName
      ]
    ) {

      lightingByZone[
        zoneName
      ] = {
        total:
          0,

        available:
          0,

        on:
          0,

        dimValues:
          []
      };
    }

    const item =
      lightingByZone[
        zoneName
      ];

    item.total += 1;

    if (
      light.available !== false
    ) {
      item.available += 1;
    }

    if (
      light.available !== false &&
      getCapability(
        light,
        "onoff"
      ) === true
    ) {

      item.on += 1;

      const dim =
        getCapability(
          light,
          "dim"
        );

      if (
        isFiniteNumber(dim)
      ) {

        item.dimValues.push(
          Number(dim)
        );
      }
    }
  }

  for (
    const item
    of Object.values(
      lightingByZone
    )
  ) {

    if (
      item.dimValues.length
    ) {

      const average =
        item.dimValues.reduce(
          (sum, value) =>
            sum + value,
          0
        ) /
        item.dimValues.length;

      item.averageDimPercentage =
        Math.round(
          average * 100
        );

    } else {

      item.averageDimPercentage =
        null;
    }

    delete item.dimValues;
  }

  const slidingDoorLogic =
    Boolean(
      logicValue(
        variables,
        ["Schuifpui open"],
        false
      )
    );

  const slidingDoorOpen =
    getCapability(
      slidingDoor,
      "alarm_contact"
    ) === true ||
    slidingDoorLogic;

  const frontDoorOpen =
    getCapability(
      frontDoor,
      "alarm_contact"
    ) === true;

  const garageOpen =
    getCapability(
      garageDoor,
      "alarm_contact"
    ) === true;

  const frontDoorLocked =
    getCapability(
      smartLock,
      "locked"
    ) === true;

  const warnings = [];

  if (garageOpen) {

    warnings.push({
      code:
        "GARAGE_OPEN",

      severity:
        "warning",

      message:
        "Garagedeur is open."
    });
  }

  if (frontDoorOpen) {

    warnings.push({
      code:
        "FRONT_DOOR_OPEN",

      severity:
        "warning",

      message:
        "Voordeur staat open."
    });
  }

  if (
    smartLock &&
    !frontDoorLocked
  ) {

    warnings.push({
      code:
        "FRONT_DOOR_UNLOCKED",

      severity:
        "warning",

      message:
        "Voordeur is niet vergrendeld."
    });
  }

  if (slidingDoorOpen) {

    warnings.push({
      code:
        "SLIDING_DOOR_OPEN",

      severity:
        "warning",

      message:
        "Schuifpui staat open."
    });
  }

  return {
    success:
      true,

    apiVersion:
      4,

    generatedAt:
      new Date()
        .toISOString(),

    homey: {
      id:
        deviceResult.session.homeyId,

      name:
        deviceResult.session.homeyName,

      softwareVersion:
        deviceResult.session.softwareVersion,

      connected:
        true
    },

    house: {
      anyoneHome:
        vincentHome ||
        roosHome ||
        logicPresence,

      devicePresence:
        vincentHome ||
        roosHome,

      logicPresence,

      sleeping:
        Boolean(
          logicValue(
            variables,
            ["Slapen"],
            false
          )
        ),

      vacation:
        Boolean(
          logicValue(
            variables,
            ["Vakantie"],
            false
          )
        ),

      daylight:
        Boolean(
          logicValue(
            variables,
            ["Daglicht"],
            false
          )
        ),

      cooking:
        Boolean(
          logicValue(
            variables,
            ["Koken"],
            false
          )
        ),

      comfortBoost:
        Boolean(
          logicValue(
            variables,
            ["Comfort boost"],
            false
          )
        ),

      killswitch:
        getCapability(
          killswitch,
          "onoff"
        ) === true,

      warnings
    },

    presence: {

      vincent: {
        home:
          vincentHome,

        mode:
          getCapability(
            vincent,
            "presence_mode"
          ),

        lastSeen:
          getCapability(
            vincent,
            "lastseen_datetime"
          ),

        available:
          vincent?.available !==
          false
      },

      roos: {
        home:
          roosHome,

        mode:
          getCapability(
            roos,
            "presence_mode"
          ),

        lastSeen:
          getCapability(
            roos,
            "lastseen_datetime"
          ),

        available:
          roos?.available !==
          false
      }
    },

    climate: {
      actual:
        actualTemperature,

      predicted:
        predictedTemperature,

      comfortTarget,

      outside:
        outsideTemperature,

      trend:
        temperatureTrend,

      humidity:
        getCapability(
          sensibo,
          "measure_humidity"
        ),

      automation:
        climateAutomation,

      state:
        climateState,

      history:
        climateState.history ||
        [],

      upstairs:
        airzone,

      sensibo: {
        on:
          getCapability(
            sensibo,
            "se_onoff"
          ),

        temperature:
          getCapability(
            sensibo,
            "measure_temperature"
          ),

        target:
          getCapability(
            sensibo,
            "target_temperature"
          ),

        humidity:
          getCapability(
            sensibo,
            "measure_humidity"
          ),

        mode:
          getCapability(
            sensibo,
            "thermostat_mode"
          ),

        fan:
          getCapability(
            sensibo,
            "se_fanlevel"
          ),

        available:
          sensibo?.available !==
          false
      },

      mhi: {
        on:
          getCapability(
            mhi,
            "onoff"
          ),

        mode:
          getCapability(
            mhi,
            "operating_mode"
          ),

        thermostatMode:
          getCapability(
            mhi,
            "thermostat_mode"
          ),

        fan:
          getCapability(
            mhi,
            "fan_speed"
          ),

        temperature:
          getCapability(
            mhi,
            "measure_temperature"
          ),

        outside:
          getCapability(
            mhi,
            "measure_temperature.outdoor"
          ),

        target:
          getCapability(
            mhi,
            "target_temperature"
          ),

        compressorActive:
          getCapability(
            mhi,
            "compressor_active"
          ),

        power:
          getCapability(
            mhi,
            "measure_power"
          ),

        available:
          mhi?.available !==
          false
      }
    },

    lighting: {
      needed:
        Boolean(
          logicValue(
            variables,
            [
              "Verlichting nodig"
            ],
            false
          )
        ),

      hallNeeded:
        Boolean(
          logicValue(
            variables,
            [
              "Verlichting hal nodig"
            ],
            false
          )
        ),

      total:
        lights.length,

      available:
        availableLights.length,

      on:
        lightsOn.length,

      allOff:
        lightsOn.length === 0,

      indoorAllOff:
        availableLights
          .filter(light => {
            const name = normalizeName(light.name);
            return !name.includes("buiten") &&
              !name.includes("voordeur") &&
              !name.includes("garage");
          })
          .every(light => getCapability(light, "onoff") !== true),

      automation:
        lightingState,

      byZone:
        lightingByZone,

      activeLights:
        lightsOn.map(
          light => {

            const dim =
              getCapability(
                light,
                "dim"
              );

            return {
              id:
                light.id,

              name:
                light.name,

              zone:
                zonesById[
                  light.zone
                ]?.name ||
                null,

              dim,

              dimPercentage:
                isFiniteNumber(dim)
                  ? Math.round(
                      Number(dim) *
                      100
                    )
                  : null
            };
          }
        )
    },

    weather:
      openMeteoWeather,

    car,

    attention,

    rain,

    waste,

    travel,

    energy: {
      costs:
        energyCosts,

      currentPower:
        getCapability(
          energyMeter,
          "measure_power"
        ),

      today:
        getCapability(
          energyMeter,
          "meter_power.daily"
        ),

      gasToday:
        getCapability(
          energyMeter,
          "meter_gas.daily"
        ),

      phase1:
        getCapability(
          energyMeter,
          "measure_power.l1"
        ),

      phase2:
        getCapability(
          energyMeter,
          "measure_power.l2"
        ),

      phase3:
        getCapability(
          energyMeter,
          "measure_power.l3"
        ),

      available:
        energyMeter?.available !==
        false
    },

    security: {
      garage: {
        open:
          garageOpen
      },

      slidingDoor: {
        open:
          slidingDoorOpen
      },

      frontDoor: {
        open:
          frontDoorOpen,

        locked:
          frontDoorLocked
      },

      warningCount:
        warnings.length
    },

    media: {
      radio: {
        on:
          getCapability(
            radio,
            "onoff"
          ),

        available:
          radio?.available !==
          false
      }
    },

    diagnostics: {
      deviceCount:
        devices.length,

      zoneCount:
        zones.length,

      logicVariableCount:
        variables.length,

      climateStateParsed:
        climateState.available ===
        true,

      lightingStateParsed:
        lightingState.available ===
        true,

      airzoneZonesFound:
        Object
          .values(
            airzone.zones
          )
          .filter(
            zone =>
              zone.available
          )
          .length
    },

    apiSecurity: {
      oauthAccessTokenExposed:
        false,

      oauthRefreshTokenExposed:
        false,

      delegationTokenExposed:
        false,

      homeySessionTokenExposed:
        false,

      clientSecretExposed:
        false
    }
  };
}


// ============================================================
// 15. DASHBOARD CACHE
// ============================================================

// Zuinig cachen (V2.15):
// - Snelle cache (30 s) in de Cloudflare Cache API: gratis, geen KV-schrijfacties.
// - KV alleen als noodkopie voor als Homey even onbereikbaar is,
//   hooguit één keer per DASHBOARD_KV_SAVE_INTERVAL_MS geschreven.
// - Quick actions wissen alleen de snelle cache (geen KV-delete meer).

const DASHBOARD_EDGE_CACHE_URL =
  PUBLIC_ORIGIN + "/__cache/dashboard-v2";

const DASHBOARD_KV_SAVE_INTERVAL_MS =
  10 * 60 * 1000;


function dashboardEdgeRequest() {

  return new Request(
    DASHBOARD_EDGE_CACHE_URL
  );
}


async function loadEdgeDashboardCache() {

  try {

    const response =
      await caches.default.match(
        dashboardEdgeRequest()
      );

    return response
      ? await response.json()
      : null;

  } catch {
    return null;
  }
}


async function saveEdgeDashboardCache(cache) {

  try {

    await caches.default.put(
      dashboardEdgeRequest(),
      new Response(
        JSON.stringify(cache),
        {
          headers: {
            "Content-Type":
              "application/json",

            // Bewaren tot de stale-grens; vers/oud bepaalt cachedAt.
            "Cache-Control":
              "max-age=" +
              Math.round(DASHBOARD_CACHE_STALE_MS / 1000)
          }
        }
      )
    );

  } catch {
    // Cache API niet beschikbaar (bijv. editor-preview): gewoon doorgaan.
  }
}


async function deleteEdgeDashboardCache() {

  try {

    await caches.default.delete(
      dashboardEdgeRequest()
    );

  } catch {
    // negeren
  }
}


async function loadDashboardCache(env) {

  const raw =
    await env.HOMEY_KV.get(
      DASHBOARD_CACHE_KEY
    );

  if (!raw) {
    return null;
  }

  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}


async function saveDashboardBackupIfDue(
  env,
  cache
) {

  const backup =
    await loadDashboardCache(env);

  if (
    backup?.cachedAt &&
    cache.cachedAt - backup.cachedAt <
      DASHBOARD_KV_SAVE_INTERVAL_MS
  ) {
    return false;
  }

  await env.HOMEY_KV.put(
    DASHBOARD_CACHE_KEY,
    JSON.stringify(cache),
    {
      expirationTtl:
        3600
    }
  );

  return true;
}


function cacheAgeOf(cache) {

  return cache?.cachedAt
    ? Date.now() - cache.cachedAt
    : Infinity;
}


async function handleDashboard(
  env,
  force = false,
  ctx = null
) {

  const edge =
    await loadEdgeDashboardCache();

  const edgeAge =
    cacheAgeOf(edge);

  if (
    !force &&
    edge?.payload &&
    edgeAge <
      DASHBOARD_CACHE_FRESH_MS
  ) {

    return jsonResponse({
      ...edge.payload,

      source:
        "cache",

      stale:
        false,

      cacheAgeMs:
        edgeAge
    });
  }

  try {

    const payload =
      await buildDashboardData(env);

    const cache = {
      cachedAt:
        Date.now(),

      payload
    };

    const persist =
      Promise.all([
        saveEdgeDashboardCache(cache),
        saveDashboardBackupIfDue(env, cache)
      ]).catch(
        error => console.error("Dashboard cache save failed:", error.message)
      );

    if (ctx?.waitUntil) {
      ctx.waitUntil(persist);
    } else {
      await persist;
    }

    return jsonResponse({
      ...payload,

      source:
        "live",

      stale:
        false,

      cacheAgeMs:
        0
    });

  } catch (error) {

    let cached =
      edge;

    let cacheAge =
      edgeAge;

    if (
      !cached?.payload ||
      cacheAge >= DASHBOARD_CACHE_STALE_MS
    ) {
      cached = await loadDashboardCache(env);
      cacheAge = cacheAgeOf(cached);
    }

    if (
      cached?.payload &&
      cacheAge <
        DASHBOARD_CACHE_STALE_MS
    ) {

      return jsonResponse({
        ...cached.payload,

        success:
          true,

        source:
          "stale-cache",

        stale:
          true,

        cacheAgeMs:
          cacheAge,

        warning:
          error.message
      });
    }

    return jsonResponse(
      {
        success:
          false,

        error:
          error.message,

        recovery:
          "Open /auth/login if Homey authorization has been revoked."
      },
      500
    );
  }
}


// ============================================================
// 16. AUTH ROUTES
// ============================================================

function handleLogin(env) {

  const state =
    crypto.randomUUID();

  const authUrl =
    new URL(
      HOMEY_AUTHORIZE_URL
    );

  /*
   * Keep this exactly as in the working Worker.
   */

  authUrl.searchParams.set(
    "response_type",
    "code"
  );

  authUrl.searchParams.set(
    "client_id",
    env.HOMEY_CLIENT_ID
  );

  authUrl.searchParams.set(
    "redirect_uri",
    REDIRECT_URI
  );

  authUrl.searchParams.set(
    "state",
    state
  );

  return new Response(
    null,
    {
      status:
        302,

      headers: {
        Location:
          authUrl.toString(),

        "Set-Cookie":
          `homey_oauth_state=${encodeURIComponent(state)}; ` +
          "Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=600",

        "Cache-Control":
          "no-store"
      }
    }
  );
}


async function handleCallback(
  request,
  env,
  url
) {

  const code =
    url.searchParams.get(
      "code"
    );

  const returnedState =
    url.searchParams.get(
      "state"
    );

  const expectedState =
    getCookie(
      request,
      "homey_oauth_state"
    );

  if (!code) {

    return textResponse(
      "No Homey authorization code was received.",
      400
    );
  }

  if (
    !expectedState ||
    !returnedState ||
    expectedState !==
      returnedState
  ) {

    return textResponse(
      "Homey OAuth state validation failed.",
      400
    );
  }

  try {

    const tokenData =
      await requestHomeyOAuthToken(
        env,
        {
          grant_type:
            "authorization_code",

          code,

          redirect_uri:
            REDIRECT_URI
        }
      );

    await saveOAuthTokens(
      env,
      tokenData
    );

    await deleteHomeySession(
      env
    );

    await env.HOMEY_KV.delete(
      DASHBOARD_CACHE_KEY
    );

    // Na inloggen meteen door naar het dashboard.
    return redirectResponse(
      "/dashboard",
      {
        "Set-Cookie":
          "homey_oauth_state=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0"
      }
    );

  } catch (error) {

    return textResponse(
      "Homey OAuth failed.\n\n" +
      error.message,
      500
    );
  }
}


async function handleAuthStatus(env) {

  try {

    const tokens =
      await loadOAuthTokens(env);

    const session =
      await loadHomeySession(env);

    return jsonResponse({
      connected:
        Boolean(
          tokens?.access_token &&
          tokens?.refresh_token
        ),

      accessTokenExpiresAt:
        tokens?.expires_at
          ? new Date(
              Number(
                tokens.expires_at
              )
            ).toISOString()
          : null,

      homeySessionCached:
        Boolean(
          session?.sessionToken
        ),

      homeyName:
        session?.homeyName ||
        null,

      accessTokenExposed:
        false,

      refreshTokenExposed:
        false,

      sessionTokenExposed:
        false,

      clientSecretExposed:
        false
    });

  } catch (error) {

    return jsonResponse(
      {
        connected:
          false,

        error:
          error.message
      },
      500
    );
  }
}


async function handleLogout(env) {

  await Promise.all([
    deleteOAuthTokens(env),

    deleteHomeySession(env),

    env.HOMEY_KV.delete(
      DASHBOARD_CACHE_KEY
    ),

    env.HOMEY_KV.delete(
      WEATHER_CACHE_KEY
    )
  ]);

  return textResponse(
    `Homey credentials deleted.

Reconnect via:
/auth/login`
  );
}


async function handleClearCache(env) {

  await Promise.all([
    deleteEdgeDashboardCache(),
    env.HOMEY_KV.delete(
      DASHBOARD_CACHE_KEY
    ),
    env.HOMEY_KV.delete(
      WEATHER_CACHE_KEY
    )
  ]);

  return jsonResponse({
    success:
      true,

    message:
      "Dashboard and Open-Meteo cache cleared."
  });
}


// ============================================================
// 17. FRONTEND
// ============================================================

const DASHBOARD_HTML = String.raw`<!DOCTYPE html>
<html lang="nl">
<head>
<meta charset="UTF-8">

<meta
  name="viewport"
  content="width=device-width, initial-scale=1, viewport-fit=cover"
>

<meta
  name="theme-color"
  content="#080b10"
>

<title>Home Control Center</title>
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'%3E%3Crect width='100' height='100' rx='24' fill='%23111a2b'/%3E%3Cpath d='M22 48L50 24L78 48V78H58V58H42V78H22Z' fill='%2360a5fa'/%3E%3C/svg%3E">

<style>

:root {
  color-scheme: dark;

  --background: #080b10;
  --card: rgba(18,24,34,0.91);
  --border: rgba(255,255,255,0.075);
  --text: #f5f7fa;
  --soft: #99a5b5;
  --faint: #687587;

  --green: #4ade80;
  --green-soft: rgba(74,222,128,0.13);

  --blue: #60a5fa;
  --blue-soft: rgba(96,165,250,0.15);

  --orange: #fb923c;
  --orange-soft: rgba(251,146,60,0.14);

  --purple: #c084fc;
  --purple-soft: rgba(192,132,252,0.14);

  --red: #fb7185;
  --red-soft: rgba(251,113,133,0.14);
}

* {
  box-sizing: border-box;
}

html,
body {
  min-height: 100%;
  margin: 0;
  background: var(--background);
}

body {
  color: var(--text);

  font-family:
    Inter,
    -apple-system,
    BlinkMacSystemFont,
    "Segoe UI",
    sans-serif;

  background:
    radial-gradient(
      circle at 10% 5%,
      rgba(37,99,235,0.16),
      transparent 28%
    ),
    radial-gradient(
      circle at 90% 15%,
      rgba(14,165,233,0.08),
      transparent 25%
    ),
    radial-gradient(
      circle at 55% 100%,
      rgba(124,58,237,0.08),
      transparent 30%
    ),
    var(--background);

  -webkit-font-smoothing:
    antialiased;
}

.app {
  width: min(1550px,100%);
  margin: 0 auto;
  padding: 22px;
}

.topbar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 20px;
  margin-bottom: 20px;
}

.brand {
  display: flex;
  align-items: center;
  gap: 14px;
}

.logo {
  width: 46px;
  height: 46px;

  display: grid;
  place-items: center;

  border-radius: 15px;

  color: #93c5fd;
  font-size: 23px;

  background:
    linear-gradient(
      145deg,
      rgba(96,165,250,0.28),
      rgba(37,99,235,0.08)
    );

  border:
    1px solid rgba(96,165,250,0.25);
}

h1 {
  margin: 0;

  font-size:
    clamp(21px,2.2vw,30px);

  letter-spacing:
    -0.04em;
}

.subtitle {
  margin-top: 6px;
  color: var(--soft);
  font-size: 12px;
}

.header-right {
  display: flex;
  align-items: center;
  gap: 14px;
}

.connection {
  display: flex;
  align-items: center;
  gap: 8px;

  padding: 9px 13px;

  border-radius: 999px;

  color: #86efac;
  background: var(--green-soft);

  font-size: 11px;
  font-weight: 700;
  text-transform: uppercase;
}

.connection.error {
  color: #fda4af;
  background: var(--red-soft);
}

.dot {
  width: 8px;
  height: 8px;

  border-radius: 50%;

  background: currentColor;

  box-shadow:
    0 0 12px currentColor;
}

.clock {
  min-width: 95px;
  text-align: right;
}

.time {
  font-size: 32px;
  line-height: 1;
  font-weight: 650;
  letter-spacing: -0.055em;
}

.date {
  margin-top: 5px;
  color: var(--soft);
  font-size: 11px;
}

.status-strip {
  display: flex;
  flex-wrap: wrap;
  gap: 9px;
  margin-bottom: 20px;
}

.pill {
  display: inline-flex;
  align-items: center;
  gap: 7px;

  padding: 9px 13px;
  border-radius: 999px;

  border:
    1px solid var(--border);

  color: var(--soft);

  background:
    rgba(255,255,255,0.035);

  font-size: 11px;
  font-weight: 650;
}

.pill strong {
  color: var(--text);
}

.pill.green {
  color: #86efac;
  background: var(--green-soft);
}

.pill.orange {
  color: #fdba74;
  background: var(--orange-soft);
}

.pill.purple {
  color: #d8b4fe;
  background: var(--purple-soft);
}

.warnings {
  display: none;
  gap: 9px;
  margin-bottom: 20px;
}

.warnings.visible {
  display: grid;
}

.warning {
  display: flex;
  align-items: center;
  gap: 10px;

  padding: 12px 15px;

  border-radius: 14px;

  color: #fed7aa;
  background: var(--orange-soft);

  border:
    1px solid rgba(251,146,60,0.22);

  font-size: 12px;
  font-weight: 620;
}

.cockpit-grid {
  display:grid;
  grid-template-columns:minmax(250px,1fr) minmax(520px,2fr) minmax(250px,1fr);
  gap:16px;
  align-items:start;
}
.cockpit-left,
.cockpit-right {
  display:grid;
  gap:12px;
  align-content:start;
}
.cockpit-weather {
  min-width:0;
}
.lower-grid {
  display:grid;
  grid-template-columns:minmax(0,2fr) minmax(320px,1fr);
  gap:14px;
  margin-top:10px;
  align-items:start;
}

.card {
  min-width: 0;
  padding: 21px;

  border-radius: 26px;

  border:
    1px solid var(--border);

  background:
    linear-gradient(
      145deg,
      rgba(255,255,255,0.025),
      transparent 55%
    ),
    var(--card);

  box-shadow:
    0 25px 70px rgba(0,0,0,0.28);

  backdrop-filter:
    blur(20px);
}

.climate {
  grid-row: span 2;
}

.upstairs {
  grid-column: auto;
}

.lighting {
  grid-column: span 4;
}

.card-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;

  margin-bottom: 18px;
}

.eyebrow {
  margin-bottom: 4px;

  color: var(--faint);

  font-size: 10px;
  font-weight: 750;

  text-transform: uppercase;

  letter-spacing: 0.13em;
}

.card-title {
  margin: 0;

  font-size: 18px;
  font-weight: 680;

  letter-spacing: -0.025em;
}

.badge {
  padding: 7px 10px;

  border-radius: 999px;

  color: #93c5fd;
  background: var(--blue-soft);

  font-size: 10px;
  font-weight: 750;

  text-transform: uppercase;
}

.climate {
  grid-row: span 1;
}
.climate .card-header {
  margin-bottom: 10px;
}
.climate .temp {
  font-size: clamp(56px,5.6vw,82px);
}
.climate .summary {
  margin-top: 10px;
  font-size: 11px;
}
.climate .metrics {
  grid-template-columns: repeat(6,minmax(0,1fr));
  gap: 7px;
  margin-top: 11px;
}
.climate .metric {
  padding: 9px;
}
.climate .metric-value {
  font-size: 13px;
}
.climate,
.presence-card {
  padding:14px 15px;
}
.climate .card-title,
.presence-card .card-title {
  font-size:17px;
  line-height:1.25;
}
.climate .eyebrow,
.presence-card .eyebrow {
  font-size:11px;
}
.climate .card-header,
.presence-card .card-header {
  margin-bottom:8px;
}
.climate .climate-main {
  align-items:center;
}
.climate .temp {
  font-size:clamp(44px,3.5vw,58px);
}
.climate .trend-value { font-size:16px; }
.climate .trend-label { font-size:11px; }
.climate .temp-unit { font-size:18px; }
.climate .summary {
  margin-top:7px;
  font-size:13px;
  line-height:1.4;
}
.climate .climate-context { margin-top:7px; }
.climate .context-chip { font-size:11px; padding:5px 8px; }
.climate .metrics {
  grid-template-columns:repeat(3,minmax(0,1fr));
  gap:6px;
  margin-top:8px;
}
.climate .metric {
  padding:7px 8px;
}
.climate .metric-label { font-size:10px; }
.climate .metric-value { font-size:13px; }
.presence-card .avatar {
  width:34px;
  height:34px;
  border-radius:11px;
  font-size:12px;
}
.presence-card .user { padding:6px 0; }
.presence-card .user-name { font-size:14px; }
.presence-card .last-seen { font-size:11px; }
.presence-card .user-status { font-size:12px; }
.presence-card .state-list {
  grid-template-columns:repeat(2,minmax(0,1fr));
  gap:7px 14px;
  margin-top:8px;
}
.presence-card .state-row {
  min-height:26px;
  align-items:center;
}
.presence-card .state-name { font-size:13px; }
.presence-card .state-value { font-size:11px; }

.climate-main {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 20px;
}

.temp {
  font-size:
    clamp(74px,9vw,124px);

  line-height: 0.86;
  font-weight: 300;
  letter-spacing: -0.085em;
}

.temp-unit {
  color: var(--soft);
  font-size: 23px;
}

.trend {
  text-align: right;
  padding-bottom: 5px;
}

.trend-value {
  color: #86efac;
  font-size: 20px;
  font-weight: 680;
}

.trend-label {
  margin-top: 3px;

  color: var(--faint);

  font-size: 9px;

  text-transform: uppercase;
}

.summary {
  margin-top: 16px;

  color: var(--soft);

  font-size: 13px;
  line-height: 1.5;
}

.metrics {
  display: grid;

  grid-template-columns:
    repeat(3,minmax(0,1fr));

  gap: 9px;
}

.metric {
  padding: 12px;

  border-radius: 15px;

  background:
    rgba(255,255,255,0.035);
}

.metric-label {
  margin-bottom: 6px;

  color: var(--faint);

  font-size: 11px;
  font-weight: 700;

  text-transform: uppercase;
}

.metric-value {
  font-size: 16px;
  font-weight: 680;
}

.users {
  display: grid;
}

.user {
  display: flex;
  align-items: center;
  justify-content: space-between;

  padding: 11px 0;

  border-bottom:
    1px solid rgba(255,255,255,0.05);
}

.user:last-child {
  border-bottom: none;
}

.user-left {
  display: flex;
  align-items: center;
  gap: 10px;
}

.avatar {
  width: 38px;
  height: 38px;

  display: grid;
  place-items: center;

  border-radius: 13px;

  color: var(--soft);

  background:
    rgba(255,255,255,0.055);

  font-size: 12px;
  font-weight: 750;
}

.avatar.home {
  color: #86efac;
  background: var(--green-soft);
}

.user-name {
  font-size: 13px;
  font-weight: 680;
}

.last-seen {
  margin-top: 3px;

  color: var(--faint);

  font-size: 9px;
}

.user-status {
  color: var(--faint);

  font-size: 11px;
  font-weight: 650;
}

.user-status.home {
  color: #86efac;
}

.state-list {
  display: grid;
  gap: 11px;
  margin-top: 17px;
}

.state-row {
  display: flex;
  justify-content: space-between;
}

.state-name {
  color: var(--soft);
  font-size: 12px;
}

.state-value {
  color: var(--faint);

  font-size: 10px;
  font-weight: 750;

  text-transform: uppercase;
}

.state-value.on {
  color: #86efac;
}

.energy-number {
  font-size: 60px;
  line-height: 1;
  font-weight: 320;
  letter-spacing: -0.065em;
}

.energy-unit {
  color: var(--soft);
  font-size: 17px;
}

.energy-caption {
  margin: 6px 0 18px;

  color: var(--faint);

  font-size: 9px;

  text-transform: uppercase;
}

.phase-list {
  display: grid;
  gap: 10px;
  margin-top: 18px;
}

.phase {
  display: grid;

  grid-template-columns:
    25px 1fr 58px;

  gap: 8px;
  align-items: center;

  color: var(--soft);

  font-size: 10px;
}

.bar {
  height: 7px;

  overflow: hidden;

  border-radius: 999px;

  background:
    rgba(255,255,255,0.06);
}

.fill {
  height: 100%;

  border-radius: inherit;

  background:
    linear-gradient(
      90deg,
      #2563eb,
      #60a5fa
    );
}

.lighting-top {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;

  margin-bottom: 16px;
}

.light-count {
  font-size: 48px;
  font-weight: 340;
  letter-spacing: -0.055em;
}

.light-count span {
  color: var(--soft);
  font-size: 15px;
}

.lighting-mode {
  text-align: right;
}

.lighting-main {
  color: #d8b4fe;
  font-size: 13px;
  font-weight: 720;
}

.lighting-sub {
  margin-top: 4px;
  color: var(--faint);
  font-size: 10px;
}

.rooms {
  display: grid;

  grid-template-columns:
    repeat(3,minmax(0,1fr));

  gap: 9px;
}

.room {
  padding: 13px;

  border-radius: 15px;

  background:
    rgba(255,255,255,0.033);
}

.room-top {
  display: flex;
  justify-content: space-between;
  gap: 8px;
}

.room-name {
  overflow: hidden;

  text-overflow: ellipsis;
  white-space: nowrap;

  color: var(--soft);

  font-size: 11px;
}

.room-count {
  font-size: 11px;
  font-weight: 720;
}

.room-dim {
  margin-top: 8px;

  color: var(--faint);

  font-size: 9px;
}

.brain {
  display: grid;
  gap: 11px;
}

.brain-item {
  padding: 13px;

  border-radius: 15px;

  background:
    rgba(255,255,255,0.032);
}

.brain-head {
  display: flex;
  justify-content: space-between;
  margin-bottom: 8px;
}

.brain-title {
  font-size: 12px;
  font-weight: 680;
}

.brain-version {
  color: var(--faint);

  font-size: 11px;
  font-weight: 700;

  text-transform: uppercase;
}

.brain-text {
  color: var(--soft);

  font-size: 11px;
  line-height: 1.55;
}

.airzone-summary {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 18px;

  margin-bottom: 14px;

  padding: 14px;

  border-radius: 16px;

  background:
    rgba(255,255,255,0.035);
}

.airzone-headline {
  font-size: 14px;
  font-weight: 720;
}

.airzone-next {
  margin-top: 5px;

  color: var(--faint);

  font-size: 10px;
}

.airzone-zones {
  display: grid;

  grid-template-columns:
    repeat(4,minmax(0,1fr));

  gap: 9px;
}

.airzone-zone {
  min-width: 0;

  padding: 14px;

  border-radius: 16px;

  background:
    rgba(255,255,255,0.033);
}

.airzone-zone-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.airzone-name {
  overflow: hidden;

  text-overflow: ellipsis;
  white-space: nowrap;

  color: var(--soft);

  font-size: 11px;
  font-weight: 680;
}

.airzone-dot {
  width: 8px;
  height: 8px;

  flex: 0 0 auto;

  border-radius: 50%;

  background: var(--faint);
}

.airzone-dot.heating {
  background: var(--orange);

  box-shadow:
    0 0 9px var(--orange);
}

.airzone-dot.cooling {
  background: var(--blue);

  box-shadow:
    0 0 9px var(--blue);
}

.airzone-dot.unavailable {
  background: var(--red);
}

.airzone-temperature {
  margin-top: 14px;

  font-size: 28px;
  font-weight: 360;
  letter-spacing: -0.04em;
}

.airzone-target {
  margin-top: 5px;

  color: var(--faint);

  font-size: 9px;
}

.airzone-status {
  margin-top: 10px;

  color: var(--faint);

  font-size: 10px;
  font-weight: 720;

  text-transform: uppercase;
}

.airzone-status.heating {
  color: #fdba74;
}

.airzone-status.cooling {
  color: #93c5fd;
}

.timeline {
  margin-top: 13px;

  padding: 12px;

  border-radius: 14px;

  color: var(--soft);

  background:
    rgba(255,255,255,0.025);

  font-size: 10px;
  line-height: 1.5;

  white-space: pre-line;
}

.right-stack {
  grid-column:span 1;
  display:grid;
  grid-template-rows:auto auto;
  gap:12px;
  align-self:start;
}
.right-stack .card {
  min-height:0;
  box-shadow:0 16px 42px rgba(0,0,0,.22);
}
.energy-card,
.right-stack .upstairs {
  padding:14px 15px;
}
.energy-card .card-header,
.right-stack .upstairs .card-header {
  margin-bottom:8px;
}
.energy-card .card-title,
.right-stack .upstairs .card-title {
  font-size:17px;
}
.energy-card .eyebrow,
.right-stack .upstairs .eyebrow {
  font-size:11px;
}
.energy-card .energy-number {
  font-size:42px;
}
.energy-card .energy-unit { font-size:15px; }
.energy-card .energy-caption { margin:4px 0 9px; font-size:10px; }
.energy-card .metrics { grid-template-columns:repeat(2,minmax(0,1fr)); gap:6px; }
.energy-card .metric { padding:7px 8px; }
.energy-card .metric-label { font-size:10px; }
.energy-card .metric-value { font-size:13px; }
.energy-card .phase-list { gap:6px; margin-top:9px; }
.energy-card .phase { font-size:11px; }
.right-stack .upstairs .airzone-summary {
  margin-bottom:8px;
  padding:9px 10px;
}
.right-stack .upstairs .airzone-headline { font-size:13px; }
.right-stack .upstairs .airzone-next { font-size:10px; }
.right-stack .upstairs .airzone-zones {
  grid-template-columns:repeat(2,minmax(0,1fr));
  gap:6px;
}
.right-stack .upstairs .airzone-zone { padding:9px; }
.right-stack .upstairs .airzone-name { font-size:11px; }
.right-stack .upstairs .airzone-temperature { margin-top:8px; font-size:20px; }
.right-stack .upstairs .airzone-target { font-size:9px; }
.right-stack .upstairs .airzone-status { margin-top:6px; font-size:9px; }
.right-stack .upstairs .timeline {
  margin-top:8px;
  padding:8px 9px;
  max-height:48px;
  overflow:hidden;
  font-size:9px;
}

.compact-stack {
  grid-column:span 1;
  display:grid;
  grid-template-rows:auto auto;
  gap:12px;
  align-self:start;
}
.compact-stack .card {
  min-height:0;
  box-shadow:0 16px 42px rgba(0,0,0,.22);
}
.climate,
.presence-card { grid-column:auto; }

/* V2 cockpit overrides */
.compact-stack,
.right-stack,
.weather-card,
.lighting,
.upstairs {
  grid-column:auto;
}
.compact-stack,
.right-stack {
  display:grid;
  grid-template-columns:1fr;
  grid-template-rows:auto;
  gap:12px;
}
.cockpit-left .card,
.cockpit-right .card,
.lower-grid .card {
  width:100%;
}
.lighting {
  padding:18px;
}
.lighting .card-header { margin-bottom:12px; }
.lighting .lighting-top { margin-bottom:10px; }
.lighting .rooms {
  grid-template-columns:repeat(2,minmax(0,1fr));
  gap:7px;
}
.lighting .room {
  padding:10px 12px;
  min-height:48px;
}
.lighting .room-name { font-size:13px; }
.lighting .room-count { font-size:13px; }
.lighting .room-dim { font-size:11px; margin-top:5px; }
.brain-card {
  padding:18px;
}
.brain-card .brain { gap:8px; }
.brain-card .brain-item { padding:11px 12px; }
.brain-card .brain-title { font-size:14px; }
.brain-card .brain-version { font-size:11px; }
.brain-card .brain-text { font-size:13px; line-height:1.45; }
.weather-card {
  grid-column: span 2;
  position:relative;
  overflow:hidden;
  isolation:isolate;
  border-color:rgba(255,255,255,.11);
  background:
    linear-gradient(105deg,rgba(8,15,28,.90) 0%,rgba(9,19,34,.72) 44%,rgba(9,19,34,.40) 100%),
    radial-gradient(circle at 82% 18%,rgba(96,165,250,.25),transparent 38%),
    #172033;
}
.weather-card::before {
  content:"";
  position:absolute;
  inset:0;
  z-index:0;
  opacity:1;
  background:var(--weather-bg,linear-gradient(145deg,#1d4e78,#26374f));
  transition:background .6s ease;
}
.weather-card::after {
  content:"";
  position:absolute;
  inset:0;
  z-index:1;
  background:
    linear-gradient(90deg,rgba(5,10,18,.88) 0%,rgba(5,10,18,.62) 48%,rgba(5,10,18,.28) 100%),
    linear-gradient(0deg,rgba(5,10,18,.40),transparent 55%);
  pointer-events:none;
}
.weather-card.weather-clear-day { --weather-bg:radial-gradient(circle at 82% 16%,#fff7b2 0 7%,#59b9f3 22%,#1468ad 58%,#0d3558 100%); }
.weather-card.weather-clear-night { --weather-bg:radial-gradient(circle at 82% 14%,#dbeafe 0 2%,#233b66 9%,#10192c 50%,#080d18 100%); }
.weather-card.weather-partly { --weather-bg:radial-gradient(circle at 83% 18%,rgba(255,224,151,.95) 0 5%,transparent 24%),radial-gradient(ellipse at 70% 48%,rgba(235,243,249,.72) 0 16%,transparent 34%),linear-gradient(145deg,#2d75aa 0%,#6597ba 48%,#364b60 76%,#182432 100%); }
.weather-card.weather-cloudy { --weather-bg:radial-gradient(ellipse at 78% 34%,#8999a8 0 13%,transparent 35%),linear-gradient(145deg,#607487 0%,#34495d 50%,#172433 100%); }
.weather-card.weather-rain { --weather-bg:repeating-linear-gradient(104deg,transparent 0 18px,rgba(154,202,238,.20) 19px 21px,transparent 22px 38px),linear-gradient(150deg,#294c68 0%,#172c40 52%,#091522 100%); }
.weather-card.weather-snow { --weather-bg:linear-gradient(145deg,#d6e5ef 0%,#93afc2 44%,#52697b 100%); }
.weather-card.weather-fog { --weather-bg:linear-gradient(145deg,#8d9ba3 0%,#5f707b 52%,#364650 100%); }
.weather-card.weather-storm { --weather-bg:radial-gradient(circle at 78% 22%,rgba(162,143,255,.35),transparent 12%),linear-gradient(150deg,#292c48,#171a2b 58%,#0c111c); }
.weather-card .eyebrow { font-size:12px; }
.weather-card .card-title { font-size:20px; }
.weather-card .weather-condition { font-size:14px; }
.weather-card .weather-fact { font-size:11px; line-height:1.3; }
.weather-card .rain-message { font-size:12px; line-height:1.35; }
.weather-card .weather-section-title { font-size:11px; }
.weather-card .weather-hour-time { font-size:10px; }
.weather-card .weather-hour-temp { font-size:13px; }
.weather-card .weather-hour-rain { font-size:10px; }
.weather-card .weather-day { font-size:12px; min-height:31px; }
.weather-card .badge { font-size:10px; }
.weather-card > * {
  position:relative;
  z-index:2;
}
.weather-card .card-title,
.weather-card .weather-temp,
.weather-card .weather-day-name { text-shadow:0 2px 12px rgba(0,0,0,.55); }
.weather-card .weather-fact,
.weather-card .weather-hour,
.weather-card .weather-day { backdrop-filter:blur(8px); background:rgba(7,14,24,.30); border:1px solid rgba(255,255,255,.055); }
.weather-card .rain-message { backdrop-filter:blur(8px); background:rgba(30,75,125,.30); }

.weather-main {
  display:flex;
  align-items:center;
  gap:14px;
  margin-bottom:12px;
}
.weather-icon {
  width:62px;
  height:62px;
  display:grid;
  place-items:center;
  border-radius:15px;
  background:var(--blue-soft);
  font-size:34px;
}
.weather-temp {
  font-size:46px;
  font-weight:360;
  letter-spacing:-.04em;
}
.weather-condition {
  margin-top:4px;
  color:var(--soft);
  font-size:11px;
}
.weather-today {
  padding:11px 12px;
  border-radius:14px;
  background:rgba(255,255,255,.033);
}
.weather-today-label {
  color:var(--faint);
  font-size:8px;
  font-weight:750;
  text-transform:uppercase;
}
.weather-today-value {
  margin-top:5px;
  color:var(--soft);
  font-size:11px;
  line-height:1.4;
}
.weather-facts {
  display:grid;
  grid-template-columns:repeat(3,minmax(0,1fr));
  gap:6px;
  margin-bottom:9px;
}
.weather-fact {
  min-width:0;
  padding:7px 8px;
  border-radius:11px;
  background:rgba(255,255,255,.033);
  color:var(--soft);
  font-size:8px;
  text-align:center;
}
.rain-message {
  padding:8px 10px;
  margin-bottom:10px;
  border-radius:11px;
  color:#a8d8ff;
  background:rgba(96,165,250,.09);
  font-size:9px;
}
.rain-message.rain { color:#bfdbfe; background:rgba(59,130,246,.14); }
.weather-section-title {
  margin:9px 0 6px;
  color:var(--faint);
  font-size:8px;
  font-weight:750;
  text-transform:uppercase;
  letter-spacing:.08em;
}
.weather-hours {
  display:grid;
  grid-template-columns:repeat(6,minmax(0,1fr));
  gap:5px;
}
.weather-hour {
  min-width:0;
  padding:7px 3px;
  border-radius:10px;
  background:rgba(255,255,255,.028);
  text-align:center;
}
.weather-hour-time { color:var(--faint); font-size:7px; }
.weather-hour-icon { margin:4px 0; font-size:15px; }
.weather-hour-temp { font-size:9px; font-weight:720; }
.weather-hour-rain { margin-top:3px; color:#93c5fd; font-size:7px; }
.weather-days { display:grid; gap:4px; }
.weather-day {
  display:grid;
  grid-template-columns:42px 22px 1fr 48px;
  align-items:center;
  gap:5px;
  min-height:25px;
  padding:4px 7px;
  border-radius:9px;
  background:rgba(255,255,255,.025);
  color:var(--soft);
  font-size:8px;
}
.weather-day-name { color:var(--text); font-weight:700; }
.weather-day-rain { color:#93c5fd; text-align:right; }
@media (max-width:760px) {
  .weather-hours { grid-template-columns:repeat(3,minmax(0,1fr)); }
}
footer {
  display: flex;
  justify-content: space-between;

  margin-top: 17px;

  color: var(--faint);

  font-size: 9px;
}

.loader {
  position: fixed;
  inset: 0;
  z-index: 20;

  display: grid;
  place-items: center;

  background:
    rgba(8,11,16,0.92);
}

.loader.hidden {
  display: none;
}

.spinner {
  width: 38px;
  height: 38px;

  border:
    3px solid rgba(255,255,255,0.08);

  border-top-color:
    #60a5fa;

  border-radius: 50%;

  animation:
    spin 0.7s linear infinite;
}

@keyframes spin {
  to {
    transform:
      rotate(360deg);
  }
}


@media (max-width:1180px) {
  .cockpit-grid {
    grid-template-columns:repeat(2,minmax(0,1fr));
  }
  .cockpit-weather {
    grid-column:1 / -1;
    grid-row:1;
  }
  .cockpit-left { grid-column:1; grid-row:2; }
  .cockpit-right { grid-column:2; grid-row:2; }
  .lower-grid { grid-template-columns:1fr; }
  .lighting .rooms { grid-template-columns:repeat(3,minmax(0,1fr)); }
}
@media (max-width:760px) {
  .cockpit-grid { grid-template-columns:1fr; }
  .cockpit-weather,
  .cockpit-left,
  .cockpit-right { grid-column:1; grid-row:auto; }
  .cockpit-weather { grid-row:1; }
  .cockpit-left { grid-row:2; }
  .cockpit-right { grid-row:3; }
  .lower-grid { grid-template-columns:1fr; gap:12px; }
  .lighting .rooms { grid-template-columns:1fr; }
}
@media (max-width: 1080px) {
  .grid {
    grid-template-columns:repeat(2,minmax(0,1fr));
  }
  .compact-stack,
  .right-stack,
  .weather-card,
  .lighting {
    grid-column:span 2;
  }
  .compact-stack,
  .right-stack {
    grid-template-columns:repeat(2,minmax(0,1fr));
    grid-template-rows:auto;
  }
}

@media (max-width: 720px) {

  .app {
    padding: 15px;
  }

  .connection {
    display: none;
  }

  .grid {
    grid-template-columns: 1fr;
  }

  .compact-stack,
  .right-stack {
    grid-column:auto;
    grid-template-columns:1fr;
  }

  .climate,
  .lighting,
  .upstairs {
    grid-column: auto;
    grid-row: auto;
  }

  .rooms {
    grid-template-columns:
      repeat(2,minmax(0,1fr));
  }

  .metrics {
    grid-template-columns:
      repeat(2,minmax(0,1fr));
  }
  .climate .metrics {
    grid-template-columns: repeat(2,minmax(0,1fr));
  }

  .airzone-zones {
    grid-template-columns:
      repeat(2,minmax(0,1fr));
  }

  footer {
    flex-direction: column;
    gap: 5px;
  }
}


.quick-actions {
  display:grid;
  grid-template-columns:repeat(8,minmax(0,1fr));
  gap:7px;
  margin-bottom:12px;
}
.quick-action {
  display:flex;
  align-items:center;
  gap:8px;
  min-width:0;
  min-height:56px;
  padding:8px 9px;
  border:1px solid var(--border);
  border-radius:15px;
  color:var(--text);
  background:rgba(255,255,255,.03);
  cursor:pointer;
  text-align:left;
  transition:background .16s ease,border-color .16s ease,transform .12s ease;
}
.quick-action:hover { background:rgba(255,255,255,.055); }
.quick-action:active { transform:translateY(1px); }
.quick-action.cooking { border-color:rgba(250,204,21,.18); background:linear-gradient(145deg,rgba(250,204,21,.09),rgba(255,255,255,.02)); }
.quick-action.sleep { border-color:rgba(192,132,252,.18); }
.quick-action.alloff { border-color:rgba(96,165,250,.18); }
.quick-action.auto { border-color:rgba(74,222,128,.18); }
.quick-action.vacation.on,
.quick-action.cooking.on,
.quick-action.boost.on,
.quick-action.killswitch.on,
.quick-action.radio.on,
.quick-action.sleep.on { border-color:rgba(74,222,128,.22); background:linear-gradient(145deg,rgba(74,222,128,.11),rgba(255,255,255,.02)); }
.quick-action:disabled { opacity:.64; cursor:wait; transform:none; }
.quick-icon {
  width:31px;
  height:31px;
  display:grid;
  place-items:center;
  flex:0 0 auto;
  border-radius:10px;
  background:rgba(255,255,255,.055);
  font-size:16px;
}
.quick-copy {
  flex:1;
  display:flex;
  flex-direction:column;
  gap:4px;
  min-width:0;
}
.quick-title {
  display:block;
  overflow:hidden;
  text-overflow:ellipsis;
  white-space:nowrap;
  font-size:10.5px;
  font-weight:740;
  line-height:1.1;
}
.quick-sub {
  display:block;
  overflow:hidden;
  text-overflow:ellipsis;
  white-space:nowrap;
  color:var(--soft);
  font-size:7.5px;
  line-height:1.15;
}
.quick-state {
  flex:0 0 auto;
  padding:4px 6px;
  border-radius:999px;
  color:var(--soft);
  background:rgba(255,255,255,.055);
  font-size:7.5px;
  font-weight:800;
  text-transform:uppercase;
}
.quick-action.on .quick-state { color:#91efb4; background:rgba(74,222,128,.13); }
.quick-action.boost.on {
  border-color:rgba(74,222,128,.28);
  background:linear-gradient(145deg,rgba(74,222,128,.13),rgba(255,255,255,.025));
}
.quick-action.boost.on .quick-icon {
  background:rgba(74,222,128,.14);
  box-shadow:0 0 16px rgba(74,222,128,.10);
}
.action-message { display:none; margin:-2px 0 12px; padding:9px 12px; border-radius:12px; color:#a8d8ff; background:rgba(96,165,250,.1); font-size:10px; }
.action-message.visible { display:block; }
.action-message.error { color:#fda4af; background:rgba(251,113,133,.12); }
@media (max-width:1380px) {
  .quick-actions { grid-template-columns:repeat(4,minmax(0,1fr)); }
}
@media (max-width:760px) {
  .quick-actions { grid-template-columns:repeat(2,minmax(0,1fr)); gap:6px; }
  .quick-action { min-height:52px; padding:7px 8px; }
}
@media (max-width:430px) {
  .quick-sub { display:none; }
  .quick-state { display:none; }
  .quick-action { min-height:46px; }
}

.actions-menu-button {
  display:none;
  align-items:center;
  justify-content:center;
  width:44px;
  height:44px;
  padding:0;
  border:1px solid var(--border);
  border-radius:13px;
  color:var(--text);
  background:rgba(255,255,255,.045);
  cursor:pointer;
  font-size:20px;
}
.actions-menu-button[aria-expanded="true"] { background:var(--blue-soft); color:#bfdbfe; }
@media (max-width:760px) {
  .actions-menu-button { display:flex; }
  .quick-actions {
    display:none;
    grid-template-columns:1fr;
    margin-top:-7px;
    padding:8px;
    border:1px solid var(--border);
    border-radius:18px;
    background:rgba(12,18,27,.96);
    box-shadow:0 18px 45px rgba(0,0,0,.32);
  }
  .quick-actions.menu-open { display:grid; }
  .quick-action { min-height:50px; }
}
.climate-context { display:flex; flex-wrap:wrap; gap:7px; margin-top:10px; }
.context-chip { display:inline-flex; align-items:center; gap:6px; padding:6px 9px; border-radius:999px; color:var(--soft); background:rgba(255,255,255,.045); font-size:9px; font-weight:700; }
.context-chip.open { color:#ffc194; background:rgba(251,146,60,.13); }
@media (max-width:720px) { .quick-actions.menu-open { grid-template-columns:1fr; } }


@media (max-width:1180px) {
  .cockpit-grid { grid-template-columns:repeat(2,minmax(0,1fr)); }
  .cockpit-weather { grid-column:1 / -1; grid-row:1; }
  .cockpit-left { grid-column:1; grid-row:2; }
  .cockpit-right { grid-column:2; grid-row:2; }
  .compact-stack,.right-stack { grid-column:auto; grid-template-columns:1fr; }
}
@media (max-width:760px) {
  .cockpit-grid { grid-template-columns:1fr; }
  .cockpit-weather { grid-column:1; grid-row:1; }
  .cockpit-left { grid-column:1; grid-row:2; }
  .cockpit-right { grid-column:1; grid-row:3; }
  .compact-stack,.right-stack { grid-column:auto; grid-template-columns:1fr; }
}

/* V2.1 UI polish */
.climate .metrics {
  display:grid;
  grid-template-columns:repeat(3,minmax(0,1fr));
  gap:5px;
}
.climate .metric {
  padding:6px 7px;
  border:0;
  background:rgba(255,255,255,.025);
}
.climate .metric:nth-child(n+4) {
  background:transparent;
  border-top:1px solid rgba(255,255,255,.05);
  border-radius:0;
}
.climate .summary {
  max-width:100%;
  white-space:nowrap;
  overflow:hidden;
  text-overflow:ellipsis;
}

/* Weather hero uses its full 50% as a two-column composition. */
.weather-layout {
  display:grid;
  grid-template-columns:minmax(180px,.78fr) minmax(300px,1.35fr);
  gap:16px;
  align-items:start;
}
.weather-primary {
  min-width:0;
}
.weather-forecast {
  min-width:0;
  padding-left:14px;
  border-left:1px solid rgba(255,255,255,.10);
}
.weather-card .weather-main {
  margin-bottom:10px;
}
.weather-card .weather-facts {
  grid-template-columns:repeat(2,minmax(0,1fr));
  gap:6px;
}
.weather-card .weather-fact {
  text-align:left;
  padding:7px 9px;
}
.weather-card .rain-message {
  margin:8px 0 0;
}
.weather-card .weather-hours {
  grid-template-columns:repeat(6,minmax(0,1fr));
}
.weather-card .weather-days {
  margin-top:2px;
}
.weather-card .weather-day {
  grid-template-columns:52px 24px 1fr 58px;
}

/* Stronger atmospheric themes without external image dependencies. */
.weather-card.weather-clear-day { --weather-bg:radial-gradient(circle at 82% 14%,rgba(255,248,176,1) 0 6%,rgba(255,207,104,.82) 7%,transparent 21%),linear-gradient(145deg,#0d5f9e 0%,#2f98d0 45%,#79bee0 72%,#37617d 100%); }
.weather-card.weather-clear-night { --weather-bg:radial-gradient(circle at 82% 16%,rgba(224,234,255,.95) 0 3%,rgba(145,168,213,.20) 4%,transparent 14%),radial-gradient(circle at 65% 26%,rgba(255,255,255,.55) 0 1px,transparent 2px),linear-gradient(145deg,#142b54,#091426 62%,#050a12); }
.weather-card.weather-partly { --weather-bg:radial-gradient(circle at 82% 15%,rgba(255,220,136,.95) 0 5%,transparent 19%),radial-gradient(ellipse at 70% 36%,rgba(240,247,252,.82) 0 13%,rgba(179,198,212,.55) 20%,transparent 35%),radial-gradient(ellipse at 88% 52%,rgba(205,218,228,.72) 0 11%,transparent 31%),linear-gradient(145deg,#245f91,#68a2c8 54%,#31485e 100%); }
.weather-card.weather-cloudy { --weather-bg:radial-gradient(ellipse at 73% 25%,rgba(197,207,216,.90) 0 14%,rgba(126,143,158,.65) 25%,transparent 42%),radial-gradient(ellipse at 90% 55%,rgba(120,137,151,.75) 0 18%,transparent 42%),linear-gradient(145deg,#576f82,#32475a 55%,#172331); }
.weather-card.weather-rain { --weather-bg:repeating-linear-gradient(105deg,transparent 0 16px,rgba(171,216,247,.26) 17px 19px,transparent 20px 34px),radial-gradient(ellipse at 80% 25%,rgba(93,118,138,.78) 0 16%,transparent 40%),linear-gradient(150deg,#244863,#132a3e 55%,#08131f); }
.weather-card.weather-snow { --weather-bg:radial-gradient(circle at 72% 20%,rgba(255,255,255,.80) 0 2px,transparent 3px),radial-gradient(circle at 84% 42%,rgba(255,255,255,.72) 0 2px,transparent 3px),linear-gradient(145deg,#adc9da,#7091a8 50%,#43596d); }
.weather-card.weather-fog { --weather-bg:repeating-linear-gradient(0deg,rgba(232,239,242,.17) 0 18px,rgba(255,255,255,.04) 19px 36px),linear-gradient(145deg,#81929c,#596b76 55%,#33444e); }
.weather-card.weather-storm { --weather-bg:linear-gradient(128deg,transparent 0 67%,rgba(224,215,255,.55) 68%,transparent 69%),radial-gradient(ellipse at 78% 25%,rgba(94,85,137,.65),transparent 40%),linear-gradient(150deg,#2b304d,#141929 60%,#080c15); }

@media (max-width:1180px) {
  .weather-layout { grid-template-columns:1fr 1.25fr; }
}
@media (max-width:760px) {
  .weather-layout { grid-template-columns:1fr; }
  .weather-forecast { padding-left:0; border-left:0; border-top:1px solid rgba(255,255,255,.10); padding-top:10px; }
}

/* ==========================================================
   V2.2 - independent 25 / 50 / 25 masonry-style columns
   ========================================================== */
.dashboard-columns {
  display:grid;
  grid-template-columns:minmax(250px,1fr) minmax(520px,2fr) minmax(250px,1fr);
  gap:14px;
  align-items:start;
}
.dashboard-column {
  display:flex;
  flex-direction:column;
  gap:12px;
  min-width:0;
  align-self:start;
}
.dashboard-column > .card {
  width:100%;
  min-width:0;
  grid-column:auto !important;
  grid-row:auto !important;
  margin:0;
}
.dashboard-center .weather-card,
.dashboard-center .lighting,
.dashboard-right .upstairs {
  grid-column:auto !important;
}
.dashboard-center .lighting {
  padding:18px;
}
.dashboard-center .lighting .rooms {
  grid-template-columns:repeat(2,minmax(0,1fr));
}
.dashboard-left .brain-card {
  padding:16px;
}
.dashboard-left .brain-card .brain-item {
  padding:10px 11px;
}
.dashboard-left .brain-card .brain-title {
  font-size:13px;
}
.dashboard-left .brain-card .brain-text {
  font-size:12px;
}
/* No shared row height: every column flows upward independently. */
@media (max-width:1180px) {
  .dashboard-columns {
    grid-template-columns:repeat(2,minmax(0,1fr));
  }
  .dashboard-center {
    grid-column:1 / -1;
    grid-row:1;
  }
  .dashboard-left {
    grid-column:1;
    grid-row:2;
  }
  .dashboard-right {
    grid-column:2;
    grid-row:2;
  }
  .dashboard-center .lighting .rooms {
    grid-template-columns:repeat(3,minmax(0,1fr));
  }
}
@media (max-width:760px) {
  .dashboard-columns {
    display:flex;
    flex-direction:column;
    gap:12px;
  }
  .dashboard-center { order:1; }
  .dashboard-left { order:2; }
  .dashboard-right { order:3; }
  .dashboard-center .lighting .rooms {
    grid-template-columns:1fr;
  }
}

/* V2.11 UI polish */
.airzone-temperature{display:inline-flex;align-items:baseline;gap:3px;white-space:nowrap;letter-spacing:-.02em}
.airzone-temp-number{display:inline-block;line-height:1}
.airzone-temp-unit{display:inline-block;color:var(--soft);font-size:.72em;line-height:1;letter-spacing:0}
.dashboard-left .brain-card .brain-item{display:grid;grid-template-columns:82px minmax(0,1fr);gap:8px;align-items:start}
.dashboard-left .brain-card .brain-head{display:block;margin:0}
.dashboard-left .brain-card .brain-title{display:block;margin-bottom:2px;font-size:11px}
.dashboard-left .brain-card .brain-version{display:block;font-size:9px}
.dashboard-left .brain-card .brain-text{min-width:0;font-size:11px;line-height:1.4}
.brain-status-line{display:flex;align-items:center;gap:5px;flex-wrap:wrap;margin-bottom:3px;color:var(--text);font-weight:700}
.brain-status-dot{width:7px;height:7px;flex:0 0 auto;border-radius:50%;background:var(--faint)}
.brain-status-dot.good{background:var(--green);box-shadow:0 0 8px rgba(74,222,128,.3)}
.brain-status-dot.warn{background:var(--orange);box-shadow:0 0 8px rgba(251,146,60,.25)}
.brain-status-dot.info{background:var(--blue);box-shadow:0 0 8px rgba(96,165,250,.25)}
.brain-detail{color:var(--soft);font-size:10px;line-height:1.4}
.brain-detail strong{color:var(--text);font-weight:650}


/* V2.12 Airzone temperature layout: value and degree symbol are one typographic unit */
.dashboard-right .upstairs .airzone-zone {
  min-width:0;
}
.dashboard-right .upstairs .airzone-temperature {
  display:block;
  margin-top:7px;
  white-space:nowrap;
  font-size:0;
  line-height:1;
  letter-spacing:0;
}
.dashboard-right .upstairs .airzone-temp-number {
  display:inline;
  color:var(--text);
  font-size:20px;
  font-weight:430;
  line-height:1;
  letter-spacing:-.04em;
  font-variant-numeric:tabular-nums;
}
.dashboard-right .upstairs .airzone-temp-unit {
  display:inline;
  margin-left:2px;
  color:var(--soft);
  font-size:12px;
  font-weight:550;
  line-height:1;
  vertical-align:baseline;
  letter-spacing:0;
}
.dashboard-right .upstairs .airzone-target {
  margin-top:5px;
  white-space:nowrap;
}
@media (max-width:1450px) and (min-width:761px) {
  .dashboard-right .upstairs .airzone-temp-number { font-size:18px; }
  .dashboard-right .upstairs .airzone-temp-unit { font-size:11px; }
}


/* V2.13 Lighting summary readability */
.dashboard-center .lighting .lighting-top {
  display:grid;
  grid-template-columns:minmax(0,1fr) auto;
  align-items:end;
  gap:18px;
  margin:4px 0 11px;
}
.dashboard-center .lighting .light-count {
  display:flex;
  align-items:baseline;
  gap:6px;
  min-width:0;
  line-height:1;
}
.dashboard-center .lighting .light-count > span:first-child {
  color:var(--text);
  font-size:22px;
  font-weight:700;
  letter-spacing:-.04em;
  font-variant-numeric:tabular-nums;
}
.dashboard-center .lighting .light-count > span:last-child {
  color:var(--soft);
  font-size:11px;
  font-weight:600;
  line-height:1.15;
  letter-spacing:0;
  white-space:nowrap;
}
.dashboard-center .lighting .lighting-mode {
  min-width:150px;
  text-align:right;
}
.dashboard-center .lighting .lighting-main {
  color:#e9b4ff;
  font-size:12px;
  font-weight:800;
  line-height:1.2;
  letter-spacing:.02em;
}
.dashboard-center .lighting .lighting-sub {
  margin-top:4px;
  color:#8fa0b5;
  font-size:10px;
  font-weight:550;
  line-height:1.25;
  white-space:nowrap;
}

/* V2.14 Auto-kaart */
.car-card { padding:14px 15px; }
.car-card .card-header { margin-bottom:8px; }
.car-card .eyebrow { font-size:11px; }
.car-card .card-title { font-size:17px; }
.car-hero { display:flex; align-items:flex-end; justify-content:space-between; gap:12px; }
.car-range { font-size:42px; font-weight:320; line-height:1; letter-spacing:-.06em; font-variant-numeric:tabular-nums; }
.car-range-unit { color:var(--soft); font-size:15px; letter-spacing:0; }
.car-caption { margin:4px 0 4px; color:var(--faint); font-size:10px; text-transform:uppercase; }
.car-info { margin:0 0 9px; color:var(--soft); font-size:11px; line-height:1.4; }
.car-soc { text-align:right; }
.car-soc-value { font-size:18px; font-weight:680; }
.car-soc-bar { width:74px; height:6px; margin-top:5px; border-radius:999px; overflow:hidden; background:rgba(255,255,255,.07); }
.car-soc-fill { height:100%; border-radius:inherit; background:linear-gradient(90deg,#16a34a,#4ade80); }
.car-card .metrics { grid-template-columns:repeat(2,minmax(0,1fr)); gap:6px; }
.car-card .metric { padding:7px 8px; }
.car-card .metric-label { font-size:10px; }
.car-card .metric-value { font-size:13px; }
.car-sub { margin-top:2px; color:var(--faint); font-size:10px; font-weight:500; }
.car-session { margin-top:8px; padding:9px 10px; border-radius:12px; background:rgba(255,255,255,.03); color:var(--soft); font-size:11px; line-height:1.45; }
.car-session strong { color:var(--text); font-weight:650; }
.car-tag { display:inline-block; margin-right:5px; padding:2px 6px; border-radius:999px; font-size:9px; font-weight:750; text-transform:uppercase; color:#93c5fd; background:var(--blue-soft); }
.car-tag.away { color:#fdba74; background:var(--orange-soft); }
.car-chart { margin-top:9px; }
.car-chart-title { display:flex; justify-content:space-between; color:var(--faint); font-size:10px; font-weight:700; text-transform:uppercase; letter-spacing:.06em; }
.car-chart svg { display:block; width:100%; height:auto; margin-top:5px; }
.car-chart-note { margin-top:4px; color:var(--faint); font-size:10px; line-height:1.4; }


/* V2.18 Foto-thema: huis als achtergrond, ID.7 in de Auto-kaart */
html {
  background: var(--background);
}
body {
  background: transparent;
}
body::before {
  content:"";
  position:fixed;
  inset:0;
  z-index:-1;
  background:
    radial-gradient(circle at 10% 5%, rgba(37,99,235,.16), transparent 30%),
    linear-gradient(180deg, rgba(8,11,16,.70) 0%, rgba(8,11,16,.82) 45%, rgba(8,11,16,.92) 100%),
    url("/assets/v1/house-bg.webp") center 30% / cover no-repeat,
    var(--background);
}
.card {
  background:
    linear-gradient(145deg, rgba(255,255,255,.03), transparent 55%),
    rgba(14,19,28,.86);
  backdrop-filter: blur(18px) saturate(1.1);
  -webkit-backdrop-filter: blur(18px) saturate(1.1);
}
.car-card {
  position:relative;
  overflow:hidden;
  isolation:isolate;
}
.car-card::before {
  content:"";
  position:absolute;
  top:0;
  left:0;
  right:0;
  height:215px;
  z-index:-1;
  background:
    linear-gradient(90deg, rgba(14,19,28,.95) 0%, rgba(14,19,28,.60) 30%, rgba(14,19,28,0) 60%),
    linear-gradient(0deg, rgba(14,19,28,1) 0%, rgba(14,19,28,.6) 22%, rgba(14,19,28,0) 55%),
    url("/assets/v1/id7.webp") right 20% / auto 112% no-repeat;
}
.car-card .car-hero { margin-top:118px; }
.car-card .card-title,
.car-card .car-range { text-shadow:0 2px 14px rgba(0,0,0,.6); }


/* V2.19 Indeling: belangrijkste kaarten bovenaan */
.primary-grid {
  display:grid;
  grid-template-columns:minmax(300px,1fr) minmax(500px,1.7fr) minmax(300px,1fr);
  gap:14px;
  align-items:stretch;
  margin-bottom:18px;
}
.secondary-grid {
  display:grid;
  grid-template-columns:repeat(4,minmax(0,1fr));
  grid-auto-flow:row dense;
  gap:12px;
  align-items:start;
}
.primary-grid > .card,
.secondary-grid > .card {
  grid-column:auto !important;
  grid-row:auto !important;
  width:100%;
  min-width:0;
  margin:0;
}
.secondary-grid > .card { box-shadow:0 12px 32px rgba(0,0,0,.2); }
.secondary-grid .lighting .rooms { grid-template-columns:repeat(3,minmax(0,1fr)); }
.section-label {
  margin:4px 2px 10px;
  color:var(--faint);
  font-size:10px;
  font-weight:750;
  letter-spacing:.13em;
  text-transform:uppercase;
}
.primary-grid .climate { padding:16px 17px; }
.primary-grid .climate .temp { font-size:clamp(48px,4vw,64px); }
.trend-chart { margin-top:10px; }
.trend-chart-title {
  display:flex;
  justify-content:space-between;
  color:var(--faint);
  font-size:10px;
  font-weight:700;
  letter-spacing:.06em;
  text-transform:uppercase;
}
.trend-chart svg { display:block; width:100%; height:auto; margin-top:5px; }
.trend-empty { margin-top:6px; color:var(--faint); font-size:11px; }

@media (max-width:1280px) {
  .primary-grid { grid-template-columns:repeat(2,minmax(0,1fr)); }
  .primary-grid > .weather-card { grid-column:1 / -1 !important; grid-row:1 !important; }
  .secondary-grid { grid-template-columns:repeat(2,minmax(0,1fr)); }
}
@media (max-width:760px) {
  .primary-grid { display:flex; flex-direction:column; gap:12px; }
  .primary-grid > .weather-card { order:1; }
  .primary-grid > .car-card { order:2; }
  .primary-grid > .climate { order:3; }
  .secondary-grid { grid-template-columns:1fr; }
  .secondary-grid > .lighting { grid-column:auto !important; }
  .secondary-grid .lighting .rooms { grid-template-columns:1fr; }
  .quick-actions.menu-open {
    position:fixed;
    top:74px;
    left:12px;
    right:12px;
    z-index:40;
    max-height:calc(100vh - 90px);
    overflow:auto;
  }
}


/* V2.19 compacte opmaak voor de onderste rij */
.secondary-grid .upstairs {
  padding:14px 15px;
}
.secondary-grid .upstairs .card-header {
  margin-bottom:8px;
}
.secondary-grid .upstairs .card-title {
  font-size:17px;
}
.secondary-grid .upstairs .eyebrow {
  font-size:11px;
}
.secondary-grid .upstairs .airzone-summary {
  margin-bottom:8px;
  padding:9px 10px;
}
.secondary-grid .upstairs .airzone-headline { font-size:13px; }
.secondary-grid .upstairs .airzone-next { font-size:10px; }
.secondary-grid .upstairs .airzone-zones {
  grid-template-columns:repeat(2,minmax(0,1fr));
  gap:6px;
}
.secondary-grid .upstairs .airzone-zone { padding:9px; }
.secondary-grid .upstairs .airzone-name { font-size:11px; }
.secondary-grid .upstairs .airzone-temperature { margin-top:8px; font-size:20px; }
.secondary-grid .upstairs .airzone-target { font-size:9px; }
.secondary-grid .upstairs .airzone-status { margin-top:6px; font-size:9px; }
.secondary-grid .upstairs .timeline {
  margin-top:8px;
  padding:8px 9px;
  max-height:48px;
  overflow:hidden;
  font-size:9px;
}
.secondary-grid .upstairs {
  grid-column:auto !important;
}
.secondary-grid .brain-card {
  padding:16px;
}
.secondary-grid .brain-card .brain-item {
  padding:10px 11px;
}
.secondary-grid .brain-card .brain-title {
  font-size:13px;
}
.secondary-grid .brain-card .brain-text {
  font-size:12px;
}
.secondary-grid .brain-card .brain-item {display:grid;grid-template-columns:82px minmax(0,1fr);gap:8px;align-items:start}
.secondary-grid .brain-card .brain-head {display:block;margin:0}
.secondary-grid .brain-card .brain-title {display:block;margin-bottom:2px;font-size:11px}
.secondary-grid .brain-card .brain-version {display:block;font-size:9px}
.secondary-grid .brain-card .brain-text {min-width:0;font-size:11px;line-height:1.4}
.secondary-grid .upstairs .airzone-zone {
  min-width:0;
}
.secondary-grid .upstairs .airzone-temperature {
  display:block;
  margin-top:7px;
  white-space:nowrap;
  font-size:0;
  line-height:1;
  letter-spacing:0;
}
.secondary-grid .upstairs .airzone-temp-number {
  display:inline;
  color:var(--text);
  font-size:20px;
  font-weight:430;
  line-height:1;
  letter-spacing:-.04em;
  font-variant-numeric:tabular-nums;
}
.secondary-grid .upstairs .airzone-temp-unit {
  display:inline;
  margin-left:2px;
  color:var(--soft);
  font-size:12px;
  font-weight:550;
  line-height:1;
  vertical-align:baseline;
  letter-spacing:0;
}
.secondary-grid .upstairs .airzone-target {
  margin-top:5px;
  white-space:nowrap;
}

.secondary-grid .lighting,
.dashboard-right .upstairs {
  grid-column:auto !important;
}
.secondary-grid .lighting {
  padding:18px;
}
.secondary-grid .lighting .rooms {
  grid-template-columns:repeat(2,minmax(0,1fr));
}
.secondary-grid .lighting .lighting-top {
  display:grid;
  grid-template-columns:minmax(0,1fr) auto;
  align-items:end;
  gap:18px;
  margin:4px 0 11px;
}
.secondary-grid .lighting .light-count {
  display:flex;
  align-items:baseline;
  gap:6px;
  min-width:0;
  line-height:1;
}
.secondary-grid .lighting .light-count > span:first-child {
  color:var(--text);
  font-size:22px;
  font-weight:700;
  letter-spacing:-.04em;
  font-variant-numeric:tabular-nums;
}
.secondary-grid .lighting .light-count > span:last-child {
  color:var(--soft);
  font-size:11px;
  font-weight:600;
  line-height:1.15;
  letter-spacing:0;
  white-space:nowrap;
}
.secondary-grid .lighting .lighting-mode {
  min-width:150px;
  text-align:right;
}
.secondary-grid .lighting .lighting-main {
  color:#e9b4ff;
  font-size:12px;
  font-weight:800;
  line-height:1.2;
  letter-spacing:.02em;
}
.secondary-grid .lighting .lighting-sub {
  margin-top:4px;
  color:#8fa0b5;
  font-size:10px;
  font-weight:550;
  line-height:1.25;
  white-space:nowrap;
}
.secondary-grid { grid-template-columns:repeat(5,minmax(0,1fr)); }
.secondary-grid .lighting .rooms { grid-template-columns:repeat(2,minmax(0,1fr)); }
@media (max-width:1500px) { .secondary-grid { grid-template-columns:repeat(3,minmax(0,1fr)); } }
@media (max-width:1100px) { .secondary-grid { grid-template-columns:repeat(2,minmax(0,1fr)); } }
@media (max-width:760px) { .secondary-grid { grid-template-columns:1fr; } }
@media (max-width:760px) { .secondary-grid .lighting .rooms { grid-template-columns:1fr; } }


/* V2.20 Hamburgermenu op elk scherm, grafieken vullen de kaarten */
.actions-menu-button { display:flex !important; }
.quick-actions { display:none !important; }
.quick-actions.menu-open {
  display:grid !important;
  position:fixed;
  top:84px;
  right:max(16px, calc((100vw - 1550px) / 2 + 22px));
  left:auto;
  z-index:40;
  width:min(380px, calc(100vw - 24px));
  max-height:calc(100vh - 100px);
  overflow:auto;
  grid-template-columns:1fr;
  gap:6px;
  margin:0;
  padding:8px;
  border:1px solid var(--border);
  border-radius:18px;
  background:#0c121b;
  box-shadow:0 24px 60px rgba(0,0,0,.55);
}
.quick-actions.menu-open .quick-action { min-height:50px; }
.quick-actions.menu-open .quick-sub,
.quick-actions.menu-open .quick-state { display:block; }
@media (max-width:760px) {
  .quick-actions.menu-open { top:74px; left:12px; right:12px; width:auto; }
}
.primary-grid > .climate,
.primary-grid > .weather-card {
  display:flex;
  flex-direction:column;
}
.fill-chart {
  flex:1;
  display:flex;
  flex-direction:column;
  min-height:150px;
  margin-top:12px;
}
.fill-chart-body {
  position:relative;
  flex:1;
  min-height:120px;
  margin-top:6px;
}
.fill-chart-body svg { position:absolute; inset:0; width:100%; height:100%; margin:0; }
.fill-chart-body .trend-empty { position:absolute; inset:0; }
.weather-chart { padding-top:10px; border-top:1px solid rgba(255,255,255,.08); }
.car-chart svg { max-height:150px; }
@media (max-width:760px) {
  .fill-chart { min-height:170px; flex:none; }
  .fill-chart-body { min-height:140px; }
}


/* V2.21 Status-pills in de kop */
.topbar { flex-wrap:wrap; }
.brand { flex:0 0 auto; }
.header-status {
  flex:1 1 auto;
  justify-content:flex-start;
  align-self:center;
  margin:0 0 0 18px;
}
.header-right { margin-left:auto; }
@media (max-width:1180px) {
  .header-status { order:3; flex-basis:100%; margin:4px 0 0; }
}
@media (max-width:760px) {
  .topbar { gap:10px; }
  .brand { flex:1 1 0; min-width:0; }
  .header-right { gap:10px; }
  .header-status { gap:6px; }
  .header-status .pill { padding:6px 10px; font-size:10px; }
}

/* V2.22 Energie, aandacht, verwarming, buienradar */
.info-grid {
  display:grid;
  grid-template-columns:minmax(0,2fr) minmax(300px,1fr);
  gap:14px;
  align-items:stretch;
  margin-bottom:18px;
}
.info-grid > .card { margin:0; min-width:0; }
.energy-wide { display:flex; flex-direction:column; padding:16px 17px; }
.energy-top {
  display:grid;
  grid-template-columns:minmax(200px,0.8fr) minmax(0,1.6fr);
  gap:14px;
  align-items:start;
}
.energy-wide .energy-number { font-size:44px; }
.energy-wide .energy-caption { margin:4px 0 8px; font-size:10px; }
.energy-wide .phase-list { gap:6px; margin-top:6px; }
.energy-wide .phase { font-size:11px; }
.energy-costs { grid-template-columns:repeat(2,minmax(0,1fr)) !important; gap:6px !important; }
.energy-costs .metric { padding:8px 9px; }
.energy-costs .metric-label { font-size:10px; }
.energy-costs .metric-value { font-size:14px; }
.price-chart { min-height:150px; }
.smart-charge {
  display:flex;
  align-items:center;
  justify-content:space-between;
  gap:14px;
  margin-top:12px;
  padding:11px 12px;
  border-radius:14px;
  background:rgba(74,222,128,.07);
  border:1px solid rgba(74,222,128,.16);
}
.smart-charge-title { font-size:12px; font-weight:750; color:#bbf7d0; }
.smart-charge-info { margin-top:3px; color:var(--soft); font-size:11px; line-height:1.45; }
.smart-charge-info strong { color:var(--text); }
.smart-charge-button {
  flex:0 0 auto;
  padding:9px 14px;
  border:1px solid rgba(74,222,128,.35);
  border-radius:11px;
  color:#dcfce7;
  background:rgba(74,222,128,.16);
  font-weight:700;
  font-size:12px;
  cursor:pointer;
}
.smart-charge-button:disabled { opacity:.6; cursor:wait; }
.attention-card { padding:16px 17px; display:flex; flex-direction:column; }
.attention-devices { display:grid; gap:6px; }
.attention-item {
  display:grid;
  grid-template-columns:10px minmax(0,1fr) auto;
  align-items:center;
  gap:8px;
  padding:8px 10px;
  border-radius:11px;
  background:rgba(255,255,255,.035);
  font-size:12px;
}
.attention-dot { width:8px; height:8px; border-radius:50%; background:var(--orange); }
.attention-item.offline .attention-dot { background:var(--red); }
.attention-name { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.attention-value { color:var(--soft); font-weight:700; font-size:11px; }
.attention-subtitle { margin-top:14px; }
.timeline-list { display:grid; gap:2px; margin-top:6px; overflow:auto; max-height:320px; }
.timeline-item {
  display:grid;
  grid-template-columns:62px minmax(0,1fr);
  gap:8px;
  padding:6px 0;
  border-bottom:1px solid rgba(255,255,255,.05);
  font-size:11px;
  line-height:1.4;
}
.timeline-time { color:var(--faint); font-variant-numeric:tabular-nums; }
.timeline-text { color:var(--soft); }
.heating-rooms { display:grid; gap:10px; }
.heating-room-head { display:flex; justify-content:space-between; font-size:12px; margin-bottom:5px; }
.heating-room-sub { margin-top:4px; color:var(--faint); font-size:10px; }
.rain-chart svg { display:block; width:100%; height:auto; margin-top:6px; }
.header-status .pill span:first-child { font-size:12px; }
@media (max-width:1100px) {
  .info-grid { grid-template-columns:1fr; }
}
@media (max-width:760px) {
  .energy-top { grid-template-columns:1fr; }
  .smart-charge { flex-direction:column; align-items:stretch; }
  .price-chart { min-height:170px; flex:none; }
}

</style>
</head>

<body>

<div
  id="loader"
  class="loader"
>
  <div>
    <div class="spinner"></div>

    <div
      style="
        margin-top:15px;
        color:#99a5b5;
        font-size:12px;
      "
    >
      Homey Control Center laden
    </div>
  </div>
</div>

<main class="app">

<header class="topbar">

  <div class="brand">

    <div class="logo">
      ⌂
    </div>

    <div>

      <h1>
        Home Control Center
      </h1>

      <div
        id="homeyName"
        class="subtitle"
      >
        Verbinden met Homey
      </div>

    </div>

  </div>

  <section
    id="statusStrip"
    class="status-strip header-status"
  ></section>

  <div class="header-right">

    <button
      id="actionsMenuButton"
      class="actions-menu-button"
      type="button"
      aria-label="Quick actions openen"
      aria-expanded="false"
      aria-controls="quickActions"
    >☰</button>

    <div
      id="connection"
      class="connection"
    >
      <span class="dot"></span>

      <span id="connectionText">
        Online
      </span>
    </div>

    <div class="clock">

      <div
        id="clockTime"
        class="time"
      >
        --:--
      </div>

      <div
        id="clockDate"
        class="date"
      ></div>

    </div>

  </div>

</header>
<section class="primary-grid">
<article class="card climate">

    <div class="card-header">

      <div>

        <div class="eyebrow">
          Klimaat
        </div>

        <h2 class="card-title">
          Woonkamer
        </h2>

      </div>

      <div
        id="climateBadge"
        class="badge"
      >
        --
      </div>

    </div>

    <div class="climate-main">

      <div>

        <span
          id="temperature"
          class="temp"
        >
          --
        </span>

        <span class="temp-unit">
          °C
        </span>

      </div>

      <div class="trend">

        <div
          id="trendValue"
          class="trend-value"
        >
          --
        </div>

        <div class="trend-label">
          per uur
        </div>

      </div>

    </div>

    <div
      id="climateSummary"
      class="summary"
    >
      Klimaatdata laden
    </div>

    <div id="climateContext" class="climate-context"></div>



    <div class="metrics">

      <div class="metric">
        <div class="metric-label">
          Comfort
        </div>

        <div
          id="comfort"
          class="metric-value"
        >
          --
        </div>
      </div>

      <div class="metric">
        <div class="metric-label">
          Voorspeld
        </div>

        <div
          id="predicted"
          class="metric-value"
        >
          --
        </div>
      </div>

      <div class="metric">
        <div class="metric-label">
          Buiten
        </div>

        <div
          id="outside"
          class="metric-value"
        >
          --
        </div>
      </div>

      <div class="metric">
        <div class="metric-label">
          Vocht
        </div>

        <div
          id="humidity"
          class="metric-value"
        >
          --
        </div>
      </div>

      <div class="metric">
        <div class="metric-label">
          Airco
        </div>

        <div
          id="climatePower"
          class="metric-value"
        >
          --
        </div>
      </div>

      <div class="metric">
        <div class="metric-label">
          Fan
        </div>

        <div
          id="fan"
          class="metric-value"
        >
          --
        </div>
      </div>

    </div>

      <div class="fill-chart trend-chart">
      <div class="trend-chart-title">
        <span>Temperatuurverloop</span>
        <span id="trendChartRange">--</span>
      </div>
      <div id="climateTrendChart" class="fill-chart-body"></div>
    </div>

  </article>

<article class="card weather-card">
    <div class="card-header">
      <div>
        <div class="eyebrow">Weer · Open-Meteo</div>
        <h2 class="card-title" id="weatherLocation">Hoorn</h2>
      </div>
      <div id="weatherBadge" class="badge">Laden</div>
    </div>

    <div class="weather-layout">
      <div class="weather-primary">
    <div class="weather-main">
      <div id="weatherIcon" class="weather-icon">🌤️</div>
      <div>
        <div id="weatherTemperature" class="weather-temp">--</div>
        <div id="weatherCondition" class="weather-condition">Weer laden</div>
      </div>
    </div>
        <div id="weatherFacts" class="weather-facts"></div>
        <div id="rainMessage" class="rain-message">Neerslagverwachting laden</div>
        <div id="rainChart" class="rain-chart"></div>
      </div>
      <div class="weather-forecast">
        <div class="weather-section-title">Komende uren</div>
        <div id="weatherHours" class="weather-hours"></div>
        <div class="weather-section-title">5 dagen</div>
        <div id="weatherDays" class="weather-days"></div>
      </div>
    </div>

    <div class="fill-chart weather-chart">
      <div class="trend-chart-title">
        <span>Komende 24 uur</span>
        <span id="weatherChartNote">temperatuur · kans op neerslag</span>
      </div>
      <div id="weatherChart" class="fill-chart-body"></div>
    </div>
</article>

<article class="card car-card">

    <div class="card-header">

      <div>
        <div class="eyebrow">
          Auto
        </div>

        <h2 id="carTitle" class="card-title">
          ID.7
        </h2>
      </div>

      <div
        id="carBadge"
        class="badge"
      >
        --
      </div>

    </div>

    <div class="car-hero">

      <div>
        <span id="carPredicted" class="car-range">--</span>
        <span class="car-range-unit">km</span>
      </div>

      <div class="car-soc">
        <div id="carSoc" class="car-soc-value">--</div>
        <div class="car-soc-bar"><div id="carSocFill" class="car-soc-fill" style="width:0%"></div></div>
      </div>

    </div>

    <div id="carCaption" class="car-caption">
      voorspeld bereik
    </div>

    <div id="carInfo" class="car-info"></div>

    <div class="metrics">

      <div class="metric">
        <div class="metric-label">Vandaag</div>
        <div id="carToday" class="metric-value">--</div>
        <div id="carTodaySub" class="car-sub">--</div>
      </div>

      <div class="metric">
        <div class="metric-label">Gem. 7 dagen</div>
        <div id="carWeek" class="metric-value">--</div>
        <div id="carWeekSub" class="car-sub">--</div>
      </div>

      <div class="metric">
        <div class="metric-label">Gem. per dag (30 d)</div>
        <div id="carMonth" class="metric-value">--</div>
        <div id="carMonthSub" class="car-sub">--</div>
      </div>

      <div class="metric">
        <div class="metric-label">Bij laadlimiet</div>
        <div id="carTarget" class="metric-value">--</div>
        <div id="carTargetSub" class="car-sub">--</div>
      </div>

    </div>

    <div id="carSession" class="car-session">
      Nog geen laadbeurt vastgelegd.
    </div>

    <div class="car-chart">
      <div class="car-chart-title">
        <span>Verbruik vs buitentemperatuur</span>
        <span id="carModelBadge">--</span>
      </div>
      <div id="carChart"></div>
      <div id="carModelNote" class="car-chart-note"></div>
    </div>

  </article>
</section>

<section class="info-grid">
<article class="card energy-card energy-wide">

    <div class="card-header">
      <div>
        <div class="eyebrow">Energie</div>
        <h2 class="card-title">Verbruik en kosten</h2>
      </div>
      <div id="energyPriceBadge" class="badge">--</div>
    </div>

    <div class="energy-top">

      <div class="energy-live">
        <div>
          <span id="energyNow" class="energy-number">--</span>
          <span class="energy-unit">kW</span>
        </div>
        <div class="energy-caption">actueel vermogen</div>
        <div id="phases" class="phase-list"></div>
      </div>

      <div class="metrics energy-costs">
        <div class="metric">
          <div class="metric-label">Stroom vandaag</div>
          <div id="energyToday" class="metric-value">--</div>
          <div id="energyTodayCost" class="car-sub">--</div>
        </div>
        <div class="metric">
          <div class="metric-label">Gas vandaag</div>
          <div id="gasToday" class="metric-value">--</div>
          <div id="gasTodayCost" class="car-sub">--</div>
        </div>
        <div class="metric">
          <div class="metric-label">Auto laden vandaag</div>
          <div id="carChargeToday" class="metric-value">--</div>
          <div id="carChargeTodaySub" class="car-sub">--</div>
        </div>
        <div class="metric">
          <div class="metric-label">Deze maand</div>
          <div id="energyMonth" class="metric-value">--</div>
          <div id="energyMonthSub" class="car-sub">--</div>
        </div>
      </div>

    </div>

    <div class="fill-chart price-chart">
      <div class="trend-chart-title">
        <span>Stroomprijs per uur (all-in)</span>
        <span id="priceChartNote">--</span>
      </div>
      <div id="priceChart" class="fill-chart-body"></div>
    </div>

    <div id="smartCharge" class="smart-charge">
      <div class="smart-charge-text">
        <div class="smart-charge-title">Slim laden ID.7</div>
        <div id="smartChargeInfo" class="smart-charge-info">--</div>
      </div>
      <button id="smartChargeButton" class="smart-charge-button" type="button">Plan laden</button>
    </div>

  </article>

<article class="card attention-card">

    <div class="card-header">
      <div>
        <div class="eyebrow">Aandacht</div>
        <h2 class="card-title">Apparaten en tijdlijn</h2>
      </div>
      <div id="attentionBadge" class="badge">--</div>
    </div>

    <div id="attentionDevices" class="attention-devices"></div>

    <div class="trend-chart-title attention-subtitle">
      <span>Tijdlijn</span>
      <span id="timelineNote"></span>
    </div>
    <div id="timelineList" class="timeline-list"></div>

  </article>
</section>



<section id="quickActions" class="quick-actions">
  <button id="cookingAction" class="quick-action cooking" type="button">
    <span class="quick-icon">🍳</span><span class="quick-copy"><span class="quick-title">Koken</span><span class="quick-sub">Keuken · Koken scène</span></span><span id="cookingState" class="quick-state">Start</span>
  </button>
  <button id="sleepAction" class="quick-action sleep" type="button">
    <span class="quick-icon">🌙</span><span class="quick-copy"><span class="quick-title">Welterusten</span><span class="quick-sub">Nachtmodus</span></span><span id="sleepState" class="quick-state">Start</span>
  </button>
  <button id="allOffAction" class="quick-action alloff" type="button">
    <span class="quick-icon">💡</span><span class="quick-copy"><span class="quick-title">Alles uit</span><span class="quick-sub">Opdracht · centrale verlichting</span></span><span id="allOffState" class="quick-state">Start</span>
  </button>
  <button id="autoResumeAction" class="quick-action auto" type="button">
    <span class="quick-icon">♻️</span><span class="quick-copy"><span class="quick-title">Automatisch</span><span class="quick-sub">Overrides stoppen</span></span><span id="autoResumeState" class="quick-state">Auto</span>
  </button>
  <button id="killswitchAction" class="quick-action killswitch" type="button">
    <span class="quick-icon">⏻</span><span class="quick-copy"><span class="quick-title">Killswitch</span><span class="quick-sub">Philips Hue plug</span></span><span id="killswitchState" class="quick-state">--</span>
  </button>
  <button id="radioAction" class="quick-action radio" type="button">
    <span class="quick-icon">📻</span><span class="quick-copy"><span class="quick-title">Radio</span><span class="quick-sub">Harmony Radio</span></span><span id="radioState" class="quick-state">--</span>
  </button>
  <button id="comfortBoostAction" class="quick-action boost" type="button">
    <span class="quick-icon">🔥</span><span class="quick-copy"><span class="quick-title">Comfort boost</span><span class="quick-sub">+0,5 °C · 60 minuten</span></span><span id="comfortBoostState" class="quick-state">Start</span>
  </button>
  <button id="vacationAction" class="quick-action vacation" type="button">
    <span class="quick-icon">🏖️</span><span class="quick-copy"><span class="quick-title">Vakantie</span><span class="quick-sub">Failsafe en vakantielicht</span></span><span id="vacationState" class="quick-state">--</span>
  </button>
</section>
<div id="actionMessage" class="action-message"></div>


<section
  id="warnings"
  class="warnings"
  hidden
></section>


<section class="secondary-grid">
<article class="card heating-card">

    <div class="card-header">
      <div>
        <div class="eyebrow">Verwarming</div>
        <h2 class="card-title">Kosten per ruimte</h2>
      </div>
      <div class="badge">Maand</div>
    </div>

    <div id="heatingRooms" class="heating-rooms"></div>
    <div id="heatingNote" class="car-chart-note"></div>

  </article>

<article class="card lighting">

    <div class="card-header">

      <div>
        <div class="eyebrow">
          Verlichting
        </div>

        <h2 class="card-title">
          Automatische lichtsturing
        </h2>
      </div>

      <div
        id="lightingBadge"
        class="badge"
      >
        --
      </div>

    </div>

    <div class="lighting-top">

      <div class="light-count">

        <span id="lightsOn">
          --
        </span>

        <span>
          van <span id="lightsTotal">--</span> lampen aan
        </span>

      </div>

      <div class="lighting-mode">

        <div
          id="lightingMode"
          class="lighting-main"
        >
          --
        </div>

        <div
          id="lightingSub"
          class="lighting-sub"
        >
          --
        </div>

      </div>

    </div>

    <div
      id="rooms"
      class="rooms"
    ></div>

  </article>

<article class="card presence-card">

    <div class="card-header">

      <div>
        <div class="eyebrow">
          Thuis
        </div>

        <h2 class="card-title">
          Aanwezigheid
        </h2>
      </div>

      <div
        id="homeBadge"
        class="badge"
      >
        --
      </div>

    </div>

    <div
      id="users"
      class="users"
    ></div>

    <div class="state-list">

      <div class="state-row">
        <span class="state-name">
          Slapen
        </span>

        <span
          id="sleeping"
          class="state-value"
        >
          --
        </span>
      </div>

      <div class="state-row">
        <span class="state-name">
          Vakantie
        </span>

        <span
          id="vacation"
          class="state-value"
        >
          --
        </span>
      </div>

      <div class="state-row">
        <span class="state-name">
          Daglicht
        </span>

        <span
          id="daylight"
          class="state-value"
        >
          --
        </span>
      </div>

      <div class="state-row">
        <span class="state-name">
          Killswitch
        </span>

        <span
          id="killswitch"
          class="state-value"
        >
          --
        </span>
      </div>

    </div>

  </article>

<article class="card upstairs">

    <div class="card-header">

      <div>
        <div class="eyebrow">
          Airzone
        </div>

        <h2 class="card-title">
          Klimaat boven
        </h2>
      </div>

      <div
        id="airzoneBadge"
        class="badge"
      >
        --
      </div>

    </div>

    <div class="airzone-summary">

      <div>

        <div
          id="airzoneHeadline"
          class="airzone-headline"
        >
          Airzone laden
        </div>

        <div
          id="airzoneNext"
          class="airzone-next"
        >
          --
        </div>

      </div>

      <div
        id="airzoneActive"
        class="badge"
      >
        0 actief
      </div>

    </div>

    <div
      id="airzoneZones"
      class="airzone-zones"
    ></div>

    <div
      id="airzoneTimeline"
      class="timeline"
    >
      Nog geen Airzone-actie beschikbaar.
    </div>

  </article>

<article class="card brain-card">

    <div class="card-header">

      <div>
        <div class="eyebrow">
          Homey Brain
        </div>

        <h2 class="card-title">
          Automatisering
        </h2>
      </div>

      <div class="badge">
        Live
      </div>

    </div>

    <div class="brain">

      <div class="brain-item">

        <div class="brain-head">
          <span class="brain-title">
            Klimaatmotor
          </span>

          <span
            id="climateVersion"
            class="brain-version"
          >
            --
          </span>
        </div>

        <div
          id="climateBrain"
          class="brain-text"
        >
          --
        </div>

      </div>

      <div class="brain-item">

        <div class="brain-head">
          <span class="brain-title">
            Verlichting
          </span>

          <span
            id="lightingVersion"
            class="brain-version"
          >
            --
          </span>
        </div>

        <div
          id="lightingBrain"
          class="brain-text"
        >
          --
        </div>

      </div>

      <div class="brain-item">

        <div class="brain-head">
          <span class="brain-title">
            Beveiliging
          </span>

          <span
            id="warningCount"
            class="brain-version"
          >
            --
          </span>
        </div>

        <div
          id="securityBrain"
          class="brain-text"
        >
          --
        </div>

      </div>

    </div>

  </article>
</section>

<footer>

  <div id="lastUpdated">
    Nog niet bijgewerkt
  </div>

  <div>
    Homey Control Center V2.23 · refresh 30 sec
  </div>

</footer>

</main>

<script>

"use strict";

var REFRESH_MS =
  30000;

var latestData =
  null;


function el(name) {
  return document.getElementById(
    name
  );
}


function formatNumber(
  value,
  decimals
) {

  if (
    value === null ||
    value === undefined ||
    Number.isNaN(
      Number(value)
    )
  ) {
    return "--";
  }

  return Number(value)
    .toLocaleString(
      "nl-NL",
      {
        minimumFractionDigits:
          decimals,

        maximumFractionDigits:
          decimals
      }
    );
}


function formatTemperature(value) {

  if (
    value === null ||
    value === undefined
  ) {
    return "--";
  }

  return (
    formatNumber(
      value,
      1
    ) +
    " °C"
  );
}


function escapeHtml(value) {

  return String(
    value === null ||
    value === undefined
      ? ""
      : value
  )
    .replaceAll(
      "&",
      "&amp;"
    )
    .replaceAll(
      "<",
      "&lt;"
    )
    .replaceAll(
      ">",
      "&gt;"
    )
    .replaceAll(
      '"',
      "&quot;"
    )
    .replaceAll(
      "'",
      "&#039;"
    );
}


function showActionMessage(text, isError) {
  var node = el("actionMessage");
  node.textContent = text;
  node.className = "action-message visible" + (isError ? " error" : "");
  clearTimeout(showActionMessage.timer);
  showActionMessage.timer = setTimeout(function() {
    node.className = "action-message";
  }, 4000);
}

async function postQuickAction(path, body) {
  var response = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body || {})
  });
  var data = await response.json();
  if (!response.ok || !data.success) {
    throw new Error(data.error || "Quick Action mislukt");
  }
  return data;
}

function renderQuickActions(data) {
  var states = {
    cookingAction: data?.house?.cooking === true,
    sleepAction: data?.house?.sleeping === true,
    killswitchAction: data?.house?.killswitch === true,
    radioAction: data?.media?.radio?.on === true,
    comfortBoostAction: data?.house?.comfortBoost === true,
    vacationAction: data?.house?.vacation === true
  };

  Object.keys(states).forEach(function(buttonId) {
    var button = el(buttonId);
    if (button) button.classList.toggle("on", states[buttonId]);
  });


  if (el("cookingState")) el("cookingState").textContent = states.cookingAction ? "Stop" : "Start";
  if (el("sleepState")) el("sleepState").textContent = states.sleepAction ? "Stop" : "Start";
  if (el("allOffState")) el("allOffState").textContent = "Uit";
  if (el("killswitchState")) el("killswitchState").textContent = states.killswitchAction ? "Uit" : "Aan";
  if (el("radioState")) el("radioState").textContent = states.radioAction ? "Uit" : "Aan";
  if (el("comfortBoostState")) el("comfortBoostState").textContent = states.comfortBoostAction ? "Stop" : "Start";
  if (el("vacationState")) el("vacationState").textContent = states.vacationAction ? "Uit" : "Aan";

  var boostButton = el("comfortBoostAction");
  if (boostButton) {
    var boostSub = boostButton.querySelector(".quick-sub");
    if (boostSub) boostSub.textContent = states.comfortBoostAction
      ? "Comfortdoel +0,5 °C"
      : "+0,5 °C · 60 minuten";
  }

}

function updateClock() {

  var current =
    new Date();

  el(
    "clockTime"
  ).textContent =
    current.toLocaleTimeString(
      "nl-NL",
      {
        hour:
          "2-digit",

        minute:
          "2-digit"
      }
    );

  el(
    "clockDate"
  ).textContent =
    current.toLocaleDateString(
      "nl-NL",
      {
        weekday:
          "short",

        day:
          "numeric",

        month:
          "short"
      }
    );
}


function setBooleanState(
  idName,
  value
) {

  var target =
    el(idName);

  target.textContent =
    value
      ? "Aan"
      : "Uit";

  target.className =
    "state-value" +
    (
      value
        ? " on"
        : ""
    );
}


function renderWarnings(data) { return; }


function renderStatus(data) {

  var house =
    data.house || {};

  var climate =
    data.climate || {};

  var automation =
    climate.automation ||
    {};

  var lighting =
    data.lighting || {};

  var lightAutomation =
    lighting.automation ||
    {};

  var targets =
    lightAutomation.targets ||
    {};

  var statusHtml =
    "";

  statusHtml +=
    '<div class="pill green">' +
    '<span class="dot"></span>' +
    "<strong>" +
    (
      house.anyoneHome
        ? "Thuis"
        : "Afwezig"
    ) +
    "</strong>" +
    "</div>";

  statusHtml +=
    '<div class="pill orange">' +
    '<span class="dot"></span>' +
    "<strong>" +
    escapeHtml(
      automation.state ||
      "--"
    ) +
    "</strong>" +
    "<span>" +
    escapeHtml(
      automation.profile ||
      "--"
    ) +
    "</span>" +
    "</div>";

  statusHtml +=
    '<div class="pill purple">' +
    '<span class="dot"></span>' +
    "<strong>" +
    (
      lighting.needed
        ? "Verlichting nodig"
        : "Daglicht"
    ) +
    "</strong>" +
    "<span>" +
    escapeHtml(
      targets.downstairs ||
      "--"
    ) +
    "</span>" +
    "</div>";

  statusHtml += wastePill(data) + travelPill(data);

  el(
    "statusStrip"
  ).innerHTML =
    statusHtml;
}


function renderPeople(data) {

  var presence =
    data.presence || {};

  var people = [
    {
      name:
        "Vincent",

      initials:
        "VB",

      data:
        presence.vincent ||
        {}
    },

    {
      name:
        "Roos",

      initials:
        "R",

      data:
        presence.roos ||
        {}
    }
  ];

  el(
    "users"
  ).innerHTML =
    people
      .map(
        function(person) {

          var home =
            person.data.home ===
            true;

          return (
            '<div class="user">' +
            '<div class="user-left">' +
            '<div class="avatar ' +
            (
              home
                ? "home"
                : ""
            ) +
            '">' +
            escapeHtml(
              person.initials
            ) +
            "</div>" +
            "<div>" +
            '<div class="user-name">' +
            escapeHtml(
              person.name
            ) +
            "</div>" +
            '<div class="last-seen">' +
            "Laatst: " +
            escapeHtml(
              person.data.lastSeen ||
              "--"
            ) +
            "</div>" +
            "</div>" +
            "</div>" +
            '<div class="user-status ' +
            (
              home
                ? "home"
                : ""
            ) +
            '">' +
            (
              home
                ? "Thuis"
                : "Afwezig"
            ) +
            "</div>" +
            "</div>"
          );
        }
      )
      .join("");
}


function renderHome(data) {

  var house =
    data.house || {};

  el(
    "homeBadge"
  ).textContent =
    house.anyoneHome
      ? "Thuis"
      : "Afwezig";

  renderPeople(data);

  setBooleanState(
    "sleeping",
    house.sleeping
  );

  setBooleanState(
    "vacation",
    house.vacation
  );

  setBooleanState(
    "daylight",
    house.daylight
  );

  setBooleanState(
    "killswitch",
    house.killswitch
  );
}


function renderClimate(data) {

  var climate =
    data.climate || {};

  var automation =
    climate.automation ||
    {};

  var mhi =
    climate.mhi ||
    {};

  el(
    "temperature"
  ).textContent =
    formatNumber(
      climate.actual,
      1
    );

  el(
    "comfort"
  ).textContent =
    formatTemperature(
      climate.comfortTarget
    );

  el(
    "predicted"
  ).textContent =
    formatTemperature(
      climate.predicted
    );

  el(
    "outside"
  ).textContent =
    formatTemperature(
      climate.outside
    );

  el(
    "humidity"
  ).textContent =
    climate.humidity ===
      null ||
    climate.humidity ===
      undefined
      ? "--"
      : formatNumber(
          climate.humidity,
          0
        ) +
        " %";

  el(
    "climatePower"
  ).textContent =
    mhi.power === null ||
    mhi.power === undefined
      ? "--"
      : formatNumber(
          mhi.power,
          0
        ) +
        " W";

  el(
    "fan"
  ).textContent =
    mhi.fan ||
    "--";

  el(
    "climateBadge"
  ).textContent =
    automation.state ||
    "--";

  var trend =
    Number(
      climate.trend
    );

  el(
    "trendValue"
  ).textContent =
    Number.isFinite(trend)
      ? (
          (
            trend > 0
              ? "+"
              : ""
          ) +
          formatNumber(
            trend,
            1
          ) +
          " °C"
        )
      : "--";

  el(
    "trendValue"
  ).style.color =
    trend > 0.1
      ? "#86efac"
      : trend < -0.1
        ? "#fda4af"
        : "#99a5b5";

  var summary =
    "Comfort " +
    formatTemperature(
      climate.comfortTarget
    ) +
    " · voorspeld " +
    formatTemperature(
      climate.predicted
    );

  summary +=
    automation.compressorActive
      ? " · compressor actief"
      : " · compressor stand-by";

  el(
    "climateSummary"
  ).textContent =
    summary;

  var slidingDoorOpen =
    data.security?.slidingDoor?.open === true ||
    automation.doorOpen === true;

  var contextHtml =
    '<span class="context-chip ' +
    (slidingDoorOpen ? 'open' : '') +
    '">🪟 Schuifpui ' +
    (slidingDoorOpen ? 'open' : 'gesloten') +
    '</span>';

  if (automation.predictionBoost) {
    contextHtml +=
      '<span class="context-chip">Voorspellende boost</span>';
  }

  if (el("climateContext")) {
    el("climateContext").innerHTML = contextHtml;
  }
}


function shortTime(value) {
  if (!value) return "--";
  var date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value).slice(-5);
  return date.toLocaleTimeString("nl-NL", { hour: "2-digit", minute: "2-digit" });
}

function shortDay(value, index) {
  if (index === 0) return "Vandaag";
  var date = new Date(value + "T12:00:00");
  return date.toLocaleDateString("nl-NL", { weekday: "short" });
}

function renderWeather(data) {
  var weather = data.weather || {};
  var current = weather.current || {};
  var today = weather.today || {};

  var weatherCard = document.querySelector(".weather-card");
  if (weatherCard) {
    var code = Number(current.weatherCode);
    var theme = "weather-cloudy";
    if (code === 0) theme = current.isDay === false ? "weather-clear-night" : "weather-clear-day";
    else if (code === 1 || code === 2) theme = "weather-partly";
    else if (code === 3) theme = "weather-cloudy";
    else if (code === 45 || code === 48) theme = "weather-fog";
    else if ([71,73,75,77,85,86].includes(code)) theme = "weather-snow";
    else if ([95,96,99].includes(code)) theme = "weather-storm";
    else if ([51,53,55,56,57,61,63,65,66,67,80,81,82].includes(code)) theme = "weather-rain";
    weatherCard.classList.remove("weather-clear-day","weather-clear-night","weather-partly","weather-cloudy","weather-rain","weather-snow","weather-fog","weather-storm");
    weatherCard.classList.add(theme);
  }

  el("weatherLocation").textContent = (weather.location || "Hoorn") + " · " + (weather.area || "1625 RC");
  el("weatherTemperature").textContent = formatTemperature(current.temperature);
  el("weatherCondition").textContent = current.condition || "Weer niet beschikbaar";
  el("weatherIcon").textContent = current.icon || "🌡️";
  el("weatherBadge").textContent = weather.stale ? "Cache" : "Live";

  var facts = [
    "Voelt " + formatTemperature(current.apparentTemperature),
    "💨 " + formatNumber(current.windSpeed, 0) + " km/u",
    "💧 " + formatNumber(current.humidity, 0) + "%",
    "Windstoten " + formatNumber(current.windGusts, 0) + " km/u",
    "☁ " + formatNumber(current.cloudCover, 0) + "%",
    "UV " + formatNumber(today.uvIndex, 1)
  ];

  el("weatherFacts").innerHTML = facts.map(function(value) {
    return '<div class="weather-fact">' + escapeHtml(value) + '</div>';
  }).join("");

  var rain = weather.nextRain;
  var rainNode = el("rainMessage");
  if (rain) {
    rainNode.className = "rain-message rain";
    rainNode.textContent = "🌧 Neerslag verwacht rond " + shortTime(rain.time) + " · " + formatNumber(rain.probability, 0) + "%";
  } else {
    rainNode.className = "rain-message";
    rainNode.textContent = "Geen relevante neerslag verwacht in de komende 12 uur";
  }

  el("weatherHours").innerHTML = (weather.nextHours || []).map(function(hour) {
    return '<div class="weather-hour">' +
      '<div class="weather-hour-time">' + escapeHtml(shortTime(hour.time)) + '</div>' +
      '<div class="weather-hour-icon">' + escapeHtml(hour.icon || "🌡️") + '</div>' +
      '<div class="weather-hour-temp">' + escapeHtml(formatNumber(hour.temperature, 0)) + '°</div>' +
      '<div class="weather-hour-rain">' + escapeHtml(formatNumber(hour.precipitationProbability, 0)) + '%</div>' +
      '</div>';
  }).join("");

  el("weatherDays").innerHTML = (weather.daily || []).map(function(day, index) {
    return '<div class="weather-day">' +
      '<span class="weather-day-name">' + escapeHtml(shortDay(day.date, index)) + '</span>' +
      '<span>' + escapeHtml(day.icon || "🌡️") + '</span>' +
      '<span>' + escapeHtml(formatNumber(day.min, 0)) + '° / ' + escapeHtml(formatNumber(day.max, 0)) + '°</span>' +
      '<span class="weather-day-rain">🌧 ' + escapeHtml(formatNumber(day.precipitationProbability, 0)) + '%</span>' +
      '</div>';
  }).join("");
}

function renderEnergy(data) {

  var energy =
    data.energy || {};

  el(
    "energyNow"
  ).textContent =
    energy.currentPower ===
      null ||
    energy.currentPower ===
      undefined
      ? "--"
      : formatNumber(
          Number(
            energy.currentPower
          ) / 1000,
          2
        );

  el(
    "energyToday"
  ).textContent =
    energy.today === null ||
    energy.today === undefined
      ? "--"
      : formatNumber(
          energy.today,
          2
        ) +
        " kWh";

  el(
    "gasToday"
  ).textContent =
    energy.gasToday === null ||
    energy.gasToday ===
      undefined
      ? "--"
      : formatNumber(
          energy.gasToday,
          2
        ) +
        " m³";

  var phases = [
    [
      "L1",
      Number(
        energy.phase1 ||
        0
      )
    ],

    [
      "L2",
      Number(
        energy.phase2 ||
        0
      )
    ],

    [
      "L3",
      Number(
        energy.phase3 ||
        0
      )
    ]
  ];

  var maximum =
    Math.max(
      1,
      ...phases.map(
        function(item) {
          return item[1];
        }
      )
    );

  el(
    "phases"
  ).innerHTML =
    phases
      .map(
        function(item) {

          var width =
            Math.max(
              2,
              item[1] /
              maximum *
              100
            );

          return (
            '<div class="phase">' +
            "<span>" +
            item[0] +
            "</span>" +
            '<div class="bar">' +
            '<div class="fill" style="width:' +
            width +
            '%"></div>' +
            "</div>" +
            "<span>" +
            formatNumber(
              item[1],
              0
            ) +
            " W</span>" +
            "</div>"
          );
        }
      )
      .join("");
}


function renderLighting(data) {

  var lighting =
    data.lighting || {};

  var automation =
    lighting.automation ||
    {};

  var targets =
    automation.targets ||
    {};

  var zones =
    lighting.byZone ||
    {};

  el(
    "lightsOn"
  ).textContent =
    lighting.on ??
    "--";

  el(
    "lightsTotal"
  ).textContent =
    lighting.total ??
    "--";

  el(
    "lightingBadge"
  ).textContent =
    automation.version
      ? "V" +
        automation.version
      : "AUTO";

  el(
    "lightingMode"
  ).textContent =
    targets.downstairs ||
    "--";

  var sub = [];

  if (targets.hall) {
    sub.push(
      "Hal " +
      targets.hall
    );
  }

  if (targets.outside) {
    sub.push(
      "Buiten " +
      targets.outside
    );
  }

  el(
    "lightingSub"
  ).textContent =
    sub.join(" · ");

  el(
    "rooms"
  ).innerHTML =
    Object.entries(zones)
      .sort(
        function(a, b) {
          return a[0]
            .localeCompare(
              b[0],
              "nl"
            );
        }
      )
      .map(
        function(entry) {

          var name =
            entry[0];

          var zone =
            entry[1];

          return (
            '<div class="room">' +
            '<div class="room-top">' +
            '<span class="room-name">' +
            escapeHtml(name) +
            "</span>" +
            '<span class="room-count">' +
            zone.on +
            "/" +
            zone.total +
            "</span>" +
            "</div>" +
            '<div class="room-dim">' +
            "Gemiddeld dimniveau " +
            (
              zone.averageDimPercentage ??
              "--"
            ) +
            "%" +
            "</div>" +
            "</div>"
          );
        }
      )
      .join("");
}


function renderAirzone(data) {

  var airzone =
    data.climate
      ?.upstairs;

  if (!airzone) {
    return;
  }

  el(
    "airzoneBadge"
  ).textContent =
    airzone.vacation
      ? "Vakantie"
      : airzone.mode === "zomer"
        ? "Zomer"
        : "Winter";

  el(
    "airzoneHeadline"
  ).textContent =
    airzone.headline;

  el(
    "airzoneNext"
  ).textContent =
    "Volgende: " +
    airzone.phase.nextChange;

  el(
    "airzoneActive"
  ).textContent =
    airzone.activeCount +
    (
      airzone.activeCount === 1
        ? " actief"
        : " actief"
    );

  var ordered = [
    airzone.zones.master,
    airzone.zones.abel,
    airzone.zones.hugo,
    airzone.zones.badkamer
  ];

  el(
    "airzoneZones"
  ).innerHTML =
    ordered
      .map(
        function(zone) {

          var statusClass =
            zone.available
              ? zone.statusCode
              : "unavailable";

          return (
            '<div class="airzone-zone">' +
            '<div class="airzone-zone-head">' +
            '<span class="airzone-name">' +
            escapeHtml(
              zone.label
            ) +
            "</span>" +
            '<span class="airzone-dot ' +
            escapeHtml(
              statusClass
            ) +
            '"></span>' +
            "</div>" +
            '<div class="airzone-temperature">' +
            '<span class="airzone-temp-number">' +
            escapeHtml(
              zone.temperature === null || zone.temperature === undefined
                ? "--"
                : formatNumber(zone.temperature, 1)
            ) +
            '</span><span class="airzone-temp-unit">°C</span>' +
            "</div>" +
            '<div class="airzone-target">' +
            "Doel " +
            formatTemperature(
              zone.target
            ) +
            "</div>" +
            '<div class="airzone-status ' +
            escapeHtml(
              statusClass
            ) +
            '">' +
            escapeHtml(
              zone.status
            ) +
            "</div>" +
            "</div>"
          );
        }
      )
      .join("");

  el(
    "airzoneTimeline"
  ).textContent =
    airzone.latestTimelineMessage ||
    "Nog geen Airzone-actie beschikbaar.";
}


function renderBrain(data) {
  var climate = data.climate || {};
  var automation = climate.automation || {};
  var lighting = data.lighting || {};
  var lightAutomation = lighting.automation || {};
  var targets = lightAutomation.targets || {};
  var security = data.security || {};
  var house = data.house || {};

  el("climateVersion").textContent = automation.version ? "V" + automation.version : "--";
  var state = automation.state || "Onbekend";
  var profile = automation.profile || "--";
  var trend = Number(automation.smoothedTrendPerHour);
  var trendText = Number.isFinite(trend)
    ? (trend > 0 ? "+" : "") + formatNumber(trend, 2) + " °C/u"
    : "--";
  var climateClass = state === "DOOR_OPEN" ? "warn" :
    (state.includes("HEATING") || state.includes("COOLING")) ? "good" : "info";
  el("climateBrain").innerHTML =
    '<div class="brain-status-line"><span class="brain-status-dot ' + climateClass + '"></span>' +
    '<span>' + escapeHtml(state) + '</span><span>· ' + escapeHtml(profile) + '</span></div>' +
    '<div class="brain-detail">Trend <strong>' + escapeHtml(trendText) + '</strong> · voorspelling ' +
    (automation.predictionBoost ? '<strong>extra actief</strong>' : 'normaal') + '</div>';

  el("lightingVersion").textContent = lightAutomation.version ? "V" + lightAutomation.version : "--";
  var downstairs = targets.downstairs || "--";
  var hall = targets.hall || "--";
  var outside = targets.outside || "--";
  var frontdoor = targets.frontdoor || "--";
  var reason = house.cooking ? "Koken" : house.sleeping ? "Nachtmodus" :
    !house.anyoneHome ? "Afwezig" : lighting.needed ? "Donker genoeg voor verlichting" : "Voldoende daglicht";
  el("lightingBrain").innerHTML =
    '<div class="brain-status-line"><span class="brain-status-dot ' + (lighting.needed ? 'good' : 'info') + '"></span>' +
    '<span>Beneden ' + escapeHtml(downstairs) + '</span><span>· Hal ' + escapeHtml(hall) + '</span></div>' +
    '<div class="brain-detail">Reden: <strong>' + escapeHtml(reason) + '</strong> · Buiten ' +
    escapeHtml(outside) + ' · Voordeur ' + escapeHtml(frontdoor) + '</div>';

  var warningCount = Number(security.warningCount || 0);
  el("warningCount").textContent = warningCount + (warningCount === 1 ? " melding" : " meldingen");
  el("securityBrain").innerHTML =
    '<div class="brain-status-line"><span class="brain-status-dot ' + (warningCount ? 'warn' : 'good') + '"></span>' +
    '<span>' + (warningCount ? escapeHtml(String(warningCount) + " aandachtspunt" + (warningCount === 1 ? "" : "en")) : 'Alles in orde') + '</span></div>' +
    '<div class="brain-detail">' + (warningCount ? 'Controleer de beveiligingsstatus.' : 'Geen beveiligingsmeldingen.') + '</div>';
}

function formatShortDateTime(value) {
  if (!value) return "--";
  var date = new Date(value);
  if (Number.isNaN(date.getTime())) return "--";
  return date.toLocaleDateString("nl-NL", { weekday: "short", day: "numeric", month: "short" }) +
    " " + date.toLocaleTimeString("nl-NL", { hour: "2-digit", minute: "2-digit" });
}

function renderCarChart(model) {
  var points = (model && model.points) || [];
  if (!points.length) {
    el("carChart").innerHTML = "";
    return;
  }

  var W = 300, H = 120, L = 28, R = 8, T = 8, B = 20;
  var temps = points.map(function(p) { return p.temp; });
  var cons = points.map(function(p) { return p.kwhPer100; });
  var xMin = Math.floor(Math.min.apply(null, temps.concat([0])) - 2);
  var xMax = Math.ceil(Math.max.apply(null, temps.concat([20])) + 2);
  var yMin = Math.floor(Math.min.apply(null, cons.concat([14])) - 1);
  var yMax = Math.ceil(Math.max.apply(null, cons.concat([24])) + 1);

  function x(v) { return L + (v - xMin) / (xMax - xMin) * (W - L - R); }
  function y(v) { return T + (1 - (v - yMin) / (yMax - yMin)) * (H - T - B); }

  var svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Verbruik tegen buitentemperatuur">';

  [yMin, Math.round((yMin + yMax) / 2), yMax].forEach(function(v) {
    svg += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y(v) + '" y2="' + y(v) + '" stroke="rgba(255,255,255,.06)"/>' +
      '<text x="' + (L - 5) + '" y="' + (y(v) + 3) + '" fill="#687587" font-size="9" text-anchor="end">' + v + '</text>';
  });

  var step = (xMax - xMin) > 24 ? 10 : 5;
  for (var t = Math.ceil(xMin / step) * step; t <= xMax; t += step) {
    svg += '<text x="' + x(t) + '" y="' + (H - 6) + '" fill="#687587" font-size="9" text-anchor="middle">' + t + '°</text>';
  }

  var maxKm = Math.max.apply(null, points.map(function(p) { return p.km || 1; }));
  points.forEach(function(p, index) {
    var r = 2.5 + 3 * Math.sqrt((p.km || 1) / maxKm);
    var recent = index >= points.length - 7;
    svg += '<circle cx="' + x(p.temp) + '" cy="' + y(p.kwhPer100) + '" r="' + r.toFixed(1) + '" fill="' +
      (recent ? "#60a5fa" : "rgba(96,165,250,.45)") + '"><title>' + escapeHtml(p.date) + ': ' +
      formatNumber(p.kwhPer100, 1) + ' kWh/100 km bij ' + formatNumber(p.temp, 1) + ' °C (' + formatNumber(p.km, 0) + ' km)</title></circle>';
  });

  if (model.ready && model.trusted) {
    var a = model.intercept, b = model.slope;
    svg += '<line x1="' + x(xMin) + '" y1="' + y(a + b * xMin) + '" x2="' + x(xMax) + '" y2="' + y(a + b * xMax) +
      '" stroke="#fb923c" stroke-width="2" stroke-linecap="round" opacity=".9"/>';
  } else if (model.ready && model.meanConsumption) {
    svg += '<line x1="' + x(xMin) + '" y1="' + y(model.meanConsumption) + '" x2="' + x(xMax) + '" y2="' + y(model.meanConsumption) +
      '" stroke="#fb923c" stroke-width="1.5" stroke-dasharray="5 4" opacity=".8"/>';
  }

  svg += '</svg>';
  el("carChart").innerHTML = svg;
}

function formatCarDataTime(value) {
  if (typeof value === "number" || /^\d{4}-\d{2}-\d{2}T/.test(String(value))) {
    return formatShortDateTime(value);
  }
  return String(value);
}

function laadrendement(session, capacity) {
  if (session.where === "onderweg") return "";
  if (!(session.kwh > 0) || session.socStart === null || session.socStart === undefined ||
      session.socAfter === null || session.socAfter === undefined) return "";
  var gain = session.socAfter - session.socStart;
  if (gain <= 0) return "";
  var inBattery = gain / 100 * capacity;
  var efficiency = Math.min(100, inBattery / session.kwh * 100);
  return "<br>+" + formatNumber(gain, 0) + " % in de accu (≈ " + formatNumber(inBattery, 1) +
    " kWh) · laadrendement " + formatNumber(efficiency, 0) + " %";
}

function renderCar(data) {
  var car = data.car;
  var card = document.querySelector(".car-card");
  if (!card) return;

  if (!car || !car.available) {
    el("carBadge").textContent = "--";
    el("carCaption").textContent = (car && car.message) || "Auto niet gevonden";
    return;
  }

  var live = car.live || {};
  var prediction = car.prediction || {};
  var model = car.model || {};

  el("carTitle").textContent = car.name || "Auto";

  var charging = car.charging;
  el("carBadge").textContent = charging
    ? (charging.where === "onderweg" ? "Laadt onderweg" : "Laadt thuis")
    : live.plugged ? "Aangesloten" : "Geparkeerd";

  var predicted = prediction.rangeNow;
  el("carPredicted").textContent = predicted !== null && predicted !== undefined
    ? formatNumber(predicted, 0)
    : formatNumber(live.range, 0);

  el("carCaption").textContent = predicted !== null && predicted !== undefined
    ? (model.trusted ? "voorspeld bij " + formatTemperature(prediction.temperature) : "op basis van gemeten gemiddelde") +
      " · auto zegt " + formatNumber(live.range, 0) + " km"
    : "bereik volgens auto · voorspelling volgt na " + (model.needed || 5) + " ritdagen";

  el("carSoc").textContent = live.soc === null || live.soc === undefined ? "--" : formatNumber(live.soc, 0) + " %";
  el("carSocFill").style.width = Math.max(0, Math.min(100, Number(live.soc) || 0)) + "%";

  var tracking = car.tracking || {};
  var estimate = car.carEstimate || null;

  var info = [];
  if (live.odometer !== null && live.odometer !== undefined) info.push("Km-stand " + formatNumber(live.odometer, 0));
  if (live.outside !== null && live.outside !== undefined) info.push("buiten " + formatTemperature(live.outside));
  if (live.dataTime) info.push("auto-data " + formatCarDataTime(live.dataTime));
  el("carInfo").textContent = info.join(" · ");

  var measuring = tracking.samples
    ? "meet sinds " + formatShortDateTime(tracking.since) + " · " + tracking.samples + (tracking.samples === 1 ? " meting" : " metingen")
    : "wacht op eerste meting (cron)";

  var today = car.today || {};
  el("carToday").textContent = formatNumber(today.km || 0, 0) + " km";
  el("carTodaySub").textContent = today.kwhPer100 !== null && today.kwhPer100 !== undefined
    ? formatNumber(today.kwhPer100, 1) + " kWh/100 km"
    : (today.km ? formatNumber(today.kwh, 1) + " kWh" : "nog geen rit");

  var week = car.week || {};
  if (week.kwhPer100 !== null && week.kwhPer100 !== undefined) {
    el("carWeek").textContent = formatNumber(week.kwhPer100, 1) + " kWh/100";
    el("carWeekSub").textContent = formatNumber(week.kmPerDay, 0) + " km/dag";
  } else if (estimate) {
    el("carWeek").textContent = "~" + formatNumber(estimate.kwhPer100, 1) + " kWh/100";
    el("carWeekSub").textContent = "schatting auto · " + measuring;
  } else {
    el("carWeek").textContent = "--";
    el("carWeekSub").textContent = measuring;
  }

  var month = car.month || {};
  var hasMonth = (month.km || 0) > 0 || (month.homeKwh || 0) > 0 || (month.awayKwh || 0) > 0;
  el("carMonth").textContent = hasMonth ? formatNumber(month.kwhPerDay, 1) + " kWh" : "--";
  el("carMonthSub").textContent = hasMonth
    ? "thuis " + formatNumber(month.homeKwh, 0) + " · onderweg " + formatNumber(month.awayKwh, 0) + " kWh"
    : "vult zich na de eerste ritten";

  if (prediction.rangeAtTarget) {
    el("carTarget").textContent = formatNumber(prediction.rangeAtTarget, 0) + " km";
    el("carTargetSub").textContent = "laden tot " + formatNumber(live.target, 0) + " % · voorspeld";
  } else if (estimate) {
    el("carTarget").textContent = "~" + formatNumber(estimate.rangeAtTarget, 0) + " km";
    el("carTargetSub").textContent = "laden tot " + formatNumber(live.target, 0) + " % · volgens auto";
  } else {
    el("carTarget").textContent = "--";
    el("carTargetSub").textContent = "laden tot " + formatNumber(live.target, 0) + " %";
  }

  var session = car.lastSession || {};
  var sessionHtml;
  if (charging) {
    sessionHtml = '<span class="car-tag' + (charging.where === "onderweg" ? " away" : "") + '">' + escapeHtml(charging.where) + '</span>' +
      'Laden sinds <strong>' + escapeHtml(formatShortDateTime(charging.since)) + '</strong> · ' +
      formatNumber(charging.kwh, 1) + ' kWh' +
      (live.chargerPowerKw ? ' · ' + formatNumber(live.chargerPowerKw, 1) + ' kW' : '');
  } else if (session.end) {
    sessionHtml = '<span class="car-tag' + (session.where === "onderweg" ? " away" : "") + '">' + escapeHtml(session.where || "thuis") + '</span>' +
      'Laatste laadbeurt <strong>' + escapeHtml(formatShortDateTime(session.end)) + '</strong><br>' +
      formatNumber(session.kwh, 1) + ' kWh · daarna <strong>' + formatNumber(session.socAfter, 0) + ' %</strong> en <strong>' +
      formatNumber(session.rangeAfter, 0) + ' km</strong> bereik' +
      laadrendement(session, car.capacityKwh);
  } else {
    sessionHtml = 'Nog geen laadbeurt vastgelegd' +
      (session.kwh ? ' · laatste sessie volgens laadpaal ' + formatNumber(session.kwh, 1) + ' kWh' : '') + '.';
  }
  el("carSession").innerHTML = sessionHtml;

  el("carModelBadge").textContent = !model.ready
    ? ((model.n || 0) + "/" + (model.needed || 5) + " dagen")
    : model.trusted
      ? (model.n + " dagen · R² " + formatNumber(model.r2, 2))
      : (model.n + " dagen · gemiddelde");

  el("carModelNote").textContent = !model.ready
    ? "Het model leert van ritdagen met minstens 10 km. Elke stip is één dag."
    : model.trusted
      ? (model.slope < 0
          ? "Per graad kouder ca. " + formatNumber(-model.slope, 2) + " kWh/100 km meer"
          : "Geen duidelijk temperatuureffect") +
        " · bij " + formatTemperature(prediction.temperature) + " verwacht " + formatNumber(prediction.kwhPer100, 1) + " kWh/100 km"
      : "Gemiddeld " + formatNumber(model.meanConsumption, 1) + " kWh/100 km (stippellijn). De temperatuurtrend volgt na ca. 10 ritdagen bij uiteenlopende temperaturen.";

  renderCarChart(model);
}

function renderWeatherChart(data) {
  var node = el("weatherChart");
  if (!node) return;
  var hours = ((data.weather || {}).hours24 || []).filter(function(h) {
    return h && h.temperature !== null && h.temperature !== undefined;
  });
  if (hours.length < 2) {
    node.innerHTML = '<div class="trend-empty">Geen uurverwachting beschikbaar.</div>';
    return;
  }

  var W = Math.max(260, Math.round(node.clientWidth || 600));
  var H = Math.max(100, Math.round(node.clientHeight || 120));
  var L = 28, R = 30, T = 10, B = 18;
  var temps = hours.map(function(h) { return Number(h.temperature); });
  var yMin = Math.floor(Math.min.apply(null, temps) - 1);
  var yMax = Math.ceil(Math.max.apply(null, temps) + 1);
  var n = hours.length;
  function x(i) { return L + i / (n - 1) * (W - L - R); }
  function y(v) { return T + (1 - (v - yMin) / Math.max(1, yMax - yMin)) * (H - T - B); }
  function yRain(p) { return H - B - (p / 100) * (H - T - B); }

  var svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '" role="img" aria-label="Weer komende 24 uur">';
  [yMin, Math.round((yMin + yMax) / 2), yMax].forEach(function(v) {
    svg += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y(v) + '" y2="' + y(v) + '" stroke="rgba(255,255,255,.06)"/>' +
      '<text x="' + (L - 5) + '" y="' + (y(v) + 3) + '" fill="#8a97a8" font-size="9" text-anchor="end">' + v + '°</text>';
  });
  svg += '<text x="' + (W - R + 5) + '" y="' + (T + 8) + '" fill="#93c5fd" font-size="9">100%</text>' +
    '<text x="' + (W - R + 5) + '" y="' + (H - B) + '" fill="#93c5fd" font-size="9">0%</text>';

  var barW = Math.max(3, (W - L - R) / n * 0.6);
  hours.forEach(function(h, i) {
    var p = Number(h.precipitationProbability) || 0;
    if (p > 0) {
      svg += '<rect x="' + (x(i) - barW / 2).toFixed(1) + '" y="' + yRain(p).toFixed(1) + '" width="' + barW.toFixed(1) +
        '" height="' + (H - B - yRain(p)).toFixed(1) + '" rx="2" fill="rgba(96,165,250,' + (0.18 + p / 250).toFixed(2) + ')"/>';
    }
  });

  var line = "";
  hours.forEach(function(h, i) { line += (i ? "L" : "M") + x(i).toFixed(1) + "," + y(Number(h.temperature)).toFixed(1); });
  svg += '<path d="' + line + '" fill="none" stroke="#fbbf24" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>';

  var step = n > 16 ? 3 : 2;
  hours.forEach(function(h, i) {
    if (i % step !== 0) return;
    svg += '<text x="' + x(i).toFixed(1) + '" y="' + (H - 5) + '" fill="#8a97a8" font-size="9" text-anchor="middle">' +
      escapeHtml(shortTime(h.time)) + '</text>';
    svg += '<text x="' + x(i).toFixed(1) + '" y="' + (y(Number(h.temperature)) - 6).toFixed(1) + '" fill="#fde68a" font-size="9" text-anchor="middle">' +
      formatNumber(h.temperature, 0) + '°</text>';
  });

  svg += '</svg>';
  node.innerHTML = svg;
}

function renderClimateTrend(data) {
  var climate = data.climate || {};
  var history = (climate.history || []).filter(function(p) {
    return p && p.time && p.temperature !== null && p.temperature !== undefined;
  }).sort(function(a, b) { return a.time - b.time; });

  var node = el("climateTrendChart");
  if (!node) return;

  if (history.length < 2) {
    node.innerHTML = '<div class="trend-empty">Nog te weinig metingen voor een grafiek.</div>';
    el("trendChartRange").textContent = "--";
    return;
  }

  var hours = (history[history.length - 1].time - history[0].time) / 3600000;
  el("trendChartRange").textContent = hours >= 1.5 ? "laatste " + Math.round(hours) + " uur" : "laatste " + Math.round(hours * 60) + " min";

  var W = Math.max(240, Math.round(node.clientWidth || 300));
  var H = Math.max(110, Math.round(node.clientHeight || 110));
  var L = 30, R = 8, T = 8, B = 18;
  var temps = history.map(function(p) { return Number(p.temperature); });
  var comfort = Number(climate.comfortTarget);
  var extra = Number.isFinite(comfort) ? [comfort] : [];
  var yMin = Math.floor((Math.min.apply(null, temps.concat(extra)) - 0.3) * 2) / 2;
  var yMax = Math.ceil((Math.max.apply(null, temps.concat(extra)) + 0.3) * 2) / 2;
  var t0 = history[0].time, t1 = history[history.length - 1].time;

  function x(t) { return L + (t - t0) / Math.max(1, t1 - t0) * (W - L - R); }
  function y(v) { return T + (1 - (v - yMin) / Math.max(0.1, yMax - yMin)) * (H - T - B); }

  var svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '" role="img" aria-label="Temperatuurverloop woonkamer">';
  [yMin, (yMin + yMax) / 2, yMax].forEach(function(v) {
    svg += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y(v) + '" y2="' + y(v) + '" stroke="rgba(255,255,255,.06)"/>' +
      '<text x="' + (L - 4) + '" y="' + (y(v) + 3) + '" fill="#687587" font-size="9" text-anchor="end">' + formatNumber(v, 1) + '</text>';
  });

  if (Number.isFinite(comfort)) {
    svg += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y(comfort) + '" y2="' + y(comfort) +
      '" stroke="#fb923c" stroke-width="1.2" stroke-dasharray="4 4" opacity=".8"/>' +
      '<text x="' + (W - R) + '" y="' + (y(comfort) - 4) + '" fill="#fdba74" font-size="9" text-anchor="end">comfort</text>';
  }

  var area = "M" + x(t0) + "," + (H - B);
  var line = "";
  history.forEach(function(p, index) {
    var px = x(p.time).toFixed(1), py = y(Number(p.temperature)).toFixed(1);
    line += (index ? "L" : "M") + px + "," + py;
    area += "L" + px + "," + py;
  });
  area += "L" + x(t1) + "," + (H - B) + "Z";

  svg += '<defs><linearGradient id="trendFill" x1="0" y1="0" x2="0" y2="1">' +
    '<stop offset="0" stop-color="#60a5fa" stop-opacity=".35"/><stop offset="1" stop-color="#60a5fa" stop-opacity="0"/></linearGradient></defs>' +
    '<path d="' + area + '" fill="url(#trendFill)"/>' +
    '<path d="' + line + '" fill="none" stroke="#60a5fa" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>';

  var last = history[history.length - 1];
  svg += '<circle cx="' + x(last.time) + '" cy="' + y(Number(last.temperature)) + '" r="3.5" fill="#bfdbfe"/>';

  [t0, (t0 + t1) / 2, t1].forEach(function(t, index) {
    var anchor = index === 0 ? "start" : index === 2 ? "end" : "middle";
    svg += '<text x="' + x(t) + '" y="' + (H - 5) + '" fill="#687587" font-size="9" text-anchor="' + anchor + '">' +
      new Date(t).toLocaleTimeString("nl-NL", { hour: "2-digit", minute: "2-digit" }) + '</text>';
  });

  svg += '</svg>';
  node.innerHTML = svg;
}

function euro(value, decimals) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return "--";
  return "€ " + formatNumber(value, decimals === undefined ? 2 : decimals);
}

function hhmm(value) {
  return new Date(value).toLocaleTimeString("nl-NL", { hour: "2-digit", minute: "2-digit" });
}

function renderEnergyCosts(data) {
  var costs = (data.energy || {}).costs || {};
  var today = costs.today || {};
  var month = costs.month || {};

  el("energyPriceBadge").textContent = costs.priceNow !== null && costs.priceNow !== undefined
    ? "Nu " + euro(costs.priceNow, 3) + "/kWh"
    : "Geen prijs";

  el("energyTodayCost").textContent = costs.trackingSince ? euro(today.elecCost) + " incl. auto" : "kosten vanaf eerste meting";
  el("gasTodayCost").textContent = costs.trackingSince ? euro(today.gasCost) : "--";
  el("carChargeToday").textContent = formatNumber(today.carKwh || 0, 1) + " kWh";
  el("carChargeTodaySub").textContent = euro(today.carCost) + " thuis geladen";
  el("energyMonth").textContent = euro((month.elecCost || 0) + (month.gasCost || 0), 0);
  el("energyMonthSub").textContent = formatNumber(month.elecKwh, 0) + " kWh · " + formatNumber(month.gasM3, 0) + " m³ · auto " + euro(month.carCost, 0);

  renderPriceChart(costs);
  renderSmartCharge(costs.smartCharge || {});
}

function renderPriceChart(costs) {
  var node = el("priceChart");
  if (!node) return;
  var prices = costs.prices || [];

  if (!prices.length) {
    node.innerHTML = '<div class="trend-empty">Geen prijzen beschikbaar' + (costs.priceWarning ? " (" + escapeHtml(costs.priceWarning) + ")" : "") + '.</div>';
    el("priceChartNote").textContent = "--";
    return;
  }

  var values = prices.map(function(p) { return p.total; }).slice().sort(function(a, b) { return a - b; });
  var low = values[Math.floor(values.length * 0.25)];
  var high = values[Math.floor(values.length * 0.75)];
  var maxV = Math.max.apply(null, values);
  var minV = Math.min(0, Math.min.apply(null, values));

  var W = Math.max(280, Math.round(node.clientWidth || 600));
  var H = Math.max(100, Math.round(node.clientHeight || 120));
  var L = 36, R = 6, T = 8, B = 18;
  var n = prices.length;
  var slot = (W - L - R) / n;
  function y(v) { return T + (1 - (v - minV) / Math.max(0.01, maxV - minV)) * (H - T - B); }

  var now = Date.now();
  var plan = (costs.smartCharge || {}).plan || null;
  var win = (costs.smartCharge || {}).window || null;
  var mark = plan || win;

  var svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '" role="img" aria-label="Stroomprijs per uur">';
  [minV, (minV + maxV) / 2, maxV].forEach(function(v) {
    svg += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y(v) + '" y2="' + y(v) + '" stroke="rgba(255,255,255,.06)"/>' +
      '<text x="' + (L - 5) + '" y="' + (y(v) + 3) + '" fill="#8a97a8" font-size="9" text-anchor="end">' + formatNumber(v, 2) + '</text>';
  });

  prices.forEach(function(p, i) {
    var x = L + i * slot;
    var color = p.total <= low ? "#4ade80" : p.total >= high ? "#fb7185" : "#60a5fa";
    var isNow = now >= p.start && now < p.start + 3600000;
    var inMark = mark && p.start + 3600000 > mark.start && p.start < mark.end;
    if (inMark) {
      svg += '<rect x="' + x.toFixed(1) + '" y="' + T + '" width="' + slot.toFixed(1) + '" height="' + (H - T - B) + '" fill="rgba(74,222,128,.12)"/>';
    }
    svg += '<rect x="' + (x + slot * 0.15).toFixed(1) + '" y="' + y(p.total).toFixed(1) + '" width="' + (slot * 0.7).toFixed(1) +
      '" height="' + Math.max(1, y(minV) - y(p.total)).toFixed(1) + '" rx="1.5" fill="' + color + '" opacity="' + (p.start + 3600000 < now ? 0.35 : 0.9) + '">' +
      '<title>' + hhmm(p.start) + ': ' + euro(p.total, 3) + '/kWh</title></rect>';
    if (isNow) {
      svg += '<rect x="' + x.toFixed(1) + '" y="' + T + '" width="' + slot.toFixed(1) + '" height="' + (H - T - B) + '" fill="none" stroke="#fde68a" stroke-width="1.2" rx="2"/>';
    }
    var hour = new Date(p.start).getHours();
    if (hour % 6 === 0) {
      svg += '<text x="' + (x + slot / 2).toFixed(1) + '" y="' + (H - 5) + '" fill="#8a97a8" font-size="9" text-anchor="middle">' +
        (hour === 0 && i > 0 ? "morgen" : (hour < 10 ? "0" : "") + hour + ":00") + '</text>';
    }
  });

  svg += '</svg>';
  node.innerHTML = svg;

  var cheapest = prices.filter(function(p) { return p.start + 3600000 > now; }).sort(function(a, b) { return a.total - b.total; })[0];
  el("priceChartNote").textContent = cheapest ? "goedkoopst " + hhmm(cheapest.start) + " · " + euro(cheapest.total, 3) : "";
}

function renderSmartCharge(advice) {
  var info = el("smartChargeInfo");
  var button = el("smartChargeButton");
  if (!info || !button) return;

  button.dataset.planned = advice.plan ? "1" : "0";
  button.disabled = false;

  if (!advice.available) {
    info.textContent = advice.reason || "Niet beschikbaar.";
    button.style.display = "none";
    return;
  }

  button.style.display = "";

  if (advice.plan) {
    info.innerHTML = '<strong>Gepland</strong> ' + hhmm(advice.plan.start) + '–' + hhmm(advice.plan.end) +
      ' tot ' + formatNumber(advice.plan.target, 0) + ' %' + (advice.plan.started ? ' · <strong>laadt nu</strong>' : ' · laadpaal wacht');
    button.textContent = "Annuleren";
    return;
  }

  if (!advice.window) {
    info.textContent = advice.needKwh > 0.5
      ? "Nog geen prijzen voor de komende nacht."
      : "Accu staat al op " + formatNumber(advice.soc, 0) + " %, laden tot " + formatNumber(advice.target, 0) + " % is niet nodig.";
    button.style.display = "none";
    return;
  }

  var w = advice.window;
  info.innerHTML = 'Tot ' + formatNumber(advice.target, 0) + ' %: ' + formatNumber(advice.needKwh, 1) + ' kWh (~' + formatNumber(advice.hours, 1) + ' u). ' +
    'Goedkoopst <strong>' + hhmm(w.start) + '–' + hhmm(w.end) + '</strong> à ' + euro(w.avgPrice, 3) + ' = <strong>' + euro(w.cost) + '</strong>' +
    (w.costNow !== null && w.costNow > w.cost ? ' (nu laden: ' + euro(w.costNow) + ')' : '');
  button.textContent = "Plan laden";
}

function renderAttention(data) {
  var attention = data.attention || {};
  var battery = attention.battery || [];
  var offline = attention.offline || [];
  var count = battery.length + offline.length;

  el("attentionBadge").textContent = count ? count + (count === 1 ? " punt" : " punten") : "Alles goed";

  var html = "";
  offline.forEach(function(item) {
    html += '<div class="attention-item offline"><span class="attention-dot"></span><span class="attention-name">' + escapeHtml(item.name) +
      '</span><span class="attention-value">offline</span></div>';
  });
  battery.forEach(function(item) {
    html += '<div class="attention-item battery"><span class="attention-dot"></span><span class="attention-name">' + escapeHtml(item.name) +
      '</span><span class="attention-value">' + (item.level !== null ? formatNumber(item.level, 0) + " %" : "batterij laag") + '</span></div>';
  });
  el("attentionDevices").innerHTML = html || '<div class="trend-empty">Geen lege batterijen of offline apparaten.</div>';

  var timeline = attention.timeline || {};
  if (!timeline.available) {
    el("timelineNote").textContent = "";
    el("timelineList").innerHTML = '<div class="trend-empty">Tijdlijn niet beschikbaar' +
      (timeline.error ? ' (' + escapeHtml(timeline.error) + ')' : '') + '. Mogelijk mist de Homey-koppeling leesrecht op meldingen.</div>';
    return;
  }

  el("timelineNote").textContent = (timeline.items || []).length + " recent";
  el("timelineList").innerHTML = (timeline.items || []).map(function(item) {
    var d = new Date(item.time);
    var sameDay = d.toDateString() === new Date().toDateString();
    return '<div class="timeline-item"><span class="timeline-time">' +
      (sameDay ? hhmm(item.time) : d.toLocaleDateString("nl-NL", { weekday: "short" }) + " " + hhmm(item.time)) +
      '</span><span class="timeline-text">' + escapeHtml(item.text) + '</span></div>';
  }).join("") || '<div class="trend-empty">Geen recente meldingen.</div>';
}

function renderHeating(data) {
  var rooms = ((data.energy || {}).costs || {}).heating || [];
  var node = el("heatingRooms");
  if (!node) return;
  if (!rooms.length) {
    node.innerHTML = '<div class="trend-empty">Nog geen metingen. De kosten worden elke 15 minuten bijgehouden.</div>';
    el("heatingNote").textContent = "";
    return;
  }
  var max = Math.max.apply(null, rooms.map(function(r) { return r.monthCost || 0; }).concat([0.01]));
  node.innerHTML = rooms.map(function(room) {
    return '<div class="heating-room"><div class="heating-room-head"><span>' + escapeHtml(room.room) + '</span><strong>' + euro(room.monthCost) + '</strong></div>' +
      '<div class="bar"><div class="fill" style="width:' + Math.max(2, room.monthCost / max * 100).toFixed(0) + '%"></div></div>' +
      '<div class="heating-room-sub">vandaag ' + formatNumber(room.todayKwh, 1) + ' kWh · ' + euro(room.todayCost) + ' · maand ' + formatNumber(room.monthKwh, 0) + ' kWh</div></div>';
  }).join("");
  el("heatingNote").textContent = "Op basis van gemeten vermogen x uurprijs. Airco's en kachels zonder kWh-meter zijn een benadering.";
}

function renderRain(data) {
  var rain = data.rain || {};
  var node = el("rainChart");
  var message = el("rainMessage");
  if (!node || !message) return;

  if (!rain.available || !(rain.points || []).length) {
    node.innerHTML = "";
    return;
  }

  if (rain.firstRain) {
    message.className = "rain-message rain";
    message.textContent = "🌧 Buienradar: regen vanaf " + rain.firstRain.time + " (max " + formatNumber(rain.maxMm, 1) + " mm/u)";
  } else {
    message.className = "rain-message";
    message.textContent = "☀️ Buienradar: de komende 2 uur droog";
  }

  var points = rain.points;
  var W = 300, H = 46, max = Math.max(1, rain.maxMm);
  var slot = W / points.length;
  var svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Neerslag komende 2 uur">';
  points.forEach(function(p, i) {
    var h = p.mm > 0 ? Math.max(2, p.mm / max * (H - 14)) : 1;
    svg += '<rect x="' + (i * slot + 0.5).toFixed(1) + '" y="' + (H - 12 - h).toFixed(1) + '" width="' + Math.max(1, slot - 1).toFixed(1) +
      '" height="' + h.toFixed(1) + '" rx="1" fill="' + (p.mm > 0 ? "#60a5fa" : "rgba(255,255,255,.12)") + '"><title>' + escapeHtml(p.time) + ': ' + formatNumber(p.mm, 1) + ' mm/u</title></rect>';
    if (i % 6 === 0) {
      svg += '<text x="' + (i * slot).toFixed(1) + '" y="' + (H - 2) + '" fill="#8a97a8" font-size="8">' + escapeHtml(p.time) + '</text>';
    }
  });
  svg += '</svg>';
  node.innerHTML = svg;
}

function wastePill(data) {
  var items = (data.waste || {}).items || [];
  if (!items.length) return "";
  var todayKey = new Date().toLocaleDateString("en-CA");
  var tomorrowKey = new Date(Date.now() + 86400000).toLocaleDateString("en-CA");
  var next = items.filter(function(item) { return item.date >= todayKey; })[0];
  if (!next) return "";
  var when = next.date === todayKey ? "vandaag" : next.date === tomorrowKey ? "morgen" :
    new Date(next.date + "T12:00:00").toLocaleDateString("nl-NL", { weekday: "short", day: "numeric", month: "short" });
  var urgent = next.date === todayKey || next.date === tomorrowKey;
  return '<div class="pill ' + (urgent ? "orange" : "") + '"><span>🗑</span><strong>' + escapeHtml(next.type) + '</strong><span>' + escapeHtml(when) + '</span></div>';
}

function travelPill(data) {
  var travel = data.travel || {};
  if (!travel.available) return "";
  return (travel.routes || []).filter(function(route) { return !route.error; }).map(function(route) {
    return '<div class="pill ' + (route.delayMinutes >= 10 ? "orange" : "") + '"><span>🚗</span><strong>' + escapeHtml(route.label) + ' ' +
      route.minutes + ' min</strong>' + (route.delayMinutes > 0 ? '<span>+' + route.delayMinutes + ' file</span>' : '<span>geen file</span>') + '</div>';
  }).join("");
}

function renderDashboard(data) {

  latestData =
    data;

  renderQuickActions(data);

  el(
    "homeyName"
  ).textContent =
    data.homey?.name ||
    "Homey";

  renderStatus(data);

  renderWarnings(data);

  renderClimate(data);

  renderWeather(data);

  renderClimateTrend(data);

  renderWeatherChart(data);

  renderRain(data);

  renderHome(data);

  renderEnergy(data);

  renderEnergyCosts(data);

  renderAttention(data);

  renderHeating(data);

  renderCar(data);

  renderAirzone(data);

  renderLighting(data);

  renderBrain(data);

  el(
    "lastUpdated"
  ).textContent =
    "Bijgewerkt " +
    new Date(
      data.generatedAt
    ).toLocaleTimeString(
      "nl-NL",
      {
        hour:
          "2-digit",

        minute:
          "2-digit",

        second:
          "2-digit"
      }
    ) +
    " · " +
    (
      data.source ||
      "live"
    );
}


async function refreshDashboard() {

  try {

    var response =
      await fetch(
        "/api/dashboard",
        {
          cache:
            "no-store"
        }
      );

    var data =
      await response.json();

    if (!response.ok) {

      throw new Error(
        data.error ||
        "HTTP " +
        response.status
      );
    }

    if (!data.success) {

      throw new Error(
        data.error ||
        "Dashboard API error"
      );
    }

    renderDashboard(data);

    el(
      "connection"
    ).className =
      "connection";

    el(
      "connectionText"
    ).textContent =
      data.stale
        ? "Cache"
        : "Online";

    el(
      "loader"
    ).classList.add(
      "hidden"
    );

  } catch (error) {

    console.error(error);

    el(
      "connection"
    ).className =
      "connection error";

    el(
      "connectionText"
    ).textContent =
      "Offline";

    el(
      "loader"
    ).classList.add(
      "hidden"
    );
  }
}


function setQuickActionBusy(buttonId, stateId, busy, busyText) {
  var button = el(buttonId);
  var state = el(stateId);
  if (button) button.disabled = busy;
  if (busy && state) state.textContent = busyText || "Bezig";
}

async function runSimpleAction(options) {
  setQuickActionBusy(options.buttonId, options.stateId, true, "Bezig");
  try {
    var result = await postQuickAction(options.path, options.body || {});
    showActionMessage(options.success(result), false);
    if (typeof options.apply === "function") options.apply(result);
    setTimeout(refreshDashboard, options.refreshDelayMs || 1800);
  } catch (error) {
    showActionMessage(error.message, true);
    renderQuickActions(latestData || {});
  } finally {
    setQuickActionBusy(options.buttonId, options.stateId, false);
  }
}

el("cookingAction").addEventListener("click", function() {
  var nextValue = !(latestData?.house?.cooking === true);
  runSimpleAction({
    buttonId: "cookingAction",
    stateId: "cookingState",
    path: "/api/action/cooking",
    body: { value: nextValue },
    refreshDelayMs: 1600,
    success: function(result) { return result.value ? "Koken ingeschakeld." : "Koken uitgeschakeld."; },
    apply: function(result) {
      if (latestData?.house) latestData.house.cooking = result.value;
      renderQuickActions(latestData);
    }
  });
});

el("killswitchAction").addEventListener("click", function() {
  var nextValue = !(latestData?.house?.killswitch === true);
  runSimpleAction({
    buttonId: "killswitchAction",
    stateId: "killswitchState",
    path: "/api/action/killswitch",
    body: { value: nextValue },
    success: function(result) { return "Killswitch " + (result.value ? "aangezet" : "uitgezet") + "."; },
    apply: function(result) { if (latestData?.house) latestData.house.killswitch = result.value; renderQuickActions(latestData); }
  });
});

el("sleepAction").addEventListener("click", function() {
  var nextValue = !(latestData?.house?.sleeping === true);
  runSimpleAction({
    buttonId: "sleepAction",
    stateId: "sleepState",
    path: "/api/action/sleep",
    body: { value: nextValue },
    refreshDelayMs: 1600,
    success: function(result) { return result.value ? "Nachtmodus ingeschakeld." : "Nachtmodus uitgeschakeld."; },
    apply: function(result) {
      if (latestData?.house) latestData.house.sleeping = result.value;
      renderQuickActions(latestData);
    }
  });
});

el("vacationAction").addEventListener("click", function() {
  var nextValue = !(latestData?.house?.vacation === true);
  var question = nextValue ? "Vakantiemodus inschakelen?" : "Vakantiemodus uitschakelen?";
  if (!window.confirm(question)) return;
  runSimpleAction({
    buttonId: "vacationAction",
    stateId: "vacationState",
    path: "/api/action/vacation",
    body: { value: nextValue },
    refreshDelayMs: 1600,
    success: function(result) { return result.value ? "Vakantiemodus ingeschakeld." : "Vakantiemodus uitgeschakeld."; },
    apply: function(result) {
      if (latestData?.house) latestData.house.vacation = result.value;
      renderQuickActions(latestData);
    }
  });
});

el("radioAction").addEventListener("click", function() {
  var nextValue = !(latestData?.media?.radio?.on === true);
  runSimpleAction({
    buttonId: "radioAction",
    stateId: "radioState",
    path: "/api/action/radio",
    body: { value: nextValue },
    success: function(result) { return "Radio " + (result.value ? "aangezet" : "uitgezet") + "."; },
    apply: function(result) { if (latestData?.media?.radio) latestData.media.radio.on = result.value; renderQuickActions(latestData); }
  });
});

el("allOffAction").addEventListener("click", function() {
  runSimpleAction({
    buttonId: "allOffAction",
    stateId: "allOffState",
    path: "/api/action/all-off",
    refreshDelayMs: 1800,
    success: function(result) {
      return "Alles-uit commando verzonden via " + result.flow.name + ".";
    }
  });
});

el("autoResumeAction").addEventListener("click", function() {
  runSimpleAction({
    buttonId: "autoResumeAction",
    stateId: "autoResumeState",
    path: "/api/action/auto-resume",
    success: function() { return "Automatische besturing hervat."; }
  });
});

el("comfortBoostAction").addEventListener("click", function() {
  var nextValue = !(latestData?.house?.comfortBoost === true);
  runSimpleAction({
    buttonId: "comfortBoostAction",
    stateId: "comfortBoostState",
    path: "/api/action/comfort-boost",
    body: { value: nextValue },
    refreshDelayMs: 1600,
    success: function(result) {
      return result.value
        ? "Comfort boost ingeschakeld: +0,5 °C."
        : "Comfort boost uitgeschakeld.";
    },
    apply: function(result) {
      if (latestData?.house) latestData.house.comfortBoost = result.value;
      renderQuickActions(latestData || { house: { comfortBoost: result.value } });
    }
  });
});

var actionsMenuButton = el("actionsMenuButton");
var quickActionsMenu = el("quickActions");
if (actionsMenuButton && quickActionsMenu) {
  actionsMenuButton.addEventListener("click", function(event) {
    event.stopPropagation();
    var open = quickActionsMenu.classList.toggle("menu-open");
    actionsMenuButton.setAttribute("aria-expanded", open ? "true" : "false");
    actionsMenuButton.textContent = open ? "×" : "☰";
  });

  document.addEventListener("click", function(event) {
    if (!quickActionsMenu.classList.contains("menu-open")) return;
    if (quickActionsMenu.contains(event.target) || actionsMenuButton.contains(event.target)) return;
    quickActionsMenu.classList.remove("menu-open");
    actionsMenuButton.setAttribute("aria-expanded", "false");
    actionsMenuButton.textContent = "☰";
  });

  document.addEventListener("keydown", function(event) {
    if (event.key !== "Escape" || !quickActionsMenu.classList.contains("menu-open")) return;
    quickActionsMenu.classList.remove("menu-open");
    actionsMenuButton.setAttribute("aria-expanded", "false");
    actionsMenuButton.textContent = "☰";
  });
}

updateClock();

setInterval(
  updateClock,
  1000
);

el("smartChargeButton").addEventListener("click", function() {
  var planned = el("smartChargeButton").dataset.planned === "1";
  if (!planned && !window.confirm("De laadpaal pauzeren en in het goedkoopste venster laten laden?")) return;
  el("smartChargeButton").disabled = true;
  postQuickAction("/api/action/smart-charge", { enable: !planned })
    .then(function(result) {
      showActionMessage(result.enabled ? "Laden gepland." : "Laadplan geannuleerd.", false);
      setTimeout(refreshDashboard, 1200);
    })
    .catch(function(error) {
      showActionMessage(error.message, true);
      el("smartChargeButton").disabled = false;
    });
});

var resizeTimer = null;
window.addEventListener("resize", function() {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(function() {
    if (!latestData) return;
    renderClimateTrend(latestData);
    renderWeatherChart(latestData);
    renderEnergyCosts(latestData);
  }, 150);
});

refreshDashboard();

setInterval(
  refreshDashboard,
  REFRESH_MS
);

</script>

</body>
</html>`;


// ============================================================
// 18. PAGE AND ROOT HANDLERS
// ============================================================

function handleDashboardPage() {

  return htmlResponse(
    DASHBOARD_HTML
  );
}


async function handleRoot(env) {

  const tokens =
    await loadOAuthTokens(env);

  return redirectResponse(
    tokens?.access_token
      ? "/dashboard"
      : "/auth/login"
  );
}


// 302 (geen 301): de bestemming hangt af van de inlogstatus,
// dus browsers mogen hem niet onthouden.
function redirectResponse(location, extraHeaders = {}) {

  return new Response(
    null,
    {
      status: 302,
      headers: {
        Location: location,
        "Cache-Control": "no-store",
        ...extraHeaders
      }
    }
  );
}


async function handleHome(env) {

  const tokens =
    await loadOAuthTokens(env);

  const session =
    await loadHomeySession(env);

  return textResponse(
    `Homey Control Center

OAuth connected:
${tokens?.access_token ? "YES" : "NO"}

Homey session cached:
${session?.sessionToken ? "YES" : "NO"}

Dashboard:
/dashboard

API:
/api/dashboard
/api/devices
/api/zones
/api/logic
/api/homeys
/api/session
/api/car
/api/car/debug  (?sample=1 voor een meting nu)

Authentication:
/auth/login
/auth/status
/auth/logout

Cache:
/cache/clear`
  );
}


// ============================================================
// 18B. AFBEELDINGEN (achtergrond en auto)
// Bronbestanden: dashboard/assets/. Na wijzigen: node tools/embed-assets.js
// ============================================================

// ASSETS:BEGIN (gegenereerd door tools/embed-assets.js, niet met de hand aanpassen)
const EMBEDDED_ASSETS = {
  "house-bg.webp": {
    type: "image/webp",
    data: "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"
  },
  "id7.webp": {
    type: "image/webp",
    data: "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"
  }
};
// ASSETS:END

// Versie in de URL: na een nieuwe foto ophogen, dan laadt de browser hem opnieuw.
const ASSET_VERSION =
  "v1";

function handleAsset(pathname) {

  const name =
    pathname.replace("/assets/" + ASSET_VERSION + "/", "");

  const asset =
    Object.prototype.hasOwnProperty.call(EMBEDDED_ASSETS, name)
      ? EMBEDDED_ASSETS[name]
      : null;

  if (!asset) {
    return textResponse("Not Found", 404);
  }

  const binary =
    atob(asset.data);

  const bytes =
    new Uint8Array(binary.length);

  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }

  return new Response(
    bytes,
    {
      headers: {
        "Content-Type":
          asset.type,

        "Cache-Control":
          "private, max-age=31536000, immutable",

        "X-Content-Type-Options":
          "nosniff"
      }
    }
  );
}


// ============================================================
// 19. MAIN WORKER
// ============================================================

export default {

  // Cron Trigger (wrangler.jsonc of Cloudflare -> Settings -> Triggers):
  // legt elke 15 minuten de stand van auto en laadpaal vast.
  async scheduled(
    event,
    env,
    ctx
  ) {

    if (getConfigurationError(env)) {
      return;
    }

    ctx.waitUntil(
      Promise.all([
        runCarTracker(env).catch(
          error => console.error("Car tracker failed:", error.message)
        ),
        runEnergyJobs(env).catch(
          error => console.error("Energy jobs failed:", error.message)
        )
      ])
    );
  },

  async fetch(
    request,
    env,
    ctx
  ) {

    const url =
      new URL(
        request.url
      );

    const configurationError =
      getConfigurationError(
        env
      );

    if (configurationError) {

      return textResponse(
        configurationError,
        500
      );
    }

    if (
      request.method === "POST" &&
      url.pathname === "/api/action/cooking"
    ) {
      return await handleCookingAction(env, request);
    }

    if (
      request.method === "POST" &&
      url.pathname === "/api/action/killswitch"
    ) {
      return await handleKillswitchAction(env, request);
    }


    if (request.method === "POST" && url.pathname === "/api/action/sleep") {
      return await handleSleepAction(env, request);
    }

    if (request.method === "POST" && url.pathname === "/api/action/vacation") {
      return await handleVacationAction(env, request);
    }

    if (request.method === "POST" && url.pathname === "/api/action/radio") {
      return await handleRadioAction(env, request);
    }

    if (request.method === "POST" && url.pathname === "/api/action/all-off") {
      return await handleAllOffAction(env);
    }

    if (request.method === "POST" && url.pathname === "/api/action/auto-resume") {
      return await handleAutoResumeAction(env);
    }

    if (request.method === "POST" && url.pathname === "/api/action/smart-charge") {
      return await handleSmartChargeAction(env, request);
    }

    if (request.method === "POST" && url.pathname === "/api/action/comfort-boost") {
      return await handleComfortBoostAction(env, request);
    }

    if (
      request.method !== "GET"
    ) {

      return textResponse(
        "Method Not Allowed",
        405,
        {
          Allow:
            "GET, POST"
        }
      );
    }

    if (
      url.pathname.startsWith("/assets/")
    ) {

      return handleAsset(
        url.pathname
      );
    }

    // Hoofdadres: ingelogd bij Homey -> direct naar het dashboard,
    // anders eerst inloggen. Cloudflare Access staat hiervoor.
    if (
      url.pathname === "/"
    ) {

      return await handleRoot(
        env
      );
    }

    // Het oude overzicht (OAuth-status en endpoints).
    if (
      url.pathname === "/status"
    ) {

      return await handleHome(
        env
      );
    }

    if (
      url.pathname === "/dashboard" ||
      url.pathname === "/dashboard/"
    ) {

      return handleDashboardPage();
    }

    if (
      url.pathname === "/auth/login"
    ) {

      // Via het oude workers.dev-adres: eerst naar het vaste adres,
      // anders staat de state-cookie op het verkeerde domein.
      if (url.origin !== PUBLIC_ORIGIN) {
        return Response.redirect(
          PUBLIC_ORIGIN + "/auth/login",
          302
        );
      }

      return handleLogin(
        env
      );
    }

    if (
      url.pathname === "/auth/callback"
    ) {

      return await handleCallback(
        request,
        env,
        url
      );
    }

    if (
      url.pathname === "/auth/status"
    ) {

      return await handleAuthStatus(
        env
      );
    }

    if (
      url.pathname === "/auth/logout"
    ) {

      return await handleLogout(
        env
      );
    }

    if (
      url.pathname === "/cache/clear"
    ) {

      return await handleClearCache(
        env
      );
    }

    if (
      url.pathname === "/api/homeys"
    ) {

      return await handleHomeys(
        env
      );
    }

    if (
      url.pathname === "/api/session"
    ) {

      return await handleSession(
        env
      );
    }

    if (
      url.pathname === "/api/devices"
    ) {

      return await handleDevices(
        env
      );
    }

    if (
      url.pathname === "/api/zones"
    ) {

      return await handleZones(
        env
      );
    }

    if (
      url.pathname === "/api/logic"
    ) {

      return await handleLogic(
        env
      );
    }

    if (
      url.pathname === "/api/car"
    ) {

      return await handleCar(
        env
      );
    }

    if (
      url.pathname === "/api/energy/debug"
    ) {

      return await handleEnergyDebug(
        env
      );
    }

    if (
      url.pathname === "/api/car/backfill"
    ) {

      return await handleCarBackfill(
        env,
        url
      );
    }

    if (
      url.pathname === "/api/car/debug"
    ) {

      return await handleCarDebug(
        env,
        url
      );
    }

    if (
      url.pathname === "/api/dashboard"
    ) {

      return await handleDashboard(
        env,
        url.searchParams.get(
          "refresh"
        ) === "1",
        ctx
      );
    }

    return jsonResponse(
      {
        success:
          false,

        error:
          "Not Found",

        path:
          url.pathname,

        availableEndpoints: [
          "/",
          "/dashboard",
          "/auth/login",
          "/auth/status",
          "/auth/logout",
          "/cache/clear",
          "/api/homeys",
          "/api/session",
          "/api/devices",
          "/api/zones",
          "/api/logic",
          "/api/car",
          "/api/car/debug",
          "/api/dashboard"
        ]
      },
      404
    );
  }
};