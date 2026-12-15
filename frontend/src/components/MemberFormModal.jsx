import React, { useState, useEffect, useRef, useCallback } from 'react';
import InlineLoadingSpinner from './InlineLoadingSpinner';
import ToastNotice from './ToastNotice';
import { useChurchIdentity } from '../context/ChurchIdentityContext';
import '../styles/components.css';

const DEPARTMENT_CHOICES = [
  { value: 'technical', label: 'Technical' },
  { value: 'media', label: 'Media' },
  { value: 'echoes_of_grace', label: 'Echoes of Grace' },
  { value: 'celestial_harmony_choir', label: 'Celestial Harmony Choir' },
  { value: 'heavenly_vibes', label: 'Heavenly Vibes' },
  { value: 'prayer_evangelism', label: 'Prayer and Evangelism' },
  { value: 'visitor_care', label: 'Visitor Care' },
  { value: 'protocol_ushering', label: 'Protocol & Ushering' },
];

const CLASS_CHOICES = [
  { value: 'no_class', label: 'No Class' },
  { value: 'airport', label: 'Airport' },
  { value: 'abesim', label: 'Abesim' },
  { value: 'old_abesim', label: 'Old Abesim' },
  { value: 'asufufu_adomako', label: 'Asufufu / Adomako' },
  { value: 'baakoniaba', label: 'Baakoniaba' },
  { value: 'berlin_top_class_1', label: 'Berlin Top class 1' },
  { value: 'berlin_top_class_2', label: 'Berlin Top class 2' },
  { value: 'penkwase_class_1', label: 'Penkwase class 1' },
  { value: 'penkwase_class_2', label: 'Penkwase class 2' },
  { value: 'mayfair', label: 'Mayfair' },
  { value: 'odumase', label: 'Odumase' },
  { value: 'new_dormaa_kotokrom', label: 'New Dormaa / Kotokrom' },
  { value: 'dumasua', label: 'Dumasua' },
  { value: 'fiapre_class_1', label: 'Fiapre Class 1' },
  { value: 'fiapre_class_2', label: 'Fiapre Class 2' },
  { value: 'magazine', label: 'Magazine' },
  { value: 'town_centre', label: 'Town Centre' },
  { value: 'newtown_estate', label: 'Newtown/Estate' },
  { value: 'distance', label: 'Distance' },
];

const COMMITTEE_CHOICES = [
  { value: 'finance', label: 'Finance' },
  { value: 'audit', label: 'Audit' },
  { value: 'project', label: 'Project' },
  { value: 'life_builders', label: 'Life Builders' },
  { value: 'health', label: 'Health' },
  { value: 'welfare', label: 'Welfare' },
  { value: 'harvest', label: 'Harvest' },
];

const SEX_CHOICES = [
  { value: 'male', label: 'Male' },
  { value: 'female', label: 'Female' },
];

const MARITAL_STATUS_CHOICES = [
  { value: 'single', label: 'Single' },
  { value: 'married', label: 'Married' },
];

