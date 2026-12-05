"use client";

interface ArticlePaginationProps {
  total: number;
  page: number;
  pageSize: number;
  onPageChange: (page: number) => void;
}

export default function ArticlePagination({
  total,
  page,
  pageSize,
  onPageChange,
}: ArticlePaginationProps) {
  const pageCount = Math.ceil(total / pageSize);
  if (pageCount <= 1) return null;

  const firstItem = (page - 1) * pageSize + 1;
  const lastItem = Math.min(page * pageSize, total);

  return (
    <nav
      className="no-print flex items-center justify-between gap-3 py-4 font-sans text-xs"
      aria-label="Paginazione articoli"
    >
      <button
        type="button"
        onClick={() => onPageChange(page - 1)}
        disabled={page <= 1}
        className="border border-[var(--rule)] rounded px-3 py-1.5 disabled:opacity-40"
      >
        Precedenti
      </button>
      <span aria-live="polite">
        {firstItem}–{lastItem} di {total} · pagina {page} di {pageCount}
      </span>
      <button
        type="button"
        onClick={() => onPageChange(page + 1)}
        disabled={page >= pageCount}
        className="border border-[var(--rule)] rounded px-3 py-1.5 disabled:opacity-40"
      >
        Successivi
      </button>
    </nav>
  );
}
