import { createElement, useEffect, useMemo, useState } from 'react';
import {
  MdCampaign,
  MdCheck,
  MdEvent,
  MdInfo,
  MdPalette,
  MdPhotoLibrary,
  MdPublic,
  MdStore,
} from 'react-icons/md';
import { ChurchSiteView } from './ChurchWebsite';
import { churchSiteApi } from '../services/churchSiteApi';
import InlineLoadingSpinner from '../components/InlineLoadingSpinner';
import LoadingSpinner from '../components/LoadingSpinner';
import ToastNotice from '../components/ToastNotice';
import ResponsiveTabNavigation from '../components/ResponsiveTabNavigation';
import { useChurchIdentity } from '../context/ChurchIdentityContext';
import '../styles/church-website-admin.css';

const editorSections = [
  { id: 'identity', label: 'Church identity', icon: MdPublic },
  { id: 'welcome', label: 'Welcome section', icon: MdInfo },
  { id: 'programs', label: 'Programs', icon: MdEvent },
  { id: 'gallery', label: 'Photo gallery', icon: MdPhotoLibrary },
  { id: 'announcements', label: 'Announcements', icon: MdCampaign },
  { id: 'story', label: 'History & beliefs', icon: MdInfo },
  { id: 'shop', label: 'Church shop', icon: MdStore },
  { id: 'style', label: 'Contact & style', icon: MdPalette },
];

const sectionDescriptions = {
  identity: 'Set the name and details visitors see throughout your website.',
  welcome: 'Write a warm introduction and choose an optional hero image or video.',
  programs: 'Share upcoming gatherings, services, and special programs with photos.',
  gallery: 'Choose photos that show the life and community of your church.',
  announcements: 'Post timely updates for your church community.',
  story: 'Tell visitors about your history and statement of faith.',
  shop: 'Show featured items or connect visitors to your external shop.',
  style: 'Choose your colors and make it easy to contact your church.',
};

const fieldGroups = {
  identity: [
    { name: 'church_name', label: 'Church name', required: true },
    { name: 'tagline', label: 'Tagline' },
    { name: 'location', label: 'City or location' },
    { name: 'logo_url', label: 'Church logo', type: 'image', hint: 'Upload a JPEG, PNG, or WebP image, or paste a public image URL.' },
  ],
  welcome: [
    { name: 'hero_title', label: 'Welcome headline', required: true },
    { name: 'hero_body', label: 'Welcome message', type: 'textarea', rows: 4 },
    { name: 'hero_image_url', label: 'Hero background image', type: 'image', hint: 'Upload a JPEG, PNG, or WebP image, or paste a public image URL.' },
    { name: 'hero_video_url', label: 'Hero background video', type: 'video', hint: 'Upload an MP4 or WebM up to 50 MB, or paste a direct public video URL. Videos play muted and loop; the hero image remains as a fallback.' },
    { name: 'hero_slides', label: 'Hero slideshow images', type: 'image-list', hint: 'Add two or more images to rotate automatically in the hero section.' },
  ],
  story: [
    { name: 'history_image_url', label: 'Our story image', type: 'image', hint: 'Optional photo displayed beside your church history.' },
    { name: 'history', label: 'Church history', type: 'textarea', rows: 6 },
    { name: 'statement_of_faith', label: 'Statement of faith', type: 'textarea', rows: 6 },
  ],
  shop: [
    { name: 'shop_url', label: 'External shop URL', type: 'url', hint: 'Visitors will be sent to this address to browse or buy.' },
    { name: 'shop_intro', label: 'Shop introduction', type: 'textarea', rows: 3 },
  ],
  style: [
    { name: 'address', label: 'Church address', type: 'textarea', rows: 2 },
    { name: 'contact_phone', label: 'Phone number', type: 'tel' },
    { name: 'contact_email', label: 'Contact email', type: 'email' },
    { name: 'facebook_url', label: 'Facebook page', type: 'url' },
    { name: 'youtube_url', label: 'YouTube channel', type: 'url' },
    { name: 'primary_color', label: 'Primary brand color', type: 'color' },
    { name: 'accent_color', label: 'Accent color', type: 'color' },
  ],
};

