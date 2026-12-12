import React, { createElement, useState } from 'react';
import { MdPeople, MdQrCode2, MdMessage, MdVpnKey } from 'react-icons/md';
import InvitationCodeManager from '../components/InvitationCodeManager';
import CareMessageSettings from '../components/CareMessageSettings';
import CheckinSecuritySettings from '../components/CheckinSecuritySettings';
import MemberFormSettings from '../components/MemberFormSettings';
import { PageHeading } from '../components';
import { useChurchIdentity } from '../context/ChurchIdentityContext';
import '../styles/pages.css';
import '../styles/church-website-admin.css';
import '../styles/admin-office.css';

const ChurchLogo = () => {
  const { logo } = useChurchIdentity();
  return <img src={logo} alt="" className="admin-page-heading-logo" />;
};

const InvitationCodesPage = () => {
  const [activeSection, setActiveSection] = useState('member-form');
  const sections = [
    { id: 'member-form', label: 'Member form', icon: MdPeople, component: MemberFormSettings, description: 'Configure collected member fields and choice lists.' },
    { id: 'check-in', label: 'Check-in security', icon: MdQrCode2, component: CheckinSecuritySettings, description: 'Manage the shared verification QR and church location.' },
    { id: 'care', label: 'Care messaging', icon: MdMessage, component: CareMessageSettings, description: 'Customize WhatsApp follow-up messages.' },
    { id: 'invitations', label: 'Invitations', icon: MdVpnKey, component: InvitationCodeManager, description: 'Create and manage administrator invitation codes.' },
  ];
  const selectedSection = sections.find((section) => section.id === activeSection);
  const SelectedComponent = selectedSection.component;

  return (
    <div className="page-wrapper admin-office">
      <PageHeading
        eyebrow="Administration"
        title="Admin Office"
        description="Manage member forms, invitations, check-in security, church location, and care messaging."
        icon={ChurchLogo}
      />
      <div className="website-editor-layout admin-office-layout">
        <nav className="website-editor-sections admin-office-sections" aria-label="Admin Office sections">
          {sections.map(({ id, label, icon }) => (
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
          ))}
        </nav>
        <section className="website-editor-panel admin-office-panel">
          <div className="website-editor-panel-heading">
            <div>
              <h2>{selectedSection.label}</h2>
              <p>{selectedSection.description}</p>
            </div>
          </div>
          <SelectedComponent />
        </section>
      </div>
    </div>
  );
};

export default InvitationCodesPage;
