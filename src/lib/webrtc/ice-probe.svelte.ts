const ICE_SERVERS: RTCIceServer[] = [{ urls: 'stun:stun.l.google.com:19302' }];

export type CandidateKind = 'host' | 'srflx' | 'prflx' | 'relay';

export type CandidateSummary = {
  kind: CandidateKind;
  protocol: string;
  address: string | null;
};

export type ProbeState = 'idle' | 'gathering' | 'done' | 'error';

export function toCandidateSummary(candidate: RTCIceCandidate): CandidateSummary {
  return {
    kind: (candidate.type ?? 'host') as CandidateKind,
    protocol: candidate.protocol ?? '',
    address: candidate.address ?? null
  };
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

  async run(timeoutMs = 5000): Promise<void> {
    this.state = 'gathering';
    this.candidates = [];
    this.error = '';

    const peer = new RTCPeerConnection({ iceServers: ICE_SERVERS });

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
      peer.close();
    }
  }
}
