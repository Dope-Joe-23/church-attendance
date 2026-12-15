import React from 'react';
import { createPortal } from 'react-dom';
import { MdCheckCircle, MdClose, MdError, MdInfo, MdWarning } from 'react-icons/md';
import { useNotificationStore } from '../context/store';
import '../styles/notifications.css';

const notificationIcons = {
  success: MdCheckCircle,
  error: MdError,
  warning: MdWarning,
  info: MdInfo,
};

/**
 * NotificationRenderer component displays all notifications from the store.
 * Uses createPortal to render directly into document.body so notifications
 * always sit above all other content regardless of parent stacking contexts.
 */
const NotificationRenderer = () => {
  const notifications = useNotificationStore((state) => state.notifications);
  const removeNotification = useNotificationStore((state) => state.removeNotification);

  return createPortal(
    <div className="notifications-container">
      {notifications.map((notification) => (
        <div
          key={notification.id}
          className={`notification notification-${notification.type}`}
          role={notification.type === 'error' ? 'alert' : 'status'}
          aria-live={notification.type === 'error' ? 'assertive' : 'polite'}
        >
          <div className="notification-content">
            {React.createElement(notificationIcons[notification.type] || MdInfo, {
              className: 'notification-icon',
              'aria-hidden': true,
            })}
            <span className="notification-message">{notification.message}</span>
            <button
              type="button"
              className="notification-dismiss"
              onClick={() => removeNotification(notification.id)}
              aria-label="Dismiss notification"
            >
              <MdClose aria-hidden="true" />
            </button>
          </div>
        </div>
      ))}
    </div>,
    document.body
  );
};

export default NotificationRenderer;
