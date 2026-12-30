const API_BASE = "http://localhost:5000/api";

const cityInput = document.getElementById("cityInput");
const searchBtn = document.getElementById("searchBtn");
const locBtn = document.getElementById("locBtn");
const unitCBtn = document.getElementById("unitC");
const unitFBtn = document.getElementById("unitF");
const weatherBox = document.getElementById("weather");
const errorBox = document.getElementById("error");
const loadingBox = document.getElementById("loading");
const recentContainer = document.getElementById("recentContainer");
const recentChips = document.getElementById("recentChips");
const favContainer = document.getElementById("favContainer");
const favChips = document.getElementById("favChips");
const favBtn = document.getElementById("favBtn");
const favLabelTag = document.getElementById("favLabelTag");
const forecastEl = document.getElementById("forecast");
const toastEl = document.getElementById("toast");
const statusBadge = document.getElementById("statusBadge");
const statusText = document.getElementById("statusText");
const alertBanner = document.getElementById("alertBanner");
const cacheMeta = document.getElementById("cacheMeta");

let currentUnit = "C";
let lastWeatherPayload = null;
let lastCityName = "";
let favoritesList = [];
let alertsList = [];
let toastTimer = null;
let isFetchingWeather = false;

function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove("show"), 2200);
}

function setBackendStatus(online) {
  statusBadge.classList.toggle("online", online);
  statusBadge.classList.toggle("offline", !online);
  statusText.textContent = online ? "Backend: Connected" : "Offline (Local)";
}

function getWeatherDetails(code, isDay = 1) {
  const s = isDay ? "d" : "n";
  if (code === 0) return { desc: "Clear sky", icon: `01${s}`, theme: "theme-clear" };
  if (code <= 3) return { desc: "Partly cloudy", icon: `02${s}`, theme: "theme-cloudy" };
  if (code <= 48) return { desc: "Foggy", icon: `50${s}`, theme: "theme-cloudy" };
  if (code <= 57) return { desc: "Drizzle", icon: `09${s}`, theme: "theme-rain" };
  if (code <= 67) return { desc: "Rain", icon: `10${s}`, theme: "theme-rain" };
  if (code <= 77) return { desc: "Snow", icon: `13${s}`, theme: "theme-snow" };
  if (code <= 82) return { desc: "Rain showers", icon: `09${s}`, theme: "theme-rain" };
  if (code <= 86) return { desc: "Snow showers", icon: `13${s}`, theme: "theme-snow" };
  if (code >= 95) return { desc: "Thunderstorm", icon: `11${s}`, theme: "theme-storm" };
  return { desc: "Cloudy", icon: `03${s}`, theme: "theme-cloudy" };
}

function formatTemp(c) {
  return currentUnit === "F" ? `${Math.round((c * 9) / 5 + 32)}°F` : `${Math.round(c)}°C`;
}
function formatTempShort(c) {
  return currentUnit === "F" ? `${Math.round((c * 9) / 5 + 32)}°` : `${Math.round(c)}°`;
}
function formatWind(kmh) {
  return currentUnit === "F" ? `${Math.round(kmh * 0.621371)} mph` : `${Math.round(kmh)} km/h`;
}

function showError(message) {
  errorBox.textContent = message;
  errorBox.style.display = "block";
  weatherBox.style.display = "none";
}

// --- Tabs ---
document.querySelectorAll(".tab-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
    document.querySelectorAll(".tab-panel").forEach((p) => p.classList.remove("active"));
    btn.classList.add("active");
    document.getElementById(btn.dataset.tab).classList.add("active");

    if (btn.dataset.tab === "alertsTab") loadAlerts();
    if (btn.dataset.tab === "statsTab") loadStats();
  });
});

// --- Preferences ---
async function loadPreferences() {
  try {
    const res = await fetch(`${API_BASE}/preferences`);
    if (!res.ok) throw new Error();
    const pref = await res.json();
    setBackendStatus(true);
    if (pref.unit === "F" || pref.unit === "C") {
      currentUnit = pref.unit;
      unitCBtn.classList.toggle("active", currentUnit === "C");
      unitFBtn.classList.toggle("active", currentUnit === "F");
    }
    return pref;
  } catch (_) {
    setBackendStatus(false);
    return { unit: "C", defaultCity: "Delhi" };
  }
}