const MemberFormModal = ({
  isOpen,
  isEditing,
  formData,
  onFormChange,
  onSubmit,
  onClose,
  error,
  isSubmitting = false,
}) => {
  const { churchName, location, member_form_config: memberFormConfig } = useChurchIdentity();
  const [fieldErrors, setFieldErrors] = useState({});

  const config = memberFormConfig || {};
  const enabledFields = config.enabled_fields;
  const requiredFields = config.required_fields || ['full_name', 'phone'];
  const options = config.options || {};
  const selectionModes = config.selection_modes || {};
  const customFields = (config.custom_fields || []).filter((field) => field.enabled !== false);
  const isFieldEnabled = (field) => !enabledFields || enabledFields.includes(field);
  const isFieldRequired = (field) => requiredFields.includes(field);
  const getOptions = (field, fallback) => options[field]?.length ? options[field] : fallback;
  const departmentOptions = getOptions('department', DEPARTMENT_CHOICES);
  const classOptions = getOptions('class_name', CLASS_CHOICES);
  const committeeOptions = getOptions('committee', COMMITTEE_CHOICES);

  // Validate phone: exactly 10 digits
  const validatePhone = (value) => {
    if (!value || !value.trim()) return '';
    const digits = value.replace(/\D/g, '');
    if (digits.length !== 10) {
      return `Phone must be exactly 10 digits (${digits.length} entered)`;
    }
    return '';
  };

  // Extract username part from email (strip @gmail.com)
  const getEmailUsername = (email) => {
    if (!email) return '';
    return email.replace(/@gmail\.com$/i, '');
  };

  // Build full email from username
  const buildEmail = (username) => {
    if (!username || !username.trim()) return '';
    return username.trim().toLowerCase() + '@gmail.com';
  };

  // Validate email: must end with @gmail.com
  const validateEmail = (value) => {
    if (!value || !value.trim()) return '';
    if (!value.toLowerCase().endsWith('@gmail.com')) {
      return 'Only Gmail addresses are accepted';
    }
    return '';
  };

  // Validate on change
  const handlePhoneChange = (e) => {
    const val = e.target.value;
    onFormChange({ ...formData, phone: val });
    setFieldErrors(prev => ({ ...prev, phone: validatePhone(val) }));
  };

  const handleEmailChange = (e) => {
    const username = e.target.value.replace(/@gmail\.com$/i, '').replace(/@/g, '');
    const fullEmail = buildEmail(username);
    onFormChange({ ...formData, email: fullEmail });
    setFieldErrors(prev => ({ ...prev, email: validateEmail(fullEmail) }));
  };

  // Validate all on submit
  const handleSubmitWithValidation = (e) => {
    e.preventDefault();
    const phoneErr = validatePhone(formData.phone);
    const emailErr = validateEmail(formData.email);
    setFieldErrors({ phone: phoneErr, email: emailErr });
    if (phoneErr || emailErr) return;
    onSubmit(e);
  };

  if (!isOpen) return null;

  const contactMethodMissing = !formData.is_visitor && !formData.email?.trim() && !formData.phone?.trim();

  return (
    <div className="modal-overlay" onClick={() => {
      if (!isSubmitting) onClose();
    }}>
      <div className="modal-content form-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>{isEditing ? 'Edit Member' : 'Add New Member'}</h2>
          <button className="modal-close" onClick={onClose} disabled={isSubmitting}>×</button>
        </div>

        <form className="member-form-modal" onSubmit={handleSubmitWithValidation}>
          {error && <ToastNotice message={error} />}
          {contactMethodMissing && (
            <div className="form-warning">
              ⚠️ Non-visitor members must have at least one contact method (email or phone)
            </div>
          )}

          <div className="modal-body form-body">
            {isFieldEnabled('full_name') && (
            <div className="form-group full-width">
              <label>Full Name {isFieldRequired('full_name') ? '*' : ''}</label>
              <input
                type="text"
                value={formData.full_name}
                onChange={(e) =>
                  onFormChange({ ...formData, full_name: e.target.value })
                }
                required={isFieldRequired('full_name')}
                className="input-field"
                placeholder="Enter full name"
              />
            </div>
            )}

            {isFieldEnabled('date_of_birth') && (
            <div className="form-group half-width">
              <label>Date of Birth</label>
              <input
                type="date"
                value={formData.date_of_birth || ''}
                onChange={(e) =>
                  onFormChange({ ...formData, date_of_birth: e.target.value })
                }
                className="input-field"
              />
            </div>
            )}

            {isFieldEnabled('sex') && (
            <div className="form-group half-width">
              <label>Sex</label>
              <select
                value={formData.sex || ''}
                onChange={(e) =>
                  onFormChange({ ...formData, sex: e.target.value })
                }
                className="input-field"
              >
                <option value="">Select Sex</option>
                {(options.sex?.length ? options.sex : SEX_CHOICES).map((sex) => (
                  <option key={sex.value} value={sex.value}>
                    {sex.label}
                  </option>
                ))}
              </select>
            </div>
            )}

            {isFieldEnabled('phone') && (
            <div className="form-group half-width">
              <label>Contact {isFieldRequired('phone') ? '*' : ''}</label>
              <input
                type="tel"
                value={formData.phone}
                onChange={handlePhoneChange}
                className={`input-field ${fieldErrors.phone ? 'input-error' : ''}`}
                placeholder="10-digit phone number"
                maxLength={12}
                required={isFieldRequired('phone')}
              />
              {fieldErrors.phone && (
                <span className="field-error">{fieldErrors.phone}</span>
              )}
            </div>
            )}

            {isFieldEnabled('email') && (
            <div className="form-group half-width">
              <label>Email Address {isFieldRequired('email') ? '*' : ''}</label>
              <div className="email-input-wrapper">
                <input
                  type="text"
                  value={getEmailUsername(formData.email)}
                  onChange={handleEmailChange}
                  className={`input-field email-input ${fieldErrors.email ? 'input-error' : ''}`}
                  placeholder="yourname"
                />
                <span className="email-suffix">@gmail.com</span>
              </div>
              {fieldErrors.email && (
                <span className="field-error">{fieldErrors.email}</span>
              )}
            </div>
            )}

            {isFieldEnabled('place_of_residence') && (
            <div className="form-group half-width">
              <label>Place of Residence</label>
              <input
                type="text"
                value={formData.place_of_residence || ''}
                onChange={(e) =>
                  onFormChange({ ...formData, place_of_residence: e.target.value })
                }
                className="input-field"
                placeholder="Enter place of residence"
              />
            </div>
            )}

            {isFieldEnabled('profession') && (
            <div className="form-group half-width">
              <label>Profession</label>
              <input
                type="text"
                value={formData.profession || ''}
                onChange={(e) =>
                  onFormChange({ ...formData, profession: e.target.value })
                }
                className="input-field"
                placeholder="Enter profession"
              />
            </div>
            )}

            {isFieldEnabled('department') && (
            <div className="form-group half-width">
              <label>Department</label>
              {(selectionModes.department || 'single') === 'multiple' ? (
                <div className="choice-checkboxes">
                  {departmentOptions.map((dept) => (
                    <label key={dept.value}>
                      <input
                        type="checkbox"
                        checked={(formData.department || []).includes(dept.value)}
                        onChange={(event) => {
                          const selected = Array.isArray(formData.department) ? formData.department : [];
                          onFormChange({
                            ...formData,
                            department: event.target.checked
                              ? [...selected, dept.value]
                              : selected.filter((value) => value !== dept.value),
                          });
                        }}
                      />
                      {dept.label}
                    </label>
                  ))}
                </div>
              ) : (
                <select
                  value={Array.isArray(formData.department) ? (formData.department[0] || '') : formData.department}
                  onChange={(e) => onFormChange({ ...formData, department: e.target.value })}
                  className="input-field"
                >
                  <option value="">Select Department</option>
                  {departmentOptions.map((dept) => (
                    <option key={dept.value} value={dept.value}>{dept.label}</option>
                  ))}
                </select>
              )}
            </div>
            )}

            {isFieldEnabled('class_name') && (
            <div className="form-group half-width">
              <label>Class</label>
              {(selectionModes.class_name || 'single') === 'multiple' ? (
                <div className="choice-checkboxes">
                  {classOptions.map((cls) => (
                    <label key={cls.value}>
                      <input type="checkbox" checked={(formData.class_name || []).includes(cls.value)} onChange={(event) => {
                        const selected = Array.isArray(formData.class_name) ? formData.class_name : [];
                        onFormChange({ ...formData, class_name: event.target.checked ? [...selected, cls.value] : selected.filter((value) => value !== cls.value) });
                      }} />
                      {cls.label}
                    </label>
                  ))}
                </div>
              ) : (
                <select value={Array.isArray(formData.class_name) ? (formData.class_name[0] || '') : (formData.class_name || '')} onChange={(e) => onFormChange({ ...formData, class_name: e.target.value })} className="input-field">
                  <option value="">Select Class</option>
                  {classOptions.map((cls) => <option key={cls.value} value={cls.value}>{cls.label}</option>)}
                </select>
              )}
            </div>
            )}

            {isFieldEnabled('committee') && (
            <div className="form-group half-width">
              <label>Committee</label>
              {(selectionModes.committee || 'multiple') === 'multiple' ? (
                <div className="choice-checkboxes">
                  {committeeOptions.map((com) => (
                    <label key={com.value}>
                      <input type="checkbox" checked={(formData.committee || []).includes(com.value)} onChange={(event) => {
                        const selected = Array.isArray(formData.committee) ? formData.committee : [];
                        onFormChange({ ...formData, committee: event.target.checked ? [...selected, com.value] : selected.filter((value) => value !== com.value) });
                      }} />
                      {com.label}
                    </label>
                  ))}
                </div>
              ) : (
                <select value={Array.isArray(formData.committee) ? (formData.committee[0] || '') : (formData.committee || '')} onChange={(e) => onFormChange({ ...formData, committee: e.target.value })} className="input-field">
                  <option value="">Select Committee</option>
                  {committeeOptions.map((com) => <option key={com.value} value={com.value}>{com.label}</option>)}
                </select>
              )}
            </div>
            )}

            {isFieldEnabled('marital_status') && (
            <div className="form-group half-width">
              <label>Marital Status</label>
              <select
                value={formData.marital_status || ''}
                onChange={(e) =>
                  onFormChange({ ...formData, marital_status: e.target.value })
                }
                className="input-field"
              >
                <option value="">Select Marital Status</option>
                {(options.marital_status?.length ? options.marital_status : MARITAL_STATUS_CHOICES).map((status) => (
                  <option key={status.value} value={status.value}>
                    {status.label}
                  </option>
                ))}
              </select>
            </div>
            )}

            {customFields.map((field) => {
              const value = formData.custom_data?.[field.key] ?? '';
              const updateCustomValue = (nextValue) => onFormChange({
                ...formData,
                custom_data: { ...(formData.custom_data || {}), [field.key]: nextValue },
              });
              return (
                <div className={`form-group ${field.type === 'textarea' ? 'full-width' : 'half-width'}`} key={field.key}>
                  <label>{field.label}{field.required ? ' *' : ''}</label>
                  {field.type === 'select' ? (
                    field.selection_mode === 'multiple' ? (
                      <div className="choice-checkboxes">
                        {(field.options || []).map((option) => (
                          <label key={option}>
                            <input
                              type="checkbox"
                              checked={(Array.isArray(value) ? value : []).includes(option)}
                              onChange={(event) => {
                                const selected = Array.isArray(value) ? value : [];
                                updateCustomValue(event.target.checked
                                  ? [...selected, option]
                                  : selected.filter((item) => item !== option));
                              }}
                            />
                            {option}
                          </label>
                        ))}
                      </div>
                    ) : (
                      <select
                        className="input-field"
                        value={Array.isArray(value) ? (value[0] || '') : value}
                        required={field.required}
                        onChange={(event) => updateCustomValue(event.target.value)}
                      >
                        <option value="">Select {field.label}</option>
                        {(field.options || []).map((option) => (
                          <option key={option} value={option}>{option}</option>
                        ))}
                      </select>
                    )
                  ) : field.type === 'textarea' ? (
                    <textarea
                      className="input-field"
                      value={value}
                      required={field.required}
                      onChange={(event) => updateCustomValue(event.target.value)}
                    />
                  ) : field.type === 'checkbox' ? (
                    <input
                      type="checkbox"
                      checked={Boolean(value)}
                      onChange={(event) => updateCustomValue(event.target.checked)}
                    />
                  ) : (
                    <input
                      type={field.type === 'number' ? 'number' : field.type === 'date' ? 'date' : 'text'}
                      className="input-field"
                      value={value}
                      required={field.required}
                      onChange={(event) => updateCustomValue(event.target.value)}
                    />
                  )}
                </div>
              );
            })}

            {isFieldEnabled('is_visitor') && (
            <div className="form-group full-width">
              <label>
                <input
                  type="checkbox"
                  checked={formData.is_visitor}
                  onChange={(e) =>
                    onFormChange({
                      ...formData,
                      is_visitor: e.target.checked,
                    })
                  }
                  className="checkbox-field"
                />
                Is Visitor
              </label>
            </div>
            )}

            {isFieldEnabled('baptised') && (
            <div className="form-group half-width">
              <label>
                <input
                  type="checkbox"
                  checked={formData.baptised || false}
                  onChange={(e) =>
                    onFormChange({
                      ...formData,
                      baptised: e.target.checked,
                      confirmed: e.target.checked ? formData.confirmed : false,
                    })
                  }
                  className="checkbox-field"
                />
                Baptised
              </label>
            </div>
            )}

            {isFieldEnabled('confirmed') && formData.baptised && (
              <div className="form-group half-width">
                <label>
                  <input
                    type="checkbox"
                    checked={formData.confirmed || false}
                    onChange={(e) =>
                      onFormChange({
                        ...formData,
                        confirmed: e.target.checked,
                      })
                    }
                    className="checkbox-field"
                  />
                  Confirmed
                </label>
              </div>
            )}
          </div>

          {/* QR Code for Public Registration */}
          <div className="registration-qr-section">
            <details className="qr-details">
              <summary className="qr-summary">
                📱 Public Registration QR Code
              </summary>
              <div className="qr-content">
                <p className="qr-description">
                  Print this QR code and display it at church. Members can scan it to register themselves.
                </p>
                <div className="qr-code-wrapper">
                  <img
                    src={`https://api.qrserver.com/v1/create-qr-code/?size=180x180&data=${encodeURIComponent(window.location.origin + '/register-member')}`}
                    alt="Registration QR Code"
                    className="registration-qr-image"
                    onError={(e) => {
                      e.target.style.display = 'none';
                      e.target.nextSibling.style.display = 'flex';
                    }}
                  />
                  <div className="qr-fallback" style={{ display: 'none' }}>
                    <span>QR code requires internet to generate</span>
                  </div>
                </div>
                <div className="qr-buttons">
                  <button
                    type="button"
                    className="btn btn-primary print-qr-btn"
                    onClick={() => {
                      const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=300x300&data=${encodeURIComponent(window.location.origin + '/register-member')}`;
                      const printWindow = window.open('', '_blank', 'width=400,height=500');
                      printWindow.document.write(`
                        <!DOCTYPE html>
                        <html>
                        <head>
                          <title>Registration QR Code</title>
                          <style>
                            body { font-family: Arial, sans-serif; text-align: center; padding: 30px; margin: 0; }
                            h2 { margin-bottom: 5px; color: #333; }
                            .subtitle { color: #666; margin-bottom: 20px; font-size: 14px; }
                            img { width: 250px; height: 250px; border: 2px solid #ddd; border-radius: 8px; }
                            .footer { margin-top: 20px; color: #999; font-size: 12px; }
                            @media print { body { padding: 20px; } }
                          </style>
                        </head>
                        <body>
                          <h2>Scan to Register</h2>
                          <p class="subtitle">${churchName}${location ? ` — ${location}` : ''}</p>
                          <img src="${qrUrl}" alt="Registration QR Code" onload="setTimeout(()=>window.print(), 500)" />
                          <p class="footer">Scan this code with your phone camera to register as a member</p>
                        </body>
                        </html>
                      `);
                      printWindow.document.close();
                    }}
                  >
                    🖨️ Print QR Code
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary download-qr-btn"
                    onClick={() => {
                      const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=300x300&data=${encodeURIComponent(window.location.origin + '/register-member')}`;
                      const link = document.createElement('a');
                      link.href = qrUrl;
                      link.download = 'registration_qr_code.png';
                      document.body.appendChild(link);
                      link.click();
                      document.body.removeChild(link);
                    }}
                  >
                    ⬇️ Download PNG
                  </button>
                </div>
              </div>
            </details>
          </div>

          <div className="modal-footer form-footer">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={onClose}
              disabled={isSubmitting}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="btn btn-success"
              disabled={isSubmitting}
              aria-busy={isSubmitting}
            >
              {isSubmitting && <InlineLoadingSpinner />}
              {isSubmitting ? `${isEditing ? 'Updating' : 'Creating'} Member...` : `${isEditing ? 'Update' : 'Create'} Member`}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default MemberFormModal;
