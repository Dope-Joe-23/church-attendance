import React, { createElement } from 'react';
import { MdChevronLeft, MdChevronRight } from 'react-icons/md';

const ServiceNavigation = ({ items, activeId, onSelect, ariaLabel = 'Service navigation' }) => {
  const activeIndex = Math.max(0, items.findIndex((item) => item.id === activeId));
  const visibleStart = Math.max(0, Math.min(activeIndex - 1, items.length - 3));
  const visibleItems = items.slice(visibleStart, visibleStart + 3);

  const renderItems = (navigationItems) => navigationItems.map(({ id, label, count, icon: Icon }) => (
    <button
      type="button"
      key={id}
      className={`service-navigation-tab ${activeId === id ? 'active' : ''}`}
      onClick={() => onSelect(id)}
      aria-current={activeId === id ? 'page' : undefined}
      title={label}
    >
      {createElement(Icon, { 'aria-hidden': true })}
      <span>{label}</span>
      <small>{count}</small>
    </button>
  ));

  const selectAdjacent = (offset) => {
    const nextIndex = Math.max(0, Math.min(items.length - 1, activeIndex + offset));
    if (items[nextIndex]) onSelect(items[nextIndex].id);
  };

  return (
    <div className="service-nav-fixed-slot">
      <aside className="service-navigation-sidebar service-nav-shell" aria-label={ariaLabel}>
        <div className="service-navigation-sidebar-heading">
          <span>Services</span>
          <small>{items.length}</small>
        </div>
        <div className="service-nav-desktop-list">
          {renderItems(items)}
        </div>
        <div className="service-nav-mobile-carousel">
          <button
            type="button"
            className="service-nav-arrow"
            onClick={() => selectAdjacent(-1)}
            disabled={activeIndex === 0}
            aria-label="Previous service"
            title="Previous service"
          >
            <MdChevronLeft aria-hidden="true" />
          </button>
          <div className="service-nav-mobile-items">
            {renderItems(visibleItems)}
          </div>
          <button
            type="button"
            className="service-nav-arrow"
            onClick={() => selectAdjacent(1)}
            disabled={activeIndex >= items.length - 1}
            aria-label="Next service"
            title="Next service"
          >
            <MdChevronRight aria-hidden="true" />
          </button>
        </div>
      </aside>
    </div>
  );
};

export default ServiceNavigation;
