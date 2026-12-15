import apiClient from './apiClient';

// Member API calls
export const memberApi = {
  getMembers: async () => {
    const response = await apiClient.get('/members/');
    const data = response.data;
    
    // Handle paginated responses - fetch all pages if needed
    if (data.results && data.count > data.results.length) {
      const allResults = [...data.results];
      let nextUrl = data.next;
      
      while (nextUrl) {
        const url = new URL(nextUrl);
        const pathAndQuery = url.pathname.substring(4) + url.search;
        
        const nextResponse = await apiClient.get(pathAndQuery);
        const nextData = nextResponse.data;
        allResults.push(...(nextData.results || []));
        nextUrl = nextData.next || null;
      }
      
      return { ...data, results: allResults, count: allResults.length };
    }
    
    return data;
  },

  getMemberById: async (id) => {
    const response = await apiClient.get(`/members/${id}/`);
    return response.data;
  },

  getSelfCheckinLinkStatus: async (id) => {
    const response = await apiClient.get(`/members/${id}/self_checkin_link/`);
    return response.data;
  },

  createSelfCheckinLink: async (id) => {
    const response = await apiClient.post(`/members/${id}/self_checkin_link/`);
    return response.data;
  },

  revokeSelfCheckinLink: async (id) => {
    const response = await apiClient.delete(`/members/${id}/self_checkin_link/`);
    return response.data;
  },

  getMemberByMemberId: async (memberId) => {
    const response = await apiClient.get(`/members/by_member_id/`, {
      params: { member_id: memberId },
    });
    return response.data;
  },

  createMember: async (memberData) => {
    const response = await apiClient.post('/members/', memberData);
    return response.data;
  },

  updateMember: async (id, memberData) => {
    const response = await apiClient.put(`/members/${id}/`, memberData);
    return response.data;
  },

  deleteMember: async (id) => {
    await apiClient.delete(`/members/${id}/`);
  },

  getMemberQRCode: async (id) => {
    const response = await apiClient.get(`/members/${id}/qr_code/`);
    return response.data;
  },

  getMembershipCardData: async (id) => {
    const response = await apiClient.get(`/members/${id}/membership_card_data/`);
    return response.data;
  },

  getCareMessageConfiguration: async () => {
    const response = await apiClient.get('/members/care_message_config/');
    return response.data;
  },

  updateCareMessageConfiguration: async (configuration) => {
    const response = await apiClient.put('/members/care_message_config/', configuration);
    return response.data;
  },

  prepareCareWhatsAppDraft: async (id) => {
    const response = await apiClient.post(`/members/${id}/prepare_care_whatsapp/`);
    return response.data;
  },

  downloadMembershipCard: async (id) => {
    const response = await apiClient.get(`/members/${id}/membership_card/`, {
      responseType: 'blob',
    });
    return response.data;
  },
};

// Service API calls
export const serviceApi = {
  getServices: async () => {
    const response = await apiClient.get('/services/');
    const data = response.data;
    
    // Handle paginated responses - fetch all pages if needed
    if (data.results && typeof data === 'object' && data.count > data.results.length) {
      const allResults = [...data.results];
      let nextUrl = data.next;
      
      while (nextUrl) {
        // Extract the path part after the domain
        // nextUrl is like: http://localhost:8000/api/services/?page=2
        // We need just: /services/?page=2
        const url = new URL(nextUrl);
        const pathAndQuery = url.pathname.substring(4) + url.search; // Remove '/api' from pathname
        
        const nextResponse = await apiClient.get(pathAndQuery);
        allResults.push(...(nextResponse.data.results || []));
        nextUrl = nextResponse.data.next;
      }
      
      return { ...data, results: allResults };
    }
    
    return data;
  },

  getServiceById: async (id) => {
    const response = await apiClient.get(`/services/${id}/`);
    return response.data;
  },

  createService: async (serviceData) => {
    const response = await apiClient.post('/services/', serviceData);
    return response.data;
  },

  updateService: async (id, serviceData) => {
    const response = await apiClient.put(`/services/${id}/`, serviceData);
    return response.data;
  },

  deleteService: async (id) => {
    await apiClient.delete(`/services/${id}/`);
  },

  closeService: async (id) => {
    const response = await apiClient.post(`/services/${id}/close/`);
    return response.data;
  },

  generateInstances: async (id, months = 3) => {
    const response = await apiClient.post(`/services/${id}/generate_instances/`, { months });
    return response.data;
  },

  addServiceInstance: async (id, dateString, location = '', startTime = '', endTime = '') => {
    const response = await apiClient.post(`/services/${id}/add_instance/`, { 
      date: dateString,
      location: location,
      start_time: startTime,
      end_time: endTime
    });
    return response.data;
  },

  getServiceCheckinQR: async (id) => {
    const response = await apiClient.get(`/services/${id}/checkin_qr/`);
    return response.data;
  },

  rotateServiceCheckinToken: async (id) => {
    const response = await apiClient.post(`/services/${id}/rotate_checkin_token/`);
    return response.data;
  },

  getCheckinVerificationQR: async () => {
    const response = await apiClient.get('/services/checkin_verification_qr/');
    return response.data;
  },

  rotateCheckinVerificationQR: async (rotationPeriod) => {
    const response = await apiClient.post('/services/rotate_checkin_verification_qr/', {
      rotation_period: rotationPeriod,
    });
    return response.data;
  },

  getCheckinLocation: async () => {
    const response = await apiClient.get('/services/checkin_location/');
    return response.data;
  },

  saveCheckinLocation: async (location) => {
    const response = await apiClient.put('/services/checkin_location/', location);
    return response.data;
  },
};

