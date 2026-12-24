import React, { useState, useRef } from 'react';

/**
 * Lightweight zero-dependency virtualized list container for large datasets.
 */
export function VirtualList({
  items = [],
  rowHeight = 52,
  containerHeight = 420,
  overscan = 5,
  renderRow,
  className = ''
}) {
  const [scrollTop, setScrollTop] = useState(0);
  const containerRef = useRef(null);

  const totalHeight = items.length * rowHeight;
  const startIdx = Math.max(0, Math.floor(scrollTop / rowHeight) - overscan);
  const visibleCount = Math.ceil(containerHeight / rowHeight) + overscan * 2;
  const endIdx = Math.min(items.length, startIdx + visibleCount);
  const visibleItems = items.slice(startIdx, endIdx);

  return (
    <div
      ref={containerRef}
      onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
      style={{ height: containerHeight }}
      className={`overflow-y-auto relative ${className}`}
    >
      <div style={{ height: totalHeight, position: 'relative' }}>
        <div
          style={{
            position: 'absolute',
            top: startIdx * rowHeight,
            left: 0,
            right: 0
          }}
        >
          {visibleItems.map((item, idx) => renderRow(item, startIdx + idx))}
        </div>
      </div>
    </div>
  );
}
