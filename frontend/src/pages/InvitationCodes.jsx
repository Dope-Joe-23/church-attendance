import React, { createElement, useState } from 'react';
import { MdPeople, MdQrCode2, MdMessage, MdVpnKey } from 'react-icons/md';
import InvitationCodeManager from '../components/InvitationCodeManager';
import CareMessageSettings from '../components/CareMessageSettings';
import CheckinSecuritySettings from '../components/CheckinSecuritySettings';
import MemberFormSettings from '../components/MemberFormSettings';
import ResponsiveTabNavigation from '../components/ResponsiveTabNavigation';
import '../styles/pages.css';
import '../styles/church-website-admin.css';
import '../styles/admin-office.css';

const InvitationCodesPage = () => {
  const [activeSection, setActiveSection] = useState('member-form');
  const sections = [
    { id: 'member-form', label: 'Member form', icon: MdPeople, component: MemberFormSettings, description: 'Configure collected member fields and choice lists.' },
    { id: 'check-in', label: 'Check-in security', icon: MdQrCode2, component: CheckinSecuritySettings, description: 'Manage the shared verification QR and church location.' },
    { id: 'care', label: 'Care messaging', icon: MdMessage, component: CareMessageSettings, description: 'Set WhatsApp drafts for members with chronic absences.' },
    { id: 'invitations', label: 'Invitations', icon: MdVpnKey, component: InvitationCodeManager, description: 'Create and manage administrator invitation codes.' },
  ];
  const selectedSection = sections.find((section) => section.id === activeSection);
  const SelectedComponent = selectedSection.component;
  const renderSectionTab = ({ id, label, icon }) => (
    <button
      type="button"
      key={id}
      className={activeSection === id ? 'active' : ''}
      aria-current={activeSection === id ? 'page' : undefined}
      onClick={() => setActiveSection(id)}
    >
      {createElement(icon, { size: 19, 'aria-hidden': true })}
      <span>{label}</span>
    </button>
  );

  return (
    <div className="page-wrapper admin-office">
      <div className="website-editor-layout admin-office-layout">
        <ResponsiveTabNavigation
          className="website-editor-sections admin-office-sections"
          items={sections}
          activeId={activeSection}
          onSelect={setActiveSection}
          renderTab={renderSectionTab}
          ariaLabel="Admin Office sections"
        />
        <section
          className={`website-editor-panel admin-office-panel ${
            activeSection === 'member-form'
              ? 'admin-office-panel-member-form'
              : 'website-editor-panel--with-heading'
          }`}
        >
          {activeSection !== 'member-form' && (
            <div className="website-editor-panel-heading">
              <div>
                <h2>{selectedSection.label}</h2>
                <p>{selectedSection.description}</p>
              </div>
            </div>
          )}
          <SelectedComponent />
        </section>
      </div>
    </div>
  );
};

export default InvitationCodesPage;