// Attendance API calls
export const attendanceApi = {
  getAttendances: async () => {
    const response = await apiClient.get('/attendance/');
    return response.data;
  },

  getCountsByMember: async () => {
    const response = await apiClient.get('/attendance/counts_by_member/');
    return response.data;
  },

  getAttendanceById: async (id) => {
    const response = await apiClient.get(`/attendance/${id}/`);
    return response.data;
  },

  checkInMember: async (memberId, serviceId) => {
    const response = await apiClient.post('/attendance/checkin/', {
      member_id: memberId,
      service_id: serviceId,
    });
    return response.data;
  },

  getAttendanceByService: async (serviceId) => {
    const response = await apiClient.get('/attendance/by_service/', {
      params: { service_id: serviceId },
    });
    return response.data;
  },

  createAttendance: async (attendanceData) => {
    const response = await apiClient.post('/attendance/', attendanceData);
    return response.data;
  },

  updateAttendance: async (id, attendanceData) => {
    const response = await apiClient.put(`/attendance/${id}/`, attendanceData);
    return response.data;
  },

  deleteAttendance: async (id) => {
    await apiClient.delete(`/attendance/${id}/`);
  },

  markAbsent: async (serviceId) => {
    const response = await apiClient.post('/attendance/mark_absent/', {
      service_id: serviceId,
    });
    return response.data;
  },

  unmarkAttendance: async (serviceId) => {
    const response = await apiClient.post('/attendance/unmark_attendance/', {
      service_id: serviceId,
    });
    return response.data;
  },

  exportCsv: async (serviceId) => {
    const response = await apiClient.get('/attendance/export_csv/', {
      params: { service_id: serviceId },
      responseType: 'blob',
    });
    return response.data;
  },
};

// Public (no-account) self check-in API calls
// Used by members scanning a printed QR code — no login required.
export const publicCheckinApi = {
  getInfo: async (token, memberId, searchQuery) => {
    const params = { token };
    if (memberId) params.member_id = memberId;
    if (searchQuery) params.search = searchQuery;
    const response = await apiClient.get('/public/checkin/', { params });
    return response.data;
  },

  checkIn: async (token, memberId, verificationCode, location) => {
    const response = await apiClient.post('/public/checkin/', {
      token,
      member_id: memberId,
      verification_code: verificationCode,
      latitude: location.latitude,
      longitude: location.longitude,
    });
    return response.data;
  },

  getMemberLinkInfo: async (memberToken) => {
    const response = await apiClient.get('/public/checkin/member/', {
      params: { token: memberToken },
    });
    return response.data;
  },

  checkInWithMemberLink: async (memberToken, serviceId, verificationCode, location) => {
    const response = await apiClient.post('/public/checkin/member/', {
      member_token: memberToken,
      service_id: serviceId,
      verification_code: verificationCode,
      latitude: location.latitude,
      longitude: location.longitude,
    });
    return response.data;
  },
};
