import React, { useEffect, useState } from 'react';
import { serviceApi } from '../services/api';
import InlineLoadingSpinner from './InlineLoadingSpinner';
import LoadingSpinner from './LoadingSpinner';
import '../styles/checkin.css';

const errorMessage = (error, fallback) =>
  error.response?.data?.error || error.response?.data?.detail || fallback;

const CheckinSecuritySettings = () => {
  const [verificationQR, setVerificationQR] = useState(null);
  const [rotationPeriod, setRotationPeriod] = useState('week');
  const [qrLoading, setQrLoading] = useState(true);
  const [qrSaving, setQrSaving] = useState(false);
  const [qrError, setQrError] = useState('');
  const [qrSuccess, setQrSuccess] = useState('');
  const [location, setLocation] = useState({
    latitude: null,
    longitude: null,
    radius_meters: 50,
    is_configured: false,
  });
  const [locationLoading, setLocationLoading] = useState(true);
  const [locationSaving, setLocationSaving] = useState(false);
  const [locationError, setLocationError] = useState('');
  const [locationSuccess, setLocationSuccess] = useState('');

  useEffect(() => {
    let active = true;

    const loadSettings = async () => {
      try {
        const data = await serviceApi.getCheckinVerificationQR();
        if (active) {
          setVerificationQR(data);
          setRotationPeriod(data.rotation_period);
        }
      } catch (error) {
        if (active) setQrError(errorMessage(error, 'Could not load the shared verification QR.'));
      } finally {
        if (active) setQrLoading(false);
      }

      try {
        const data = await serviceApi.getCheckinLocation();
        if (active) setLocation(data);
      } catch (error) {
        if (active) setLocationError(errorMessage(error, 'Could not load the church location settings.'));
      } finally {
        if (active) setLocationLoading(false);
      }
    };

    loadSettings();
    return () => {
      active = false;
    };
  }, []);

  const handleRotateQR = async () => {
    if (!window.confirm('Rotating this shared QR will invalidate the currently printed code. Continue?')) {
      return;
    }

    setQrSaving(true);
    setQrError('');
    setQrSuccess('');
    try {
      const data = await serviceApi.rotateCheckinVerificationQR(rotationPeriod);
      setVerificationQR(data);
      setRotationPeriod(data.rotation_period);
      setQrSuccess('The shared verification QR was rotated.');
    } catch (error) {
      setQrError(errorMessage(error, 'Could not rotate the shared verification QR.'));
    } finally {
      setQrSaving(false);
    }
  };

  const handlePrintQR = () => {
    if (!verificationQR) return;
    const printWindow = window.open('', '_blank', 'width=520,height=680');
    if (!printWindow) {
      setQrError('Allow pop-ups to print the verification QR.');
      return;
    }
    printWindow.document.write(`
      <html>
        <head>
          <title>Church Check-In Verification QR</title>
          <style>
            body { display:flex; flex-direction:column; align-items:center; justify-content:center; min-height:100vh; font-family:Arial,sans-serif; text-align:center; }
            img { width:320px; height:320px; border:2px solid #e5e7eb; border-radius:14px; padding:10px; }
            p { max-width:360px; line-height:1.5; color:#374151; }
          </style>
        </head>
        <body>
          <h1>Church Check-In Verification</h1>
          <img src="${verificationQR.qr_code_image}" alt="Shared check-in verification QR" />
          <p>After selecting your member profile, scan this shared church QR to complete check-in.</p>
        </body>
      </html>
    `);
    printWindow.document.close();
    printWindow.focus();
    printWindow.print();
  };

  const handleCaptureLocation = () => {
    setLocationError('');
    setLocationSuccess('');
    if (!navigator.geolocation) {
      setLocationError('Location access is not available in this browser.');
      return;
    }

    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setLocation((current) => ({
          ...current,
          latitude: coords.latitude,
          longitude: coords.longitude,
        }));
        setLocationSuccess('Church coordinates captured. Save the settings to apply them.');
      },
      (error) => {
        const message = error.code === error.PERMISSION_DENIED
          ? 'Location permission was denied. Allow location access to capture the church position.'
          : error.code === error.TIMEOUT
            ? 'Getting the church location timed out. Try again outdoors.'
            : 'Could not determine this device’s location. Try again outdoors.';
        setLocationError(message);
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 },
    );
  };

  const handleSaveLocation = async (event) => {
    event.preventDefault();
    if (location.latitude == null || location.longitude == null) {
      setLocationError('Capture the church location before saving.');
      return;
    }

    setLocationSaving(true);
    setLocationError('');
    setLocationSuccess('');
    try {
      const saved = await serviceApi.saveCheckinLocation({
        latitude: location.latitude,
        longitude: location.longitude,
        radius_meters: Number(location.radius_meters),
      });
      setLocation(saved);
      setLocationSuccess('Church location and allowed distance saved.');
    } catch (error) {
      setLocationError(errorMessage(error, 'Could not save the church location settings.'));
    } finally {
      setLocationSaving(false);
    }
  };

  return (
    <section className="card admin-checkin-settings">
      <div className="card-header">
        <h2>Self Check-In Security</h2>
      </div>
      <div className="card-body">
        <div className="admin-checkin-settings-grid">
          <section className="admin-checkin-panel">
            <h3>Shared verification QR</h3>
            <p>
              This church-wide QR is scanned after a member selects their profile. Rotating it
              invalidates the previously printed code.
            </p>
            {qrError && <div className="checkin-alert checkin-alert-error" role="alert">{qrError}</div>}
            {qrSuccess && <div className="checkin-alert checkin-alert-success" role="status">{qrSuccess}</div>}
            {qrLoading ? (
              <LoadingSpinner message="Loading verification QR..." />
            ) : verificationQR ? (
              <>
                <img
                  src={verificationQR.qr_code_image}
                  alt="Shared member verification QR code"
                  className="admin-checkin-qr-image"
                />
                <p className="checkin-qr-hint">
                  Active until {new Date(verificationQR.expires_at).toLocaleString()}
                </p>
                <div className="admin-checkin-controls">
                  <label>
                    Rotate every
                    <select
                      value={rotationPeriod}
                      onChange={(event) => setRotationPeriod(event.target.value)}
                      disabled={qrSaving}
                    >
                      <option value="week">1 week</option>
                      <option value="month">1 month</option>
                      <option value="year">1 year</option>
                    </select>
                  </label>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={handlePrintQR}
                    disabled={qrSaving}
                  >
                    Print QR
                  </button>
                  <button
                    type="button"
                    className="btn btn-warning"
                    onClick={handleRotateQR}
                    disabled={qrSaving}
                  >
                    {qrSaving ? (
                      <> <InlineLoadingSpinner /> Rotating…</>
                    ) : 'Update & rotate'}
                  </button>
                </div>
              </>
            ) : null}
          </section>

          <section className="admin-checkin-panel">
            <h3>Church location and check-in range</h3>
            <p>
              Capture this device’s GPS position while at the church. Members must allow location
              access and be within the saved range to check in.
            </p>
            {locationError && (
              <div className="checkin-alert checkin-alert-error" role="alert">{locationError}</div>
            )}
            {locationSuccess && (
              <div className="checkin-alert checkin-alert-success" role="status">{locationSuccess}</div>
            )}
            {locationLoading ? (
              <LoadingSpinner message="Loading church location..." />
            ) : (
              <form className="admin-checkin-location-form" onSubmit={handleSaveLocation}>
                <div className="admin-checkin-coordinates">
                  <span>
                    Latitude: {location.latitude == null ? 'Not set' : Number(location.latitude).toFixed(6)}
                  </span>
                  <span>
                    Longitude: {location.longitude == null ? 'Not set' : Number(location.longitude).toFixed(6)}
                  </span>
                  <span>
                    Status: {location.is_configured ? 'Configured' : 'Not configured — self check-in is disabled'}
                  </span>
                </div>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={handleCaptureLocation}
                  disabled={locationSaving}
                >
                  Capture church GPS location
                </button>
                <label className="admin-checkin-radius">
                  Allowed distance
                  <span>
                    <input
                      type="number"
                      min="10"
                      max="500"
                      step="1"
                      value={location.radius_meters}
                      onChange={(event) => setLocation((current) => ({
                        ...current,
                        radius_meters: event.target.value,
                      }))}
                      required
                      disabled={locationSaving}
                    />
                    meters (10–500)
                  </span>
                </label>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={locationSaving || location.latitude == null || location.longitude == null}
                >
                  {locationSaving ? (
                    <> <InlineLoadingSpinner /> Saving…</>
                  ) : 'Save location settings'}
                </button>
              </form>
            )}
          </section>
        </div>
        <p className="admin-checkin-security-note">
          GPS is an approximate proximity check and can be spoofed. Keep the verification QR private
          and use attendant review when a member cannot access location services.
        </p>
      </div>
    </section>
  );
};

export default CheckinSecuritySettings;
