import React, { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { createPortal } from "react-dom";
import {
  Settings as SettingsIcon,
  MoreVertical,
  Menu,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  ChevronUp,
  ChevronDown,
  X,
  RotateCcw,
} from "lucide-react";
import { Tooltip } from "./Tooltip";
import { toast } from "../components/ui";

export interface TableColumn<T> {
  id?: string;
  key?: string;
  header: React.ReactNode;
  accessorKey?: keyof T;
  render?: (row: T, index: number) => React.ReactNode;
  align?: "left" | "center" | "right";
  width?: string | number;
  minWidth?: string | number;
  maxWidth?: string | number;
  defaultVisible?: boolean;
  /** RCM addition: header becomes a sort toggle (needs `onSortChange` on the table). */
  sortable?: boolean;
}

export interface TableRowAction<T> {
  label: string;
  icon?: React.ReactNode;
  onClick: (row: T) => void;
  isDanger?: boolean;
  disabled?: boolean | ((row: T) => boolean);
  hidden?: boolean | ((row: T) => boolean);
  /** RCM addition: shown as a tooltip (title) when the action is disabled. */
  disabledReason?: string | ((row: T) => string | undefined);
  /** RCM addition: nested items, rendered as an inline expandable submenu. */
  children?: TableRowSubAction[] | ((row: T) => TableRowSubAction[]);
}
export interface TableRowSubAction {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  hint?: string;
}

export interface TableBulkAction {
  label: string;
  icon?: React.ReactNode;
  onClick: (selectedIds: Set<any>) => void;
  variant?: "danger" | "default";
  isDanger?: boolean;
}

export interface TableComponentProps<T> {
  data: T[];
  columns: TableColumn<T>[];
  getRowId?: (row: T, index: number) => any;
  rowActions?: TableRowAction<T>[] | ((row: T) => TableRowAction<T>[]);
  enableSelection?: boolean;
  selectedIds?: Set<any>;
  onSelectionChange?: (selectedIds: Set<any>) => void;
  bulkActions?: TableBulkAction[];
  enableColumnCustomization?: boolean;
  defaultRowsPerPage?: number;
  pageSizeOptions?: number[];
  emptyMessage?: string;
  isLoading?: boolean;
  className?: string;
  pagination?: boolean;
  onRowClick?: (row: T) => void;
  tableId?: string;
  renderFooter?: (orderedVisibleColumns: TableColumn<T>[]) => React.ReactNode;
  actionIcon?: "dots" | "menu";
  /** RCM addition: extra classes per row (e.g. highlight the row whose drawer is open). */
  rowClassName?: (row: T) => string;
  /** RCM addition: current sort (column id + direction); with `onSortChange` sortable headers toggle it. */
  sort?: { id: string; dir: "asc" | "desc" } | null;
  onSortChange?: (columnId: string) => void;
  /** RCM addition: persist column order + visibility under this localStorage key. */
  columnStorageKey?: string;
}

export function TableComponent<T>({
  data,
  columns,
  getRowId = (row: any, idx: number) => row.id ?? row.key ?? idx,
  rowActions,
  enableSelection = true,
  selectedIds: controlledSelectedIds,
  onSelectionChange,
  bulkActions,
  enableColumnCustomization = true,
  defaultRowsPerPage = 20,
  pageSizeOptions = [20, 50, 100],
  emptyMessage = "No records found.",
  isLoading = false,
  className = "",
  pagination = true,
  onRowClick,
  renderFooter,
  actionIcon = "menu",
  rowClassName,
  sort,
  onSortChange,
  columnStorageKey,
}: TableComponentProps<T>) {
  const getColId = (c: TableColumn<T>): string => c.id || c.key || (typeof c.header === "string" ? c.header : "col");

  // Column customization state
  const defaultColumnOrder = useMemo(() => columns.map(getColId), [columns]);
  const loadSaved = (): { order?: string[]; visible?: Record<string, boolean> } => {
    if (!columnStorageKey || typeof localStorage === "undefined") return {};
    try {
      return JSON.parse(localStorage.getItem(columnStorageKey) || "{}") || {};
    } catch {
      return {};
    }
  };
  const [columnOrder, setColumnOrder] = useState<string[]>(() => {
    const ids = columns.map(getColId);
    const saved = loadSaved().order;
    if (!saved) return ids;
    const known = saved.filter((id) => ids.includes(id));
    return [...known, ...ids.filter((id) => !known.includes(id))];
  });
  const [visibleColumns, setVisibleColumns] = useState<Record<string, boolean>>(() => {
    const saved = loadSaved().visible || {};
    const init: Record<string, boolean> = {};
    columns.forEach((col) => {
      const id = getColId(col);
      init[id] = saved[id] !== undefined ? saved[id] : col.defaultVisible !== false;
    });
    return init;
  });

  // Persist (RCM addition)
  useEffect(() => {
    if (!columnStorageKey) return;
    try {
      localStorage.setItem(columnStorageKey, JSON.stringify({ order: columnOrder, visible: visibleColumns }));
    } catch {
      /* ignore */
    }
  }, [columnStorageKey, columnOrder, visibleColumns]);

  // Sync if columns array changes (keeps the user's order and visibility)
  useEffect(() => {
    setColumnOrder((prev) => {
      const ids = columns.map(getColId);
      const known = prev.filter((id) => ids.includes(id));
      return [...known, ...ids.filter((id) => !known.includes(id))];
    });
    setVisibleColumns((prev) => {
      const next = { ...prev };
      columns.forEach((c) => {
        const cid = getColId(c);
        if (next[cid] === undefined) next[cid] = c.defaultVisible !== false;
      });
      return next;
    });
  }, [columns]);

  const [subOpen, setSubOpen] = useState<number | null>(null);
  const [showColumnMenu, setShowColumnMenu] = useState(false);
  const [openActionRowId, setOpenActionRowId] = useState<string | number | null>(null);
  const [actionMenuState, setActionMenuState] = useState<{
    rowId: string | number;
    row: T;
    actions: TableRowAction<T>[];
    top: number;
    left: number;
  } | null>(null);

  // Pagination state
  const [currentPage, setCurrentPage] = useState(1);
  const [rowsPerPage, setRowsPerPage] = useState(defaultRowsPerPage);

  // Uncontrolled selection fallback
  const [internalSelectedIds, setInternalSelectedIds] = useState<Set<string | number>>(new Set());
  const selectedIds = controlledSelectedIds !== undefined ? controlledSelectedIds : internalSelectedIds;

  const handleSelectionUpdate = (newSet: Set<string | number>) => {
    if (onSelectionChange) {
      onSelectionChange(newSet);
    } else {
      setInternalSelectedIds(newSet);
    }
  };

  // Close menus on click outside, scroll, resize & Escape
  useEffect(() => {
    const handleClickOutside = () => {
      setShowColumnMenu(false);
      setOpenActionRowId(null);
      setActionMenuState(null);
    };
    const handleCloseOnScroll = () => {
      setActionMenuState(null);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setShowColumnMenu(false);
        setOpenActionRowId(null);
        setActionMenuState(null);
      }
    };
    window.addEventListener("click", handleClickOutside);
    window.addEventListener("scroll", handleCloseOnScroll, true);
    window.addEventListener("resize", handleCloseOnScroll);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("click", handleClickOutside);
      window.removeEventListener("scroll", handleCloseOnScroll, true);
      window.removeEventListener("resize", handleCloseOnScroll);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  // Compute Pagination
  const totalItems = data.length;
  const totalPages = pagination ? Math.max(1, Math.ceil(totalItems / rowsPerPage)) : 1;
  const safeCurrentPage = Math.min(currentPage, totalPages);
  const startIndex = pagination ? (safeCurrentPage - 1) * rowsPerPage : 0;
  const endIndex = pagination ? Math.min(startIndex + rowsPerPage, totalItems) : totalItems;
  const pageRows = useMemo(() => {
    return pagination ? data.slice(startIndex, endIndex) : data;
  }, [data, startIndex, endIndex, pagination]);

  // Page selection helpers
  const pageRowIds = useMemo(() => {
    return pageRows.map((row, idx) => getRowId(row, startIndex + idx));
  }, [pageRows, getRowId, startIndex]);

  const allPageSelected = pageRowIds.length > 0 && pageRowIds.every((id) => selectedIds.has(id));
  const somePageSelected = pageRowIds.some((id) => selectedIds.has(id)) && !allPageSelected;

  const handleToggleSelectAll = () => {
    const next = new Set(selectedIds);
    if (allPageSelected) {
      pageRowIds.forEach((id) => next.delete(id));
    } else {
      pageRowIds.forEach((id) => next.add(id));
    }
    handleSelectionUpdate(next);
  };

  const handleToggleRow = (id: string | number) => {
    const next = new Set(selectedIds);
    if (next.has(id)) {
      next.delete(id);
    } else {
      next.add(id);
    }
    handleSelectionUpdate(next);
  };

  // Column reorder helpers
  const moveColumn = (fromIndex: number, toIndex: number) => {
    if (toIndex < 0 || toIndex >= columnOrder.length) return;
    setColumnOrder((prev) => {
      const next = [...prev];
      const [moved] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, moved);
      return next;
    });
  };

  const columnMap = useMemo(() => {
    const map = new Map<string, TableColumn<T>>();
    columns.forEach((c) => map.set(getColId(c), c));
    return map;
  }, [columns]);

  const orderedVisibleColumns = useMemo(() => {
    return columnOrder
      .map((id) => columnMap.get(id))
      .filter((c): c is TableColumn<T> => Boolean(c && visibleColumns[getColId(c)] !== false));
  }, [columnOrder, columnMap, visibleColumns]);

  const hasLeadingControls = enableSelection || enableColumnCustomization || Boolean(rowActions);

  // Horizontal smooth chevron scroller state & refs
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const tableElRef = useRef<HTMLTableElement | null>(null);
  const scrollRafRef = useRef<number | null>(null);
  const hoverDirRef = useRef<-1 | 0 | 1>(0);
  const virtualScrollLeftRef = useRef<number>(0);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const updateScrollState = useCallback(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
    setCanScrollLeft(el.scrollLeft > 1);
    setCanScrollRight(maxScroll > 1 && el.scrollLeft < maxScroll - 1);
  }, []);

  const stopHoverScroll = useCallback(() => {
    hoverDirRef.current = 0;
    if (scrollRafRef.current !== null) {
      cancelAnimationFrame(scrollRafRef.current);
      scrollRafRef.current = null;
    }
  }, []);

  const startHoverScroll = useCallback(
    (dir: -1 | 1) => {
      const el = scrollContainerRef.current;
      if (!el) return;
      stopHoverScroll();
      hoverDirRef.current = dir;
      virtualScrollLeftRef.current = el.scrollLeft;

      const startTime = performance.now();
      let lastTime = startTime;

      const step = (now: number) => {
        const container = scrollContainerRef.current;
        if (!container || hoverDirRef.current !== dir) {
          scrollRafRef.current = null;
          return;
        }
        const dt = Math.min((now - lastTime) / 1000, 0.05);
        lastTime = now;

        // Gentle ease-in over 180ms from 140px/s to 340px/s for silky continuous sliding
        const ramp = Math.min(1, (now - startTime) / 180);
        const speed = 140 + 200 * (ramp * (2 - ramp));
        const maxScroll = Math.max(0, container.scrollWidth - container.clientWidth);
        const nextPos = Math.max(0, Math.min(maxScroll, virtualScrollLeftRef.current + dir * speed * dt));

        virtualScrollLeftRef.current = nextPos;
        container.scrollLeft = nextPos;
        updateScrollState();

        const atBoundary = (dir === -1 && nextPos <= 0.5) || (dir === 1 && nextPos >= maxScroll - 0.5);
        if (atBoundary) {
          stopHoverScroll();
          return;
        }
        scrollRafRef.current = requestAnimationFrame(step);
      };

      scrollRafRef.current = requestAnimationFrame(step);
    },
    [stopHoverScroll, updateScrollState]
  );

  const smoothStepScroll = useCallback(
    (dir: -1 | 1) => {
      const el = scrollContainerRef.current;
      if (!el || hoverDirRef.current !== 0) return;
      const startLeft = el.scrollLeft;
      const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
      const targetLeft = Math.max(0, Math.min(maxScroll, startLeft + dir * 240));
      const distance = targetLeft - startLeft;
      if (Math.abs(distance) < 1) return;

      const duration = 240;
      const startTime = performance.now();

      const animateStep = (now: number) => {
        const container = scrollContainerRef.current;
        if (!container || hoverDirRef.current !== 0) return;
        const t = Math.min(1, (now - startTime) / duration);
        const eased = 1 - Math.pow(1 - t, 3);
        container.scrollLeft = startLeft + distance * eased;
        updateScrollState();
        if (t < 1) {
          scrollRafRef.current = requestAnimationFrame(animateStep);
        } else {
          scrollRafRef.current = null;
        }
      };

      if (scrollRafRef.current !== null) cancelAnimationFrame(scrollRafRef.current);
      scrollRafRef.current = requestAnimationFrame(animateStep);
    },
    [updateScrollState]
  );

  useEffect(() => {
    updateScrollState();
    const container = scrollContainerRef.current;
    const tableEl = tableElRef.current;
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(updateScrollState) : null;
    if (ro) {
      if (container) ro.observe(container);
      if (tableEl) ro.observe(tableEl);
    }
    window.addEventListener("resize", updateScrollState);
    return () => {
      ro?.disconnect();
      window.removeEventListener("resize", updateScrollState);
    };
  }, [updateScrollState, orderedVisibleColumns, pageRows, isLoading]);

  useEffect(() => stopHoverScroll, [stopHoverScroll]);

  const getColumnAlign = (col: TableColumn<T>): "left" | "center" | "right" => {
    if (col.align) return col.align;
    const headerLower = (typeof col.header === "string" ? col.header : String(col.id || "")).toLowerCase();
    const keyLower = String(col.id || col.key || col.accessorKey || "").toLowerCase();
    if (
      headerLower === "status" ||
      keyLower === "status"
    ) {
      return "center";
    }
    if (
      headerLower.includes("amount") ||
      headerLower.includes("price") ||
      headerLower.includes("total") ||
      headerLower.includes("balance") ||
      headerLower.includes("cost") ||
      headerLower.includes("fee") ||
      headerLower.includes("rate") ||
      keyLower.includes("amount") ||
      keyLower.includes("price") ||
      keyLower.includes("total") ||
      keyLower.includes("balance")
    ) {
      return "right";
    }
    return "left";
  };

  return (
    <div className={`bg-white border border-gray-200 shadow-2xs overflow-hidden rounded-none ${className}`}>
      {/* ── Selection Action Banner ── */}
      {enableSelection && selectedIds.size > 0 && (
        <div className="bg-[#E8F0FE] border-b border-[#D2E3FC] px-4 py-2 flex items-center justify-between rounded-none">
          <div className="flex items-center gap-3">
            <span className="text-xs font-semibold text-[#1967D2]" style={{ fontFamily: "Outfit, sans-serif" }}>
              {selectedIds.size} {selectedIds.size === 1 ? "row" : "rows"} selected
            </span>
            <button
              type="button"
              onClick={() => handleSelectionUpdate(new Set())}
              className="text-xs text-gray-600 hover:text-gray-900 underline cursor-pointer"
            >
              Clear selection
            </button>
          </div>
          {bulkActions && bulkActions.length > 0 && (
            <div className="flex items-center gap-2">
              {bulkActions.map((action, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => action.onClick(selectedIds)}
                  className={`px-2.5 py-1 text-xs rounded-none flex items-center gap-1.5 cursor-pointer font-medium transition-colors ${action.isDanger || action.variant === "danger"
                      ? "bg-red-600 hover:bg-red-700 text-white"
                      : "bg-[#181e25] hover:bg-[#2c3e50] text-white"
                    }`}
                >
                  {action.icon && (
                                        <span className="shrink-0 flex items-center justify-center text-gray-500">
                                          {action.icon}
                                        </span>
                                      )}
                  <span className="text-left whitespace-nowrap truncate flex-1 block font-medium">{action.label}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ── Table Element ── */}
      <div className="relative">
        {(
          [
            {
              dir: -1 as const,
              visible: canScrollLeft,
              label: "Scroll table left",
              edgeClass: "left-0 rounded-r-full border-r border-l-0 shadow-[2px_0_8px_rgba(15,23,42,0.06)] hover:shadow-[2px_0_10px_rgba(15,23,42,0.1)]",
              iconClass: "-ml-0.5",
              Icon: ChevronLeft,
            },
            {
              dir: 1 as const,
              visible: canScrollRight,
              label: "Scroll table right",
              edgeClass: "right-0 rounded-l-full border-l border-r-0 shadow-[-2px_0_8px_rgba(15,23,42,0.06)] hover:shadow-[-2px_0_10px_rgba(15,23,42,0.1)]",
              iconClass: "-mr-0.5",
              Icon: ChevronRight,
            },
          ]
        ).map(({ dir, visible, label, edgeClass, iconClass, Icon }) => (
          <button
            key={dir}
            type="button"
            aria-label={label}
            onMouseEnter={() => startHoverScroll(dir)}
            onMouseLeave={stopHoverScroll}
            onClick={() => smoothStepScroll(dir)}
            className={`absolute top-1/2 -translate-y-1/2 z-20 w-[18px] h-9 border-y border-slate-300/60 bg-white/45 backdrop-blur-[2px] text-slate-600/75 flex items-center justify-center transition-all duration-150 cursor-pointer hover:bg-white/80 hover:border-slate-300/90 hover:text-slate-800 ${edgeClass} ${
              visible ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none"
            }`}
          >
            <Icon className={`w-3.5 h-3.5 ${iconClass}`} strokeWidth={2.25} />
          </button>
        ))}

        <div
          ref={scrollContainerRef}
          onScroll={updateScrollState}
          className="overflow-x-auto scrollbar-hide"
        >
          <table ref={tableElRef} className="w-full caption-bottom text-xs border-collapse">
          {/* ── Header ── */}
          <thead className="bg-gradient-to-r from-[#181e25] to-[#2c3e50] text-white select-none rounded-none border-b border-border/80">
            <tr>
              {/* Column 1: Checkbox (Select All) */}
              {enableSelection && (
                <th className="pl-5 sm:pl-6 pr-3.5 py-1.5 w-10 text-center rounded-none align-middle">
                  <div className="flex items-center justify-center">
                    <input
                      type="checkbox"
                      checked={allPageSelected}
                      ref={(el) => {
                        if (el) el.indeterminate = somePageSelected;
                      }}
                      onChange={handleToggleSelectAll}
                      className="w-3.5 h-3.5 cursor-pointer rounded-none border-[1.5px] border-[#E5E7EB] checked:bg-[#4F8EF7] checked:border-[#4F8EF7]"
                      aria-label="Select all on this page"
                    />
                  </div>
                </th>
              )}

              {/* Column 2: Gear Icon (Column Manager Dropdown) */}
              {(enableColumnCustomization || rowActions) && (
                <th className="px-2 py-1.5 text-center relative w-9 rounded-none align-middle">
                  <div className="relative inline-flex items-center justify-center">
                    {enableColumnCustomization ? (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setShowColumnMenu((v) => !v);
                        }}
                        className="p-1 hover:bg-white/10 rounded-none transition-colors text-[#E5E7EB] hover:text-white cursor-pointer"
                        title="Customize Columns (Add / Remove / Reorder)"
                        aria-label="Customize Columns"
                      >
                        <SettingsIcon className="w-3.5 h-3.5" />
                      </button>
                    ) : (
                      <span className="w-4 h-4 inline-block" />
                    )}

                    {/* Column Customization Popover */}
                    {showColumnMenu && (
                      <div
                        className="absolute left-0 top-full mt-2 w-64 bg-white text-gray-800 border border-gray-200 rounded-none shadow-2xl p-3 z-50 text-left normal-case tracking-normal"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="flex items-center justify-between pb-2 mb-2 border-b border-gray-100">
                          <div>
                            <h4 className="text-xs font-bold text-gray-900">Customize Columns</h4>
                            <p className="text-[10px] text-gray-500">Toggle visibility and reorder</p>
                          </div>
                          <button
                            type="button"
                            onClick={() => setShowColumnMenu(false)}
                            className="text-gray-400 hover:text-gray-600 p-0.5 rounded-none cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <div className="space-y-1 max-h-60 overflow-y-auto">
                          {columnOrder.map((colId, idx) => {
                            const col = columnMap.get(colId);
                            if (!col) return null;
                            const isVisible = visibleColumns[colId] !== false;
                            return (
                              <div
                                key={colId}
                                className="flex items-center justify-between px-2 py-1.5 hover:bg-gray-50 text-xs gap-2 rounded-none"
                              >
                                <label className="flex items-center gap-2 cursor-pointer flex-1 min-w-0 select-none">
                                  <input
                                    type="checkbox"
                                    checked={isVisible}
                                    onChange={(e) => {
                                      const currentlyVisibleCount = Object.values(visibleColumns).filter(Boolean).length;
                                      if (!e.target.checked && currentlyVisibleCount <= 1) {
                                        toast("At least one column must be visible", "error");
                                        return;
                                      }
                                      setVisibleColumns((p) => ({ ...p, [colId]: e.target.checked }));
                                    }}
                                    className="w-3.5 h-3.5 rounded-none border-gray-300 text-primary cursor-pointer"
                                  />
                                  <span className="truncate font-medium text-gray-700">
                                    {col.header}
                                  </span>
                                </label>

                                {/* Move Up / Down Buttons */}
                                <div className="flex items-center gap-0.5 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => moveColumn(idx, idx - 1)}
                                    disabled={idx === 0}
                                    className="p-1 text-gray-400 hover:text-gray-800 hover:bg-gray-200 rounded-none disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                                    title="Move up"
                                  >
                                    <ChevronUp className="w-3 h-3" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => moveColumn(idx, idx + 1)}
                                    disabled={idx === columnOrder.length - 1}
                                    className="p-1 text-gray-400 hover:text-gray-800 hover:bg-gray-200 rounded-none disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                                    title="Move down"
                                  >
                                    <ChevronDown className="w-3 h-3" />
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>

                        <div className="pt-2 mt-2 border-t border-gray-100 flex items-center justify-between">
                          <button
                            type="button"
                            onClick={() => {
                              setColumnOrder(defaultColumnOrder);
                              const resetVis: Record<string, boolean> = {};
                              columns.forEach((c) => {
                                resetVis[getColId(c)] = c.defaultVisible !== false;
                              });
                              setVisibleColumns(resetVis);
                            }}
                            className="text-[11px] text-gray-500 hover:text-gray-800 flex items-center gap-1 underline cursor-pointer"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Reset</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setShowColumnMenu(false)}
                            className="px-2.5 py-1 bg-gray-900 hover:bg-gray-800 text-white text-[11px] font-semibold rounded-none cursor-pointer"
                          >
                            Done
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </th>
              )}

              {/* Data Column Headers */}
              {orderedVisibleColumns.map((col, idx) => {
                const align = getColumnAlign(col);
                const alignClass =
                  align === "center"
                    ? "text-center"
                    : align === "right"
                    ? "text-right"
                    : "text-left";
                const justifyClass =
                  align === "center"
                    ? "justify-center"
                    : align === "right"
                    ? "justify-end"
                    : "justify-start";
                const isLast = idx === orderedVisibleColumns.length - 1;

                return (
                  <th
                    key={getColId(col)}
                    className={`px-3.5 py-2 text-xs font-semibold uppercase tracking-wider text-white whitespace-nowrap rounded-none ${alignClass} ${isLast ? "pr-5 sm:pr-6" : ""}`}
                    style={{
                      fontFamily: "Outfit, sans-serif",
                      width: col.width,
                      minWidth: col.minWidth,
                      maxWidth: col.maxWidth,
                    }}
                  >
                    {col.sortable && onSortChange ? (
                      <button
                        type="button"
                        onClick={() => onSortChange(getColId(col))}
                        className={`w-full flex items-center gap-1 uppercase tracking-wider cursor-pointer hover:text-white/80 ${justifyClass}`}
                        title="Click to sort"
                        aria-label={`Sort by ${typeof col.header === "string" ? col.header : getColId(col)}`}
                      >
                        {col.header}
                        {sort?.id === getColId(col) &&
                          (sort.dir === "asc" ? <ChevronUp className="w-3 h-3 shrink-0" /> : <ChevronDown className="w-3 h-3 shrink-0" />)}
                      </button>
                    ) : (
                      <div className={`w-full flex items-center ${justifyClass}`}>
                        {col.header}
                      </div>
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>

          {/* ── Body ── */}
          <tbody className="divide-y divide-gray-100 bg-white">
            {isLoading ? (
              <tr>
                <td
                  colSpan={(enableSelection ? 1 : 0) + (enableColumnCustomization || rowActions ? 1 : 0) + orderedVisibleColumns.length}
                  className="py-14 text-center text-xs text-gray-400"
                >
                  <div className="flex items-center justify-center gap-2">
                    <div className="w-4 h-4 border-2 border-gray-400 border-t-transparent rounded-full animate-spin" />
                    <span>Loading...</span>
                  </div>
                </td>
              </tr>
            ) : pageRows.length === 0 ? (
              <tr>
                <td
                  colSpan={(enableSelection ? 1 : 0) + (enableColumnCustomization || rowActions ? 1 : 0) + orderedVisibleColumns.length}
                  className="py-12 text-center text-xs text-gray-500"
                >
                  {emptyMessage}
                </td>
              </tr>
            ) : (
              pageRows.map((row, rowIdx) => {
                const globalIdx = startIndex + rowIdx;
                const rowId = getRowId(row, globalIdx);
                const isSelected = selectedIds.has(rowId);

                // Compute row actions
                const activeActions = typeof rowActions === "function" ? rowActions(row) : rowActions;
                const visibleActions = (activeActions || []).filter((act) => {
                  if (typeof act.hidden === "function") return !act.hidden(row);
                  return !act.hidden;
                });

                return (
                  <tr
                    key={String(rowId)}
                    onClick={() => onRowClick && onRowClick(row)}
                    className={`border-b border-border/60 transition-colors h-[32px] rounded-none ${onRowClick ? "cursor-pointer" : ""
                      } ${isSelected ? "bg-[#E8F0FE]" : "hover:bg-[#F1F5F9]"} ${rowClassName ? rowClassName(row) : ""}`}
                  >
                    {/* Column 1: Row Checkbox */}
                    {enableSelection && (
                      <td
                        className="pl-5 sm:pl-6 pr-3.5 py-1 w-10 text-center rounded-none align-middle"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="flex items-center justify-center">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => handleToggleRow(rowId)}
                            className="w-3.5 h-3.5 cursor-pointer rounded-none border-[1.5px] border-[#E5E7EB] checked:bg-[#4F8EF7] checked:border-[#4F8EF7]"
                          />
                        </div>
                      </td>
                    )}

                    {/* Column 2: 3-Dots Hamburger Actions Menu */}
                    {(enableColumnCustomization || rowActions) && (
                      <td
                        className="px-2 py-1 text-center relative w-9 rounded-none align-middle"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {visibleActions.length > 0 ? (
                          <div className="relative inline-flex items-center justify-center">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                if (actionMenuState && actionMenuState.rowId === rowId) {
                                  setActionMenuState(null);
                                  setOpenActionRowId(null);
                                } else {
                                  const rect = e.currentTarget.getBoundingClientRect();
                                  const estHeight = visibleActions.length * 36 + 16;
                                  let top = rect.bottom + 4;
                                  // Auto-flip upward if not enough space below the row
                                  if (top + estHeight > window.innerHeight - 10) {
                                    top = Math.max(10, rect.top - estHeight - 4);
                                  }
                                  setSubOpen(null);
                                  setActionMenuState({
                                    rowId,
                                    row,
                                    actions: visibleActions,
                                    top: Math.max(10, top),
                                    left: Math.max(10, Math.min(rect.right + 6, window.innerWidth - 220)),
                                  });
                                  setOpenActionRowId(rowId);
                                }
                              }}
                              className={`p-1 hover:bg-gray-200/80 rounded transition-colors cursor-pointer ${
                                actionMenuState?.rowId === rowId ? "bg-gray-200/80 text-gray-700" : "text-gray-400 hover:text-gray-700"
                              }`}
                              title="Actions"
                              aria-label="Actions"
                            >
                              {actionIcon === "dots" ? (
                                <MoreVertical className="w-3.5 h-3.5" />
                              ) : (
                                <Menu className="w-3.5 h-3.5 text-gray-500 hover:text-gray-800" />
                              )}
                            </button>
                          </div>
                        ) : (
                          <span className="w-4 h-4 inline-block" />
                        )}
                      </td>
                    )}

                    {/* Data Cells */}
                    {orderedVisibleColumns.map((col, idx) => {
                      const align = getColumnAlign(col);
                      const alignClass =
                        align === "center"
                          ? "text-center"
                          : align === "right"
                          ? "text-right"
                          : "text-left";
                      const justifyClass =
                        align === "center"
                          ? "justify-center"
                          : align === "right"
                          ? "justify-end"
                          : "justify-start";
                      const isLast = idx === orderedVisibleColumns.length - 1;

                      let content: React.ReactNode;
                      if (col.render) {
                        content = col.render(row, globalIdx);
                      } else if (col.accessorKey) {
                        content = String((row as any)[col.accessorKey] ?? "");
                      } else {
                        content = null;
                      }

                      return (
                        <td
                          key={getColId(col)}
                          className={`px-3.5 py-1 text-xs text-gray-800 whitespace-nowrap rounded-none align-middle ${alignClass} ${isLast ? "pr-5 sm:pr-6" : ""}`}
                          style={{
                            width: col.width,
                            minWidth: col.minWidth,
                            maxWidth: col.maxWidth,
                          }}
                        >
                          <div className={`w-full flex items-center ${justifyClass}`}>
                            {content}
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                );
              })
            )}
          </tbody>
          {renderFooter && (
            <tfoot className="bg-slate-100 font-bold border-t-2 border-slate-300 text-slate-800 text-[11px] sticky bottom-0 z-10 shadow-xs">
              {renderFooter(orderedVisibleColumns)}
            </tfoot>
          )}
        </table>
        </div>
      </div>

      {/* ── Bottom Pagination Toolbar ── */}
      {pagination && (
        <div className="border-t border-border px-4 py-2.5 bg-white rounded-none">
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-2">
                <span className="text-xs text-gray-500" style={{ fontFamily: "Outfit, sans-serif" }}>
                  Rows per page:
                </span>
                <select
                  value={rowsPerPage}
                  onChange={(e) => {
                    const newSize = Number(e.target.value);
                    setRowsPerPage(newSize);
                    setCurrentPage(1);
                  }}
                  className="px-2 py-1 bg-input-background border border-input rounded-none text-xs outline-none cursor-pointer"
                >
                  {pageSizeOptions.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>
              <span className="text-xs text-gray-500" style={{ fontFamily: "Outfit, sans-serif" }}>
                Showing {totalItems === 0 ? 0 : startIndex + 1}–{endIndex} of {totalItems.toLocaleString()}
              </span>
            </div>

            <div className="flex items-center gap-1">
              <Tooltip text="First Page">
                <button
                  type="button"
                  onClick={() => setCurrentPage(1)}
                  disabled={safeCurrentPage === 1}
                  className="p-1.5 hover:bg-muted rounded-none transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                >
                  <ChevronsLeft className="w-3.5 h-3.5" />
                </button>
              </Tooltip>
              <Tooltip text="Previous Page">
                <button
                  type="button"
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  disabled={safeCurrentPage === 1}
                  className="p-1.5 hover:bg-muted rounded-none transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
              </Tooltip>
              <span className="text-xs px-2 text-gray-600" style={{ fontFamily: "Outfit, sans-serif" }}>
                Page {safeCurrentPage} of {totalPages}
              </span>
              <Tooltip text="Next Page">
                <button
                  type="button"
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  disabled={safeCurrentPage === totalPages}
                  className="p-1.5 hover:bg-muted rounded-none transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </Tooltip>
              <Tooltip text="Last Page">
                <button
                  type="button"
                  onClick={() => setCurrentPage(totalPages)}
                  disabled={safeCurrentPage === totalPages}
                  className="p-1.5 hover:bg-muted rounded-none transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                >
                  <ChevronsRight className="w-3.5 h-3.5" />
                </button>
              </Tooltip>
            </div>
          </div>
        </div>
      )}
          {/* ── Page-Relative Action Popup (Portaled to document.body, above drawers (1000) but below notification popup (99999)) ── */}
      {actionMenuState && typeof document !== "undefined" && createPortal(
        <div
          className="fixed bg-white rounded-xl shadow-2xl border border-gray-200/90 py-1.5 z-[1050] min-w-[190px] w-max max-w-xs text-left animate-in fade-in zoom-in-95 duration-100"
          style={{
            fontFamily: "Outfit, sans-serif",
            top: `${actionMenuState.top}px`,
            left: `${actionMenuState.left}px`,
            zIndex: 1050,
          }}
          onClick={(e) => e.stopPropagation()}
        >
          {actionMenuState.actions.map((action, actIdx) => {
            const isDisabled =
              typeof action.disabled === "function"
                ? action.disabled(actionMenuState.row)
                : action.disabled;
            const reason = typeof action.disabledReason === "function" ? action.disabledReason(actionMenuState.row) : action.disabledReason;
            const subs = typeof action.children === "function" ? action.children(actionMenuState.row) : action.children;
            if (subs && !isDisabled) {
              const open = subOpen === actIdx;
              return (
                <div key={actIdx}>
                  <button
                    type="button"
                    onClick={() => setSubOpen(open ? null : actIdx)}
                    className="w-full flex items-center justify-start text-left gap-2.5 px-3 py-2 text-xs transition-colors cursor-pointer text-gray-700 hover:bg-gray-100 font-medium"
                  >
                    {action.icon && <span className="shrink-0 flex items-center justify-center text-gray-500">{action.icon}</span>}
                    <span className="text-left whitespace-nowrap truncate flex-1 block font-medium">{action.label}</span>
                    <ChevronRight className={`w-3 h-3 text-gray-400 transition-transform ${open ? "rotate-90" : ""}`} />
                  </button>
                  {open && (
                    <div className="max-h-56 overflow-y-auto border-y border-gray-100 bg-gray-50/70 py-1">
                      {subs.map((sub, si) => (
                        <button
                          key={si}
                          type="button"
                          disabled={sub.disabled}
                          title={sub.hint}
                          onClick={() => {
                            setActionMenuState(null);
                            setOpenActionRowId(null);
                            sub.onClick();
                          }}
                          className={`w-full text-left pl-9 pr-3 py-1.5 text-xs transition-colors ${sub.disabled ? "opacity-40 cursor-not-allowed text-gray-400" : "text-gray-700 hover:bg-gray-100 cursor-pointer"}`}
                        >
                          {sub.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            }
            return (
              <button
                key={actIdx}
                type="button"
                disabled={isDisabled}
                title={isDisabled ? reason : undefined}
                onClick={() => {
                  const r = actionMenuState.row;
                  setActionMenuState(null);
                  setOpenActionRowId(null);
                  action.onClick(r);
                }}
                className={`w-full flex items-center justify-start text-left gap-2.5 px-3 py-2 text-xs transition-colors cursor-pointer ${
                  isDisabled
                    ? "opacity-40 cursor-not-allowed text-gray-400"
                    : action.isDanger
                    ? "text-red-600 hover:bg-red-50 font-medium"
                    : "text-gray-700 hover:bg-gray-100 font-medium"
                }`}
              >
                {action.icon && (
                  <span className="shrink-0 flex items-center justify-center text-gray-500">
                    {action.icon}
                  </span>
                )}
                <span className="text-left whitespace-nowrap truncate flex-1 block font-medium">
                  {action.label}
                </span>
              </button>
            );
          })}
        </div>,
        document.body
      )}
</div>
  );
}

export default TableComponent;
