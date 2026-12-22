// Sends a file to storage and says how much has left. fetch reports no upload progress, so this is the one XMLHttpRequest of the app. Every end of the
// request that is not an answer (offline, a CORS refusal, a cancelled tab) is a plain failure
export const putFile = (onProgress: (percent: number) => void) => (url: string, { headers, body }: { headers: Record<string, string>; body: Blob }) =>
  new Promise<{ ok: boolean }>((resolve) => {
    const request = new XMLHttpRequest();
    request.open('PUT', url);
    Object.entries(headers).forEach(([name, value]) => request.setRequestHeader(name, value));
    request.upload.onprogress = (event) => event.lengthComputable && onProgress(Math.round((event.loaded / event.total) * 100));
    request.onloadend = () => resolve({ ok: request.status >= 200 && request.status < 300 });
    request.send(body);
  });
