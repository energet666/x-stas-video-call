import { browser } from '$app/environment';

export type IceServerKind = 'stun' | 'turn' | 'dynamic';

export type IceServerEntry = {
  id: string;
  kind: IceServerKind;
  label: string;
  url?: string;
  username?: string;
  credential?: string;
  credentialsUrl?: string;
  custom?: boolean;
};

export type NewIceServerInput = {
  kind: IceServerKind;
  label: string;
  url?: string;
  username?: string;
  credential?: string;
  credentialsUrl?: string;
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
    url: 'turn:openrelay.metered.ca:80'
  },
  {
    id: 'openrelay-443',
    kind: 'turn',
    label: 'OpenRelay (443)',
    url: 'turn:openrelay.metered.ca:443'
  },
  {
    id: 'openrelay-tcp',
    kind: 'turn',
    label: 'OpenRelay (TCP/443)',
    url: 'turn:openrelay.metered.ca:443?transport=tcp'
  }
];

const DEFAULT_SELECTED_IDS = ['google'];
const SELECTED_KEY = 'handshake:selected-ice';
const CUSTOM_KEY = 'handshake:custom-ice';
const CREDENTIALS_KEY = 'handshake:ice-credentials';

type CredentialOverride = { username: string; credential: string };

function isValidUrlForKind(kind: 'stun' | 'turn', url: string): boolean {
  const pattern = kind === 'stun' ? /^stuns?:\S+$/i : /^turns?:\S+$/i;
  return pattern.test(url.trim());
}

function isValidCredentialsUrl(url: string): boolean {
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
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

function loadCredentialOverrides(): Record<string, CredentialOverride> {
  if (!browser) return {};
  try {
    const raw = localStorage.getItem(CREDENTIALS_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export async function fetchDynamicIceServers(credentialsUrl: string): Promise<RTCIceServer[]> {
  const response = await fetch(credentialsUrl);
  if (!response.ok) {
    throw new Error(`Провайдер вернул ошибку ${response.status}.`);
  }
  const data = await response.json();
  if (!Array.isArray(data)) {
    throw new Error('Провайдер вернул неожиданный формат ответа.');
  }
  return data as RTCIceServer[];
}

export class IceServerStore {
  customServers = $state<IceServerEntry[]>(loadCustomServers());
  selectedIds = $state<string[]>(loadSelectedIds());
  credentialOverrides = $state<Record<string, CredentialOverride>>(loadCredentialOverrides());

  get servers(): IceServerEntry[] {
    return [...DEFAULT_ICE_SERVERS, ...this.customServers].map((server) => {
      const override = this.credentialOverrides[server.id];
      if (!override) return server;
      return {
        ...server,
        username: override.username || undefined,
        credential: override.credential || undefined
      };
    });
  }

  get selectedServers(): IceServerEntry[] {
    const ids = new Set(this.selectedIds);
    return this.servers.filter((server) => ids.has(server.id));
  }

  async resolveIceServers(): Promise<RTCIceServer[]> {
    const selected = this.selectedServers;
    const fallback = selected.length ? selected : [DEFAULT_ICE_SERVERS[0]];

    const resolved = await Promise.all(
      fallback.map(async (server) => {
        if (server.kind === 'dynamic') {
          if (!server.credentialsUrl) return [];
          try {
            return await fetchDynamicIceServers(server.credentialsUrl);
          } catch {
            return [];
          }
        }
        return [
          {
            urls: server.url!,
            ...(server.username ? { username: server.username } : {}),
            ...(server.credential ? { credential: server.credential } : {})
          }
        ];
      })
    );

    return resolved.flat();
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
    if (input.kind === 'dynamic') {
      const credentialsUrl = (input.credentialsUrl ?? '').trim();
      if (!isValidCredentialsUrl(credentialsUrl)) {
        return 'Укажите корректный http(s)-адрес API, который отдает список iceServers.';
      }
      if (this.servers.some((server) => server.credentialsUrl === credentialsUrl)) {
        return 'Такой провайдер уже есть в списке.';
      }

      const id = generateId();
      this.customServers = [
        ...this.customServers,
        {
          id,
          kind: 'dynamic',
          label: input.label.trim() || 'Динамический провайдер',
          credentialsUrl,
          custom: true
        }
      ];
      this.selectedIds = [...this.selectedIds, id];
      this.persistCustom();
      this.persistSelected();
      return null;
    }

    const url = (input.url ?? '').trim();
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
    this.clearCredentials(id);
    this.persistCustom();
    this.persistSelected();
  }

  setCredentials(id: string, username: string, credential: string): void {
    const trimmedUsername = username.trim();
    const trimmedCredential = credential.trim();
    if (!trimmedUsername && !trimmedCredential) {
      this.clearCredentials(id);
      return;
    }
    this.credentialOverrides = {
      ...this.credentialOverrides,
      [id]: { username: trimmedUsername, credential: trimmedCredential }
    };
    this.persistCredentials();
  }

  private clearCredentials(id: string): void {
    if (!(id in this.credentialOverrides)) return;
    const { [id]: _removed, ...rest } = this.credentialOverrides;
    this.credentialOverrides = rest;
    this.persistCredentials();
  }

  private persistSelected(): void {
    if (!browser) return;
    localStorage.setItem(SELECTED_KEY, JSON.stringify(this.selectedIds));
  }

  private persistCustom(): void {
    if (!browser) return;
    localStorage.setItem(CUSTOM_KEY, JSON.stringify(this.customServers));
  }

  private persistCredentials(): void {
    if (!browser) return;
    localStorage.setItem(CREDENTIALS_KEY, JSON.stringify(this.credentialOverrides));
  }
}

export const iceServerStore = new IceServerStore();
