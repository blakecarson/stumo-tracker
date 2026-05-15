import { useState, useEffect, useMemo } from "react";

// ─────────────────────────────────────────────────────────────────
// 🔧 CONFIGURATION — Google Apps Script Web App endpoint
// This bypasses CORS limitations of direct CSV export.
// To redeploy: in Apps Script → Deploy → New deployment → Web App
// ─────────────────────────────────────────────────────────────────
const APPS_SCRIPT_URL = "https://script.google.com/macros/s/AKfycbz__AjSYEMK0oW3M02oBWGK13wQz2_BXH8gw7El90epa-zouRuyppIgH5epp0a1hZw6/exec";

// Sheet tab names (must match exactly what you named them)
const PROSPECTS_TAB = "Prospects";
const CALLLOG_TAB   = "Call Log";

// Builds the API URL for a given tab — calls your Apps Script with tab name as query param
function apiUrl(tabName) {
  return `${APPS_SCRIPT_URL}?tab=${encodeURIComponent(tabName)}`;
}

// Parse CSV/TSV text → array of objects using first row as keys.
// Auto-detects tab- vs comma-separated.
function parseCsv(text) {
  const lines = text.trim().split(/\r?\n/);
  if (lines.length < 2) return [];

  // Detect delimiter — if first line has more tabs than commas, treat as TSV
  const firstLine = lines[0];
  const tabCount = (firstLine.match(/\t/g) || []).length;
  const commaCount = (firstLine.match(/,/g) || []).length;
  const delim = tabCount > commaCount ? "\t" : ",";

  const parseRow = (line) => {
    if (delim === "\t") {
      return line.split("\t").map(v => v.trim());
    }
    // CSV with quoted-field handling
    const vals = [];
    let cur = "", inQ = false;
    for (const ch of line) {
      if (ch === '"') { inQ = !inQ; }
      else if (ch === "," && !inQ) { vals.push(cur); cur = ""; }
      else cur += ch;
    }
    vals.push(cur);
    return vals.map(v => v.replace(/^"|"$/g, "").trim());
  };

  const headers = parseRow(lines[0]);
  return lines.slice(1)
    .filter(l => l.trim().length > 0)
    .map((line, i) => {
      const vals = parseRow(line);
      const obj = { id: i + 1 };
      headers.forEach((h, idx) => { obj[h] = (vals[idx] || "").trim(); });
      return obj;
    });
}

// ── Brand Colors ─────────────────────────────────────────────────
const C = {
  cardinal:     "#CC0033",
  cardinalDark: "#9A0025",
  navy:         "#003366",
  navyLight:    "#1a4a8a",
  stumoBlack:   "#1A1A1A",
  stumoOrange:  "#F5761A",
  parchment:    "#F7F4F0",
  hairline:     "#E0D8CF",
  iron:         "#555555",
  smoke:        "#999999",
  white:        "#FFFFFF",
  greenFill:    "#D6EFD6",
  greenText:    "#1E5C1E",
  yellowFill:   "#FFF5CC",
  yellowText:   "#7A6000",
  redFill:      "#FFE0E0",
  redText:      "#9A0025",
  blueFill:     "#D0DCF0",
};

const STATUS_CONFIG = {
  "Not Asked":  { bg: "#F4F4F4",    text: C.iron,       dot: C.smoke },
  "Asked":      { bg: C.yellowFill, text: C.yellowText, dot: "#F5A623" },
  "Committed":  { bg: C.greenFill,  text: C.greenText,  dot: "#27AE60" },
  "Pending":    { bg: C.blueFill,   text: C.navy,       dot: C.navyLight },
  "Declined":   { bg: C.redFill,    text: C.redText,    dot: C.cardinal },
};

const RESULT_CONFIG = {
  "Left Voicemail":       { color: C.smoke },
  "Talked — No Ask Yet":  { color: C.iron },
  "Asked — Committed":    { color: C.greenText },
  "Asked — Pending":      { color: C.yellowText },
  "Asked — Declined":     { color: C.redText },
  "Follow-Up Needed":     { color: C.stumoOrange },
};

// ── Reusable UI ──────────────────────────────────────────────────
function StatPill({ label, value, accent = C.white }) {
  return (
    <div style={{ background:"rgba(255,255,255,0.12)", borderRadius:"10px", padding:"0.55rem 1.1rem",
      backdropFilter:"blur(8px)", border:"1px solid rgba(255,255,255,0.18)", minWidth:"80px" }}>
      <div style={{ fontSize:"1.4rem", fontWeight:800, color:accent, lineHeight:1 }}>{value}</div>
      <div style={{ fontSize:"0.58rem", color:"rgba(255,255,255,0.65)", textTransform:"uppercase", letterSpacing:"0.12em", marginTop:"3px" }}>{label}</div>
    </div>
  );
}