async function savePreferences(patch) {
  try {
    const res = await fetch(`${API_BASE}/preferences`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch)
    });
    if (res.ok) setBackendStatus(true);
  } catch (_) {
    setBackendStatus(false);
  }
}

// --- History ---
function saveRecentLocal(city) {
  let recent = JSON.parse(localStorage.getItem("recentCities") || "[]");
  recent = [city, ...recent.filter((c) => c.toLowerCase() !== city.toLowerCase())].slice(0, 5);
  localStorage.setItem("recentCities", JSON.stringify(recent));
  renderRecentCities(recent);
}

async function saveSearchToBackend(city) {
  saveRecentLocal(city);
  try {
    const res = await fetch(`${API_BASE}/history`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ city })
    });
    if (res.ok) setBackendStatus(true);
  } catch (_) {
    setBackendStatus(false);
  }
}

async function loadHistoryFromBackend() {
  try {
    const res = await fetch(`${API_BASE}/history`);
    if (!res.ok) throw new Error();
    const data = await res.json();
    setBackendStatus(true);
    const cities = (data.history || []).map((h) => h.city).slice(0, 5);
    renderRecentCities(cities);
    return data.lastSearchedCity || null;
  } catch (_) {
    setBackendStatus(false);
    const localRecent = JSON.parse(localStorage.getItem("recentCities") || "[]");
    renderRecentCities(localRecent);
    return localRecent[0] || null;
  }
}

function renderRecentCities(cities) {
  if (!cities || !cities.length) {
    recentContainer.style.display = "none";
    return;
  }
  recentContainer.style.display = "flex";
  recentChips.innerHTML = "";
  cities.forEach((city) => {
    const btn = document.createElement("button");
    btn.className = "chip";
    btn.textContent = city;
    btn.addEventListener("click", () => {
      cityInput.value = city;
      checkWeatherByCity(city, true);
    });
    recentChips.appendChild(btn);
  });
}

// --- Favorites (with optional label/alias) ---
async function loadFavorites() {
  try {
    const res = await fetch(`${API_BASE}/favorites`);
    if (!res.ok) throw new Error();
    favoritesList = await res.json();
    setBackendStatus(true);
    renderFavorites();
    updateFavButtonState();
  } catch (_) {
    setBackendStatus(false);
    favContainer.style.display = "none";
  }
}

function updateFavButtonState() {
  const match = favoritesList.find(
    (f) => f.city.toLowerCase() === lastCityName.toLowerCase()
  );
  favBtn.textContent = match ? "★ Favorited" : "☆ Favorite";
  favBtn.classList.toggle("active", Boolean(match));
  if (match && match.label) {
    favLabelTag.textContent = match.label;
    favLabelTag.style.display = "inline-block";
  } else {
    favLabelTag.style.display = "none";
  }
}

function renderFavorites() {
  if (!favoritesList.length) {
    favContainer.style.display = "none";
    return;
  }
  favContainer.style.display = "flex";
  favChips.innerHTML = "";

  favoritesList.forEach((fav) => {
    const wrap = document.createElement("div");
    wrap.className = "chip-wrap";

    const btn = document.createElement("button");
    btn.className = "chip";
    btn.style.background = "transparent";
    btn.style.border = "none";
    btn.style.padding = "2px 4px";
    btn.textContent = fav.label ? `★ ${fav.city} (${fav.label})` : `★ ${fav.city}`;
    btn.addEventListener("click", () => {
      cityInput.value = fav.city;
      checkWeatherByCity(fav.city, true);
    });

    const delBtn = document.createElement("button");
    delBtn.className = "chip-remove";
    delBtn.textContent = "×";
    delBtn.title = "Remove favorite";
    delBtn.addEventListener("click", async (e) => {
      e.stopPropagation();
      try {
        await fetch(`${API_BASE}/favorites/${fav._id}`, { method: "DELETE" });
        await loadFavorites();
        showToast(`Removed ${fav.city}`);
      } catch (_) {
        showToast("Backend offline");
      }
    });

    wrap.append(btn, delBtn);
    favChips.appendChild(wrap);
  });
}

