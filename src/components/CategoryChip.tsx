import type { CategoryDef } from '../types';

export function CategoryChip({ category, name }: { category?: CategoryDef; name?: string }) {
  const color = category?.color ?? '#94a3b8';
  const label = name ?? category?.name ?? '其他';
  return (
    <span className="cat-chip" style={{ background: `${color}1f` }}>
      <span className="cat-dot" style={{ background: color }} />
      {label}
    </span>
  );
}

export function StatusBadge({ status }: { status: 'unused' | 'reimbursed' }) {
  if (status === 'reimbursed') {
    return (
      <span className="badge badge-green">
        <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <polyline points="20 6 9 17 4 12" />
        </svg>
        已报销
      </span>
    );
  }
  return <span className="badge badge-slate">未报销</span>;
}
