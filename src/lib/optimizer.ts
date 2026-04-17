/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Student, PathwayConfig, SectionCapacity, OptimizationMetrics } from "../types";

const TOP_GPA_THRESHOLD = 90.0;

/**
 * Assigns one student to the best available section using a heuristic approach.
 */
export function assignBestSection(
  existingStudents: Student[],
  newStudent: Student,
  sectionsConfig: PathwayConfig,
  sectionCapacities: SectionCapacity
): { section: string; metrics: OptimizationMetrics } {
  const { pathway, session, gpa } = newStudent;

  if (!sectionsConfig[pathway]) {
    throw new Error(`Invalid pathway: ${pathway}`);
  }

  const validSections = sectionsConfig[pathway]
    .filter(s => s.session.toLowerCase() === session.toLowerCase())
    .map(s => s.name);

  if (validSections.length === 0) {
    throw new Error(`No available section for pathway '${pathway}' and session '${session}'.`);
  }

  const sectionStats = validSections.map(secName => {
    const students = existingStudents.filter(s => s.section === secName);
    const count = students.length;
    const gpaSum = students.reduce((acc, s) => acc + s.gpa, 0);
    const topCount = students.filter(s => s.gpa >= TOP_GPA_THRESHOLD).length;
    return { name: secName, count, gpaSum, topCount };
  });

  let bestSection = validSections[0];
  let minPenalty = Infinity;

  const WEIGHT_COUNT = 10000;
  const WEIGHT_TOP = 8000;
  const WEIGHT_GPA = 25; // Increased from 1 to give much more influence to mean GPA parity

  for (const section of sectionStats) {
    const capacity = sectionCapacities[section.name] ?? 50;
    if (section.count >= capacity) continue;

    const newCount = section.count + 1;
    const newGpaSum = section.gpaSum + gpa;
    const newTopCount = section.topCount + (gpa >= TOP_GPA_THRESHOLD ? 1 : 0);

    let penalty = 0;
    for (const other of sectionStats) {
      if (other.name === section.name) continue;
      penalty += Math.pow(Math.abs(newCount - other.count), 2) * WEIGHT_COUNT;
      penalty += Math.pow(Math.abs(newTopCount - other.topCount), 2) * WEIGHT_TOP;
      const avgDiff = Math.abs(newGpaSum * other.count - other.gpaSum * newCount);
      penalty += avgDiff * WEIGHT_GPA;
    }

    if (penalty < minPenalty) {
      minPenalty = penalty;
      bestSection = section.name;
    }
  }

  return {
    section: bestSection,
    metrics: { count_spread: 0, top_spread: 0, total_avg_diff: 0, status: "OPTIMAL" },
  };
}

