export type CandidateKind = 'host' | 'srflx' | 'prflx' | 'relay';

export type CandidateSummary = {
  kind: CandidateKind;
  protocol: string;
  address: string | null;
  port: number | null;
};

export type ProbeState = 'idle' | 'gathering' | 'done' | 'error';

export function toCandidateSummary(candidate: RTCIceCandidate): CandidateSummary {
  return {
    kind: (candidate.type ?? 'host') as CandidateKind,
    protocol: candidate.protocol ?? '',
    address: candidate.address ?? null,
    port: candidate.port ?? null
  };
}

export function formatEndpoint(candidate: CandidateSummary): string | null {
  if (!candidate.address) return null;
  const host = candidate.address.includes(':') ? `[${candidate.address}]` : candidate.address;
  return candidate.port === null ? host : `${host}:${candidate.port}`;
}

/** Уникальные внешние адреса (srflx/relay) — то, что видит собеседник. */
export function externalEndpoints(candidates: CandidateSummary[]): string[] {
  const seen = new Set<string>();
  for (const candidate of candidates) {
    if (candidate.kind !== 'srflx' && candidate.kind !== 'relay') continue;
    const endpoint = formatEndpoint(candidate);
    if (endpoint) seen.add(endpoint);
  }
  return [...seen];
}

export type NatType = 'unknown' | 'blocked' | 'cone' | 'symmetric';

export type NatAnalysis = {
  type: NatType;
  endpoints: string[];
};

/**
 * Тип NAT определяется по одному соединению, опросившему несколько STUN-серверов:
 * локальный сокет один, поэтому разные внешние порты для одного и того же ip
 * означают, что NAT выдает маппинг под каждого получателя (симметричный).
 * Сравнивать порты между отдельными запусками нельзя — там разные локальные сокеты.
 */
export function analyzeNat(candidates: CandidateSummary[], serversTested: number): NatAnalysis {
  const srflx = candidates.filter((candidate) => candidate.kind === 'srflx' && candidate.address);
  const endpoints = externalEndpoints(srflx);

  if (!srflx.length) return { type: 'blocked', endpoints };

  const portsByAddress = new Map<string, Set<number | null>>();
  for (const candidate of srflx) {
    const ports = portsByAddress.get(candidate.address!) ?? new Set<number | null>();
    ports.add(candidate.port);
    portsByAddress.set(candidate.address!, ports);
  }

  const symmetric = [...portsByAddress.values()].some((ports) => ports.size > 1);
  if (symmetric) return { type: 'symmetric', endpoints };
  if (serversTested >= 2) return { type: 'cone', endpoints };
  return { type: 'unknown', endpoints };
}

export function countByKind(candidates: CandidateSummary[]): Record<CandidateKind, number> {
  return {
    host: candidates.filter((c) => c.kind === 'host').length,
    srflx: candidates.filter((c) => c.kind === 'srflx').length,
    prflx: candidates.filter((c) => c.kind === 'prflx').length,
    relay: candidates.filter((c) => c.kind === 'relay').length
  };
}

export function describeReachability(state: ProbeState, candidates: CandidateSummary[]): string {
  if (state === 'error') return '';
  if (state !== 'done') return '';

  const counts = countByKind(candidates);
  if (counts.srflx === 0 && counts.relay === 0) {
    return 'STUN недоступен: браузер видит только локальные адреса. Похоже, UDP к STUN-серверу блокируется сетью или провайдером.';
  }
  return 'STUN отвечает: браузер получил внешний адрес через STUN. Если звонок всё равно не соединяется, дело может быть в сети собеседника или в отсутствии TURN.';
}

export class IceProbe {
  state = $state<ProbeState>('idle');
  candidates = $state<CandidateSummary[]>([]);
  error = $state('');
  elapsedMs = $state<number | null>(null);

  async run(iceServers: RTCIceServer[], timeoutMs = 5000): Promise<void> {
    this.state = 'gathering';
    this.candidates = [];
    this.error = '';
    this.elapsedMs = null;

    const started = performance.now();
    const peer = new RTCPeerConnection({ iceServers });

    try {
      peer.createDataChannel('probe');

      const gatheringComplete = new Promise<void>((resolve) => {
        const timer = window.setTimeout(resolve, timeoutMs);
        peer.addEventListener('icegatheringstatechange', () => {
          if (peer.iceGatheringState === 'complete') {
            window.clearTimeout(timer);
            resolve();
          }
        });
      });

      peer.addEventListener('icecandidate', (event) => {
        if (!event.candidate) return;
        this.candidates = [...this.candidates, toCandidateSummary(event.candidate)];
      });

      const offer = await peer.createOffer();
      await peer.setLocalDescription(offer);
      await gatheringComplete;
      this.state = 'done';
    } catch (error) {
      this.error = error instanceof Error ? error.message : 'Не удалось выполнить проверку сети.';
      this.state = 'error';
    } finally {
      this.elapsedMs = Math.round(performance.now() - started);
      peer.close();
    }
  }
}
