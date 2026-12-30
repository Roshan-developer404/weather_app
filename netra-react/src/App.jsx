import { useEffect, useRef, useState } from "react";
import "./App.css";

const WMO = {
    0: ["Clear sky", "☀️", "🌙"],
    1: ["Mainly clear", "🌤️", "🌙"],
    2: ["Partly cloudy", "⛅", "☁️"],
    3: ["Overcast", "☁️", "☁️"],
    45: ["Fog", "🌫️", "🌫️"],
    48: ["Rime fog", "🌫️", "🌫️"],
    51: ["Light drizzle", "🌦️", "🌦️"],
    53: ["Drizzle", "🌦️", "🌦️"],
    55: ["Dense drizzle", "🌧️", "🌧️"],
    56: ["Freezing drizzle", "🌨️", "🌨️"],
    57: ["Dense freezing drizzle", "🌨️", "🌨️"],
    61: ["Light rain", "🌦️", "🌦️"],
    63: ["Rain", "🌧️", "🌧️"],
    65: ["Heavy rain", "🌧️", "🌧️"],
    66: ["Freezing rain", "🌨️", "🌨️"],
    67: ["Heavy freezing rain", "🌨️", "🌨️"],
    71: ["Light snow", "🌨️", "🌨️"],
    73: ["Snow", "❄️", "❄️"],
    75: ["Heavy snow", "❄️", "❄️"],
    77: ["Snow grains", "❄️", "❄️"],
    80: ["Light showers", "🌦️", "🌦️"],
    81: ["Showers", "🌧️", "🌧️"],
    82: ["Violent showers", "⛈️", "⛈️"],
    85: ["Snow showers", "🌨️", "🌨️"],
    86: ["Heavy snow showers", "❄️", "❄️"],
    95: ["Thunderstorm", "⛈️", "⛈️"],
    96: ["Thunderstorm with hail", "⛈️", "⛈️"],
    99: ["Severe thunderstorm", "⛈️", "⛈️"],
};

function getCondition(code, isDay = true) {
    const entry = WMO[code];
    if (!entry) return ["Unknown", "🌡️"];
    return [entry[0], isDay ? entry[1] : entry[2]];
}

const COMPASS = [
    "N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE",
    "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW",
];

function compass(deg) {
    if (deg == null) return "";
    return COMPASS[Math.round(deg / 22.5) % 16];
}

function uvLabel(uv) {
    if (uv == null) return "";
    if (uv < 3) return "Low";
    if (uv < 6) return "Moderate";
    if (uv < 8) return "High";
    if (uv < 11) return "Very high";
    return "Extreme";
}

function aqiInfo(aqi) {
    if (aqi == null) return ["", "#4ade80"];
    if (aqi <= 50) return ["Good", "#4ade80"];
    if (aqi <= 100) return ["Moderate", "#facc15"];
    if (aqi <= 150) return ["Unhealthy for sensitive groups", "#fb923c"];
    if (aqi <= 200) return ["Unhealthy", "#f87171"];
    if (aqi <= 300) return ["Very unhealthy", "#c084fc"];
    return ["Hazardous", "#f43f5e"];
}

const cToF = (c) => (c * 9) / 5 + 32;

function formatTemp(c, unit, digits = 0) {
    if (c == null || Number.isNaN(c)) return "—";
    const v = unit === "f" ? cToF(c) : c;
    const f = 10 ** digits;
    return `${Math.round(v * f) / f}°`;
}

function formatWind(kmh, unit) {
    if (kmh == null) return "—";
    return unit === "f"
        ? `${Math.round(kmh * 0.621371)} mph`
        : `${Math.round(kmh)} km/h`;
}

function formatDistance(meters, unit) {
    if (meters == null) return "—";
    const km = meters / 1000;
    return unit === "f"
        ? `${(km * 0.621371).toFixed(1)} mi`
        : `${km.toFixed(1)} km`;
}

