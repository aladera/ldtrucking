"use client";
// Dashboard charts (Recharts). Conventions: green = money in, red = money out,
// neutral slate/blue = balances; categorical hues in a fixed order (never cycled);
// one y-axis per chart; thin marks; tooltips on every chart; legends for ≥2 series.
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, LineChart, Line,
  PieChart, Pie, Cell, ReferenceLine, AreaChart, Area,
} from "recharts";

export const IN = "#15803d";
export const OUT = "#dc2626";
export const BAL = "#475569";
export const CATEGORICAL = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#94a3b8"];

const php = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP", maximumFractionDigits: 2 });
const compact = new Intl.NumberFormat("en-PH", { notation: "compact", maximumFractionDigits: 1 });
const fmt = (v: number) => php.format(v);
const axis = (v: number) => "₱" + compact.format(v);
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const monthLabel = (k: string) => (/^\d{4}-\d{2}$/.test(k) ? `${MON[Number(k.slice(5)) - 1]} ${k.slice(2, 4)}` : /^\d{4}-\d{2}-\d{2}$/.test(k) ? `${MON[Number(k.slice(5, 7)) - 1]} ${Number(k.slice(8))}` : k);

const axisProps = { tick: { fontSize: 11, fill: "#64748b" }, tickLine: false, axisLine: { stroke: "#e2e8f0" } };
const grid = <CartesianGrid stroke="#f1f5f9" vertical={false} />;
const tooltipStyle = { contentStyle: { borderRadius: 8, border: "1px solid #e2e8f0", fontSize: 12 }, formatter: (v: number) => fmt(v) };

function Empty() {
  return <div className="flex h-full items-center justify-center text-sm text-slate-400">No data for this period</div>;
}

type Pt = { month: string; cashIn: number; cashOut: number; net: number; running: number; budget: number };

