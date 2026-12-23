"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { CategoryScore } from "@/lib/evaluation";

const CATEGORY_LABELS: Record<CategoryScore["category"], string> = {
  overall: "Overall",
  decision: "Decisions",
  action: "Action Items",
  owner: "Owners",
  deadline: "Deadlines",
  suggestion: "Suggestions",
  open_question: "Open Questions",
};

export function EvaluationMetricsChart({
  scores,
}: {
  scores: CategoryScore[];
}) {
  const data = scores.map((s) => ({
    name: CATEGORY_LABELS[s.category],
    Precision: s.precision === null ? 0 : Math.round(s.precision * 100),
    Recall: s.recall === null ? 0 : Math.round(s.recall * 100),
    F1: s.f1 === null ? 0 : Math.round(s.f1 * 100),
    rawPrecision: s.precision,
    rawRecall: s.recall,
    rawF1: s.f1,
  }));

  return (
    <div className="h-72 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={data}
          margin={{ top: 12, right: 16, left: 0, bottom: 4 }}
        >
          <CartesianGrid strokeDasharray="3 3" stroke="#E2E5E0" vertical={false} />
          <XAxis
            dataKey="name"
            tick={{ fontSize: 11, fill: "#44544F" }}
            axisLine={{ stroke: "#C8CEC7" }}
            tickLine={false}
          />
          <YAxis
            domain={[0, 100]}
            unit="%"
            tick={{ fontSize: 11, fill: "#6C7A75" }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            formatter={(value, name, item) => {
              const payload = item?.payload as
                | {
                    rawPrecision?: number | null;
                    rawRecall?: number | null;
                    rawF1?: number | null;
                  }
                | undefined;
              if (name === "Precision" && payload?.rawPrecision === null) {
                return ["N/A", "Precision"];
              }
              if (name === "Recall" && payload?.rawRecall === null) {
                return ["N/A", "Recall"];
              }
              if (name === "F1" && payload?.rawF1 === null) {
                return ["N/A", "F1"];
              }
              return [`${String(value ?? 0)}%`, undefined];
            }}
            contentStyle={{
              backgroundColor: "#FFFFFF",
              borderColor: "#E2E5E0",
              borderRadius: "6px",
              fontSize: "12px",
            }}
          />
          <Legend wrapperStyle={{ fontSize: "12px", paddingTop: "8px" }} />
          <Bar dataKey="Precision" fill="#11634C" radius={[3, 3, 0, 0]} />
          <Bar dataKey="Recall" fill="#36506B" radius={[3, 3, 0, 0]} />
          <Bar dataKey="F1" fill="#B7791F" radius={[3, 3, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
