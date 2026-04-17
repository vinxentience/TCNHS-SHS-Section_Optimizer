/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import express from "express";
import { createServer as createViteServer } from "vite";
import path from "path";
import multer from "multer";
import * as XLSX from "xlsx";
import cors from "cors";
import { Student, PathwayConfig, SectionCapacity, SectionConfig } from "./src/types";
import { optimizeBatch } from "./src/lib/optimizer";

const DEFAULT_SECTIONS: PathwayConfig = {
  "Business and Entrepreneurship": [
    { name: "Aristotle", session: "Morning" },
    { name: "Friedman", session: "Afternoon" },
    { name: "Keynes", session: "Morning" },
    { name: "Smith", session: "Afternoon" },
  ],
  "Engineering": [
    { name: "Euler", session: "Afternoon" },
    { name: "Fibonacci", session: "Morning" },
    { name: "Galilei", session: "Afternoon" },
    { name: "Pascal", session: "Morning" },
  ],
  "Health Sciences": [
    { name: "Edison", session: "Morning" },
    { name: "Einstein", session: "Morning" },
    { name: "Euclid", session: "Afternoon" },
    { name: "Mendeleev", session: "Afternoon" },
    { name: "Newton", session: "Morning" },
  ],
  "Sports Sciences": [
    { name: "Galen", session: "Morning" },
  ],
  "Social Sciences": [
    { name: "Freud", session: "Afternoon" },
    { name: "Hobbes", session: "Morning" },
    { name: "Socrates", session: "Afternoon" },
  ],
};

const DEFAULT_CAPACITY: SectionCapacity = {
  "Aristotle": 50, "Friedman": 50, "Keynes": 50, "Smith": 50,
  "Euler": 50, "Fibonacci": 50, "Galilei": 50, "Pascal": 50,
  "Edison": 50, "Einstein": 50, "Euclid": 50, "Mendeleev": 50, "Newton": 50,
  "Galen": 50,
  "Freud": 50, "Hobbes": 50, "Socrates": 50,
};

