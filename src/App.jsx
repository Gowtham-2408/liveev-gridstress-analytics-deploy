import React, { useState, useEffect, useCallback } from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import {
  Activity,
  Thermometer,
  Droplets,
  Wind,
  RefreshCw,
  Download,
  Radio,
  CheckCircle2,
  AlertTriangle,
  MapPin,
} from 'lucide-react';

const CITIES = [
  { id: 'chennai', name: 'Chennai', lat: 13.0827, lon: 80.2707 },
  { id: 'bengaluru', name: 'Bengaluru', lat: 12.9716, lon: 77.5946 },
  { id: 'mumbai', name: 'Mumbai', lat: 19.076, lon: 72.8777 },
  { id: 'hyderabad', name: 'Hyderabad', lat: 17.385, lon: 78.4867 },
  { id: 'delhi', name: 'Delhi', lat: 28.6139, lon: 77.209 },
];

function computeStressIndex(temp = 30, humidity = 60, wind = 10) {
  const heatComponent = Math.max(0, (temp - 20) * 2.2);
  const humidityComponent = Math.max(0, (humidity - 40) * 0.35);
  const windRelief = Math.min(12, wind * 0.35);
  const raw = heatComponent + humidityComponent - windRelief;
  return Math.round(Math.max(0, Math.min(100, raw)));
}

function getStressBadge(score) {
  if (score >= 70) {
    return { label: 'High Load', color: 'text-rose-400 bg-rose-500/15 border-rose-500/30' };
  }
  if (score >= 45) {
    return { label: 'Moderate', color: 'text-amber-400 bg-amber-500/15 border-amber-500/30' };
  }
  return { label: 'Normal', color: 'text-emerald-400 bg-emerald-500/15 border-emerald-500/30' };
}

function buildOpenMeteoUrl(city) {
  return (
    `https://api.open-meteo.com/v1/forecast?latitude=${city.lat}&longitude=${city.lon}` +
    `&current=temperature_2m,relative_humidity_2m,wind_speed_10m` +
    `&hourly=temperature_2m,relative_humidity_2m,wind_speed_10m` +
    `&timezone=Asia%2FKolkata&forecast_days=1`
  );
}

