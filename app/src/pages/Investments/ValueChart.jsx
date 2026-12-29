import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { longDate, money, shortDate, signed } from "../Ledger/ledger";

// The total each day, next to what it would be with no growth: the first value
// plus whatever was put in since. The gap between the lines is the growth.
const SERIES = [
  { key: "value", name: "Value", color: "#2f9e6b", type: "linear" },
  { key: "put_in", name: "Without growth", color: "#5b5bd6", type: "stepAfter" },
];
// Savings only moves on the days something happened, so its balance steps. Its
// interest is too small to see as a gap, so there's just the one line.
const SAVING = [{ ...SERIES[0], name: "Balance", type: "stepAfter" }];

const at = (iso) => Date.parse(`${iso}T12:00:00Z`);
const dayOf = (ms) => new Date(ms).toISOString().slice(0, 10);

// Ticks in full under 10,000, compact above.
const compact = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 1 });
const whole = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });

export default function ValueChart({ history, saving }) {
  const series = saving ? SAVING : SERIES;
  const points = history.map((d) => ({ ...d, t: at(d.day) }));
  const last = points.at(-1);
  const large = Math.max(...points.map((p) => Math.max(p.value, p.put_in))) >= 10000;

  return (
    <figure className="iv-chart" aria-label={`Total value from ${longDate(points[0].day)} to ${longDate(last.day)}`}>
      {series.length > 1 && (
        <figcaption>
          {series.map((s) => (
            <span key={s.key}>
              <i style={{ background: s.color }} />
              {s.name}
            </span>
          ))}
        </figcaption>
      )}
      <ResponsiveContainer width="100%" height={260}>
        <LineChart data={points} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} stroke="#e8ece8" />
          <XAxis
            dataKey="t"
            type="number"
            scale="time"
            domain={["dataMin", "dataMax"]}
            tickFormatter={(t) => shortDate(dayOf(t))}
            tick={{ fill: "#627068", fontSize: 14 }}
            tickLine={false}
            axisLine={{ stroke: "#c3cec5" }}
            minTickGap={48}
            tickMargin={8}
          />
          <YAxis
            domain={["auto", "auto"]}
            tickFormatter={(n) => (large ? compact : whole).format(n)}
            tick={{ fill: "#627068", fontSize: 14 }}
            tickLine={false}
            axisLine={false}
            width={64}
            tickCount={4}
          />
          <Tooltip content={<Readout series={series} />} cursor={{ stroke: "#627068", strokeWidth: 1 }} isAnimationActive={false} />
          {[...series].reverse().map((s) => (
            <Line
              key={s.key}
              dataKey={s.key}
              type={s.type}
              stroke={s.color}
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
              dot={points.length < 8 ? { r: 4, fill: s.color, stroke: "#fff", strokeWidth: 2 } : false}
              activeDot={{ r: 5, fill: s.color, stroke: "#fff", strokeWidth: 2 }}
              isAnimationActive={false}
            />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </figure>
  );
}

function Readout({ active, payload, series }) {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload;
  return (
    <div className="iv-readout">
      <span>{longDate(p.day)}</span>
      {series.map((s) => (
        <span key={s.key}>
          <i style={{ background: s.color }} />
          <strong>{money.format(p[s.key])}</strong> {s.name.toLowerCase()}
        </span>
      ))}
      {series.length > 1 && (
        <span>
          <strong>{signed(Math.round((p.value - p.put_in) * 100) / 100)}</strong> growth
        </span>
      )}
    </div>
  );
}