const upload = multer({ storage: multer.memoryStorage() });

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(cors());
  app.use(express.json());

  // In-memory student storage (for simplicity in this environment)
  let students: Map<string, Student> = new Map();
  let sectionsConfig: PathwayConfig = { ...DEFAULT_SECTIONS };
  let sectionCapacities: SectionCapacity = { ...DEFAULT_CAPACITY };
  let optimizationResults: { assignments: Student[]; metrics: any } | null = null;

  // API Routes
  app.get("/api/sections", (req, res) => {
    res.json({ config: sectionsConfig, capacities: sectionCapacities });
  });

  app.post("/api/sections", (req, res) => {
    const { pathway, name, session, capacity } = req.body;
    if (!pathway || !name || !session) return res.status(400).json({ error: "Missing required fields" });
    
    if (!sectionsConfig[pathway]) sectionsConfig[pathway] = [];
    sectionsConfig[pathway].push({ name, session });
    sectionCapacities[name] = capacity || 50;
    res.json({ message: "Section added" });
  });

  app.put("/api/sections/:name", (req, res) => {
    const oldName = req.params.name;
    const { pathway, name, session, capacity } = req.body;
    
    // Find and update in config
    let found = false;
    for (const p in sectionsConfig) {
      const idx = sectionsConfig[p].findIndex(s => s.name === oldName);
      if (idx !== -1) {
        if (p !== pathway) {
          sectionsConfig[p].splice(idx, 1);
          if (!sectionsConfig[pathway]) sectionsConfig[pathway] = [];
          sectionsConfig[pathway].push({ name, session });
        } else {
          sectionsConfig[p][idx] = { name, session };
        }
        found = true;
        break;
      }
    }

    if (!found) return res.status(404).json({ error: "Section not found" });

    delete sectionCapacities[oldName];
    sectionCapacities[name] = capacity || 50;
    res.json({ message: "Section updated" });
  });

  app.delete("/api/sections/:name", (req, res) => {
    const name = req.params.name;
    for (const p in sectionsConfig) {
      const idx = sectionsConfig[p].findIndex(s => s.name === name);
      if (idx !== -1) {
        sectionsConfig[p].splice(idx, 1);
        if (sectionsConfig[p].length === 0) delete sectionsConfig[p];
        break;
      }
    }
    delete sectionCapacities[name];
    res.json({ message: "Section deleted" });
  });

  app.get("/api/students", (req, res) => {
    res.json(Array.from(students.values()));
  });

  app.post("/api/upload", upload.single("file"), (req: express.Request, res: express.Response) => {
    const file = (req as any).file;
    if (!file) {
      return res.status(400).json({ error: "No file uploaded" });
    }

    try {
      const workbook = XLSX.read(file.buffer, { type: "buffer" });
      const firstSheetName = workbook.SheetNames[0];
      const worksheet = workbook.Sheets[firstSheetName];
      const data = XLSX.utils.sheet_to_json<any>(worksheet);

      let overrides = 0;
      let added = 0;

      data.forEach((row: any) => {
        const studentId = String(row.student_id || row["Student ID"] || "");
        if (!studentId) return;

        const student: Student = {
          student_id: studentId,
          name: row.name || row["Name"] || "Unknown",
          gpa: parseFloat(row.gpa || row["GPA"] || "0"),
          session: (row.session || row["Session"] || "Morning") as any,
          pathway: row.pathway || row["Pathway"] || "General",
          section: row.section || row["Assigned Section"] || undefined
        };

        if (students.has(studentId)) {
          overrides++;
        } else {
          added++;
        }
        students.set(studentId, student);
      });

      res.json({ message: "Import successful", added, overrides });
    } catch (error) {
      console.error("Upload error:", error);
      res.status(500).json({ error: "Failed to process Excel file" });
    }
  });

  app.post("/api/optimize", (req, res) => {
    const studentList = Array.from(students.values());
    if (studentList.length === 0) {
      return res.status(400).json({ error: "No students to optimize" });
    }

    try {
      optimizationResults = optimizeBatch(studentList, sectionsConfig, sectionCapacities);
      res.json(optimizationResults);
    } catch (error) {
      console.error("Optimization error:", error);
      res.status(500).json({ error: "Optimization failed" });
    }
  });

  app.get("/api/export", (req, res) => {
    if (!optimizationResults) {
      return res.status(400).json({ error: "No optimized data available to export" });
    }

    try {
      const wb = XLSX.utils.book_new();

      // Master Sheet: All Assignments
      const allData = optimizationResults.assignments.map(s => ({
        "Student ID": s.student_id,
        "Name": s.name,
        "GPA": s.gpa,
        "Pathway": s.pathway,
        "Session": s.session,
        "Assigned Section": s.section || "Unassigned"
      }));
      const wsAll = XLSX.utils.json_to_sheet(allData);
      XLSX.utils.book_append_sheet(wb, wsAll, "All Assignments");

      // Individual Sheets: Per Section
      const sections = Array.from(new Set(optimizationResults.assignments.map(s => s.section || "Unassigned")));
      sections.sort().forEach(sectionName => {
        const sectionStudents = (optimizationResults as any).assignments
          .filter((s: Student) => (s.section || "Unassigned") === sectionName);
        
        // Calculate Analysis Info
        const count = sectionStudents.length;
        const capacity = sectionCapacities[sectionName] || 50;
        const avgGpa = count > 0 ? (sectionStudents.reduce((acc: number, s: Student) => acc + s.gpa, 0) / count).toFixed(2) : 0;
        const topStudents = sectionStudents.filter((s: Student) => s.gpa >= 90).length;
        const topRatio = count > 0 ? ((topStudents / count) * 100).toFixed(1) : 0;

        const analysisData = [
          ["SECTION ANALYSIS", sectionName],
          ["Student Count", count],
          ["Max Capacity", capacity],
          ["Utilization", `${((count / (capacity as number)) * 100).toFixed(1)}%`],
          ["Average GPA", avgGpa],
          ["Academic Strength (GPA >= 90)", `${topRatio}%`],
          [],
          ["Student ID", "Name", "GPA", "Pathway", "Session"]
        ];

        const rowData = sectionStudents.map((s: Student) => [
          s.student_id,
          s.name,
          s.gpa,
          s.pathway,
          s.session
        ]);

        const wsSection = XLSX.utils.aoa_to_sheet([...analysisData, ...rowData]);
        
        // Ensure sheet names are safe for Excel (max 31 chars, no special chars)
        const safeName = sectionName.substring(0, 31).replace(/[\\\/\?\*\[\]\:]/g, "_");
        XLSX.utils.book_append_sheet(wb, wsSection, safeName);
      });

      // Add Metrics sheet
      const metricsData = [
        { Metric: "Count Spread", Value: optimizationResults.metrics.count_spread },
        { Metric: "Top Students Spread", Value: optimizationResults.metrics.top_spread },
        { Metric: "Average GPA Difference (Sum)", Value: optimizationResults.metrics.total_avg_diff },
        { Metric: "Status", Value: optimizationResults.metrics.status }
      ];
      const wsMetrics = XLSX.utils.json_to_sheet(metricsData);
      XLSX.utils.book_append_sheet(wb, wsMetrics, "Optimization Metrics");

      const buffer = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });
      
      res.setHeader("Content-Disposition", 'attachment; filename="Section_Assignment_Results.xlsx"');
      res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
      res.send(buffer);
    } catch (error) {
      console.error("Export error:", error);
      res.status(500).json({ error: "Failed to generate Excel file" });
    }
  });

  app.delete("/api/students", (req, res) => {
    students.clear();
    optimizationResults = null;
    res.json({ message: "All data cleared" });
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    // Production static serving
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running at http://localhost:${PORT}`);
  });
}

startServer();