favBtn.addEventListener("click", async () => {
  if (!lastCityName) return;
  const existing = favoritesList.find(
    (f) => f.city.toLowerCase() === lastCityName.toLowerCase()
  );

  try {
    if (existing) {
      await fetch(`${API_BASE}/favorites/${existing._id}`, { method: "DELETE" });
      showToast(`Removed ${lastCityName}`);
    } else {
      const label = (prompt(`Optional label for ${lastCityName} (e.g., Home, College):`, "") || "").trim();
      await fetch(`${API_BASE}/favorites`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ city: lastCityName, label })
      });
      showToast(`Saved ${lastCityName} to favorites`);
    }
    await loadFavorites();
  } catch (_) {
    showToast("Backend offline — start server first");
  }
});

// --- Alerts ---
async function loadAlerts() {
  try {
    const res = await fetch(`${API_BASE}/alerts`);
    if (!res.ok) throw new Error();
    alertsList = await res.json();
    renderAlertsList();
    evaluateAlertsForCurrentCity();
  } catch (_) {
    alertsList = [];
  }
}

function renderAlertsList() {
  const container = document.getElementById("alertsList");
  if (!alertsList.length) {
    container.innerHTML = `<div class="list-row"><span>No alert rules configured yet.</span></div>`;
    return;
  }
  container.innerHTML = "";
  alertsList.forEach((rule) => {
    const metricLabel =
      rule.metric === "temp_gt" ? "Temp >" :
      rule.metric === "wind_gt" ? "Wind >" : "Humidity >";
    const unit = rule.metric === "temp_gt" ? "°C" : rule.metric === "wind_gt" ? " km/h" : "%";

    const row = document.createElement("div");
    row.className = "list-row";
    row.innerHTML = `<span><strong>${rule.city}</strong> — ${metricLabel} ${rule.threshold}${unit}</span>`;

    const del = document.createElement("button");
    del.className = "danger-sm";
    del.textContent = "Delete";
    del.addEventListener("click", async () => {
      await fetch(`${API_BASE}/alerts/${rule.id}`, { method: "DELETE" });
      await loadAlerts();
      showToast("Alert deleted");
    });

    row.appendChild(del);
    container.appendChild(row);
  });
}

function evaluateAlertsForCurrentCity() {
  if (!lastWeatherPayload || !lastCityName) {
    alertBanner.style.display = "none";
    return;
  }
  const c = lastWeatherPayload.current;
  const cityLower = lastCityName.toLowerCase();
  const triggered = alertsList.filter((r) => {
    const matchesCity = cityLower.includes(r.city.toLowerCase()) || r.city.toLowerCase().includes(cityLower.split(",")[0]);
    if (!matchesCity) return false;
    if (r.metric === "temp_gt") return c.temperature_2m > r.threshold;
    if (r.metric === "wind_gt") return c.wind_speed_10m > r.threshold;
    if (r.metric === "humidity_gt") return c.relative_humidity_2m > r.threshold;
    return false;
  });

  if (!triggered.length) {
    alertBanner.style.display = "none";
    return;
  }
  alertBanner.style.display = "block";
  alertBanner.textContent =
    "⚠ Active Alert: " +
    triggered.map((r) => `${r.city} exceeded ${r.threshold}`).join(" • ");
}

document.getElementById("alertForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const city = document.getElementById("alertCity").value.trim();
  const metric = document.getElementById("alertMetric").value;
  const threshold = Number(document.getElementById("alertValue").value);
  if (!city || Number.isNaN(threshold)) return;

  try {
    const res = await fetch(`${API_BASE}/alerts`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ city, metric, threshold })
    });
    if (!res.ok) throw new Error();
    e.target.reset();
    await loadAlerts();
    showToast("Alert rule saved");
  } catch (_) {
    showToast("Could not save alert");
  }
});

// --- Stats ---
async function loadStats() {
  const summaryEl = document.getElementById("statsSummary");
  const listEl = document.getElementById("topCitiesList");
  try {
    const res = await fetch(`${API_BASE}/stats`);
    if (!res.ok) throw new Error();
    const s = await res.json();
    summaryEl.innerHTML = `
      <div class="detail-box"><p class="label">Total Searches</p><p class="value">${s.totalSearches}</p></div>
      <div class="detail-box"><p class="label">Favorites</p><p class="value">${s.favoritesCount}</p></div>
      <div class="detail-box"><p class="label">Cache Entries</p><p class="value">${s.cacheEntries}</p></div>
    `;
    if (!s.topCities.length) {
      listEl.innerHTML = `<div class="list-row"><span>No search stats yet.</span></div>`;
      return;
    }
    listEl.innerHTML = s.topCities
      .map((item, idx) => `<div class="list-row"><span>#${idx + 1} ${item.city}</span><strong>${item.count} searches</strong></div>`)
      .join("");
  } catch (_) {
    summaryEl.innerHTML = `<div class="detail-box"><p class="label">Stats</p><p class="value">Offline</p></div>`;
    listEl.innerHTML = "";
  }
}

