import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import jsQR from 'jsqr';
import { publicCheckinApi } from '../services/api';
import InlineLoadingSpinner from '../components/InlineLoadingSpinner';
import LoadingSpinner from '../components/LoadingSpinner';
import { useChurchIdentity } from '../context/ChurchIdentityContext';
import '../styles/checkin.css';

const formatDate = (date) => {
  if (!date) return '—';
  const d = new Date(`${date}T00:00:00`);
  return d.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
};

const formatTime = (time) => {
  if (!time) return '—';
  return new Date(`2000-01-01T${time}`).toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
  });
};

const getDeviceLocation = () => new Promise((resolve, reject) => {
  if (!navigator.geolocation) {
    reject(new Error('Location is not available in this browser. Please ask an attendant for help.'));
    return;
  }

  navigator.geolocation.getCurrentPosition(
    ({ coords }) => resolve({
      latitude: coords.latitude,
      longitude: coords.longitude,
    }),
    (error) => {
      const message = error.code === error.PERMISSION_DENIED
        ? 'Location permission is required to check in. Enable it or ask an attendant for help.'
        : error.code === error.TIMEOUT
          ? 'Getting your location timed out. Try again or ask an attendant for help.'
          : 'Unable to determine your location. Try again or ask an attendant for help.';
      reject(new Error(message));
    },
    { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 },
  );
});

