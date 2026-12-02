import { aggregateByServiceAnalytics } from "../lib/analytics.js";

const number = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const currency = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 });

export function ServiceUsageTable({ records, isFetching }) {
  const rows = aggregateByServiceAnalytics(records);
  return (
    <section className="data-panel" aria-labelledby="usage-heading">
      <div className="section-heading">
        <div><p className="eyebrow">SERVICE BREAKDOWN</p><h2 id="usage-heading">Usage by service</h2></div>
        {isFetching && <span className="updating" role="status">Updating…</span>}
      </div>
      {rows.length === 0 ? <p className="empty-state">No usage records match this service.</p> : <div className="table-scroll">
        <table>
          <thead><tr><th scope="col">Service</th><th scope="col">Requests</th><th scope="col">Errors</th><th scope="col">Error rate</th><th scope="col">Cost (USD)</th><th scope="col">Days reported</th></tr></thead>
          <tbody>{rows.map((row) => <tr key={row.service}>
            <th scope="row"><span className="service-dot" />{row.service}</th>
            <td>{number.format(row.requests)}</td><td>{number.format(row.errors)}</td>
            <td><span className="rate-pill">{row.errorRate.toFixed(2)}%</span></td>
            <td>{currency.format(row.cost)}</td><td>{row.daysReported}</td>
          </tr>)}</tbody>
        </table>
      </div>}
      <div className="table-footnote">Totals cover the complete dataset window shown above.</div>
    </section>
  );
}