const repeatableGroups = {
  programs: {
    title: 'Upcoming programs',
    itemLabel: 'Program',
    addLabel: 'Add program',
    fieldName: 'programs',
    template: { title: '', date: '', time: '', location: '', description: '' },
    fields: [
      { name: 'title', label: 'Program name', required: true },
      { name: 'date', label: 'Date' },
      { name: 'time', label: 'Time' },
      { name: 'location', label: 'Location' },
      { name: 'description', label: 'Details', type: 'textarea', rows: 3 },
      { name: 'image_url', label: 'Event photo', type: 'image', hint: 'Optional photo displayed on the event card.' },
    ],
  },
  announcements: {
    title: 'Announcements',
    itemLabel: 'Announcement',
    addLabel: 'Add announcement',
    fieldName: 'announcements',
    template: { title: '', body: '', date: '' },
    fields: [
      { name: 'title', label: 'Announcement title', required: true },
      { name: 'date', label: 'Date or label' },
      { name: 'body', label: 'Message', type: 'textarea', rows: 4 },
      { name: 'image_url', label: 'Announcement photo', type: 'image' },
    ],
  },
  gallery: {
    title: 'Church photo gallery',
    itemLabel: 'Photo',
    addLabel: 'Add photo',
    fieldName: 'gallery_items',
    template: { image_url: '', caption: '' },
    fields: [
      { name: 'image_url', label: 'Gallery photo', type: 'image', required: true },
      { name: 'caption', label: 'Caption' },
    ],
  },
  shop: {
    title: 'Featured items',
    itemLabel: 'Featured item',
    addLabel: 'Add featured item',
    fieldName: 'shop_items',
    template: { name: '', description: '', image_url: '', url: '' },
    fields: [
      { name: 'name', label: 'Item name', required: true },
      { name: 'description', label: 'Short description' },
      { name: 'image_url', label: 'Item image', type: 'image' },
      { name: 'url', label: 'Item link', type: 'url', hint: 'Optional. The shop URL is used when this is blank.' },
    ],
  },
};

const getErrorMessage = (error) => {
  const data = error.response?.data;
  if (typeof data?.detail === 'string') return data.detail;
  if (data && typeof data === 'object') {
    const firstError = Object.values(data).flat(Infinity).find((value) => typeof value === 'string');
    if (firstError) return firstError;
  }
  return 'The website could not be updated. Please try again.';
};

