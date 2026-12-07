import React, { useState } from 'react';
import { FaChartBar, FaClipboardCheck, FaQrcode, FaTrash } from 'react-icons/fa';
import InlineLoadingSpinner from './InlineLoadingSpinner';
import LoadingSpinner from './LoadingSpinner';
import '../styles/components.css';

const SessionsModal = ({
  isOpen,
  service,
  sessions,
  totalSessions,
  onLoadMoreSessions,
  onSelectSession,
  onClose,
  isLoading,
  onAddDate,
  addDateError,
  onSessionAdded,
  onDeleteSession,
  onCheckinQR,
  mode = 'attendance', // 'attendance' or 'report'
}) => {
  const [showAddForm, setShowAddForm] = useState(false);
  const [newDate, setNewDate] = useState('');
  const [newLocation, setNewLocation] = useState('');
  const [newStartTime, setNewStartTime] = useState('');
  const [newEndTime, setNewEndTime] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [localError, setLocalError] = useState(null);
  const [deletingSessionId, setDeletingSessionId] = useState(null);

  // Get today's date in YYYY-MM-DD format
  const getTodayDate = () => {
    const today = new Date();
    return today.toISOString().split('T')[0];
  };

  if (!isOpen || !service) return null;

  const formatDate = (date) => {
    return new Date(date).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  };

  const formatTime = (time) => {
    return new Date(`2000-01-01T${time}`).toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
  };

  const handleAddDateSubmit = async (e) => {
    e.preventDefault();
    if (!newDate) return;
    // Times are now optional - they will default to parent service times if not provided

    setIsSubmitting(true);
    setLocalError(null);
    try {
      await onAddDate(service.id, newDate, newLocation, newStartTime, newEndTime);
      setNewDate('');
      setNewLocation('');
      setNewStartTime('');
      setNewEndTime('');
      setShowAddForm(false);
      // Notify parent to refresh sessions
      if (onSessionAdded) {
        onSessionAdded(service.id);
      }
    } catch (error) {
      setLocalError(error.message || addDateError || 'Failed to create session');
    } finally {
      setIsSubmitting(false);
    }
  };

  const toggleAddForm = () => {
    if (!showAddForm) {
      // When opening the form, set defaults
      setNewDate(getTodayDate()); // Default to today
      setNewLocation('');
      setNewStartTime(service.start_time || ''); // Default to parent service start time
      setNewEndTime(service.end_time || ''); // Default to parent service end time
      setLocalError(null);
    } else {
      // When closing the form, clear values
      setNewDate('');
      setNewLocation('');
      setNewStartTime('');
      setNewEndTime('');
      setLocalError(null);
    }
    setShowAddForm(!showAddForm);
  };

  const handleDeleteSession = async (sessionId, sessionDate) => {
    if (!window.confirm(`Are you sure you want to delete this session (${formatDate(sessionDate)})? This will also remove all attendance records for this session.`)) {
      return;
    }

    setDeletingSessionId(sessionId);
    try {
      await onDeleteSession(sessionId);
      // Notify parent to refresh sessions
      if (onSessionAdded) {
        onSessionAdded(service.id);
      }
    } catch (err) {
      setLocalError(err.message || 'Failed to delete session');
    } finally {
      setDeletingSessionId(null);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content sessions-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2>{service.name}</h2>
            <p className="modal-subtitle">
              {mode === 'report' ? 'Select a session to view report' : 'Select or add a session'}
            </p>
          </div>
          <button className="modal-close" onClick={onClose}>×</button>
        </div>

        <div className="modal-body sessions-modal-body">
          {isLoading ? (
            <LoadingSpinner message="Loading sessions..." compact />
          ) : sessions && sessions.length > 0 ? (
            <>
              <table className="sessions-table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th className="session-time-heading">Time</th>
                    <th>Location</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {sessions.map((session) => (
                    <tr key={session.id} className="session-row">
                      <td className="session-date-cell">
                        <strong>{formatDate(session.date)}</strong>
                      </td>
                      <td className="session-time-cell">
                        {formatTime(session.start_time)} — {formatTime(session.end_time)}
                      </td>
                      <td className="session-location-cell">
                        {session.location || '—'}
                      </td>
                      <td className="session-action-cell">
                        <button
                          className="session-icon-action session-icon-action-primary"
                          onClick={() => onSelectSession(session)}
                          disabled={deletingSessionId === session.id}
                          title={mode === 'report' ? 'View report' : 'Take attendance'}
                          aria-label={mode === 'report' ? 'View report' : 'Take attendance'}
                        >
                          {mode === 'report' ? <FaChartBar /> : <FaClipboardCheck />}
                        </button>
                        {onCheckinQR && (
                          <button
                            className="session-icon-action session-icon-action-info"
                            onClick={() => onCheckinQR(session)}
                            disabled={deletingSessionId === session.id}
                            title="Self check-in QR code for this session"
                            aria-label="Self check-in QR code"
                          >
                            <FaQrcode />
                          </button>
                        )}
                        {onDeleteSession && (
                          <button
                            className="session-icon-action session-icon-action-danger"
                            onClick={() => handleDeleteSession(session.id, session.date)}
                            disabled={deletingSessionId === session.id}
                            title="Delete this session and all its attendance records"
                            aria-label="Delete session"
                          >
                            {deletingSessionId === session.id ? <InlineLoadingSpinner /> : <FaTrash />}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {sessions.length < totalSessions && (
                <div className="list-pagination" aria-live="polite">
                  <p className="list-pagination-count">
                    Showing {sessions.length} of {totalSessions} sessions
                  </p>
                  <button
                    type="button"
                    className="btn btn-secondary load-more-button"
                    onClick={onLoadMoreSessions}
                  >
                    Load more sessions
                  </button>
                </div>
              )}
            </>
          ) : (
            <div className="empty-sessions">
              <p>No sessions scheduled yet.</p>
            </div>
          )}
        </div>

        {onAddDate && mode === 'attendance' && (
          <div className="sessions-footer">
            {!showAddForm ? (
              <button
                type="button"
                className="btn btn-sm btn-info"
                onClick={toggleAddForm}
              >
                + Add Session Date
              </button>
            ) : (
              <form onSubmit={handleAddDateSubmit} className="add-session-form">
                <input
                  type="date"
                  value={newDate}
                  onChange={(e) => setNewDate(e.target.value)}
                  required
                  disabled={isSubmitting}
                  className="session-date-input"
                  autoFocus
                />
                <input
                  type="time"
                  value={newStartTime}
                  onChange={(e) => setNewStartTime(e.target.value)}
                  disabled={isSubmitting}
                  className="session-time-input"
                  title="Start Time (optional - defaults to parent service time)"
                  placeholder="Start Time (optional)"
                />
                <input
                  type="time"
                  value={newEndTime}
                  onChange={(e) => setNewEndTime(e.target.value)}
                  disabled={isSubmitting}
                  className="session-time-input"
                  title="End Time (optional - defaults to parent service time)"
                  placeholder="End Time (optional)"
                />
                <input
                  type="text"
                  value={newLocation}
                  onChange={(e) => setNewLocation(e.target.value)}
                  placeholder="Location (optional)"
                  disabled={isSubmitting}
                  className="session-location-input"
                />
                {(localError || addDateError) && (
                  <div className="form-error">
                    {localError || addDateError}
                  </div>
                )}
                <div className="form-actions">
                  <button
                    type="submit"
                    className="btn btn-sm btn-success"
                    disabled={isSubmitting}
                  >
                    {isSubmitting ? (
                      <> <InlineLoadingSpinner /> Creating...</>
                    ) : 'Create'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-secondary"
                    onClick={toggleAddForm}
                    disabled={isSubmitting}
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}
          </div>
        )}

        <div className="modal-footer">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={onClose}
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};

export default SessionsModal;
