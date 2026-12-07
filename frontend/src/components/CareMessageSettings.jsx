import React, { useEffect, useState } from 'react';
import { memberApi } from '../services/api';
import InlineLoadingSpinner from './InlineLoadingSpinner';
import LoadingSpinner from './LoadingSpinner';
import '../styles/checkin.css';

const CareMessageSettings = () => {
  const [messageTemplate, setMessageTemplate] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    let active = true;

    memberApi.getCareMessageConfiguration()
      .then((configuration) => {
        if (active) setMessageTemplate(configuration.message_template);
      })
      .catch((requestError) => {
        if (active) {
          setError(
            requestError.response?.data?.message_template?.[0]
            || requestError.response?.data?.detail
            || requestError.response?.data?.error
            || 'Could not load the WhatsApp follow-up message.',
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const saveTemplate = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    setSuccess('');

    try {
      const saved = await memberApi.updateCareMessageConfiguration({
        message_template: messageTemplate,
      });
      setMessageTemplate(saved.message_template);
      setSuccess('WhatsApp follow-up message saved.');
    } catch (requestError) {
      setError(
        requestError.response?.data?.message_template?.[0]
        || requestError.response?.data?.detail
        || requestError.response?.data?.error
        || 'Could not save the WhatsApp follow-up message.',
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="card admin-checkin-settings">
      <div className="card-header">
        <h2>Care WhatsApp Message</h2>
      </div>
      <div className="card-body">
        <section className="admin-checkin-panel">
          <h3>Chronic absentee follow-up</h3>
          <p>
            Set the message used when a care team member presses the WhatsApp icon on a
            chronic absentee’s card. WhatsApp opens with the member’s number and this
            personalized message ready for review.
          </p>
          {error && <div className="checkin-alert checkin-alert-error" role="alert">{error}</div>}
          {success && <div className="checkin-alert checkin-alert-success" role="status">{success}</div>}
          {loading ? (
            <LoadingSpinner message="Loading care message..." />
          ) : (
            <form className="care-message-form" onSubmit={saveTemplate}>
              <label htmlFor="care-message-template">Message template</label>
              <textarea
                id="care-message-template"
                value={messageTemplate}
                onChange={(event) => setMessageTemplate(event.target.value)}
                maxLength={1500}
                rows={7}
                required
                disabled={saving}
              />
              <p className="checkin-qr-hint">
                Available placeholders: {'{first_name}'}, {'{full_name}'}, {'{member_id}'},
                {' {church_name}'}, {'{absence_count}'}, and {'{threshold}'}.
                Review the draft and press Send in WhatsApp to contact the member.
              </p>
              <p className="checkin-qr-hint">
                The sending account is the WhatsApp account currently open on this device.
                To message as the church, use the church’s WhatsApp Business account.
                Opening a draft does not send or log a contact.
              </p>
              <button type="submit" className="btn btn-primary" disabled={saving}>
                {saving ? <><InlineLoadingSpinner /> Saving…</> : 'Save care message'}
              </button>
            </form>
          )}
        </section>
      </div>
    </section>
  );
};

export default CareMessageSettings;