function Badge({ status }) {
  const cfg = STATUS_CONFIG[status] || STATUS_CONFIG["Not Asked"];
  return (
    <span style={{ background:cfg.bg, color:cfg.text, fontSize:"0.66rem", fontWeight:700,
      padding:"3px 9px", borderRadius:"20px", letterSpacing:"0.04em", whiteSpace:"nowrap",
      display:"inline-flex", alignItems:"center", gap:"5px" }}>
      <span style={{ width:6, height:6, borderRadius:"50%", background:cfg.dot, flexShrink:0 }} />
      {status}
    </span>
  );
}

function NavTab({ id, label, active, onClick, count }) {
  return (
    <button onClick={() => onClick(id)} style={{
      background: active ? C.white : "transparent", border:"none",
      padding:"0.85rem 1.1rem", fontSize:"0.67rem", fontFamily:"'Georgia',serif",
      letterSpacing:"0.18em", textTransform:"uppercase",
      color: active ? C.cardinal : C.iron, cursor:"pointer",
      borderBottom: active ? `2.5px solid ${C.cardinal}` : "2.5px solid transparent",
      fontWeight: active ? "bold" : "normal",
      display:"flex", alignItems:"center", gap:"6px", flexShrink:0, transition:"all 0.2s",
    }}>
      {label}
      {count !== undefined && (
        <span style={{ background: active ? C.cardinal : C.hairline, color: active ? C.white : C.iron,
          fontSize:"0.6rem", fontWeight:700, padding:"1px 6px", borderRadius:"10px" }}>{count}</span>
      )}
    </button>
  );
}

// ── Loading / Error States ───────────────────────────────────────
function LoadingState() {
  return (
    <div style={{ padding:"3rem", textAlign:"center", color:C.smoke }}>
      <div style={{ fontSize:"2rem", marginBottom:"0.5rem" }}>⏳</div>
      <div style={{ fontSize:"0.8rem", letterSpacing:"0.1em" }}>Loading from Google Sheets…</div>
    </div>
  );
}

function SetupState() {
  return (
    <div style={{ margin:"1.5rem", background:C.white, borderRadius:"12px", border:`2px dashed ${C.cardinal}`,
      padding:"2rem", textAlign:"center" }}>
      <div style={{ fontSize:"2rem", marginBottom:"0.8rem" }}>🔗</div>
      <div style={{ fontWeight:700, color:C.navy, fontSize:"0.9rem", marginBottom:"0.5rem" }}>Connect Your Apps Script Web App</div>
      <div style={{ color:C.iron, fontSize:"0.78rem", lineHeight:1.7, maxWidth:"400px", margin:"0 auto" }}>
        Replace <code style={{ background:"#F4F4F4", padding:"2px 6px", borderRadius:"4px", fontSize:"0.75rem" }}>APPS_SCRIPT_URL</code> at the top of this file with your deployed web app URL.
      </div>
    </div>
  );
}

