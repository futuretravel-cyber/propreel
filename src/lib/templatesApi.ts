/**
 * Client API for Text Overlay & Templates, custom fonts and Brand Kit.
 * All routes ride the existing /api/users function via ?action=…
 */
import type {
  AspectRatio,
  BrandKit,
  TemplateCategory,
  TextLayer,
  TextTemplate,
  UserFont,
} from '../../lib/textTemplates';
import { MAX_FONT_BYTES } from '../../lib/textTemplates';

const API_BASE = import.meta.env.VITE_API_URL || '';

export class TemplateApiError extends Error {
  status: number;
  code?: string;
  limit?: number;
  constructor(message: string, status: number, code?: string, limit?: number) {
    super(message);
    this.name = 'TemplateApiError';
    this.status = status;
    this.code = code;
    this.limit = limit;
  }
}

async function call<T>(action: string, opts: { method?: 'GET' | 'POST'; body?: any } = {}): Promise<T> {
  const method = opts.method || (opts.body === undefined ? 'GET' : 'POST');
  const res = await fetch(`${API_BASE}/api/users?action=${encodeURIComponent(action)}`, {
    method,
    credentials: 'include',
    headers: opts.body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  const data = await res.json().catch(() => ({} as any));
  if (!res.ok) {
    throw new TemplateApiError(
      data?.error || `Request failed (${res.status})`,
      res.status,
      data?.code,
      data?.limit
    );
  }
  return data as T;
}

export interface TemplateListResponse {
  templates: TextTemplate[];
  presets: TextTemplate[];
  isPaid: boolean;
  limit: number | null;
  used: number;
}

const FONT_MIME: Record<string, string> = {
  ttf: 'font/ttf',
  otf: 'font/otf',
  woff2: 'font/woff2',
};

export const TemplatesAPI = {
  listTemplates: () => call<TemplateListResponse>('templates'),

  saveTemplate: (payload: {
    id?: string;
    name: string;
    category: TemplateCategory;
    aspectRatio: AspectRatio;
    layers: TextLayer[];
    isDefault?: boolean;
  }) => call<{ success: boolean; template: TextTemplate }>('template_save', { body: payload }),

  duplicateTemplate: (payload: { id?: string; presetId?: string; name?: string }) =>
    call<{ success: boolean; template: TextTemplate }>('template_duplicate', { body: payload }),

  renameTemplate: (id: string, name: string) =>
    call<{ success: boolean; id: string; name: string }>('template_rename', { body: { id, name } }),

  setDefaultTemplate: (id: string) =>
    call<{ success: boolean; id: string }>('template_default', { body: { id } }),

  deleteTemplate: (id: string) =>
    call<{ success: boolean; id: string }>('template_delete', { body: { id } }),

  listFonts: () => call<{ fonts: UserFont[] }>('fonts'),

  uploadFont: async (file: File, familyName: string): Promise<UserFont> => {
    const extMatch = /\.([a-z0-9]+)$/i.exec(file.name);
    const ext = extMatch ? extMatch[1].toLowerCase() : '';
    if (!FONT_MIME[ext]) throw new TemplateApiError('Font must be a .ttf, .otf or .woff2 file', 400);
    if (file.size <= 0 || file.size > MAX_FONT_BYTES) {
      throw new TemplateApiError('Font files must be 5MB or smaller', 413);
    }
    const presign = await call<{ uploadUrl: string; key: string }>('font_presign', {
      body: { fileName: file.name, contentType: FONT_MIME[ext], size: file.size },
    });
    const putRes = await fetch(presign.uploadUrl, {
      method: 'PUT',
      headers: { 'Content-Type': FONT_MIME[ext] },
      body: file,
    });
    if (!putRes.ok) throw new TemplateApiError('Font upload failed — try again', putRes.status);
    const reg = await call<{ success: boolean; font: UserFont }>('font_register', {
      body: { familyName, fileName: file.name, key: presign.key, size: file.size },
    });
    return reg.font;
  },

  deleteFont: (id: string) => call<{ success: boolean; id: string }>('font_delete', { body: { id } }),

  getBrandKit: () => call<{ brandKit: BrandKit }>('brand_kit'),
  saveBrandKit: (brandKit: BrandKit) =>
    call<{ success: boolean; brandKit: BrandKit }>('brand_kit', { body: brandKit }),
};