export default function App() {
  const [selectedCityId, setSelectedCityId] = useState('chennai');
  const [cityDataMap, setCityDataMap] = useState({});
  const [inspector, setInspector] = useState({
    url: '',
    status: 'Idle',
    latencyMs: null,
    lastSync: null,
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const selectedCity = CITIES.find((c) => c.id === selectedCityId) || CITIES[0];

  const fetchAllCities = useCallback(async (activeCityId) => {
    setLoading(true);
    setError('');
    const results = {};
    const activeCity = CITIES.find((c) => c.id === activeCityId) || CITIES[0];
    const activeUrl = buildOpenMeteoUrl(activeCity);

    try {
      const start = performance.now();
      const responses = await Promise.all(
        CITIES.map(async (city) => {
          const url = buildOpenMeteoUrl(city);
          const res = await fetch(url);
          if (!res.ok) {
            throw new Error(`HTTP ${res.status} for ${city.name}`);
          }
          const json = await res.json();
          return { city, json, status: res.status };
        })
      );
      const latencyMs = Math.round(performance.now() - start);

      responses.forEach(({ city, json }) => {
        const current = json.current || {};
        const temp = current.temperature_2m ?? 0;
        const humidity = current.relative_humidity_2m ?? 0;
        const wind = current.wind_speed_10m ?? 0;
        const stressIndex = computeStressIndex(temp, humidity, wind);

        const times = json.hourly?.time || [];
        const temps = json.hourly?.temperature_2m || [];
        const hums = json.hourly?.relative_humidity_2m || [];
        const winds = json.hourly?.wind_speed_10m || [];

        const hourlySeries = times.slice(0, 24).map((t, idx) => {
          const hTemp = temps[idx] ?? temp;
          const hHum = hums[idx] ?? humidity;
          const hWind = winds[idx] ?? wind;
          return {
            hour: t.slice(11, 16),
            temperature: hTemp,
            humidity: hHum,
            stress: computeStressIndex(hTemp, hHum, hWind),
          };
        });

        results[city.id] = {
          temp,
          humidity,
          wind,
          stressIndex,
          hourlySeries,
        };
      });

      setCityDataMap(results);
      setInspector({
        url: activeUrl,
        status: '200 OK',
        latencyMs,
        lastSync: new Date().toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' }),
      });
    } catch (err) {
      setError(err.message || 'Failed to fetch live Open-Meteo data.');
      setInspector((prev) => ({ ...prev, status: 'Error' }));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAllCities(selectedCityId);
  }, [fetchAllCities, selectedCityId]);

  const activeData = cityDataMap[selectedCity.id] || {
    temp: 0,
    humidity: 0,
    wind: 0,
    stressIndex: 0,
    hourlySeries: [],
  };

  const comparisonData = CITIES.map((city) => {
    const d = cityDataMap[city.id];
    return {
      city: city.name,
      stress: d ? d.stressIndex : 0,
      temp: d ? d.temp : 0,
    };
  });

  const badge = getStressBadge(activeData.stressIndex);

  const exportCsv = () => {
    const rows = [
      ['City', 'Temperature_C', 'Humidity_Pct', 'Wind_Kmh', 'Grid_Stress_Index', 'Synced_IST'],
      ...CITIES.map((city) => {
        const d = cityDataMap[city.id] || {};
        return [
          city.name,
          d.temp ?? '',
          d.humidity ?? '',
          d.wind ?? '',
          d.stressIndex ?? '',
          inspector.lastSync ?? '',
        ];
      }),
    ];
    const csvContent = rows.map((r) => r.join(',')).join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'liveev_gridstress_india.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-4 md:p-6">
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 border-b border-slate-800 pb-4">
          <div>
            <div className="flex items-center gap-2 text-emerald-400 text-xs font-semibold uppercase tracking-wider">
              <Radio className="w-4 h-4 animate-pulse" />
              Zero Mock Data · Open-Meteo Live API
            </div>
            <h1 className="text-2xl md:text-3xl font-bold mt-1">
              LiveEV &amp; GridStress Analytics
            </h1>
            <p className="text-slate-400 text-sm mt-1">
              Real-time weather &amp; EV cooling/grid stress monitor across Indian hubs
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => fetchAllCities(selectedCityId)}
              disabled={loading}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-sm font-medium border border-slate-700 disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              Refresh Live
            </button>
            <button
              onClick={exportCsv}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-sm font-medium text-white"
            >
              <Download className="w-4 h-4" />
              Export CSV
            </button>
          </div>
        </div>

        {/* City Selector */}
        <div className="flex flex-wrap gap-2">
          {CITIES.map((city) => {
            const active = city.id === selectedCity.id;
            return (
              <button
                key={city.id}
                onClick={() => setSelectedCityId(city.id)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-sm font-medium border transition ${
                  active
                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/50'
                    : 'bg-slate-900 text-slate-300 border-slate-800 hover:border-slate-700'
                }`}
              >
                <MapPin className="w-3.5 h-3.5" />
                {city.name}
              </button>
            );
          })}
        </div>

        {error && (
          <div className="flex items-center gap-2 p-3.5 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-300 text-sm">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            {error}
          </div>
        )}

        {/* KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-4">
            <div className="flex items-center justify-between text-slate-400 text-xs">
              <span>Grid Stress Index</span>
              <Activity className="w-4 h-4 text-emerald-400" />
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-3xl font-bold">{activeData.stressIndex}</span>
              <span className="text-xs text-slate-400">/ 100</span>
            </div>
            <span className={`inline-block mt-2 text-xs px-2 py-0.5 rounded border ${badge.color}`}>
              {badge.label}
            </span>
          </div>

          <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-4">
            <div className="flex items-center justify-between text-slate-400 text-xs">
              <span>Temperature</span>
              <Thermometer className="w-4 h-4 text-amber-400" />
            </div>
            <div className="mt-2 text-3xl font-bold">{activeData.temp}°C</div>
            <p className="text-xs text-slate-400 mt-2">{selectedCity.name} current</p>
          </div>

          <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-4">
            <div className="flex items-center justify-between text-slate-400 text-xs">
              <span>Humidity</span>
              <Droplets className="w-4 h-4 text-sky-400" />
            </div>
            <div className="mt-2 text-3xl font-bold">{activeData.humidity}%</div>
            <p className="text-xs text-slate-400 mt-2">Relative humidity</p>
          </div>

          <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-4">
            <div className="flex items-center justify-between text-slate-400 text-xs">
              <span>Wind Speed</span>
              <Wind className="w-4 h-4 text-teal-400" />
            </div>
            <div className="mt-2 text-3xl font-bold">{activeData.wind}</div>
            <p className="text-xs text-slate-400 mt-2">km/h at 10m</p>
          </div>
        </div>

        {/* Charts */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-4">
            <h2 className="text-base font-semibold mb-1">
              24-Hour Stress Curve ({selectedCity.name})
            </h2>
            <p className="text-xs text-slate-400 mb-4">
              Computed hourly from Open-Meteo temperature, humidity &amp; wind
            </p>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={activeData.hourlySeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="hour" stroke="#94a3b8" fontSize={12} />
                  <YAxis stroke="#94a3b8" fontSize={12} domain={[0, 100]} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      borderColor: '#334155',
                      borderRadius: '8px',
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="stress"
                    stroke="#10b981"
                    fill="#10b981"
                    fillOpacity={0.22}
                    name="Stress Index"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-4">
            <h2 className="text-base font-semibold mb-1">5-City Grid Stress Comparison</h2>
            <p className="text-xs text-slate-400 mb-4">
              Live snapshot across Indian EV hubs
            </p>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={comparisonData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="city" stroke="#94a3b8" fontSize={12} />
                  <YAxis stroke="#94a3b8" fontSize={12} domain={[0, 100]} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      borderColor: '#334155',
                      borderRadius: '8px',
                    }}
                  />
                  <Bar dataKey="stress" fill="#38bdf8" radius={[6, 6, 0, 0]} name="Stress Index" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>

        {/* Live API Inspector */}
        <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-4 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
              Live API Inspector
            </h2>
            <div className="text-xs text-slate-400 flex flex-wrap gap-3">
              <span>Status: <strong className="text-emerald-400">{inspector.status}</strong></span>
              <span>Latency: <strong className="text-slate-200">{inspector.latencyMs ?? '-'} ms</strong></span>
              <span>Sync (IST): <strong className="text-slate-200">{inspector.lastSync ?? '-'}</strong></span>
            </div>
          </div>
          <p className="text-xs font-mono text-slate-400 break-all bg-slate-950 p-2.5 rounded-lg border border-slate-800">
            {inspector.url || 'Waiting for first request...'}
          </p>
        </div>
      </div>
    </div>
  );
}
