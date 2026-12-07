import React from 'react';
import InvitationCodeManager from '../components/InvitationCodeManager';
import CareMessageSettings from '../components/CareMessageSettings';
import CheckinSecuritySettings from '../components/CheckinSecuritySettings';
import { PageHeading } from '../components';
import wisLogo from '../assets/wis_logo.jpg';
import '../styles/pages.css';

const ChurchLogo = () => <img src={wisLogo} alt="" className="admin-page-heading-logo" />;

const InvitationCodesPage = () => {
  return (
    <div className="page-wrapper">
      <PageHeading
        eyebrow="Administration"
        title="Admin Office"
        description="Manage invitations, check-in security, church location, and care messaging."
        icon={ChurchLogo}
      />
      <CheckinSecuritySettings />
      <CareMessageSettings />
      <InvitationCodeManager />
    </div>
  );
};

export default InvitationCodesPage;
