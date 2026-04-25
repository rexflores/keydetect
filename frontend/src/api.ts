import type { AnalysisResult } from './types';

const API_BASE = '';   // Vite proxy forwards /analyze → backend

export async function analyzeAudio(
  file: File,
  onProgress: (pct: number) => void,
  signal?: AbortSignal,
): Promise<AnalysisResult> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error('Analysis cancelled.'));
      return;
    }

    const xhr = new XMLHttpRequest();
    const form = new FormData();
    form.append('file', file);

    const onSignalAbort = () => xhr.abort();
    const cleanup = () => signal?.removeEventListener('abort', onSignalAbort);
    signal?.addEventListener('abort', onSignalAbort, { once: true });

    xhr.upload.addEventListener('progress', (e) => {
      if (e.lengthComputable) {
        onProgress(Math.round((e.loaded / e.total) * 100));
      }
    });

    xhr.addEventListener('load', () => {
      cleanup();
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          resolve(JSON.parse(xhr.responseText) as AnalysisResult);
        } catch {
          reject(new Error('Invalid response from server.'));
        }
      } else {
        let msg = `Server error (${xhr.status})`;
        try {
          const body = JSON.parse(xhr.responseText);
          if (body?.detail) msg = body.detail;
        } catch { /* ignore */ }
        reject(new Error(msg));
      }
    });

    xhr.addEventListener('error', () => {
      cleanup();
      reject(new Error('Network error – is the server running?'));
    });

    xhr.addEventListener('abort', () => {
      cleanup();
      reject(new Error('Analysis cancelled.'));
    });

    xhr.open('POST', `${API_BASE}/analyze`);
    xhr.send(form);
  });
}

export async function analyzeUrl(url: string, signal?: AbortSignal): Promise<AnalysisResult> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE}/analyze-url`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url }),
      signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('Analysis cancelled.');
    }
    throw err;
  }

  if (!res.ok) {
    let msg = `Server error (${res.status})`;
    try {
      const body = await res.json();
      if (body?.detail) msg = body.detail;
    } catch { /* ignore */ }
    throw new Error(msg);
  }

  return res.json() as Promise<AnalysisResult>;
}
