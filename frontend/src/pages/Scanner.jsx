import React, { useEffect, useMemo, useState } from 'react';
import { attendanceApi, memberApi, serviceApi } from '../services/api';
import { AttendanceScanner, LoadingSpinner, ServiceNavigation, ToastNotice } from '../components';
import { MdCheck, MdEvent, MdLocationOn, MdQrCode2, MdRepeat, MdSearch } from 'react-icons/md';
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

const Scanner = () => {
  const [services, setServices] = useState([]);
  const [members, setMembers] = useState([]);
  const [activeTab, setActiveTab] = useState(ONE_TIME_TAB);
  const [selectedService, setSelectedService] = useState(null);
  const [attendance, setAttendance] = useState([]);
  const [serviceLoading, setServiceLoading] = useState(true);
  const [membersLoading, setMembersLoading] = useState(true);
  const [attendanceLoading, setAttendanceLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [checkinError, setCheckinError] = useState('');
  const [memberSearch, setMemberSearch] = useState('');
  const [checkingInId, setCheckingInId] = useState(null);
  const [showCamera, setShowCamera] = useState(false);
  const [showSessionPicker, setShowSessionPicker] = useState(true);

  useEffect(() => {
    const loadData = async () => {
      setServiceLoading(true);
      setMembersLoading(true);
      setLoadError('');
      const [serviceResult, memberResult] = await Promise.allSettled([
        serviceApi.getServices(),
        memberApi.getMembers(),
      ]);

      if (serviceResult.status === 'fulfilled') {
        const data = serviceResult.value;
        const serviceList = data.results || data;
        if (Array.isArray(serviceList)) {
          setServices(serviceList);
        } else {
          setLoadError('Services could not be loaded because the response was invalid.');
        }
      } else {
        console.error('Error fetching services:', serviceResult.reason);
        setLoadError('Unable to load services. Please refresh and try again.');
      }

      if (memberResult.status === 'fulfilled') {
        const data = memberResult.value;
        const memberList = data.results || data;
        if (Array.isArray(memberList)) {
          setMembers(memberList);
        } else {
          setLoadError('Members could not be loaded because the response was invalid.');
        }
      } else {
        console.error('Error fetching members:', memberResult.reason);
        setLoadError('Unable to load members. Please refresh and try again.');
      }

      setServiceLoading(false);
      setMembersLoading(false);
    };

    loadData();
  }, []);

  const parentServices = useMemo(
    () => services.filter((service) => !service.parent_service),
    [services]
  );
  const recurringServices = parentServices.filter((service) => service.is_recurring);
  const oneTimeServices = parentServices.filter((service) => !service.is_recurring);
  const activeService = activeTab === ONE_TIME_TAB
    ? null
    : recurringServices.find((service) => String(service.id) === activeTab) || null;

  const visibleSessions = activeTab === ONE_TIME_TAB
    ? [...oneTimeServices].sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0))
    : activeService
      ? services
        .filter((service) => String(service.parent_service) === String(activeService.id))
        .sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0))
      : [];

  const chooseTab = (tab) => {
    setSelectedService(null);
    setShowSessionPicker(true);
    setAttendance([]);
    setAttendanceLoading(false);
    setCheckinError('');
    setMemberSearch('');
    setShowCamera(false);
    setActiveTab(tab);
  };

  useEffect(() => {
    let active = true;
    const loadAttendance = async () => {
      if (!selectedService) {
        return;
      }
      setAttendanceLoading(true);
      setCheckinError('');
      try {
        const response = await attendanceApi.getAttendanceByService(selectedService.id);
        if (active) setAttendance(response.attendances || []);
      } catch (error) {
        console.error('Error loading session attendance:', error);
        if (active) {
          setAttendance([]);
          setCheckinError(error.response?.data?.error || 'Unable to load attendance for this session.');
        }
      } finally {
        if (active) setAttendanceLoading(false);
      }
    };
    loadAttendance();
    return () => {
      active = false;
    };
  }, [selectedService]);

  const attendanceByMemberId = useMemo(() => {
    const records = new Map();
    attendance.forEach((record) => {
      const memberId = record.member_details?.member_id;
      if (memberId) records.set(String(memberId), record);
    });
    return records;
  }, [attendance]);

  const filteredMembers = useMemo(() => {
    const query = memberSearch.trim().toLowerCase();
    const orderedMembers = [...members].sort((a, b) =>
      (a.full_name || '').localeCompare(b.full_name || '')
    );
    if (!query) return orderedMembers;
    return orderedMembers.filter((member) =>
      [member.full_name, member.member_id, member.phone, member.email]
        .some((value) => value?.toLowerCase().includes(query))
    );
  }, [memberSearch, members]);

  const refreshAttendance = async () => {
    if (!selectedService) return;
    const response = await attendanceApi.getAttendanceByService(selectedService.id);
    setAttendance(response.attendances || []);
  };

  const handleCheckIn = async (member) => {
    if (!selectedService || !member.member_id) return;
    setCheckingInId(member.id);
    setCheckinError('');
    try {
      const result = await attendanceApi.checkInMember(member.member_id, selectedService.id);
      if (result.success) {
        try {
          await refreshAttendance();
        } catch (error) {
          console.error('Member checked in, but attendance refresh failed:', error);
          setCheckinError('Check-in succeeded, but the roster could not refresh. Please reload attendance.');
        }
      } else {
        setCheckinError(result.message || 'This member could not be checked in.');
        if (result.message?.includes('already checked in')) await refreshAttendance();
      }
    } catch (error) {
      console.error('Error checking in member:', error);
      setCheckinError(error.response?.data?.message || error.response?.data?.error || 'Check-in failed. Please try again.');
    } finally {
      setCheckingInId(null);
    }
  };

  const presentCount = attendance.filter((record) => record.status === 'present').length;
  const activeTabName = activeTab === ONE_TIME_TAB ? 'One-time services' : activeService?.name;
  const serviceNavItems = [
    { id: ONE_TIME_TAB, label: 'One-time services', count: oneTimeServices.length, icon: MdEvent },
    ...recurringServices.map((service) => ({
      id: String(service.id),
      label: service.name,
      count: services.filter((session) => String(session.parent_service) === String(service.id)).length,
      icon: MdRepeat,
    })),
  ];

  return (
    <div className="scanner-page attendance-workspace">
      {serviceLoading ? (
        <LoadingSpinner message="Loading services..." />
      ) : (
        <div className="attendance-navigator">
          <ServiceNavigation
            items={serviceNavItems}
            activeId={activeTab}
            onSelect={chooseTab}
          />

          <section
            className={`attendance-session-nav ${selectedService && !showSessionPicker ? 'attendance-session-nav-collapsed' : ''}`}
            aria-label={`${activeTabName || 'Service'} sessions`}
          >
            <div className="attendance-panel-heading">
              <div>
                <span className="attendance-panel-kicker">{activeTab === ONE_TIME_TAB ? 'Single gatherings' : 'Recurring service'}</span>
                <h2>{activeTabName || 'Choose a service'}</h2>
                <p>{activeTab === ONE_TIME_TAB ? 'Select a one-time service to open its roster.' : 'Choose a session to open its roster.'}</p>
              </div>
            </div>
            {visibleSessions.length ? (
              <div className="attendance-session-list">
                {visibleSessions.map((session) => (
                  <button
                    type="button"
                    key={session.id}
                    className={`attendance-session-item ${selectedService?.id === session.id ? 'active' : ''}`}
                    onClick={() => {
                      setSelectedService(session);
                      setShowSessionPicker(false);
                    }}
                    aria-pressed={selectedService?.id === session.id}
                  >
                    <span className="attendance-session-icon"><MdEvent aria-hidden="true" /></span>
                    <span className="attendance-session-copy">
                      <strong>{session.name}</strong>
                      <small>{formatServiceDate(session.date)}</small>
                      {(session.start_time || session.location) && (
                        <small className="attendance-session-meta">
                          {formatServiceTime(session.start_time)}
                          {session.start_time && session.location ? ' · ' : ''}
                          {session.location && <><MdLocationOn aria-hidden="true" /> {session.location}</>}
                        </small>
                      )}
                    </span>
                    <span className="attendance-session-count" aria-label={`${attendanceByMemberId.size} checked in`}>
                      {selectedService?.id === session.id ? 'Open' : 'Select'}
                    </span>
                  </button>
                ))}
              </div>
            ) : (
              <div className="attendance-empty-state">
                <MdEvent aria-hidden="true" />
                <strong>{activeTab === ONE_TIME_TAB ? 'No one-time services' : 'No sessions yet'}</strong>
                <p>{activeTab === ONE_TIME_TAB ? 'Add a one-time service before taking attendance.' : 'Add a session date to this recurring service first.'}</p>
              </div>
            )}
          </section>

          <section className="attendance-roster" aria-label="Attendance roster">
            {!selectedService ? (
              <div className="attendance-roster-empty">
                <MdCheck aria-hidden="true" />
                <h2>Select a session</h2>
                <p>Choose an item from the service list to see the member roster.</p>
              </div>
            ) : (
              <>
                <div className="attendance-roster-header">
                  <div>
                    <span className="attendance-panel-kicker">Taking attendance</span>
                    <h2>{selectedService.name}</h2>
                    <p>{formatServiceDate(selectedService.date)}{selectedService.location ? ` · ${selectedService.location}` : ''}</p>
                  </div>
                  <div className="attendance-roster-actions">
                    <span className="attendance-present-count">{presentCount} checked in</span>
                    <button
                      type="button"
                      className="attendance-change-session"
                      onClick={() => setShowSessionPicker(true)}
                    >
                      Change session
                    </button>
                    <button
                      type="button"
                      className={`attendance-camera-toggle ${showCamera ? 'active' : ''}`}
                      onClick={() => setShowCamera((value) => !value)}
                      aria-expanded={showCamera}
                    >
                      <MdQrCode2 aria-hidden="true" />
                      {showCamera ? 'Hide scanner' : 'Use scanner'}
                    </button>
                  </div>
                </div>

                {showCamera && (
                  <div className="attendance-camera-panel">
                    <AttendanceScanner service={selectedService} onCheckinSuccess={refreshAttendance} />
                  </div>
                )}

                {checkinError && <ToastNotice message={checkinError} />}

                <div className="attendance-roster-toolbar">
                  <div className="search-box search-box-with-icon">
                    <MdSearch className="search-icon" size={18} aria-hidden="true" />
                    <input
                      type="search"
                      aria-label="Search members"
                      placeholder="Search members by name or ID"
                      value={memberSearch}
                      onChange={(event) => setMemberSearch(event.target.value)}
                      className="search-input"
                    />
                  </div>
                  <span>{filteredMembers.length} members</span>
                </div>

                {membersLoading || attendanceLoading ? (
                  <LoadingSpinner message={membersLoading ? 'Loading member roster...' : 'Loading attendance...'} compact />
                ) : loadError ? (
                  <ToastNotice message={loadError} autoDismiss={false} />
                ) : filteredMembers.length ? (
                  <div className="attendance-member-list">
                    {filteredMembers.map((member) => {
                      const record = attendanceByMemberId.get(String(member.member_id));
                      const isPresent = record?.status === 'present';
                      const isBusy = checkingInId === member.id;
                      return (
                        <div className={`attendance-member-row ${isPresent ? 'checked-in' : ''}`} key={member.id}>
                          <div className="attendance-member-avatar" aria-hidden="true">
                            {(member.full_name || '?').trim().charAt(0).toUpperCase()}
                          </div>
                          <div className="attendance-member-info">
                            <strong>{member.full_name}</strong>
                            <span>{member.member_id || 'No member ID'}{member.is_visitor ? ' · Visitor' : ''}</span>
                          </div>
                          {isPresent ? (
                            <span className="attendance-member-status">
                              <MdCheck aria-hidden="true" /> Present
                            </span>
                          ) : (
                            <button
                              type="button"
                              className="attendance-checkin-button"
                              onClick={() => handleCheckIn(member)}
                              disabled={isBusy || !member.member_id}
                              aria-label={`Check in ${member.full_name}`}
                              title={`Check in ${member.full_name}`}
                            >
                              {isBusy ? <span className="attendance-button-spinner" aria-hidden="true" /> : <MdCheck aria-hidden="true" />}
                              <span>{isBusy ? 'Checking in' : 'Check in'}</span>
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="attendance-empty-state">
                    <strong>{memberSearch ? 'No matching members' : 'No members found'}</strong>
                    <p>{memberSearch ? 'Try another name, phone number, or member ID.' : 'Add members to your church directory to take attendance.'}</p>
                  </div>
                )}
              </>
            )}
          </section>
        </div>
      )}
    </div>
  );
};

export default Scanner;
