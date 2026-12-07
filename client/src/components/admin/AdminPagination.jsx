// src/components/admin/AdminPagination.jsx
import { ChevronLeft, ChevronRight } from 'lucide-react';

function AdminPagination({ pagination, onPageChange }) {
  if (!pagination || pagination.total === 0) return null;
  const { page, limit, total, totalPages } = pagination;
  const start = (page - 1) * limit + 1;
  const end = Math.min(total, page * limit);

  return (
    <div className="admin-pagination">
      <span className="admin-pagination-info">
        Showing <strong>{start}–{end}</strong> of <strong>{total}</strong> records
      </span>

      <div className="admin-pagination-controls">
        <button
          type="button"
          className="admin-icon-btn"
          onClick={() => onPageChange(page - 1)}
          disabled={page <= 1}
        >
          <ChevronLeft size={14} />
          <span>Previous</span>
        </button>

        <span className="admin-pagination-info" style={{ padding: '0 6px' }}>
          Page {page} of {totalPages}
        </span>

        <button
          type="button"
          className="admin-icon-btn"
          onClick={() => onPageChange(page + 1)}
          disabled={page >= totalPages}
        >
          <span>Next</span>
          <ChevronRight size={14} />
        </button>
      </div>
    </div>
  );
}

export default AdminPagination;