export function optimizeBatch(
  students: Student[],
  sectionsConfig: PathwayConfig,
  sectionCapacities: SectionCapacity
): { assignments: Student[]; metrics: OptimizationMetrics } {
  // Separate students into those with pre-assigned sections and those needing assignment
  const preAssigned = students.filter(s => s.section && s.section !== "Unassigned");
  const toAssign = students.filter(s => !s.section || s.section === "Unassigned");
  
  // Results will store the final assignments
  let results: Student[] = [...preAssigned];
  
  // Sort students to assign by GPA (highest first) for the greedy phase
  const sortedToAssign = [...toAssign].sort((a, b) => b.gpa - a.gpa);

  // Phase 1: Initial Greedy Assignment for unassigned students
  for (const student of sortedToAssign) {
    try {
      const { section } = assignBestSection(results, student, sectionsConfig, sectionCapacities);
      results.push({ ...student, section });
    } catch (e) {
      // If assignment fails (e.g., no valid section or full), keep them unassigned
      results.push({ ...student, section: undefined });
    }
  }

  // Phase 2: Hill-Climbing Refinement (Swapping)
  // CRITICAL: Only students from the 'toAssign' pool can be swapped.
  // Pre-assigned students are 'locked' and serve only as constraints.
  const sessions = ["AM", "PM", "Morning", "Afternoon"]; 
  const pathways = Array.from(new Set(results.map(s => s.pathway)));

  for (const p of pathways) {
    for (const sess of sessions) {
      // The swap pool only contains students we were allowed to assign
      const pool = results.filter(s => 
        s.pathway === p && 
        s.session.toLowerCase() === sess.toLowerCase() && 
        s.section &&
        toAssign.some(ta => ta.student_id === s.student_id) // ONLY SWAP NEWLY ASSIGNED
      );
      
      if (pool.length < 2) continue;

      const pathSections = (sectionsConfig[p] || [])
        .filter(s => s.session.toLowerCase() === sess.toLowerCase())
        .map(s => s.name);
      
      if (pathSections.length < 2) continue;

      let improved = true;
      let iterations = 0;
      const MAX_ITERATIONS = 5; 

      while (improved && iterations < MAX_ITERATIONS) {
        improved = false;
        iterations++;

        for (let i = 0; i < pool.length; i++) {
          for (let j = i + 1; j < pool.length; j++) {
            const s1 = pool[i];
            const s2 = pool[j];
            if (s1.section === s2.section) continue;

            const oldSec1 = s1.section;
            const oldSec2 = s2.section;

            // Local Penalty calculation must include ALL students (pool + pre-assigned)
            // but we only calculate it for the relevant pathway/session.
            const localStudents = results.filter(s => 
              s.pathway === p && 
              s.session.toLowerCase() === sess.toLowerCase() && 
              s.section
            );

            const getLocalPenalty = () => {
              let penalty = 0;
              const stats = pathSections.map(sn => {
                const assigned = localStudents.filter(s => s.section === sn);
                const count = assigned.length;
                const top = assigned.filter(s => s.gpa >= TOP_GPA_THRESHOLD).length;
                const avg = count > 0 ? assigned.reduce((acc, s) => acc + s.gpa, 0) / count : 0;
                return { count, top, avg };
              });

              for (let x = 0; x < stats.length; x++) {
                for (let y = x + 1; y < stats.length; y++) {
                  penalty += Math.pow(stats[x].count - stats[y].count, 2) * 10000;
                  penalty += Math.pow(stats[x].top - stats[y].top, 2) * 50000;
                  penalty += Math.abs(stats[x].avg - stats[y].avg) * 1000;
                }
              }
              return penalty;
            };

            const currentPenalty = getLocalPenalty();
            
            // Try swap
            s1.section = oldSec2;
            s2.section = oldSec1;

            const newPenalty = getLocalPenalty();

            if (newPenalty < currentPenalty) {
              improved = true;
            } else {
              // Revert
              s1.section = oldSec1;
              s2.section = oldSec2;
            }
          }
        }
      }
    }
  }

  // Calculate Global Analysis Metrics
  let totalCountSpread = 0;
  let totalTopSpread = 0;
  let totalGpaDiff = 0;

  let pathwayCount = 0;
  for (const p of pathways) {
    const config = sectionsConfig[p];
    if (!config) continue;
    const pathwaySections = config.map(s => s.name);
    if (pathwaySections.length < 2) continue;
    
    pathwayCount++;
    const stats = pathwaySections.map(sn => {
      const ss = results.filter(s => s.section === sn);
      return {
        count: ss.length,
        top: ss.filter(s => s.gpa >= TOP_GPA_THRESHOLD).length,
        avg: ss.length > 0 ? ss.reduce((acc, s) => acc + s.gpa, 0) / ss.length : 0
      };
    });

    const counts = stats.map(s => s.count);
    const tops = stats.map(s => s.top);
    const avgs = stats.map(s => s.avg);

    totalCountSpread += Math.max(...counts) - Math.min(...counts);
    totalTopSpread += Math.max(...tops) - Math.min(...tops);
    
    let pairCount = 0;
    for (let i = 0; i < avgs.length; i++) {
      for (let j = i + 1; j < avgs.length; j++) {
        totalGpaDiff += Math.abs(avgs[i] - avgs[j]);
        pairCount++;
      }
    }
    
    // Normalize GPA diff by pairs in this pathway
    if (pairCount > 0) {
      totalGpaDiff = totalGpaDiff / pairCount;
    }
  }

  // Final normalization: Metrics should represent "Average Spread Per Pathway"
  const normalizedCountSpread = pathwayCount > 0 ? totalCountSpread / pathwayCount : 0;
  const normalizedTopSpread = pathwayCount > 0 ? totalTopSpread / pathwayCount : 0;
  const normalizedGpaDiff = pathwayCount > 0 ? totalGpaDiff / pathwayCount : 0;

  return {
    assignments: results,
    metrics: {
      count_spread: Number(normalizedCountSpread.toFixed(2)),
      top_spread: Number(normalizedTopSpread.toFixed(2)),
      total_avg_diff: Number(normalizedGpaDiff.toFixed(2)),
      status: "OPTIMAL",
    },
  };
}
