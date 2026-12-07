import React, { useState, useEffect } from 'react';
import { serviceApi } from '../services/api';
import { useServiceStore } from '../context/store';
import { ServicesTable, ServiceFormModal, SessionsModal, AttendanceScanner, AttendanceReport, LoadingSpinner, ServiceCheckinQRModal, PageHeading } from '../components';
import { LIST_BATCH_SIZE, sortByMostRecent } from '../utils/listPagination';
import { MdAdd, MdEvent, MdSearch } from 'react-icons/md';
import '../styles/pages.css';

const Services = () => {
  const [showFormModal, setShowFormModal] = useState(false);
  const [showSessionsModal, setShowSessionsModal] = useState(false);
  const [showAttendanceScanner, setShowAttendanceScanner] = useState(false);
  const [showReportModal, setShowReportModal] = useState(false);
  const [modalMode, setModalMode] = useState(null); // 'attendance' or 'report'
  const [selectedServiceForSessions, setSelectedServiceForSessions] = useState(null);
  const [selectedSessionForAttendance, setSelectedSessionForAttendance] = useState(null);
  const [selectedSessionForReport, setSelectedSessionForReport] = useState(null);
  const [showCheckinQRModal, setShowCheckinQRModal] = useState(false);
  const [selectedServiceForQR, setSelectedServiceForQR] = useState(null);
  const [sessionsList, setSessionsList] = useState([]);
  const [visibleSessionCount, setVisibleSessionCount] = useState(LIST_BATCH_SIZE);
  const [sessionsLoading, setSessionsLoading] = useState(false);
  const [addDateError, setAddDateError] = useState(null);
  const [editingId, setEditingId] = useState(null);
  const [formError, setFormError] = useState(null);
  const [isSubmittingForm, setIsSubmittingForm] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [visibleServiceCount, setVisibleServiceCount] = useState(LIST_BATCH_SIZE);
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

  useEffect(() => {
    fetchServices();
  }, []);

  const fetchServices = async () => {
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
  };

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

  const handleViewSessions = async (service) => {
    // For recurring parent services, fetch all instances and show sessions modal
    if (service.is_recurring && !service.parent_service) {
      setSelectedServiceForSessions(service);
      setVisibleSessionCount(LIST_BATCH_SIZE);
      setModalMode('attendance');
      setSessionsLoading(true);
      try {
        // Filter instances from the services list where parent_service matches this service
        const instances = services.filter(
          (s) => s.parent_service === service.id
        );
        setSessionsList(sortByMostRecent(instances, 'date'));
      } catch (error) {
        console.error('Error fetching sessions:', error);
      } finally {
        setSessionsLoading(false);
      }
      setShowSessionsModal(true);
    } else {
      // For one-off services, directly open attendance scanner
      // Add extra safety check: prevent scanner on parent recurring services
      if (service.is_recurring && !service.parent_service && !service.date) {
        alert(`"${service.name}" is a recurring service template. Please add sessions first or the system will automatically generate them.`);
        return;
      }
      setSelectedSessionForAttendance(service);
      setShowAttendanceScanner(true);
    }
  };

  const handleSelectSession = (session) => {
    // Close SessionsModal and set up AttendanceScanner for the selected session
    setShowSessionsModal(false);
    setSelectedSessionForAttendance(session);
    setShowAttendanceScanner(true);
  };

  const handleAddDateSubmit = async (serviceId, dateString, location = '', startTime = '', endTime = '') => {
    try {
      setAddDateError(null);
      const response = await serviceApi.addServiceInstance(serviceId, dateString, location, startTime, endTime);
      
      // Get the newly created instance from the response
      if (response && response.instance) {
        setSessionsList((prevSessions) => {
          const sessionsById = new Map(prevSessions.map((session) => [session.id, session]));
          sessionsById.set(response.instance.id, response.instance);
          return sortByMostRecent(Array.from(sessionsById.values()), 'date');
        });
      }
    } catch (error) {
      console.error('Error adding service date:', error);
      const errorMsg = error.response?.data?.error || error.message || 'Failed to add date';
      setAddDateError(errorMsg);
      throw new Error(errorMsg);
    }
  };

  const handleSessionAdded = async (serviceId) => {
    // Refresh services to update parent service counts
    await fetchServices();
  };

  const handleDeleteSession = async (sessionId) => {
    try {
      await serviceApi.deleteService(sessionId);
      // Remove from sessions list
      setSessionsList((prevSessions) => prevSessions.filter((s) => s.id !== sessionId));
      // Refresh services to update counts
      await fetchServices();
    } catch (error) {
      console.error('Error deleting session:', error);
      throw new Error(error.response?.data?.error || error.message || 'Failed to delete session');
    }
  };

  const handleViewCheckinQR = async (service) => {
    // Recurring templates have no date — open the sessions list so the admin picks a session
    if (service.is_recurring && !service.parent_service) {
      setSelectedServiceForSessions(service);
      setVisibleSessionCount(LIST_BATCH_SIZE);
      setModalMode('checkin_qr');
      setSessionsLoading(true);
      try {
        const instances = services.filter((s) => s.parent_service === service.id);
        setSessionsList(sortByMostRecent(instances, 'date'));
      } catch (error) {
        console.error('Error fetching sessions:', error);
      } finally {
        setSessionsLoading(false);
      }
      setShowSessionsModal(true);
    } else {
      setSelectedServiceForQR(service);
      setShowCheckinQRModal(true);
    }
  };

  const handleCheckinQRSession = (session) => {
    setShowSessionsModal(false);
    setModalMode(null);
    setSelectedServiceForQR(session);
    setShowCheckinQRModal(true);
  };

  const handleViewReport = async (service) => {
    // For recurring parent services, show sessions modal with report mode
    if (service.is_recurring && !service.parent_service) {
      setSelectedServiceForSessions(service);
      setVisibleSessionCount(LIST_BATCH_SIZE);
      setModalMode('report');
      setSessionsLoading(true);
      try {
        // Filter instances from the services list where parent_service matches this service
        const instances = services.filter(
          (s) => s.parent_service === service.id
        );
        setSessionsList(sortByMostRecent(instances, 'date'));
      } catch (error) {
        console.error('Error fetching sessions:', error);
      } finally {
        setSessionsLoading(false);
      }
      setShowSessionsModal(true);
    } else {
      // For one-off services, directly open report modal
      // Add extra safety check: prevent report on parent recurring services
      if (service.is_recurring && !service.parent_service && !service.date) {
        alert(`"${service.name}" is a recurring service template. Please add sessions first or the system will automatically generate them.`);
        return;
      }
      setSelectedSessionForReport(service);
      setShowReportModal(true);
    }
  };

  const handleSelectSessionForReport = (session) => {
    // Close SessionsModal and set up AttendanceReport for the selected session
    setShowSessionsModal(false);
    setSelectedSessionForReport(session);
    setShowReportModal(true);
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
    return (
      service.name.toLowerCase().includes(query) ||
      (service.location && service.location.toLowerCase().includes(query)) ||
      (service.description && service.description.toLowerCase().includes(query))
    );
  });

  const recentParentServices = sortByMostRecent(
    filteredServices.filter((service) => !service.parent_service)
  );
  const visibleServices = recentParentServices.slice(0, visibleServiceCount);
  const sessionsById = new Map(sessionsList.map((session) => [session.id, session]));
  const recentSessions = sortByMostRecent(Array.from(sessionsById.values()), 'date');
  const visibleSessions = recentSessions.slice(0, visibleSessionCount);

  return (
    <div className="services-page">
      <PageHeading
        eyebrow="Planning"
        title="Services"
        description="Plan gatherings, manage recurring sessions, and prepare check-in."
        icon={MdEvent}
      />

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
              setVisibleServiceCount(LIST_BATCH_SIZE);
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

      <SessionsModal
        key={selectedServiceForSessions?.id || 'sessions-modal'}
        isOpen={showSessionsModal}
        service={selectedServiceForSessions}
        sessions={visibleSessions}
        totalSessions={recentSessions.length}
        onLoadMoreSessions={() => setVisibleSessionCount((count) => count + LIST_BATCH_SIZE)}
        onSelectSession={modalMode === 'report' ? handleSelectSessionForReport : handleSelectSession}
        onClose={() => {
          setShowSessionsModal(false);
          setModalMode(null);
        }}
        isLoading={sessionsLoading}
        onAddDate={handleAddDateSubmit}
        addDateError={addDateError}
        onSessionAdded={handleSessionAdded}
        onDeleteSession={handleDeleteSession}
        onCheckinQR={handleCheckinQRSession}
        mode={modalMode || 'attendance'}
      />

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
          <ServicesTable
            services={visibleServices}
            onEdit={handleEdit}
            onDelete={handleDelete}
            onSelect={handleViewSessions}
            onReport={handleViewReport}
            onCheckinQR={handleViewCheckinQR}
          />
          {recentParentServices.length > 0 && (
            <div className="list-pagination" aria-live="polite">
              <p className="list-pagination-count">
                Showing {visibleServices.length} of {recentParentServices.length} services
              </p>
              {visibleServices.length < recentParentServices.length && (
                <button
                  type="button"
                  className="btn btn-secondary load-more-button"
                  onClick={() => setVisibleServiceCount((count) => count + LIST_BATCH_SIZE)}
                >
                  Load more services
                </button>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
};

export default Services;

