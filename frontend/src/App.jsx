import { useEffect, useMemo, useState } from "react";
import {
  ResponsiveContainer,
  LineChart,
  Line,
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

function App() {
  const [activePage, setActivePage] = useState("Dashboard");

  const [devices, setDevices] = useState([]);
  const [sensorData, setSensorData] = useState([]);

  const [selectedDeviceId, setSelectedDeviceId] = useState(null);

  const [filterDeviceId, setFilterDeviceId] = useState("");
  const [startDateTime, setStartDateTime] = useState("");
  const [endDateTime, setEndDateTime] = useState("");

  const [analyticsDeviceId, setAnalyticsDeviceId] = useState("");
  const [analyticsStartDateTime, setAnalyticsStartDateTime] = useState("");
  const [analyticsEndDateTime, setAnalyticsEndDateTime] = useState("");
  const [selectedGraph, setSelectedGraph] = useState(
    "power-time"
  );

  const [showAddDevice, setShowAddDevice] = useState(false);

  const [deviceName, setDeviceName] = useState("");
  const [voltageRating, setVoltageRating] = useState("");
  const [currentRating, setCurrentRating] = useState("");

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // ---------------------------------------------------------
  // FETCH DEVICES
  // ---------------------------------------------------------

  const fetchDevices = async () => {
    try {
      const response = await fetch(
        "http://127.0.0.1:5000/api/devices"
      );

      if (!response.ok) {
        throw new Error("Failed to fetch devices");
      }

      const data = await response.json();

      setDevices(data);
    } catch (err) {
      setError("Unable to connect to backend.");
    }
  };

  // ---------------------------------------------------------
  // FETCH ALL SENSOR DATA
  // ---------------------------------------------------------

  const fetchSensorData = async () => {
    try {
      setLoading(true);

      const response = await fetch(
        "http://127.0.0.1:5000/api/sensor-data"
      );

      if (!response.ok) {
        throw new Error("Failed to fetch sensor data");
      }

      const data = await response.json();

      setSensorData(data);
    } catch (err) {
      setError("Unable to connect to backend.");
    } finally {
      setLoading(false);
    }
  };

  // ---------------------------------------------------------
  // INITIAL DATA LOAD
  // ---------------------------------------------------------

  useEffect(() => {
  fetchDevices();
  fetchSensorData();

  const interval = setInterval(() => {
    fetchSensorData();
  }, 5000);

  return () => clearInterval(interval);
}, []);

  // ---------------------------------------------------------
  // ADD DEVICE
  // ---------------------------------------------------------

  const handleAddDevice = async (event) => {
    event.preventDefault();

    if (!deviceName || !voltageRating || !currentRating) {
      alert("Please fill in all device details.");
      return;
    }

    try {
      const response = await fetch(
        "http://127.0.0.1:5000/api/devices",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            device_name: deviceName,
            voltage_rating: Number(voltageRating),
            current_rating: Number(currentRating),
          }),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.error || "Failed to add device"
        );
      }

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

  // ---------------------------------------------------------
  // VIEW DATA FOR SPECIFIC DEVICE
  // ---------------------------------------------------------

  const handleViewData = async (deviceId) => {
    try {
      setLoading(true);
      setError("");

      const response = await fetch(
        `http://127.0.0.1:5000/api/devices/${deviceId}/sensor-data`
      );

      if (!response.ok) {
        throw new Error(
          "Failed to fetch device sensor data"
        );
      }

      const data = await response.json();

      setSensorData(data);
      setSelectedDeviceId(deviceId);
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

  // ---------------------------------------------------------
  // APPLY MONITORING FILTER
  // ---------------------------------------------------------

  const handleApplyFilter = async () => {
    if (!filterDeviceId) {
      alert("Please select a device.");
      return;
    }

    if (
      startDateTime &&
      endDateTime &&
      startDateTime > endDateTime
    ) {
      alert("Start date/time cannot be after end date/time.");
      return;
    }

    try {
      setLoading(true);
      setError("");

      let url =
        `http://127.0.0.1:5000/api/devices/${filterDeviceId}/sensor-data`;

      const parameters = [];

      if (startDateTime) {
        parameters.push(
          `start=${encodeURIComponent(
            new Date(startDateTime).toISOString()
          )}`
        );
      }

      if (endDateTime) {
        parameters.push(
          `end=${encodeURIComponent(
            new Date(endDateTime).toISOString()
          )}`
        );
      }

      if (parameters.length > 0) {
        url += `?${parameters.join("&")}`;
      }

      const response = await fetch(url);

      if (!response.ok) {
        throw new Error(
          "Failed to fetch filtered sensor data"
        );
      }

      const data = await response.json();

      setSensorData(data);
      setSelectedDeviceId(Number(filterDeviceId));
      setActivePage("Monitoring");
    } catch (err) {
      setError("Unable to load filtered sensor data.");
    } finally {
      setLoading(false);
    }
  };

  // ---------------------------------------------------------
  // CLEAR MONITORING FILTER
  // ---------------------------------------------------------

  const handleClearFilter = async () => {
    setFilterDeviceId("");
    setSelectedDeviceId(null);
    setStartDateTime("");
    setEndDateTime("");

    await fetchSensorData();
  };

  // ---------------------------------------------------------
  // ANALYTICS DATA
  // ---------------------------------------------------------

  const analyticsData = useMemo(() => {
    let data = [...sensorData];

    if (analyticsDeviceId) {
      data = data.filter(
        (reading) =>
          reading.device_id === Number(analyticsDeviceId)
      );
    }

    if (analyticsStartDateTime) {
      const start = new Date(
        analyticsStartDateTime
      ).getTime();

      data = data.filter(
        (reading) =>
          new Date(reading.timestamp).getTime() >= start
      );
    }

    if (analyticsEndDateTime) {
      const end = new Date(
        analyticsEndDateTime
      ).getTime();

      data = data.filter(
        (reading) =>
          new Date(reading.timestamp).getTime() <= end
      );
    }

    return data.sort(
      (a, b) =>
        new Date(a.timestamp) -
        new Date(b.timestamp)
    );
  }, [
    sensorData,
    analyticsDeviceId,
    analyticsStartDateTime,
    analyticsEndDateTime,
  ]);

  // ---------------------------------------------------------
  // ANALYTICS GRAPH DATA
  // ---------------------------------------------------------

  const graphData = useMemo(() => {
    return analyticsData.map((reading) => ({
      ...reading,

      time: new Date(
        reading.timestamp
      ).toLocaleString(),

      shortTime: new Date(
        reading.timestamp
      ).toLocaleTimeString(),

      device: reading.device_name,

      voltageValue: Number(reading.voltage),
      currentValue: Number(reading.current),
      powerValue: Number(reading.power),
      energyValue: Number(reading.energy),
      temperatureValue: Number(
        reading.temperature
      ),
      humidityValue: Number(
        reading.humidity
      ),
    }));
  }, [analyticsData]);

  // ---------------------------------------------------------
  // DEVICE ENERGY SUMMARY
  // ---------------------------------------------------------

  const deviceEnergyData = useMemo(() => {
    const totals = {};

    analyticsData.forEach((reading) => {
      const name = reading.device_name;

      if (!totals[name]) {
        totals[name] = 0;
      }

      totals[name] += Number(reading.energy);
    });

    return Object.entries(totals).map(
      ([device, energy]) => ({
        device,
        energy: Number(energy.toFixed(4)),
      })
    );
  }, [analyticsData]);

  // ---------------------------------------------------------
  // SELECTED DEVICE
  // ---------------------------------------------------------

  const selectedDevice = devices.find(
    (device) => device.id === selectedDeviceId
  );

  // ---------------------------------------------------------
  // LATEST READING
  // ---------------------------------------------------------

  const latestReading =
    sensorData.length > 0
      ? sensorData[0]
      : null;

  const dashboardReading = selectedDeviceId
    ? sensorData.find(
        (reading) =>
          Number(reading.device_id) === Number(selectedDeviceId)
      )
    : null;

  // ---------------------------------------------------------
  // PLACEHOLDER PAGE
  // ---------------------------------------------------------

  const PlaceholderPage = ({
    title,
    description,
  }) => (
    <div className="data-section">

      <div className="section-header">

        <div>
          <h2>{title}</h2>

          <p>{description}</p>
        </div>

      </div>

      <div className="empty-state">

        <div className="empty-icon">
          ◌
        </div>

        <h3>
          {title} is ready for development
        </h3>

        <p>
          This section will be implemented after
          the monitoring and analytics stages.
        </p>

      </div>

    </div>
  );

  // ---------------------------------------------------------
  // DASHBOARD PAGE
  // ---------------------------------------------------------

  const DashboardPage = () => (
    <>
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
                {dashboardReading.device_name} is currently reporting
                an abnormal condition.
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
            <h2>Energy Monitoring</h2>
            <p>
              Capture and monitor actual energy consumption from a
              connected DC device.
            </p>
          </div>

          <button
            className="primary-button"
            onClick={() => setShowAddDevice(true)}
          >
            + Capture Data
          </button>
        </div>

        {!selectedDeviceId ? (
          <div className="dashboard-welcome-card">
            <div className="dashboard-welcome-icon">
              ⚡
            </div>

            <h3>Ready to Capture Data</h3>

            <p>
              Add a DC device to begin monitoring its actual
              sensor readings.
            </p>

            <button
              className="primary-button"
              onClick={() => setShowAddDevice(true)}
            >
              + Capture Data
            </button>
          </div>
        ) : (
          <>
            <div className="dashboard-device-bar">
              <div>
                <span>Selected Device</span>

                <strong>
                  {selectedDevice?.device_name || "Unknown Device"}
                </strong>
              </div>

              <div className="dashboard-device-rating">
                <span>
                  Rating: {selectedDevice?.voltage_rating ?? "--"} V / {" "}
                  {selectedDevice?.current_rating ?? "--"} A
                </span>
              </div>
            </div>

            {!dashboardReading ? (
              <div className="dashboard-waiting-card">
                <div className="dashboard-waiting-icon">
                  ◌
                </div>

                <h3>Waiting for Sensor Data</h3>

                <p>
                  No readings have been received from the selected
                  device yet.
                </p>

                <span>
                  The dashboard will display values when actual
                  readings are received from the BeagleBone.
                </span>
              </div>
            ) : (
              <>
                <section className="metrics-grid">
                  <MetricCard
                    icon="⚡"
                    title="Voltage"
                    value={`${dashboardReading.voltage} V`}
                  />

                  <MetricCard
                    icon="↯"
                    title="Current"
                    value={`${dashboardReading.current} A`}
                  />

                  <MetricCard
                    icon="◈"
                    title="Power"
                    value={`${dashboardReading.power} W`}
                  />

                  <MetricCard
                    icon="◴"
                    title="Energy"
                    value={`${dashboardReading.energy} Wh`}
                  />
                </section>

                <section className="environment-section">
                  <EnvironmentCard
                    title="Temperature"
                    value={`${dashboardReading.temperature} °C`}
                  />

                  <EnvironmentCard
                    title="Humidity"
                    value={`${dashboardReading.humidity} %`}
                  />

                  <EnvironmentCard
                    title="Status"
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
    </>
  );

  // ---------------------------------------------------------
  // MONITORING PAGE
  // ---------------------------------------------------------

  const MonitoringPage = () => (
    <>

      <section className="filter-section">

        <div className="filter-header">

          <div>
            <h2>
              Monitoring Filters
            </h2>

            <p>
              Select a device and time range to view its sensor data
            </p>
          </div>

        </div>


        <div className="filter-controls">

          <div className="filter-group">

            <label>
              Device
            </label>

            <select
              value={filterDeviceId}
              onChange={(event) =>
                setFilterDeviceId(
                  event.target.value
                )
              }
            >

              <option value="">
                Select Device
              </option>

              {devices.map((device) => (

                <option
                  key={device.id}
                  value={device.id}
                >
                  {device.device_name}
                </option>

              ))}

            </select>

          </div>


          <div className="filter-group">

            <label>
              Start Date & Time
            </label>

            <input
              type="datetime-local"
              value={startDateTime}
              onChange={(event) =>
                setStartDateTime(
                  event.target.value
                )
              }
            />

          </div>


          <div className="filter-group">

            <label>
              End Date & Time
            </label>

            <input
              type="datetime-local"
              value={endDateTime}
              onChange={(event) =>
                setEndDateTime(
                  event.target.value
                )
              }
            />

          </div>


          <div className="filter-actions">

            <button
              className="primary-button"
              onClick={handleApplyFilter}
            >
              Apply Filter
            </button>

            <button
              className="secondary-button"
              onClick={handleClearFilter}
            >
              Clear
            </button>

          </div>

        </div>

      </section>


      {selectedDevice && (

        <div className="selected-device-bar">

          <div>

            <span>
              Viewing data for
            </span>

            <strong>
              {selectedDevice.device_name}
            </strong>

          </div>

          <button
            className="secondary-button"
            onClick={handleViewAllData}
          >
            View All Devices
          </button>

        </div>

      )}


      <section className="metrics-grid">

        <MetricCard
          icon="⚡"
          title="Voltage"
          value={
            latestReading
              ? `${latestReading.voltage} V`
              : "--"
          }
        />

        <MetricCard
          icon="↯"
          title="Current"
          value={
            latestReading
              ? `${latestReading.current} A`
              : "--"
          }
        />

        <MetricCard
          icon="◈"
          title="Power"
          value={
            latestReading
              ? `${latestReading.power} W`
              : "--"
          }
        />

        <MetricCard
          icon="◴"
          title="Energy"
          value={
            latestReading
              ? `${latestReading.energy} Wh`
              : "--"
          }
        />

      </section>


      <section className="environment-section">

        <EnvironmentCard
          title="Temperature"
          value={
            latestReading
              ? `${latestReading.temperature} °C`
              : "--"
          }
        />

        <EnvironmentCard
          title="Humidity"
          value={
            latestReading
              ? `${latestReading.humidity} %`
              : "--"
          }
        />

        <EnvironmentCard
          title="Active Device"
          value={
            latestReading
              ? latestReading.device_name
              : "No Data"
          }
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

  const AnalyticsPage = () => (
    <>

      <section className="analytics-filter-section">

        <div className="filter-header">

          <div>

            <h2>
              Analytics Controls
            </h2>

            <p>
              Choose a device, time range, and graph to analyze actual sensor data.
            </p>

          </div>

        </div>


        <div className="analytics-controls">

          <div className="filter-group">

            <label>
              Device
            </label>

            <select
              value={analyticsDeviceId}
              onChange={(event) =>
                setAnalyticsDeviceId(
                  event.target.value
                )
              }
            >

              <option value="">
                All Devices
              </option>

              {devices.map((device) => (

                <option
                  key={device.id}
                  value={device.id}
                >
                  {device.device_name}
                </option>

              ))}

            </select>

          </div>


          <div className="filter-group">

            <label>
              Start Date & Time
            </label>

            <input
              type="datetime-local"
              value={analyticsStartDateTime}
              onChange={(event) =>
                setAnalyticsStartDateTime(
                  event.target.value
                )
              }
            />

          </div>


          <div className="filter-group">

            <label>
              End Date & Time
            </label>

            <input
              type="datetime-local"
              value={analyticsEndDateTime}
              onChange={(event) =>
                setAnalyticsEndDateTime(
                  event.target.value
                )
              }
            />

          </div>


          <div className="filter-group graph-selector">

            <label>
              Select Graph
            </label>

            <select
              value={selectedGraph}
              onChange={(event) =>
                setSelectedGraph(
                  event.target.value
                )
              }
            >

              <option value="power-time">
                Power Consumption vs Time
              </option>

              <option value="energy-time">
                Energy Consumption vs Time
              </option>

              <option value="voltage-time">
                Voltage vs Time
              </option>

              <option value="current-time">
                Current vs Time
              </option>

              <option value="temperature-time">
                Temperature vs Time
              </option>

              <option value="humidity-time">
                Humidity vs Time
              </option>

              <option value="voltage-current">
                Voltage vs Current
              </option>

              <option value="power-temperature">
                Power vs Temperature
              </option>

              <option value="power-humidity">
                Power vs Humidity
              </option>

              <option value="energy-device">
                Energy Consumption by Device
              </option>

            </select>

          </div>

        </div>

      </section>


      <section className="analytics-info">

        <div>

          <span>
            Selected Device
          </span>

          <strong>
            {analyticsDeviceId
              ? devices.find(
                  (device) =>
                    device.id ===
                    Number(analyticsDeviceId)
                )?.device_name || "Unknown"
              : "All Devices"}
          </strong>

        </div>


        <div>

          <span>
            Available Readings
          </span>

          <strong>
            {analyticsData.length}
          </strong>

        </div>


        <div>

          <span>
            Selected Analysis
          </span>

          <strong>
            {getGraphTitle(selectedGraph)}
          </strong>

        </div>

      </section>


      {analyticsData.length === 0 ? (

        <div className="analytics-empty">

          <div className="empty-icon">
            ◌
          </div>

          <h3>
            No data available for this analysis
          </h3>

          <p>
            Select a device or time range containing sensor
            readings to display the graph.
          </p>

        </div>

      ) : (

        <AnalyticsChart
          graphType={selectedGraph}
          data={graphData}
          deviceEnergyData={deviceEnergyData}
        />

      )}

    </>
  );

  // ---------------------------------------------------------
  // MAIN PAGE CONTENT
  // ---------------------------------------------------------

  const renderPage = () => {

    if (activePage === "Dashboard") {
      return <DashboardPage />;
    }

    if (activePage === "Monitoring") {
      return <MonitoringPage />;
    }

    if (activePage === "Analytics") {
      return <AnalyticsPage />;
    }

    if (activePage === "Predictions") {
      return (
        <PlaceholderPage
          title="Predictions"
          description="Future energy consumption forecasting"
        />
      );
    }

    if (activePage === "Alerts") {
      return (
        <PlaceholderPage
          title="Alerts"
          description="Device threshold and anomaly notifications"
        />
      );
    }

    return <DashboardPage />;
  };

  // ---------------------------------------------------------
  // RETURN
  // ---------------------------------------------------------

  return (
    <div className="app-container">

      <aside className="sidebar">

        <div className="brand">

          <div className="brand-icon">
            ⚡
          </div>

          <div>

            <h2>
              Smart Energy
            </h2>

            <p>
              IoT Monitoring
            </p>

          </div>

        </div>


        <nav className="navigation">

          {[
            "Dashboard",
            "Monitoring",
            "Analytics",
            "Predictions",
            "Alerts",
          ].map((item) => (

            <div
              key={item}
              className={`nav-item ${
                activePage === item
                  ? "active"
                  : ""
              }`}
              onClick={() =>
                setActivePage(item)
              }
            >

              <span>

                {item === "Dashboard" && "▣"}
                {item === "Monitoring" && "◉"}
                {item === "Analytics" && "▥"}
                {item === "Predictions" && "⌁"}
                {item === "Alerts" && "⚠"}

              </span>

              {item}

            </div>

          ))}

        </nav>


        <div className="sidebar-footer">

          <p>
            IoT Applications & Analytics
          </p>

        </div>

      </aside>


      <main className="main-content">

        <header className="top-header">

          <div>

            <h1>
              {activePage}
            </h1>

            <p>

              {activePage === "Dashboard"
                ? "Monitor and manage your connected DC devices"
                : activePage === "Monitoring"
                ? "Monitor actual sensor readings from connected devices"
                : activePage === "Analytics"
                ? "Analyze energy consumption and device performance"
                : activePage === "Predictions"
                ? "Forecast future energy consumption"
                : "Monitor device thresholds and abnormal conditions"}

            </p>

          </div>


          <div className="connection-status">

            <span className="status-dot"></span>

            Backend Connected

          </div>

        </header>


        {error && (
          <div className="error-message">
            {error}
          </div>
        )}


        {renderPage()}

      </main>


      {showAddDevice && (

        <div
          className="modal-overlay"
          onClick={() =>
            setShowAddDevice(false)
          }
        >

          <div
            className="modal"
            onClick={(event) =>
              event.stopPropagation()
            }
          >

            <div className="modal-header">

              <div>

                <h2>
                  Add DC Device
                </h2>

                <p>
                  Register a DC device for energy monitoring
                </p>

              </div>

              <button
                className="close-button"
                onClick={() =>
                  setShowAddDevice(false)
                }
              >
                ×
              </button>

            </div>


            <form onSubmit={handleAddDevice}>

              <div className="form-group">

                <label>
                  Device Name
                </label>

                <input
                  type="text"
                  placeholder="e.g. DC Motor"
                  value={deviceName}
                  onChange={(event) =>
                    setDeviceName(
                      event.target.value
                    )
                  }
                />

              </div>


              <div className="form-group">

                <label>
                  Voltage Rating (V)
                </label>

                <input
                  type="number"
                  step="0.1"
                  min="0"
                  placeholder="e.g. 12"
                  value={voltageRating}
                  onChange={(event) =>
                    setVoltageRating(
                      event.target.value
                    )
                  }
                />

              </div>


              <div className="form-group">

                <label>
                  Current Rating (A)
                </label>

                <input
                  type="number"
                  step="0.1"
                  min="0"
                  placeholder="e.g. 2"
                  value={currentRating}
                  onChange={(event) =>
                    setCurrentRating(
                      event.target.value
                    )
                  }
                />

              </div>


              <div className="form-actions">

                <button
                  type="button"
                  className="secondary-button"
                  onClick={() =>
                    setShowAddDevice(false)
                  }
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  className="primary-button"
                >
                  Add Device
                </button>

              </div>

            </form>

          </div>

        </div>

      )}

    </div>
  );
}


// =========================================================
// METRIC CARD
// =========================================================

function MetricCard({
  icon,
  title,
  value,
}) {
  return (
    <div className="metric-card">

      <div className="metric-icon">
        {icon}
      </div>

      <div>

        <span>
          {title}
        </span>

        <h2>
          {value}
        </h2>

      </div>

    </div>
  );
}


// =========================================================
// ENVIRONMENT CARD
// =========================================================

function EnvironmentCard({
  title,
  value,
}) {
  return (
    <div className="environment-card">

      <span>
        {title}
      </span>

      <h2>
        {value}
      </h2>

    </div>
  );
}


// =========================================================
// SENSOR TABLE
// =========================================================

function SensorTable({
  data,
  loading,
  description,
}) {
  return (
    <section className="data-section">

      <div className="section-header">

        <div>

          <h2>
            Sensor Data
          </h2>

          <p>
            {description}
          </p>

        </div>

      </div>


      {loading ? (

        <div className="empty-state">
          Loading sensor data...
        </div>

      ) : data.length === 0 ? (

        <div className="empty-state">

          <div className="empty-icon">
            ◌
          </div>

          <h3>
            No sensor readings available
          </h3>

          <p>
            Sensor readings will appear here when the
            BeagleBone starts sending data.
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

                  <td>
                    {new Date(
                      reading.timestamp
                    ).toLocaleString()}
                  </td>

                  <td>
                    {reading.device_name}
                  </td>

                  <td>
                    {reading.voltage} V
                  </td>

                  <td>
                    {reading.current} A
                  </td>

                  <td>
                    {reading.power} W
                  </td>

                  <td>
                    {reading.energy} Wh
                  </td>

                  <td>
                    {reading.temperature} °C
                  </td>

                  <td>
                    {reading.humidity} %
                  </td>

                  <td>
                  <span
                   className={`status-badge status-${String(
                   reading.status || "NORMAL"
                  ).toLowerCase()}`}
                  >
                  {reading.status || "NORMAL"}
                  </span>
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
// GRAPH TITLE
// =========================================================

function getGraphTitle(graphType) {

  const titles = {
    "power-time":
      "Power Consumption vs Time",

    "energy-time":
      "Energy Consumption vs Time",

    "voltage-time":
      "Voltage vs Time",

    "current-time":
      "Current vs Time",

    "temperature-time":
      "Temperature vs Time",

    "humidity-time":
      "Humidity vs Time",

    "voltage-current":
      "Voltage vs Current",

    "power-temperature":
      "Power vs Temperature",

    "power-humidity":
      "Power vs Humidity",

    "energy-device":
      "Energy Consumption by Device",
  };

  return titles[graphType] || "Analytics";
}


// =========================================================
// ANALYTICS CHART
// =========================================================

function AnalyticsChart({
  graphType,
  data,
  deviceEnergyData,
}) {

  const isTimeGraph =
    graphType.endsWith("-time");

  const titles = {
    "power-time":
      "Power Consumption vs Time",

    "energy-time":
      "Energy Consumption vs Time",

    "voltage-time":
      "Voltage vs Time",

    "current-time":
      "Current vs Time",

    "temperature-time":
      "Temperature vs Time",

    "humidity-time":
      "Humidity vs Time",

    "voltage-current":
      "Voltage vs Current",

    "power-temperature":
      "Power vs Temperature",

    "power-humidity":
      "Power vs Humidity",

    "energy-device":
      "Energy Consumption by Device",
  };


  const descriptions = {
    "power-time":
      "Actual power readings collected from the connected device.",

    "energy-time":
      "Actual energy consumption readings collected over time.",

    "voltage-time":
      "Actual voltage measurements collected from the device.",

    "current-time":
      "Actual current measurements collected from the device.",

    "temperature-time":
      "Temperature measurements recorded alongside energy data.",

    "humidity-time":
      "Humidity measurements recorded alongside energy data.",

    "voltage-current":
      "Relationship between measured voltage and current.",

    "power-temperature":
      "Relationship between measured power and temperature.",

    "power-humidity":
      "Relationship between measured power and humidity.",

    "energy-device":
      "Energy readings grouped by registered device.",
  };


  let chart = null;


  if (graphType === "power-time") {

    chart = (
      <LineChart data={data}>

        <CartesianGrid strokeDasharray="3 3" />

        <XAxis
          dataKey="shortTime"
        />

        <YAxis
          label={{
            value: "Power (W)",
            angle: -90,
            position: "insideLeft",
          }}
        />

        <Tooltip />

        <Legend />

        <Line
          type="monotone"
          dataKey="powerValue"
          name="Actual Power (W)"
          dot={true}
        />

      </LineChart>
    );
  }


  if (graphType === "energy-time") {

    chart = (
      <LineChart data={data}>

        <CartesianGrid strokeDasharray="3 3" />

        <XAxis
          dataKey="shortTime"
        />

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
          dataKey="energyValue"
          name="Actual Energy (Wh)"
          dot={true}
        />

      </LineChart>
    );
  }


  if (graphType === "voltage-time") {

    chart = (
      <LineChart data={data}>

        <CartesianGrid strokeDasharray="3 3" />

        <XAxis
          dataKey="shortTime"
        />

        <YAxis
          label={{
            value: "Voltage (V)",
            angle: -90,
            position: "insideLeft",
          }}
        />

        <Tooltip />

        <Legend />

        <Line
          type="monotone"
          dataKey="voltageValue"
          name="Voltage (V)"
          dot={true}
        />

      </LineChart>
    );
  }


  if (graphType === "current-time") {

    chart = (
      <LineChart data={data}>

        <CartesianGrid strokeDasharray="3 3" />

        <XAxis
          dataKey="shortTime"
        />

        <YAxis
          label={{
            value: "Current (A)",
            angle: -90,
            position: "insideLeft",
          }}
        />

        <Tooltip />

        <Legend />

        <Line
          type="monotone"
          dataKey="currentValue"
          name="Current (A)"
          dot={true}
        />

      </LineChart>
    );
  }


  if (graphType === "temperature-time") {

    chart = (
      <LineChart data={data}>

        <CartesianGrid strokeDasharray="3 3" />

        <XAxis
          dataKey="shortTime"
        />

        <YAxis
          label={{
            value: "Temperature (°C)",
            angle: -90,
            position: "insideLeft",
          }}
        />

        <Tooltip />

        <Legend />

        <Line
          type="monotone"
          dataKey="temperatureValue"
          name="Temperature (°C)"
          dot={true}
        />

      </LineChart>
    );
  }


  if (graphType === "humidity-time") {

    chart = (
      <LineChart data={data}>

        <CartesianGrid strokeDasharray="3 3" />

        <XAxis
          dataKey="shortTime"
        />

        <YAxis
          label={{
            value: "Humidity (%)",
            angle: -90,
            position: "insideLeft",
          }}
        />

        <Tooltip />

        <Legend />

        <Line
          type="monotone"
          dataKey="humidityValue"
          name="Humidity (%)"
          dot={true}
        />

      </LineChart>
    );
  }


  if (graphType === "voltage-current") {

    chart = (
      <ScatterChart>

        <CartesianGrid />

        <XAxis
          type="number"
          dataKey="voltageValue"
          name="Voltage"
          unit=" V"
        />

        <YAxis
          type="number"
          dataKey="currentValue"
          name="Current"
          unit=" A"
        />

        <Tooltip cursor={{ strokeDasharray: "3 3" }} />

        <Legend />

        <Scatter
          name="Voltage vs Current"
          data={data}
        />

      </ScatterChart>
    );
  }


  if (graphType === "power-temperature") {

    chart = (
      <ScatterChart>

        <CartesianGrid />

        <XAxis
          type="number"
          dataKey="temperatureValue"
          name="Temperature"
          unit=" °C"
        />

        <YAxis
          type="number"
          dataKey="powerValue"
          name="Power"
          unit=" W"
        />

        <Tooltip cursor={{ strokeDasharray: "3 3" }} />

        <Legend />

        <Scatter
          name="Power vs Temperature"
          data={data}
        />

      </ScatterChart>
    );
  }


  if (graphType === "power-humidity") {

    chart = (
      <ScatterChart>

        <CartesianGrid />

        <XAxis
          type="number"
          dataKey="humidityValue"
          name="Humidity"
          unit=" %"
        />

        <YAxis
          type="number"
          dataKey="powerValue"
          name="Power"
          unit=" W"
        />

        <Tooltip cursor={{ strokeDasharray: "3 3" }} />

        <Legend />

        <Scatter
          name="Power vs Humidity"
          data={data}
        />

      </ScatterChart>
    );
  }


  if (graphType === "energy-device") {

    chart = (
      <BarChart data={deviceEnergyData}>

        <CartesianGrid strokeDasharray="3 3" />

        <XAxis
          dataKey="device"
        />

        <YAxis
          label={{
            value: "Energy (Wh)",
            angle: -90,
            position: "insideLeft",
          }}
        />

        <Tooltip />

        <Legend />

        <Bar
          dataKey="energy"
          name="Energy (Wh)"
        />

      </BarChart>
    );
  }


  return (
    <section className="analytics-chart-section">

      <div className="analytics-chart-header">

        <div>

          <h2>
            {titles[graphType]}
          </h2>

          <p>
            {descriptions[graphType]}
          </p>

        </div>

        <span className="data-source-badge">
          Actual Sensor Data
        </span>

      </div>


      <div className="chart-container">

        <ResponsiveContainer
          width="100%"
          height="100%"
        >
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