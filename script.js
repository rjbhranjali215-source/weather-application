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
const forecastEl = document.getElementById("forecast");

let currentUnit = "C";
let lastWeatherData = null;
let lastCityName = "";

// Maps Open-Meteo WMO weather codes to description, day/night icon, and background theme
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

function formatTemp(celsius) {
  if (currentUnit === "F") {
    return `${Math.round((celsius * 9) / 5 + 32)}°F`;
  }
  return `${Math.round(celsius)}°C`;
}

function formatTempShort(celsius) {
  if (currentUnit === "F") {
    return `${Math.round((celsius * 9) / 5 + 32)}°`;
  }
  return `${Math.round(celsius)}°`;
}

function formatWind(kmh) {
  if (currentUnit === "F") {
    return `${Math.round(kmh * 0.621371)} mph`;
  }
  return `${Math.round(kmh)} km/h`;
}

function showError(message) {
  errorBox.textContent = message;
  errorBox.style.display = "block";
  weatherBox.style.display = "none";
}

function saveRecentCity(city) {
  let recent = JSON.parse(localStorage.getItem("recentCities") || "[]");
  recent = [city, ...recent.filter((c) => c.toLowerCase() !== city.toLowerCase())].slice(0, 4);
  localStorage.setItem("recentCities", JSON.stringify(recent));
  renderRecentCities();
}

function renderRecentCities() {
  const recent = JSON.parse(localStorage.getItem("recentCities") || "[]");
  if (recent.length === 0) {
    recentContainer.style.display = "none";
    return;
  }

  recentContainer.style.display = "flex";
  recentChips.innerHTML = "";
  recent.forEach((city) => {
    const btn = document.createElement("button");
    btn.className = "chip";
    btn.textContent = city;
    btn.addEventListener("click", () => {
      cityInput.value = city;
      checkWeatherByCity(city);
    });
    recentChips.appendChild(btn);
  });
}

function renderWeather(data, cityName) {
  const current = data.current;
  const daily = data.daily;
  const isDay = typeof current.is_day === "number" ? current.is_day : 1;
  const details = getWeatherDetails(current.weather_code, isDay);

  // Dynamic background theme
  document.body.className = details.theme;

  document.getElementById("city").textContent = cityName;
  document.getElementById("temp").textContent = formatTemp(current.temperature_2m);
  document.getElementById("description").textContent = details.desc;
  document.getElementById("humidity").textContent = `${current.relative_humidity_2m}%`;
  document.getElementById("wind").textContent = formatWind(current.wind_speed_10m);
  document.getElementById("feelsLike").textContent = formatTemp(current.apparent_temperature);
  document.getElementById("pressure").textContent = `${Math.round(current.surface_pressure)} hPa`;
  document.getElementById("weatherIcon").src = `https://openweathermap.org/img/wn/${details.icon}@2x.png`;

  // Render 5-day forecast (starting from tomorrow: index 1..5)
  forecastEl.innerHTML = "";
  for (let i = 1; i <= 5; i++) {
    if (!daily.time[i]) break;
    const date = new Date(daily.time[i] + "T00:00:00");
    const dayName = date.toLocaleDateString("en-US", { weekday: "short" });
    const dayDetails = getWeatherDetails(daily.weather_code[i], 1);
    const maxT = formatTempShort(daily.temperature_2m_max[i]);
    const minT = formatTempShort(daily.temperature_2m_min[i]);

    const item = document.createElement("div");
    item.className = "forecast-item";
    item.innerHTML = `
      <span class="forecast-day">${dayName}</span>
      <img src="https://openweathermap.org/img/wn/${dayDetails.icon}.png" alt="${dayDetails.desc}" />
      <span class="forecast-temps">${maxT} <span class="forecast-low">${minT}</span></span>
    `;
    forecastEl.appendChild(item);
  }

  weatherBox.style.display = "block";
  errorBox.style.display = "none";
}

async function fetchWeatherByCoords(lat, lon, cityName, saveToRecent = true) {
  loadingBox.style.display = "block";
  errorBox.style.display = "none";
  weatherBox.style.display = "none";

  try {
    const url =
      `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
      `&current=temperature_2m,relative_humidity_2m,apparent_temperature,surface_pressure,wind_speed_10m,weather_code,is_day` +
      `&daily=weather_code,temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=6`;

    const res = await fetch(url);
    const data = await res.json();

    lastWeatherData = data;
    lastCityName = cityName;

    renderWeather(data, cityName);
    if (saveToRecent) saveRecentCity(cityName);
  } catch (err) {
    showError("Network error. Please try again.");
  } finally {
    loadingBox.style.display = "none";
  }
}

async function checkWeatherByCity(city) {
  const query = city.trim();
  if (!query) return;

  loadingBox.style.display = "block";
  errorBox.style.display = "none";
  weatherBox.style.display = "none";

  try {
    const geoRes = await fetch(
      `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(query)}&count=1&language=en&format=json`
    );
    const geoData = await geoRes.json();

    if (!geoData.results || geoData.results.length === 0) {
      loadingBox.style.display = "none";
      showError("Invalid city name. Please try again.");
      return;
    }

    const { latitude, longitude, name, country_code } = geoData.results[0];
    const displayName = country_code ? `${name}, ${country_code}` : name;
    await fetchWeatherByCoords(latitude, longitude, displayName, true);
  } catch (err) {
    loadingBox.style.display = "none";
    showError("Network error. Please try again.");
  }
}

// Event Listeners
searchBtn.addEventListener("click", () => {
  checkWeatherByCity(cityInput.value);
});

cityInput.addEventListener("keypress", (event) => {
  if (event.key === "Enter") {
    checkWeatherByCity(cityInput.value);
  }
});

locBtn.addEventListener("click", () => {
  if (!navigator.geolocation) {
    showError("Geolocation is not supported by your browser.");
    return;
  }

  loadingBox.style.display = "block";
  errorBox.style.display = "none";
  weatherBox.style.display = "none";

  navigator.geolocation.getCurrentPosition(
    async (pos) => {
      const { latitude, longitude } = pos.coords;
      await fetchWeatherByCoords(latitude, longitude, "My Location", false);
    },
    () => {
      loadingBox.style.display = "none";
      showError("Location permission denied. Please search for a city.");
    }
  );
});

unitCBtn.addEventListener("click", () => {
  if (currentUnit === "C") return;
  currentUnit = "C";
  unitCBtn.classList.add("active");
  unitFBtn.classList.remove("active");
  if (lastWeatherData) renderWeather(lastWeatherData, lastCityName);
});

unitFBtn.addEventListener("click", () => {
  if (currentUnit === "F") return;
  currentUnit = "F";
  unitFBtn.classList.add("active");
  unitCBtn.classList.remove("active");
  if (lastWeatherData) renderWeather(lastWeatherData, lastCityName);
});

// Startup
renderRecentCities();
checkWeatherByCity("Delhi");
