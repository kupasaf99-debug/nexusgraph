export function Skeleton({ w = "100%", h = 12, className = "" }: { w?: number | string; h?: number; className?: string }) {
  return <span className={`skeleton ${className}`} style={{ width: w, height: h }} aria-hidden />;
}

export function SkeletonRows({ rows = 4 }: { rows?: number }) {
  return (
    <div className="skeleton-rows" aria-busy>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="skeleton-row">
          <Skeleton w={44} h={14} />
          <div style={{ flex: 1, display: "grid", gap: 6 }}>
            <Skeleton h={12} />
            <Skeleton w="70%" h={12} />
          </div>
        </div>
      ))}
    </div>
  );
}
