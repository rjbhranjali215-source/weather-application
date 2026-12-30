const express = require("express");
const cors = require("cors");
const fs = require("fs");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 5000;
const DB_FILE = path.join(__dirname, "data.json");
const CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const weatherCache = new Map();

app.use(cors());
app.use(express.json());

function readDB() {
  const defaultDB = {
    history: [],
    favorites: [],
    alerts: [],
    counts: {},
    preferences: { unit: "C", defaultCity: "Delhi" }
  };
  if (!fs.existsSync(DB_FILE)) {
    fs.writeFileSync(DB_FILE, JSON.stringify(defaultDB, null, 2));
    return defaultDB;
  }
  const parsed = JSON.parse(fs.readFileSync(DB_FILE, "utf-8"));
  return { ...defaultDB, ...parsed, preferences: { ...defaultDB.preferences, ...(parsed.preferences || {}) } };
}

function writeDB(data) {
  fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2));
}

app.get("/api/health", (req, res) => {
  res.json({ status: "ok", storage: "data.json", cacheEntries: weatherCache.size });
});

// Cached Weather Proxy (supports "Delhi, IN" and ?country=IN)
app.get("/api/weather", async (req, res) => {
  const rawCity = (req.query.city || "").trim();
  const parts = rawCity.split(",").map((p) => p.trim()).filter(Boolean);
  const query = parts[0] || "";
  const countryParam = (req.query.country || parts[1] || "").trim().toUpperCase();
  const countryCode = countryParam.length === 2 ? countryParam : "";

  if (!query) return res.status(400).json({ error: "City query is required" });

  const cacheKey = `${query.toLowerCase()}|${countryCode}`;
  const cached = weatherCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return res.json({ ...cached.payload, cached: true, source: "backend-cache" });
  }

  try {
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

    if (!geoData.results?.length) {
      return res.status(404).json({ error: `City not found: "${rawCity}"` });
    }

    const { latitude, longitude, name, country_code } = geoData.results[0];
    const displayName = country_code ? `${name}, ${country_code}` : name;

    const wRes = await fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}` +
      `&current=temperature_2m,relative_humidity_2m,apparent_temperature,surface_pressure,wind_speed_10m,weather_code,is_day` +
      `&daily=weather_code,temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=6`
    );
    const weather = await wRes.json();

    const payload = { city: displayName, weather };
    weatherCache.set(cacheKey, { payload, expiresAt: Date.now() + CACHE_TTL_MS });
    res.json({ ...payload, cached: false, source: "backend-proxy" });
  } catch (err) {
    res.status(502).json({ error: "Failed to fetch weather from upstream API" });
  }
});

// History + Analytics Count
app.post("/api/history", (req, res) => {
  const city = (req.body.city || "").trim();
  if (!city) return res.status(400).json({ error: "City is required" });

  const db = readDB();
  db.history = [
    { _id: Date.now().toString(), city, searchedAt: new Date().toISOString() },
    ...db.history.filter((h) => h.city.toLowerCase() !== city.toLowerCase())
  ].slice(0, 12);

  const key = city.toLowerCase();
  db.counts[key] = { city, count: (db.counts[key]?.count || 0) + 1 };
  writeDB(db);
  res.status(201).json(db.history[0]);
});

app.get("/api/history", (req, res) => {
  const db = readDB();
  res.json({
    lastSearchedCity: db.history[0]?.city || null,
    history: db.history.slice(0, 6)
  });
});

// Favorites (with optional label)
app.get("/api/favorites", (req, res) => {
  const db = readDB();
  res.json(db.favorites);
});

app.post("/api/favorites", (req, res) => {
  const city = (req.body.city || "").trim();
  const label = (req.body.label || "").trim();
  if (!city) return res.status(400).json({ error: "City is required" });

  const db = readDB();
  const existing = db.favorites.find((f) => f.city.toLowerCase() === city.toLowerCase());
  if (existing) {
    if (label) existing.label = label;
    writeDB(db);
    return res.status(200).json(existing);
  }

  const fav = { _id: Date.now().toString(), city, label, createdAt: new Date().toISOString() };
  db.favorites.unshift(fav);
  writeDB(db);
  res.status(201).json(fav);
});

app.delete("/api/favorites/:id", (req, res) => {
  const db = readDB();
  const before = db.favorites.length;
  db.favorites = db.favorites.filter((f) => f._id !== req.params.id);
  if (db.favorites.length === before) return res.status(404).json({ error: "Favorite not found" });
  writeDB(db);
  res.json({ deleted: true, id: req.params.id });
});

// Preferences
app.get("/api/preferences", (req, res) => {
  const db = readDB();
  res.json(db.preferences);
});

app.put("/api/preferences", (req, res) => {
  const db = readDB();
  if (req.body.unit === "C" || req.body.unit === "F") db.preferences.unit = req.body.unit;
  if (typeof req.body.defaultCity === "string" && req.body.defaultCity.trim()) {
    db.preferences.defaultCity = req.body.defaultCity.trim();
  }
  writeDB(db);
  res.json(db.preferences);
});

// Alerts
app.get("/api/alerts", (req, res) => {
  const db = readDB();
  res.json(db.alerts);
});

app.post("/api/alerts", (req, res) => {
  const city = (req.body.city || "").trim();
  const metric = req.body.metric;
  const threshold = Number(req.body.threshold);
  if (!city || !["temp_gt", "wind_gt", "humidity_gt"].includes(metric) || Number.isNaN(threshold)) {
    return res.status(400).json({ error: "Invalid alert rule" });
  }
  const db = readDB();
  const rule = { id: Date.now().toString(), city, metric, threshold };
  db.alerts.unshift(rule);
  writeDB(db);
  res.status(201).json(rule);
});

app.delete("/api/alerts/:id", (req, res) => {
  const db = readDB();
  db.alerts = db.alerts.filter((a) => a.id !== req.params.id);
  writeDB(db);
  res.json({ deleted: true });
});

// Stats
app.get("/api/stats", (req, res) => {
  const db = readDB();
  const entries = Object.values(db.counts || {});
  const totalSearches = entries.reduce((sum, e) => sum + e.count, 0);
  const topCities = entries.sort((a, b) => b.count - a.count).slice(0, 5);
  res.json({
    totalSearches,
    favoritesCount: db.favorites.length,
    alertsCount: db.alerts.length,
    cacheEntries: weatherCache.size,
    topCities
  });
});

// Export (JSON or CSV)
app.get("/api/export", (req, res) => {
  const db = readDB();
  const format = (req.query.format || "json").toLowerCase();
  if (format === "csv") {
    const lines = ["type,city,label_or_metric,timestamp"];
    db.history.forEach((h) => lines.push(`history,"${h.city}","",${h.searchedAt}`));
    db.favorites.forEach((f) => lines.push(`favorite,"${f.city}","${f.label || ""}",${f.createdAt}`));
    res.setHeader("Content-Type", "text/csv");
    res.setHeader("Content-Disposition", "attachment; filename=weather-data.csv");
    return res.send(lines.join("\n"));
  }
  res.setHeader("Content-Disposition", "attachment; filename=weather-data.json");
  res.json(db);
});

app.listen(PORT, () => {
  console.log(`Backend v4 running on http://localhost:${PORT} (local JSON DB + 10m cache)`);
});
