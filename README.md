# Weather Studio (Full-Stack v4 — No MongoDB Required)

## Included Features
- **Cached Weather API Proxy** (`GET /api/weather?city=...&country=...` with 10-min TTL cache & country-code fallback)
- **Favorites with Optional Labels** (e.g., `Home`, `College`)
- **User Preferences Persistence** (`GET/PUT /api/preferences` for `°C`/`°F` and default city)
- **Weather Alert Rules** (`POST/GET/DELETE /api/alerts` with live banner triggers)
- **City Comparison Tab** (side-by-side temp, feels-like, humidity, wind)
- **Search Analytics & Export** (`GET /api/stats`, `GET /api/export?format=json|csv`)
- **Backend Status Badge** (`Connected` vs `Offline (Local)` + direct Open-Meteo fallback)

## Run Locally
```bash
cd backend
npm install
npm start
```
Open `frontend/index.html` via **VS Code Live Server**.
