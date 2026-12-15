import { useEffect, useRef } from 'react';
import { useNotificationStore } from '../context/store';

const ToastNotice = ({ message, type = 'error', autoDismiss = true }) => {
  const showNotification = useNotificationStore((state) => state.showNotification);
  const lastNotificationRef = useRef(null);

  useEffect(() => {
    const notificationKey = `${type}:${message}`;
    if (message && lastNotificationRef.current !== notificationKey) {
      lastNotificationRef.current = notificationKey;
      showNotification(message, type, autoDismiss);
    }
  }, [autoDismiss, message, showNotification, type]);

  return null;
};

export default ToastNotice;