// --- Compare ---
document.getElementById("compareBtn").addEventListener("click", async () => {
  const a = document.getElementById("compareCityA").value.trim();
  const b = document.getElementById("compareCityB").value.trim();
  const out = document.getElementById("compareResult");
  if (!a || !b) return;

  out.innerHTML = `<div class="compare-card">Loading comparison...</div>`;
  try {
    const [ra, rb] = await Promise.all([
      fetch(`${API_BASE}/weather?city=${encodeURIComponent(a)}`).then((r) => r.json()),
      fetch(`${API_BASE}/weather?city=${encodeURIComponent(b)}`).then((r) => r.json())
    ]);
    if (ra.error || rb.error) {
      out.innerHTML = `<div class="compare-card">Could not find one or both cities.</div>`;
      return;
    }
    out.innerHTML = [ra, rb]
      .map((p) => {
        const c = p.weather.current;
        return `
          <div class="compare-card">
            <strong>${p.city}</strong><br/>
            Temp: ${formatTemp(c.temperature_2m)}<br/>
            Feels: ${formatTemp(c.apparent_temperature)}<br/>
            Humidity: ${c.relative_humidity_2m}%<br/>
            Wind: ${formatWind(c.wind_speed_10m)}
          </div>
        `;
      })
      .join("");
  } catch (_) {
    out.innerHTML = `<div class="compare-card">Backend offline — start server for compare.</div>`;
  }
});

// --- Weather Render & Fetch (Backend Cache Proxy + Direct Fallback) ---
function renderWeather(payload, cityName) {
  const data = payload.weather;
  const current = data.current;
  const daily = data.daily;
  const details = getWeatherDetails(current.weather_code, current.is_day ?? 1);

  if (document.body.className !== details.theme) document.body.className = details.theme;

  document.getElementById("city").textContent = cityName;
  document.getElementById("temp").textContent = formatTemp(current.temperature_2m);
  document.getElementById("description").textContent = details.desc;
  document.getElementById("humidity").textContent = `${current.relative_humidity_2m}%`;
  document.getElementById("wind").textContent = formatWind(current.wind_speed_10m);
  document.getElementById("feelsLike").textContent = formatTemp(current.apparent_temperature);
  document.getElementById("pressure").textContent = `${Math.round(current.surface_pressure)} hPa`;
  document.getElementById("weatherIcon").src = `https://openweathermap.org/img/wn/${details.icon}@2x.png`;

  cacheMeta.textContent = payload.cached
    ? "Source: Backend Cache (fast)"
    : payload.source === "backend-proxy"
      ? "Source: Backend Proxy (Open-Meteo)"
      : "Source: Direct Browser Fetch";

  updateFavButtonState();
  evaluateAlertsForCurrentCity();

  forecastEl.innerHTML = "";
  for (let i = 1; i <= 5; i++) {
    if (!daily.time[i]) break;
    const date = new Date(daily.time[i] + "T00:00:00");
    const dayName = date.toLocaleDateString("en-US", { weekday: "short" });
    const dayDetails = getWeatherDetails(daily.weather_code[i], 1);
    const item = document.createElement("div");
    item.className = "forecast-item";
    item.innerHTML = `
      <span class="forecast-day">${dayName}</span>
      <img src="https://openweathermap.org/img/wn/${dayDetails.icon}.png" alt="${dayDetails.desc}" />
      <span class="forecast-temps">${formatTempShort(daily.temperature_2m_max[i])} <span class="forecast-low">${formatTempShort(daily.temperature_2m_min[i])}</span></span>
    `;
    forecastEl.appendChild(item);
  }

  weatherBox.style.display = "block";
  errorBox.style.display = "none";
}

