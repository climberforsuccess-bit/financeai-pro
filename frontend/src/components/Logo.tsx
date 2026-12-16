// Logo FiAI: barras crecientes con línea de tendencia (como el original de Orledis)
export default function Logo({ size = 40 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" role="img" aria-label="FinanceAI Pro" style={{ flexShrink: 0 }}>
      <rect x="2" y="2" width="60" height="60" rx="14" fill="#0d2242" stroke="rgba(103,232,249,0.45)" />
      <rect x="13" y="36" width="8" height="15" rx="2" fill="#0ea5c6" />
      <rect x="25" y="28" width="8" height="23" rx="2" fill="#22d3ee" />
      <rect x="37" y="19" width="8" height="32" rx="2" fill="#67e8f9" />
      <polyline points="14,34 28,25 40,16 51,11" fill="none" stroke="#f97316" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="51" cy="11" r="3.5" fill="#f97316" />
    </svg>
  )
}