const WebsiteField = ({ field, value, onChange, onUpload, onUploadVideo }) => {
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [uploadWarning, setUploadWarning] = useState('');
  const imageUrl = value || '';
  const videoUrl = value || '';

  const updateImage = (nextValue) => {
    setUploadWarning('');
    onChange(nextValue);
  };

  const uploadImage = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      setUploadError('Images must be 10 MB or smaller.');
      return;
    }

    setIsUploading(true);
    setUploadError('');
    setUploadWarning('');
    try {
      const uploaded = await onUpload(file);
      updateImage(uploaded.url);
      setUploadWarning(uploaded.warning || '');
    } catch (error) {
      console.error('Unable to upload church website image:', error);
      setUploadError(getErrorMessage(error));
    } finally {
      setIsUploading(false);
    }
  };

  const uploadVideo = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (file.size > 50 * 1024 * 1024) {
      setUploadError('Videos must be 50 MB or smaller.');
      return;
    }

    setIsUploading(true);
    setUploadError('');
    setUploadWarning('');
    try {
      const uploaded = await onUploadVideo(file);
      onChange(uploaded.url);
      setUploadWarning(uploaded.warning || '');
    } catch (error) {
      console.error('Unable to upload hero background video:', error);
      setUploadError(getErrorMessage(error));
    } finally {
      setIsUploading(false);
    }
  };

  if (field.type === 'video') {
    return (
      <div className="website-editor-field website-editor-video-field">
        <span>{field.label}</span>
        <div className="website-editor-video-control">
          {videoUrl ? (
            <video
              className="website-editor-video-preview"
              src={videoUrl}
              controls
              preload="metadata"
              aria-label={`${field.label} preview`}
            />
          ) : (
            <div className="website-editor-video-placeholder">No video selected</div>
          )}
          <div className="website-editor-image-actions">
            <label className="website-editor-upload-button">
              {isUploading ? 'Uploading…' : 'Upload video'}
              <input
                type="file"
                accept="video/mp4,video/webm"
                disabled={isUploading}
                onChange={uploadVideo}
              />
            </label>
            {videoUrl && (
              <button type="button" className="website-editor-remove" onClick={() => onChange('')}>
                Remove video
              </button>
            )}
          </div>
          <input
            type="url"
            aria-label={`${field.label} URL`}
            value={videoUrl}
            onChange={(event) => onChange(event.target.value)}
            placeholder="Or paste a direct public video URL"
          />
        </div>
        {field.hint && <small>{field.hint}</small>}
        {uploadError && <ToastNotice message={uploadError} />}
        {uploadWarning && <ToastNotice message={uploadWarning} type="warning" />}
      </div>
    );
  }

  if (field.type === 'image-list') {
    const slides = Array.isArray(value) ? value : [];
    const uploadSlide = async (event) => {
      const file = event.target.files?.[0];
      event.target.value = '';
      if (!file) return;
      if (file.size > 10 * 1024 * 1024) {
        setUploadError('Images must be 10 MB or smaller.');
        return;
      }
      setIsUploading(true);
      setUploadError('');
      setUploadWarning('');
      try {
        const uploaded = await onUpload(file);
        onChange([...slides, uploaded.url]);
        setUploadWarning(uploaded.warning || '');
      } catch (error) {
        console.error('Unable to upload hero slideshow image:', error);
        setUploadError(getErrorMessage(error));
      } finally {
        setIsUploading(false);
      }
    };

    return (
      <div className="website-editor-field website-editor-image-list-field">
        <span>{field.label}</span>
        <div className="website-editor-image-list">
          {slides.map((slideUrl, index) => (
            <div className="website-editor-image-list-item" key={`${slideUrl}-${index}`}>
              <img src={slideUrl} alt={`Hero slide ${index + 1}`} />
              <input
                type="url"
                aria-label={`Hero slide ${index + 1} URL`}
                value={slideUrl}
                onChange={(event) => onChange(
                  slides.map((url, slideIndex) => (slideIndex === index ? event.target.value : url)),
                )}
              />
              <button
                type="button"
                className="website-editor-remove"
                onClick={() => onChange(slides.filter((_, slideIndex) => slideIndex !== index))}
              >
                Remove
              </button>
            </div>
          ))}
        </div>
        {slides.length < 12 && (
          <label className="website-editor-upload-button">
            {isUploading ? 'Uploading…' : '+ Add slideshow image'}
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              disabled={isUploading}
              onChange={uploadSlide}
            />
          </label>
        )}
        {field.hint && <small>{field.hint}</small>}
        {uploadError && <ToastNotice message={uploadError} />}
        {uploadWarning && <ToastNotice message={uploadWarning} type="warning" />}
      </div>
    );
  }

  if (field.type === 'image') {
    return (
      <div className="website-editor-field website-editor-image-field">
        <span>{field.label}{field.required && <b aria-hidden="true"> *</b>}</span>
        <div className="website-editor-image-control">
          {imageUrl ? (
            <img className="website-editor-image-preview" src={imageUrl} alt={`${field.label} preview`} />
          ) : (
            <div className="website-editor-image-placeholder">
              <MdPhotoLibrary aria-hidden="true" />
              <span>No image selected</span>
            </div>
          )}
          <div className="website-editor-image-actions">
            <label className="website-editor-upload-button">
              {isUploading ? 'Uploading…' : 'Upload image'}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                disabled={isUploading}
                onChange={uploadImage}
              />
            </label>
            {imageUrl && (
              <button type="button" className="website-editor-remove" onClick={() => updateImage('')}>
                Remove image
              </button>
            )}
          </div>
          <input
            type="url"
            aria-label={`${field.label} URL`}
            value={imageUrl}
            onChange={(event) => updateImage(event.target.value)}
            placeholder="Or paste a public image URL"
          />
        </div>
        {field.hint && <small>{field.hint}</small>}
        {uploadError && <ToastNotice message={uploadError} />}
        {uploadWarning && <ToastNotice message={uploadWarning} type="warning" />}
      </div>
    );
  }

  return (
    <label className={`website-editor-field ${field.type === 'color' ? 'color-field' : ''}`}>
      <span>{field.label}{field.required && <b aria-hidden="true"> *</b>}</span>
      {field.type === 'textarea' ? (
        <textarea
          rows={field.rows || 3}
          value={value ?? ''}
          required={field.required}
          onChange={(event) => onChange(event.target.value)}
        />
      ) : (
        <input
          type={field.type || 'text'}
          value={value ?? ''}
          required={field.required}
          onChange={(event) => onChange(event.target.value)}
        />
      )}
      {field.hint && <small>{field.hint}</small>}
    </label>
  );
};

