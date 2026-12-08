import { handleLocalRequest, isStaticPagesHost } from './local-backend.js?v=4';

async function request(method, path, body = undefined) {
  if (isStaticPagesHost()) {
    return handleLocalRequest(method, path, body);
  }

  const options = {
    method,
    credentials: 'same-origin',
    headers: {
      'X-Requested-With': 'PulseCRM-SPA',
    },
  };
  if (body !== undefined) {
    options.headers['Content-Type'] = 'application/json';
    options.body = JSON.stringify(body);
  }

  const res = await fetch(path, options);
  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json() : null;

  if (!res.ok) {
    const err = new Error(data?.error || `Request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

export const api = {
  get: (path) => request('GET', path),
  post: (path, body) => request('POST', path, body),
  patch: (path, body) => request('PATCH', path, body),
  del: (path) => request('DELETE', path),
};
