import React, { useState, useEffect } from 'react';
import apiClient from '../services/apiClient';
import authService from '../services/authService';
import InlineLoadingSpinner from './InlineLoadingSpinner';
import { LoadingSpinner } from './index';
import ToastNotice from './ToastNotice';
import '../styles/pages.css';

const InvitationCodeManager = () => {
  const [codes, setCodes] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  
  // Form states
  const [formMode, setFormMode] = useState('single'); // single or bulk
  const [singleForm, setSingleForm] = useState({
    email: '',
    expires_at: '',
    role: 'staff'
  });
  const [bulkForm, setBulkForm] = useState({
    count: 5,
    expires_at: '',
    emails: '',
    role: 'staff'
  });
  
  // Filters
  const [filterMode, setFilterMode] = useState('all'); // all, active, used

  // Load codes
  useEffect(() => {
    // Only load codes if user has authentication token
    if (authService.getToken()) {
      loadCodes();
    }
  }, [filterMode]);

  const loadCodes = async () => {
    setLoading(true);
    try {
      let endpoint = '/members/invitations/';
      
      if (filterMode === 'active') {
        endpoint = '/members/invitations/active/';
      } else if (filterMode === 'used') {
        endpoint = '/members/invitations/used/';
      }

      const response = await apiClient.get(endpoint);
      // Handle both array and paginated responses
      const codesList = Array.isArray(response.data) ? response.data : (response.data.results || []);
      setCodes(codesList);
      setError('');
    } catch (err) {
      const errorMsg = err.response?.status === 401 
        ? 'Authentication required. Please log in again.' 
        : `Failed to load codes: ${err.response?.data?.error || err.message}`;
      setError(errorMsg);
      setCodes([]); // Set empty array on error
      console.error('Load codes error:', err);
    } finally {
      setLoading(false);
    }
  };

  const generateDate = (days = 7) => {
    const date = new Date();
    date.setDate(date.getDate() + days);
    return date.toISOString().slice(0, 16);
  };

  const handleGenerateSingle = async (e) => {
    e.preventDefault();
    setLoading(true);

    try {
      const response = await apiClient.post('/members/invitations/', {
        email: singleForm.email || null,
        expires_at: singleForm.expires_at,
        role: singleForm.role
      });

      setSuccess(`Code generated: ${response.data.code}`);
      setSingleForm({ email: '', expires_at: '', role: 'staff' });
      loadCodes();
      
      setTimeout(() => setSuccess(''), 5000);
    } catch (err) {
      setError(`Failed to generate code: ${err.response?.data?.error || err.message}`);
    } finally {
      setLoading(false);
    }
  };

  const handleGenerateBulk = async (e) => {
    e.preventDefault();
    setLoading(true);

    try {
      const emails = bulkForm.emails
        .split('\n')
        .map(e => e.trim())
        .filter(e => e);

      const response = await apiClient.post('/members/invitations/generate_bulk/', {
        count: parseInt(bulkForm.count),
        expires_at: bulkForm.expires_at,
        emails: emails.length > 0 ? emails : undefined,
        role: bulkForm.role
      });

      setSuccess(`${response.data.count} codes generated successfully`);
      setBulkForm({ count: 5, expires_at: '', emails: '', role: 'staff' });
      loadCodes();
      
      setTimeout(() => setSuccess(''), 5000);
    } catch (err) {
      setError(`Failed to generate codes: ${err.response?.data?.error || err.message}`);
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteCode = async (codeId) => {
    if (!window.confirm('Delete this invitation code?')) return;

    try {
      await apiClient.delete(`/members/invitations/${codeId}/`);
      setSuccess('Code deleted');
      loadCodes();
      setTimeout(() => setSuccess(''), 3000);
    } catch (err) {
      setError(`Failed to delete code: ${err.message}`);
    }
  };

  const copyToClipboard = (text) => {
    navigator.clipboard.writeText(text);
    setSuccess('Copied to clipboard!');
    setTimeout(() => setSuccess(''), 2000);
  };

  const formatDate = (dateString) => {
    return new Date(dateString).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  };

  const getStatusBadge = (code) => {
    if (code.used) {
      return <span className="badge badge-success">Used</span>;
    }
    if (!code.is_valid) {
      return <span className="badge badge-danger">Expired</span>;
    }
    return <span className="badge badge-info">Active</span>;
  };

  return (
    <div className="invitation-manager">
      {error && <ToastNotice message={error} />}
      {success && (
        <ToastNotice
          message={success}
          type="success"
          autoDismiss={!success.startsWith('Code generated:')}
        />
      )}

      <div className="manager-grid">
        {/* Generation Form */}
        <div className="card generation-card">
          <div className="card-header">
            <h2>Create Codes</h2>
          </div>
          <div className="card-body">
            {/* Mode Toggle */}
            <div className="mode-toggle">
              <button
                className={`toggle-btn ${formMode === 'single' ? 'active' : ''}`}
                onClick={() => setFormMode('single')}
              >
                Single Code
              </button>
              <button
                className={`toggle-btn ${formMode === 'bulk' ? 'active' : ''}`}
                onClick={() => setFormMode('bulk')}
              >
                Bulk Codes
              </button>
            </div>

            {/* Single Code Form */}
            {formMode === 'single' && (
              <form onSubmit={handleGenerateSingle} className="form-section">
                <div className="form-group">
                  <label htmlFor="email">Email Address (Optional)</label>
                  <input
                    id="email"
                    type="email"
                    value={singleForm.email}
                    onChange={(e) => setSingleForm({ ...singleForm, email: e.target.value })}
                    placeholder="person@example.com (optional)"
                    className="form-control"
                  />
                  <small className="form-text text-muted">
                    Restrict the code to one email address when needed.
                  </small>
                </div>

                <div className="form-group">
                  <label htmlFor="single_role">Account Role *</label>
                  <select
                    id="single_role"
                    value={singleForm.role}
                    onChange={(e) => setSingleForm({ ...singleForm, role: e.target.value })}
                    className="form-control"
                  >
                    <option value="staff">Staff</option>
                    <option value="admin">Admin</option>
                  </select>
                </div>

                <div className="form-group">
                  <label htmlFor="expires_at">Expires At *</label>
                  <input
                    id="expires_at"
                    type="datetime-local"
                    value={singleForm.expires_at}
                    onChange={(e) => setSingleForm({ ...singleForm, expires_at: e.target.value })}
                    className="form-control"
                    required
                  />
                </div>

                <div className="form-group">
                  <button type="button" className="quick-btn" onClick={() => setSingleForm({ ...singleForm, expires_at: generateDate(7) })}>
                    7 days
                  </button>
                  <button type="button" className="quick-btn" onClick={() => setSingleForm({ ...singleForm, expires_at: generateDate(14) })}>
                    14 days
                  </button>
                  <button type="button" className="quick-btn" onClick={() => setSingleForm({ ...singleForm, expires_at: generateDate(30) })}>
                    30 days
                  </button>
                </div>

                <button type="submit" className="btn btn-primary" disabled={loading || !singleForm.expires_at}>
                  {loading ? (
                    <> <InlineLoadingSpinner /> Generating...</>
                  ) : 'Generate Code'}
                </button>
              </form>
            )}

            {/* Bulk Code Form */}
            {formMode === 'bulk' && (
              <form onSubmit={handleGenerateBulk} className="form-section">
                <div className="form-group">
                  <label htmlFor="count">Number of Codes *</label>
                  <input
                    id="count"
                    type="number"
                    min="1"
                    max="100"
                    value={bulkForm.count}
                    onChange={(e) => setBulkForm({ ...bulkForm, count: parseInt(e.target.value) })}
                    className="form-control"
                    required
                  />
                </div>

                <div className="form-group">
                  <label htmlFor="emails">Email Addresses (Optional)</label>
                  <textarea
                    id="emails"
                    value={bulkForm.emails}
                    onChange={(e) => setBulkForm({ ...bulkForm, emails: e.target.value })}
                    placeholder="one@example.com&#10;two@example.com&#10;three@example.com"
                    className="form-control"
                    rows="5"
                  />
                  <small className="form-text text-muted">
                    Add one email per line, or leave empty for unrestricted codes.
                  </small>
                </div>

                <div className="form-group">
                  <label htmlFor="bulk_role">Account Role *</label>
                  <select
                    id="bulk_role"
                    value={bulkForm.role}
                    onChange={(e) => setBulkForm({ ...bulkForm, role: e.target.value })}
                    className="form-control"
                  >
                    <option value="staff">Staff</option>
                    <option value="admin">Admin</option>
                  </select>
                </div>

                <div className="form-group">
                  <label htmlFor="bulk_expires_at">Expires At *</label>
                  <input
                    id="bulk_expires_at"
                    type="datetime-local"
                    value={bulkForm.expires_at}
                    onChange={(e) => setBulkForm({ ...bulkForm, expires_at: e.target.value })}
                    className="form-control"
                    required
                  />
                </div>

                <div className="form-group">
                  <button type="button" className="quick-btn" onClick={() => setBulkForm({ ...bulkForm, expires_at: generateDate(7) })}>
                    7 days
                  </button>
                  <button type="button" className="quick-btn" onClick={() => setBulkForm({ ...bulkForm, expires_at: generateDate(14) })}>
                    14 days
                  </button>
                  <button type="button" className="quick-btn" onClick={() => setBulkForm({ ...bulkForm, expires_at: generateDate(30) })}>
                    30 days
                  </button>
                </div>

                <button type="submit" className="btn btn-primary" disabled={loading || !bulkForm.expires_at}>
                  {loading ? (
                    <> <InlineLoadingSpinner /> Generating...</>
                  ) : `Generate ${bulkForm.count} Codes`}
                </button>
              </form>
            )}
          </div>
        </div>

        {/* Codes Display */}
        <div className="card codes-card">
          <div className="card-header">
            <h2>Invitation Codes</h2>
            <div className="filter-buttons">
              <button
                className={`filter-btn ${filterMode === 'all' ? 'active' : ''}`}
                onClick={() => setFilterMode('all')}
              >
                All ({codes.length})
              </button>
              <button
                className={`filter-btn ${filterMode === 'active' ? 'active' : ''}`}
                onClick={() => setFilterMode('active')}
              >
                Active
              </button>
              <button
                className={`filter-btn ${filterMode === 'used' ? 'active' : ''}`}
                onClick={() => setFilterMode('used')}
              >
                Used
              </button>
            </div>
          </div>
          <div className="card-body">
            {loading && filterMode === 'all' && (
              <div style={{ padding: '40px 0' }}>
                <LoadingSpinner message="Loading invitation codes..." />
              </div>
            )}

            {!loading && (!Array.isArray(codes) || codes.length === 0) ? (
              <div className="empty-state">
                <p>No invitation codes found</p>
                <small>Create a code when someone needs account access.</small>
              </div>
            ) : (
              <div className="codes-table">
                <table>
                  <thead>
                    <tr>
                      <th>Code</th>
                      <th>Email</th>
                      <th>Role</th>
                      <th>Status</th>
                      <th>Expires</th>
                      <th>Created By</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {Array.isArray(codes) && codes.map((code) => (
                      <tr key={code.id} className={code.used ? 'used' : ''}>
                        <td className="code-cell">
                          <code>{code.code}</code>
                          <button
                            type="button"
                            className="copy-btn"
                            onClick={() => copyToClipboard(code.code)}
                            title="Copy code"
                          >
                            📋
                          </button>
                        </td>
                        <td>{code.email || '-'}</td>
                        <td>{code.role === 'admin' ? 'Admin' : 'Staff'}</td>
                        <td>{getStatusBadge(code)}</td>
                        <td>
                          <small>{formatDate(code.expires_at)}</small>
                        </td>
                        <td>{code.created_by_username}</td>
                        <td>
                          {!code.used && code.is_valid && (
                            <button
                              type="button"
                              className="btn-small btn-danger"
                              onClick={() => handleDeleteCode(code.id)}
                            >
                              Delete
                            </button>
                          )}
                          {code.used && (
                            <small className="text-muted">Used by {code.used_by_username}</small>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Additional Info */}
      <div className="card info-card">
        <div className="card-header">
          <h3>How Invitations Work</h3>
        </div>
        <div className="card-body">
          <ol className="info-list">
            <li><strong>Create:</strong> Generate one code or a batch of codes.</li>
            <li><strong>Share:</strong> Send codes only to approved users.</li>
            <li><strong>Register:</strong> Users enter the code during registration.</li>
            <li><strong>Track:</strong> Used codes show who registered and when.</li>
          </ol>
          
          <h4>Tips</h4>
          <ul className="tips-list">
            <li>💡 Set expiration dates (7-30 days typical)</li>
            <li>💡 Restrict codes to emails for extra security</li>
            <li>💡 Bulk generate for mass onboarding</li>
            <li>💡 Codes automatically expire - no manual cleanup needed</li>
            <li>💡 View "Used" tab to audit who registered</li>
          </ul>
        </div>
      </div>
    </div>
  );
};

export default InvitationCodeManager;
