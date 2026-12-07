import React, { useCallback, useEffect, useState } from 'react';
import {
  MdCall,
  MdEditNote,
  MdEmail,
  MdFavoriteBorder,
  MdHistory,
  MdRefresh,
  MdSearch,
  MdSms,
} from 'react-icons/md';
import { FaWhatsapp } from 'react-icons/fa';
import { LoadingSpinner, PageHeading } from '../components';
import InlineLoadingSpinner from '../components/InlineLoadingSpinner';
import LogContactModal from '../components/LogContactModal';
import MemberDetailsModal from '../components/MemberDetailsModal';
import { memberApi } from '../services/api';
import apiClient from '../services/apiClient';
import store from '../context/store';
import '../styles/care-dashboard-new.css';

const CareDashboard = () => {
  const [members, setMembers] = useState([]);
  const [threshold, setThreshold] = useState(10);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [loadingMemberId, setLoadingMemberId] = useState(null);
  const [openingWhatsAppMemberId, setOpeningWhatsAppMemberId] = useState(null);
  const [selectedMember, setSelectedMember] = useState(null);
  const [showMemberModal, setShowMemberModal] = useState(false);
  const [contactMember, setContactMember] = useState(null);
  const [showContactModal, setShowContactModal] = useState(false);

  const fetchMembers = useCallback(async () => {
    setLoading(true);
    setLoadError('');

    try {
      const response = await apiClient.get('/members/with_ten_absences/');
      setMembers(response.data.members || []);
      setThreshold(response.data.threshold || 10);
    } catch (error) {
      console.error('Error fetching chronic absentees:', error);
      setMembers([]);
      setLoadError(
        error.response?.data?.error || 'Unable to load the chronic absentee list.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    Promise.resolve().then(fetchMembers);
  }, [fetchMembers]);

  const filteredMembers = members.filter((member) => {
    const query = searchQuery.trim().toLowerCase();
    return !query
      || (member.full_name || '').toLowerCase().includes(query)
      || (member.member_id || '').toLowerCase().includes(query);
  });

  const openContactModal = (member) => {
    setShowMemberModal(false);
    setContactMember(member);
    setShowContactModal(true);
  };

  const closeContactModal = () => {
    setShowContactModal(false);
    setContactMember(null);
  };

  const handleViewAttendance = async (member) => {
    setLoadingMemberId(member.id);
    try {
      const response = await apiClient.get(`/members/${member.id}/`);
      setSelectedMember(response.data);
      setShowMemberModal(true);
    } catch (error) {
      console.error('Error fetching member attendance details:', error);
      store.showNotification(
        error.response?.data?.detail || 'Unable to load this member’s attendance history.',
        'error'
      );
    } finally {
      setLoadingMemberId(null);
    }
  };

  const handleOpenCareWhatsApp = async (member) => {
    if (!member.phone?.trim()) {
      store.showNotification(
        `Add a phone number to ${member.full_name}'s profile before opening WhatsApp.`,
        'error',
      );
      return;
    }

    const whatsappWindow = window.open('about:blank', '_blank');
    if (!whatsappWindow) {
      store.showNotification('Allow pop-ups to open WhatsApp for this member.', 'error');
      return;
    }

    whatsappWindow.opener = null;
    whatsappWindow.document.title = 'Preparing WhatsApp message';
    whatsappWindow.document.body.textContent = 'Preparing your message…';
    setOpeningWhatsAppMemberId(member.id);
    try {
      const response = await memberApi.prepareCareWhatsAppDraft(member.id);
      if (!whatsappWindow.closed) {
        const isMobileDevice = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
        whatsappWindow.location.href = isMobileDevice
          ? response.whatsapp_url
          : response.whatsapp_web_url;
      }
      store.showNotification(
        'WhatsApp opened with a draft. Review it and press Send; log the contact afterward if sent.',
        'success',
      );
    } catch (error) {
      whatsappWindow.close();
      store.showNotification(
        error.response?.data?.error || 'Unable to prepare the WhatsApp message.',
        'error',
      );
    } finally {
      setOpeningWhatsAppMemberId(null);
    }
  };

  return (
    <div className="care-dashboard-new care-absentee-dashboard">
      <PageHeading
        eyebrow="Pastoral care"
        title="Chronic absentees"
        description={`Members absent from each of the ${threshold} most recent dated sessions.`}
        icon={MdFavoriteBorder}
        actions={(
          <button
            type="button"
            className="btn btn-secondary"
            onClick={fetchMembers}
            disabled={loading}
          >
            {loading ? <InlineLoadingSpinner /> : <MdRefresh aria-hidden="true" />}
            Refresh
          </button>
        )}
      />

      {loading ? (
        <LoadingSpinner message="Loading chronic absentees..." compact />
      ) : loadError ? (
        <div className="care-absentee-state care-absentee-error" role="alert">
          <p>{loadError}</p>
          <button type="button" className="btn btn-secondary" onClick={fetchMembers}>
            Try again
          </button>
        </div>
      ) : (
        <>
          <div className="care-absentee-toolbar">
            <p aria-live="polite">
              <strong>{members.length}</strong>
              {' '}
              {members.length === 1 ? 'member needs' : 'members need'} follow-up
            </p>
            <label className="care-absentee-search">
              <MdSearch size={19} aria-hidden="true" />
              <input
                type="search"
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                placeholder="Search name or member ID"
                aria-label="Search chronic absentees"
              />
            </label>
          </div>

          {filteredMembers.length === 0 ? (
            <div className="care-absentee-state">
              <p>
                {members.length === 0
                  ? `No members have missed all ${threshold} most recent dated sessions.`
                  : 'No absentees match your search.'}
              </p>
            </div>
          ) : (
            <div className="care-absentee-list">
              {filteredMembers.map((member) => {
                const phone = member.phone?.trim();
                const dialablePhone = phone?.replace(/[^\d+]/g, '');

                return (
                  <article className="care-absentee-card" key={member.id}>
                    <div className="care-absentee-member">
                      <div className="care-absentee-name">
                        <h2>{member.full_name}</h2>
                        <span>{member.member_id}</span>
                      </div>
                      <span className="care-absence-pill">
                        Absent {threshold} sessions
                      </span>
                      <div className="care-absentee-contact">
                        {phone && <span>{phone}</span>}
                        {member.email && <span>{member.email}</span>}
                        {!phone && !member.email && <span>No contact details available</span>}
                      </div>
                    </div>

                    <div className="care-absentee-actions" aria-label={`Actions for ${member.full_name}`}>
                      <button
                        type="button"
                        className={`care-absentee-action care-absentee-whatsapp${dialablePhone ? '' : ' care-absentee-whatsapp-missing'}`}
                        onClick={() => handleOpenCareWhatsApp(member)}
                        disabled={openingWhatsAppMemberId === member.id}
                        title={dialablePhone
                          ? `Prepare WhatsApp follow-up to ${member.full_name}`
                          : `Add a phone number to ${member.full_name}'s profile to use WhatsApp`}
                        aria-label={dialablePhone
                          ? `Prepare WhatsApp follow-up to ${member.full_name}`
                          : `WhatsApp unavailable for ${member.full_name}; add a phone number`}
                      >
                        {openingWhatsAppMemberId === member.id
                          ? <InlineLoadingSpinner />
                          : <FaWhatsapp aria-hidden="true" />}
                      </button>
                      {dialablePhone && (
                        <>
                          <a
                            className="care-absentee-action"
                            href={`tel:${dialablePhone}`}
                            title={`Call ${member.full_name}`}
                            aria-label={`Call ${member.full_name}`}
                          >
                            <MdCall aria-hidden="true" />
                          </a>
                          <a
                            className="care-absentee-action"
                            href={`sms:${dialablePhone}`}
                            title={`Text ${member.full_name}`}
                            aria-label={`Text ${member.full_name}`}
                          >
                            <MdSms aria-hidden="true" />
                          </a>
                        </>
                      )}
                      {member.email && (
                        <a
                          className="care-absentee-action"
                          href={`mailto:${member.email}`}
                          title={`Email ${member.full_name}`}
                          aria-label={`Email ${member.full_name}`}
                        >
                          <MdEmail aria-hidden="true" />
                        </a>
                      )}
                      <button
                        type="button"
                        className="care-absentee-action"
                        onClick={() => openContactModal(member)}
                        title={`Log contact with ${member.full_name}`}
                        aria-label={`Log contact with ${member.full_name}`}
                      >
                        <MdEditNote aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className="care-absentee-action"
                        onClick={() => handleViewAttendance(member)}
                        disabled={loadingMemberId === member.id}
                        title={`View ${member.full_name}'s attendance history`}
                        aria-label={`View ${member.full_name}'s attendance history`}
                      >
                        {loadingMemberId === member.id
                          ? <InlineLoadingSpinner />
                          : <MdHistory aria-hidden="true" />}
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}

      <MemberDetailsModal
        isOpen={showMemberModal}
        member={selectedMember}
        onClose={() => setShowMemberModal(false)}
        onOpenLogContact={openContactModal}
      />
      <LogContactModal
        isOpen={showContactModal}
        member={contactMember}
        onClose={closeContactModal}
        onContactLogged={fetchMembers}
      />
    </div>
  );
};

export default CareDashboard;