export function CashInOutChart({ data }: { data: Pt[] }) {
  if (!data.some((d) => d.cashIn || d.cashOut)) return <Empty />;
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} barGap={2} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        {grid}
        <XAxis dataKey="month" tickFormatter={monthLabel} {...axisProps} />
        <YAxis tickFormatter={axis} width={64} {...axisProps} />
        <Tooltip {...tooltipStyle} labelFormatter={monthLabel} cursor={{ fill: "#f8fafc" }} />
        <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
        <Bar dataKey="cashIn" name="Cash In" fill={IN} radius={[4, 4, 0, 0]} maxBarSize={28} />
        <Bar dataKey="cashOut" name="Cash Out" fill={OUT} radius={[4, 4, 0, 0]} maxBarSize={28} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function NetCashFlowChart({ data }: { data: Pt[] }) {
  if (!data.some((d) => d.net)) return <Empty />;
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        {grid}
        <XAxis dataKey="month" tickFormatter={monthLabel} {...axisProps} />
        <YAxis tickFormatter={axis} width={64} {...axisProps} />
        <ReferenceLine y={0} stroke="#94a3b8" />
        <Tooltip {...tooltipStyle} labelFormatter={monthLabel} cursor={{ fill: "#f8fafc" }} />
        <Bar dataKey="net" name="Net cash flow" radius={[4, 4, 4, 4]} maxBarSize={32}>
          {data.map((d) => <Cell key={d.month} fill={d.net >= 0 ? IN : OUT} />)}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

export function CategoryDonut({ data }: { data: { name: string; value: number }[] }) {
  if (!data.length) return <Empty />;
  // Max 8 slices: the 7 largest keep their fixed hue, the rest fold into "Other".
  const sorted = [...data].sort((a, b) => b.value - a.value);
  const top = sorted.slice(0, 7);
  const rest = sorted.slice(7).reduce((a, d) => a + d.value, 0);
  const slices = rest > 0 ? [...top, { name: "Other", value: rest }] : top;
  const total = slices.reduce((a, d) => a + d.value, 0);
  return (
    <div className="flex h-full flex-col gap-3 sm:flex-row sm:items-center">
      <div className="h-48 min-w-0 flex-1">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={slices} dataKey="value" nameKey="name" innerRadius="58%" outerRadius="92%" paddingAngle={1} stroke="#fff" strokeWidth={2}>
              {slices.map((s, i) => <Cell key={s.name} fill={CATEGORICAL[i]} />)}
            </Pie>
            <Tooltip {...tooltipStyle} />
          </PieChart>
        </ResponsiveContainer>
      </div>
      <ul className="space-y-1 text-xs sm:w-56">
        {slices.map((s, i) => (
          <li key={s.name} className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: CATEGORICAL[i] }} />
            <span className="flex-1 truncate text-slate-700">{s.name}</span>
            <span className="tabular-nums text-slate-500">{((s.value / total) * 100).toFixed(1)}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function VehicleChart({ data }: { data: { vehicle: string; fuel: number; maintenance: number; other: number }[] }) {
  if (!data.some((d) => d.fuel || d.maintenance || d.other)) return <Empty />;
  const rows = data.map((d) => ({ ...d, vehicle: d.vehicle === "SHARED" ? "Shared" : d.vehicle }));
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={rows} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        {grid}
        <XAxis dataKey="vehicle" {...axisProps} />
        <YAxis tickFormatter={axis} width={64} {...axisProps} />
        <Tooltip {...tooltipStyle} cursor={{ fill: "#f8fafc" }} />
        <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
        <Bar dataKey="fuel" name="Fuel" stackId="a" fill={CATEGORICAL[0]} stroke="#fff" strokeWidth={1} maxBarSize={44} />
        <Bar dataKey="maintenance" name="Maintenance" stackId="a" fill={CATEGORICAL[1]} stroke="#fff" strokeWidth={1} maxBarSize={44} />
        <Bar dataKey="other" name="Other expenses" stackId="a" fill={CATEGORICAL[2]} stroke="#fff" strokeWidth={1} radius={[4, 4, 0, 0]} maxBarSize={44} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function BudgetVsActualChart({ data }: { data: Pt[] }) {
  if (!data.some((d) => d.budget || d.cashOut)) return <Empty />;
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} barGap={2} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        {grid}
        <XAxis dataKey="month" tickFormatter={monthLabel} {...axisProps} />
        <YAxis tickFormatter={axis} width={64} {...axisProps} />
        <Tooltip {...tooltipStyle} labelFormatter={monthLabel} cursor={{ fill: "#f8fafc" }} />
        <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
        <Bar dataKey="budget" name="Budget allocated" fill={CATEGORICAL[0]} radius={[4, 4, 0, 0]} maxBarSize={28} />
        <Bar dataKey="cashOut" name="Actual expenses" fill={OUT} radius={[4, 4, 0, 0]} maxBarSize={28} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function BalanceTrendChart({ data }: { data: { label: string; balance: number }[] }) {
  if (!data.length) return <Empty />;
  return (
    <ResponsiveContainer width="100%" height="100%">
      <AreaChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        {grid}
        <XAxis dataKey="label" tickFormatter={monthLabel} {...axisProps} />
        <YAxis tickFormatter={axis} width={64} {...axisProps} domain={["auto", "auto"]} />
        <ReferenceLine y={0} stroke="#fca5a5" />
        <Tooltip {...tooltipStyle} labelFormatter={monthLabel} />
        <Area type="linear" dataKey="balance" name="Bank balance" stroke={BAL} strokeWidth={2} fill={BAL} fillOpacity={0.08} dot={data.length < 20 ? { r: 3 } : false} activeDot={{ r: 5 }} />
      </AreaChart>
    </ResponsiveContainer>
  );
}

export function RunningCashFlowChart({ data }: { data: Pt[] }) {
  if (!data.length) return <Empty />;
  return (
    <ResponsiveContainer width="100%" height="100%">
      <LineChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        {grid}
        <XAxis dataKey="month" tickFormatter={monthLabel} {...axisProps} />
        <YAxis tickFormatter={axis} width={64} {...axisProps} />
        <ReferenceLine y={0} stroke="#94a3b8" />
        <Tooltip {...tooltipStyle} labelFormatter={monthLabel} />
        <Line type="monotone" dataKey="running" name="Running net cash flow" stroke={BAL} strokeWidth={2} dot={{ r: 3 }} />
      </LineChart>
    </ResponsiveContainer>
  );
}

export function TopCategoriesChart({ data }: { data: { name: string; value: number }[] }) {
  if (!data.length) return <Empty />;
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} layout="vertical" margin={{ top: 0, right: 16, left: 0, bottom: 0 }}>
        <CartesianGrid stroke="#f1f5f9" horizontal={false} />
        <XAxis type="number" tickFormatter={axis} {...axisProps} />
        <YAxis type="category" dataKey="name" width={140} {...axisProps} />
        <Tooltip {...tooltipStyle} cursor={{ fill: "#f8fafc" }} />
        <Bar dataKey="value" name="Total" fill={OUT} radius={[0, 4, 4, 0]} maxBarSize={22} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function VehicleCompareChart({ data, vehicles }: { data: Record<string, number | string>[]; vehicles: string[] }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} barGap={2} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        {grid}
        <XAxis dataKey="label" {...axisProps} interval={0} tick={{ fontSize: 10, fill: "#64748b" }} />
        <YAxis tickFormatter={axis} width={64} {...axisProps} />
        <Tooltip {...tooltipStyle} cursor={{ fill: "#f8fafc" }} />
        <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
        {vehicles.map((v, i) => <Bar key={v} dataKey={v} fill={CATEGORICAL[i]} radius={[4, 4, 0, 0]} maxBarSize={18} />)}
      </BarChart>
    </ResponsiveContainer>
  );
}

export function MonthlyCategoryChart({ data, categories }: { data: Record<string, number | string>[]; categories: string[] }) {
  const shown = categories.slice(0, 7);
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        {grid}
        <XAxis dataKey="month" tickFormatter={monthLabel} {...axisProps} />
        <YAxis tickFormatter={axis} width={64} {...axisProps} />
        <Tooltip {...tooltipStyle} labelFormatter={monthLabel} cursor={{ fill: "#f8fafc" }} />
        <Legend iconType="circle" wrapperStyle={{ fontSize: 11 }} />
        {shown.map((c, i) => <Bar key={c} dataKey={c} stackId="a" fill={CATEGORICAL[i]} stroke="#fff" strokeWidth={1} maxBarSize={36} />)}
        {categories.length > 7 && <Bar dataKey="Other" stackId="a" fill={CATEGORICAL[7]} stroke="#fff" strokeWidth={1} radius={[4, 4, 0, 0]} maxBarSize={36} />}
      </BarChart>
    </ResponsiveContainer>
  );
}
