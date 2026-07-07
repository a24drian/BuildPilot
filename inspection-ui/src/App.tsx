import { useEffect, useState } from "react";
import type { CSSProperties } from "react";

const API_BASE = "http://localhost:8000/api";

type Community = {
  id: number;
  name: string;
  city: string;
  state: string;
  lot_count?: number;
};

type InspectionSchedule = {
  scheduled_date: string;
  comments: string;
};

type WalkRecord = {
  walk_date: string;
  comments: string;
};

type WarrantyRecord = {
  status: string;
  notes: string;
};

type InspectionHistory = {
  id: number;
  inspection_name: string;
  result: "pass" | "fail";
  comment: string;
  created_at: string;
};

type Lot = {
  id: number;
  community_id: number;
  lot_number: string;
  address: string;
  plan: string;
  current_stage: number;
  current_inspection: string;
  requirements: string[];
  next_steps: string[];
  inspection_status: string;
  notes: string;
  inspection_schedule: InspectionSchedule;
  homeowner_walk: WalkRecord;
  quality_walk: WalkRecord;
  warranty: WarrantyRecord;
  history?: InspectionHistory[];
};

type DashboardData = {
  ready_for_inspection: Lot[];
  scheduled_today: Lot[];
  homeowner_walks: Lot[];
  quality_walks: Lot[];
  warranty: Lot[];
};

type View = "communities" | "community" | "lot" | "assistant";
type CommunityTab = "dashboard" | "allLots";

const emptyDashboard: DashboardData = {
  ready_for_inspection: [],
  scheduled_today: [],
  homeowner_walks: [],
  quality_walks: [],
  warranty: [],
};

function formatDate(value: string) {
  if (!value) return "Not set";
  const [year, month, day] = value.split("-");
  if (!year || !month || !day) return value;
  return `${month}/${day}/${year}`;
}

function lotLabel(lot: Lot) {
  return lot.lot_number.toLowerCase().startsWith("lot") ? lot.lot_number : `Lot ${lot.lot_number}`;
}

function blankLotDraft() {
  return {
    lot_number: "",
    address: "",
    plan: "",
    notes: "",
  };
}