const PublicCheckIn = () => {
  const { logo, churchName, location } = useChurchIdentity();
  const { token } = useParams();
  const [info, setInfo] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [selectedMember, setSelectedMember] = useState(null);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [cameraError, setCameraError] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState(null);
  const searchInputRef = useRef(null);
  const searchDropdownRef = useRef(null);
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);
  const scanFrameRef = useRef(null);
  const processingScanRef = useRef(false);

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      setLoading(true);
      setLoadError(null);
      try {
        const data = await publicCheckinApi.getInfo(token);
        if (!cancelled) setInfo(data);
      } catch (err) {
        if (!cancelled) {
          setInfo(null);
          setLoadError(err.response?.data?.error || 'Unable to load this check-in page. Please try again.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    load();
    return () => { cancelled = true; };
  }, [token]);

  useEffect(() => {
    const query = searchQuery.trim();
    if (!info || selectedMember || query.length < 2) return undefined;

    let cancelled = false;
    const timer = setTimeout(async () => {
      setSearchLoading(true);
      try {
        const data = await publicCheckinApi.getInfo(token, null, query);
        if (!cancelled) setSearchResults(data.search_results || []);
      } catch {
        if (!cancelled) setSearchResults([]);
      } finally {
        if (!cancelled) setSearchLoading(false);
      }
    }, 300);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [searchQuery, token, info, selectedMember]);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (searchDropdownRef.current && !searchDropdownRef.current.contains(event.target) &&
          !searchInputRef.current?.contains(event.target)) {
        setSearchResults([]);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleSubmit = useCallback(async (verificationCode) => {
    if (!selectedMember || !verificationCode || processingScanRef.current) return;
    processingScanRef.current = true;
    setScannerOpen(false);
    setCameraError(null);
    setSubmitting(true);
    setResult(null);
    try {
      const location = await getDeviceLocation();
      const data = await publicCheckinApi.checkIn(
        token,
        selectedMember.member_id,
        verificationCode,
        location,
      );
      if (data.success) {
        setResult({
          success: true,
          title: "You're checked in!",
          message: data.message || 'Attendance recorded successfully.',
        });
        setSearchQuery('');
        setSearchResults([]);
        setSelectedMember(null);
      } else {
        setResult({
          success: false,
          title: 'Not checked in',
          message: data.message || data.error || 'Unable to check in.',
        });
      }
    } catch (err) {
      setResult({
        success: false,
        title: 'Unable to check in',
        message:
          err.response?.data?.error ||
          err.response?.data?.message ||
          err.response?.data?.detail ||
          err.message ||
          'Something went wrong. Please try again.',
      });
    } finally {
      processingScanRef.current = false;
      setSubmitting(false);
    }
  }, [selectedMember, token]);

  useEffect(() => {
    if (!scannerOpen || !selectedMember) return undefined;
    let cancelled = false;
    let videoElement = null;

    const startScanner = async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error('Camera access is not available in this browser.');
        }
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' },
        });
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        streamRef.current = stream;
        const video = videoRef.current;
        const canvas = canvasRef.current;
        if (!video || !canvas) throw new Error('Unable to start the QR scanner.');

        videoElement = video;
        video.srcObject = stream;
        await video.play();
        video.scrollIntoView({ behavior: 'smooth', block: 'center' });
        const context = canvas.getContext('2d', { willReadFrequently: true });

        const scanFrame = () => {
          if (cancelled || !video.videoWidth || video.readyState < video.HAVE_ENOUGH_DATA) {
            if (!cancelled) scanFrameRef.current = requestAnimationFrame(scanFrame);
            return;
          }
          canvas.width = video.videoWidth;
          canvas.height = video.videoHeight;
          context.drawImage(video, 0, 0, canvas.width, canvas.height);
          const imageData = context.getImageData(0, 0, canvas.width, canvas.height);
          const code = jsQR(imageData.data, imageData.width, imageData.height, {
            inversionAttempts: 'dontInvert',
          });
          if (code?.data && !processingScanRef.current) {
            handleSubmit(code.data);
            return;
          }
          scanFrameRef.current = requestAnimationFrame(scanFrame);
        };
        scanFrameRef.current = requestAnimationFrame(scanFrame);
      } catch (err) {
        if (!cancelled) {
          setCameraError(err.message || 'Unable to access the camera. Check camera permissions and try again.');
          setScannerOpen(false);
        }
      }
    };

    startScanner();
    return () => {
      cancelled = true;
      if (scanFrameRef.current) cancelAnimationFrame(scanFrameRef.current);
      scanFrameRef.current = null;
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      if (videoElement) videoElement.srcObject = null;
    };
  }, [scannerOpen, selectedMember, handleSubmit]);

  const handleSelectMember = (member) => {
    setSelectedMember(member);
    setSearchQuery(member.full_name);
    setSearchResults([]);
    setResult(null);
    setCameraError(null);
    setScannerOpen(true);
  };

  const handleReset = () => {
    setResult(null);
    setCameraError(null);
    setSelectedMember(null);
    setSearchQuery('');
    setSearchResults([]);
    setScannerOpen(false);
  };

  const service = info?.service || null;
  const showForm = info && info.valid && info.checkin_open && !info.attendance_taken;

  return (
    <div className="public-checkin-page">
      <div className="checkin-card">
        <div className="checkin-card-header">
          <span className="church-badge"><img src={logo} alt="" style={{height: '14px', verticalAlign: 'middle', marginRight: '4px', borderRadius: '2px'}} /> {churchName}</span>
          <h1>Self Check-In</h1>
          <p>Find your profile, then scan the church verification QR</p>
        </div>

        <div className="checkin-card-body">
          {loading && <div className="checkin-loading"><LoadingSpinner message="Loading service details..." compact /></div>}

          {!loading && loadError && (
            <div className="checkin-error-state">
              <div style={{ fontSize: '2.4rem' }}>📵</div>
              <h2>Check-in unavailable</h2>
              <p>{loadError}</p>
            </div>
          )}

          {!loading && info && info.valid === false && (
            <div className="checkin-error-state">
              <div style={{ fontSize: '2.4rem' }}>⚠️</div>
              <h2>Invalid check-in code</h2>
              <p>{info.error || 'This QR code is no longer valid. Please scan the code posted at the church.'}</p>
            </div>
          )}

          {!loading && info && info.valid && service && (
            <>
              <h2 className="checkin-service-name">{service.name}</h2>
              <div className="checkin-service-meta">
                <div className="checkin-meta-item full-width">
                  <span className="label">Date</span>
                  <span className="value">{formatDate(service.date)}</span>
                </div>
                <div className="checkin-meta-item">
                  <span className="label">Starts</span>
                  <span className="value">{formatTime(service.start_time)}</span>
                </div>
                <div className="checkin-meta-item">
                  <span className="label">Ends</span>
                  <span className="value">{formatTime(service.end_time)}</span>
                </div>
                {service.location && (
                  <div className="checkin-meta-item full-width">
                    <span className="label">Location</span>
                    <span className="value">📍 {service.location}</span>
                  </div>
                )}
              </div>

              {info.attendance_taken ? (
                <div className="checkin-status-pill checkin-status-taken">
                  ✋ Attendance has already been recorded for this service
                </div>
              ) : info.checkin_open ? (
                <div className="checkin-status-pill checkin-status-open">🟢 Check-in is open</div>
              ) : (
                <div className="checkin-status-pill checkin-status-closed">🕐 {info.checkin_message}</div>
              )}

              {showForm && (
                <>
                  {result && (
                    <div className={`checkin-alert ${result.success ? 'checkin-alert-success' : 'checkin-alert-error'}`}>
                      {result.success && <div className="checkin-success-badge">✅</div>}
                      <strong>{result.title}</strong>
                      <div>{result.message}</div>
                    </div>
                  )}

                  {!result?.success && (
                    <div className="checkin-tab-content">
                      <label htmlFor="checkin-member-search">Search by name or Member ID</label>
                      <div className="checkin-search-wrapper" ref={searchDropdownRef}>
                        <input
                          ref={searchInputRef}
                          id="checkin-member-search"
                          type="text"
                          className="checkin-id-input"
                          placeholder="Enter your name or Member ID"
                          value={searchQuery}
                          onChange={(event) => {
                            const nextQuery = event.target.value;
                            setSearchQuery(nextQuery);
                            setSelectedMember(null);
                            setResult(null);
                            if (nextQuery.trim().length < 2) {
                              setSearchResults([]);
                              setSearchLoading(false);
                            }
                          }}
                          disabled={submitting}
                          autoComplete="off"
                          autoFocus
                        />
                        {searchLoading && (
                          <div className="checkin-search-status">
                            <InlineLoadingSpinner /> Searching...
                          </div>
                        )}
                        {!searchLoading && searchResults.length > 0 && (
                          <div className="checkin-search-dropdown">
                            {searchResults.map((member) => (
                              <button
                                key={member.member_id}
                                type="button"
                                className={`checkin-search-item ${selectedMember?.member_id === member.member_id ? 'selected' : ''}`}
                                onClick={() => handleSelectMember(member)}
                              >
                                <span className="checkin-search-item-avatar">👤</span>
                                <div className="checkin-search-item-info">
                                  <span className="checkin-search-item-name">{member.full_name}</span>
                                  <span className="checkin-search-item-id">{member.member_id}</span>
                                </div>
                              </button>
                            ))}
                          </div>
                        )}
                        {!searchLoading && searchQuery.trim().length >= 2 && searchResults.length === 0 && (
                          <div className="checkin-search-status checkin-search-empty">
                            No members found matching "{searchQuery}"
                          </div>
                        )}
                      </div>

                      {selectedMember && (
                        <div className="checkin-confirm">
                          <div className="checkin-confirm-avatar">👤</div>
                          <div className="checkin-confirm-text">
                            <p className="checkin-confirm-question">Selected profile</p>
                            <p className="checkin-confirm-name">{selectedMember.full_name}</p>
                            <p className="checkin-confirm-note">ID: {selectedMember.member_id}</p>
                          </div>
                        </div>
                      )}

                      {cameraError && (
                        <div className="checkin-alert checkin-alert-error" role="alert">{cameraError}</div>
                      )}

                      {selectedMember && (
                        <>
                          <p className="checkin-form-hint">
                            Scan the shared verification QR posted at the church, then allow location access to confirm you are nearby. Your camera opens automatically after profile selection.
                          </p>
                          {scannerOpen ? (
                            <div className="member-verification-scanner">
                              <video ref={videoRef} autoPlay playsInline muted aria-label="Verification QR scanner" />
                              <canvas ref={canvasRef} hidden />
                              <button
                                type="button"
                                className="checkin-another-btn"
                                onClick={() => setScannerOpen(false)}
                              >
                                Close scanner
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              className="checkin-submit-btn"
                              disabled={submitting}
                              onClick={() => {
                                setCameraError(null);
                                setScannerOpen(true);
                              }}
                            >
                              {submitting ? (
                                <> <InlineLoadingSpinner /> Checking in…</>
                              ) : 'Open verification scanner'}
                            </button>
                          )}
                        </>
                      )}
                      {!selectedMember && (
                        <p className="checkin-form-hint">
                          Search by your name or any part of your Member ID, then select your profile.
                        </p>
                      )}
                    </div>
                  )}

                  {result?.success && (
                    <button type="button" className="checkin-another-btn" onClick={handleReset}>
                      Check in another member
                    </button>
                  )}
                </>
              )}

              {info.valid && !info.checkin_open && !info.attendance_taken && (
                <div className="checkin-alert checkin-alert-info">
                  Check-in for this service will open 30 minutes before the start time and
                  close shortly after the service ends.
                </div>
              )}
            </>
          )}
        </div>

        <div className="checkin-card-footer">
          <p>{churchName}{location ? ` — ${location}` : ''}</p>
        </div>
      </div>
    </div>
  );
};

export default PublicCheckIn;
