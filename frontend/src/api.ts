import type { AnalysisResult } from './types';

const API_BASE = '';   // Vite proxy forwards /analyze → backend

export async function analyzeAudio(
  file: File,
  onProgress: (pct: number) => void,
): Promise<AnalysisResult> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const form = new FormData();
    form.append('file', file);

    xhr.upload.addEventListener('progress', (e) => {
      if (e.lengthComputable) {
        onProgress(Math.round((e.loaded / e.total) * 100));
      }
    });

    xhr.addEventListener('load', () => {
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

    xhr.addEventListener('error', () => reject(new Error('Network error – is the server running?')));
    xhr.addEventListener('abort', () => reject(new Error('Upload cancelled.')));

    xhr.open('POST', `${API_BASE}/analyze`);
    xhr.send(form);
  });
}

export async function analyzeUrl(url: string): Promise<AnalysisResult> {
  const res = await fetch(`${API_BASE}/analyze-url`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url }),
  });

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
