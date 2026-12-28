# Weather Application (v3)

A responsive, glassmorphism Weather Application built with plain **HTML, CSS, and JavaScript** using the free **Open-Meteo API** (no API key required).

## Bug Fixes in v3
- **Day/Night Icons:** Now requests `is_day` from Open-Meteo and switches between daytime (`d`) and nighttime (`n`) icons automatically.
- **Snow Showers (WMO 85–86):** Added missing mapping so snow showers display as `"Snow showers"` with the snow icon instead of `"Cloudy"`.
- **City Disambiguation:** Appends `country_code` (e.g., `Delhi, IN`) to the displayed city name so you can confirm the right location.
- **Wind Speed Unit Conversion:** Converts wind speed from `km/h` to `mph` when toggling to `°F`.

## Features
- Live City Search & My Location (Geolocation API)
- Instant `°C` / `°F` toggle (temperature & wind speed)
- Humidity, Wind Speed, Feels Like, and Surface Pressure
- 5-Day Forecast strip
- Dynamic weather backgrounds
- Recent searches saved in `localStorage`

## How to Run in VS Code
1. Extract this zip folder.
2. Open **VS Code** -> **File** -> **Open Folder...** and select `weather-app-v3`.
3. Double-click `index.html` to open it in your browser, or use the **Live Server** extension in VS Code.
