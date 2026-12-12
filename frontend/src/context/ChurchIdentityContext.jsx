import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import defaultLogo from '../assets/wis_logo.jpg';
import { churchSiteApi } from '../services/churchSiteApi';

const ChurchIdentityContext = createContext(null);

export const ChurchIdentityProvider = ({ children }) => {
  const [identity, setIdentity] = useState({
    church_name: 'WIS Sunyani',
    location: 'Sunyani, Bono Region, Ghana',
    logo_url: '',
    primary_color: '#24106a',
    accent_color: '#f3c316',
    member_form_config: null,
  });

  const refreshIdentity = useCallback(async () => {
    try {
      const response = await churchSiteApi.getPublicSite();
      const content = response.content || {};
      setIdentity({
        church_name: content.church_name || 'WIS Sunyani',
        location: content.location || 'Sunyani, Bono Region, Ghana',
        logo_url: content.logo_url || '',
        primary_color: content.primary_color || '#24106a',
        accent_color: content.accent_color || '#f3c316',
        member_form_config: content.member_form_config || null,
      });
    } catch (error) {
      console.error('Unable to load church identity:', error);
    }
  }, []);

  useEffect(() => {
    refreshIdentity();
  }, [refreshIdentity]);

  const logo = identity.logo_url || defaultLogo;
  const churchName = identity.church_name;
  const location = identity.location;
  const primaryColor = identity.primary_color;
  const accentColor = identity.accent_color;

  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty('--brand-navy', primaryColor);
    root.style.setProperty('--brand-navy-dark', primaryColor);
    root.style.setProperty('--brand-yellow', accentColor);
    root.style.setProperty('--brand-red', accentColor);
    root.style.setProperty('--brand-accent', accentColor);
    root.style.setProperty('--primary-color', primaryColor);
    root.style.setProperty('--primary-600', primaryColor);
    root.style.setProperty('--accent-color', accentColor);
    root.style.setProperty('--admin-primary', primaryColor);
    root.style.setProperty('--admin-accent', accentColor);

    let themeColor = document.querySelector('meta[name="theme-color"]');
    if (!themeColor) {
      themeColor = document.createElement('meta');
      themeColor.name = 'theme-color';
      document.head.appendChild(themeColor);
    }
    themeColor.content = primaryColor;
  }, [primaryColor, accentColor]);

  useEffect(() => {
    document.title = churchName;

    let favicon = document.querySelector('link[rel="icon"]');
    if (!favicon) {
      favicon = document.createElement('link');
      favicon.rel = 'icon';
      document.head.appendChild(favicon);
    }
    favicon.href = logo;
  }, [churchName, logo]);

  const value = useMemo(
    () => ({
      ...identity,
      logo,
      churchName,
      location,
      primaryColor,
      accentColor,
      refreshIdentity,
    }),
    [identity, logo, churchName, location, primaryColor, accentColor, refreshIdentity],
  );

  return (
    <ChurchIdentityContext.Provider value={value}>
      {children}
    </ChurchIdentityContext.Provider>
  );
};

export const useChurchIdentity = () => {
  const context = useContext(ChurchIdentityContext);
  if (!context) {
    throw new Error('useChurchIdentity must be used within ChurchIdentityProvider');
  }
  return context;
};
