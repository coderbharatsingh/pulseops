import { TriangleAlert } from "lucide-react";

export function DataQualityPanel({ quality, warnings }) {
  return (
    <section className="quality-panel" aria-labelledby="quality-heading">
      <div className="quality-heading"><div className="quality-icon"><TriangleAlert size={17} /></div><div><h2 id="quality-heading">Data quality</h2><p>Source issues handled in these totals</p></div></div>
      <div className="quality-stats">
        <div><strong>{quality.invalidRecords}</strong><span>Invalid excluded</span></div>
        <div><strong>{quality.duplicatesRemoved}</strong><span>Duplicates removed</span></div>
        <div><strong>{quality.missingValues}</strong><span>Values missing</span></div>
      </div>
      {warnings.length > 0
        ? <ul className="quality-notes">{warnings.map((warning, index) => <li key={`${warning.message}-${index}`}>{warning.message}</li>)}</ul>
        : <p className="quality-empty">No data-quality warnings for this service.</p>}
    </section>
  );
}
