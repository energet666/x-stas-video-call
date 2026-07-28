import { browser } from '$app/environment';

export type IceServerKind = 'stun' | 'turn';

export type IceServerEntry = {
  id: string;
  kind: IceServerKind;
  label: string;
  url: string;
  username?: string;
  credential?: string;
  custom?: boolean;
};

export type NewIceServerInput = {
  kind: IceServerKind;
  label: string;
  url: string;
  username?: string;
  credential?: string;
};

export const DEFAULT_ICE_SERVERS: IceServerEntry[] = [
  { id: 'google', kind: 'stun', label: 'Google', url: 'stun:stun.l.google.com:19302' },
  { id: 'google-alt', kind: 'stun', label: 'Google (альт.)', url: 'stun:stun1.l.google.com:19302' },
  { id: 'cloudflare', kind: 'stun', label: 'Cloudflare', url: 'stun:stun.cloudflare.com:3478' },
  { id: 'twilio', kind: 'stun', label: 'Twilio', url: 'stun:global.stun.twilio.com:3478' },
  { id: 'stunprotocol', kind: 'stun', label: 'stunprotocol.org', url: 'stun:stun.stunprotocol.org:3478' },
  {
    id: 'openrelay-udp',
    kind: 'turn',
    label: 'OpenRelay (UDP/80)',
    url: 'turn:openrelay.metered.ca:80',
    username: 'openrelayproject',
    credential: 'openrelayproject'
  },
  {
    id: 'openrelay-443',
    kind: 'turn',
    label: 'OpenRelay (443)',
    url: 'turn:openrelay.metered.ca:443',
    username: 'openrelayproject',
    credential: 'openrelayproject'
  },
  {
    id: 'openrelay-tcp',
    kind: 'turn',
    label: 'OpenRelay (TCP/443)',
    url: 'turn:openrelay.metered.ca:443?transport=tcp',
    username: 'openrelayproject',
    credential: 'openrelayproject'
  }
];

const DEFAULT_SELECTED_IDS = ['google'];
const SELECTED_KEY = 'handshake:selected-ice';
const CUSTOM_KEY = 'handshake:custom-ice';

function isValidUrlForKind(kind: IceServerKind, url: string): boolean {
  const pattern = kind === 'stun' ? /^stuns?:\S+$/i : /^turns?:\S+$/i;
  return pattern.test(url.trim());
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

function loadCustomServers(): IceServerEntry[] {
  if (!browser) return [];
  try {
    const raw = localStorage.getItem(CUSTOM_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export class IceServerStore {
  customServers = $state<IceServerEntry[]>(loadCustomServers());
  selectedIds = $state<string[]>(loadSelectedIds());

  get servers(): IceServerEntry[] {
    return [...DEFAULT_ICE_SERVERS, ...this.customServers];
  }

  get selectedServers(): IceServerEntry[] {
    const ids = new Set(this.selectedIds);
    return this.servers.filter((server) => ids.has(server.id));
  }

  get rtcIceServers(): RTCIceServer[] {
    const selected = this.selectedServers;
    const fallback = selected.length ? selected : [DEFAULT_ICE_SERVERS[0]];
    return fallback.map((server) => ({
      urls: server.url,
      ...(server.username ? { username: server.username } : {}),
      ...(server.credential ? { credential: server.credential } : {})
    }));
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

  addCustom(input: NewIceServerInput): string | null {
    const url = input.url.trim();
    if (!isValidUrlForKind(input.kind, url)) {
      return input.kind === 'stun'
        ? 'Адрес STUN должен начинаться с stun: или stuns: и не содержать пробелов.'
        : 'Адрес TURN должен начинаться с turn: или turns: и не содержать пробелов.';
    }
    if (input.kind === 'turn' && (!input.username?.trim() || !input.credential?.trim())) {
      return 'Для TURN нужны имя пользователя и пароль.';
    }
    if (this.servers.some((server) => server.url === url)) {
      return 'Такой сервер уже есть в списке.';
    }

    const id = generateId();
    this.customServers = [
      ...this.customServers,
      {
        id,
        kind: input.kind,
        label: input.label.trim() || url,
        url,
        username: input.username?.trim() || undefined,
        credential: input.credential?.trim() || undefined,
        custom: true
      }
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

export const iceServerStore = new IceServerStore();
