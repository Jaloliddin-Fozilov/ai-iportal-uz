'use client';

const CLIENT_UID_KEY = 'iportal_studio_uid';

export function getOrCreateStudioClientId(): string {
  if (typeof window === 'undefined') return 'ssr';
  let uid = localStorage.getItem(CLIENT_UID_KEY);
  if (!uid || uid.length < 8) {
    uid =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `cli-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(CLIENT_UID_KEY, uid);
  }
  return uid;
}

export function getStudioAuthHeaders(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  const token = localStorage.getItem('iportal_token') || '';
  const clientId = getOrCreateStudioClientId();
  return {
    'X-Studio-Client-Id': clientId,
    ...(token ? { Authorization: `Bearer ${token}`, 'X-User-Token': token } : {}),
  };
}

export interface ParsedStudioFile {
  kind: 'image' | 'video' | 'text';
  name: string;
  mimeType: string;
  dataUrl?: string;
  objectUrl?: string;
  textContent?: string;
}

export async function readBrowserFileForStudio(file: File): Promise<ParsedStudioFile | null> {
  if (!file) return null;
  if (file.size > 35 * 1024 * 1024) {
    throw new Error(`Fayl "${file.name}" juda katta (maksimum 35 MB).`);
  }

  if (file.type.startsWith('image/')) {
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Rasmni o‘qib bo‘lmadi.'));
      reader.readAsDataURL(file);
    });
    return { kind: 'image', name: file.name || 'clipboard-image.png', mimeType: file.type, dataUrl };
  }

  if (file.type.startsWith('video/')) {
    const objectUrl = URL.createObjectURL(file);
    return { kind: 'video', name: file.name || 'video-clip.mp4', mimeType: file.type, objectUrl };
  }

  const text = await file.text().catch(() => '');
  return {
    kind: 'text',
    name: file.name || 'document.txt',
    mimeType: file.type || 'text/plain',
    textContent: text.slice(0, 8000),
  };
}

export function extractFilesFromClipboard(clipboardData: DataTransfer | null): File[] {
  if (!clipboardData) return [];
  const collected: File[] = [];
  if (clipboardData.files && clipboardData.files.length > 0) {
    for (let i = 0; i < clipboardData.files.length; i++) {
      collected.push(clipboardData.files[i]);
    }
    return collected;
  }
  if (clipboardData.items) {
    for (let i = 0; i < clipboardData.items.length; i++) {
      const item = clipboardData.items[i];
      if (item.kind === 'file') {
        const f = item.getAsFile();
        if (f) collected.push(f);
      }
    }
  }
  return collected;
}
