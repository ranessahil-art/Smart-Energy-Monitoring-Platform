import { useEffect, useMemo, useRef, useState } from "react";
import {
  ResponsiveContainer,
  LineChart,
  Line,
  AreaChart,
  Area,
  BarChart,
  Bar,
  ScatterChart,
  Scatter,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from "recharts";
import "./App.css";

// =========================================================
// CONFIGURATION
// =========================================================

// Base URL of the Flask backend (backend is unchanged).
const API = "http://127.0.0.1:5000/api";

// How often (ms) the readings are refreshed in the background.
const REFRESH_INTERVAL = 5000;

// Number of recent readings shown in the dashboard trend charts.
const TREND_POINTS = 30;

// Sidebar navigation items.
const NAV_ITEMS = [
  { name: "Dashboard", icon: "▣" },
  { name: "Monitoring", icon: "◉" },
  { name: "Analytics", icon: "▥" },
  { name: "Predictions", icon: "⌁" },
  { name: "Alerts", icon: "⚠" },
];

// Subtitle shown under each page title.
const PAGE_SUBTITLES = {
  Dashboard: "Monitor and manage your connected DC devices",
  Monitoring: "Monitor actual sensor readings from connected devices",
  Analytics: "Analyze energy consumption and device performance",
  Predictions: "Forecast future energy consumption",
  Alerts: "Review readings that crossed a warning or critical threshold",
};

// Chart colours. Recharts needs real colour values, so they are chosen per theme.
const CHART_COLORS = {
  power: "#f59f00",
  energy: "#12b886",
  voltage: "#4c6ef5",
  current: "#e8590c",
  temperature: "#e03131",
  humidity: "#1098ad",
};

// Time-series graphs: one line per metric.
const TIME_GRAPHS = {
  "power-time": {
    title: "Power consumption vs time",
    description: "Actual power readings collected from the connected device.",
    dataKey: "powerValue",
    label: "Power (W)",
    color: CHART_COLORS.power,
  },
  "energy-time": {
    title: "Energy consumption vs time",
    description: "Actual energy consumption readings collected over time.",
    dataKey: "energyValue",
    label: "Energy (Wh)",
    color: CHART_COLORS.energy,
  },
  "voltage-time": {
    title: "Voltage vs time",
    description: "Actual voltage measurements collected from the device.",
    dataKey: "voltageValue",
    label: "Voltage (V)",
    color: CHART_COLORS.voltage,
  },
  "current-time": {
    title: "Current vs time",
    description: "Actual current measurements collected from the device.",
    dataKey: "currentValue",
    label: "Current (A)",
    color: CHART_COLORS.current,
  },
  "temperature-time": {
    title: "Temperature vs time",
    description: "Temperature measurements recorded alongside energy data.",
    dataKey: "temperatureValue",
    label: "Temperature (°C)",
    color: CHART_COLORS.temperature,
  },
  "humidity-time": {
    title: "Humidity vs time",
    description: "Humidity measurements recorded alongside energy data.",
    dataKey: "humidityValue",
    label: "Humidity (%)",
    color: CHART_COLORS.humidity,
  },
};

// Scatter graphs: relationship between two measurements.
const SCATTER_GRAPHS = {
  "voltage-current": {
    title: "Voltage vs current",
    description: "Relationship between measured voltage and current.",
    xKey: "voltageValue",
    xName: "Voltage",
    xUnit: " V",
    yKey: "currentValue",
    yName: "Current",
    yUnit: " A",
    color: CHART_COLORS.voltage,
  },
  "power-temperature": {
    title: "Power vs temperature",
    description: "Relationship between measured power and temperature.",
    xKey: "temperatureValue",
    xName: "Temperature",
    xUnit: " °C",
    yKey: "powerValue",
    yName: "Power",
    yUnit: " W",
    color: CHART_COLORS.temperature,
  },
  "power-humidity": {
    title: "Power vs humidity",
    description: "Relationship between measured power and humidity.",
    xKey: "humidityValue",
    xName: "Humidity",
    xUnit: " %",
    yKey: "powerValue",
    yName: "Power",
    yUnit: " W",
    color: CHART_COLORS.humidity,
  },
};

// Bar graph: energy grouped by device.
const BAR_GRAPH = {
  "energy-device": {
    title: "Energy consumption by device",
    description: "Energy readings grouped by registered device.",
  },
};

// All graphs in one lookup (used for titles and the graph selector).
const ALL_GRAPHS = { ...TIME_GRAPHS, ...SCATTER_GRAPHS, ...BAR_GRAPH };

// =========================================================
// HELPER FUNCTIONS
// =========================================================

// Title for a graph type, with a safe fallback.
function getGraphTitle(graphType) {
  return ALL_GRAPHS[graphType]?.title || "Analytics";
}

// Format a number for display, or "--" when there is no value.
function formatAverage(value, decimals = 2) {
  return value === null || value === undefined || !Number.isFinite(Number(value))
    ? "--"
    : Number(value).toFixed(decimals);
}

// Average of one numeric field across a list of readings.
function averageOf(readings, field) {
  const values = readings
    .map((reading) => Number(reading[field]))
    .filter((value) => Number.isFinite(value));

  if (values.length === 0) return null;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

// Averages for every displayed metric (or null when there are no readings).
function computeAverages(readings) {
  if (readings.length === 0) return null;

  return {
    voltage: averageOf(readings, "voltage"),
    current: averageOf(readings, "current"),
    power: averageOf(readings, "power"),
    temperature: averageOf(readings, "temperature"),
    humidity: averageOf(readings, "humidity"),
  };
}

// Build the sensor-data URL for a device with optional time range.
function buildSensorUrl(deviceId, start, end) {
  if (!deviceId) return `${API}/sensor-data`;

  const parameters = [];
  if (start) {
    parameters.push(`start=${encodeURIComponent(new Date(start).toISOString())}`);
  }
  if (end) {
    parameters.push(`end=${encodeURIComponent(new Date(end).toISOString())}`);
  }

  const query = parameters.length > 0 ? `?${parameters.join("&")}` : "";
  return `${API}/devices/${deviceId}/sensor-data${query}`;
}

// Theme-aware colours for chart grid, axes and tooltips.
function getChartTheme(theme) {
  return theme === "dark"
    ? {
        grid: "#2a3a52",
        axis: "#9fb0c8",
        tooltipBg: "#16233a",
        tooltipBorder: "#2a3a52",
        tooltipText: "#e8eef7",
      }
    : {
        grid: "#dde4ee",
        axis: "#5b6b82",
        tooltipBg: "#ffffff",
        tooltipBorder: "#dde4ee",
        tooltipText: "#14213d",
      };
}

// =========================================================
// PREDICTIONS PAGE
// =========================================================

function PredictionsPage({ devices, sensorData }) {
  const [deviceId, setDeviceId] = useState("");
  const [horizon, setHorizon] = useState(10);

  const readings = useMemo(
    () =>
      (sensorData || [])
        .filter(
          (r) =>
            Number(r.device_id) === Number(deviceId) &&
            deviceId !== "" &&
            Number.isFinite(Number(r.power)) &&
            Number.isFinite(new Date(r.timestamp).getTime())
        )
        .sort(
          (a, b) =>
            new Date(a.timestamp).getTime() -
            new Date(b.timestamp).getTime()
        ),
    [sensorData, deviceId]
  );

  const result = useMemo(() => {
    if (readings.length < 10) return null;

    const points = readings.map((r, i) => ({
      x:
        (new Date(r.timestamp).getTime() -
          new Date(readings[0].timestamp).getTime()) /
        60000,
      y: Number(r.power),
    }));

    const fitLine = (data) => {
      const meanX = data.reduce((s, p) => s + p.x, 0) / data.length;
      const meanY = data.reduce((s, p) => s + p.y, 0) / data.length;
      const denominator = data.reduce(
        (s, p) => s + (p.x - meanX) ** 2,
        0
      );
      const slope =
        denominator === 0
          ? 0
          : data.reduce(
              (s, p) => s + (p.x - meanX) * (p.y - meanY),
              0
            ) / denominator;

      return {
        predict: (x) => meanY + slope * (x - meanX),
      };
    };

    const split = Math.floor(points.length * 0.8);
    if (split < 5 || points.length - split < 2) return null;

    const testModel = fitLine(points.slice(0, split));
    const errors = points.slice(split).map(
      (p) => p.y - testModel.predict(p.x)
    );

    const mae =
      errors.reduce((s, e) => s + Math.abs(e), 0) / errors.length;
    const rmse = Math.sqrt(
      errors.reduce((s, e) => s + e * e, 0) / errors.length
    );

    const model = fitLine(points);
    const latest = points[points.length - 1];
    const lastTimestamp = new Date(
      readings[readings.length - 1].timestamp
    ).getTime();

    const forecast = Array.from({ length: horizon }, (_, i) => {
      const timestamp = lastTimestamp + (i + 1) * 60000;
      return {
        timestamp,
        time: new Date(timestamp).toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
        }),
        predictedPower: Math.max(
          0,
          model.predict(latest.x + i + 1)
        ),
      };
    });

    const chartData = [
      ...readings.slice(-30).map((r) => ({
        time: new Date(r.timestamp).toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
        }),
        actualPower: Number(r.power),
        predictedPower: null,
      })),
      ...forecast.map((p) => ({
        time: p.time,
        actualPower: null,
        predictedPower: Number(p.predictedPower.toFixed(3)),
      })),
    ];

    const averagePower =
      points.reduce((s, p) => s + p.y, 0) / points.length;
    const stdDev = Math.sqrt(
      points.reduce((s, p) => s + (p.y - averagePower) ** 2, 0) /
        points.length
    );

    const anomalies = points.filter(
      (p) =>
        stdDev > 0 && Math.abs(p.y - averagePower) > 2 * stdDev
    ).length;

    const predictedEnergy = forecast.reduce(
      (sum, p) => sum + p.predictedPower / 60,
      0
    );

    return {
      latestPower: latest.y,
      predictedPower: forecast[forecast.length - 1].predictedPower,
      predictedEnergy,
      mae,
      rmse,
      anomalies,
      forecast,
      chartData,
    };
  }, [readings, horizon]);

  const cardStyle = {
    background: "var(--card-bg, #fff)",
    border: "1px solid var(--border-color, #e5e7eb)",
    borderRadius: "12px",
    padding: "18px",
    minWidth: 0,
  };

  const valueStyle = {
    fontSize: "25px",
    fontWeight: 700,
    marginTop: "10px",
  };

  return (
    <section className="data-section">
      <div className="section-header">
        <div>
          <h2>Energy Predictions</h2>
          <p>Forecast future power consumption from historical readings.</p>
        </div>
      </div>

      <div style={{ ...cardStyle, marginBottom: "20px" }}>
        <div className="filter-controls">
          <div className="filter-group">
            <label>Select device</label>
            <select
              value={deviceId}
              onChange={(e) => setDeviceId(e.target.value)}
            >
              <option value="">Choose a device</option>
              {devices.map((device) => (
                <option key={device.id} value={device.id}>
                  {device.device_name}
                </option>
              ))}
            </select>
          </div>

          <div className="filter-group">
            <label>Forecast horizon</label>
            <select
              value={horizon}
              onChange={(e) => setHorizon(Number(e.target.value))}
            >
              <option value={5}>Next 5 minutes</option>
              <option value={10}>Next 10 minutes</option>
              <option value={30}>Next 30 minutes</option>
            </select>
          </div>
        </div>
      </div>

      {!deviceId ? (
        <div className="empty-state">
          <h3>Select a device</h3>
          <p>Choose a registered device to view its predictions.</p>
        </div>
      ) : !result ? (
        <div className="empty-state">
          <h3>Insufficient historical data</h3>
          <p>
            At least 10 valid readings and enough test readings are required.
          </p>
        </div>
      ) : (
        <>
          <div className="metrics-grid">
            <MetricCard
              icon="⚡"
              tone="power"
              title="Latest power"
              value={`${result.latestPower.toFixed(3)} W`}
            />
            <MetricCard
              icon="↗"
              tone="voltage"
              title={`Forecast power (${horizon} min)`}
              value={`${result.predictedPower.toFixed(3)} W`}
            />
            <MetricCard
              icon="◴"
              tone="energy"
              title="Estimated additional energy"
              value={`${result.predictedEnergy.toFixed(4)} Wh`}
            />
            <MetricCard
              icon="◎"
              tone="current"
              title="Test MAE"
              value={`${result.mae.toFixed(3)} W`}
            />
          </div>

          <section className="panel">
            <div className="panel-header">
              <h3>Actual vs Predicted power</h3>
              <p>Historical readings and estimated future power.</p>
            </div>

            <div style={{ width: "100%", height: 340 }}>
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={result.chartData}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="time" />
                  <YAxis />
                  <Tooltip />
                  <Legend />
                  <Line
                    type="monotone"
                    dataKey="actualPower"
                    name="Actual power (W)"
                    stroke={CHART_COLORS.power}
                    dot={false}
                    connectNulls={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="predictedPower"
                    name="Predicted power (W)"
                    stroke="#12b886"
                    strokeDasharray="5 4"
                    dot={false}
                    connectNulls={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </section>

                              <section className="panel">
            <div className="panel-header">
              <h3>Actual vs Predicted Energy Consumption</h3>
              <p>
                Compare historical energy consumption with estimated future
                energy consumption.
              </p>
            </div>

            <div style={{ width: "100%", height: 340 }}>
              <ResponsiveContainer width="100%" height="100%">
                <LineChart
                  data={[
                    ...readings.slice(-30).map((point, index, arr) => ({
                      time: new Date(point.timestamp).toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                      }),
                      actualEnergy:
                        index === 0
                          ? 0
                          : arr
                              .slice(1, index + 1)
                              .reduce((sum, current, i) => {
                                const previous = arr[i];
                                const hours =
                                  (current.timestamp - previous.timestamp) /
                                  3600000;

                                return (
                                  sum +
                                  ((current.power + previous.power) / 2) * hours
                                );
                              }, 0),
                      predictedEnergy: null,
                    })),
                    ...result.forecast.map((point, index) => ({
                      time: point.time,
                      actualEnergy: null,
                      predictedEnergy: result.forecast
                        .slice(0, index + 1)
                        .reduce(
                          (sum, item) => sum + item.predictedPower / 60,
                          0
                        ),
                    })),
                  ]}
                >
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="time" />
                  <YAxis
                    label={{
                      value: "Energy (Wh)",
                      angle: -90,
                      position: "insideLeft",
                    }}
                  />
                  <Tooltip />
                  <Legend />
                  <Line
                    type="monotone"
                    dataKey="actualEnergy"
                    name="Actual Energy (Wh)"
                    stroke="#f59e0b"
                    dot={false}
                    connectNulls={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="predictedEnergy"
                    name="Predicted Energy (Wh)"
                    stroke="#12b886"
                    strokeDasharray="5 4"
                    dot={true}
                    connectNulls={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </section>

          <div className="charts-grid">
            <section className="panel">
              <div className="panel-header">
                <h3>Model evaluation</h3>
              </div>
              <p>Mean Absolute Error (MAE): {result.mae.toFixed(4)} W</p>
              <p>Root Mean Squared Error (RMSE): {result.rmse.toFixed(4)} W</p>
              <p>
                These errors are calculated on later readings held out from
                the initial fit.
              </p>
            </section>

            <section className="panel">
              <div className="panel-header">
                <h3>Unusual consumption</h3>
              </div>
              <p>Potentially unusual readings: {result.anomalies}</p>
              <p>
                This simple indicator flags readings more than two standard
                deviations from the historical mean. It does not prove a fault.
              </p>
            </section>
          </div>

          <section className="panel">
            <div className="panel-header">
              <h3>Forecast details</h3>
            </div>
            <div className="table-container">
              <table>
                <thead>
                  <tr>
                    <th>Forecast time</th>
                    <th>Predicted power (W)</th>
                    <th>Cumulative predicted energy (Wh)</th>
                  </tr>
                </thead>
                <tbody>
                  {result.forecast.map((point) => (
                    <tr key={point.timestamp}>
                      <td>{new Date(point.timestamp).toLocaleString()}</td>
                      <td>{point.predictedPower.toFixed(3)}</td>
                      <td>{result.forecast.slice(0, result.forecast.indexOf(point) + 1).reduce((sum, item) => sum + item.predictedPower / 60, 0).toFixed(4)}
</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </section>
  );
}

// =========================================================
// MAIN APP
// =========================================================

function App() {
  // ---------------------------------------------------------
  // STATE
  // ---------------------------------------------------------

  // Current page and data loaded from the Flask backend.
  const [activePage, setActivePage] = useState("Dashboard");
  const [devices, setDevices] = useState([]);
  const [deregisteredDevices, setDeregisteredDevices] = useState([]);
  const [sensorData, setSensorData] = useState([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState(null);

  // Monitoring page filters.
  const [filterDeviceId, setFilterDeviceId] = useState("");
  const [startDateTime, setStartDateTime] = useState("");
  const [endDateTime, setEndDateTime] = useState("");

  // Analytics page filters.
  const [analyticsDeviceId, setAnalyticsDeviceId] = useState("");
  const [analyticsStartDateTime, setAnalyticsStartDateTime] = useState("");
  const [analyticsEndDateTime, setAnalyticsEndDateTime] = useState("");
  const [selectedGraph, setSelectedGraph] = useState("power-time");

  // Dialog visibility and form values.
  const [showAddDevice, setShowAddDevice] = useState(false);
  const [showCaptureDialog, setShowCaptureDialog] = useState(false);
  const [captureDeviceId, setCaptureDeviceId] = useState("");
  const [showDeregisterDialog, setShowDeregisterDialog] = useState(false);
  const [deregisterDeviceId, setDeregisterDeviceId] = useState("");
  const [deviceName, setDeviceName] = useState("");
  const [voltageRating, setVoltageRating] = useState("");
  const [currentRating, setCurrentRating] = useState("");

  // Loading / error / connection state.
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [lastUpdated, setLastUpdated] = useState(null);

  // Light or dark theme (remembered between visits).
  const [theme, setTheme] = useState(() => {
    try {
      return localStorage.getItem("theme") || "light";
    } catch {
      return "light";
    }
  });

  // Keeps the latest filters available to the background refresh timer.
  const filtersRef = useRef({ deviceId: "", start: "", end: "" });

  // ---------------------------------------------------------
  // THEME
  // ---------------------------------------------------------

  // Apply the theme to the page and remember it.
  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    try {
      localStorage.setItem("theme", theme);
    } catch {
      // Storage may be unavailable; the theme still works for this session.
    }
  }, [theme]);

  // ---------------------------------------------------------
  // FETCH DEVICES
  // ---------------------------------------------------------

  const fetchDevices = async () => {
    try {
      const response = await fetch(`${API}/devices`);
      if (!response.ok) throw new Error("Failed to fetch devices");
      setDevices(await response.json());
    } catch (err) {
      setError("Unable to connect to backend.");
    }
  };

  // Fetch devices that were deregistered and can be restored.
  const fetchDeregisteredDevices = async () => {
    try {
      const response = await fetch(`${API}/devices/deregistered`);
      if (!response.ok) {
        throw new Error("Failed to fetch deregistered devices");
      }
      setDeregisteredDevices(await response.json());
    } catch (err) {
      console.error("Unable to fetch deregistered devices:", err);
    }
  };

  // ---------------------------------------------------------
  // FETCH SENSOR DATA
  // ---------------------------------------------------------

  // Load readings using the current filters.
  // `silent` is used by the background refresh so the UI does not flash.
  const fetchSensorData = async (silent = false) => {
    const { deviceId, start, end } = filtersRef.current;

    try {
      if (!silent) setLoading(true);

      const response = await fetch(buildSensorUrl(deviceId, start, end));
      if (!response.ok) throw new Error("Failed to fetch sensor data");

      setSensorData(await response.json());
      setError("");
      setLastUpdated(new Date());
    } catch (err) {
      setError("Unable to connect to backend.");
    } finally {
      if (!silent) setLoading(false);
    }
  };

  // Keep the refresh timer in sync with the filters currently applied.
  useEffect(() => {
    filtersRef.current = {
      deviceId: filterDeviceId,
      start: startDateTime,
      end: endDateTime,
    };
  }, [filterDeviceId, startDateTime, endDateTime]);

  // ---------------------------------------------------------
  // INITIAL DATA LOAD + AUTO REFRESH
  // ---------------------------------------------------------

  useEffect(() => {
    // Load the device lists and readings when the page first opens.
    fetchDevices();
    fetchDeregisteredDevices();
    fetchSensorData();

    // Refresh readings in the background while the app is open.
    const interval = setInterval(() => {
      fetchSensorData(true);
    }, REFRESH_INTERVAL);

    // Stop the timer when leaving the page to avoid a lingering interval.
    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---------------------------------------------------------
  // DEVICE ACTIONS
  // ---------------------------------------------------------

  // Register a device and store its declared voltage/current ratings.
  const handleAddDevice = async (event) => {
    event.preventDefault();

    if (!deviceName || !voltageRating || !currentRating) {
      alert("Please fill in all device details.");
      return;
    }

    try {
      const response = await fetch(`${API}/devices`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          device_name: deviceName,
          voltage_rating: Number(voltageRating),
          current_rating: Number(currentRating),
        }),
      });

      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Failed to add device");

      setDeviceName("");
      setVoltageRating("");
      setCurrentRating("");
      setShowAddDevice(false);
      setSelectedDeviceId(data.device_id);
      await fetchDevices();
    } catch (err) {
      alert(err.message);
    }
  };

  // Remove a device from the dashboard using the backend DELETE endpoint.
  const handleDeregisterDevice = async () => {
    if (!deregisterDeviceId) {
      alert("Please select a device.");
      return;
    }

    const confirmed = window.confirm(
      "Are you sure you want to deregister this device?"
    );
    if (!confirmed) return;

    try {
      const response = await fetch(`${API}/devices/${deregisterDeviceId}`, {
        method: "DELETE",
      });
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Failed to deregister device.");
      }

      // Remove the deregistered device from the local list immediately.
      setDevices((previous) =>
        previous.filter(
          (device) => Number(device.id) !== Number(deregisterDeviceId)
        )
      );

      if (Number(selectedDeviceId) === Number(deregisterDeviceId)) {
        setSelectedDeviceId(null);
      }

      setDeregisterDeviceId("");
      setShowDeregisterDialog(false);
      await fetchDeregisteredDevices();
      alert("Device deregistered successfully.");
    } catch (err) {
      alert(err.message);
    }
  };

  // Restore an existing device using its original database ID.
  const handleReregisterDevice = async (deviceId) => {
    try {
      const response = await fetch(`${API}/devices/${deviceId}/register`, {
        method: "POST",
      });
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Failed to re-register device.");
      }

      await fetchDevices();
      await fetchDeregisteredDevices();
      alert("Device re-registered successfully.");
    } catch (err) {
      alert(err.message);
    }
  };

  // ---------------------------------------------------------
  // LOADING DATA FOR A DEVICE
  // ---------------------------------------------------------

  // Load readings for one device and open the Monitoring page.
  const handleViewData = async (deviceId) => {
    try {
      setLoading(true);
      setError("");

      const response = await fetch(buildSensorUrl(deviceId));
      if (!response.ok) throw new Error("Failed to fetch device sensor data");

      setSensorData(await response.json());
      setSelectedDeviceId(Number(deviceId));
      setFilterDeviceId(String(deviceId));
      setStartDateTime("");
      setEndDateTime("");
      setActivePage("Monitoring");
    } catch (err) {
      setError("Unable to load device data.");
    } finally {
      setLoading(false);
    }
  };

  // Select a registered device and show its readings on the Dashboard.
  // This only fetches existing readings; it does not start or stop capture on the BeagleBone.
  const loadDeviceForDashboard = async (deviceId) => {
    const device = devices.find((item) => Number(item.id) === Number(deviceId));

    if (!device) {
      alert("Please select a registered device.");
      return;
    }

    try {
      setLoading(true);
      setError("");

      const response = await fetch(buildSensorUrl(device.id));
      if (!response.ok) throw new Error("Failed to fetch data for this device.");

      setSensorData(await response.json());
      setSelectedDeviceId(Number(device.id));
      setFilterDeviceId(String(device.id));
      setStartDateTime("");
      setEndDateTime("");
      setShowCaptureDialog(false);
      setActivePage("Dashboard");
    } catch (err) {
      alert(err.message);
    } finally {
      setLoading(false);
    }
  };

  // Used by the "Capture data" dialog.
  const handleCaptureDevice = () => loadDeviceForDashboard(captureDeviceId);

  // ---------------------------------------------------------
  // MONITORING FILTERS
  // ---------------------------------------------------------

  // Apply device and date/time filters to the Monitoring data.
  const handleApplyFilter = async () => {
    if (!filterDeviceId) {
      alert("Please select a device.");
      return;
    }

    if (startDateTime && endDateTime && startDateTime > endDateTime) {
      alert("Start date/time cannot be after end date/time.");
      return;
    }

    try {
      setLoading(true);
      setError("");

      const response = await fetch(
        buildSensorUrl(filterDeviceId, startDateTime, endDateTime)
      );
      if (!response.ok) throw new Error("Failed to fetch filtered sensor data");

      setSensorData(await response.json());
      setSelectedDeviceId(Number(filterDeviceId));
      setActivePage("Monitoring");
    } catch (err) {
      setError("Unable to load filtered sensor data.");
    } finally {
      setLoading(false);
    }
  };

  // Restore the unfiltered sensor-data list.
  // The refresh ref is updated first so the reload uses no filters.
  const handleClearFilter = async () => {
    filtersRef.current = { deviceId: "", start: "", end: "" };
    setFilterDeviceId("");
    setSelectedDeviceId(null);
    setStartDateTime("");
    setEndDateTime("");
    await fetchSensorData();
  };

  // "View all devices" does the same as clearing the filter.
  const handleViewAllData = handleClearFilter;

  // ---------------------------------------------------------
  // DERIVED DATA: ANALYTICS
  // ---------------------------------------------------------

  // Readings after applying the Analytics filters, oldest first.
  const analyticsData = useMemo(() => {
    let data = [...sensorData];

    if (analyticsDeviceId) {
      data = data.filter(
        (reading) => reading.device_id === Number(analyticsDeviceId)
      );
    }

    if (analyticsStartDateTime) {
      const start = new Date(analyticsStartDateTime).getTime();
      data = data.filter(
        (reading) => new Date(reading.timestamp).getTime() >= start
      );
    }

    if (analyticsEndDateTime) {
      const end = new Date(analyticsEndDateTime).getTime();
      data = data.filter(
        (reading) => new Date(reading.timestamp).getTime() <= end
      );
    }

    return data.sort(
      (a, b) => new Date(a.timestamp) - new Date(b.timestamp)
    );
  }, [sensorData, analyticsDeviceId, analyticsStartDateTime, analyticsEndDateTime]);

  // Numeric versions of each reading, ready for the charts.
  const graphData = useMemo(
    () =>
      analyticsData.map((reading) => ({
        ...reading,
        time: new Date(reading.timestamp).toLocaleString(),
        shortTime: new Date(reading.timestamp).toLocaleTimeString(),
        device: reading.device_name,
        voltageValue: Number(reading.voltage),
        currentValue: Number(reading.current),
        powerValue: Number(reading.power),
        energyValue: Number(reading.energy),
        temperatureValue: Number(reading.temperature),
        humidityValue: Number(reading.humidity),
      })),
    [analyticsData]
  );

  // Total energy per device for the bar chart.
  const deviceEnergyData = useMemo(() => {
    const totals = {};

    analyticsData.forEach((reading) => {
      const name = reading.device_name;
      totals[name] = (totals[name] || 0) + Number(reading.energy);
    });

    return Object.entries(totals).map(([device, energy]) => ({
      device,
      energy: Number(energy.toFixed(4)),
    }));
  }, [analyticsData]);

  // ---------------------------------------------------------
  // DERIVED DATA: DASHBOARD + MONITORING
  // ---------------------------------------------------------

  const selectedDevice = devices.find(
    (device) => Number(device.id) === Number(selectedDeviceId)
  );

  // Newest reading in the list (backend returns newest first).
  const latestReading = sensorData.length > 0 ? sensorData[0] : null;

  // Readings of the selected device only.
  const dashboardReadings = useMemo(
    () =>
      selectedDeviceId
        ? sensorData.filter(
            (reading) => Number(reading.device_id) === Number(selectedDeviceId)
          )
        : [],
    [sensorData, selectedDeviceId]
  );

  // Newest reading of the selected device.
  const dashboardReading = dashboardReadings[0] || null;

  // Averages for the selected device.
  const dashboardAverages = useMemo(
    () => computeAverages(dashboardReadings),
    [dashboardReadings]
  );

  // Monitoring summary uses all readings currently displayed
  // (including any device and time-range filter applied).
  const monitoringAverages = useMemo(
    () => computeAverages(sensorData),
    [sensorData]
  );

  // Latest readings of the selected device in time order, for trend charts.
  const trendData = useMemo(
    () =>
      dashboardReadings
        .slice(0, TREND_POINTS)
        .reverse()
        .map((reading) => ({
          shortTime: new Date(reading.timestamp).toLocaleTimeString(),
          powerValue: Number(reading.power),
          voltageValue: Number(reading.voltage),
          currentValue: Number(reading.current),
        })),
    [dashboardReadings]
  );

  // Readings that crossed a threshold (used by the Alerts page and sidebar badge).
  const alertReadings = useMemo(
    () =>
      sensorData.filter(
        (reading) => reading.status && reading.status !== "NORMAL"
      ),
    [sensorData]
  );

  // ---------------------------------------------------------
  // DASHBOARD PAGE
  // ---------------------------------------------------------

  // Rendered as a function (not a component) so inputs never lose focus on refresh.
  const renderDashboard = () => (
    <>
      {/* Alert banner when the selected device reports an abnormal status. */}
      {dashboardReading &&
        dashboardReading.status &&
        dashboardReading.status !== "NORMAL" && (
          <div
            className={`dashboard-alert dashboard-alert-${String(
              dashboardReading.status
            ).toLowerCase()}`}
          >
            <div className="dashboard-alert-icon">
              {dashboardReading.status === "CRITICAL" ? "!" : "⚠"}
            </div>
            <div className="dashboard-alert-content">
              <strong>{dashboardReading.status}</strong>
              <span>
                {dashboardReading.device_name} is currently reporting an
                abnormal condition.
              </span>
              <div className="dashboard-alert-values">
                <span>
                  Power: <strong>{dashboardReading.power} W</strong>
                </span>
                <span>
                  Energy: <strong>{dashboardReading.energy} Wh</strong>
                </span>
              </div>
            </div>
          </div>
        )}

      <section className="section">
        <div className="section-header">
          <div>
            <h2>Energy monitoring</h2>
            <p>
              Capture and monitor actual energy consumption from a connected DC
              device.
            </p>
          </div>

          <div className="header-actions">
            <button
              className="secondary-button"
              onClick={() => setShowAddDevice(true)}
            >
              Manage devices
            </button>
            <button
              className="primary-button"
              onClick={() => {
                setCaptureDeviceId("");
                setShowCaptureDialog(true);
              }}
            >
              + Capture data
            </button>
          </div>
        </div>

        {/* Overview of the fleet: always visible. */}
        <div className="overview-strip">
          <div className="overview-item">
            <span>Registered devices</span>
            <strong>{devices.length}</strong>
          </div>
          <div className="overview-item">
            <span>Deregistered</span>
            <strong>{deregisteredDevices.length}</strong>
          </div>
          <div className="overview-item">
            <span>Readings loaded</span>
            <strong>{sensorData.length}</strong>
          </div>
          <div className="overview-item">
            <span>Open alerts</span>
            <strong className={alertReadings.length > 0 ? "text-danger" : ""}>
              {alertReadings.length}
            </strong>
          </div>
        </div>

        {!selectedDeviceId ? (
          <div className="dashboard-welcome-card">
            <div className="dashboard-welcome-icon">⚡</div>
            <h3>Pick a device to start monitoring</h3>
            <p>
              Choose one of your registered devices below, or register a new DC
              device to see its live readings.
            </p>
          </div>
        ) : (
          <>
            {/* Selected device header with its declared ratings. */}
            <div className="dashboard-device-bar">
              <div>
                <span>Selected device</span>
                <strong>
                  {selectedDevice?.device_name || "Unknown device"}
                </strong>
              </div>

              <div className="dashboard-device-rating">
                <span>
                  Rating: {selectedDevice?.voltage_rating ?? "--"} V /{" "}
                  {selectedDevice?.current_rating ?? "--"} A
                </span>
                {dashboardReading && (
                  <StatusBadge status={dashboardReading.status} />
                )}
              </div>
            </div>

            {!dashboardReading ? (
              <div className="dashboard-waiting-card">
                <div className="dashboard-waiting-icon">◌</div>
                <h3>Waiting for sensor data</h3>
                <p>No readings have been received from this device yet.</p>
                <span>
                  The dashboard will display values when actual readings are
                  received from the BeagleBone.
                </span>
              </div>
            ) : (
              <>
                {/* Key averages. */}
                <section className="metrics-grid">
                  <MetricCard
                    icon="⚡"
                    tone="voltage"
                    title="Average voltage"
                    value={`${formatAverage(dashboardAverages?.voltage)} V`}
                  />
                  <MetricCard
                    icon="↯"
                    tone="current"
                    title="Average current"
                    value={`${formatAverage(dashboardAverages?.current)} A`}
                  />
                  <MetricCard
                    icon="◈"
                    tone="power"
                    title="Average power"
                    value={`${formatAverage(dashboardAverages?.power)} W`}
                  />
                  <MetricCard
                    icon="◴"
                    tone="energy"
                    title="Total energy"
                    value={`${dashboardReading.energy} Wh`}
                  />
                </section>

                {/* Latest reading compared with the device's rating. */}
                <section className="panel">
                  <div className="panel-header">
                    <h3>Load against rating</h3>
                    <p>Latest reading compared with the declared device rating</p>
                  </div>
                  <div className="rating-grid">
                    <RatingBar
                      label="Voltage"
                      value={Number(dashboardReading.voltage)}
                      rating={Number(selectedDevice?.voltage_rating)}
                      unit="V"
                    />
                    <RatingBar
                      label="Current"
                      value={Number(dashboardReading.current)}
                      rating={Number(selectedDevice?.current_rating)}
                      unit="A"
                    />
                  </div>
                </section>

                {/* Live trend charts. */}
                <section className="charts-grid">
                  <TrendChart
                    title="Power trend"
                    subtitle={`Last ${trendData.length} readings`}
                    theme={theme}
                    data={trendData}
                    series={[
                      {
                        key: "powerValue",
                        name: "Power (W)",
                        color: CHART_COLORS.power,
                      },
                    ]}
                    area
                  />
                  <TrendChart
                    title="Voltage and current"
                    subtitle={`Last ${trendData.length} readings`}
                    theme={theme}
                    data={trendData}
                    series={[
                      {
                        key: "voltageValue",
                        name: "Voltage (V)",
                        color: CHART_COLORS.voltage,
                      },
                      {
                        key: "currentValue",
                        name: "Current (A)",
                        color: CHART_COLORS.current,
                      },
                    ]}
                  />
                </section>

                {/* Environment readings. */}
                <section className="environment-section">
                  <EnvironmentCard
                    title="Average temperature"
                    value={`${formatAverage(dashboardAverages?.temperature)} °C`}
                  />
                  <EnvironmentCard
                    title="Average humidity"
                    value={`${formatAverage(dashboardAverages?.humidity)} %`}
                  />
                  <EnvironmentCard
                    title="Current status"
                    value={dashboardReading.status || "NORMAL"}
                  />
                </section>

                <SensorTable
                  data={[dashboardReading]}
                  loading={false}
                  description="Latest actual reading from the selected device"
                />
              </>
            )}
          </>
        )}
      </section>

      {/* Registered devices: select one to open it on the dashboard. */}
      <section className="section">
        <div className="section-header">
          <div>
            <h2>Registered devices</h2>
            <p>Select a device to view it here, or open its full history.</p>
          </div>
        </div>

        {devices.length === 0 ? (
          <div className="empty-state">
            <div className="empty-icon">◌</div>
            <h3>No devices registered</h3>
            <p>Register a DC device to start collecting readings.</p>
          </div>
        ) : (
          <div className="device-grid">
            {devices.map((device) => (
              <div
                key={device.id}
                className={`device-card ${
                  Number(device.id) === Number(selectedDeviceId)
                    ? "selected"
                    : ""
                }`}
              >
                <div className="device-card-top">
                  <div className="device-card-icon">⚡</div>
                  <div>
                    <strong>{device.device_name}</strong>
                    <span>ID {device.id}</span>
                  </div>
                </div>

                <div className="device-card-ratings">
                  <div>
                    <span>Voltage</span>
                    <strong>{device.voltage_rating} V</strong>
                  </div>
                  <div>
                    <span>Current</span>
                    <strong>{device.current_rating} A</strong>
                  </div>
                </div>

                <div className="device-card-actions">
                  <button
                    className="primary-button"
                    onClick={() => loadDeviceForDashboard(device.id)}
                  >
                    Show on dashboard
                  </button>
                  <button
                    className="secondary-button"
                    onClick={() => handleViewData(device.id)}
                  >
                    Open history
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </>
  );

  // ---------------------------------------------------------
  // MONITORING PAGE
  // ---------------------------------------------------------

  const renderMonitoring = () => (
    <>
      <section className="filter-section">
        <div className="filter-header">
          <div>
            <h2>Monitoring filters</h2>
            <p>Select a device and time range to view its sensor data</p>
          </div>
        </div>

        <div className="filter-controls">
          <div className="filter-group">
            <label>Device</label>
            <select
              value={filterDeviceId}
              onChange={(event) => setFilterDeviceId(event.target.value)}
            >
              <option value="">Select device</option>
              {devices.map((device) => (
                <option key={device.id} value={device.id}>
                  {device.device_name}
                </option>
              ))}
            </select>
          </div>

          <div className="filter-group">
            <label>Start date & time</label>
            <input
              type="datetime-local"
              value={startDateTime}
              onChange={(event) => setStartDateTime(event.target.value)}
            />
          </div>

          <div className="filter-group">
            <label>End date & time</label>
            <input
              type="datetime-local"
              value={endDateTime}
              onChange={(event) => setEndDateTime(event.target.value)}
            />
          </div>

          <div className="filter-actions">
            <button className="primary-button" onClick={handleApplyFilter}>
              Apply filter
            </button>
            <button className="secondary-button" onClick={handleClearFilter}>
              Clear
            </button>
          </div>
        </div>
      </section>

      {selectedDevice && (
        <div className="selected-device-bar">
          <div>
            <span>Viewing data for</span>
            <strong>{selectedDevice.device_name}</strong>
          </div>
          <button className="secondary-button" onClick={handleViewAllData}>
            View all devices
          </button>
        </div>
      )}

      <section className="metrics-grid">
        <MetricCard
          icon="⚡"
          tone="voltage"
          title="Average voltage"
          value={`${formatAverage(monitoringAverages?.voltage)} V`}
        />
        <MetricCard
          icon="↯"
          tone="current"
          title="Average current"
          value={`${formatAverage(monitoringAverages?.current)} A`}
        />
        <MetricCard
          icon="◈"
          tone="power"
          title="Average power"
          value={`${formatAverage(monitoringAverages?.power)} W`}
        />
        <MetricCard
          icon="◴"
          tone="energy"
          title="Total energy"
          value={latestReading ? `${latestReading.energy} Wh` : "--"}
        />
      </section>

      <section className="environment-section">
        <EnvironmentCard
          title="Average temperature"
          value={`${formatAverage(monitoringAverages?.temperature)} °C`}
        />
        <EnvironmentCard
          title="Average humidity"
          value={`${formatAverage(monitoringAverages?.humidity)} %`}
        />
        <EnvironmentCard
          title="Active device"
          value={selectedDevice ? selectedDevice.device_name : "All devices"}
        />
      </section>

      <SensorTable
        data={sensorData}
        loading={loading}
        description="Actual readings received from the selected device"
      />
    </>
  );

  // ---------------------------------------------------------
  // ANALYTICS PAGE
  // ---------------------------------------------------------

  const renderAnalytics = () => (
    <>
      <section className="analytics-filter-section">
        <div className="filter-header">
          <div>
            <h2>Analytics controls</h2>
            <p>
              Choose a device, time range, and graph to analyze actual sensor
              data.
            </p>
          </div>
        </div>

        <div className="analytics-controls">
          <div className="filter-group">
            <label>Device</label>
            <select
              value={analyticsDeviceId}
              onChange={(event) => setAnalyticsDeviceId(event.target.value)}
            >
              <option value="">All devices</option>
              {devices.map((device) => (
                <option key={device.id} value={device.id}>
                  {device.device_name}
                </option>
              ))}
            </select>
          </div>

          <div className="filter-group">
            <label>Start date & time</label>
            <input
              type="datetime-local"
              value={analyticsStartDateTime}
              onChange={(event) => setAnalyticsStartDateTime(event.target.value)}
            />
          </div>

          <div className="filter-group">
            <label>End date & time</label>
            <input
              type="datetime-local"
              value={analyticsEndDateTime}
              onChange={(event) => setAnalyticsEndDateTime(event.target.value)}
            />
          </div>

          <div className="filter-group graph-selector">
            <label>Select graph</label>
            <select
              value={selectedGraph}
              onChange={(event) => setSelectedGraph(event.target.value)}
            >
              {Object.entries(ALL_GRAPHS).map(([key, graph]) => (
                <option key={key} value={key}>
                  {graph.title}
                </option>
              ))}
            </select>
          </div>
        </div>
      </section>

      <section className="analytics-info">
        <div>
          <span>Selected device</span>
          <strong>
            {analyticsDeviceId
              ? devices.find(
                  (device) => device.id === Number(analyticsDeviceId)
                )?.device_name || "Unknown"
              : "All devices"}
          </strong>
        </div>
        <div>
          <span>Available readings</span>
          <strong>{analyticsData.length}</strong>
        </div>
        <div>
          <span>Selected analysis</span>
          <strong>{getGraphTitle(selectedGraph)}</strong>
        </div>
      </section>

      {analyticsData.length === 0 ? (
        <div className="analytics-empty">
          <div className="empty-icon">◌</div>
          <h3>No data available for this analysis</h3>
          <p>
            Select a device or time range containing sensor readings to display
            the graph.
          </p>
        </div>
      ) : (
        <AnalyticsChart
          graphType={selectedGraph}
          data={graphData}
          deviceEnergyData={deviceEnergyData}
          theme={theme}
        />
      )}
    </>
  );

  // ---------------------------------------------------------
  // ALERTS PAGE
  // ---------------------------------------------------------

  // Lists every loaded reading whose status is not NORMAL.
  const renderAlerts = () => (
    <section className="data-section">
      <div className="section-header">
        <div>
          <h2>Threshold alerts</h2>
          <p>
            {alertReadings.length} reading
            {alertReadings.length === 1 ? "" : "s"} outside normal limits in
            the loaded data
          </p>
        </div>
      </div>

      {alertReadings.length === 0 ? (
        <div className="empty-state">
          <div className="empty-icon">✓</div>
          <h3>All readings are normal</h3>
          <p>Warnings and critical readings will be listed here.</p>
        </div>
      ) : (
        <div className="alert-list">
          {alertReadings.slice(0, 50).map((reading) => (
            <div
              key={reading.id}
              className={`alert-item alert-item-${String(
                reading.status
              ).toLowerCase()}`}
            >
              <StatusBadge status={reading.status} />
              <div className="alert-item-main">
                <strong>{reading.device_name}</strong>
                <span>{new Date(reading.timestamp).toLocaleString()}</span>
              </div>
              <div className="alert-item-values">
                <span>{reading.voltage} V</span>
                <span>{reading.current} A</span>
                <span>{reading.power} W</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );

  // ---------------------------------------------------------
  // PAGE ROUTER
  // ---------------------------------------------------------

  const renderPage = () => {
    if (activePage === "Monitoring") return renderMonitoring();
    if (activePage === "Analytics") return renderAnalytics();
    if (activePage === "Alerts") return renderAlerts();

    
    if (activePage === "Predictions") {
       return (
       <PredictionsPage
       devices={devices}
       sensorData={sensorData}
       />
       );
   }

    return renderDashboard();
  };

  // ---------------------------------------------------------
  // RETURN
  // ---------------------------------------------------------

  return (
    <div className="app-container">
      {/* ---------------- SIDEBAR ---------------- */}
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-icon">⚡</div>
          <div>
            <h2>Smart Energy</h2>
            <p>IoT Monitoring</p>
          </div>
        </div>

        <nav className="navigation">
          {NAV_ITEMS.map((item) => (
            <button
              key={item.name}
              type="button"
              className={`nav-item ${
                activePage === item.name ? "active" : ""
              }`}
              onClick={() => setActivePage(item.name)}
            >
              <span className="nav-icon">{item.icon}</span>
              {item.name}
              {item.name === "Alerts" && alertReadings.length > 0 && (
                <span className="nav-badge">{alertReadings.length}</span>
              )}
            </button>
          ))}
        </nav>

        <div className="sidebar-footer">
          <p>IoT Applications & Analytics</p>
        </div>
      </aside>

      {/* ---------------- MAIN CONTENT ---------------- */}
      <main className="main-content">
        <header className="top-header">
          <div>
            <h1>{activePage}</h1>
            <p>{PAGE_SUBTITLES[activePage]}</p>
          </div>

          <div className="header-right">
            {lastUpdated && (
              <span className="last-updated">
                Updated {lastUpdated.toLocaleTimeString()}
              </span>
            )}

            <button
              type="button"
              className="theme-toggle"
              onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
              aria-label="Switch between light and dark theme"
            >
              {theme === "dark" ? "☀ Light" : "☾ Dark"}
            </button>

            {/* Reflects the real connection state. */}
            <div
              className={`connection-status ${error ? "offline" : "online"}`}
            >
              <span className="status-dot"></span>
              {error ? "Backend offline" : "Backend connected"}
            </div>
          </div>
        </header>

        {error && <div className="error-message">{error}</div>}

        {renderPage()}
      </main>

      {/* ---------------- MANAGE DEVICES DIALOG ---------------- */}
      {showAddDevice && (
        <div className="modal-overlay" onClick={() => setShowAddDevice(false)}>
          <div className="modal" onClick={(event) => event.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h2>Manage devices</h2>
                <p>Register, deregister or restore DC devices</p>
              </div>
              <button
                className="close-button"
                onClick={() => setShowAddDevice(false)}
                aria-label="Close"
              >
                ×
              </button>
            </div>

            {/* Register a new device. */}
            <form onSubmit={handleAddDevice}>
              <div className="form-group">
                <label>Device name</label>
                <input
                  type="text"
                  placeholder="e.g. DC Motor"
                  value={deviceName}
                  onChange={(event) => setDeviceName(event.target.value)}
                />
              </div>

              <div className="form-row">
                <div className="form-group">
                  <label>Voltage rating (V)</label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    placeholder="e.g. 12"
                    value={voltageRating}
                    onChange={(event) => setVoltageRating(event.target.value)}
                  />
                </div>

                <div className="form-group">
                  <label>Current rating (A)</label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    placeholder="e.g. 2"
                    value={currentRating}
                    onChange={(event) => setCurrentRating(event.target.value)}
                  />
                </div>
              </div>

              <div className="form-actions">
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => setShowAddDevice(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="primary-button">
                  Register device
                </button>
              </div>
            </form>

            {/* Deregister an existing device. */}
            <div className="modal-section">
              <div className="form-group">
                <label>Deregister existing device</label>
                <select
                  value={deregisterDeviceId}
                  onChange={(event) => setDeregisterDeviceId(event.target.value)}
                >
                  <option value="">Select device</option>
                  {devices.map((device) => (
                    <option key={device.id} value={device.id}>
                      {device.device_name}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                className="danger-button"
                disabled={!deregisterDeviceId}
                onClick={handleDeregisterDevice}
              >
                Deregister device
              </button>
            </div>

            {/* Reactivate an existing device without creating a duplicate. */}
            <div className="modal-section">
              <label className="section-label">Re-register existing device</label>

              {deregisteredDevices.length === 0 ? (
                <p className="muted-text">No deregistered devices available.</p>
              ) : (
                deregisteredDevices.map((device) => (
                  <div className="reregister-row" key={device.id}>
                    <span>
                      {device.device_name} (ID: {device.id})
                    </span>
                    <button
                      type="button"
                      className="primary-button"
                      onClick={() => handleReregisterDevice(device.id)}
                    >
                      Re-register
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* ---------------- CAPTURE DATA DIALOG ---------------- */}
      {showCaptureDialog && (
        <div
          className="modal-overlay"
          onClick={() => setShowCaptureDialog(false)}
        >
          <div className="modal" onClick={(event) => event.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h2>Capture device data</h2>
                <p>Select a registered device to view its readings.</p>
              </div>
              <button
                type="button"
                className="close-button"
                onClick={() => setShowCaptureDialog(false)}
                aria-label="Close"
              >
                ×
              </button>
            </div>

            <div className="form-group">
              <label>Registered device</label>
              <select
                value={captureDeviceId}
                onChange={(event) => setCaptureDeviceId(event.target.value)}
              >
                <option value="">Select device</option>
                {devices.map((device) => (
                  <option key={device.id} value={device.id}>
                    {device.device_name}
                  </option>
                ))}
              </select>
            </div>

            {devices.length === 0 && (
              <p className="muted-text">
                No registered devices are available. Register a device first.
              </p>
            )}

            <div className="form-actions">
              <button
                type="button"
                className="secondary-button"
                onClick={() => setShowCaptureDialog(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="primary-button"
                disabled={!captureDeviceId}
                onClick={handleCaptureDevice}
              >
                Select device
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// =========================================================
// PLACEHOLDER PAGE
// =========================================================

function PlaceholderPage({ title, description }) {
  return (
    <div className="data-section">
      <div className="section-header">
        <div>
          <h2>{title}</h2>
          <p>{description}</p>
        </div>
      </div>

      <div className="empty-state">
        <div className="empty-icon">◌</div>
        <h3>{title} is ready for development</h3>
        <p>
          This section will be implemented after the monitoring and analytics
          stages.
        </p>
      </div>
    </div>
  );
}

// =========================================================
// METRIC CARD
// =========================================================

// `tone` colours the icon (voltage, current, power, energy).
function MetricCard({ icon, title, value, tone = "power" }) {
  return (
    <div className={`metric-card tone-${tone}`}>
      <div className="metric-icon">{icon}</div>
      <div>
        <span>{title}</span>
        <h2>{value}</h2>
      </div>
    </div>
  );
}

// =========================================================
// ENVIRONMENT CARD
// =========================================================

function EnvironmentCard({ title, value }) {
  return (
    <div className="environment-card">
      <span>{title}</span>
      <h2>{value}</h2>
    </div>
  );
}

// =========================================================
// STATUS BADGE
// =========================================================

function StatusBadge({ status }) {
  const label = status || "NORMAL";

  return (
    <span className={`status-badge status-${String(label).toLowerCase()}`}>
      {label}
    </span>
  );
}

// =========================================================
// RATING BAR
// =========================================================

// Shows how close a reading is to the device's declared rating.
function RatingBar({ label, value, rating, unit }) {
  const hasRating = Number.isFinite(rating) && rating > 0;
  const hasValue = Number.isFinite(value);
  const percent = hasRating && hasValue ? (value / rating) * 100 : 0;

  // Turns amber near the limit and red when the rating is exceeded.
  const level = percent > 100 ? "danger" : percent >= 85 ? "warn" : "ok";

  return (
    <div className="rating-bar">
      <div className="rating-bar-top">
        <span>{label}</span>
        <strong>
          {hasValue ? value.toFixed(2) : "--"} {unit}
          <em>
            {" "}
            of {hasRating ? rating : "--"} {unit}
          </em>
        </strong>
      </div>

      <div className="rating-track">
        <div
          className={`rating-fill ${level}`}
          style={{ width: `${Math.min(percent, 100)}%` }}
        />
      </div>

      <div className="rating-bar-bottom">
        {hasRating && hasValue ? `${percent.toFixed(0)}% of rating` : "No rating"}
      </div>
    </div>
  );
}

// =========================================================
// TREND CHART (DASHBOARD)
// =========================================================

// Compact chart of recent readings. Uses an area fill when `area` is set.
function TrendChart({ title, subtitle, data, series, theme, area = false }) {
  const colors = getChartTheme(theme);
  const axisProps = {
    stroke: colors.axis,
    tick: { fill: colors.axis, fontSize: 12 },
    tickLine: false,
  };

  return (
    <div className="chart-card">
      <div className="panel-header">
        <h3>{title}</h3>
        <p>{subtitle}</p>
      </div>

      <div className="mini-chart">
        <ResponsiveContainer width="100%" height="100%">
          {area ? (
            <AreaChart data={data}>
              <defs>
                {series.map((item) => (
                  <linearGradient
                    key={item.key}
                    id={`fill-${item.key}`}
                    x1="0"
                    y1="0"
                    x2="0"
                    y2="1"
                  >
                    <stop offset="0%" stopColor={item.color} stopOpacity={0.35} />
                    <stop offset="100%" stopColor={item.color} stopOpacity={0} />
                  </linearGradient>
                ))}
              </defs>
              <CartesianGrid stroke={colors.grid} strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="shortTime" {...axisProps} minTickGap={32} />
              <YAxis {...axisProps} width={44} />
              <Tooltip
                contentStyle={{
                  background: colors.tooltipBg,
                  border: `1px solid ${colors.tooltipBorder}`,
                  borderRadius: 8,
                  color: colors.tooltipText,
                }}
              />
              {series.map((item) => (
                <Area
                  key={item.key}
                  type="monotone"
                  dataKey={item.key}
                  name={item.name}
                  stroke={item.color}
                  strokeWidth={2}
                  fill={`url(#fill-${item.key})`}
                  isAnimationActive={false}
                />
              ))}
            </AreaChart>
          ) : (
            <LineChart data={data}>
              <CartesianGrid stroke={colors.grid} strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="shortTime" {...axisProps} minTickGap={32} />
              <YAxis {...axisProps} width={44} />
              <Tooltip
                contentStyle={{
                  background: colors.tooltipBg,
                  border: `1px solid ${colors.tooltipBorder}`,
                  borderRadius: 8,
                  color: colors.tooltipText,
                }}
              />
              <Legend />
              {series.map((item) => (
                <Line
                  key={item.key}
                  type="monotone"
                  dataKey={item.key}
                  name={item.name}
                  stroke={item.color}
                  strokeWidth={2}
                  dot={false}
                  isAnimationActive={false}
                />
              ))}
            </LineChart>
          )}
        </ResponsiveContainer>
      </div>
    </div>
  );
}

// =========================================================
// SENSOR TABLE
// =========================================================

function SensorTable({ data, loading, description }) {
  return (
    <section className="data-section">
      <div className="section-header">
        <div>
          <h2>Sensor data</h2>
          <p>{description}</p>
        </div>
      </div>

      {loading ? (
        <div className="empty-state">Loading sensor data...</div>
      ) : data.length === 0 ? (
        <div className="empty-state">
          <div className="empty-icon">◌</div>
          <h3>No sensor readings available</h3>
          <p>
            Sensor readings will appear here when the BeagleBone starts sending
            data.
          </p>
        </div>
      ) : (
        <div className="table-container">
          <table>
            <thead>
              <tr>
                <th>Time</th>
                <th>Device</th>
                <th>Voltage</th>
                <th>Current</th>
                <th>Power</th>
                <th>Energy</th>
                <th>Temperature</th>
                <th>Humidity</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {data.map((reading) => (
                <tr key={reading.id}>
                  <td>{new Date(reading.timestamp).toLocaleString()}</td>
                  <td>{reading.device_name}</td>
                  <td>{reading.voltage} V</td>
                  <td>{reading.current} A</td>
                  <td>{reading.power} W</td>
                  <td>{reading.energy} Wh</td>
                  <td>{reading.temperature} °C</td>
                  <td>{reading.humidity} %</td>
                  <td>
                    <StatusBadge status={reading.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

// =========================================================
// ANALYTICS CHART
// =========================================================

function AnalyticsChart({ graphType, data, deviceEnergyData, theme }) {
  const colors = getChartTheme(theme);
  const isTimeGraph = graphType.endsWith("-time");
  const meta = ALL_GRAPHS[graphType];

  // Shared styling for axes and tooltip.
  const axisProps = {
    stroke: colors.axis,
    tick: { fill: colors.axis, fontSize: 12 },
  };
  const tooltip = (
    <Tooltip
      cursor={{ strokeDasharray: "3 3" }}
      contentStyle={{
        background: colors.tooltipBg,
        border: `1px solid ${colors.tooltipBorder}`,
        borderRadius: 8,
        color: colors.tooltipText,
      }}
    />
  );

  let chart = null;

  // Line chart for the "... vs time" graphs.
  if (TIME_GRAPHS[graphType]) {
    const config = TIME_GRAPHS[graphType];

    chart = (
      <LineChart data={data}>
        <CartesianGrid stroke={colors.grid} strokeDasharray="3 3" />
        <XAxis dataKey="shortTime" {...axisProps} />
        <YAxis
          {...axisProps}
          label={{
            value: config.label,
            angle: -90,
            position: "insideLeft",
            fill: colors.axis,
          }}
        />
        {tooltip}
        <Legend />
        <Line
          type="monotone"
          dataKey={config.dataKey}
          name={config.label}
          stroke={config.color}
          strokeWidth={2}
          dot={true}
        />
      </LineChart>
    );
  }

  // Scatter chart for relationship graphs.
  if (SCATTER_GRAPHS[graphType]) {
    const config = SCATTER_GRAPHS[graphType];

    chart = (
      <ScatterChart>
        <CartesianGrid stroke={colors.grid} />
        <XAxis
          type="number"
          dataKey={config.xKey}
          name={config.xName}
          unit={config.xUnit}
          {...axisProps}
        />
        <YAxis
          type="number"
          dataKey={config.yKey}
          name={config.yName}
          unit={config.yUnit}
          {...axisProps}
        />
        {tooltip}
        <Legend />
        <Scatter name={config.title} data={data} fill={config.color} />
      </ScatterChart>
    );
  }

  // Bar chart for energy by device.
  if (graphType === "energy-device") {
    chart = (
      <BarChart data={deviceEnergyData}>
        <CartesianGrid stroke={colors.grid} strokeDasharray="3 3" />
        <XAxis dataKey="device" {...axisProps} />
        <YAxis
          {...axisProps}
          label={{
            value: "Energy (Wh)",
            angle: -90,
            position: "insideLeft",
            fill: colors.axis,
          }}
        />
        {tooltip}
        <Legend />
        <Bar
          dataKey="energy"
          name="Energy (Wh)"
          fill={CHART_COLORS.energy}
          radius={[6, 6, 0, 0]}
        />
      </BarChart>
    );
  }

  return (
    <section className="analytics-chart-section">
      <div className="analytics-chart-header">
        <div>
          <h2>{meta?.title}</h2>
          <p>{meta?.description}</p>
        </div>
        <span className="data-source-badge">Actual sensor data</span>
      </div>

      <div className="chart-container">
        <ResponsiveContainer width="100%" height="100%">
          {chart}
        </ResponsiveContainer>
      </div>

      <div className="chart-note">
        {isTimeGraph
          ? "X-axis: Time"
          : "The graph uses the actual measurements available for the selected data range."}
      </div>
    </section>
  );
}

export default App;
