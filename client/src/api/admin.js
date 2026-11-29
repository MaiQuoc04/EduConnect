import { api } from './client.js';

// FE-13 System Administration (owner: Linh).
export async function createAccount(payload) {
  const { data } = await api.post('/admin/accounts', payload); // UC-95
  return data;
}

// UC-96 Import Accounts. type = STUDENT | TEACHER | PARENT | SCHOOL_MANAGER.
export async function downloadImportTemplate(type) {
  const res = await api.get('/admin/accounts/import/template', { params: { type }, responseType: 'blob' });
  const name = /filename="([^"]+)"/.exec(res.headers['content-disposition'] ?? '')?.[1] ?? 'mau-nhap-tai-khoan.xlsx';
  saveBlob(res.data, name);
}

function importForm(type, file) {
  const form = new FormData();
  form.append('type', type);
  form.append('file', file);
  return form;
}

export async function previewImport(type, file) {
  const { data } = await api.post('/admin/accounts/import/preview', importForm(type, file));
  return data;
}

export async function importAccounts(type, file) {
  const { data } = await api.post('/admin/accounts/import', importForm(type, file));
  return data;
}

// Saves a file the browser holds (Blob, or { base64, contentType } from the server) under `name`.
export function saveBlob(blobOrBase64, name, contentType) {
  let blob = blobOrBase64;
  if (typeof blobOrBase64 === 'string') {
    const bytes = Uint8Array.from(atob(blobOrBase64), (c) => c.charCodeAt(0));
    blob = new Blob([bytes], { type: contentType });
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ---------------------------------------------------------------- UC-97..98 accounts
const fileName = (res, fallback) => /filename="([^"]+)"/.exec(res.headers['content-disposition'] ?? '')?.[1] ?? fallback;

export async function listAccounts(params) {
  const { data } = await api.get('/admin/accounts', { params }); // UC-97
  return data;
}

// FE-03's departments list for the Create Account form (UC-95): [{ departmentId, name }].
export async function listDepartmentOptions() {
  const { data } = await api.get('/admin/accounts/department-options');
  return data.departments;
}

export async function listClassOptions() {
  const { data } = await api.get('/admin/accounts/classes'); // UC-97 class filter
  return data.items;
}

export async function exportAccounts(params) {
  const res = await api.get('/admin/accounts/export', { params, responseType: 'blob' }); // UC-98
  saveBlob(res.data, fileName(res, 'educonnect-accounts.xlsx'));
}

export async function getAccount(id) {
  const { data } = await api.get(`/admin/accounts/${id}`);
  return data;
}

// UC-99: username and the fields of the import file (full name, email, phone, address, role profile).
export async function updateAccount(id, values) {
  const { data } = await api.put(`/admin/accounts/${id}`, values);
  return data;
}

// Add a combinable role (24/11/2026): { role, teacher?: { teacherCode, departmentId }, parent?: { occupation }, phone? }.
// Returns the account as getAccount.
export async function addRole(id, body) {
  const { data } = await api.post(`/admin/accounts/${id}/roles`, body);
  return data;
}

// UC-100 / UC-101 – also used by School Manager on the student, teacher and parent detail screens.
export async function getSecurityState(id) {
  const { data } = await api.get(`/admin/accounts/${id}/security`);
  return data;
}

export async function resetPassword(id) {
  const { data } = await api.post(`/admin/accounts/${id}/reset-password`);
  return data; // { account, temporaryPassword }
}

export async function lockAccount(id, reason) {
  const { data } = await api.post(`/admin/accounts/${id}/lock`, { reason });
  return data;
}

// One role (TEACHER / PARENT) of an account that has both (29/11/2026).
export async function lockRole(id, role, reason) {
  const { data } = await api.post(`/admin/accounts/${id}/roles/${role}/lock`, { reason });
  return data;
}

export async function unlockRole(id, role) {
  const { data } = await api.post(`/admin/accounts/${id}/roles/${role}/unlock`);
  return data;
}

export async function unlockAccount(id) {
  const { data } = await api.post(`/admin/accounts/${id}/unlock`);
  return data;
}

export async function clearTemporaryLock(id) {
  const { data } = await api.post(`/admin/accounts/${id}/clear-temporary-lock`);
  return data;
}

// ---------------------------------------------------------------- UC-102..101
export async function listSettings() {
  const { data } = await api.get('/admin/settings');
  return data;
}

export async function updateSettings(values) {
  const { data } = await api.put('/admin/settings', { values });
  return data;
}

export async function listMaintenance() {
  const { data } = await api.get('/admin/maintenance');
  return data;
}

export async function createMaintenance(body) {
  const { data } = await api.post('/admin/maintenance', body);
  return data;
}

export async function updateMaintenance(id, body) {
  const { data } = await api.put(`/admin/maintenance/${id}`, body);
  return data;
}

export async function endMaintenance(id) {
  const { data } = await api.post(`/admin/maintenance/${id}/end`);
  return data;
}

export async function cancelMaintenance(id) {
  const { data } = await api.post(`/admin/maintenance/${id}/cancel`);
  return data;
}

export async function currentMaintenance() {
  const { data } = await api.get('/maintenance/current');
  return data.maintenance;
}

// ---------------------------------------------------------------- password reset requests (FE-01 sends, FE-13 handles)
export async function listResetRequests(params) {
  const { data } = await api.get('/admin/password-reset-requests', { params });
  return data;
}
