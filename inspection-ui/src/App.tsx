import { useEffect, useState } from "react";

type Lots = Record<string, any>;

function App() {
  const [lots, setLots] = useState<Lots>({});
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("http://127.0.0.1:8000/lots")
      .then((res) => res.json())
      .then((data) => {
        setLots(data);
        setLoading(false);
      });
  }, []);

  return (
    <div style={{ padding: "20px", fontFamily: "Arial" }}>
      <h1>County Inspection Assistant</h1>

      <h2>Lots</h2>

      {loading ? (
        <p>Loading lots...</p>
      ) : Object.keys(lots).length === 0 ? (
        <p>No lots created yet.</p>
      ) : (
        Object.keys(lots).map((lotName) => (
          <div
            key={lotName}
            style={{
              border: "1px solid #ccc",
              padding: "10px",
              marginBottom: "10px",
              borderRadius: "8px",
            }}
          >
            <h3>{lotName}</h3>

            <p>
              Current Stage: {lots[lotName].current_stage}
            </p>

            <p>
              Completed:{" "}
              {lots[lotName].completed.length > 0
                ? lots[lotName].completed.join(", ")
                : "None"}
            </p>
          </div>
        ))
      )}
    </div>
  );
}

export default App;