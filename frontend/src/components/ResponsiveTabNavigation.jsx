import { createElement } from 'react';
import { MdChevronLeft, MdChevronRight } from 'react-icons/md';
import '../styles/responsive-tabs.css';

const ResponsiveTabNavigation = ({
  items,
  activeId,
  getId = (item) => item.id,
  onSelect,
  renderTab,
  ariaLabel,
  className = '',
  desktopFooter = null,
}) => {
  const activeIndex = Math.max(0, items.findIndex((item) => getId(item) === activeId));
  const visibleCount = 3;
  const visibleStart = Math.max(0, Math.min(activeIndex - 1, items.length - visibleCount));
  const visibleItems = items.slice(visibleStart, visibleStart + visibleCount);

  const selectAdjacent = (offset) => {
    const nextIndex = Math.max(0, Math.min(items.length - 1, activeIndex + offset));
    if (items[nextIndex]) onSelect(getId(items[nextIndex]));
  };

  return (
    <nav className={`responsive-tab-navigation ${className}`} aria-label={ariaLabel}>
      <div className="responsive-tab-desktop">
        {items.map((item) => renderTab(item))}
        {desktopFooter}
      </div>
      <div className="responsive-tab-mobile">
        <button
          type="button"
          className="responsive-tab-arrow"
          onClick={() => selectAdjacent(-1)}
          disabled={activeIndex === 0}
          aria-label={`Previous ${ariaLabel}`}
          title={`Previous ${ariaLabel}`}
        >
          {createElement(MdChevronLeft, { 'aria-hidden': true })}
        </button>
        <div className="responsive-tab-mobile-items">
          {visibleItems.map((item) => renderTab(item))}
        </div>
        <button
          type="button"
          className="responsive-tab-arrow"
          onClick={() => selectAdjacent(1)}
          disabled={activeIndex >= items.length - 1}
          aria-label={`Next ${ariaLabel}`}
          title={`Next ${ariaLabel}`}
        >
          {createElement(MdChevronRight, { 'aria-hidden': true })}
        </button>
      </div>
    </nav>
  );
};

export default ResponsiveTabNavigation;
