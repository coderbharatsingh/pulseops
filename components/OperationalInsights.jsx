import { Activity, CircleAlert, DollarSign, ShieldAlert, TrendingDown } from "lucide-react";

const groups = [
  ["Degrading services", "degradingServices", TrendingDown],
  ["Unusual error spikes", "errorSpikes", CircleAlert],
  ["Cost anomalies", "costAnomalies", DollarSign],
];

function InsightGroup({ title, items, icon: Icon }) {
  return <section className="insight-group">
    <div className="insight-group-title"><Icon size={15} /><h3>{title}</h3><span>{items.length}</span></div>
    {items.length === 0 ? <p className="insight-empty">No evidence-backed findings in this range.</p> : <div className="insight-list">
      {items.map((item, index) => <article className="insight-item" key={`${item.service}-${item.date ?? "range"}-${index}`}>
        <div className="insight-item-top"><strong>{item.service}</strong><span className={`severity ${item.severity}`}>{item.severity}</span></div>
        <p>{item.description}</p>
        {item.date && <time dateTime={item.date}>{item.date}</time>}
        {item.suggestedAction && <small>{item.suggestedAction}</small>}
      </article>)}
    </div>}
  </section>;
}

export function OperationalInsights({ findings, warnings = [] }) {
  const operationalCount = groups.reduce((total, [, key]) => total + (findings?.[key]?.length ?? 0), 0);
  return <section className="insights-panel" aria-labelledby="insights-heading">
    <div className="section-heading">
      <div><p className="eyebrow">ATTENTION NEEDED</p><h2 id="insights-heading">Operational insights</h2></div>
      {operationalCount === 0 && warnings.length === 0 && <span className="healthy-label"><Activity size={14} /> All services operating normally</span>}
    </div>
    <div className="insights-grid">
      {groups.map(([title, key, icon]) => <InsightGroup key={key} title={title} items={findings?.[key] ?? []} icon={icon} />)}
      <section className="insight-group">
        <div className="insight-group-title"><ShieldAlert size={15} /><h3>Data quality warnings</h3><span>{warnings.length}</span></div>
        {warnings.length === 0 ? <p className="insight-empty">No data quality warnings in this range.</p> : <ul className="warning-list">
          {warnings.map((warning, index) => <li key={`${warning.message}-${index}`}><span className={`severity ${warning.severity}`}>{warning.severity}</span>{warning.message}</li>)}
        </ul>}
      </section>
    </div>
  </section>;
}
