import React from 'react';
import wisLogo from '../assets/wis_logo.jpg';
import '../styles/loading.css';

const LoadingSpinner = ({ message = 'Loading...', compact = false }) => {
  return (
    <div
      className={`loading-container${compact ? ' loading-container-compact' : ''}`}
      role="status"
      aria-live="polite"
    >
      <div className={`spinner-wrapper${compact ? ' spinner-wrapper-compact' : ''}`}>
        <div className="church-loader" aria-hidden="true">
          <span className="church-loader-ring church-loader-ring-outer" />
          <span className="church-loader-ring church-loader-ring-inner" />
          <span className="church-loader-logo">
            <img src={wisLogo} alt="" />
          </span>
        </div>
        <p className="loading-message">{message}</p>
      </div>
    </div>
  );
};

export default LoadingSpinner;
