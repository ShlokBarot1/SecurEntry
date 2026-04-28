"use client";

import { useEffect, useState, useMemo, useRef } from "react";
import { supabase } from "@/lib/supabase";
import { Camera, ShieldCheck, ShieldAlert, History, Users, Database, Trash2, Power, PowerOff, Edit2, BarChart3, Bell, BellOff } from "lucide-react";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, AreaChart, Area } from 'recharts';

type AccessLog = {
  id: string;
  license_plate: string;
  status: string;
  access_time: string;
  gate_id: string;
  confidence_score: number | null;
};

type LiveVehicleInfo = {
  plate: string;
  status: string;
  owner: string;
  flat: string;
};

export default function Dashboard() {
  const [logs, setLogs] = useState<AccessLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [cameraError, setCameraError] = useState(false);
  const [liveVehicle, setLiveVehicle] = useState<LiveVehicleInfo | null>(null);
  
  // Modal state
  const [showModal, setShowModal] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [formData, setFormData] = useState({
    plate: "",
    owner_name: "",
    flat_number: "",
    contact_number: "",
    vehicle_type: "Car"
  });

  // Navigation State
  const [activeTab, setActiveTab] = useState<'MONITOR' | 'LOGS' | 'MANAGEMENT' | 'ANALYTICS'>('MONITOR');

  // Management State
  const [vehicles, setVehicles] = useState<any[]>([]);
  const [loadingVehicles, setLoadingVehicles] = useState(false);
  const [latestLogId, setLatestLogId] = useState<string | null>(null);
  
  // Audio State
  const [audioEnabled, setAudioEnabled] = useState(false);
  const audioCtxRef = useRef<AudioContext | null>(null);

  const initAudio = () => {
    try {
      const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
      ctx.resume(); // Unlock audio context via user gesture
      audioCtxRef.current = ctx;
      setAudioEnabled(true);
      
      // Play a tiny confirmation beep
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.frequency.setValueAtTime(1000, ctx.currentTime);
      gain.gain.setValueAtTime(0.1, ctx.currentTime);
      osc.start(ctx.currentTime);
      osc.stop(ctx.currentTime + 0.1);
    } catch (e) {
      console.error("Audio init error:", e);
    }
  };

  const playAlert = (status: string) => {
    if (!audioEnabled || !audioCtxRef.current) return;
    try {
      const ctx = audioCtxRef.current;
      const oscillator = ctx.createOscillator();
      const gainNode = ctx.createGain();
      
      oscillator.connect(gainNode);
      gainNode.connect(ctx.destination);
      
      if (status === "GRANTED") {
        oscillator.type = "sine";
        oscillator.frequency.setValueAtTime(880, ctx.currentTime); // High pitch Ding
        oscillator.frequency.exponentialRampToValueAtTime(1760, ctx.currentTime + 0.1);
        gainNode.gain.setValueAtTime(0.5, ctx.currentTime);
        gainNode.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.5);
      } else {
        oscillator.type = "sawtooth";
        oscillator.frequency.setValueAtTime(150, ctx.currentTime); // Low harsh Buzzer
        gainNode.gain.setValueAtTime(0.5, ctx.currentTime);
        gainNode.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.6);
      }
      oscillator.start(ctx.currentTime);
      oscillator.stop(ctx.currentTime + 0.6);
    } catch (e) {
      console.error("Audio API error:", e);
    }
  };

  useEffect(() => {
    fetchLogs(); // Fetch initial historical data
    const interval = setInterval(fetchLogs, 2000);
    return () => clearInterval(interval);
  }, [latestLogId]);

  useEffect(() => {
    if (activeTab === 'MANAGEMENT') {
      fetchVehicles();
    }
  }, [activeTab]);

  const fetchVehicles = async () => {
    setLoadingVehicles(true);
    // Fetch vehicles directly from the vehicles table
    const { data } = await supabase
      .from('vehicles')
      .select('*')
      .order('created_at', { ascending: false });
    if (data) setVehicles(data);
    setLoadingVehicles(false);
  };

  const toggleVehicleActive = async (plate: string, currentStatus: boolean) => {
    await supabase.from('vehicles').update({ is_active: !currentStatus }).eq('license_plate', plate);
    fetchVehicles();
  };

  const deleteVehicle = async (plate: string) => {
    if (confirm(`Are you sure you want to completely delete vehicle ${plate}?`)) {
       await supabase.from('vehicles').delete().eq('license_plate', plate);
       fetchVehicles();
    }
  };

  const fetchLogs = async () => {
    const { data } = await supabase
      .from("access_logs")
      .select("*")
      .order("access_time", { ascending: false })
      .limit(50); // Increased limit for analytics
      
    if (data && data.length > 0) {
      setLogs(data);
      const newLatest = data[0];
      
      if (latestLogId !== null && newLatest.id !== latestLogId) {
        triggerLiveValidation(newLatest);
        playAlert(newLatest.status);
      } 
      // Or if it's the very first load, only show it if the log is extremely recent (under 15 seconds old)
      else if (latestLogId === null) {
        const logTime = new Date(newLatest.access_time).getTime();
        if (Date.now() - logTime < 15000) {
          triggerLiveValidation(newLatest);
        }
      }
      
      setLatestLogId(newLatest.id);
    }
    setLoading(false);
  };

  const triggerLiveValidation = async (log: AccessLog) => {
    try {
      const { data, error } = await supabase
        .from("vehicles")
        .select("owner_name, flat_number")
        .eq("license_plate", log.license_plate)
        .maybeSingle();

      setLiveVehicle({
        plate: log.license_plate,
        status: log.status,
        owner: data?.owner_name || "Unknown",
        flat: data?.flat_number || "N/A"
      });
      
      // Clear after 8 seconds
      setTimeout(() => {
        setLiveVehicle(null);
      }, 8000);
    } catch (e) {
      console.error("Error in live validation:", e);
    }
  };

  const formatDate = (dateString: string) => {
    const date = new Date(dateString);
    return new Intl.DateTimeFormat('en-US', {
      month: 'short', day: 'numeric',
      hour: 'numeric', minute: 'numeric', second: 'numeric', hour12: true
    }).format(date);
  };

  const navButtonStyle = (isActive: boolean) => ({
    background: isActive ? "rgba(255,255,255,0.1)" : "transparent",
    color: isActive ? "white" : "var(--text-secondary)",
    border: "none",
    padding: "0.5rem 1.25rem",
    borderRadius: "99px",
    display: "flex",
    alignItems: "center",
    gap: "0.5rem",
    cursor: "pointer",
    fontWeight: isActive ? 600 : 400,
    transition: "all 0.2s ease"
  });

  // Calculate Analytics Data
  const analyticsData = useMemo(() => {
    if (logs.length === 0) return { hourly: [], stats: { total: 0, granted: 0, denied: 0 } };
    
    let granted = 0;
    let denied = 0;
    const hourCounts: Record<string, number> = {};
    
    logs.forEach(log => {
      if (log.status === "GRANTED") granted++;
      if (log.status === "DENIED") denied++;
      
      const date = new Date(log.access_time);
      const hourStr = `${date.getHours()}:00`;
      hourCounts[hourStr] = (hourCounts[hourStr] || 0) + 1;
    });

    const hourly = Object.keys(hourCounts).map(hour => ({
      time: hour,
      vehicles: hourCounts[hour]
    })).reverse();

    return { hourly, stats: { total: logs.length, granted, denied } };
  }, [logs]);

  return (
    <main className="container">
      <header style={{ marginBottom: "3rem", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div>
          <h1 className="heading-hero" style={{ fontSize: "clamp(2rem, 4vw, 3.5rem)" }}>SecurEntry.</h1>
          <div style={{ display: "flex", alignItems: "center", gap: "1rem" }}>
            <p className="subheading" style={{ margin: 0 }}>Intelligent Access Management System</p>
            <button 
              onClick={audioEnabled ? () => setAudioEnabled(false) : initAudio}
              style={{ background: audioEnabled ? "rgba(16, 185, 129, 0.1)" : "rgba(255,255,255,0.05)", color: audioEnabled ? "#10b981" : "var(--text-secondary)", border: `1px solid ${audioEnabled ? "rgba(16, 185, 129, 0.3)" : "rgba(255,255,255,0.1)"}`, padding: "0.25rem 0.75rem", borderRadius: "99px", display: "flex", alignItems: "center", gap: "0.5rem", fontSize: "0.75rem", cursor: "pointer", transition: "all 0.2s" }}
            >
              {audioEnabled ? <><Bell size={14} /> Audio ON</> : <><BellOff size={14} /> Audio OFF</>}
            </button>
          </div>
        </div>
        
        {/* Modern Navbar */}
        <div className="glass-card" style={{ padding: "0.5rem", borderRadius: "99px", display: "flex", gap: "0.25rem", alignItems: "center" }}>
           <button onClick={() => setActiveTab('MONITOR')} style={navButtonStyle(activeTab === 'MONITOR')}>
             <Camera size={16} /> Live Monitor
           </button>
           <button onClick={() => setActiveTab('LOGS')} style={navButtonStyle(activeTab === 'LOGS')}>
             <History size={16} /> Activity Logs
           </button>
           <button onClick={() => setActiveTab('MANAGEMENT')} style={navButtonStyle(activeTab === 'MANAGEMENT')}>
             <Database size={16} /> Management
           </button>
           <button onClick={() => setActiveTab('ANALYTICS')} style={navButtonStyle(activeTab === 'ANALYTICS')}>
             <BarChart3 size={16} /> Analytics
           </button>
        </div>
      </header>

      {/* --- TAB: LIVE MONITOR --- */}
      {activeTab === 'MONITOR' && (
        <div className="grid-dashboard">
          {/* Left Column: Camera Feed */}
          <div style={{ display: "flex", flexDirection: "column", gap: "2rem" }}>
            <div className="glass-card" style={{ padding: "1.5rem", height: "100%" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1rem" }}>
                <h2 style={{ display: "flex", alignItems: "center", gap: "0.75rem", fontSize: "1.25rem" }}>
                  <Camera size={20} color="var(--accent-purple)" />
                  Live Camera Feed
                </h2>
                <span className="badge badge-success" style={{ animation: "pulse 2s infinite" }}>● LIVE</span>
              </div>
              
              <div style={{ width: "100%", aspectRatio: "16/9", borderRadius: "16px", overflow: "hidden", position: "relative", border: "1px solid rgba(255,255,255,0.1)", background: "#000" }}>
                <img 
                  src="http://localhost:5000/video_feed" 
                  alt="Camera Feed" 
                  style={{ width: "100%", height: "100%", objectFit: "cover", display: cameraError ? "none" : "block" }}
                  onError={() => setCameraError(true)}
                  onLoad={() => setCameraError(false)}
                />
                {cameraError && (
                  <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", color: "var(--text-secondary)" }}>
                    <Camera size={48} style={{ marginBottom: "1rem", opacity: 0.5 }} />
                    <p>Camera Feed Offline</p>
                    <p style={{ fontSize: "0.875rem", marginTop: "0.5rem" }}>Run <code style={{color: "var(--text-primary)"}}>python main.py</code> to start stream</p>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Right Column: Live Validation & Add Plate */}
          <div style={{ display: "flex", flexDirection: "column", gap: "2rem" }}>
            {/* Live Validation Section */}
            <div className="glass-card" style={{ padding: "1.5rem", flex: 1, display: "flex", flexDirection: "column" }}>
               <h3 style={{ marginBottom: "1rem", fontSize: "1.1rem", display: "flex", alignItems: "center", gap: "0.5rem" }}>
                  <ShieldCheck size={20} color="var(--accent-purple)" />
                  Live Validation
               </h3>
               {liveVehicle ? (
                 <div style={{ display: "flex", flexDirection: "column", gap: "1rem", padding: "1rem", background: "rgba(0,0,0,0.3)", borderRadius: "16px", border: "1px solid var(--glass-border)" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <span style={{ fontSize: "0.875rem", color: "var(--text-secondary)" }}>Detected</span>
                      <span style={{ fontSize: "1.25rem", fontWeight: "bold", fontFamily: "monospace", letterSpacing: "2px" }}>{liveVehicle.plate}</span>
                    </div>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <span style={{ fontSize: "0.875rem", color: "var(--text-secondary)" }}>Owner</span>
                      <span style={{ fontWeight: "600", textAlign: "right" }}>{liveVehicle.owner}<br/><span style={{fontSize: "0.8rem", color: "var(--text-secondary)"}}>(Flat: {liveVehicle.flat})</span></span>
                    </div>
                    <div style={{ display: "flex", justifyContent: "center", marginTop: "0.5rem" }}>
                      {liveVehicle.status === "GRANTED" ? (
                        <span className="badge badge-success" style={{ padding: "0.5rem 1rem", fontSize: "1rem", width: "100%", justifyContent: "center" }}>AUTHORIZED</span>
                      ) : (
                        <span className="badge badge-danger" style={{ padding: "0.5rem 1rem", fontSize: "1rem", width: "100%", justifyContent: "center" }}>DENIED</span>
                      )}
                    </div>
                 </div>
               ) : (
                 <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", border: "1px dashed var(--glass-border)", borderRadius: "16px" }}>
                   <p style={{ color: "var(--text-secondary)", textAlign: "center" }}>Waiting for vehicle...</p>
                 </div>
               )}
            </div>
            
            {/* Add Plate Section */}
            <div className="glass-card" style={{ padding: "1.5rem", display: "flex", flexDirection: "column", gap: "1rem", flex: 1 }}>
              <div style={{ flex: 1 }}>
                <h3 style={{ display: "flex", alignItems: "center", gap: "0.5rem", fontSize: "1.1rem" }}>
                  <Users size={20} color="var(--accent-purple)" />
                  Quick Actions
                </h3>
                <p className="subheading" style={{ fontSize: "0.875rem", marginTop: "0.25rem" }}>Did a car get blocked?</p>
              </div>
              <button 
                className="btn-glass"
                style={{ width: "100%", justifyContent: "center" }}
                onClick={async () => {
                  setIsEditing(false);
                  try {
                    const res = await fetch("http://localhost:5000/get_unknown");
                    if (res.ok) {
                      const data = await res.json();
                      setFormData(prev => ({ ...prev, plate: data.plate || "" }));
                    } else {
                      console.warn("Backend returned non-OK status.");
                    }
                  } catch (e) {
                    console.error("Failed to fetch /get_unknown", e);
                  }
                  setShowModal(true);
                }}
              >
                Add Unknown Plate
              </button>
            </div>
          </div>
        </div>
      )}

      {/* --- TAB: ACTIVITY LOGS --- */}
      {activeTab === 'LOGS' && (
        <div className="glass-card">
          <h2 style={{ display: "flex", alignItems: "center", gap: "0.75rem", marginBottom: "1.5rem" }}>
            <History size={24} color="var(--accent-purple)" />
            Recent Activity Logs
          </h2>
          
          <div style={{ display: "flex", flexDirection: "column" }}>
            {loading ? (
              <p style={{ color: "var(--text-secondary)", textAlign: "center", padding: "2rem 0" }}>Loading logs...</p>
            ) : logs.length === 0 ? (
              <p style={{ color: "var(--text-secondary)", textAlign: "center", padding: "2rem 0" }}>No recent activity detected.</p>
            ) : (
              <div style={{ display: "grid", gap: "0.5rem" }}>
                {logs.map((log) => (
                  <div key={log.id} className="log-item" style={{ background: "rgba(0,0,0,0.2)", padding: "1rem 1.5rem", borderRadius: "12px", borderBottom: "none" }}>
                    <div className="log-info" style={{ flexDirection: "row", alignItems: "center", gap: "2rem", width: "100%" }}>
                      <span className="plate-number" style={{ minWidth: "120px" }}>{log.license_plate}</span>
                      <span className="timestamp" style={{ flex: 1 }}>{formatDate(log.access_time)}</span>
                      <div style={{ display: "flex", alignItems: "center", gap: "1rem", minWidth: "200px", justifyContent: "flex-end" }}>
                        {log.confidence_score && (
                          <span style={{ fontSize: "0.875rem", color: "var(--text-secondary)" }}>
                            Conf: {Math.round(log.confidence_score * 100)}%
                          </span>
                        )}
                        {log.status === "GRANTED" ? (
                          <span className="badge badge-success" style={{ display: "flex", gap: "0.25rem", width: "100px", justifyContent: "center" }}>
                            <ShieldCheck size={14} /> GRANTED
                          </span>
                        ) : (
                          <span className="badge badge-danger" style={{ display: "flex", gap: "0.25rem", width: "100px", justifyContent: "center" }}>
                            <ShieldAlert size={14} /> DENIED
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* --- TAB: MANAGEMENT --- */}
      {activeTab === 'MANAGEMENT' && (
        <div className="glass-card">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "2rem" }}>
            <h2 style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
              <Database size={24} color="var(--accent-purple)" />
              Resident & Vehicle Database
            </h2>
            <button className="btn-glass" onClick={() => { 
              setFormData({plate:"", owner_name:"", flat_number:"", contact_number:"", vehicle_type:"Car"}); 
              setIsEditing(false);
              setShowModal(true); 
            }}>
              + Add Vehicle
            </button>
          </div>
          
          <div style={{ width: "100%", overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left" }}>
              <thead>
                <tr style={{ borderBottom: "1px solid var(--glass-border)", color: "var(--text-secondary)" }}>
                  <th style={{ padding: "1rem", fontWeight: 500 }}>License Plate</th>
                  <th style={{ padding: "1rem", fontWeight: 500 }}>Owner</th>
                  <th style={{ padding: "1rem", fontWeight: 500 }}>Flat</th>
                  <th style={{ padding: "1rem", fontWeight: 500 }}>Type</th>
                  <th style={{ padding: "1rem", fontWeight: 500 }}>Status</th>
                  <th style={{ padding: "1rem", fontWeight: 500, textAlign: "right" }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {loadingVehicles ? (
                  <tr><td colSpan={6} style={{ textAlign: "center", padding: "2rem" }}>Loading database...</td></tr>
                ) : vehicles.length === 0 ? (
                  <tr><td colSpan={6} style={{ textAlign: "center", padding: "2rem" }}>No vehicles registered yet.</td></tr>
                ) : vehicles.map((v) => (
                  <tr key={v.id} style={{ borderBottom: "1px solid rgba(255,255,255,0.05)" }}>
                    <td style={{ padding: "1rem", fontFamily: "monospace", fontWeight: 600, letterSpacing: "1px" }}>{v.license_plate}</td>
                    <td style={{ padding: "1rem" }}>{v.owner_name || "—"}</td>
                    <td style={{ padding: "1rem" }}>{v.flat_number || "—"}</td>
                    <td style={{ padding: "1rem" }}>{v.vehicle_type}</td>
                    <td style={{ padding: "1rem" }}>
                      {v.is_active ? (
                         <span className="badge badge-success">ACTIVE</span>
                      ) : (
                         <span className="badge badge-danger">SUSPENDED</span>
                      )}
                    </td>
                    <td style={{ padding: "1rem", display: "flex", gap: "0.5rem", justifyContent: "flex-end" }}>
                      <button 
                        onClick={() => {
                          setFormData({
                            plate: v.license_plate,
                            owner_name: v.owner_name || "",
                            flat_number: v.flat_number || "",
                            contact_number: v.contact_number || "",
                            vehicle_type: v.vehicle_type || "Car"
                          });
                          setIsEditing(true);
                          setShowModal(true);
                        }}
                        style={{ background: "transparent", border: "1px solid var(--glass-border)", padding: "0.5rem", borderRadius: "8px", cursor: "pointer", display: "flex", alignItems: "center" }}
                        title="Edit Vehicle details"
                      >
                        <Edit2 size={16} color="var(--accent-purple)" />
                      </button>
                      <button 
                        onClick={() => toggleVehicleActive(v.license_plate, v.is_active)}
                        style={{ background: "transparent", border: "1px solid var(--glass-border)", padding: "0.5rem", borderRadius: "8px", cursor: "pointer", display: "flex", alignItems: "center" }}
                        title={v.is_active ? "Suspend Access" : "Restore Access"}
                      >
                        {v.is_active ? <PowerOff size={16} color="var(--accent-purple)" /> : <Power size={16} color="var(--accent-purple)" />}
                      </button>
                      <button 
                        onClick={() => deleteVehicle(v.license_plate)}
                        style={{ background: "transparent", border: "1px solid var(--glass-border)", padding: "0.5rem", borderRadius: "8px", cursor: "pointer", display: "flex", alignItems: "center" }}
                        title="Delete Vehicle"
                      >
                        <Trash2 size={16} color="var(--accent-purple)" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* --- TAB: ANALYTICS --- */}
      {activeTab === 'ANALYTICS' && (
        <div className="glass-card">
          <h2 style={{ display: "flex", alignItems: "center", gap: "0.75rem", marginBottom: "2rem" }}>
            <BarChart3 size={24} color="var(--accent-purple)" />
            Security Analytics Dashboard
          </h2>
          
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "1.5rem", marginBottom: "3rem" }}>
            <div style={{ background: "rgba(0,0,0,0.3)", padding: "1.5rem", borderRadius: "16px", border: "1px solid var(--glass-border)", textAlign: "center" }}>
              <p style={{ color: "var(--text-secondary)", fontSize: "0.875rem", marginBottom: "0.5rem" }}>Total Scans (Recent)</p>
              <p style={{ fontSize: "2.5rem", fontWeight: "bold" }}>{analyticsData.stats.total}</p>
            </div>
            <div style={{ background: "rgba(16, 185, 129, 0.1)", padding: "1.5rem", borderRadius: "16px", border: "1px solid rgba(16, 185, 129, 0.2)", textAlign: "center" }}>
              <p style={{ color: "rgba(16, 185, 129, 0.8)", fontSize: "0.875rem", marginBottom: "0.5rem" }}>Authorized Entries</p>
              <p style={{ fontSize: "2.5rem", fontWeight: "bold", color: "#10b981" }}>{analyticsData.stats.granted}</p>
            </div>
            <div style={{ background: "rgba(239, 68, 68, 0.1)", padding: "1.5rem", borderRadius: "16px", border: "1px solid rgba(239, 68, 68, 0.2)", textAlign: "center" }}>
              <p style={{ color: "rgba(239, 68, 68, 0.8)", fontSize: "0.875rem", marginBottom: "0.5rem" }}>Denied Attempts</p>
              <p style={{ fontSize: "2.5rem", fontWeight: "bold", color: "#ef4444" }}>{analyticsData.stats.denied}</p>
            </div>
          </div>
          
          <h3 style={{ marginBottom: "1.5rem", fontSize: "1.1rem" }}>Peak Traffic History</h3>
          <div style={{ width: "100%", height: "300px" }}>
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={analyticsData.hourly}>
                <defs>
                  <linearGradient id="colorVehicles" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="var(--accent-purple)" stopOpacity={0.8}/>
                    <stop offset="95%" stopColor="var(--accent-purple)" stopOpacity={0}/>
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.1)" />
                <XAxis dataKey="time" stroke="var(--text-secondary)" />
                <YAxis stroke="var(--text-secondary)" />
                <Tooltip contentStyle={{ background: "rgba(10,5,20,0.9)", border: "1px solid var(--glass-border)", borderRadius: "8px" }} />
                <Area type="monotone" dataKey="vehicles" stroke="var(--accent-purple)" fillOpacity={1} fill="url(#colorVehicles)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      
      {/* Add Vehicle Modal */}
      {showModal && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", backdropFilter: "blur(10px)", zIndex: 100, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <div className="glass-card" style={{ width: "90%", maxWidth: "500px", padding: "2rem" }}>
            <h2 style={{ marginBottom: "1.5rem" }}>{isEditing ? "Edit Vehicle" : "Register Vehicle"}</h2>
            
            <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
              <div>
                <label style={{ display: "block", fontSize: "0.875rem", marginBottom: "0.5rem", color: "var(--text-secondary)" }}>License Plate *</label>
                <input 
                  type="text" 
                  value={formData.plate}
                  disabled={isEditing}
                  onChange={e => setFormData({...formData, plate: e.target.value})}
                  style={{ width: "100%", padding: "0.75rem", borderRadius: "8px", background: isEditing ? "rgba(255,255,255,0.02)" : "rgba(255,255,255,0.05)", border: "1px solid var(--glass-border)", color: isEditing ? "var(--text-secondary)" : "white" }}
                  placeholder="e.g. MH01AE8017"
                />
              </div>
              
              <div style={{ display: "flex", gap: "1rem" }}>
                <div style={{ flex: 1 }}>
                  <label style={{ display: "block", fontSize: "0.875rem", marginBottom: "0.5rem", color: "var(--text-secondary)" }}>Owner Name *</label>
                  <input 
                    type="text" 
                    value={formData.owner_name}
                    onChange={e => setFormData({...formData, owner_name: e.target.value})}
                    style={{ width: "100%", padding: "0.75rem", borderRadius: "8px", background: "rgba(255,255,255,0.05)", border: "1px solid var(--glass-border)", color: "white" }}
                  />
                </div>
                <div style={{ flex: 1 }}>
                  <label style={{ display: "block", fontSize: "0.875rem", marginBottom: "0.5rem", color: "var(--text-secondary)" }}>Flat / Dept</label>
                  <input 
                    type="text" 
                    value={formData.flat_number}
                    onChange={e => setFormData({...formData, flat_number: e.target.value})}
                    style={{ width: "100%", padding: "0.75rem", borderRadius: "8px", background: "rgba(255,255,255,0.05)", border: "1px solid var(--glass-border)", color: "white" }}
                  />
                </div>
              </div>
              
              <div style={{ display: "flex", gap: "1rem" }}>
                <div style={{ flex: 1 }}>
                  <label style={{ display: "block", fontSize: "0.875rem", marginBottom: "0.5rem", color: "var(--text-secondary)" }}>Contact Number</label>
                  <input 
                    type="text" 
                    value={formData.contact_number}
                    onChange={e => setFormData({...formData, contact_number: e.target.value})}
                    style={{ width: "100%", padding: "0.75rem", borderRadius: "8px", background: "rgba(255,255,255,0.05)", border: "1px solid var(--glass-border)", color: "white" }}
                  />
                </div>
                <div style={{ flex: 1 }}>
                  <label style={{ display: "block", fontSize: "0.875rem", marginBottom: "0.5rem", color: "var(--text-secondary)" }}>Vehicle Type</label>
                  <select 
                    value={formData.vehicle_type}
                    onChange={e => setFormData({...formData, vehicle_type: e.target.value})}
                    style={{ width: "100%", padding: "0.75rem", borderRadius: "8px", background: "rgba(30,30,40,1)", border: "1px solid var(--glass-border)", color: "white" }}
                  >
                    <option value="Car">Car</option>
                    <option value="Bike">Bike</option>
                    <option value="Truck">Truck</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
              </div>
            </div>
            
            <div style={{ display: "flex", justifyContent: "flex-end", gap: "1rem", marginTop: "2rem" }}>
              <button 
                className="btn-glass" 
                style={{ background: "transparent", border: "1px solid rgba(255,255,255,0.1)" }}
                onClick={() => setShowModal(false)}
              >
                Cancel
              </button>
              <button 
                className="btn-glass"
                style={{ background: "var(--accent-purple)", borderColor: "var(--accent-purple)" }}
                onClick={async () => {
                  try {
                    if (isEditing) {
                      // Direct Supabase update for editing
                      const { error } = await supabase.from('vehicles').update({
                        owner_name: formData.owner_name,
                        flat_number: formData.flat_number,
                        contact_number: formData.contact_number,
                        vehicle_type: formData.vehicle_type
                      }).eq('license_plate', formData.plate);
                      
                      if (!error) {
                        alert("Vehicle successfully updated!");
                        fetchVehicles(); // Refresh the table
                        setShowModal(false);
                      } else {
                        alert("Database error: " + error.message);
                      }
                    } else {
                      // Original Python backend logic for new vehicles
                      const res = await fetch("http://localhost:5000/add_vehicle_manual", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify(formData)
                      });
                      if (!res.ok) {
                         alert("Error: The Python backend didn't respond correctly. Please ensure you have restarted main.py!");
                         return;
                      }
                      const data = await res.json();
                      alert(data.message);
                      if (data.success) {
                        if (activeTab === 'MANAGEMENT') fetchVehicles();
                        setShowModal(false);
                      }
                    }
                  } catch (e) {
                    alert("Failed to connect or update.");
                  }
                }}
              >
                {isEditing ? "Save Changes" : "Confirm & Add"}
              </button>
            </div>
          </div>
        </div>
      )}

      <style dangerouslySetInnerHTML={{__html: `
        @keyframes pulse {
          0% { opacity: 1; }
          50% { opacity: 0.5; }
          100% { opacity: 1; }
        }
      `}} />
    </main>
  );
}
