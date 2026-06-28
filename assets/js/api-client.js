window.UDS = window.UDS || {};

UDS.apiClient = (function () {
  async function request(method, path, body) {
    const res = await fetch(path, {
      method,
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || json.ok === false) {
      const message = (json && json.details) || (json && json.error) || `HTTP ${res.status}`;
      throw new Error(message);
    }
    return json;
  }

  function createEntry(category, payload) {
    return request("POST", `api/${category}`, payload);
  }

  function updateEntry(category, id, payload) {
    return request("PUT", `api/${category}/${encodeURIComponent(id)}`, payload);
  }

  function deleteEntry(category, id) {
    return request("DELETE", `api/${category}/${encodeURIComponent(id)}`);
  }

  function importData(mode, data) {
    return request("POST", "api/import", { mode, data });
  }

  return { createEntry, updateEntry, deleteEntry, importData };
})();
