// src/App.jsx
import { MapContainer, GeoJSON } from "react-leaflet";
import { useEffect, useState, useMemo } from "react";
import Papa from "papaparse";
import "leaflet/dist/leaflet.css";
import "./App.css";

import { calcNetAnnual } from "./utils";

export default function App() {
  const [geojson, setGeojson] = useState(null);
  const [costData, setCostData] = useState([]);
  const [grossSalary, setGrossSalary] = useState(44000);
  const [netMonthly, setNetMonthly] = useState(0);
  const [selectedCountry, setSelectedCountry] = useState(null);
  const [expanded, setExpanded] = useState(true);

  // --- Load GeoJSON ---
  useEffect(() => {
    fetch("/countries.geo.json")
      .then((r) => r.json())
      .then((j) => setGeojson(j))
      .catch((err) => console.error("Failed to load geojson:", err));
  }, []);

  // --- Load CSV cost-of-living data ---
  useEffect(() => {
    fetch("/Cost_of_Living_Index_by_Country_2024.csv")
      .then((r) => r.text())
      .then((csvText) => {
        const parsed = Papa.parse(csvText, {
          header: true,
          skipEmptyLines: true,
        });
        const clean = parsed.data.map((row) => {
          const out = {};
          Object.entries(row).forEach(([k, v]) => {
            out[k?.trim()] = typeof v === "string" ? v.trim() : v;
          });
          return out;
        });
        setCostData(clean);
      })
      .catch((err) => console.error("Failed to load CSV:", err));
  }, []);

  // --- Helper: find CSV row by country name ---
  const getData = (countryName) => {
    if (!costData?.length || !countryName) return null;
    const name = countryName.trim().toLowerCase();
    return (
      costData.find((c) => (c.Country || "").trim().toLowerCase() === name) ||
      costData.find((c) =>
        (c.Country || "")
          .replace(/\s*\(.*?\)\s*/g, "")
          .trim()
          .toLowerCase()
          .includes(name)
      ) ||
      null
    );
  };

  // --- Helper: convert index to estimated € value ---
  const convertIndexToEuro = (indexType, indexValue) => {
    const idx = parseFloat(indexValue);
    if (isNaN(idx)) return "—";

    // Baseline values for NYC (Index=100)
    const base = {
      "Cost of Living Index": 2500, // monthly general cost in €
      "Rent Index": 2500, // monthly rent in €
      "Cost of Living Plus Rent Index": 5000, // combined
      "Groceries Index": 400, // groceries monthly
      "Restaurant Price Index": 80, // average meal for two
      "Local Purchasing Power Index": 3000, // average monthly salary
    };

    const baseVal = base[indexType] || 1000;
    const euroVal = (idx / 100) * baseVal;

    return `€${Math.round(euroVal).toLocaleString()}`;
  };

  // --- Estimate monthly expenses (in €) ---
  const calcEstimatedExpenses = (countryData) => {
    if (!countryData) return 0;
    const colr = parseFloat(countryData["Cost of Living Plus Rent Index"]);
    if (isNaN(colr)) return 0;
    const baseCombined = 5000; // € if index=100
    return (colr / 100) * baseCombined;
  };

  // --- Determine affordability label ---
  const computeAffordability = (netMonth, expenses) => {
    if (!netMonth || !expenses) return "unknown";
    if (netMonth > expenses * 1.2) return "comfortable";
    if (netMonth > expenses * 0.9) return "tight";
    return "unlivable";
  };

  // --- Update net monthly display ---
  useEffect(() => {
    const defaultCountry = selectedCountry?.name || "Ireland";
    const netAnnual = calcNetAnnual(Number(grossSalary || 0), defaultCountry);
    setNetMonthly(netAnnual / 12);
  }, [grossSalary, selectedCountry]);

  // --- Style each GeoJSON feature ---
  const styleFeature = (feature) => {
    const name =
      feature?.properties?.name ||
      feature?.properties?.ADMIN ||
      feature?.properties?.ADMIN_LONG;
    const csvRow = getData(name);
    const expenses = calcEstimatedExpenses(csvRow);

    const netAnnualForCountry = calcNetAnnual(Number(grossSalary || 0), name);
    const netMonthForCountry = netAnnualForCountry / 12;
    const score = computeAffordability(netMonthForCountry, expenses);

    let fillColor = "#e9eef3";
    if (score === "comfortable") fillColor = "#22c55e";
    else if (score === "tight") fillColor = "#f59e0b";
    else if (score === "unlivable") fillColor = "#ef4444";

    return {
      fillColor,
      color: "#111",
      weight: 0.6,
      fillOpacity: 0.95,
    };
  };

  // --- onEachFeature handlers ---
  const onEachFeature = (feature, layer) => {
    const name =
      feature?.properties?.name ||
      feature?.properties?.ADMIN ||
      feature?.properties?.ADMIN_LONG;

    layer.bindTooltip(name, {
      permanent: false,
      direction: "auto",
      className: "country-tooltip",
    });

    layer.on({
      mouseover: (e) => {
        const target = e.target;
        target.setStyle({
          weight: (target.options?.weight || 0.6) + 0.8,
          fillOpacity: 1,
          color: "#000",
        });
        if (target.bringToFront) target.bringToFront();
      },
      mouseout: (e) => {
        const target = e.target;
        target.setStyle(styleFeature(feature));
      },
      click: () => {
        const csvRow = getData(name);
        if (csvRow) {
          const expenses = calcEstimatedExpenses(csvRow);
          const netAnnualForCountry = calcNetAnnual(
            Number(grossSalary || 0),
            name
          );
          const netMonthForCountry = netAnnualForCountry / 12;
          const status = computeAffordability(netMonthForCountry, expenses);
          setSelectedCountry({
            name,
            data: csvRow,
            expenses,
            netMonth: netMonthForCountry,
            status,
          });
          setExpanded(true);
        } else {
          setSelectedCountry({ name, data: null });
          setExpanded(true);
        }
      },
    });
  };

  useEffect(() => {
    const map = document.querySelector(".leaflet-container");
    if (map) {
      map.style.opacity = "0";
      map.style.transition = "opacity 1.2s ease";
      setTimeout(() => (map.style.opacity = "1"), 150);
    }
  }, []);

  // --- Salary input handler ---
  const handleSalaryChange = (e) => {
    const raw = e.target.value;
    if (raw === "") {
      setGrossSalary(0);
      return;
    }
    const cleaned = String(raw).replace(/^0+(?=\d)/, "");
    const n = Number(cleaned);
    setGrossSalary(Number.isFinite(n) ? n : 0);
  };

  const geoJsonKey = useMemo(
    () => `${grossSalary}-${costData.length}`,
    [grossSalary, costData.length]
  );

  return (
    <div className="app dark-mode">
      <header className="header">
        <div className="title-wrap">
          <h1 className="title">
            <span className="gradient-text">Affordly.</span>
          </h1>
          <p className="subtitle">Find where your salary goes furthest.</p>
        </div>

        <div className="controls">
          <div className="salary-input">
            <label className="label">Annual salary (€)</label>
            <input
              className="salary-field"
              type="text"
              inputMode="numeric"
              value={grossSalary === 0 ? "" : String(grossSalary)}
              onChange={handleSalaryChange}
              placeholder="e.g. 44000"
            />
            <div className="net-tiny">
              ≈ €{Math.round(netMonthly).toLocaleString()} / month (net)
            </div>
          </div>
        </div>
      </header>

      <main className="main-grid">
        {/* Map */}
        <section className="map-panel">
          <div className="map-card light-map">
            {geojson && costData.length > 0 ? (
              <MapContainer
                center={[54, 15]}
                zoom={window.innerWidth <= 768 ? 2.8 : 3.45}
                zoomSnap={0.1}
                zoomDelta={0.1}
                zoomControl={true}
                scrollWheelZoom={window.innerWidth > 768}
                doubleClickZoom={window.innerWidth > 768}
                dragging={true}
                touchZoom={window.innerWidth <= 768}
                style={{
                  height:
                    window.innerWidth <= 480
                      ? "45vh"
                      : window.innerWidth <= 768
                      ? "50vh"
                      : "72vh",
                  width: "100%",
                  borderRadius: "14px",
                  background: "#f6f8fa",
                }}
              >
                <GeoJSON
                  key={geoJsonKey}
                  data={geojson}
                  style={styleFeature}
                  onEachFeature={onEachFeature}
                />
              </MapContainer>
            ) : (
              <div className="map-loading">Loading map…</div>
            )}
          </div>

          <div className="legend dark-legend">
            <div className="legend-item">
              <span className="legend-box" style={{ background: "#22c55e" }} />
              Comfortable
            </div>
            <div className="legend-item">
              <span className="legend-box" style={{ background: "#f59e0b" }} />
              Tight
            </div>
            <div className="legend-item">
              <span className="legend-box" style={{ background: "#ef4444" }} />
              Unlivable
            </div>
          </div>
        </section>

        {/* Info Panel */}
        <aside className="info-panel">
          <div className="info-card dark-card">
            <h3>Your quick summary</h3>
            <p>
              Net monthly estimate:{" "}
              <strong>€{Math.round(netMonthly).toLocaleString()}</strong>
            </p>
            <p>Click a country to view its affordability breakdown.</p>

            {selectedCountry ? (
              <div className="country-detail">
                <h4>{selectedCountry.name}</h4>

                {selectedCountry.data ? (
                  <div
                    className={`breakdown-section ${
                      expanded ? "expanded" : ""
                    }`}
                  >
                    <div
                      className="breakdown-header"
                      onClick={() => setExpanded((p) => !p)}
                    >
                      <span>Cost of Living (estimated € values)</span>
                      <span className={`arrow ${expanded ? "open" : ""}`}>
                        ▼
                      </span>
                    </div>

                    {expanded && (
                      <>
                        <table className="breakdown-table compact">
                          <thead>
                            <tr>
                              <th>Category</th>
                              <th>Estimated €</th>
                            </tr>
                          </thead>
                          <tbody>
                            <tr>
                              <td>Cost of Living</td>
                              <td>
                                {convertIndexToEuro(
                                  "Cost of Living Index",
                                  selectedCountry.data["Cost of Living Index"]
                                )}
                              </td>
                            </tr>
                            <tr>
                              <td>Rent</td>
                              <td>
                                {convertIndexToEuro(
                                  "Rent Index",
                                  selectedCountry.data["Rent Index"]
                                )}
                              </td>
                            </tr>
                            <tr>
                              <td>Cost of Living + Rent</td>
                              <td>
                                {convertIndexToEuro(
                                  "Cost of Living Plus Rent Index",
                                  selectedCountry.data[
                                    "Cost of Living Plus Rent Index"
                                  ]
                                )}
                              </td>
                            </tr>
                            <tr>
                              <td>Groceries</td>
                              <td>
                                {convertIndexToEuro(
                                  "Groceries Index",
                                  selectedCountry.data["Groceries Index"]
                                )}
                              </td>
                            </tr>
                            <tr>
                              <td>Restaurant Prices</td>
                              <td>
                                {convertIndexToEuro(
                                  "Restaurant Price Index",
                                  selectedCountry.data["Restaurant Price Index"]
                                )}
                              </td>
                            </tr>
                            <tr>
                              <td>Local Purchasing Power</td>
                              <td>
                                {convertIndexToEuro(
                                  "Local Purchasing Power Index",
                                  selectedCountry.data[
                                    "Local Purchasing Power Index"
                                  ]
                                )}
                              </td>
                            </tr>
                          </tbody>
                        </table>

                        <p className="country-summary">
                          <strong>Estimated monthly expenses:</strong> €
                          {Math.round(
                            selectedCountry.expenses
                          ).toLocaleString()}
                          <br />
                          <strong>Net monthly (in this country):</strong> €
                          {Math.round(
                            selectedCountry.netMonth
                          ).toLocaleString()}
                          <br />
                          <strong>Estimated savings per month:</strong> €
                          {Math.round(
                            selectedCountry.netMonth - selectedCountry.expenses
                          ).toLocaleString()}
                          <br />
                          <div className="status-row">
                            <strong>Status:</strong>{" "}
                            <span
                              className={`status ${selectedCountry.status}`}
                            >
                              {selectedCountry.status.charAt(0).toUpperCase() +
                                selectedCountry.status.slice(1)}
                            </span>
                          </div>
                        </p>
                      </>
                    )}
                  </div>
                ) : (
                  <p>No data available for this country.</p>
                )}
              </div>
            ) : (
              <p style={{ marginTop: 12, color: "#9aa3b2" }}>
                Select a country to see details.
              </p>
            )}
          </div>
        </aside>
      </main>

      <footer className="footer">© 2025 • Built with React + Leaflet</footer>
    </div>
  );
}
