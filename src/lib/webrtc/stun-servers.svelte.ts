import { browser } from '$app/environment';

export type StunServer = {
  id: string;
  label: string;
  url: string;
  custom?: boolean;
};

export const DEFAULT_STUN_SERVERS: StunServer[] = [
  { id: 'google', label: 'Google', url: 'stun:stun.l.google.com:19302' },
  { id: 'google-alt', label: 'Google (альт.)', url: 'stun:stun1.l.google.com:19302' },
  { id: 'cloudflare', label: 'Cloudflare', url: 'stun:stun.cloudflare.com:3478' },
  { id: 'twilio', label: 'Twilio', url: 'stun:global.stun.twilio.com:3478' },
  { id: 'stunprotocol', label: 'stunprotocol.org', url: 'stun:stun.stunprotocol.org:3478' }
];

const DEFAULT_SELECTED_IDS = [DEFAULT_STUN_SERVERS[0].id];
const SELECTED_KEY = 'handshake:selected-stun';
const CUSTOM_KEY = 'handshake:custom-stun';

function isValidStunUrl(url: string): boolean {
  return /^stuns?:\S+$/i.test(url.trim());
}

function generateId(): string {
  return `custom-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function loadSelectedIds(): string[] {
  if (!browser) return DEFAULT_SELECTED_IDS;
  try {
    const raw = localStorage.getItem(SELECTED_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    return Array.isArray(parsed) ? parsed : DEFAULT_SELECTED_IDS;
  } catch {
    return DEFAULT_SELECTED_IDS;
  }
}

function loadCustomServers(): StunServer[] {
  if (!browser) return [];
  try {
    const raw = localStorage.getItem(CUSTOM_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export class StunServerStore {
  customServers = $state<StunServer[]>(loadCustomServers());
  selectedIds = $state<string[]>(loadSelectedIds());

  get servers(): StunServer[] {
    return [...DEFAULT_STUN_SERVERS, ...this.customServers];
  }

  get selectedServers(): StunServer[] {
    const ids = new Set(this.selectedIds);
    return this.servers.filter((server) => ids.has(server.id));
  }

  get iceServers(): RTCIceServer[] {
    const selected = this.selectedServers;
    const fallback = selected.length ? selected : [DEFAULT_STUN_SERVERS[0]];
    return fallback.map((server) => ({ urls: server.url }));
  }

  isSelected(id: string): boolean {
    return this.selectedIds.includes(id);
  }

  toggle(id: string): void {
    this.selectedIds = this.isSelected(id)
      ? this.selectedIds.filter((existing) => existing !== id)
      : [...this.selectedIds, id];
    this.persistSelected();
  }

  addCustom(label: string, url: string): string | null {
    const trimmedUrl = url.trim();
    if (!isValidStunUrl(trimmedUrl)) {
      return 'Адрес должен начинаться с stun: или stuns: и не содержать пробелов.';
    }
    if (this.servers.some((server) => server.url === trimmedUrl)) {
      return 'Такой сервер уже есть в списке.';
    }

    const id = generateId();
    this.customServers = [
      ...this.customServers,
      { id, label: label.trim() || trimmedUrl, url: trimmedUrl, custom: true }
    ];
    this.selectedIds = [...this.selectedIds, id];
    this.persistCustom();
    this.persistSelected();
    return null;
  }

  removeCustom(id: string): void {
    this.customServers = this.customServers.filter((server) => server.id !== id);
    this.selectedIds = this.selectedIds.filter((existing) => existing !== id);
    this.persistCustom();
    this.persistSelected();
  }

  private persistSelected(): void {
    if (!browser) return;
    localStorage.setItem(SELECTED_KEY, JSON.stringify(this.selectedIds));
  }

  private persistCustom(): void {
    if (!browser) return;
    localStorage.setItem(CUSTOM_KEY, JSON.stringify(this.customServers));
  }
}

export const stunServers = new StunServerStore();