function formatDay(iso) {
    return new Date(`${iso}T12:00:00`).toLocaleDateString(undefined, {
        weekday: "short",
    });
}

function formatDate(iso) {
    return new Date(`${iso}T12:00:00`).toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
    });
}

function findHourIndex(hourly, currentTime) {
    const prefix = currentTime.slice(0, 13);
    const idx = hourly.time.findIndex((t) => t.slice(0, 13) === prefix);
    return idx === -1 ? 0 : idx;
}

function Detail({ icon, label, value, sub }) {
    return (
        <div className="detail-card">
            <span className="detail-icon" aria-hidden="true">
                {icon}
            </span>
            <p className="detail-label">{label}</p>
            <p className="detail-value">{value}</p>
            {sub && <p className="detail-sub">{sub}</p>}
        </div>
    );
}

export default function App() {
    const [query, setQuery] = useState("");
    const [unit, setUnit] = useState("c");
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    const [recent, setRecent] = useState(() => {
        try {
            const saved = JSON.parse(
                localStorage.getItem("weathernow:recent") || "[]"
            );
            return Array.isArray(saved) ? saved : [];
        } catch {
            return [];
        }
    });

    const requestId = useRef(0);
    const booted = useRef(false);

    useEffect(() => {
        try {
            localStorage.setItem("weathernow:recent", JSON.stringify(recent));
        } catch {
            /* storage unavailable */
        }
    }, [recent]);

    useEffect(() => {
        if (booted.current) return;
        booted.current = true;
        if (recent.length > 0) loadPlace(recent[0]);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    function rememberPlace(place) {
        setRecent((prev) => {
            const rest = prev.filter(
                (p) =>
                    Math.abs(p.latitude - place.latitude) > 0.01 ||
                    Math.abs(p.longitude - place.longitude) > 0.01
            );
            return [
                {
                    name: place.name || "Unknown location",
                    country: place.country || "",
                    admin1: place.admin1 || "",
                    latitude: place.latitude,
                    longitude: place.longitude,
                },
                ...rest,
            ].slice(0, 6);
        });
    }

    async function fetchWeather(place) {
        const params = new URLSearchParams({
            latitude: place.latitude,
            longitude: place.longitude,
            current: [
                "temperature_2m",
                "relative_humidity_2m",
                "apparent_temperature",
                "is_day",
                "precipitation",
                "weather_code",
                "cloud_cover",
                "pressure_msl",
                "wind_speed_10m",
                "wind_direction_10m",
                "wind_gusts_10m",
            ].join(","),
            hourly: [
                "temperature_2m",
                "weather_code",
                "precipitation_probability",
                "is_day",
                "visibility",
                "uv_index",
                "dew_point_2m",
            ].join(","),
            daily: [
                "weather_code",
                "temperature_2m_max",
                "temperature_2m_min",
                "sunrise",
                "sunset",
                "uv_index_max",
                "precipitation_sum",
                "precipitation_probability_max",
            ].join(","),
            timezone: "auto",
            forecast_days: "7",
            wind_speed_unit: "kmh",
        });

        const res = await fetch(
            `https://api.open-meteo.com/v1/forecast?${params}`
        );
        if (!res.ok) {
            throw new Error(
                "The weather service is unavailable right now. Please try again."
            );
        }
        const weather = await res.json();
        if (!weather.current || !weather.hourly || !weather.daily) {
            throw new Error(
                "Received an unexpected response from the weather service."
            );
        }

        let air = null;
        try {
            const airRes = await fetch(
                `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${place.latitude}&longitude=${place.longitude}&current=us_aqi,pm2_5,pm10,ozone&timezone=auto`
            );
            if (airRes.ok) {
                const airJson = await airRes.json();
                air = airJson.current || null;
            }
        } catch {
            /* ignore */
        }

        return { weather, air };
    }

    async function loadPlace(place) {
        const id = ++requestId.current;
        setLoading(true);
        setError("");

        try {
            const { weather, air } = await fetchWeather(place);
            if (id !== requestId.current) return;

            setData({
                place: {
                    name: place.name || "Unknown location",
                    country: place.country || "",
                    admin1: place.admin1 || "",
                    latitude: place.latitude,
                    longitude: place.longitude,
                },
                current: weather.current,
                hourly: weather.hourly,
                daily: weather.daily,
                air,
                hourIdx: findHourIndex(weather.hourly, weather.current.time),
            });

            rememberPlace(place);
        } catch (err) {
            if (id !== requestId.current) return;
            setError(
                err.message || "Something went wrong while loading the weather."
            );
        } finally {
            if (id === requestId.current) setLoading(false);
        }
    }

    async function handleSearch(e) {
        e.preventDefault();
        const raw = query.trim();
        if (!raw) {
            setError("Please enter a city name.");
            return;
        }

        const id = ++requestId.current;
        setLoading(true);
        setError("");

        const candidates = [raw, raw.split(",")[0].trim()].filter(
            (v, i, arr) => v && arr.indexOf(v) === i
        );

        try {
            let place = null;

            for (const name of candidates) {
                const res = await fetch(
                    `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
                        name
                    )}&count=1&language=en&format=json`
                );

                if (!res.ok) {
                    throw new Error(
                        "Could not reach the location service. Check your connection."
                    );
                }

                const geo = await res.json();
                if (id !== requestId.current) return;

                if (geo.results && geo.results.length > 0) {
                    place = geo.results[0];
                    break;
                }
            }

            if (!place) {
                throw new Error(`No city found matching "${raw}".`);
            }

            await loadPlace(place);
        } catch (err) {
            if (id !== requestId.current) return;
            setError(err.message || "Search failed. Please try again.");
            setLoading(false);
        }
    }

    function handleLocate() {
        if (!navigator.geolocation) {
            setError("Geolocation is not supported by your browser.");
            return;
        }

        const id = ++requestId.current;
        setLoading(true);
        setError("");

        navigator.geolocation.getCurrentPosition(
            async (pos) => {
                if (id !== requestId.current) return;
                const { latitude, longitude } = pos.coords;
                let place = {
                    name: "Your location",
                    country: "",
                    admin1: "",
                    latitude,
                    longitude,
                };

                try {
                    const res = await fetch(
                        `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${latitude}&longitude=${longitude}&localityLanguage=en`
                    );
                    if (res.ok) {
                        const g = await res.json();
                        place = {
                            name:
                                g.city ||
                                g.locality ||
                                g.principalSubdivision ||
                                "Your location",
                            country: g.countryName || "",
                            admin1: g.principalSubdivision || "",
                            latitude,
                            longitude,
                        };
                    }
                } catch {
                    /* keep fallback */
                }

                if (id !== requestId.current) return;
                loadPlace(place);
            },
            (err) => {
                if (id !== requestId.current) return;
                setLoading(false);
                setError(
                    err.code === 1
                        ? "Location permission was denied. Search for a city instead."
                        : "Could not determine your location. Please try again."
                );
            },
            { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 }
        );
    }

    const cur = data?.current;
    const cond = cur ? getCondition(cur.weather_code, cur.is_day === 1) : ["", ""];
    const hourIdx = data?.hourIdx ?? 0;

    const hours = data
        ? data.hourly.time
            .map((time, i) => ({
                time,
                temp: data.hourly.temperature_2m[i],
                code: data.hourly.weather_code[i],
                isDay: data.hourly.is_day[i] === 1,
                pop: data.hourly.precipitation_probability?.[i] ?? 0,
            }))
            .slice(hourIdx, hourIdx + 24)
        : [];

    const dewPoint = data ? data.hourly.dew_point_2m?.[hourIdx] : null;
    const visibility = data ? data.hourly.visibility?.[hourIdx] : null;
    const uvNow = data ? data.hourly.uv_index?.[hourIdx] : null;

    const aqi = data?.air?.us_aqi ?? null;
    const [aqiLabel, aqiColor] = aqiInfo(aqi);

    return (
        <div className="app">
            <header className="header">
                <div className="header-inner">
                    <div>
                        <h1>🌤️ WeatherNow</h1>
                        <p>Current conditions, hourly &amp; 7-day forecast</p>
                    </div>

                    <div className="unit-toggle" role="group" aria-label="Temperature unit">
                        <button
                            type="button"
                            className={unit === "c" ? "active" : ""}
                            aria-pressed={unit === "c"}
                            onClick={() => setUnit("c")}
                        >
                            °C
                        </button>
                        <button
                            type="button"
                            className={unit === "f" ? "active" : ""}
                            aria-pressed={unit === "f"}
                            onClick={() => setUnit("f")}
                        >
                            °F
                        </button>
                    </div>
                </div>
            </header>

            <main className="container">
                <form className="search-box" onSubmit={handleSearch}>
                    <input
                        type="text"
                        placeholder="Search for a city…"
                        aria-label="City name"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        autoComplete="off"
                    />
                    <button type="submit" disabled={loading}>
                        {loading ? "Searching…" : "Search"}
                    </button>
                    <button
                        type="button"
                        className="locate-btn"
                        onClick={handleLocate}
                        disabled={loading}
                        aria-label="Use my current location"
                        title="Use my current location"
                    >
                        📍
                    </button>
                </form>

                {recent.length > 0 && (
                    <div className="recent" aria-label="Recent locations">
                        {recent.map((p) => (
                            <button
                                key={`${p.latitude},${p.longitude}`}
                                type="button"
                                className="chip"
                                onClick={() => loadPlace(p)}
                                disabled={loading}
                            >
                                {p.name}
                                {p.country ? `, ${p.country}` : ""}
                            </button>
                        ))}
                    </div>
                )}

                {error && (
                    <p className="error" role="alert">
                        {error}
                    </p>
                )}

                {loading && !data && (
                    <p className="loading" aria-live="polite">
                        Fetching weather data…
                    </p>
                )}

                {data && (
                    <div
                        className={loading ? "content is-loading" : "content"}
                        aria-busy={loading}
                    >
                        <section className="weather-card">
                            <div className="card-head">
                                <h2>
                                    {data.place.name}
                                    {data.place.admin1 &&
                                        data.place.admin1 !== data.place.name
                                        ? `, ${data.place.admin1}`
                                        : ""}
                                    {data.place.country
                                        ? `, ${data.place.country}`
                                        : ""}
                                </h2>
                                <p className="updated">
                                    Local time {data.current.time.slice(11, 16)}
                                </p>
                            </div>

                            <div className="main-weather">
                                <span className="weather-icon" aria-hidden="true">
                                    {cond[1]}
                                </span>
                                <div>
                                    <p className="temp">
                                        {formatTemp(cur.temperature_2m, unit)}
                                    </p>
                                    <p className="condition">{cond[0]}</p>
                                </div>
                            </div>

                            <p className="feels">
                                Feels like{" "}
                                {formatTemp(cur.apparent_temperature, unit)} · High{" "}
                                {formatTemp(data.daily.temperature_2m_max[0], unit)}{" "}
                                · Low{" "}
                                {formatTemp(data.daily.temperature_2m_min[0], unit)}
                            </p>
                        </section>

                        <section
                            className="details"
                            aria-label="Current conditions details"
                        >
                            <Detail
                                icon="💧"
                                label="Humidity"
                                value={`${Math.round(cur.relative_humidity_2m)}%`}
                                sub={`Dew point ${formatTemp(dewPoint, unit)}`}
                            />
                            <Detail
                                icon="💨"
                                label="Wind"
                                value={[
                                    formatWind(cur.wind_speed_10m, unit),
                                    compass(cur.wind_direction_10m),
                                ]
                                    .filter(Boolean)
                                    .join(" ")}
                                sub={`Gusts ${formatWind(cur.wind_gusts_10m, unit)}`}
                            />
                            <Detail
                                icon="🧭"
                                label="Pressure"
                                value={`${Math.round(cur.pressure_msl)} hPa`}
                            />
                            <Detail
                                icon="👁️"
                                label="Visibility"
                                value={formatDistance(visibility, unit)}
                            />
                            <Detail
                                icon="☀️"
                                label="UV index"
                                value={uvNow == null ? "—" : Math.round(uvNow)}
                                sub={uvLabel(uvNow)}
                            />
                            <Detail
                                icon="☁️"
                                label="Cloud cover"
                                value={`${Math.round(cur.cloud_cover)}%`}
                            />
                            <Detail
                                icon="🌧️"
                                label="Precipitation"
                                value={`${cur.precipitation ?? 0} mm`}
                                sub={`Today ${data.daily.precipitation_sum[0] ?? 0
                                    } mm`}
                            />
                            <Detail
                                icon="🌅"
                                label="Sunrise / Sunset"
                                value={data.daily.sunrise[0].slice(11, 16)}
                                sub={`Sunset ${data.daily.sunset[0].slice(11, 16)}`}
                            />
                            {aqi != null && (
                                <Detail
                                    icon="🍃"
                                    label="Air quality (US AQI)"
                                    value={Math.round(aqi)}
                                    sub={
                                        <span style={{ color: aqiColor }}>
                                            {aqiLabel}
                                            {data.air.pm2_5 != null
                                                ? ` · PM2.5 ${Math.round(
                                                    data.air.pm2_5
                                                )} µg/m³`
                                                : ""}
                                        </span>
                                    }
                                />
                            )}
                        </section>

                        <section className="hourly">
                            <h2>Hourly forecast</h2>
                            <div className="hourly-list">
                                {hours.map((h, i) => (
                                    <div className="hour-card" key={h.time}>
                                        <p className="hour-time">
                                            {i === 0 ? "Now" : h.time.slice(11, 16)}
                                        </p>
                                        <span className="hour-icon" aria-hidden="true">
                                            {getCondition(h.code, h.isDay)[1]}
                                        </span>
                                        <p className="hour-temp">
                                            {formatTemp(h.temp, unit)}
                                        </p>
                                        <p className="hour-pop">
                                            {h.pop > 0 ? `💧 ${h.pop}%` : "\u00A0"}
                                        </p>
                                    </div>
                                ))}
                            </div>
                        </section>

                        <section className="forecast">
                            <h2>7-day forecast</h2>
                            <div className="forecast-list">
                                {data.daily.time.map((date, i) => {
                                    const [text, icon] = getCondition(
                                        data.daily.weather_code[i],
                                        true
                                    );
                                    return (
                                        <div className="forecast-row" key={date}>
                                            <div className="f-day">
                                                <p className="f-name">
                                                    {i === 0 ? "Today" : formatDay(date)}
                                                </p>
                                                <p className="f-date">
                                                    {formatDate(date)}
                                                </p>
                                            </div>
                                            <span className="f-icon" aria-hidden="true">
                                                {icon}
                                            </span>
                                            <p className="f-cond">{text}</p>
                                            <p className="f-pop">
                                                {data.daily
                                                    .precipitation_probability_max[i] ??
                                                    0}
                                                %
                                            </p>
                                            <p className="f-temps">
                                                <strong>
                                                    {formatTemp(
                                                        data.daily
                                                            .temperature_2m_max[i],
                                                        unit
                                                    )}
                                                </strong>{" "}
                                                /{" "}
                                                {formatTemp(
                                                    data.daily
                                                        .temperature_2m_min[i],
                                                    unit
                                                )}
                                            </p>
                                        </div>
                                    );
                                })}
                            </div>
                        </section>
                    </div>
                )}
            </main>

            <footer>
                Weather, geocoding &amp; air quality data by Open-Meteo
            </footer>
        </div>
    );
}
