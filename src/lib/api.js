async function request(path, { method = 'GET', body } = {}) {
  let response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error('No se pudo conectar con el servidor local. Revisa que el programa siga funcionando.');
  }

  let payload = null;
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    payload = await response.json().catch(() => null);
  }
  if (!response.ok) {
    const error = new Error(payload?.error || 'No se pudo completar la operación.');
    error.status = response.status;
    if (response.status === 401 && !path.startsWith('/auth/')) {
      window.dispatchEvent(new Event('cierre:unauthorized'));
    }
    throw error;
  }
  return payload;
}

export const api = {
  register: (body) => request('/auth/register', { method: 'POST', body }),
  login: (body) => request('/auth/login', { method: 'POST', body }),
  logout: () => request('/auth/logout', { method: 'POST', body: {} }),
  authConfig: () => request('/auth/config'),
  requestEmailRecovery: (email) => request('/auth/recover/email', { method: 'POST', body: { email } }),
  resetWithEmailCode: (body) => request('/auth/reset/email', { method: 'POST', body }),
  resetWithRecoveryCode: (body) => request('/auth/reset/code', { method: 'POST', body }),
  regenerateRecoveryCodes: () => request('/auth/recovery-codes', { method: 'POST', body: {} }),
  bootstrap: () => request('/bootstrap'),
  reset: (mode) => request('/admin/reset', { method: 'POST', body: { mode } }),
  createCompany: (body) => request('/companies', { method: 'POST', body }),
  updateCompany: (id, body) => request(`/companies/${id}`, { method: 'PUT', body }),
  createClient: (body) => request('/clients', { method: 'POST', body }),
  updateClient: (id, body) => request(`/clients/${id}`, { method: 'PUT', body }),
  deleteClient: (id, companyId) => request(`/clients/${id}${companyId ? `?companyId=${encodeURIComponent(companyId)}` : ''}`, { method: 'DELETE' }),
  createInvoice: (body) => request('/invoices', { method: 'POST', body }),
  saveInvoiceDraft: (companyId, draft) => request('/invoices/draft', { method: 'PUT', body: { companyId, draft } }),
  deleteInvoiceDraft: (companyId) => request(`/invoices/draft?companyId=${encodeURIComponent(companyId)}`, { method: 'DELETE' }),
  updateInvoiceStatus: (id, sunatStatus) => request(`/invoices/${id}/status`, { method: 'PATCH', body: { sunatStatus } }),
  createReceipt: (body) => request('/receipts', { method: 'POST', body }),
  updateReceiptStatus: (id, sunatStatus) => request(`/receipts/${id}/status`, { method: 'PATCH', body: { sunatStatus } }),
  createExpense: (body) => request('/expenses', { method: 'POST', body }),
  deleteExpense: (id) => request(`/expenses/${id}`, { method: 'DELETE' }),
};

export async function downloadFile(path, filename) {
  let response;
  try {
    response = await fetch(`/api${path}`);
  } catch {
    throw new Error('No se pudo conectar con el servidor local para descargar el archivo.');
  }
  if (!response.ok) {
    let message = 'No se pudo generar la descarga.';
    try {
      const payload = await response.json();
      if (payload?.error) message = payload.error;
    } catch {
      // La respuesta de error no es JSON.
    }
    throw new Error(message);
  }
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);
}
