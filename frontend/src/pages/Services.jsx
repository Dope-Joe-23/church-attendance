import React, { useState, useEffect, useCallback } from 'react';
import { serviceApi } from '../services/api';
import { useServiceStore } from '../context/store';
import { ServiceFormModal, AttendanceScanner, AttendanceReport, LoadingSpinner, ServiceCheckinQRModal, AddServiceDateModal, ServiceNavigation } from '../components';
import { sortByMostRecent } from '../utils/listPagination';
import { MdAdd, MdAssessment, MdDelete, MdEdit, MdEvent, MdFactCheck, MdQrCode2, MdRepeat, MdSearch } from 'react-icons/md';
import '../styles/pages.css';

const Services = () => {
  const [showFormModal, setShowFormModal] = useState(false);
  const [showAttendanceScanner, setShowAttendanceScanner] = useState(false);
  const [showReportModal, setShowReportModal] = useState(false);
  const [showAddDateModal, setShowAddDateModal] = useState(false);
  const [selectedServiceForSessions, setSelectedServiceForSessions] = useState(null);
  const [selectedSessionForAttendance, setSelectedSessionForAttendance] = useState(null);
  const [selectedSessionForReport, setSelectedSessionForReport] = useState(null);
  const [showCheckinQRModal, setShowCheckinQRModal] = useState(false);
  const [selectedServiceForQR, setSelectedServiceForQR] = useState(null);
  const [addDateError, setAddDateError] = useState(null);
  const [editingId, setEditingId] = useState(null);
  const [formError, setFormError] = useState(null);
  const [isSubmittingForm, setIsSubmittingForm] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeServiceTab, setActiveServiceTab] = useState('one-time');
  const [formData, setFormData] = useState({
    name: '',
    date: '',
    start_time: '',
    end_time: '',
    location: '',
    description: '',
    is_recurring: false,
    recurrence_pattern: '',
  });
  const { services, setServices, isLoading, setIsLoading } = useServiceStore();

  const fetchServices = useCallback(async () => {
    setIsLoading(true);
    try {
      const data = await serviceApi.getServices();
      console.log('Fetched services data:', data);
      
      // Handle paginated response structure
      const servicesList = data.results || data;
      
      if (Array.isArray(servicesList)) {
        setServices(servicesList);
        console.log(`Successfully loaded ${servicesList.length} services`);
      } else {
        console.warn('Services data is not an array:', servicesList);
        setServices([]);
      }
    } catch (error) {
      console.error('Error fetching services:', error);
      setServices([]);
    } finally {
      setIsLoading(false);
    }
  }, [setIsLoading, setServices]);

  useEffect(() => {
    fetchServices();
  }, [fetchServices]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setIsSubmittingForm(true);
    try {
      // Prepare data based on recurring status
      const submitData = { ...formData };
      
      if (submitData.is_recurring) {
        // For recurring services, set recurrence_pattern and clear date
        if (!submitData.recurrence_pattern) {
          setFormError('Recurrence Pattern is required for recurring services');
          return;
        }
        submitData.date = null; // Recurring services don't have a specific date
      } else {
        // For non-recurring services, ensure date and time are set
        if (!submitData.date || !submitData.start_time) {
          setFormError('Date and Start Time are required for one-time services');
          return;
        }
        submitData.recurrence_pattern = 'none'; // Set to default for non-recurring
      }
      
      if (editingId) {
        await serviceApi.updateService(editingId, submitData);
      } else {
        await serviceApi.createService(submitData);
      }
      await fetchServices();
      resetForm();
    } catch (error) {
      console.error('Error saving service:', error);
      const errorMsg = error.response?.data?.name?.[0] || error.response?.data?.detail || error.response?.data || 'Failed to save service';
      setFormError(errorMsg);
    } finally {
      setIsSubmittingForm(false);
    }
  };

  const handleEdit = (service) => {
    setFormData({
      name: service.name,
      date: service.date,
      start_time: service.start_time,
      end_time: service.end_time || '',
      location: service.location || '',
      description: service.description || '',
      is_recurring: service.is_recurring || false,
      recurrence_pattern: service.recurrence_pattern || '',
    });
    setEditingId(service.id);
    setFormError(null);
    setShowFormModal(true);
  };

  const handleDelete = async (id) => {
    if (confirm('Are you sure you want to delete this service?')) {
      try {
        await serviceApi.deleteService(id);
        fetchServices();
      } catch (error) {
        console.error('Error deleting service:', error);
      }
    }
  };

  const handleSelectSession = (session) => {
    setSelectedSessionForAttendance(session);
    setShowAttendanceScanner(true);
  };

  const handleAddDateSubmit = async (serviceId, dateString, location = '', startTime = '', endTime = '') => {
    try {
      setAddDateError(null);
      await serviceApi.addServiceInstance(serviceId, dateString, location, startTime, endTime);
    } catch (error) {
      console.error('Error adding service date:', error);
      const errorMsg = error.response?.data?.error || error.message || 'Failed to add date';
      setAddDateError(errorMsg);
      throw new Error(errorMsg);
    }
  };

  const handleSessionAdded = async () => {
    // Refresh services to update parent service counts
    await fetchServices();
  };

  const handleDeleteSession = async (sessionId) => {
    if (!window.confirm('Are you sure you want to delete this session and its attendance records?')) {
      return;
    }
    try {
      await serviceApi.deleteService(sessionId);
      await fetchServices();
    } catch (error) {
      console.error('Error deleting session:', error);
      throw new Error(error.response?.data?.error || error.message || 'Failed to delete session');
    }
  };

  const resetForm = () => {
    setFormData({
      name: '',
      date: '',
      start_time: '',
      end_time: '',
      location: '',
      description: '',
      is_recurring: false,
      recurrence_pattern: '',
    });
    setEditingId(null);
    setFormError(null);
    setShowFormModal(false);
  };

  const filteredServices = services.filter((service) => {
    const query = searchQuery.toLowerCase();
    const matchesService = (candidate) => (
      candidate.name.toLowerCase().includes(query) ||
      (candidate.location && candidate.location.toLowerCase().includes(query)) ||
      (candidate.description && candidate.description.toLowerCase().includes(query))
    );
    return (
      matchesService(service) ||
      (!service.parent_service &&
        services.some((session) =>
          String(session.parent_service) === String(service.id) && matchesService(session)
        ))
    );
  });

  const recentParentServices = sortByMostRecent(
    filteredServices.filter((service) => !service.parent_service)
  );
  const recurringParentServices = recentParentServices.filter((service) => service.is_recurring);
  const oneTimeParentServices = recentParentServices.filter((service) => !service.is_recurring);
  const activeRecurringService = recurringParentServices.find(
    (service) => String(service.id) === activeServiceTab
  );
  const visibleServiceSessions = activeRecurringService
    ? sortByMostRecent(
      services.filter((service) => String(service.parent_service) === String(activeRecurringService.id)),
      'date'
    )
    : [];
  const visibleOneTimeServices = oneTimeParentServices;
  const serviceNavItems = [
    { id: 'one-time', label: 'One-time services', count: oneTimeParentServices.length, icon: MdEvent },
    ...recurringParentServices.map((service) => ({
      id: String(service.id),
      label: service.name,
      count: services.filter((session) => String(session.parent_service) === String(service.id)).length,
      icon: MdRepeat,
    })),
  ];

  const formatServiceDate = (date) => date
    ? new Date(`${date}T00:00:00`).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })
    : 'Date not set';
  const formatServiceTime = (time) => time
    ? new Date(`2000-01-01T${time}`).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
    : 'Time not set';

  const renderServiceEntry = (service, isSession = false) => (
    <article className="service-navigation-entry" key={service.id}>
      <div className="service-navigation-entry-copy">
        <div className="service-navigation-entry-title">
          <h3>{service.name}</h3>
          <span className={`service-type ${isSession || !service.is_recurring ? 'onetime' : 'recurring'}`}>
            {isSession ? 'Session' : service.is_recurring ? 'Recurring' : 'One-time'}
          </span>
        </div>
        <div className="service-navigation-entry-meta">
          <span><MdEvent aria-hidden="true" /> {formatServiceDate(service.date)}</span>
          <span>{formatServiceTime(service.start_time)}</span>
          {service.location && <span>{service.location}</span>}
        </div>
        {service.description && <p>{service.description}</p>}
      </div>
      <div className="service-navigation-entry-actions">
        <button type="button" className="btn btn-primary" onClick={() => handleSelectSession(service)}>
          <MdFactCheck aria-hidden="true" /> Attendance
        </button>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => {
            setSelectedSessionForReport(service);
            setShowReportModal(true);
          }}
          aria-label={`View report for ${service.name}`}
        >
          <MdAssessment aria-hidden="true" /> Report
        </button>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => {
            setSelectedServiceForQR(service);
            setShowCheckinQRModal(true);
          }}
          aria-label={`Show check-in QR code for ${service.name}`}
        >
          <MdQrCode2 aria-hidden="true" /> QR
        </button>
        {isSession ? (
          <button
            type="button"
            className="btn btn-danger"
            onClick={() => handleDeleteSession(service.id)}
            aria-label={`Delete ${service.name}`}
          >
            <MdDelete aria-hidden="true" /> Delete
          </button>
        ) : (
          <>
            <button type="button" className="btn btn-secondary" onClick={() => handleEdit(service)} aria-label={`Edit ${service.name}`}>
              <MdEdit aria-hidden="true" /> Edit
            </button>
            <button type="button" className="btn btn-danger" onClick={() => handleDelete(service.id)} aria-label={`Delete ${service.name}`}>
              <MdDelete aria-hidden="true" /> Delete
            </button>
          </>
        )}
      </div>
    </article>
  );

  return (
    <div className="services-page">
      {/* Search and Action Bar */}
      <div className="search-action-bar">
        <div className="search-box search-box-with-icon">
          <MdSearch className="search-icon" size={18} aria-hidden="true" />
          <input
            type="text"
            aria-label="Search services"
            placeholder="Search by service name, location, or description..."
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
            }}
            className="search-input"
          />
        </div>
        <button 
          className="btn btn-primary add-member-btn" 
          onClick={() => {
            setEditingId(null);
            setFormError(null);
            setFormData({
              name: '',
              date: '',
              start_time: '',
              end_time: '',
              location: '',
              description: '',
              is_recurring: false,
              recurrence_pattern: '',
            });
            setShowFormModal(true);
          }}
        >
          <MdAdd size={18} aria-hidden="true" />
          Add service
        </button>
      </div>

      <ServiceFormModal
        isOpen={showFormModal}
        isEditing={!!editingId}
        formData={formData}
        onFormChange={setFormData}
        onSubmit={handleSubmit}
        onClose={resetForm}
        error={formError}
        isSubmitting={isSubmittingForm}
      />

      {showAddDateModal && (
        <AddServiceDateModal
          isOpen={showAddDateModal}
          service={selectedServiceForSessions}
          onSubmit={async (...args) => {
            await handleAddDateSubmit(...args);
            setShowAddDateModal(false);
            await handleSessionAdded();
          }}
          onClose={() => {
            setShowAddDateModal(false);
            setAddDateError(null);
          }}
          error={addDateError}
        />
      )}

      {/* Self Check-in QR Modal */}
      <ServiceCheckinQRModal
        isOpen={showCheckinQRModal}
        service={selectedServiceForQR}
        onClose={() => {
          setShowCheckinQRModal(false);
          setSelectedServiceForQR(null);
        }}
      />

      {/* Scanner Modal */}
      {showAttendanceScanner && selectedSessionForAttendance && (
        <div className="modal-overlay" onClick={() => {
          setShowAttendanceScanner(false);
          setSelectedSessionForAttendance(null);
        }}>
          <div className="modal-content scanner-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div className="modal-header-content">
                <h2>{selectedSessionForAttendance.name}</h2>
                {selectedSessionForAttendance.location && (
                  <p className="modal-subtext">📍 {selectedSessionForAttendance.location}</p>
                )}
              </div>
              <button 
                className="modal-close-btn" 
                onClick={() => {
                  setShowAttendanceScanner(false);
                  setSelectedSessionForAttendance(null);
                }}
              >
                ✕
              </button>
            </div>
            <div className="modal-body scanner-modal-body">
              <AttendanceScanner
                service={selectedSessionForAttendance}
                onCheckinSuccess={() => {
                  // Keep the modal open to allow scanning multiple members
                  // Only close if user explicitly clicks the close button
                }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Report Modal */}
      {showReportModal && selectedSessionForReport && (
        <div className="modal-overlay" onClick={() => {
          setShowReportModal(false);
          setSelectedSessionForReport(null);
        }}>
          <div className="modal-content report-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div className="modal-header-content">
                <h2>{selectedSessionForReport.name}</h2>
                {selectedSessionForReport.location && (
                  <p className="modal-subtext">📍 {selectedSessionForReport.location}</p>
                )}
              </div>
              <button 
                className="modal-close-btn" 
                onClick={() => {
                  setShowReportModal(false);
                  setSelectedSessionForReport(null);
                }}
              >
                ✕
              </button>
            </div>
            <div className="modal-body report-modal-body">
              <AttendanceReport service={selectedSessionForReport} />
            </div>
          </div>
        </div>
      )}

      {isLoading ? (
        <LoadingSpinner message="Loading services..." />
      ) : (
        <>
          {filteredServices.length === 0 && searchQuery && (
            <div className="no-results">
              <p>No services found matching "{searchQuery}"</p>
            </div>
          )}
          <div className="service-navigation-layout">
            <ServiceNavigation
              items={serviceNavItems}
              activeId={activeServiceTab}
              onSelect={setActiveServiceTab}
            />

            <section className="service-navigation-content">
              <div className="service-navigation-content-heading">
                <div className="service-navigation-heading-copy">
                  <span className="service-navigation-kicker">
                    {activeServiceTab === 'one-time' ? 'Single gatherings' : 'Recurring service'}
                  </span>
                  <div className="service-navigation-title-row">
                    <h2>{activeServiceTab === 'one-time' ? 'One-time services' : activeRecurringService?.name || 'Recurring service'}</h2>
                    {activeRecurringService && (
                      <div className="service-navigation-parent-actions">
                        <button type="button" className="service-navigation-inline-action" onClick={() => handleEdit(activeRecurringService)}>
                          <MdEdit size={14} aria-hidden="true" /> Edit service
                        </button>
                        <button
                          type="button"
                          className="service-navigation-inline-action"
                          onClick={() => {
                            setSelectedServiceForSessions(activeRecurringService);
                            setAddDateError(null);
                            setShowAddDateModal(true);
                          }}
                        >
                          <MdAdd size={14} aria-hidden="true" /> Add session
                        </button>
                      </div>
                    )}
                  </div>
                  <p>
                    {activeServiceTab === 'one-time'
                      ? 'All one-time services are grouped here.'
                      : 'Sessions belonging to this recurring service.'}
                  </p>
                </div>
              </div>
              {activeServiceTab === 'one-time' ? (
                visibleOneTimeServices.length ? (
                  <div className="service-navigation-entry-list">
                    {visibleOneTimeServices.map((service) => renderServiceEntry(service))}
                  </div>
                ) : (
                  <div className="service-navigation-empty">
                    <MdEvent aria-hidden="true" />
                    <strong>No one-time services yet</strong>
                    <p>Add a one-time service to see it here.</p>
                  </div>
                )
              ) : visibleServiceSessions.length ? (
                <div className="service-navigation-entry-list">
                  {visibleServiceSessions.map((session) => renderServiceEntry(session, true))}
                </div>
              ) : (
                <div className="service-navigation-empty">
                  <MdRepeat aria-hidden="true" />
                  <strong>No sessions scheduled</strong>
                  <p>Add a session date to this recurring service to get started.</p>
                </div>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
};

export default Services;

