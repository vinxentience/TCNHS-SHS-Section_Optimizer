/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface SectionConfig {
  name: string;
  session: "Morning" | "Afternoon";
}

export interface PathwayConfig {
  [pathway: string]: SectionConfig[];
}

export interface SectionCapacity {
  [sectionName: string]: number;
}

export interface Student {
  student_id: string;
  name: string;
  gpa: number;
  session: "Morning" | "Afternoon";
  pathway: string;
  section?: string;
}

export interface OptimizationMetrics {
  count_spread: number;
  top_spread: number;
  total_avg_diff: number;
  status: "OPTIMAL" | "FEASIBLE" | "ERROR";
}