export default function App() {
  const [view, setView] = useState<View>("communities");
  const [communities, setCommunities] = useState<Community[]>([]);
  const [selectedCommunity, setSelectedCommunity] = useState<Community | null>(null);
  const [communityTab, setCommunityTab] = useState<CommunityTab>("dashboard");
  const [lots, setLots] = useState<Lot[]>([]);
  const [dashboard, setDashboard] = useState<DashboardData>(emptyDashboard);
  const [selectedLot, setSelectedLot] = useState<Lot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [communityName, setCommunityName] = useState("");
  const [showAddLot, setShowAddLot] = useState(false);
  const [lotDraft, setLotDraft] = useState(blankLotDraft());

  const [failMode, setFailMode] = useState(false);
  const [failComment, setFailComment] = useState("");
  const [nextSteps, setNextSteps] = useState<string[]>([]);
  const [lastPassedInspection, setLastPassedInspection] = useState("");

  const [assistantQuestion, setAssistantQuestion] = useState("");
  const [assistantAnswer, setAssistantAnswer] = useState("");

  const loadCommunities = async () => {
    const res = await fetch(`${API_BASE}/communities`);
    if (!res.ok) throw new Error("Could not load communities");
    const data = await res.json();
    setCommunities(data);
  };

  const loadCommunityData = async (community: Community) => {
    setSelectedCommunity(community);
    setView("community");
    setError("");

    const [lotsRes, dashboardRes] = await Promise.all([
      fetch(`${API_BASE}/communities/${community.id}/lots`),
      fetch(`${API_BASE}/communities/${community.id}/dashboard`),
    ]);

    if (!lotsRes.ok) throw new Error("Could not load lots");
    if (!dashboardRes.ok) throw new Error("Could not load dashboard");

    setLots(await lotsRes.json());
    setDashboard(await dashboardRes.json());
  };

  const refreshSelectedCommunity = async () => {
    if (!selectedCommunity) return;
    await loadCommunityData(selectedCommunity);
  };

  const loadLot = async (lotId: number) => {
    const res = await fetch(`${API_BASE}/lots/${lotId}`);
    if (!res.ok) throw new Error("Could not load lot");
    const data = await res.json();
    setSelectedLot(data);
    setFailMode(false);
    setFailComment("");
    setNextSteps([]);
    setLastPassedInspection("");
    setView("lot");
  };

  useEffect(() => {
    const boot = async () => {
      try {
        setLoading(true);
        await loadCommunities();
      } catch (err) {
        console.error(err);
        setError("BuildPilot could not connect to the backend. Make sure FastAPI is running on port 8000.");
      } finally {
        setLoading(false);
      }
    };
    boot();
  }, []);

  const createCommunity = async () => {
    if (!communityName.trim()) return;
    try {
      const res = await fetch(`${API_BASE}/communities`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: communityName.trim(), state: "SC" }),
      });
      if (!res.ok) throw new Error("Could not create community");
      setCommunityName("");
      await loadCommunities();
    } catch (err) {
      console.error(err);
      setError("Could not create community.");
    }
  };

  const createLot = async () => {
    if (!selectedCommunity || !lotDraft.lot_number.trim()) return;
    try {
      const res = await fetch(`${API_BASE}/communities/${selectedCommunity.id}/lots`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lot_number: lotDraft.lot_number.trim(),
          address: lotDraft.address.trim(),
          plan: lotDraft.plan.trim(),
          notes: lotDraft.notes.trim(),
        }),
      });
      if (!res.ok) throw new Error("Could not create lot");
      setLotDraft(blankLotDraft());
      setShowAddLot(false);
      setCommunityTab("allLots");
      await refreshSelectedCommunity();
    } catch (err) {
      console.error(err);
      setError("Could not add lot.");
    }
  };

  const patchSelectedLot = (updates: Partial<Lot>) => {
    if (!selectedLot) return;
    setSelectedLot({ ...selectedLot, ...updates });
  };

  const saveLotInfo = async () => {
    if (!selectedLot) return;
    try {
      const res = await fetch(`${API_BASE}/lots/${selectedLot.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lot_number: selectedLot.lot_number,
          address: selectedLot.address,
          plan: selectedLot.plan,
          notes: selectedLot.notes,
          inspection_status: selectedLot.inspection_status,
        }),
      });
      if (!res.ok) throw new Error("Could not update lot");
      const updated = await res.json();
      setSelectedLot(updated);
      await refreshSelectedCommunity();
    } catch (err) {
      console.error(err);
      setError("Could not save lot info.");
    }
  };

  const saveInspectionSchedule = async () => {
    if (!selectedLot) return;
    try {
      const res = await fetch(`${API_BASE}/lots/${selectedLot.id}/inspection-schedule`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(selectedLot.inspection_schedule),
      });
      if (!res.ok) throw new Error("Could not save inspection schedule");
      const updated = await res.json();
      setSelectedLot(updated);
      await refreshSelectedCommunity();
    } catch (err) {
      console.error(err);
      setError("Could not save inspection schedule.");
    }
  };

  const saveHomeownerWalk = async () => {
    if (!selectedLot) return;
    try {
      const res = await fetch(`${API_BASE}/lots/${selectedLot.id}/homeowner-walk`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(selectedLot.homeowner_walk),
      });
      if (!res.ok) throw new Error("Could not save homeowner walk");
      const updated = await res.json();
      setSelectedLot(updated);
      await refreshSelectedCommunity();
    } catch (err) {
      console.error(err);
      setError("Could not save homeowner walk.");
    }
  };

  const saveQualityWalk = async () => {
    if (!selectedLot) return;
    try {
      const res = await fetch(`${API_BASE}/lots/${selectedLot.id}/quality-walk`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(selectedLot.quality_walk),
      });
      if (!res.ok) throw new Error("Could not save quality walk");
      const updated = await res.json();
      setSelectedLot(updated);
      await refreshSelectedCommunity();
    } catch (err) {
      console.error(err);
      setError("Could not save quality walk.");
    }
  };

  const saveWarranty = async () => {
    if (!selectedLot) return;
    try {
      const res = await fetch(`${API_BASE}/lots/${selectedLot.id}/warranty`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(selectedLot.warranty),
      });
      if (!res.ok) throw new Error("Could not save warranty");
      const updated = await res.json();
      setSelectedLot(updated);
      await refreshSelectedCommunity();
    } catch (err) {
      console.error(err);
      setError("Could not save warranty.");
    }
  };

  const passInspection = async () => {
    if (!selectedLot) return;
    try {
      const res = await fetch(`${API_BASE}/lots/${selectedLot.id}/pass`, { method: "POST" });
      if (!res.ok) throw new Error("Could not pass inspection");
      const data = await res.json();
      setLastPassedInspection(data.passed_inspection);
      setNextSteps(data.next_steps || []);
      setSelectedLot(data.lot);
      await refreshSelectedCommunity();
    } catch (err) {
      console.error(err);
      setError("Could not pass inspection.");
    }
  };

  const failInspection = async () => {
    if (!selectedLot) return;
    try {
      const res = await fetch(`${API_BASE}/lots/${selectedLot.id}/fail`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ comment: failComment }),
      });
      if (!res.ok) throw new Error("Could not fail inspection");
      const data = await res.json();
      setSelectedLot(data.lot);
      setFailComment("");
      setFailMode(false);
      await loadLot(selectedLot.id);
      await refreshSelectedCommunity();
    } catch (err) {
      console.error(err);
      setError("Could not save failed inspection.");
    }
  };

  const askAssistant = async () => {
    try {
      const res = await fetch(`${API_BASE}/assistant`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: assistantQuestion }),
      });
      if (!res.ok) throw new Error("Could not ask assistant");
      const data = await res.json();
      setAssistantAnswer(data.answer);
    } catch (err) {
      console.error(err);
      setAssistantAnswer("Assistant could not connect yet.");
    }
  };

  if (loading) return <div style={styles.page}>Loading BuildPilot...</div>;

  return (
    <div style={styles.appShell}>
      <aside style={styles.sidebar}>
        <div style={styles.logo}>BuildPilot</div>
        <button style={styles.navButton} onClick={() => setView("communities")}>Communities</button>
        <button style={styles.navButton} onClick={() => setView("assistant")}>AI Assistant</button>
      </aside>

      <main style={styles.main}>
        {error && <div style={styles.error}>{error}</div>}

        {view === "communities" && (
          <section>
            <h1 style={styles.heading}>Communities</h1>
            <p style={styles.subheading}>Choose a community to see its dashboard and lots.</p>
            <div style={styles.formRow}>
              <input style={styles.input} value={communityName} onChange={(e) => setCommunityName(e.target.value)} placeholder="Add community" />
              <button style={styles.primaryButton} onClick={createCommunity}>Add</button>
            </div>
            <div style={styles.cardGrid}>
              {communities.map((community) => (
                <button key={community.id} style={styles.communityCard} onClick={() => loadCommunityData(community)}>
                  <h2>{community.name}</h2>
                  <p>{community.city || ""} {community.state || ""}</p>
                  <strong>{community.lot_count || 0} lots</strong>
                </button>
              ))}
            </div>
          </section>
        )}

        {view === "community" && selectedCommunity && (
          <section>
            <button style={styles.backButton} onClick={() => setView("communities")}>← Back to Communities</button>
            <h1 style={styles.heading}>{selectedCommunity.name}</h1>
            <p style={styles.subheading}>Dashboard and all lots for this community.</p>
            <div style={styles.tabRow}>
              <button style={communityTab === "dashboard" ? styles.activeTab : styles.tab} onClick={() => setCommunityTab("dashboard")}>Dashboard</button>
              <button style={communityTab === "allLots" ? styles.activeTab : styles.tab} onClick={() => setCommunityTab("allLots")}>All Lots</button>
            </div>

            {communityTab === "dashboard" && (
              <div style={styles.dashboardGrid}>
                <DashboardSection title="Ready For Inspection" lots={dashboard.ready_for_inspection} onOpenLot={loadLot} detail={(lot) => lot.current_inspection} />
                <DashboardSection title="Scheduled Today" lots={dashboard.scheduled_today} onOpenLot={loadLot} detail={(lot) => `${lot.current_inspection} • ${formatDate(lot.inspection_schedule?.scheduled_date || "")}`} />
                <DashboardSection title="Homeowner Walks" lots={dashboard.homeowner_walks} onOpenLot={loadLot} detail={(lot) => formatDate(lot.homeowner_walk?.walk_date || "")} />
                <DashboardSection title="Quality Walks" lots={dashboard.quality_walks} onOpenLot={loadLot} detail={(lot) => formatDate(lot.quality_walk?.walk_date || "")} />
                <DashboardSection title="Warranty" lots={dashboard.warranty} onOpenLot={loadLot} detail={(lot) => lot.warranty?.notes || "Pending warranty"} />
              </div>
            )}

            {communityTab === "allLots" && (
              <div>
                <div style={styles.sectionHeaderRow}>
                  <h2 style={styles.sectionTitle}>All Construction Lots</h2>
                  <button style={styles.primaryButton} onClick={() => setShowAddLot(!showAddLot)}>{showAddLot ? "Cancel" : "Add Lot"}</button>
                </div>

                {showAddLot && (
                  <div style={styles.panel}>
                    <h3 style={styles.smallHeading}>Add Lot</h3>
                    <div style={styles.formGrid}>
                      <input style={styles.input} value={lotDraft.lot_number} onChange={(e) => setLotDraft({ ...lotDraft, lot_number: e.target.value })} placeholder="Lot number" />
                      <input style={styles.input} value={lotDraft.address} onChange={(e) => setLotDraft({ ...lotDraft, address: e.target.value })} placeholder="Address" />
                      <input style={styles.input} value={lotDraft.plan} onChange={(e) => setLotDraft({ ...lotDraft, plan: e.target.value })} placeholder="Plan" />
                    </div>
                    <textarea style={styles.textarea} value={lotDraft.notes} onChange={(e) => setLotDraft({ ...lotDraft, notes: e.target.value })} placeholder="Lot notes" />
                    <button style={styles.primaryButton} onClick={createLot}>Save Lot</button>
                  </div>
                )}

                <div style={styles.lotList}>
                  {lots.length === 0 ? <p style={styles.emptyText}>No lots in this community yet.</p> : lots.map((lot) => (
                    <button key={lot.id} style={styles.lotRow} onClick={() => loadLot(lot.id)}>
                      <strong>{lotLabel(lot)}</strong>
                      <span>{lot.current_inspection}</span>
                      <span>{lot.inspection_schedule?.scheduled_date ? `Scheduled ${formatDate(lot.inspection_schedule.scheduled_date)}` : "Not scheduled"}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </section>
        )}

        {view === "lot" && selectedLot && (
          <section>
            <button style={styles.backButton} onClick={() => { setView("community"); setCommunityTab("allLots"); }}>← Back to Community</button>
            <h1 style={styles.heading}>{lotLabel(selectedLot)}</h1>
            <p style={styles.subheading}>{selectedLot.address || "No address entered"}</p>

            <div style={styles.twoColumn}>
              <div style={styles.panel}>
                <h2 style={styles.sectionTitle}>Current Inspection</h2>
                <h3 style={styles.bigInspection}>{selectedLot.current_inspection}</h3>
                <h3 style={styles.smallHeading}>Requirements To Pass</h3>
                <ul style={styles.checklist}>{selectedLot.requirements.map((item) => <li key={item}>☐ {item}</li>)}</ul>
                <div style={styles.buttonRow}>
                  <button style={styles.passButton} onClick={passInspection}>PASS</button>
                  <button style={styles.failButton} onClick={() => setFailMode(true)}>FAIL</button>
                </div>
                {failMode && (
                  <div style={styles.failBox}>
                    <textarea style={styles.textarea} value={failComment} onChange={(e) => setFailComment(e.target.value)} placeholder="Failure comments" />
                    <button style={styles.failButton} onClick={failInspection}>Save Failure</button>
                  </div>
                )}
                {nextSteps.length > 0 && (
                  <div style={styles.nextStepsBox}>
                    <h3 style={styles.smallHeading}>Next Steps After Passing {lastPassedInspection}</h3>
                    <ul style={styles.checklist}>{nextSteps.map((step) => <li key={step}>✓ {step}</li>)}</ul>
                  </div>
                )}
              </div>

              <div style={styles.panel}>
                <h2 style={styles.sectionTitle}>Lot Info</h2>
                <label style={styles.label}>Lot Number<input style={styles.input} value={selectedLot.lot_number} onChange={(e) => patchSelectedLot({ lot_number: e.target.value })} /></label>
                <label style={styles.label}>Address<input style={styles.input} value={selectedLot.address} onChange={(e) => patchSelectedLot({ address: e.target.value })} /></label>
                <label style={styles.label}>Plan<input style={styles.input} value={selectedLot.plan} onChange={(e) => patchSelectedLot({ plan: e.target.value })} /></label>
                <textarea style={styles.textarea} value={selectedLot.notes} onChange={(e) => patchSelectedLot({ notes: e.target.value })} placeholder="Lot notes" />
                <button style={styles.primaryButton} onClick={saveLotInfo}>Save Lot Info</button>
              </div>

              <div style={styles.panel}>
                <h2 style={styles.sectionTitle}>Inspection Schedule</h2>
                <p style={styles.muted}>Only inspection date and comments live here.</p>
                <label style={styles.label}>Scheduled Date<input style={styles.input} type="date" value={selectedLot.inspection_schedule?.scheduled_date || ""} onChange={(e) => patchSelectedLot({ inspection_schedule: { ...selectedLot.inspection_schedule, scheduled_date: e.target.value } })} /></label>
                <textarea style={styles.textarea} value={selectedLot.inspection_schedule?.comments || ""} onChange={(e) => patchSelectedLot({ inspection_schedule: { ...selectedLot.inspection_schedule, comments: e.target.value } })} placeholder="Inspection comments" />
                <button style={styles.primaryButton} onClick={saveInspectionSchedule}>Save Inspection Schedule</button>
              </div>

              <div style={styles.panel}>
                <h2 style={styles.sectionTitle}>Homeowner Walk</h2>
                <label style={styles.label}>Walk Date<input style={styles.input} type="date" value={selectedLot.homeowner_walk?.walk_date || ""} onChange={(e) => patchSelectedLot({ homeowner_walk: { ...selectedLot.homeowner_walk, walk_date: e.target.value } })} /></label>
                <textarea style={styles.textarea} value={selectedLot.homeowner_walk?.comments || ""} onChange={(e) => patchSelectedLot({ homeowner_walk: { ...selectedLot.homeowner_walk, comments: e.target.value } })} placeholder="Homeowner walk comments" />
                <button style={styles.primaryButton} onClick={saveHomeownerWalk}>Save Homeowner Walk</button>
              </div>

              <div style={styles.panel}>
                <h2 style={styles.sectionTitle}>Quality Walk</h2>
                <label style={styles.label}>Quality Walk Date<input style={styles.input} type="date" value={selectedLot.quality_walk?.walk_date || ""} onChange={(e) => patchSelectedLot({ quality_walk: { ...selectedLot.quality_walk, walk_date: e.target.value } })} /></label>
                <textarea style={styles.textarea} value={selectedLot.quality_walk?.comments || ""} onChange={(e) => patchSelectedLot({ quality_walk: { ...selectedLot.quality_walk, comments: e.target.value } })} placeholder="Quality walk comments" />
                <button style={styles.primaryButton} onClick={saveQualityWalk}>Save Quality Walk</button>
              </div>

              <div style={styles.panel}>
                <h2 style={styles.sectionTitle}>Warranty</h2>
                <label style={styles.label}>Status<select style={styles.input} value={selectedLot.warranty?.status || "none"} onChange={(e) => patchSelectedLot({ warranty: { ...selectedLot.warranty, status: e.target.value } })}><option value="none">No Warranty</option><option value="pending">Pending</option><option value="complete">Complete</option></select></label>
                <textarea style={styles.textarea} value={selectedLot.warranty?.notes || ""} onChange={(e) => patchSelectedLot({ warranty: { ...selectedLot.warranty, notes: e.target.value } })} placeholder="Warranty notes" />
                <button style={styles.primaryButton} onClick={saveWarranty}>Save Warranty</button>
              </div>

              {selectedLot.history && selectedLot.history.length > 0 && (
                <div style={styles.panel}>
                  <h2 style={styles.sectionTitle}>Inspection History</h2>
                  {selectedLot.history.map((item) => (
                    <div key={item.id} style={styles.historyItem}>
                      <strong>{item.result.toUpperCase()}</strong> — {item.inspection_name}
                      {item.comment && <div>{item.comment}</div>}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        )}

        {view === "assistant" && (
          <section>
            <h1 style={styles.heading}>AI Assistant</h1>
            <p style={styles.subheading}>The agent layer comes after the workflow is locked in.</p>
            <div style={styles.panel}>
              <textarea style={styles.textarea} value={assistantQuestion} onChange={(e) => setAssistantQuestion(e.target.value)} placeholder="Ask BuildPilot something..." />
              <button style={styles.primaryButton} onClick={askAssistant}>Ask</button>
              {assistantAnswer && <p style={styles.answer}>{assistantAnswer}</p>}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}

function DashboardSection({ title, lots, onOpenLot, detail }: { title: string; lots: Lot[]; onOpenLot: (lotId: number) => void; detail: (lot: Lot) => string; }) {
  return (
    <div style={styles.dashboardCard}>
      <h2 style={styles.sectionTitle}>{title}</h2>
      {lots.length === 0 ? <p style={styles.emptyText}>Nothing here right now.</p> : lots.map((lot) => (
        <button key={lot.id} style={styles.dashboardLot} onClick={() => onOpenLot(lot.id)}>
          <strong>{lotLabel(lot)}</strong>
          <span>{detail(lot)}</span>
        </button>
      ))}
    </div>
  );
}

const styles: Record<string, CSSProperties> = {
  appShell: { minHeight: "100vh", display: "flex", background: "#f5f7fb", color: "#172033", fontFamily: "Arial, sans-serif" },
  page: { padding: 24, fontFamily: "Arial, sans-serif" },
  sidebar: { width: 230, background: "#111827", color: "white", padding: 20, boxSizing: "border-box" },
  logo: { fontSize: 28, fontWeight: 800, marginBottom: 30 },
  navButton: { display: "block", width: "100%", textAlign: "left", padding: "12px 14px", marginBottom: 10, borderRadius: 10, border: "1px solid #374151", background: "#1f2937", color: "white", cursor: "pointer", fontSize: 16 },
  main: { flex: 1, padding: 28, boxSizing: "border-box", overflowX: "hidden" },
  heading: { margin: 0, fontSize: 38, color: "#111827" },
  subheading: { color: "#6b7280", margin: "8px 0 24px" },
  formRow: { display: "flex", gap: 10, marginBottom: 24 },
  formGrid: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 10, marginBottom: 10 },
  input: { padding: "11px 12px", border: "1px solid #d1d5db", borderRadius: 10, fontSize: 15, boxSizing: "border-box", width: "100%", background: "white", color: "#111827" },
  textarea: { width: "100%", minHeight: 78, padding: 12, border: "1px solid #d1d5db", borderRadius: 10, fontSize: 15, boxSizing: "border-box", marginTop: 10, background: "white", color: "#111827" },
  label: { display: "flex", flexDirection: "column", gap: 6, color: "#374151", fontSize: 14, textAlign: "left", marginBottom: 10 },
  primaryButton: { padding: "11px 16px", border: "none", borderRadius: 10, background: "#2563eb", color: "white", cursor: "pointer", fontWeight: 700 },
  backButton: { border: "none", background: "transparent", color: "#2563eb", cursor: "pointer", marginBottom: 12, fontWeight: 700 },
  cardGrid: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 16 },
  communityCard: { textAlign: "left", background: "white", border: "1px solid #e5e7eb", borderRadius: 16, padding: 20, cursor: "pointer", color: "#111827" },
  tabRow: { display: "flex", gap: 10, marginBottom: 22 },
  tab: { padding: "10px 16px", borderRadius: 999, border: "1px solid #d1d5db", background: "white", cursor: "pointer", color: "#111827" },
  activeTab: { padding: "10px 16px", borderRadius: 999, border: "1px solid #2563eb", background: "#dbeafe", color: "#1d4ed8", cursor: "pointer", fontWeight: 700 },
  dashboardGrid: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 16 },
  dashboardCard: { background: "white", border: "1px solid #e5e7eb", borderRadius: 16, padding: 18, minHeight: 160 },
  sectionHeaderRow: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, marginBottom: 12 },
  sectionTitle: { marginTop: 0, color: "#111827" },
  smallHeading: { margin: "10px 0", color: "#374151" },
  dashboardLot: { display: "flex", flexDirection: "column", gap: 4, width: "100%", textAlign: "left", padding: 12, marginBottom: 8, borderRadius: 12, border: "1px solid #e5e7eb", background: "#f9fafb", color: "#111827", cursor: "pointer" },
  emptyText: { color: "#9ca3af" },
  lotList: { display: "flex", flexDirection: "column", gap: 10, marginTop: 12 },
  lotRow: { display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 12, textAlign: "left", background: "white", border: "1px solid #e5e7eb", borderRadius: 14, padding: 16, cursor: "pointer", color: "#111827" },
  twoColumn: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: 18, alignItems: "start" },
  panel: { background: "white", border: "1px solid #e5e7eb", borderRadius: 16, padding: 20, marginBottom: 18 },
  bigInspection: { fontSize: 24, margin: "8px 0 18px", color: "#1d4ed8" },
  checklist: { lineHeight: 1.8, paddingLeft: 20 },
  buttonRow: { display: "flex", gap: 10, marginTop: 20 },
  passButton: { padding: "12px 18px", border: "none", borderRadius: 10, background: "#16a34a", color: "white", cursor: "pointer", fontWeight: 800 },
  failButton: { padding: "12px 18px", border: "none", borderRadius: 10, background: "#dc2626", color: "white", cursor: "pointer", fontWeight: 800, marginTop: 10 },
  failBox: { marginTop: 16, padding: 14, borderRadius: 12, background: "#fef2f2", border: "1px solid #fecaca" },
  nextStepsBox: { marginTop: 16, padding: 14, borderRadius: 12, background: "#ecfdf5", border: "1px solid #bbf7d0" },
  historyItem: { padding: 10, background: "#f9fafb", border: "1px solid #e5e7eb", borderRadius: 10, marginBottom: 8 },
  error: { background: "#fef2f2", color: "#991b1b", padding: 12, borderRadius: 10, marginBottom: 16, border: "1px solid #fecaca" },
  muted: { color: "#6b7280", marginTop: -4 },
  answer: { background: "#eef2ff", padding: 14, borderRadius: 10, color: "#1e1b4b" },
};
