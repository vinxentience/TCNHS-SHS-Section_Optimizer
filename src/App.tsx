/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from "react";
import { 
  FileUp, 
  Settings2, 
  Download, 
  Activity, 
  Trash2,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  Trophy,
  Award,
  BarChart3,
  RefreshCw,
  Info
} from "lucide-react";
import axios from "axios";
import { motion } from "motion/react";

// Handle AI Studio's "Cookie check" page redirects by detecting HTML responses to JSON requests
axios.defaults.withCredentials = true;
axios.interceptors.response.use(
  (response) => {
    if (typeof response.data === "string" && response.data.includes("<!doctype html>")) {
      const error = new Error("Session expired or block by browser cookies.");
      (error as any).isSessionError = true;
      return Promise.reject(error);
    }
    return response;
  },
  (error) => Promise.reject(error)
);

import { cn } from "./lib/utils";
import { Student, OptimizationMetrics, PathwayConfig, SectionCapacity, SectionConfig } from "./types";
import { useMemo } from "react";

const ITEMS_PER_PAGE = 100;

type SortField = keyof Student | "section";
type SortOrder = "asc" | "desc";

export default function App() {
  const [students, setStudents] = useState<Student[]>([]);
  const [metrics, setMetrics] = useState<OptimizationMetrics | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadingMessage, setLoadingMessage] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sortField, setSortField] = useState<SortField>("lrn");
  const [sortOrder, setSortOrder] = useState<SortOrder>("asc");
  const [currentPage, setCurrentPage] = useState(1);
  const [searchTerm, setSearchTerm] = useState("");
  const [sectionFilter, setSectionFilter] = useState<string>("all");
  const [sessionFilter, setSessionFilter] = useState<string>("all");
  const [pathwayFilter, setPathwayFilter] = useState<string>("all");
  const [pathwayConfig, setPathwayConfig] = useState<PathwayConfig>({});
  const [sectionCapacities, setSectionCapacities] = useState<SectionCapacity>({});
  const [logoError, setLogoError] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const fetchStudents = async () => {
    try {
      const res = await axios.get("/api/students");
      if (Array.isArray(res.data)) {
        setStudents(res.data);
      } else {
        console.error("Expected array from /api/students, got:", res.data);
      }
    } catch (err: any) {
      if (err.isSessionError) {
        setError("Session expired. This usually happens when the browser blocks third-party cookies in the preview window.");
      }
      console.error(err);
    }
  };

  const fetchSections = async () => {
    try {
      const res = await axios.get("/api/sections");
      if (res.data && res.data.config) {
        setPathwayConfig(res.data.config);
        setSectionCapacities(res.data.capacities);
      }
    } catch (err: any) {
      if (err.isSessionError) {
        setError("Session expired. Please click 'Authenticate' if prompted.");
      }
      console.error("Fetch sections failed:", err);
    }
  };

  useEffect(() => {
    fetchStudents();
    fetchSections();
  }, []);

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortOrder(sortOrder === "asc" ? "desc" : "asc");
    } else {
      setSortField(field);
      setSortOrder("asc");
    }
  };

  const filteredStudents = useMemo(() => {
    const q = searchTerm.toLowerCase().trim();
    return (Array.isArray(students) ? students : [])
      .filter(s => {
        // Search filter
        if (q) {
          const matchesSearch = 
            s.lrn.toLowerCase().includes(q) ||
            s.first_name.toLowerCase().includes(q) ||
            (s.middle_name || "").toLowerCase().includes(q) ||
            s.last_name.toLowerCase().includes(q);
          if (!matchesSearch) return false;
        }

        // Session filter
        if (sessionFilter !== "all" && s.session !== sessionFilter) return false;
        
        // Pathway filter
        if (pathwayFilter !== "all" && s.pathway !== pathwayFilter) return false;

        // Section filter
        if (sectionFilter === "all") return true;
        if (sectionFilter === "") return !s.section;
        return s.section === sectionFilter;
      });
  }, [students, sessionFilter, pathwayFilter, sectionFilter, searchTerm]);

  const sortedStudents = useMemo(() => {
    return [...filteredStudents].sort((a, b) => {
      let valA = a[sortField as keyof Student];
      let valB = b[sortField as keyof Student];

      // Handle null/undefined/empty for section
      if (valA === undefined || valA === null) valA = "";
      if (valB === undefined || valB === null) valB = "";

      if (valA < valB) return sortOrder === "asc" ? -1 : 1;
      if (valA > valB) return sortOrder === "asc" ? 1 : -1;
      return 0;
    });
  }, [filteredStudents, sortField, sortOrder]);

  const paginatedStudents = useMemo(() => {
    const startIndex = (currentPage - 1) * ITEMS_PER_PAGE;
    return sortedStudents.slice(startIndex, startIndex + ITEMS_PER_PAGE);
  }, [sortedStudents, currentPage]);

  const totalPages = Math.ceil(sortedStudents.length / ITEMS_PER_PAGE);

  useEffect(() => {
    setCurrentPage(1);
  }, [sessionFilter, pathwayFilter, sectionFilter, sortField, sortOrder, students, searchTerm]);

  // Calculate local metrics for filtered view
  const filterMetrics = useMemo(() => {
    if ((sectionFilter === "all" && sessionFilter === "all" && pathwayFilter === "all") || filteredStudents.length === 0) return null;
    
    const count = filteredStudents.length;
    
    // Determine capacity
    let capacity = 0;
    if (sectionFilter !== "all") {
      capacity = sectionCapacities[sectionFilter] || 50;
    } else {
      // Sum capacities of sections in the filtered session and pathway
      let targetSections: SectionConfig[] = [];
      if (pathwayFilter !== "all") {
        targetSections = (pathwayConfig[pathwayFilter] || []).filter(s => sessionFilter === "all" || s.session === sessionFilter);
      } else {
        const allSections = Object.values(pathwayConfig).flat() as SectionConfig[];
        targetSections = allSections.filter(s => sessionFilter === "all" || s.session === sessionFilter);
      }
      capacity = targetSections.reduce((acc, s) => acc + (sectionCapacities[s.name] || 50), 0);
    }

    const avgGpa = filteredStudents.reduce((acc, s) => acc + s.gpa, 0) / count;
    const topStudents = filteredStudents.filter(s => s.gpa >= 90).length;
    const topRatio = (topStudents / count) * 100;

    return {
      count,
      capacity,
      topCount: topStudents,
      avgGpa: avgGpa.toFixed(2),
      topRatio: topRatio.toFixed(1),
      fillRate: capacity > 0 ? (count / capacity) * 100 : 0
    };
  }, [filteredStudents, sectionFilter, sessionFilter, pathwayFilter, sectionCapacities, pathwayConfig]);

  // Calculate Global/Session Analysis Metrics
  const globalStats = useMemo(() => {
    if (!Array.isArray(students) || students.length === 0) return null;
    
    // Filter students by session and pathway if set
    const pool = students.filter(s => {
      if (sessionFilter !== "all" && s.session !== sessionFilter) return false;
      if (pathwayFilter !== "all" && s.pathway !== pathwayFilter) return false;
      return true;
    });

    if (pool.length === 0) return null;
    
    const avgGpa = pool.reduce((acc, s) => acc + s.gpa, 0) / pool.length;
    const topStudents = pool.filter(s => s.gpa >= 90).length;
    const topRatio = (topStudents / pool.length) * 100;
    
    // Calculate per-section stats for ranking
    let relevantSections: SectionConfig[] = [];
    if (pathwayFilter !== "all") {
      relevantSections = (pathwayConfig[pathwayFilter] || []).filter(s => sessionFilter === "all" || s.session === sessionFilter);
    } else {
      const allSections = Object.values(pathwayConfig).flat() as SectionConfig[];
      relevantSections = allSections.filter(s => sessionFilter === "all" || s.session === sessionFilter);
    }
    
    const sectionStats = relevantSections.map(s => {
      const assigned = pool.filter(st => st.section === s.name);
      const count = assigned.length;
      const gpa = count > 0 ? assigned.reduce((acc, st) => acc + st.gpa, 0) / count : 0;
      const top = assigned.filter(st => st.gpa >= 90).length;
      const strength = count > 0 ? (top / count) * 100 : 0;
      const capacity = sectionCapacities[s.name] || 50;
      return { name: s.name, gpa, strength, count, capacity };
    }).filter(s => s.count > 0);

    const rankedByGpa = [...sectionStats].sort((a, b) => b.gpa - a.gpa);
    const rankedByStrength = [...sectionStats].sort((a, b) => b.strength - a.strength);
    const rankedByCount = [...sectionStats].sort((a, b) => b.count - a.count);

    return {
      avgGpa: avgGpa.toFixed(2),
      topRatio: topRatio.toFixed(1),
      topCount: topStudents,
      avgGpaProgress: (avgGpa / 100) * 100,
      topRatioProgress: topRatio,
      rankedByGpa,
      rankedByStrength,
      rankedByCount
    };
  }, [students, sessionFilter, pathwayFilter, pathwayConfig, sectionCapacities]);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const formData = new FormData();
    formData.append("file", file);

    setLoading(true);
    setLoadingMessage("Importing student data... Please wait.");
    setError(null);
    try {
      const res = await axios.post("/api/upload", formData);
      await fetchStudents();
      setMetrics(null); 
      alert(`Imported: ${res.data.added} new students, ${res.data.overrides} overrides.`);
    } catch (err: any) {
      if (err.isSessionError) {
        setError("Session expired or cookies blocked. Try opening the app in a new tab.");
      } else {
        setError("Failed to upload file. Please ensure it's a valid Excel file.");
      }
    } finally {
      setLoading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleOptimize = async () => {
    if (students.length === 0) return;
    setLoading(true);
    setLoadingMessage("Balancing sections... Running Two-Stage Solver.");
    setError(null);
    try {
      const res = await axios.post("/api/optimize");
      if (res.data && Array.isArray(res.data.assignments)) {
        setStudents(res.data.assignments);
        setMetrics(res.data.metrics);
      } else {
        console.error("Invalid optimization response:", res.data);
        setError("Optimization returned invalid results.");
      }
    } catch (err: any) {
      if (err.isSessionError) {
        setError("Session expired or cookies blocked. Try opening the app in a new tab.");
      } else {
        setError("Optimization failed. Please check your data.");
      }
    } finally {
      setLoading(false);
    }
  };

  const handleExport = async () => {
    try {
      const response = await axios.get("/api/export", { responseType: "blob" });
      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement("a");
      link.href = url;
      link.setAttribute("download", "Section_Assignments.xlsx");
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch (err) {
      setError("Failed to export results. Optimize first.");
    }
  };

  const clearData = async () => {
    try {
      await axios.delete("/api/students");
      setStudents([]);
      setMetrics(null);
      setSectionFilter("all");
    } catch (err) {
      console.error(err);
    }
  };

  return (
    <div className="flex flex-col h-full relative">
      {/* Loading Overlay */}
      {loading && (
        <motion.div 
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-white/90 backdrop-blur-sm"
        >
          <div className="flex flex-col items-center gap-6 max-w-sm w-full p-8 text-center">
            <div className="relative">
              <motion.div 
                animate={{ rotate: 360 }}
                transition={{ repeat: Infinity, duration: 2, ease: "linear" }}
                className="w-20 h-20 border-4 border-primary/20 border-t-primary rounded-full"
              />
              <div className="absolute inset-0 flex items-center justify-center">
                {loadingMessage.includes("Importing") ? (
                  <FileUp className="text-primary animate-pulse" size={32} />
                ) : (
                  <RefreshCw className="text-primary animate-spin" size={32} style={{ animationDuration: '3s' }} />
                )}
              </div>
            </div>
            
            <div className="space-y-2">
              <h2 className="text-xl font-black text-text uppercase tracking-tight">
                {loadingMessage.includes("Importing") ? "System Syncing" : "Solver Active"}
              </h2>
              <p className="text-sm text-text-muted font-medium leading-relaxed italic">
                {loadingMessage}
              </p>
            </div>

            <div className="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden mt-4">
              <motion.div 
                initial={{ left: "-100%" }}
                animate={{ left: "100%" }}
                transition={{ repeat: Infinity, duration: 1.5, ease: "easeInOut" }}
                className="h-full w-1/2 bg-primary rounded-full relative"
              />
            </div>

            <div className="flex items-center gap-2 text-[10px] font-bold text-text-muted uppercase tracking-widest pt-4">
              <Activity size={10} className="animate-pulse" />
              Processing TCNHS SHS Records
            </div>
          </div>
        </motion.div>
      )}

      {/* Header */}
      <header className="h-[60px] bg-white border-b border-border flex items-center justify-between px-6 flex-shrink-0">
        <div className="flex items-center gap-3 font-bold text-lg tracking-tight">
          {!logoError ? (
            <img 
              src="https://scontent.fdvo1-1.fna.fbcdn.net/v/t39.30808-6/307373985_105294552351250_7810870918987344812_n.jpg?_nc_cat=104&ccb=1-7&_nc_sid=1d70fc&_nc_ohc=z21EE-fcXzgQ7kNvwHHJKph&_nc_oc=AdrnmkEbIjtprouU9YbvUAA5TJFUVncZP5HzBMNhKNntbE3M8QNq3Z410rqq538GDf4&_nc_zt=23&_nc_ht=scontent.fdvo1-1.fna&_nc_gid=W-vvLgZcxap8Gdd2iqsOdg&_nc_ss=7a3a8&oh=00_Af2t6Jo80cC19o0A4FmZldgyxQJXo0KWkVchf4pu3WtPzw&oe=69E78360" 
              alt="TCNHS Logo" 
              className="w-[42px] h-[42px] cursor-pointer hover:scale-110 transition-all object-contain border-2 border-white rounded-full shadow-sm" 
              onClick={() => window.location.reload()}
              title="TCNHS SHS - Click to Refresh System"
              referrerPolicy="no-referrer"
              onError={() => setLogoError(true)}
            />
          ) : (
            <div 
              className="w-[38px] h-[38px] bg-[#023047] border-4 border-[#fb8500] rounded-full flex items-center justify-center text-white text-[7px] font-black cursor-pointer shadow-md transform hover:scale-110 transition-all"
              onClick={() => window.location.reload()}
              title="Refresh System"
            >
              TCNHS
            </div>
          )}
          <span>TCNHS SHS Section Optimizer <span className="text-text-muted font-normal text-xs ml-2">v4.3.0</span></span>
        </div>
        <div className="flex gap-2">
          <input
            type="file"
            ref={fileInputRef}
            onChange={handleUpload}
            className="hidden"
            accept=".xlsx, .xls"
          />
          <button
            onClick={() => fileInputRef.current?.click()}
            className="btn h-9"
            disabled={loading}
          >
            <FileUp size={14} /> Import XLSX
          </button>
          <button
            onClick={handleOptimize}
            className="btn btn-primary h-9"
            disabled={loading || !Array.isArray(students) || students.length === 0}
          >
            <Settings2 size={14} /> {loading ? "Optimizing..." : "Balance Sections"}
          </button>
          <button
            onClick={handleExport}
            className="btn h-9"
            disabled={!metrics}
          >
            <Download size={14} /> Export
          </button>
          <button
            onClick={clearData}
            className="btn hover:bg-red-50 hover:text-red-600 hover:border-red-200 h-9"
            disabled={loading || (Array.isArray(students) && students.length === 0)}
            title="Clear all data"
          >
            <Trash2 size={14} />
          </button>
        </div>
      </header>

      <main className="layout-grid">
        {error && (
          <div className="col-span-full mx-4 mt-4 p-4 bg-red-50 border border-red-200 rounded-xl flex items-center justify-between">
            <div className="flex items-center gap-3 text-red-900 text-sm">
              <Activity size={18} className="text-red-600" />
              <div>
                <div className="font-bold">Connection Refused (Iframe Cookie Block)</div>
                <div className="text-[10px] opacity-80">{error}</div>
              </div>
            </div>
            <div className="flex gap-2">
              <button 
                onClick={() => window.open(window.location.href, '_blank')}
                className="px-3 py-1.5 bg-white border border-red-200 text-red-700 rounded-lg text-xs font-black shadow-sm hover:bg-red-50 transition-all flex items-center gap-2"
              >
                FIX: Open in New Tab
              </button>
              <button 
                onClick={() => window.location.reload()}
                className="px-3 py-1.5 bg-red-600 text-white rounded-lg text-xs font-black shadow-sm hover:bg-red-700 transition-all flex items-center gap-2"
              >
                <RefreshCw size={12} /> Refresh App
              </button>
            </div>
          </div>
        )}
        {/* Left Pane */}
        <div className="pane pane-white">
          <div className="section-title">Configuration & Scope</div>
          {Array.isArray(students) && students.length > 0 && (
            <div className="alert-log font-sans">
              <strong>Database Status:</strong> {students.length} students loaded. Duplicate check enabled via UPSERT.
            </div>
          )}
          
          <div className="stat-card">
            <div className="stat-label uppercase">Optimization Status</div>
            <div className={cn(
              "stat-value",
              metrics ? "text-success" : "text-text-muted"
            )}>
              {metrics?.status || "PENDING"}
            </div>
            <div className="stat-label mt-1">
              {metrics ? "Solution found" : "Ready for computation"}
            </div>
          </div>

          <div className="section-title mt-5">
            <span>Pathway Overview</span>
          </div>
          <div className="flex flex-col gap-1.5">
            {Object.keys(pathwayConfig).map((pathway) => (
              <div 
                key={pathway}
                className="px-3 py-1.5 border border-border rounded-lg text-xs font-medium bg-bg text-text-muted"
              >
                {pathway} ({pathwayConfig[pathway].length} Sections)
              </div>
            ))}
          </div>

          <div className="section-title mt-5">Solver Constraints</div>
          <div className="metric-row border-none pb-0">
            <span className="stat-label">Count Balance Weight</span>
            <span className="font-mono text-[12px] font-bold text-primary">10,000</span>
          </div>
          <div className="metric-row border-none py-1">
            <span className="stat-label">Top-Student Weight</span>
            <span className="font-mono text-[12px] font-bold text-accent">8,000</span>
          </div>
          <div className="metric-row border-none pt-0">
            <span className="stat-label">GPA Spread Weight</span>
            <span className="font-mono text-[12px] font-bold">25</span>
          </div>

          <div className="mt-auto">
             <button
              onClick={clearData}
              className="w-full flex items-center justify-center gap-2 py-2 text-xs font-bold text-red-500 border border-red-100 bg-red-50 rounded-lg hover:bg-red-500 hover:text-white transition-colors"
            >
              <Trash2 size={12} /> Clear Current Database
            </button>
          </div>
        </div>

        {/* Middle Pane */}
        <div className="pane">
          <div className="section-title">
            <div className="flex items-center gap-4">
              <span>Assignment Queue</span>
              {Array.isArray(students) && students.length > 0 && <span className="text-[10px] font-normal lowercase">(showing {filteredStudents.length} of {students.length})</span>}
            </div>
            <div className="flex items-center gap-2">
              <div className="relative group mr-2">
                <input 
                  type="text"
                  placeholder="Search student (LRN, Name...)"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="text-[10px] px-2 py-1 pl-7 border border-border rounded bg-white font-bold transition-all focus:ring-1 focus:ring-primary outline-none w-[180px]"
                />
                <svg className="absolute left-2 top-1.5 h-3 w-3 text-text-muted opacity-50" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                </svg>
              </div>

              <span className="text-[10px] uppercase font-bold text-text-muted">Session:</span>
              <select 
                value={sessionFilter}
                onChange={(e) => {
                  setSessionFilter(e.target.value);
                  setSectionFilter("all"); 
                }}
                className="text-[10px] px-2 py-1 border border-border rounded bg-white font-bold uppercase transition-all focus:ring-1 focus:ring-primary outline-none"
              >
                <option value="all">All</option>
                <option value="Morning">Morning</option>
                <option value="Afternoon">Afternoon</option>
              </select>

              <span className="text-[10px] uppercase font-bold text-text-muted ml-1">Pathway:</span>
              <select 
                value={pathwayFilter}
                onChange={(e) => {
                  setPathwayFilter(e.target.value);
                  setSectionFilter("all");
                }}
                className="text-[10px] px-2 py-1 border border-border rounded bg-white font-bold uppercase transition-all focus:ring-1 focus:ring-primary outline-none max-w-[120px]"
              >
                <option value="all">Global</option>
                {Object.keys(pathwayConfig).sort().map(p => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>

              <span className="text-[10px] uppercase font-bold text-text-muted ml-1">Section:</span>
              <select 
                value={sectionFilter}
                onChange={(e) => setSectionFilter(e.target.value)}
                className="text-[10px] px-2 py-1 border border-border rounded bg-white font-bold uppercase transition-all focus:ring-1 focus:ring-primary outline-none max-w-[120px]"
              >
                <option value="all">All</option>
                {(pathwayFilter !== "all" 
                  ? (pathwayConfig[pathwayFilter] || [])
                  : (Object.values(pathwayConfig).flat() as SectionConfig[])
                )
                  .filter((s: SectionConfig) => sessionFilter === "all" || s.session === sessionFilter)
                  .map((s: SectionConfig) => s.name)
                  .sort()
                  .map(section => (
                    <option key={section} value={section}>{section}</option>
                  ))}
                {Array.isArray(students) && students.some(s => !s.section) && <option value="">Unassigned</option>}
              </select>
            </div>
          </div>
          
          <div className="data-table-container">
            <div className="overflow-auto flex-1 h-full">
              <table className="data-table">
                <thead className="sticky top-0 z-10 shadow-sm">
                  <tr>
                    <SortHeader field="lrn" label="LRN" currentSort={sortField} order={sortOrder} onSort={handleSort} />
                    <SortHeader field="last_name" label="Last Name" currentSort={sortField} order={sortOrder} onSort={handleSort} />
                    <SortHeader field="first_name" label="First Name" currentSort={sortField} order={sortOrder} onSort={handleSort} />
                    <SortHeader field="middle_name" label="M.N." currentSort={sortField} order={sortOrder} onSort={handleSort} />
                    <SortHeader field="extension" label="Ext." currentSort={sortField} order={sortOrder} onSort={handleSort} />
                    <SortHeader field="sex" label="Sex" currentSort={sortField} order={sortOrder} onSort={handleSort} />
                    <SortHeader field="gpa" label="GPA" currentSort={sortField} order={sortOrder} onSort={handleSort} />
                    <SortHeader field="pathway" label="Pathway" currentSort={sortField} order={sortOrder} onSort={handleSort} />
                    <SortHeader field="section" label="Assigned Section" currentSort={sortField} order={sortOrder} onSort={handleSort} />
                  </tr>
                </thead>
                <tbody>
                  {paginatedStudents.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="text-center py-20 text-text-muted italic">
                        No students imported yet.
                      </td>
                    </tr>
                  ) : (
                    paginatedStudents.map((student) => (
                      <tr key={student.lrn}>
                        <td className="font-mono font-medium">{student.lrn}</td>
                        <td className="font-semibold uppercase">{student.last_name}</td>
                        <td className="font-semibold">{student.first_name}</td>
                        <td>{student.middle_name || <span className="text-slate-300">---</span>}</td>
                        <td>{student.extension || <span className="text-slate-300">---</span>}</td>
                        <td>
                          <span className={cn(
                            "text-[10px] font-bold px-2 py-0.5 rounded",
                            student.sex === "Male" ? "bg-blue-50 text-blue-600" : "bg-pink-50 text-pink-600"
                          )}>
                            {student.sex}
                          </span>
                        </td>
                        <td className="font-mono">{student.gpa.toFixed(2)}</td>
                        <td>{student.pathway}</td>
                        <td>
                          {student.section ? (
                            <span className="tag tag-blue">{student.section}</span>
                          ) : (
                            <span className="text-text-muted opacity-30">---</span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {totalPages > 1 && (
              <div className="flex items-center justify-between px-4 py-3 border-t border-border bg-slate-50/50">
                <div className="text-[10px] font-bold text-text-muted uppercase tracking-wider">
                  Page {currentPage} of {totalPages} 
                  <span className="ml-2 font-normal text-slate-400">
                    ({sortedStudents.length} entries)
                  </span>
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
                    disabled={currentPage === 1}
                    className="p-1 px-3 border border-border rounded text-[10px] font-black uppercase hover:bg-white disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                  >
                    Prev
                  </button>
                  <button
                    onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
                    disabled={currentPage === totalPages}
                    className="p-1 px-3 border border-border rounded text-[10px] font-black uppercase hover:bg-white disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="section-title mt-4">Assignment Summary</div>
          <div className="grid grid-cols-2 gap-3">
            <div className="stat-card mb-0">
              <div className="stat-label">Total Records</div>
              <div className="stat-value">{Array.isArray(students) ? students.length : 0}</div>
            </div>
            <div className="stat-card mb-0">
              <div className="stat-label">Assigned Ratio</div>
              <div className="stat-value">
                {Array.isArray(students) && students.length > 0 ? Math.round((students.filter(s => s.section).length / students.length) * 100) : 0}%
              </div>
            </div>
          </div>
        </div>

        {/* Right Pane */}
        <div className="pane pane-white">
          <div className="section-title">
            {sectionFilter !== "all" 
              ? `${sectionFilter} Analysis` 
              : pathwayFilter !== "all"
                ? `${pathwayFilter} Pathway`
                : sessionFilter !== "all" 
                  ? `${sessionFilter} Overview` 
                  : "Global Balancing"
            }
          </div>
          
          {filterMetrics ? (
            <div className="flex flex-col gap-3">
               <MetricBox 
                label={
                  sectionFilter !== "all" 
                    ? "Section Fill" 
                    : pathwayFilter !== "all"
                      ? "Pathway Capacity"
                      : sessionFilter !== "all" 
                        ? "Session Capacity" 
                        : "Fill Rate"
                } 
                value={`${filterMetrics.count} / ${filterMetrics.capacity}`} 
                subtext={`Utilization: ${filterMetrics.fillRate.toFixed(1)}%`}
                progress={filterMetrics.fillRate}
              />
              <MetricBox 
                label="Academic Average" 
                value={filterMetrics.avgGpa} 
                subtext="Mean GPA of filtered group"
                progress={(parseFloat(filterMetrics.avgGpa) / 100) * 100}
                color="var(--accent)"
              />
              <MetricBox 
                label="Academic Strength" 
                value={`${filterMetrics.topRatio}%`} 
                subtext={`${filterMetrics.topCount} students with GPA >= 90.0`}
                progress={parseFloat(filterMetrics.topRatio)}
                color="var(--success)"
              />
              
              <div className="mt-4 p-3 bg-blue-50 border border-blue-100 rounded-lg">
                <div className="stat-label font-bold text-blue-900 uppercase flex items-center gap-2">
                  <Activity size={12} /> Local Health
                </div>
                <div className="text-[11px] mt-1.5 leading-relaxed text-blue-800">
                  This {sectionFilter !== "all" ? "section" : pathwayFilter !== "all" ? "pathway" : "session"} is operating at {filterMetrics.fillRate > 90 ? "high" : "normal"} capacity. 
                  Distribution aligns with {sectionFilter !== "all" ? sectionFilter : pathwayFilter !== "all" ? pathwayFilter : sessionFilter} objectives.
                </div>
              </div>

              {sectionFilter === "all" && globalStats && globalStats.rankedByCount.length > 0 && (
                <div className="mt-4 space-y-4">
                  <div>
                    <div className="text-[10px] font-black uppercase text-text-muted tracking-widest mb-2 flex items-center gap-2">
                       <BarChart3 size={10} className="text-primary" /> Population Ranking
                    </div>
                    <div className="bg-bg border border-border rounded-xl p-3 space-y-3">
                      {globalStats.rankedByCount.map((s) => {
                        const fillPercent = (s.count / s.capacity) * 100;
                        return (
                          <div key={s.name} className="space-y-1">
                            <div className="flex justify-between items-end gap-2 overflow-hidden">
                               <span className="text-xs font-bold truncate">{s.name}</span>
                               <span className="text-[10px] font-mono font-bold text-text-muted shrink-0">
                                 {s.count} / {s.capacity}
                               </span>
                            </div>
                            <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                               <motion.div 
                                 initial={{ width: 0 }}
                                 animate={{ width: `${fillPercent}%` }}
                                 transition={{ duration: 1, ease: "easeOut" }}
                                 className={cn(
                                   "h-full rounded-full transition-all shadow-sm",
                                   fillPercent >= 90 ? "bg-red-500" : fillPercent >= 60 ? "bg-amber-500" : "bg-primary"
                                 )}
                               />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              <button 
                onClick={() => {
                  setSectionFilter("all");
                  setSessionFilter("all");
                  setPathwayFilter("all");
                }}
                className="mt-2 text-[10px] font-bold text-primary uppercase hover:underline text-center w-full"
              >
                Back to Global Metrics
              </button>
            </div>
          ) : metrics ? (
            <div className="flex flex-col gap-3">
              <div className="mb-2">
                <div className="text-[10px] font-black uppercase text-text-muted tracking-widest mb-2 flex items-center gap-2">
                  <BarChart3 size={10} /> Global Performance
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="p-3 bg-bg border border-border rounded-xl">
                    <div className="text-[10px] uppercase font-bold text-text-muted mb-1">Global Avg GPA</div>
                    <div className="text-xl font-black text-primary">{globalStats?.avgGpa || "0.00"}</div>
                  </div>
                  <div className="p-3 bg-bg border border-border rounded-xl">
                    <div className="stat-label uppercase font-bold text-text-muted mb-1 truncate">Academic Achievers</div>
                    <div className="flex items-baseline gap-1.5 flex-wrap">
                      <div className="text-xl font-black text-success shrink-0">{globalStats?.topRatio || "0.0"}%</div>
                      <div className="text-[10px] font-mono font-bold text-text-muted truncate">({globalStats?.topCount || 0} students)</div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="text-[10px] font-black uppercase text-text-muted tracking-widest mt-2 flex items-center gap-2">
                <Activity size={10} /> Distribution Parity
              </div>
              
              <MetricBox 
                label="Section Size Spread" 
                value={metrics.count_spread} 
                subtext="Avg drift from pathway mean"
                progress={Math.max(0, 100 - metrics.count_spread * 40)}
                tooltip="Ideal is 0. Measures the headcount difference between the largest and smallest sections."
              />
              <MetricBox 
                label="Academic Load Balance" 
                value={metrics.top_spread} 
                subtext="Anti-clustering refined spread"
                progress={Math.max(0, 100 - metrics.top_spread * 30)}
                color="var(--accent)"
                tooltip="Ideal is 0. Measures how evenly 'Honor Students' are distributed across sections."
              />
              <MetricBox 
                label="Mean GPA Variation" 
                value={metrics.total_avg_diff} 
                subtext="Avg diff between section means"
                progress={Math.max(0, 100 - metrics.total_avg_diff * 40)}
                color="var(--warning)"
                tooltip="Ideal is 0.00. The typical gap in academic ranking between different sections."
              />

              {globalStats && globalStats.rankedByCount.length > 0 && (
                <div className="mt-4 space-y-4">
                  <div>
                    <div className="text-[10px] font-black uppercase text-text-muted tracking-widest mb-2 flex items-center gap-2">
                       <BarChart3 size={10} className="text-primary" /> Population Ranking
                    </div>
                    <div className="bg-bg border border-border rounded-xl p-3 space-y-3">
                      {globalStats.rankedByCount.map((s) => {
                        const fillPercent = (s.count / s.capacity) * 100;
                        return (
                          <div key={s.name} className="space-y-1">
                            <div className="flex justify-between items-end gap-2 overflow-hidden">
                               <span className="text-xs font-bold truncate">{s.name}</span>
                               <span className="text-[10px] font-mono font-bold text-text-muted shrink-0">
                                 {s.count} / {s.capacity}
                               </span>
                            </div>
                            <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                               <motion.div 
                                 initial={{ width: 0 }}
                                 animate={{ width: `${fillPercent}%` }}
                                 transition={{ duration: 1, ease: "easeOut" }}
                                 className={cn(
                                   "h-full rounded-full transition-all shadow-sm",
                                   fillPercent >= 90 ? "bg-red-500" : fillPercent >= 60 ? "bg-amber-500" : "bg-primary"
                                 )}
                               />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <div className="text-[10px] font-black uppercase text-text-muted tracking-widest mb-2 flex items-center gap-2">
                      <Trophy size={10} className="text-amber-500" /> Academic Leaderboard
                    </div>
                    <div className="bg-bg border border-border rounded-xl overflow-hidden">
                      {globalStats.rankedByGpa.map((s, idx) => (
                        <div key={s.name} className="flex items-center justify-between p-2.5 border-b border-border last:border-0 hover:bg-slate-50 transition-colors gap-2 overflow-hidden">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className={cn(
                              "w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-black shrink-0",
                              idx === 0 ? "bg-amber-100 text-amber-700" : 
                              idx === 1 ? "bg-slate-100 text-slate-700" : 
                              idx === 2 ? "bg-orange-50 text-orange-700" : "bg-white border border-border text-text-muted"
                            )}>
                              {idx + 1}
                            </span>
                            <span className="text-xs font-bold truncate">{s.name}</span>
                          </div>
                          <span className="text-[10px] font-mono font-bold bg-white px-1.5 py-0.5 rounded border border-border shrink-0">
                            {s.gpa.toFixed(2)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="text-[10px] font-black uppercase text-text-muted tracking-widest mb-2 flex items-center gap-2">
                      <Award size={10} className="text-success" /> Strength Ranking (GPA 90+)
                    </div>
                    <div className="bg-bg border border-border rounded-xl overflow-hidden">
                      {globalStats.rankedByStrength.map((s, idx) => (
                        <div key={s.name} className="flex items-center justify-between p-2.5 border-b border-border last:border-0 hover:bg-slate-50 transition-colors gap-2 overflow-hidden">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="text-[10px] font-bold text-text-muted w-4 shrink-0">#{idx + 1}</span>
                            <span className="text-xs font-bold truncate">{s.name}</span>
                          </div>
                          <span className="text-[10px] font-bold text-success shrink-0">
                            {s.strength.toFixed(1)}%
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}
              
              <div className="mt-4 p-3 bg-bg border border-border rounded-lg">
                <div className="stat-label font-bold text-text uppercase flex items-center gap-2">
                  <Activity size={12} /> Optimization Strategy
                </div>
                <div className="text-[11px] mt-1.5 leading-relaxed text-text-muted">
                  The engine uses a <strong>Two-Stage Solver</strong>. Phase 1 performs a greedy <code>Academic Parity</code> assignment. Phase 2 executes a <code>Hill-Climbing Refinement</code> pass, iteratively swapping students to eliminate the clustering of academic achievers while maintaining strict population parity.
                </div>
              </div>
            </div>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-center p-6 border-2 border-dashed border-border rounded-xl">
              <div className="w-12 h-12 bg-bg rounded-full flex items-center justify-center mb-4 text-text-muted">
                <Activity size={24} />
              </div>
              <p className="text-xs font-semibold text-text uppercase tracking-widest">No metrics active</p>
              <p className="text-[11px] text-text-muted mt-2">Run optimization to view section balancing analytics.</p>
            </div>
          )}

          <div className="mt-auto pt-6">
            <div className="text-[10px] text-text-muted leading-tight uppercase font-medium">
              Academic Control Plane v4.3.0<br/>
              Last Computed: {metrics ? "Just now" : "None"}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}

function SortHeader({ field, label, currentSort, order, onSort }: {
  field: SortField;
  label: string;
  currentSort: SortField;
  order: SortOrder;
  onSort: (field: SortField) => void;
}) {
  const isActive = currentSort === field;
  return (
    <th 
      className="cursor-pointer hover:bg-slate-100 transition-colors group"
      onClick={() => onSort(field)}
    >
      <div className="flex items-center gap-2">
        {label}
        <span className={cn(
          "transition-opacity",
          isActive ? "opacity-100" : "opacity-0 group-hover:opacity-40"
        )}>
          {isActive ? (
            order === "asc" ? <ArrowUp size={12} className="text-primary" /> : <ArrowDown size={12} className="text-primary" />
          ) : (
            <ArrowUpDown size={12} />
          )}
        </span>
      </div>
    </th>
  );
}

function MetricBox({ label, value, subtext, progress, color, tooltip }: { 
  label: string; 
  value: string | number; 
  subtext: string;
  progress: number;
  color?: string;
  tooltip?: string;
}) {
  return (
    <div 
      className={cn(
        "stat-card mb-0 group hover:border-text transition-all overflow-hidden relative",
        tooltip && "cursor-help"
      )} 
      title={tooltip}
    >
      <div className="flex justify-between items-start gap-2">
        <div className="flex items-center gap-1.5 overflow-hidden">
          <div className="stat-label font-bold text-text mb-1 uppercase tracking-tighter truncate">{label}</div>
          {tooltip && <Info size={10} className="text-text-muted opacity-40 shrink-0" />}
        </div>
        <div className="text-xl font-mono font-black tracking-tight shrink-0">{value}</div>
      </div>
      <div className="stat-label text-[10px] lowercase opacity-60 mb-2 italic truncate">"{subtext}"</div>
      <div className="progress-bar bg-bg border border-border">
        <div 
          className="progress-fill" 
          style={{ width: `${progress}%`, backgroundColor: color || "var(--primary)" }} 
        />
      </div>
      <div className="absolute bottom-0 right-0 p-1 opacity-0 group-hover:opacity-100 transition-opacity">
        <Activity size={8} className="text-border" />
      </div>
    </div>
  );
}
