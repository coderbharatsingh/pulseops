import Skeleton from "react-loading-skeleton";

export function DashboardSkeleton() {
  return <div className="dashboard-skeleton" aria-label="Loading dashboard" role="status">
    <div className="metrics-grid">
      {[0, 1, 2].map((item) => <div className="skeleton-card" key={item}>
        <Skeleton width={112} height={12} />
        <Skeleton width={178} height={29} />
        <Skeleton width="76%" height={11} />
      </div>)}
    </div>
    <div className="skeleton-section">
      <Skeleton width={178} height={18} />
      <div className="skeleton-insights">{[0, 1, 2, 3].map((item) => <div className="skeleton-insight-row" key={item}><Skeleton circle width={22} height={22} /><Skeleton width="80%" height={14} count={2} /></div>)}</div>
    </div>
    <div className="skeleton-charts">{[0, 1, 2, 3].map((item) => <div className="skeleton-chart" key={item}><Skeleton width={150} height={16} /><Skeleton height={205} /></div>)}</div>
    <div className="skeleton-section"><Skeleton width="100%" height={28} count={5} /></div>
    <div className="skeleton-quality"><Skeleton width={135} height={20} /><Skeleton width="90%" height={14} count={2} /></div>
  </div>;
}