async function fetchDirectOpenMeteo(query, countryCode) {
  const geoUrl =
    `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(query)}&count=5&language=en&format=json` +
    (countryCode ? `&countryCode=${encodeURIComponent(countryCode)}` : "");
  let geoRes = await fetch(geoUrl);
  let geoData = await geoRes.json();
  if (!geoData.results?.length && countryCode) {
    geoRes = await fetch(
      `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(query)}&count=5&language=en&format=json`
    );
    geoData = await geoRes.json();
  }
  if (!geoData.results?.length) return null;
  const g = geoData.results[0];
  const wRes = await fetch(
    `https://api.open-meteo.com/v1/forecast?latitude=${g.latitude}&longitude=${g.longitude}` +
    `&current=temperature_2m,relative_humidity_2m,apparent_temperature,surface_pressure,wind_speed_10m,weather_code,is_day` +
    `&daily=weather_code,temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=6`
  );
  return {
    city: g.country_code ? `${g.name}, ${g.country_code}` : g.name,
    cached: false,
    source: "direct-browser",
    weather: await wRes.json()
  };
}

async function checkWeatherByCity(city, shouldSave = true) {
  const raw = (city || "").trim();
  const parts = raw.split(",").map((p) => p.trim()).filter(Boolean);
  const query = parts[0] || "";
  const countryCode = parts[1] && parts[1].length === 2 ? parts[1].toUpperCase() : "";
  if (!query || isFetchingWeather) return;

  isFetchingWeather = true;
  loadingBox.style.display = "block";
  errorBox.style.display = "none";

  try {
    let payload;
    try {
      const url =
        `${API_BASE}/weather?city=${encodeURIComponent(query)}` +
        (countryCode ? `&country=${encodeURIComponent(countryCode)}` : "");
      const res = await fetch(url);
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        if (res.status === 404) {
          showError(errData.error || "Invalid city name. Please try again.");
          return;
        }
        throw new Error("Proxy failed");
      }
      payload = await res.json();
      setBackendStatus(true);
    } catch (_) {
      setBackendStatus(false);
      payload = await fetchDirectOpenMeteo(query, countryCode);
      if (!payload) {
        showError("Invalid city name. Please try again.");
        return;
      }
    }

    lastWeatherPayload = payload;
    lastCityName = payload.city;
    renderWeather(payload, payload.city);
    if (shouldSave) await saveSearchToBackend(payload.city);
  } catch (_) {
    showError("Network error. Please try again.");
  } finally {
    loadingBox.style.display = "none";
    isFetchingWeather = false;
  }
}

searchBtn.addEventListener("click", () => checkWeatherByCity(cityInput.value, true));
cityInput.addEventListener("keypress", (e) => {
  if (e.key === "Enter") checkWeatherByCity(cityInput.value, true);
});

locBtn.addEventListener("click", () => {
  if (!navigator.geolocation || isFetchingWeather) return;
  isFetchingWeather = true;
  loadingBox.style.display = "block";
  errorBox.style.display = "none";

  navigator.geolocation.getCurrentPosition(
    async (pos) => {
      try {
        const { latitude, longitude } = pos.coords;
        const wRes = await fetch(
          `https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}` +
          `&current=temperature_2m,relative_humidity_2m,apparent_temperature,surface_pressure,wind_speed_10m,weather_code,is_day` +
          `&daily=weather_code,temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=6`
        );
        const payload = {
          city: "My Location",
          cached: false,
          source: "geolocation",
          weather: await wRes.json()
        };
        lastWeatherPayload = payload;
        lastCityName = "My Location";
        renderWeather(payload, "My Location");
      } finally {
        loadingBox.style.display = "none";
        isFetchingWeather = false;
      }
    },
    () => {
      loadingBox.style.display = "none";
      isFetchingWeather = false;
      showError("Location permission denied.");
    }
  );
});

async function setUnit(unit) {
  if (currentUnit === unit) return;
  currentUnit = unit;
  unitCBtn.classList.toggle("active", unit === "C");
  unitFBtn.classList.toggle("active", unit === "F");
  if (lastWeatherPayload) renderWeather(lastWeatherPayload, lastCityName);
  await savePreferences({ unit });
}

unitCBtn.addEventListener("click", () => setUnit("C"));
unitFBtn.addEventListener("click", () => setUnit("F"));

(async function init() {
  const pref = await loadPreferences();
  await Promise.all([loadFavorites(), loadAlerts()]);
  const lastCity = await loadHistoryFromBackend();
  await checkWeatherByCity(lastCity || pref.defaultCity || "Delhi", false);
})();
