import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

export const C = { good: "#4ADE80", bad: "#F16D6D", warn: "#F2B84B", int: "#34D3B7", ai: "#A78BFA", app: "#6EA8FE", exp: "#56C1F5", core: "#F0796B", sec: "#F16DA9", dev: "#7DD87D", grid: "rgba(148,170,199,.14)", axis: "#5D7290" };
const tip = { contentStyle: { background: "var(--glass)", border: "1px solid var(--line2)", borderRadius: 8, fontSize: 12, fontFamily: "var(--mono)" }, labelStyle: { color: "var(--mut)" }, itemStyle: { color: "var(--text)" } };
const ax = { stroke: C.axis, fontSize: 11, fontFamily: "var(--mono)", tickLine: false, axisLine: false } as const;

export function VolumeChart({ data }: { data: { day: string; completed: number; errored: number; other: number }[] }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} margin={{ top: 6, right: 6, left: -18, bottom: 0 }} barCategoryGap="28%">
        <CartesianGrid vertical={false} stroke={C.grid} />
        <XAxis dataKey="day" {...ax} /><YAxis {...ax} />
        <Tooltip {...tip} cursor={{ fill: "rgba(148,170,199,.08)" }} />
        <Bar dataKey="completed" stackId="a" fill={C.int} radius={[0, 0, 0, 0]} />
        <Bar dataKey="other" stackId="a" fill={C.warn} />
        <Bar dataKey="errored" stackId="a" fill={C.bad} radius={[3, 3, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function RateChart({ data }: { data: { day: string; rate: number; p95: number }[] }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <LineChart data={data} margin={{ top: 6, right: 6, left: -18, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke={C.grid} />
        <XAxis dataKey="day" {...ax} /><YAxis yAxisId="l" domain={[0, 100]} {...ax} /><YAxis yAxisId="r" orientation="right" {...ax} />
        <Tooltip {...tip} />
        <Line yAxisId="l" type="monotone" dataKey="rate" name="success %" stroke={C.good} strokeWidth={2} dot={false} />
        <Line yAxisId="r" type="monotone" dataKey="p95" name="p95 s" stroke={C.ai} strokeWidth={2} dot={false} strokeDasharray="4 3" />
      </LineChart>
    </ResponsiveContainer>
  );
}

export function AreaTrend({ data, key1, color = C.exp }: { data: Record<string, number | string>[]; key1: string; color?: string }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <AreaChart data={data} margin={{ top: 6, right: 6, left: -18, bottom: 0 }}>
        <defs><linearGradient id={`g-${key1}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={color} stopOpacity={0.45} /><stop offset="100%" stopColor={color} stopOpacity={0.02} /></linearGradient></defs>
        <CartesianGrid vertical={false} stroke={C.grid} />
        <XAxis dataKey="day" {...ax} /><YAxis {...ax} />
        <Tooltip {...tip} />
        <Area type="monotone" dataKey={key1} stroke={color} strokeWidth={2} fill={`url(#g-${key1})`} />
      </AreaChart>
    </ResponsiveContainer>
  );
}

export function HBar({ data, color = C.app, nameKey = "name", valKey = "value", unit = "" }: { data: Record<string, string | number>[]; color?: string; nameKey?: string; valKey?: string; unit?: string }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} layout="vertical" margin={{ top: 0, right: 24, left: 8, bottom: 0 }} barCategoryGap="30%">
        <CartesianGrid horizontal={false} stroke={C.grid} />
        <XAxis type="number" {...ax} hide /><YAxis type="category" dataKey={nameKey} width={170} {...ax} />
        <Tooltip {...tip} formatter={(v: number) => `${v}${unit}`} cursor={{ fill: "rgba(148,170,199,.08)" }} />
        <Bar dataKey={valKey} fill={color} radius={[0, 4, 4, 0]} label={{ position: "right", fill: C.axis, fontSize: 11, fontFamily: "var(--mono)", formatter: (v: number) => `${v}${unit}` }} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function Donut({ data }: { data: { name: string; value: number; color: string }[] }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <PieChart>
        <Pie data={data} dataKey="value" nameKey="name" innerRadius="60%" outerRadius="88%" paddingAngle={2} stroke="none">
          {data.map((d) => <Cell key={d.name} fill={d.color} />)}
        </Pie>
        <Tooltip {...tip} />
      </PieChart>
    </ResponsiveContainer>
  );
}
