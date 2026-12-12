import React, { useEffect, useState } from 'react';
import { churchSiteApi } from '../services/churchSiteApi';
import { useChurchIdentity } from '../context/ChurchIdentityContext';
import InlineLoadingSpinner from './InlineLoadingSpinner';
import '../styles/member-form-settings.css';

const standardFields = [
  ['full_name', 'Full name'],
  ['date_of_birth', 'Date of birth'],
  ['sex', 'Sex'],
  ['phone', 'Phone'],
  ['email', 'Email'],
  ['place_of_residence', 'Place of residence'],
  ['profession', 'Profession'],
  ['department', 'Department'],
  ['class_name', 'Class'],
  ['committee', 'Committee'],
  ['marital_status', 'Marital status'],
  ['is_visitor', 'Visitor status'],
  ['baptised', 'Baptised'],
  ['confirmed', 'Confirmed'],
];

const choiceFields = [
  ['department', 'Department choices'],
  ['class_name', 'Class choices'],
  ['committee', 'Committee choices'],
  ['sex', 'Sex choices'],
  ['marital_status', 'Marital status choices'],
];

const emptyConfig = {
  enabled_fields: [],
  required_fields: [],
  options: {},
  selection_modes: {},
  custom_fields: [],
};

const MemberFormSettings = () => {
  const { refreshIdentity } = useChurchIdentity();
  const [draft, setDraft] = useState(null);
  const [config, setConfig] = useState(emptyConfig);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [activeSubsection, setActiveSubsection] = useState('fields');

  useEffect(() => {
    let active = true;
    churchSiteApi.getEditorContent()
      .then((response) => {
        if (!active) return;
        setDraft(response.draft);
        setConfig({
          ...emptyConfig,
          ...(response.draft.member_form_config || {}),
        });
      })
      .catch((loadError) => {
        if (active) setError(loadError.response?.data?.detail || 'Could not load member form settings.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  const updateConfig = (updater) => {
    setConfig((current) => updater(current));
    setMessage('');
  };

  const toggleField = (field, checked) => {
    updateConfig((current) => ({
      ...current,
      enabled_fields: checked
        ? [...new Set([...(current.enabled_fields || []), field])]
        : (current.enabled_fields || []).filter((item) => item !== field),
    }));
  };

  const toggleRequired = (field, checked) => {
    updateConfig((current) => ({
      ...current,
      required_fields: checked
        ? [...new Set([...(current.required_fields || []), field])]
        : (current.required_fields || []).filter((item) => item !== field),
    }));
  };

  const updateChoice = (field, index, property, value) => {
    updateConfig((current) => ({
      ...current,
      options: {
        ...(current.options || {}),
        [field]: (current.options?.[field] || []).map((option, optionIndex) => (
          optionIndex === index ? { ...option, [property]: value } : option
        )),
      },
    }));
  };

  const addChoice = (field) => {
    updateConfig((current) => {
      const choices = current.options?.[field] || [];
      return {
        ...current,
        options: {
          ...(current.options || {}),
          [field]: [...choices, { value: `choice_${choices.length + 1}`, label: 'New choice' }],
        },
      };
    });
  };

  const removeChoice = (field, index) => {
    updateConfig((current) => ({
      ...current,
      options: {
        ...(current.options || {}),
        [field]: (current.options?.[field] || []).filter((_, optionIndex) => optionIndex !== index),
      },
    }));
  };

  const setSelectionMode = (field, mode) => {
    updateConfig((current) => ({
      ...current,
      selection_modes: {
        ...(current.selection_modes || {}),
        [field]: mode,
      },
    }));
  };

  const saveConfig = async () => {
    if (!draft) return;
    setSaving(true);
    setError('');
    setMessage('');
    try {
      const updated = await churchSiteApi.saveDraft({ ...draft, member_form_config: config });
      await churchSiteApi.publish();
      await refreshIdentity();
      setDraft(updated.draft);
      setMessage('Member form settings saved and published.');
    } catch (saveError) {
      setError(saveError.response?.data?.detail || 'Could not save member form settings.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <section className="card member-form-settings">
        <InlineLoadingSpinner /> Loading member form settings...
      </section>
    );
  }

  return (
    <section className="card member-form-settings">
      <header className="member-form-settings-header">
        <div>
          <p className="member-form-settings-eyebrow">Member form</p>
          <h2>Customize member data collection</h2>
          <p>Control what is collected by staff and through public registration.</p>
        </div>
        <button type="button" className="member-form-save" onClick={saveConfig} disabled={saving}>
          {saving ? <><InlineLoadingSpinner /> Saving...</> : 'Save & publish'}
        </button>
      </header>

      {message && <div className="member-form-success" role="status">{message}</div>}
      {error && <div className="member-form-error" role="alert">{error}</div>}

      <nav className="member-form-subtabs" aria-label="Member form settings">
        <button type="button" className={activeSubsection === 'fields' ? 'active' : ''} onClick={() => setActiveSubsection('fields')}>
          Standard fields
          <span>{standardFields.length}</span>
        </button>
        <button type="button" className={activeSubsection === 'choices' ? 'active' : ''} onClick={() => setActiveSubsection('choices')}>
          Choice lists
          <span>{choiceFields.length}</span>
        </button>
        <button type="button" className={activeSubsection === 'custom' ? 'active' : ''} onClick={() => setActiveSubsection('custom')}>
          Custom fields
          <span>{(config.custom_fields || []).length}</span>
        </button>
      </nav>

      {activeSubsection === 'fields' && (
        <section className="member-form-subsection">
          <div className="member-form-section-heading">
            <div>
              <h3>Standard fields</h3>
              <p>Choose fields to display and whether staff or visitors must complete them.</p>
            </div>
            <div className="member-form-column-labels" aria-hidden="true">
              <span>Show</span>
              <span>Required</span>
            </div>
          </div>
          <div className="member-form-field-grid">
            {standardFields.map(([field, label]) => (
              <div className="member-form-field-row" key={field}>
                <strong>{label}</strong>
                <label className="member-form-toggle">
                  <input
                    type="checkbox"
                    checked={(config.enabled_fields || []).includes(field)}
                    onChange={(event) => toggleField(field, event.target.checked)}
                  />
                  <span aria-hidden="true" />
                  <em>Show</em>
                </label>
                <label className="member-form-toggle">
                  <input
                    type="checkbox"
                    checked={(config.required_fields || []).includes(field)}
                    onChange={(event) => toggleRequired(field, event.target.checked)}
                  />
                  <span aria-hidden="true" />
                  <em>Required</em>
                </label>
              </div>
            ))}
          </div>
        </section>
      )}

      {activeSubsection === 'choices' && (
        <section className="member-form-subsection">
          <div className="member-form-section-heading">
            <div>
              <h3>Choice lists</h3>
              <p>Rename existing options, add choices, or change whether one or several values can be selected.</p>
            </div>
          </div>
          <div className="member-form-choice-grid">
            {choiceFields.map(([field, label]) => (
              <div className="member-form-choice-card" key={field}>
                <div className="member-form-choice-header">
                  <h4>{label}</h4>
                  <label>
                    <span>Selection mode</span>
                    <select
                      value={config.selection_modes?.[field] || 'single'}
                      onChange={(event) => setSelectionMode(field, event.target.value)}
                    >
                      <option value="single">Single choice</option>
                      <option value="multiple">Multiple choices</option>
                    </select>
                  </label>
                </div>
                <div className="member-form-choice-column-labels">
                  <span>Display label</span>
                  <span>Stored value</span>
                  <span aria-hidden="true">Action</span>
                </div>
                {(config.options?.[field] || []).map((option, index) => (
                  <div className="member-form-choice-row" key={`${option.value}-${index}`}>
                    <input
                      value={option.label}
                      aria-label={`${label} display label ${index + 1}`}
                      onChange={(event) => updateChoice(field, index, 'label', event.target.value)}
                    />
                    <input
                      value={option.value}
                      aria-label={`${label} stored value ${index + 1}`}
                      onChange={(event) => updateChoice(field, index, 'value', event.target.value)}
                    />
                    <button type="button" onClick={() => removeChoice(field, index)} aria-label={`Remove ${option.label}`}>
                      Remove
                    </button>
                  </div>
                ))}
                <button type="button" className="member-form-add-choice" onClick={() => addChoice(field)}>
                  + Add choice
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {activeSubsection === 'custom' && (
        <section className="member-form-subsection">
          <div className="member-form-section-heading">
            <div>
              <h3>Custom fields</h3>
              <p>Add church-specific questions and choose how they should be answered.</p>
            </div>
            <button
              type="button"
              className="member-form-add-choice"
              onClick={() => updateConfig((current) => ({
                ...current,
                custom_fields: [
                  ...(current.custom_fields || []),
                  {
                    key: `custom_${Date.now()}`,
                    label: 'New field',
                    type: 'text',
                    required: false,
                    enabled: true,
                    selection_mode: 'single',
                    options: [],
                  },
                ],
              }))}
            >
              + Add custom field
            </button>
          </div>

          {(config.custom_fields || []).length === 0 && (
            <div className="member-form-empty">
              <strong>No custom fields yet</strong>
              <p>Add a field if your church needs to collect something beyond the standard rows.</p>
            </div>
          )}

          {(config.custom_fields || []).map((field, index) => (
            <div className="member-form-custom-row" key={field.key}>
          <input
            value={field.label || ''}
            aria-label="Custom field label"
            onChange={(event) => updateConfig((current) => ({
              ...current,
              custom_fields: current.custom_fields.map((item, itemIndex) => (
                itemIndex === index ? { ...item, label: event.target.value } : item
              )),
            }))}
          />
          <input
            value={field.key || ''}
            aria-label="Custom field key"
            onChange={(event) => updateConfig((current) => ({
              ...current,
              custom_fields: current.custom_fields.map((item, itemIndex) => (
                itemIndex === index ? { ...item, key: event.target.value } : item
              )),
            }))}
          />
          <select
            value={field.type || 'text'}
            aria-label="Custom field type"
            onChange={(event) => updateConfig((current) => ({
              ...current,
              custom_fields: current.custom_fields.map((item, itemIndex) => (
                itemIndex === index ? { ...item, type: event.target.value } : item
              )),
            }))}
          >
            <option value="text">Text</option>
            <option value="textarea">Long text</option>
            <option value="number">Number</option>
            <option value="date">Date</option>
            <option value="select">Choice list</option>
            <option value="checkbox">Checkbox</option>
          </select>
          {field.type === 'select' && (
            <>
              <select
                value={field.selection_mode || 'single'}
                aria-label="Custom field selection mode"
                onChange={(event) => updateConfig((current) => ({
                  ...current,
                  custom_fields: current.custom_fields.map((item, itemIndex) => (
                    itemIndex === index ? { ...item, selection_mode: event.target.value } : item
                  )),
                }))}
              >
                <option value="single">Single choice</option>
                <option value="multiple">Multiple choices</option>
              </select>
              <input
                value={(field.options || []).join(', ')}
                aria-label="Custom field choices"
                placeholder="Choices separated by commas"
                onChange={(event) => updateConfig((current) => ({
                  ...current,
                  custom_fields: current.custom_fields.map((item, itemIndex) => (
                    itemIndex === index
                      ? { ...item, options: event.target.value.split(',').map((choice) => choice.trim()).filter(Boolean) }
                      : item
                  )),
                }))}
              />
            </>
          )}
          <label>
            <input
              type="checkbox"
              checked={Boolean(field.required)}
              onChange={(event) => updateConfig((current) => ({
                ...current,
                custom_fields: current.custom_fields.map((item, itemIndex) => (
                  itemIndex === index ? { ...item, required: event.target.checked } : item
                )),
              }))}
            />
            Required
          </label>
          <button
            type="button"
            className="member-form-remove"
            onClick={() => updateConfig((current) => ({
              ...current,
              custom_fields: current.custom_fields.filter((_, itemIndex) => itemIndex !== index),
            }))}
          >
            Remove
          </button>
        </div>
      ))}
        </section>
      )}
    </section>
  );
};

export default MemberFormSettings;
