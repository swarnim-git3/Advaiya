import apiClient from './client';

export const authApi = {
  async login(payload) {
    const { data } = await apiClient.post('/auth/login', payload);
    return data;
  },
  async getMe() {
    const { data } = await apiClient.get('/auth/me');
    return data;
  },
  async changePassword(payload) {
    const { data } = await apiClient.post('/auth/change-password', payload);
    return data;
  },
};

export const categoriesApi = {
  async listActive() {
    const { data } = await apiClient.get('/categories');
    return data.data || [];
  },
};

export const expensesApi = {
  async listOwn(params) {
    const { data } = await apiClient.get('/expenses', { params });
    return data;
  },
  async getById(id) {
    const { data } = await apiClient.get(`/expenses/${id}`);
    return data.expense;
  },
  async create(formData) {
    const { data } = await apiClient.post('/expenses', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return data.expense;
  },
  async update(id, formData) {
    const { data } = await apiClient.patch(`/expenses/${id}`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return data.expense;
  },
  async cancel(id, remarks) {
    const { data } = await apiClient.post(`/expenses/${id}/cancel`, { remarks });
    return data.expense;
  },
  async getReceiptUrl(id) {
    const { data } = await apiClient.get(`/expenses/${id}/receipt`);
    return data;
  },
  async getHistory(id) {
    const { data } = await apiClient.get(`/expenses/${id}/history`);
    return data.data || [];
  },
};

export const managerApi = {
  async listExpenses(params) {
    const { data } = await apiClient.get('/manager/expenses', { params });
    return data;
  },
  async approve(id, remarks) {
    const { data } = await apiClient.post(`/manager/expenses/${id}/approve`, {
      remarks: remarks || undefined,
    });
    return data.expense;
  },
  async reject(id, remarks) {
    const { data } = await apiClient.post(`/manager/expenses/${id}/reject`, {
      remarks,
    });
    return data.expense;
  },
  async getStats() {
    const { data } = await apiClient.get('/manager/stats');
    return data;
  },
};

export const adminApi = {
  async getInsights() {
    const { data } = await apiClient.get('/admin/insights');
    return data;
  },
  async listUsers(params) {
    const { data } = await apiClient.get('/admin/users', { params });
    return data;
  },
  async createUser(payload) {
    const { data } = await apiClient.post('/admin/users', payload);
    return data;
  },
  async updateUser(id, payload) {
    const { data } = await apiClient.patch(`/admin/users/${id}`, payload);
    return data;
  },
  async listCategories() {
    const { data } = await apiClient.get('/admin/categories');
    return data.data || [];
  },
  async createCategory(payload) {
    const { data } = await apiClient.post('/admin/categories', payload);
    return data.category;
  },
  async updateCategory(id, payload) {
    const { data } = await apiClient.patch(`/admin/categories/${id}`, payload);
    return data.category;
  },
  async listExpenses(params) {
    const { data } = await apiClient.get('/admin/expenses', { params });
    return data;
  },
  async exportExpensesCsv(params) {
    const response = await apiClient.get('/admin/expenses/export', {
      params,
      responseType: 'blob',
    });
    return response;
  },
};