function ErrorState({ msg, onRetry, onManualLoad }) {
  const [showPaste, setShowPaste] = useState(false);
  const [pCsv, setPCsv] = useState("");
  const [cCsv, setCCsv] = useState("");

  const handleLoad = () => {
    onManualLoad(pCsv, cCsv);
    setShowPaste(false);
  };

  return (
    <div style={{ margin:"1.5rem" }}>
      <div style={{ background:C.redFill, borderRadius:"12px", border:`1px solid ${C.cardinal}`,
        padding:"1.5rem", textAlign:"center", marginBottom:"1rem" }}>
        <div style={{ fontSize:"1.5rem", marginBottom:"0.5rem" }}>⚠️</div>
        <div style={{ fontWeight:700, color:C.redText, marginBottom:"0.4rem" }}>Couldn't auto-load from Google Sheets</div>
        <div style={{ color:C.iron, fontSize:"0.75rem", marginBottom:"1rem", lineHeight:1.5, maxWidth:"500px", margin:"0 auto 1rem" }}>{msg}</div>
        <div style={{ display:"flex", gap:"0.5rem", justifyContent:"center", flexWrap:"wrap" }}>
          <button onClick={onRetry} style={{ background:C.cardinal, color:C.white, border:"none",
            padding:"6px 18px", borderRadius:"20px", fontSize:"0.75rem", fontWeight:700, cursor:"pointer" }}>
            ↻ Retry Auto-Load
          </button>
          <button onClick={() => setShowPaste(!showPaste)} style={{ background:C.navy, color:C.white, border:"none",
            padding:"6px 18px", borderRadius:"20px", fontSize:"0.75rem", fontWeight:700, cursor:"pointer" }}>
            {showPaste ? "Hide" : "Paste CSV Manually"}
          </button>
        </div>
      </div>

      {showPaste && (
        <div style={{ background:C.white, borderRadius:"12px", border:`1px solid ${C.hairline}`, padding:"1.2rem" }}>
          <div style={{ fontSize:"0.78rem", color:C.iron, marginBottom:"0.8rem", lineHeight:1.6 }}>
            <strong style={{ color:C.navy }}>Workaround:</strong> In Google Sheets, go to <strong>File → Download → CSV</strong> for each tab, open the downloaded files in any text editor, and paste the contents below. Or copy directly from the sheet (Ctrl/Cmd + A → Ctrl/Cmd + C) and paste — the app handles both formats.
          </div>

          <label style={{ fontSize:"0.7rem", fontWeight:700, color:C.cardinal, letterSpacing:"0.1em", textTransform:"uppercase", display:"block", marginBottom:"4px" }}>Prospects CSV</label>
          <textarea value={pCsv} onChange={e => setPCsv(e.target.value)} placeholder="First,Last,Relationship,Status,Monthly,Ask,LastContact,Notes&#10;James,Hartwell,Church,Not Asked,0,$250/mo,,Pastor..."
            style={{ width:"100%", height:"100px", fontFamily:"monospace", fontSize:"0.7rem", padding:"8px",
            border:`1px solid ${C.hairline}`, borderRadius:"6px", marginBottom:"0.8rem", boxSizing:"border-box" }} />

          <label style={{ fontSize:"0.7rem", fontWeight:700, color:C.cardinal, letterSpacing:"0.1em", textTransform:"uppercase", display:"block", marginBottom:"4px" }}>Call Log CSV</label>
          <textarea value={cCsv} onChange={e => setCCsv(e.target.value)} placeholder="First,Last,Date,Type,Result,FollowUp,Notes&#10;Mark,Delgado,05/10/2026,Phone Call,Asked — Committed,,$250/mo..."
            style={{ width:"100%", height:"100px", fontFamily:"monospace", fontSize:"0.7rem", padding:"8px",
            border:`1px solid ${C.hairline}`, borderRadius:"6px", marginBottom:"0.8rem", boxSizing:"border-box" }} />

          <button onClick={handleLoad} style={{ background:C.cardinal, color:C.white, border:"none",
            padding:"8px 24px", borderRadius:"20px", fontSize:"0.78rem", fontWeight:700, cursor:"pointer" }}>
            Load Pasted Data
          </button>
        </div>
      )}
    </div>
  );
}

