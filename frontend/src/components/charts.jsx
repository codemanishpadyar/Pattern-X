import { useEffect, useState } from "react";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, ScatterChart, Scatter, ZAxis, PieChart, Pie, Cell, Legend } from "recharts";
import { publicApi, errMsg } from "@/lib/api";
import { ChartTooltip, COLORS, STATUS_COLOR } from "@/components/common";

export function useDemo() {
  const [state, setState] = useState({ data: null, error: null, loading: true });
  const load = async () => {
    setState({ data: null, error: null, loading: true });
    try {
      const { data } = await publicApi.get("/demo");
      setState({ data, error: null, loading: false });
    } catch (e) {
      setState({ data: null, error: errMsg(e), loading: false });
    }
  };
  useEffect(() => { load(); }, []);
  return { ...state, reload: load };
}

export const ScoreHistogram = ({ bins, height = 260 }) => (
  <ResponsiveContainer width="100%" height={height}>
    <BarChart data={bins} margin={{ top: 5, right: 5, left: -15, bottom: 0 }}>
      <CartesianGrid vertical={false} />
      <XAxis dataKey="bin" tick={{ fontSize: 10 }} interval={3} />
      <YAxis tick={{ fontSize: 10 }} />
      <Tooltip content={<ChartTooltip />} cursor={{ fill: "#EAF9F5" }} />
      <Legend wrapperStyle={{ fontSize: 11 }} />
      <Bar dataKey="normal" name="Normal" stackId="a" fill={COLORS.normal} />
      <Bar dataKey="investigate" name="Requires Investigation" stackId="a" fill={COLORS.investigate} />
      <Bar dataKey="anomaly" name="Anomaly Detected" stackId="a" fill={COLORS.anomaly} radius={[3, 3, 0, 0]} />
    </BarChart>
  </ResponsiveContainer>
);

export const StatusDonut = ({ data, height = 260 }) => (
  <ResponsiveContainer width="100%" height={height}>
    <PieChart>
      <Pie data={data} dataKey="value" nameKey="name" innerRadius="55%" outerRadius="80%" paddingAngle={2} stroke="none">
        {data.map((d) => <Cell key={d.name} fill={STATUS_COLOR[d.name] || COLORS.series[0]} />)}
      </Pie>
      <Tooltip content={<ChartTooltip />} />
      <Legend wrapperStyle={{ fontSize: 11 }} />
    </PieChart>
  </ResponsiveContainer>
);

export const ClusterScatter = ({ points, colorBy = "cluster", height = 300 }) => {
  const groups = {};
  points.forEach((p) => {
    const c = p.cluster ?? p.cluster_label;
    const key = colorBy === "status" ? p.status : c === 0 ? "Noise" : `Cluster ${c}`;
    (groups[key] = groups[key] || []).push({ x: p.pc1, y: p.pc2 });
  });
  const keys = Object.keys(groups).sort();
  return (
    <ResponsiveContainer width="100%" height={height}>
      <ScatterChart margin={{ top: 5, right: 10, left: -15, bottom: 0 }}>
        <CartesianGrid />
        <XAxis type="number" dataKey="x" name="PC1" tick={{ fontSize: 10 }} />
        <YAxis type="number" dataKey="y" name="PC2" tick={{ fontSize: 10 }} />
        <ZAxis range={[18, 18]} />
        <Tooltip content={<ChartTooltip />} />
        <Legend wrapperStyle={{ fontSize: 11 }} />
        {keys.map((k, i) => <Scatter key={k} name={k} data={groups[k]} fill={colorBy === "status" ? STATUS_COLOR[k] : COLORS.series[i % 10]} fillOpacity={0.75} />)}
      </ScatterChart>
    </ResponsiveContainer>
  );
};

export const ClusterBars = ({ profiles, height = 260 }) => (
  <ResponsiveContainer width="100%" height={height}>
    <BarChart data={profiles.map((p) => ({ name: p.cluster === 0 ? "Noise" : `Cluster ${p.cluster}`, records: p.size }))} margin={{ top: 5, right: 5, left: -10, bottom: 0 }}>
      <CartesianGrid vertical={false} />
      <XAxis dataKey="name" tick={{ fontSize: 11 }} />
      <YAxis tick={{ fontSize: 10 }} />
      <Tooltip content={<ChartTooltip />} cursor={{ fill: "#EAF9F5" }} />
      <Bar dataKey="records" name="Records" radius={[4, 4, 0, 0]}>
        {profiles.map((p, i) => <Cell key={p.cluster} fill={COLORS.series[i % 10]} />)}
      </Bar>
    </BarChart>
  </ResponsiveContainer>
);
