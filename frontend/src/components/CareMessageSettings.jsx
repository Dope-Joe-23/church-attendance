import React, { useEffect, useState } from 'react';
import { memberApi } from '../services/api';
import InlineLoadingSpinner from './InlineLoadingSpinner';
import LoadingSpinner from './LoadingSpinner';
import ToastNotice from './ToastNotice';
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
      <div className="card-body">
        <section className="admin-checkin-panel">
          {error && <ToastNotice message={error} />}
          {success && <ToastNotice message={success} type="success" />}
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
                Placeholders: {'{first_name}'}, {'{full_name}'}, {'{member_id}'},
                {' {church_name}'}, {'{absence_count}'}, {'{threshold}'}.
              </p>
              <p className="checkin-qr-hint">
                Opens in this device’s WhatsApp account. Review before sending; drafts aren’t logged.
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