// ── Dashboard Tab ────────────────────────────────────────────────
function DashboardTab({ prospects, calls }) {
  const GOAL = 2500;
  const committed = prospects.filter(p => p.Status === "Committed").reduce((s, p) => s + (parseFloat(p.Monthly) || 0), 0);
  const pending   = prospects.filter(p => p.Status === "Pending").reduce((s, p) => s + (parseFloat(p.Monthly) || 0), 0);
  const remaining = Math.max(0, GOAL - committed);
  const pct = Math.min(100, Math.round((committed / GOAL) * 100));
  const barFilled = Math.round((pct / 100) * 28);

  const pipeline = Object.keys(STATUS_CONFIG).map(s => ({
    status: s, count: prospects.filter(p => p.Status === s).length,
  }));

  const commitCount  = calls.filter(c => c.Result === "Asked — Committed").length;
  const followUpCount = calls.filter(c => c.Result === "Follow-Up Needed" || c.Result === "Asked — Pending").length;

  return (
    <div style={{ padding:"0" }}>

      {/* Goal Card */}
      <div style={{ margin:"1.2rem", background:C.white, borderRadius:"12px", border:`1px solid ${C.hairline}`,
        overflow:"hidden", boxShadow:"0 2px 8px rgba(0,0,0,0.06)" }}>
        <div style={{ background:C.navy, padding:"0.9rem 1.2rem", display:"flex", justifyContent:"space-between", alignItems:"center" }}>
          <span style={{ color:C.white, fontWeight:700, fontSize:"0.78rem", letterSpacing:"0.1em", textTransform:"uppercase" }}>Monthly Support Goal</span>
          <span style={{ color:"rgba(255,255,255,0.55)", fontSize:"0.7rem" }}>Due Aug 13</span>
        </div>

        <div style={{ padding:"1.2rem 1.2rem 0.5rem" }}>
          <div style={{ display:"flex", justifyContent:"space-between", marginBottom:"0.4rem" }}>
            <span style={{ fontSize:"0.66rem", color:C.smoke, fontFamily:"monospace", letterSpacing:"0.06em" }}>
              {"█".repeat(barFilled)}{"░".repeat(28 - barFilled)}
            </span>
            <span style={{ fontSize:"0.9rem", fontWeight:800, color: pct >= 100 ? C.greenText : C.cardinal }}>{pct}%</span>
          </div>
          <div style={{ height:"10px", background:C.hairline, borderRadius:"6px", overflow:"hidden" }}>
            <div style={{ height:"100%", width:`${pct}%`,
              background: pct >= 100
                ? `linear-gradient(90deg,${C.greenText},#27AE60)`
                : `linear-gradient(90deg,${C.cardinal},${C.stumoOrange})`,
              borderRadius:"6px", transition:"width 0.6s ease" }} />
          </div>
        </div>

        <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr 1fr", padding:"0.8rem 1.2rem 1.2rem", gap:"0.8rem" }}>
          {[
            { label:"Committed", val:`$${committed.toLocaleString()}`, bg:C.greenFill,  text:C.greenText },
            { label:"Pending",   val:`$${pending.toLocaleString()}`,   bg:C.yellowFill, text:C.yellowText },
            { label:"Remaining", val:`$${remaining.toLocaleString()}`, bg:C.redFill,    text:C.redText },
          ].map(({ label, val, bg, text }) => (
            <div key={label} style={{ background:bg, borderRadius:"8px", padding:"0.7rem", textAlign:"center" }}>
              <div style={{ fontSize:"1.1rem", fontWeight:800, color:text }}>{val}</div>
              <div style={{ fontSize:"0.58rem", color:text, opacity:0.8, textTransform:"uppercase", letterSpacing:"0.1em", marginTop:"2px" }}>{label}</div>
            </div>
          ))}
        </div>

        <div style={{ borderTop:`1px solid ${C.hairline}`, padding:"0.7rem 1.2rem", background:"#FAFAFA",
          display:"flex", gap:"1.5rem", flexWrap:"wrap" }}>
          {[
            { label:"avg gift target", val:"$100/mo" },
            { label:"min ask",         val:"$250" },
            { label:"donors needed",   val:"25" },
          ].map(({ label, val }) => (
            <div key={label} style={{ fontSize:"0.68rem" }}>
              <span style={{ fontWeight:700, color:C.navy }}>{val}</span>
              <span style={{ color:C.smoke }}> · {label}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Pipeline + Activity */}
      <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:"1rem", margin:"0 1.2rem 1.2rem" }}>
        <div style={{ background:C.white, borderRadius:"12px", border:`1px solid ${C.hairline}`,
          overflow:"hidden", boxShadow:"0 2px 6px rgba(0,0,0,0.05)" }}>
          <div style={{ background:C.cardinal, padding:"0.7rem 1rem" }}>
            <span style={{ color:C.white, fontWeight:700, fontSize:"0.73rem", letterSpacing:"0.1em", textTransform:"uppercase" }}>Pipeline</span>
          </div>
          {pipeline.map(({ status, count }) => (
            <div key={status} style={{ display:"flex", justifyContent:"space-between", alignItems:"center",
              padding:"0.55rem 1rem", borderBottom:`1px solid ${C.hairline}` }}>
              <Badge status={status} />
              <span style={{ fontWeight:700, fontSize:"1rem", color:C.navy }}>{count}</span>
            </div>
          ))}
        </div>

        <div style={{ background:C.white, borderRadius:"12px", border:`1px solid ${C.hairline}`,
          overflow:"hidden", boxShadow:"0 2px 6px rgba(0,0,0,0.05)" }}>
          <div style={{ background:C.stumoBlack, padding:"0.7rem 1rem" }}>
            <span style={{ color:C.white, fontWeight:700, fontSize:"0.73rem", letterSpacing:"0.1em", textTransform:"uppercase" }}>Activity</span>
          </div>
          {[
            { label:"Total Calls Logged", val:calls.length,                                                         accent:C.navy },
            { label:"Commitments",        val:commitCount,                                                           accent:C.greenText },
            { label:"Follow-Ups Needed",  val:followUpCount,                                                         accent:C.stumoOrange },
            { label:"Total Donors",       val:prospects.filter(p => p.Status==="Committed").length,                  accent:C.greenText },
          ].map(({ label, val, accent }) => (
            <div key={label} style={{ display:"flex", justifyContent:"space-between", alignItems:"center",
              padding:"0.55rem 1rem", borderBottom:`1px solid ${C.hairline}` }}>
              <span style={{ fontSize:"0.7rem", color:C.iron }}>{label}</span>
              <span style={{ fontWeight:800, fontSize:"1.1rem", color:accent }}>{val}</span>
            </div>
          ))}
          <div style={{ padding:"0.8rem 1rem", background:"#FAFAFA" }}>
            <div style={{ fontSize:"0.64rem", color:C.smoke, fontStyle:"italic", lineHeight:1.6 }}>
              "The harvest is plentiful, but the laborers are few." — Matt 9:37
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Prospects Tab ─────────────────────────────────────────────────
function ProspectsTab({ prospects }) {
  const [filter, setFilter] = useState("All");
  const statuses = ["All", ...Object.keys(STATUS_CONFIG)];
  const filtered = filter === "All" ? prospects : prospects.filter(p => p.Status === filter);

  return (
    <div>
      <div style={{ display:"flex", gap:"0.4rem", padding:"0.9rem 1.2rem", borderBottom:`1px solid ${C.hairline}`,
        overflowX:"auto", background:C.white, alignItems:"center" }}>
        {statuses.map(s => (
          <button key={s} onClick={() => setFilter(s)} style={{
            background: filter===s ? C.navy : C.parchment,
            color: filter===s ? C.white : C.iron,
            border:`1px solid ${filter===s ? C.navy : C.hairline}`,
            padding:"4px 12px", borderRadius:"20px", fontSize:"0.67rem",
            fontWeight:600, cursor:"pointer", whiteSpace:"nowrap", transition:"all 0.15s",
          }}>
            {s} <span style={{ opacity:0.65 }}>({s==="All" ? prospects.length : prospects.filter(p=>p.Status===s).length})</span>
          </button>
        ))}
        <span style={{ marginLeft:"auto", fontSize:"0.65rem", color:C.smoke, whiteSpace:"nowrap" }}>
          Read-only · edit in Google Sheets
        </span>
      </div>

      <div style={{ overflowX:"auto" }}>
        <table style={{ width:"100%", borderCollapse:"collapse", fontSize:"0.75rem" }}>
          <thead>
            <tr style={{ background:C.navy }}>
              {["Name","Relationship","Status","Ask","Monthly $","Last Contact","Notes"].map(h => (
                <th key={h} style={{ color:C.white, padding:"0.6rem 0.9rem", textAlign:"left",
                  fontWeight:600, fontSize:"0.63rem", letterSpacing:"0.1em", textTransform:"uppercase", whiteSpace:"nowrap" }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filtered.map((p, i) => (
              <tr key={p.id} style={{ background: i%2===0 ? C.white : C.parchment, borderBottom:`1px solid ${C.hairline}` }}>
                <td style={{ padding:"0.6rem 0.9rem", fontWeight:600, color:C.stumoBlack, whiteSpace:"nowrap" }}>{p.First} {p.Last}</td>
                <td style={{ padding:"0.6rem 0.9rem", color:C.iron }}>{p.Relationship}</td>
                <td style={{ padding:"0.6rem 0.9rem" }}><Badge status={p.Status} /></td>
                <td style={{ padding:"0.6rem 0.9rem", color:C.iron }}>{p.Ask}</td>
                <td style={{ padding:"0.6rem 0.9rem", fontWeight: p.Status==="Committed" ? 700 : 400,
                  color: p.Status==="Committed" ? C.greenText : C.smoke }}>
                  {p.Status==="Committed" && p.Monthly ? `$${parseFloat(p.Monthly).toLocaleString()}` : "—"}
                </td>
                <td style={{ padding:"0.6rem 0.9rem", color:C.iron }}>{p.LastContact || "—"}</td>
                <td style={{ padding:"0.6rem 0.9rem", color:C.smoke, maxWidth:"200px",
                  overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>{p.Notes || "—"}</td>
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr><td colSpan={7} style={{ padding:"2rem", textAlign:"center", color:C.smoke, fontSize:"0.75rem" }}>
                No prospects with this status yet.
              </td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ── Call Log Tab ──────────────────────────────────────────────────
function CallLogTab({ calls }) {
  return (
    <div>
      <div style={{ padding:"0.7rem 1.2rem", borderBottom:`1px solid ${C.hairline}`, background:C.white,
        display:"flex", justifyContent:"flex-end" }}>
        <span style={{ fontSize:"0.65rem", color:C.smoke }}>Read-only · log calls in Google Sheets</span>
      </div>
      <div style={{ overflowX:"auto" }}>
        <table style={{ width:"100%", borderCollapse:"collapse", fontSize:"0.75rem" }}>
          <thead>
            <tr style={{ background:C.cardinal }}>
              {["Name","Date","Type","Result","Follow-Up","Notes"].map(h => (
                <th key={h} style={{ color:C.white, padding:"0.6rem 0.9rem", textAlign:"left",
                  fontWeight:600, fontSize:"0.63rem", letterSpacing:"0.1em", textTransform:"uppercase", whiteSpace:"nowrap" }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {[...calls].reverse().map((c, i) => {
              const cfg = RESULT_CONFIG[c.Result] || { color:C.iron };
              return (
                <tr key={c.id} style={{ background: i%2===0 ? C.white : C.parchment, borderBottom:`1px solid ${C.hairline}` }}>
                  <td style={{ padding:"0.6rem 0.9rem", fontWeight:600, color:C.stumoBlack, whiteSpace:"nowrap" }}>{c.First} {c.Last}</td>
                  <td style={{ padding:"0.6rem 0.9rem", color:C.iron, whiteSpace:"nowrap" }}>{c.Date}</td>
                  <td style={{ padding:"0.6rem 0.9rem", color:C.iron }}>{c.Type}</td>
                  <td style={{ padding:"0.6rem 0.9rem" }}><span style={{ color:cfg.color, fontWeight:600 }}>{c.Result}</span></td>
                  <td style={{ padding:"0.6rem 0.9rem", color: c.FollowUp ? C.stumoOrange : C.smoke,
                    fontWeight: c.FollowUp ? 600 : 400 }}>{c.FollowUp || "—"}</td>
                  <td style={{ padding:"0.6rem 0.9rem", color:C.smoke, maxWidth:"200px",
                    overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>{c.Notes || "—"}</td>
                </tr>
              );
            })}
            {calls.length === 0 && (
              <tr><td colSpan={6} style={{ padding:"2rem", textAlign:"center", color:C.smoke, fontSize:"0.75rem" }}>
                No calls logged yet.
              </td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ── Scripts Tab ───────────────────────────────────────────────────
function ScriptsTab() {
  const sections = [
    { title:"The 5-Step Ask", color:C.navy, items:[
      { label:"1 · Reconnect",           body:"Catch up genuinely. Ask about their life first — listen more than you talk." },
      { label:"2 · Cast Vision",          body:"Share what God is doing on campus. One specific student story > general info." },
      { label:"3 · Invite to Partner",    body:"\"I'd love to invite you to partner with me at $250/month.\"" },
      { label:"4 · Silence",             body:"Don't fill the space. Let them respond. This is the hardest step." },
      { label:"5 · Next Step",           body:"Confirm amount, start date, and how (online link, check, etc.)." },
    ]},
    { title:"Phone Script", color:C.cardinal, items:[
      { label:"Opening",   body:"\"Hey [name], it's [you]. Got 10 minutes?\"" },
      { label:"Connect",   body:"\"Before I tell you why I called — how's [specific thing about them]?\"" },
      { label:"Vision",    body:"Share ONE specific student story or campus win this week." },
      { label:"Ask",       body:"\"I'm raising support for full-time campus ministry at U of A. Would you consider partnering at $250/mo? Even $100/mo makes a real impact.\"" },
      { label:"Objection", body:"\"Totally understand. The floor I'm hoping for is $100/mo — would that work?\"" },
      { label:"Confirm",   body:"Get amount, start date, payment method. Send the link same day." },
    ]},
    { title:"Objection Responses", color:C.stumoOrange, items:[
      { label:"\"I need to think about it\"", body:"\"Of course — can I check back next Tuesday?\" → log it." },
      { label:"\"I can't right now\"",        body:"\"Totally understand. Could I share a one-time option?\"" },
      { label:"\"Money's tight\"",            body:"\"I get it. Would you be willing to pray for me weekly?\"" },
      { label:"\"How much do you need?\"",    body:"Be honest: $2,500/month for full-time campus ministry at U of A." },
    ]},
    { title:"Weekly Rhythm", color:C.stumoBlack, items:[
      { label:"Mon–Thu mornings", body:"3–5 calls before noon → 15–20 calls/week" },
      { label:"Friday",           body:"Thank-you notes/texts to all who committed this week" },
      { label:"Saturday",         body:"Plan next week's call list. Review pipeline." },
      { label:"Sunday",           body:"Rest. No fundraising." },
    ]},
    { title:"Goal Math", color:"#2E6E5E", items:[
      { label:"Goal",                body:"$2,500/month by August 13" },
      { label:"Avg gift",            body:"$100/month → 25 committed donors needed" },
      { label:"Min ask",             body:"$250/month | floor: $100/month" },
      { label:"At 30% commit rate",  body:"Ask ~80–85 people total" },
      { label:"At 15 asks/week",     body:"~6 weeks — start NOW" },
    ]},
  ];

  return (
    <div style={{ padding:"1.2rem", display:"flex", flexDirection:"column", gap:"1.2rem" }}>
      {sections.map(({ title, color, items }) => (
        <div key={title} style={{ background:C.white, borderRadius:"12px", border:`1px solid ${C.hairline}`,
          overflow:"hidden", boxShadow:"0 2px 6px rgba(0,0,0,0.05)" }}>
          <div style={{ background:color, padding:"0.7rem 1.1rem" }}>
            <span style={{ color:C.white, fontWeight:700, fontSize:"0.76rem", letterSpacing:"0.12em", textTransform:"uppercase" }}>{title}</span>
          </div>
          {items.map(({ label, body }) => (
            <div key={label} style={{ display:"grid", gridTemplateColumns:"190px 1fr",
              borderBottom:`1px solid ${C.hairline}`, padding:"0.65rem 1.1rem", gap:"1rem", alignItems:"start" }}>
              <span style={{ fontSize:"0.72rem", fontWeight:700, color:color }}>{label}</span>
              <span style={{ fontSize:"0.72rem", color:C.iron, lineHeight:1.5 }}>{body}</span>
            </div>
          ))}
        </div>
      ))}
      <div style={{ background:C.navy, borderRadius:"12px", padding:"1.2rem", textAlign:"center" }}>
        <div style={{ fontSize:"0.78rem", color:"rgba(255,255,255,0.85)", fontStyle:"italic", lineHeight:1.8 }}>
          "The harvest is plentiful, but the laborers are few;<br />therefore pray earnestly to the Lord of the harvest."
        </div>
        <div style={{ fontSize:"0.63rem", color:C.stumoOrange, marginTop:"0.5rem", fontWeight:700, letterSpacing:"0.15em" }}>— MATTHEW 9:37–38</div>
      </div>
    </div>
  );
}

// ── Root App ──────────────────────────────────────────────────────
export default function App() {
  const [tab, setTab]           = useState("dashboard");
  const [prospects, setProspects] = useState([]);
  const [calls, setCalls]         = useState([]);
  const [loading, setLoading]     = useState(true);
  const [error, setError]         = useState(null);
  const [lastRefresh, setLastRefresh] = useState(null);
  const isConfigured = APPS_SCRIPT_URL && !APPS_SCRIPT_URL.includes("YOUR_");

  const fetchData = async () => {
    if (!isConfigured) { setLoading(false); return; }
    setLoading(true);
    setError(null);
    try {
      console.log("[Tracker] Fetching from:", apiUrl(PROSPECTS_TAB));

      const [pRes, cRes] = await Promise.all([
        fetch(apiUrl(PROSPECTS_TAB), {
          method: "GET",
          mode: "cors",
          redirect: "follow",
          headers: { "Accept": "application/json" },
        }),
        fetch(apiUrl(CALLLOG_TAB), {
          method: "GET",
          mode: "cors",
          redirect: "follow",
          headers: { "Accept": "application/json" },
        }),
      ]);

      console.log("[Tracker] Prospects response:", pRes.status, pRes.statusText);
      console.log("[Tracker] Call Log response:", cRes.status, cRes.statusText);

      if (!pRes.ok) throw new Error(`Prospects request failed: ${pRes.status} ${pRes.statusText}`);
      if (!cRes.ok) throw new Error(`Call Log request failed: ${cRes.status} ${cRes.statusText}`);

      const [pData, cData] = await Promise.all([pRes.json(), cRes.json()]);

      console.log("[Tracker] Loaded prospects:", pData.rows?.length, "calls:", cData.rows?.length);

      if (pData.error) throw new Error(`Prospects: ${pData.error}`);
      if (cData.error) throw new Error(`Call Log: ${cData.error}`);

      setProspects(pData.rows || []);
      setCalls(cData.rows || []);
      setLastRefresh(new Date());
    } catch (e) {
      console.error("[Tracker] Fetch error:", e);
      const msg = e.message || "Unknown error";
      if (msg.includes("Failed to fetch") || msg.includes("NetworkError") || msg.includes("CORS")) {
        setError("The browser blocked the request to your Apps Script. This is a sandbox/CORS restriction in the Claude artifact environment. Use the 'Paste CSV Manually' button as a workaround — or open the JSX in a real React app where the fetch will work.");
      } else {
        setError(msg);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchData(); }, []);

  // Auto-refresh every 5 minutes
  useEffect(() => {
    if (!isConfigured) return;
    const interval = setInterval(fetchData, 5 * 60 * 1000);
    return () => clearInterval(interval);
  }, []);

  // Manual CSV paste handler (fallback when fetch fails)
  const handleManualLoad = (pCsv, cCsv) => {
    try {
      if (pCsv.trim()) setProspects(parseCsv(pCsv));
      if (cCsv.trim()) setCalls(parseCsv(cCsv));
      setError(null);
      setLastRefresh(new Date());
    } catch (e) {
      setError(`Failed to parse pasted CSV: ${e.message}`);
    }
  };

  const GOAL = 2500;
  const committed = prospects.filter(p => p.Status === "Committed").reduce((s, p) => s + (parseFloat(p.Monthly) || 0), 0);
  const pct = Math.min(100, Math.round((committed / GOAL) * 100));
  const daysLeft = Math.ceil((new Date("2026-08-13") - new Date()) / (1000 * 60 * 60 * 24));
  const followUpCount = calls.filter(c => c.Result === "Follow-Up Needed" || c.Result === "Asked — Pending").length;

  return (
    <div style={{ fontFamily:"'Georgia',serif", background:C.parchment, minHeight:"100vh", display:"flex", flexDirection:"column" }}>

      {/* HERO HEADER */}
      <header style={{
        background:`linear-gradient(135deg, ${C.navy} 0%, ${C.navyLight} 60%, ${C.cardinalDark} 100%)`,
        padding:"1.5rem 1.4rem 1.2rem", color:C.white, position:"relative", overflow:"hidden",
      }}>
        <div style={{ position:"absolute", top:0, right:0, width:"180px", height:"100%",
          background:"linear-gradient(135deg, transparent 50%, rgba(245,118,26,0.15) 50%)", pointerEvents:"none" }} />

        <div style={{ display:"flex", gap:"0.5rem", marginBottom:"0.6rem", flexWrap:"wrap", alignItems:"center" }}>
          <span style={{ fontSize:"0.58rem", fontFamily:"sans-serif", letterSpacing:"0.22em", textTransform:"uppercase", color:"rgba(255,255,255,0.55)" }}>StuMo</span>
          <span style={{ color:"rgba(255,255,255,0.3)", fontSize:"0.6rem" }}>·</span>
          <span style={{ fontSize:"0.58rem", fontFamily:"sans-serif", letterSpacing:"0.22em", textTransform:"uppercase", color:"rgba(255,255,255,0.55)" }}>University of Arizona</span>
        </div>

        <h1 style={{ margin:"0 0 0.3rem", fontSize:"1.35rem", fontWeight:"normal", letterSpacing:"0.02em", lineHeight:1.2 }}>
          Fundraising Tracker
        </h1>
        <div style={{ fontSize:"0.7rem", color:"rgba(255,255,255,0.5)", marginBottom:"1rem", fontFamily:"sans-serif" }}>
          Goal: $2,500/month · Due August 13, 2026
        </div>

        <div style={{ display:"flex", gap:"0.65rem", flexWrap:"wrap" }}>
          <StatPill label="Committed" value={`$${committed.toLocaleString()}`} accent={committed >= GOAL ? "#27AE60" : C.stumoOrange} />
          <StatPill label="Progress"  value={`${pct}%`}                        accent={pct >= 100 ? "#27AE60" : C.white} />
          <StatPill label="Donors"    value={prospects.filter(p => p.Status==="Committed").length} accent={C.white} />
          <StatPill label="Days Left" value={daysLeft}                          accent={daysLeft < 30 ? "#F5A623" : C.white} />
          {followUpCount > 0 && <StatPill label="Follow-Ups" value={followUpCount} accent={C.stumoOrange} />}
        </div>

        <div style={{ marginTop:"1rem", height:"3px", background:"rgba(255,255,255,0.15)", borderRadius:"2px", overflow:"hidden" }}>
          <div style={{ height:"100%", width:`${pct}%`,
            background:`linear-gradient(90deg,${C.cardinal},${C.stumoOrange})`,
            borderRadius:"2px", transition:"width 0.5s ease" }} />
        </div>
      </header>

      {/* TABS */}
      <nav style={{ display:"flex", background:C.parchment, borderBottom:`1px solid ${C.hairline}`,
        overflowX:"auto", boxShadow:"0 1px 4px rgba(0,0,0,0.06)" }}>
        <NavTab id="dashboard" label="Dashboard" active={tab==="dashboard"} onClick={setTab} />
        <NavTab id="prospects" label="Prospects" active={tab==="prospects"} onClick={setTab} count={prospects.length} />
        <NavTab id="calls"     label="Call Log"  active={tab==="calls"}     onClick={setTab} count={calls.length} />
        <NavTab id="scripts"   label="Scripts"   active={tab==="scripts"}   onClick={setTab} />

        {/* Refresh button */}
        {isConfigured && (
          <button onClick={fetchData} disabled={loading} style={{
            marginLeft:"auto", background:"transparent", border:"none",
            padding:"0 1rem", fontSize:"0.65rem", color: loading ? C.smoke : C.cardinal,
            cursor: loading ? "default" : "pointer", display:"flex", alignItems:"center", gap:"4px",
            fontFamily:"sans-serif", flexShrink:0,
          }}>
            {loading ? "⏳ Loading…" : "↻ Refresh"}
          </button>
        )}
      </nav>

      {/* Last refresh timestamp */}
      {lastRefresh && (
        <div style={{ textAlign:"right", padding:"0.3rem 1.2rem", fontSize:"0.6rem", color:C.smoke, background:C.white, borderBottom:`1px solid ${C.hairline}` }}>
          Last synced: {lastRefresh.toLocaleTimeString()} · Auto-refreshes every 5 min
        </div>
      )}

      {/* CONTENT */}
      <main style={{ flex:1, background:C.parchment }}>
        {!isConfigured
          ? <SetupState />
          : loading
          ? <LoadingState />
          : error
          ? <ErrorState msg={error} onRetry={fetchData} onManualLoad={handleManualLoad} />
          : (
            <>
              {tab === "dashboard" && <DashboardTab prospects={prospects} calls={calls} />}
              {tab === "prospects" && <ProspectsTab prospects={prospects} />}
              {tab === "calls"     && <CallLogTab calls={calls} />}
              {tab === "scripts"   && <ScriptsTab />}
            </>
          )
        }
      </main>

      {/* Footer */}
      <footer style={{ padding:"0.65rem 1.2rem", background:C.stumoBlack,
        display:"flex", justifyContent:"space-between", alignItems:"center" }}>
        <span style={{ fontSize:"0.58rem", color:"rgba(255,255,255,0.35)", letterSpacing:"0.12em", textTransform:"uppercase" }}>
          StuMo · University of Arizona · Summer 2026
        </span>
        <span style={{ fontSize:"0.58rem", color:C.stumoOrange, letterSpacing:"0.1em" }}>
          Building Laborers for Christ
        </span>
      </footer>
    </div>
  );
}
