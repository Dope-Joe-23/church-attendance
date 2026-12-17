import apiClient from './apiClient';

export const churchSiteApi = {
  async getPublicSite() {
    const response = await apiClient.get('/site/public/');
    return response.data;
  },

  async getEditorContent() {
    const response = await apiClient.get('/site/editor/');
    return response.data;
  },

  async saveDraft(content) {
    const response = await apiClient.put('/site/editor/', content);
    return response.data;
  },

  async uploadImage(file) {
    const formData = new FormData();
    formData.append('image', file);
    const response = await apiClient.post('/site/editor/upload-image/', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return response.data;
  },

  async uploadVideo(file) {
    const formData = new FormData();
    formData.append('video', file);
    const response = await apiClient.post('/site/editor/upload-video/', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return response.data;
  },

  async publish() {
    const response = await apiClient.post('/site/editor/publish/');
    return response.data;
  },
};
