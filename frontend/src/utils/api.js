export const TOKEN_KEY = "cc_auth_token";

export function getStoredToken() {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token) {
  try {
    if (token) {
      localStorage.setItem(TOKEN_KEY, token);
    } else {
      localStorage.removeItem(TOKEN_KEY);
    }
  } catch {
    // Ignore
  }
}

export function withMediaToken(url) {
  if (!url) return "";
  const token = getStoredToken();
  if (!token) return url;
  const sep = url.includes("?") ? "&" : "?";
  return `${url}${sep}token=${encodeURIComponent(token)}`;
}

export async function apiFetch(path, options = {}) {
  const token = getStoredToken();
  const headers = {
    ...(options.body instanceof FormData ? {} : { "Content-Type": "application/json" }),
    ...(options.headers || {}),
  };

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(path, {
    ...options,
    headers,
  });

  if (response.status === 204) {
    return null;
  }

  const contentType = response.headers.get("content-type") || "";
  const data = contentType.includes("application/json")
    ? await response.json()
    : await response.text();

  if (!response.ok) {
    const message =
      (data && typeof data === "object" && (data.detail || data.message)) ||
      (typeof data === "string" && data) ||
      `Request failed (${response.status})`;
    const err = new Error(
      Array.isArray(message) ? message[0]?.msg || "Validation error" : message
    );
    err.status = response.status;
    throw err;
  }

  return data;
}

function xhrPut(url, file, contentType, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url, true);
    if (contentType) xhr.setRequestHeader("Content-Type", contentType);
    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && onProgress) {
        onProgress(Math.round((ev.loaded / ev.total) * 100));
      }
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve();
      } else {
        reject(new Error(`Direct storage upload failed (${xhr.status})`));
      }
    };
    xhr.onerror = () => reject(new Error("Network error during storage upload"));
    xhr.send(file);
  });
}

function xhrMultipartUpload(formData, onProgress) {
  return new Promise((resolve, reject) => {
    const token = getStoredToken();
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/media/upload", true);
    if (token) xhr.setRequestHeader("Authorization", `Bearer ${token}`);
    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && onProgress) {
        onProgress(Math.round((ev.loaded / ev.total) * 100));
      }
    };
    xhr.onload = () => {
      let data = null;
      try {
        data = JSON.parse(xhr.responseText);
      } catch {
        data = null;
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(data);
      } else {
        reject(
          new Error(
            (data && (data.detail || data.message)) ||
              `Upload failed (${xhr.status})`
          )
        );
      }
    };
    xhr.onerror = () => reject(new Error("Network error during upload"));
    xhr.send(formData);
  });
}

export async function uploadMediaFile(
  file,
  { scope = "post", conversationId = null, onProgress } = {}
) {
  let config = null;
  try {
    config = await apiFetch("/api/media/config");
  } catch {
    config = null;
  }

  // Use direct-to-cloud presigned PUT when cloud storage is configured (supports up to 100MB videos on Vercel)
  if (config?.direct_upload_supported) {
    try {
      const presign = await apiFetch("/api/media/presign", {
        method: "POST",
        body: JSON.stringify({
          filename: file.name,
          file_size: file.size,
          scope,
          conversation_id: conversationId,
        }),
      });
      await xhrPut(presign.upload_url, file, presign.mime_type, onProgress);
      return await apiFetch("/api/media/confirm", {
        method: "POST",
        body: JSON.stringify({
          storage_key: presign.storage_key,
          original_filename: file.name,
          scope,
          conversation_id: conversationId,
        }),
      });
    } catch (err) {
      if (file.size > 4 * 1024 * 1024) {
        throw err;
      }
    }
  }

  const formData = new FormData();
  formData.append("file", file);
  formData.append("scope", scope);
  if (conversationId != null) {
    formData.append("conversation_id", String(conversationId));
  }
  return xhrMultipartUpload(formData, onProgress);
}
