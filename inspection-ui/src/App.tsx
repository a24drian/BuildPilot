import { useEffect, useMemo, useState } from "react";
import "./App.css";

const API_BASE = import.meta.env.VITE_API_BASE_URL || "http://localhost:8000/api";

type Lot = {
  id: number;
  name: string;
  current_stage: number;
  current_stage_name: string;
  current_requirements: string[];
  status: "active" | "on_hold" | "complete" | string;
  notes: string;
  is_complete: boolean;
  created_at: string;
  updated_at: string;
};

type ApiMessage = {
  message?: string;
  next_action?: string;
  next_actions?: string[];
  requirements?: string[];
  lot?: Lot;
};

type AssistantResponse = {
  answer: string;
  lots?: Lot[];
  lots_tracked?: number;
};

export default function App() {
  const [lots, setLots] = useState<Lot[]>([]);
  const [selectedLotId, setSelectedLotId] = useState<number | null>(null);
  const [lotName, setLotName] = useState("");
  const [lotNotes, setLotNotes] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [assistantQuestion, setAssistantQuestion] = useState("");
  const [assistantAnswer, setAssistantAnswer] = useState("");

  const selectedLot = lots.find((lot) => lot.id === selectedLotId) || null;

  const stats = useMemo(() => {
    return {
      total: lots.length,
      active: lots.filter((lot) => lot.status === "active").length,
      complete: lots.filter((lot) => lot.is_complete).length,
      rough: lots.filter((lot) => lot.current_stage_name.toLowerCase().includes("rough")).length,
    };
  }, [lots]);

  const loadLots = async () => {
    try {
      setError("");
      const res = await fetch(`${API_BASE}/lots`);
      if (!res.ok) throw new Error(`Could not load lots. Status: ${res.status}`);
      const data = await res.json();
      setLots(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load lots.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadLots();
  }, []);

  const createLot = async () => {
    const name = lotName.trim();
    if (!name) {
      setError("Enter a lot name first.");
      return;
    }

    try {
      setError("");
      setMessage("");
      const res = await fetch(`${API_BASE}/lots`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, notes: lotNotes }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => null);
        throw new Error(err?.detail || `Could not create lot. Status: ${res.status}`);
      }

      const created: Lot = await res.json();
      setLotName("");
      setLotNotes("");
      await loadLots();
      setSelectedLotId(created.id);
      setMessage(`${created.name} was added.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create lot.");
    }
  };

  const handleInspection = async (result: "pass" | "fail") => {
    if (!selectedLot) return;

    try {
      setError("");
      setMessage("");
      const res = await fetch(`${API_BASE}/lots/${selectedLot.id}/${result}`, {
        method: "POST",
      });

      if (!res.ok) throw new Error(`Could not ${result} inspection.`);
      const data: ApiMessage = await res.json();
      await loadLots();

      const parts = [data.message];
      if (data.next_action) parts.push(`Next: ${data.next_action}`);
      if (data.next_actions?.length) parts.push(`Next: ${data.next_actions.join(" | ")}`);
      if (data.requirements?.length) parts.push(`Requirements: ${data.requirements.join(" | ")}`);
      setMessage(parts.filter(Boolean).join(" — "));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Inspection update failed.");
    }
  };

  const deleteLot = async () => {
    if (!selectedLot) return;
    const confirmed = window.confirm(`Delete ${selectedLot.name}?`);
    if (!confirmed) return;

    try {
      setError("");
      const res = await fetch(`${API_BASE}/lots/${selectedLot.id}`, {
        method: "DELETE",
      });
      if (!res.ok) throw new Error("Could not delete lot.");
      setSelectedLotId(null);
      setMessage(`${selectedLot.name} was deleted.`);
      await loadLots();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete lot.");
    }
  };

  const askAssistant = async () => {
    const question = assistantQuestion.trim();
    if (!question) return;

    try {
      setError("");
      const res = await fetch(`${API_BASE}/assistant`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question }),
      });
      if (!res.ok) throw new Error("Assistant request failed.");
      const data: AssistantResponse = await res.json();
      setAssistantAnswer(data.answer);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Assistant request failed.");
    }
  };

  if (loading) {
    return <main className="page"><h1>Loading County Inspection Assistant...</h1></main>;
  }

  return (
    <main className="page">
      <header className="hero">
        <div>
          <p className="eyebrow">Construction Workflow</p>
          <h1>County Inspection Assistant</h1>
          <p className="subtitle">Track lots, inspection stages, failures, next actions, and future AI support from one field dashboard.</p>
        </div>
        <button onClick={loadLots}>Refresh</button>
      </header>

      {error && <div className="alert error">{error}</div>}
      {message && <div className="alert success">{message}</div>}

      <section className="stats">
        <div><strong>{stats.total}</strong><span>Total Lots</span></div>
        <div><strong>{stats.active}</strong><span>Active</span></div>
        <div><strong>{stats.rough}</strong><span>At Rough</span></div>
        <div><strong>{stats.complete}</strong><span>Complete</span></div>
      </section>

      <section className="grid">
        <div className="card">
          <h2>Add Lot</h2>
          <label>Lot Name</label>
          <input value={lotName} onChange={(e) => setLotName(e.target.value)} placeholder="Example: Lot 15" />
          <label>Notes</label>
          <textarea value={lotNotes} onChange={(e) => setLotNotes(e.target.value)} placeholder="Optional notes" />
          <button onClick={createLot}>Add Lot</button>
        </div>

        <div className="card active-card">
          <h2>Active Lot</h2>
          {selectedLot ? (
            <>
              <div className="lot-heading">
                <h3>{selectedLot.name}</h3>
                <span className={`pill ${selectedLot.status}`}>{selectedLot.status}</span>
              </div>
              <p><strong>Current Stage:</strong> {selectedLot.current_stage_name}</p>
              <p><strong>Notes:</strong> {selectedLot.notes || "No notes yet."}</p>
              <div>
                <strong>Requirements:</strong>
                <ul>
                  {selectedLot.current_requirements.length ? selectedLot.current_requirements.map((req) => <li key={req}>{req}</li>) : <li>Lot is complete.</li>}
                </ul>
              </div>
              <div className="button-row">
                <button disabled={selectedLot.is_complete} onClick={() => handleInspection("pass")}>Pass Inspection</button>
                <button disabled={selectedLot.is_complete} className="secondary" onClick={() => handleInspection("fail")}>Fail Inspection</button>
                <button className="danger" onClick={deleteLot}>Delete</button>
              </div>
            </>
          ) : (
            <p>Select a lot from the list.</p>
          )}
        </div>
      </section>

      <section className="grid">
        <div className="card lots-card">
          <h2>Lots</h2>
          {lots.length === 0 ? <p>No lots yet. Add your first one.</p> : lots.map((lot) => (
            <button key={lot.id} className={`lot-item ${selectedLotId === lot.id ? "selected" : ""}`} onClick={() => setSelectedLotId(lot.id)}>
              <span>{lot.name}</span>
              <small>{lot.current_stage_name}</small>
            </button>
          ))}
        </div>

        <div className="card assistant-card">
          <h2>Assistant Layer</h2>
          <p>This endpoint is ready for the future AI agent. Right now it can answer basic lot questions from the database.</p>
          <textarea value={assistantQuestion} onChange={(e) => setAssistantQuestion(e.target.value)} placeholder="Ask: Which lots are active? Which lots are complete?" />
          <button onClick={askAssistant}>Ask Assistant</button>
          {assistantAnswer && <div className="assistant-answer">{assistantAnswer}</div>}
        </div>
      </section>
    </main>
  );
}
