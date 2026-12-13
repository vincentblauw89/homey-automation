// ============================================================
// HOMEY CONTROL CENTER
// Cloudflare Worker with Airzone integration - Dashboard V2.17
// Adres: https://home.vincentblauw.nl/dashboard
// Cron Trigger: */15 * * * * (auto-verbruik)
//
// Required Cloudflare bindings:
// - HOMEY_CLIENT_ID
// - HOMEY_CLIENT_SECRET
// - HOMEY_KV
//
// Routes:
// - /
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
  "open_meteo_hoorn_1625rc_v1";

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

  modelDays:
    120,

  keepDays:
    400,

  keepSessions:
    60,

  // Laadsessie is klaar als de Peblar-meter zo lang niet meer oploopt.
  sessionIdleMs:
    30 * 60 * 1000,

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
    }

    if (
      tracker.active &&
      cur.t - tracker.active.lastIncrease >= CAR.sessionIdleMs
    ) {
      closeCarSession(tracker, cur);
    }

    // ---- Laden onderweg: accu% stijgt, Peblar staat stil ----

    const awayRise =
      dSoc !== null &&
      dSoc >= CAR.awayMinSocStep &&
      homeKwh < CAR.meterStepKwh &&
      !cur.chargerCharging &&
      !tracker.active;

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

  return {
    ready: true,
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
    model.intercept + model.slope * t;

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

  const tracker =
    applyCarSample(await loadCarTracker(env), sample);

  await saveCarTracker(env, tracker);

  return { stored: true, samples: tracker.samples, sample };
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
// 14. DASHBOARD DATA
// ============================================================

async function buildDashboardData(env) {

  const [
    deviceResult,
    zoneResult,
    logicResult,
    openMeteoWeather,
    carTracker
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

      loadCarTracker(env)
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

    energy: {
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

    return textResponse(
      `SUCCESS

Homey OAuth connected.

Tokens stored in HOMEY_KV:
YES

Open:
/dashboard`,
      200,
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
  id="statusStrip"
  class="status-strip"
></section>

<section
  id="warnings"
  class="warnings"
  hidden
></section>

<section class="dashboard-columns">
  <div class="dashboard-column dashboard-left">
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
  </div>

  <div class="dashboard-column dashboard-center">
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
      </div>
      <div class="weather-forecast">
        <div class="weather-section-title">Komende uren</div>
        <div id="weatherHours" class="weather-hours"></div>
        <div class="weather-section-title">5 dagen</div>
        <div id="weatherDays" class="weather-days"></div>
      </div>
    </div>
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
  </div>

  <div class="dashboard-column dashboard-right">
<article class="card energy-card">

    <div class="card-header">

      <div>
        <div class="eyebrow">
          Energie
        </div>

        <h2 class="card-title">
          Live verbruik
        </h2>
      </div>

      <div class="badge">
        P1
      </div>

    </div>

    <div>

      <span
        id="energyNow"
        class="energy-number"
      >
        --
      </span>

      <span class="energy-unit">
        kW
      </span>

    </div>

    <div class="energy-caption">
      actueel vermogen
    </div>

    <div class="metrics">

      <div class="metric">
        <div class="metric-label">
          Vandaag
        </div>

        <div
          id="energyToday"
          class="metric-value"
        >
          --
        </div>
      </div>

      <div class="metric">
        <div class="metric-label">
          Gas
        </div>

        <div
          id="gasToday"
          class="metric-value"
        >
          --
        </div>
      </div>

    </div>

    <div
      id="phases"
      class="phase-list"
    ></div>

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
  </div>
</section>

<footer>

  <div id="lastUpdated">
    Nog niet bijgewerkt
  </div>

  <div>
    Homey Control Center V2.17 · refresh 30 sec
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

  if (model.ready) {
    var a = model.intercept, b = model.slope;
    svg += '<line x1="' + x(xMin) + '" y1="' + y(a + b * xMin) + '" x2="' + x(xMax) + '" y2="' + y(a + b * xMax) +
      '" stroke="#fb923c" stroke-width="2" stroke-linecap="round" opacity=".9"/>';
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
    ? "voorspeld bij " + formatTemperature(prediction.temperature) + " · auto zegt " + formatNumber(live.range, 0) + " km"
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

  el("carModelBadge").textContent = model.ready
    ? (model.n + " dagen · R² " + formatNumber(model.r2, 2))
    : ((model.n || 0) + "/" + (model.needed || 5) + " dagen");

  el("carModelNote").textContent = model.ready
    ? (model.slope < 0
        ? "Per graad kouder ca. " + formatNumber(-model.slope, 2) + " kWh/100 km meer"
        : "Nog geen duidelijk temperatuureffect") +
      " · bij " + formatTemperature(prediction.temperature) + " verwacht " + formatNumber(prediction.kwhPer100, 1) + " kWh/100 km"
    : "Het model leert van ritdagen met minstens 10 km. Elke stip is één dag.";

  renderCarChart(model);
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

  renderHome(data);

  renderEnergy(data);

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
    if (window.innerWidth > 760) return;
    if (!quickActionsMenu.classList.contains("menu-open")) return;
    if (quickActionsMenu.contains(event.target) || actionsMenuButton.contains(event.target)) return;
    quickActionsMenu.classList.remove("menu-open");
    actionsMenuButton.setAttribute("aria-expanded", "false");
    actionsMenuButton.textContent = "☰";
  });

  window.addEventListener("resize", function() {
    if (window.innerWidth > 760) {
      quickActionsMenu.classList.remove("menu-open");
      actionsMenuButton.setAttribute("aria-expanded", "false");
      actionsMenuButton.textContent = "☰";
    }
  });
}

updateClock();

setInterval(
  updateClock,
  1000
);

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
      runCarTracker(env).catch(
        error => console.error("Car tracker failed:", error.message)
      )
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
      url.pathname === "/"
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