const ChurchWebsiteAdmin = () => {
  const { refreshIdentity } = useChurchIdentity();
  const [draft, setDraft] = useState(null);
  const [activeSection, setActiveSection] = useState('identity');
  const [isPreviewing, setIsPreviewing] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isPublishing, setIsPublishing] = useState(false);
  const [savedSnapshot, setSavedSnapshot] = useState('');
  const [publishedAt, setPublishedAt] = useState(null);
  const [statusMessage, setStatusMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');

  const hasChanges = useMemo(
    () => draft && JSON.stringify(draft) !== savedSnapshot,
    [draft, savedSnapshot],
  );

  useEffect(() => {
    let active = true;
    churchSiteApi.getEditorContent()
      .then((response) => {
        if (!active) return;
        setDraft(response.draft);
        setPublishedAt(response.published_at);
        setSavedSnapshot(JSON.stringify(response.draft));
      })
      .catch((error) => {
        console.error('Unable to load church website settings:', error);
        if (active) setErrorMessage(getErrorMessage(error));
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => { active = false; };
  }, []);

  const updateField = (field, value) => {
    setDraft((current) => ({ ...current, [field]: value }));
    setStatusMessage('');
  };


  const updateItem = (field, index, key, value) => {
    setDraft((current) => ({
      ...current,
      [field]: current[field].map((item, itemIndex) => (
        itemIndex === index ? { ...item, [key]: value } : item
      )),
    }));
    setStatusMessage('');
  };

  const addItem = (field, template) => {
    setDraft((current) => ({ ...current, [field]: [...current[field], { ...template }] }));
    setStatusMessage('');
  };

  const removeItem = (field, index) => {
    setDraft((current) => ({
      ...current,
      [field]: current[field].filter((_, itemIndex) => itemIndex !== index),
    }));
    setStatusMessage('');
  };

  const uploadImage = (file) => churchSiteApi.uploadImage(file);
  const uploadVideo = (file) => churchSiteApi.uploadVideo(file);

  const saveDraft = async () => {
    setIsSaving(true);
    setErrorMessage('');
    setStatusMessage('');
    try {
      const response = await churchSiteApi.saveDraft(draft);
      setDraft(response.draft);
      setSavedSnapshot(JSON.stringify(response.draft));
      setStatusMessage('Draft saved. Your live website has not changed.');
    } catch (error) {
      console.error('Unable to save church website draft:', error);
      setErrorMessage(getErrorMessage(error));
    } finally {
      setIsSaving(false);
    }
  };

  const publishWebsite = async () => {
    setIsPublishing(true);
    setErrorMessage('');
    setStatusMessage('');
    try {
      const saved = await churchSiteApi.saveDraft(draft);
      setDraft(saved.draft);
      setSavedSnapshot(JSON.stringify(saved.draft));
      const published = await churchSiteApi.publish();
      setPublishedAt(published.published_at);
      await refreshIdentity();
      setStatusMessage('Your church website is now live.');
    } catch (error) {
      console.error('Unable to publish church website:', error);
      setErrorMessage(getErrorMessage(error));
    } finally {
      setIsPublishing(false);
    }
  };

  if (isPreviewing && draft) {
    return <ChurchSiteView content={draft} preview onExitPreview={() => setIsPreviewing(false)} />;
  }

  if (isLoading) {
    return <LoadingSpinner message="Loading website editor..." />;
  }

  if (!draft) {
    return (
      <div className="website-editor-state">
        <h1>Website editor unavailable</h1>
        <p>{errorMessage || 'Website settings could not be loaded.'}</p>
        <p>Sign in with a church account to edit or publish website content.</p>
      </div>
    );
  }

  const selectedSection = editorSections.find((section) => section.id === activeSection);
  const repeatable = repeatableGroups[activeSection];
  const sectionFields = fieldGroups[activeSection] || [];
  const renderEditorTab = ({ id, label, icon: Icon }) => (
    <button
      type="button"
      key={id}
      className={activeSection === id ? 'active' : ''}
      aria-current={activeSection === id ? 'step' : undefined}
      onClick={() => setActiveSection(id)}
    >
      {createElement(Icon, { size: 19, 'aria-hidden': true })}
      <span>{label}</span>
    </button>
  );

  return (
    <div className="website-editor">
      <header className="website-editor-header">
        <div className="website-editor-actions">
          <button type="button" className="website-editor-button secondary" onClick={() => setIsPreviewing(true)}>
            Preview
          </button>
          <button
            type="button"
            className="website-editor-button secondary"
            onClick={saveDraft}
            disabled={!hasChanges || isSaving || isPublishing}
          >
            {isSaving ? (
              <> <InlineLoadingSpinner /> Saving…</>
            ) : 'Save draft'}
          </button>
          <button
            type="button"
            className="website-editor-button primary"
            onClick={publishWebsite}
            disabled={isSaving || isPublishing}
          >
            {isPublishing ? (
              <> <InlineLoadingSpinner /> Publishing…</>
            ) : 'Publish website'}
          </button>
        </div>
      </header>

      <div className="website-editor-status" aria-live="polite">
        <span className={hasChanges ? 'unsaved' : 'saved'}>
          {hasChanges ? 'Unsaved changes' : <><MdCheck aria-hidden="true" /> Draft saved</>}
        </span>
        {publishedAt && <span>Last published {new Date(publishedAt).toLocaleString()}</span>}
        {statusMessage && <ToastNotice message={statusMessage} type="success" />}
        {errorMessage && <ToastNotice message={errorMessage} autoDismiss={false} />}
      </div>

      <div className="website-editor-layout">
        <ResponsiveTabNavigation
          className="website-editor-sections"
          items={editorSections}
          activeId={activeSection}
          onSelect={setActiveSection}
          renderTab={renderEditorTab}
          ariaLabel="Website editor sections"
          desktopFooter={(
            <div className="website-editor-tip">
              <strong>Not live yet</strong>
              <p>Save your changes as a draft, preview them, then publish when you're ready.</p>
            </div>
          )}
        />

        <section className="website-editor-panel website-editor-panel--with-heading">
          <div className="website-editor-panel-heading">
            <div>
              <h2>{selectedSection.label}</h2>
              <p>{sectionDescriptions[activeSection]}</p>
            </div>
          </div>

          {repeatable ? (
            <div className="website-editor-repeatable">
              <div className="website-editor-list-heading">
                <h3>{repeatable.title}</h3>
                <button type="button" className="website-editor-button secondary" onClick={() => addItem(repeatable.fieldName, repeatable.template)}>
                  + {repeatable.addLabel}
                </button>
              </div>
              {draft[repeatable.fieldName].length === 0 && (
                <div className="website-editor-empty">Nothing added yet. Add an item to include it on your public page.</div>
              )}
              {draft[repeatable.fieldName].map((item, index) => (
                <fieldset className="website-editor-item" key={`${activeSection}-${index}`}>
                  <legend>{repeatable.itemLabel} {index + 1}</legend>
                  {repeatable.fields.map((field) => (
                    <WebsiteField
                      key={field.name}
                      field={field}
                      value={item[field.name]}
                      onChange={(value) => updateItem(repeatable.fieldName, index, field.name, value)}
                      onUpload={uploadImage}
                      onUploadVideo={uploadVideo}
                    />
                  ))}
                  <button type="button" className="website-editor-remove" onClick={() => removeItem(repeatable.fieldName, index)}>
                    Remove item
                  </button>
                </fieldset>
              ))}
            </div>
          ) : (
            <div className="website-editor-fields">
              {sectionFields.map((field) => (
                <WebsiteField
                  key={field.name}
                  field={field}
                  value={draft[field.name]}
                  onChange={(value) => updateField(field.name, value)}
                  onUpload={uploadImage}
                  onUploadVideo={uploadVideo}
                />
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};

export default ChurchWebsiteAdmin;
