import React, { useEffect, useMemo, useState } from 'react';
import { serviceApi } from '../services/api';
import { AttendanceReport, LoadingSpinner, ServiceNavigation, ToastNotice } from '../components';
import { sortByMostRecent } from '../utils/listPagination';
import { MdEvent, MdLocationOn, MdRepeat, MdSearch } from 'react-icons/md';
import '../styles/pages.css';

const ONE_TIME_TAB = 'one-time';

const formatServiceDate = (date) => {
  if (!date) return 'Date not set';
  return new Date(`${date}T00:00:00`).toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
};

const formatServiceTime = (time) => (time ? time.slice(0, 5) : '');

const Reports = () => {
  const [services, setServices] = useState([]);
  const [activeTab, setActiveTab] = useState(ONE_TIME_TAB);
  const [selectedService, setSelectedService] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [showSessionPicker, setShowSessionPicker] = useState(true);

  useEffect(() => {
    const fetchServices = async () => {
      setLoading(true);
      setLoadError('');
      try {
        const data = await serviceApi.getServices();
        const servicesList = data.results || data;
        if (!Array.isArray(servicesList)) {
          setLoadError('Services could not be loaded because the response was invalid.');
          return;
        }
        setServices(servicesList);
      } catch (error) {
        console.error('Error fetching services for reports:', error);
        setLoadError('Unable to load services. Please refresh and try again.');
      } finally {
        setLoading(false);
      }
    };

    fetchServices();
  }, []);

  const query = searchQuery.trim().toLowerCase();
  const matchesService = (service) => (
    service.name?.toLowerCase().includes(query) ||
    service.location?.toLowerCase().includes(query)
  );
  const parentServices = useMemo(
    () => sortByMostRecent(services.filter((service) => !service.parent_service)),
    [services]
  );
  const matchingParents = parentServices.filter((service) => (
    !query ||
    matchesService(service) ||
    services.some((session) =>
      String(session.parent_service) === String(service.id) && matchesService(session)
    )
  ));
  const oneTimeServices = matchingParents.filter(
    (service) => !service.is_recurring && matchesService(service)
  );
  const recurringServices = matchingParents.filter((service) => service.is_recurring);
  const activeService = recurringServices.find(
    (service) => String(service.id) === activeTab
  );
  const activeParentMatchesQuery = Boolean(activeService && matchesService(activeService));
  const displayedServices = activeTab === ONE_TIME_TAB
    ? oneTimeServices
    : activeService
      ? sortByMostRecent(
        services.filter((service) =>
          String(service.parent_service) === String(activeService.id) &&
          (!query || activeParentMatchesQuery || matchesService(service))
        ),
        'date'
      )
      : [];
  const activeTabTitle = activeTab === ONE_TIME_TAB ? 'One-time services' : activeService?.name;
  const serviceNavItems = [
    { id: ONE_TIME_TAB, label: 'One-time services', count: oneTimeServices.length, icon: MdEvent },
    ...recurringServices.map((service) => ({
      id: String(service.id),
      label: service.name,
      count: services.filter((session) => String(session.parent_service) === String(service.id)).length,
      icon: MdRepeat,
    })),
  ];

  const handleSelectTab = (tab) => {
    setActiveTab(tab);
    setSelectedService(null);
    setShowSessionPicker(true);
  };

  return (
    <div className="reports-page reports-workspace-page">
      {loading ? (
        <LoadingSpinner message="Loading services..." />
      ) : loadError ? (
        <ToastNotice message={loadError} autoDismiss={false} />
      ) : (
        <div className="reports-navigation-layout">
          <ServiceNavigation
            items={serviceNavItems}
            activeId={activeTab}
            onSelect={handleSelectTab}
            ariaLabel="Report service navigation"
          />

          <section
            className={`reports-session-panel ${selectedService && !showSessionPicker ? 'reports-session-panel-collapsed' : ''}`}
            aria-label={`${activeTabTitle || 'Service'} sessions`}
          >
            <div className="reports-session-heading">
              <div>
                <span className="service-navigation-kicker">
                  {activeTab === ONE_TIME_TAB ? 'Single gatherings' : 'Recurring service'}
                </span>
                <h2>{activeTabTitle || 'Choose a service'}</h2>
                <p>{activeTab === ONE_TIME_TAB ? 'Select a service to review its attendance report.' : 'Sessions belonging to this recurring service.'}</p>
              </div>
              <div className="search-box search-box-with-icon">
                <MdSearch className="search-icon" size={18} aria-hidden="true" />
                <input
                  type="search"
                  aria-label="Search services and sessions"
                  placeholder="Search services or sessions"
                  value={searchQuery}
                  onChange={(event) => {
                    setSearchQuery(event.target.value);
                    setSelectedService(null);
                    setShowSessionPicker(true);
                  }}
                  className="search-input"
                />
              </div>
            </div>
            {displayedServices.length ? (
              <div className="reports-session-list">
                {displayedServices.map((service) => (
                  <button
                    type="button"
                    key={service.id}
                    className={`reports-session-item ${selectedService?.id === service.id ? 'active' : ''}`}
                    onClick={() => {
                      setSelectedService(service);
                      setShowSessionPicker(false);
                    }}
                    aria-pressed={selectedService?.id === service.id}
                  >
                    <span className="attendance-session-icon"><MdEvent aria-hidden="true" /></span>
                    <span className="reports-session-copy">
                      <strong>{service.name}</strong>
                      <small>{activeTab === ONE_TIME_TAB ? 'One-time service' : 'Session'} · {formatServiceDate(service.date)}</small>
                      {(service.start_time || service.location) && (
                        <small className="attendance-session-meta">
                          {formatServiceTime(service.start_time)}
                          {service.start_time && service.location ? ' · ' : ''}
                          {service.location && <><MdLocationOn aria-hidden="true" /> {service.location}</>}
                        </small>
                      )}
                    </span>
                    <span className="reports-session-action">View report</span>
                  </button>
                ))}
              </div>
            ) : (
              <div className="service-navigation-empty reports-session-empty">
                <MdEvent aria-hidden="true" />
                <strong>
                  {query
                    ? 'No matching services or sessions'
                    : activeTab === ONE_TIME_TAB ? 'No one-time services yet' : 'No sessions scheduled'}
                </strong>
                <p>
                  {query
                    ? 'Try another service name or location.'
                    : activeTab === ONE_TIME_TAB
                      ? 'One-time services will appear here when they are created.'
                      : 'Sessions for this recurring service will appear here.'}
                </p>
              </div>
            )}
          </section>

          <section className="reports-detail-panel" aria-label="Attendance report">
            {selectedService ? (
              <>
                <div className="reports-detail-heading">
                  <div>
                    <span className="service-navigation-kicker">Attendance report</span>
                    <h2>{selectedService.name}</h2>
                    <p>{formatServiceDate(selectedService.date)}{selectedService.location ? ` · ${selectedService.location}` : ''}</p>
                  </div>
                  <button
                    type="button"
                    className="reports-change-session"
                    onClick={() => setShowSessionPicker(true)}
                  >
                    Change session
                  </button>
                </div>
                <AttendanceReport service={selectedService} />
              </>
            ) : (
              <div className="attendance-roster-empty reports-detail-empty">
                <MdEvent aria-hidden="true" />
                <h2>Select a service or session</h2>
                <p>Choose an item from the list to view its attendance report.</p>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
};

export default Reports;
