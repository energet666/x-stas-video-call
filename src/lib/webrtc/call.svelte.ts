import { decodeSignal, encodeSignal } from './signaling';
import { toCandidateSummary, type CandidateSummary } from './ice-probe.svelte';
import { iceServerStore } from './ice-servers.svelte';

export type CallStatus =
  | 'idle'
  | 'requesting-media'
  | 'creating-offer'
  | 'waiting-answer'
  | 'creating-answer'
  | 'answer-ready'
  | 'connecting'
  | 'connected'
  | 'disconnected'
  | 'failed';

export type SelectedCandidatePair = {
  local: CandidateSummary;
  remote: CandidateSummary;
};

export type CallDiagnostics = {
  gatheringState: RTCIceGatheringState;
  iceConnectionState: RTCIceConnectionState;
  localCandidates: CandidateSummary[];
  selectedPair: SelectedCandidatePair | null;
};

function initialDiagnostics(): CallDiagnostics {
  return {
    gatheringState: 'new',
    iceConnectionState: 'new',
    localCandidates: [],
    selectedPair: null
  };
}

function waitForIceGathering(peer: RTCPeerConnection): Promise<void> {
  if (peer.iceGatheringState === 'complete') return Promise.resolve();

  return new Promise((resolve) => {
    const onStateChange = () => {
      if (peer.iceGatheringState === 'complete') {
        peer.removeEventListener('icegatheringstatechange', onStateChange);
        resolve();
      }
    };
    peer.addEventListener('icegatheringstatechange', onStateChange);
  });
}

export class CallSession {
  status = $state<CallStatus>('idle');
  localStream = $state<MediaStream | null>(null);
  remoteStream = $state<MediaStream | null>(null);
  microphoneEnabled = $state(true);
  cameraEnabled = $state(true);
  error = $state('');
  connectionLabel = $state('');
  diagnostics = $state<CallDiagnostics>(initialDiagnostics());

  private peer: RTCPeerConnection | null = null;

  async createOffer(): Promise<string> {
    this.error = '';
    this.status = 'requesting-media';

    try {
      await this.ensureMedia();
      await this.createPeer();
      this.status = 'creating-offer';

      const offer = await this.peer!.createOffer();
      await this.peer!.setLocalDescription(offer);
      await waitForIceGathering(this.peer!);

      const generatedCode = await encodeSignal('offer', this.peer!.localDescription!);
      this.status = 'waiting-answer';
      return generatedCode;
    } catch (error) {
      this.handleError(error);
      throw error;
    }
  }

  async acceptOffer(code: string): Promise<string> {
    this.error = '';
    this.status = 'requesting-media';

    try {
      const signal = await decodeSignal(code, 'offer');
      await this.ensureMedia();
      await this.createPeer();
      this.status = 'creating-answer';

      await this.peer!.setRemoteDescription(signal.description);
      const answer = await this.peer!.createAnswer();
      await this.peer!.setLocalDescription(answer);
      await waitForIceGathering(this.peer!);

      const generatedCode = await encodeSignal('answer', this.peer!.localDescription!);
      this.status = 'answer-ready';
      return generatedCode;
    } catch (error) {
      this.handleError(error);
      throw error;
    }
  }

  async acceptAnswer(code: string): Promise<void> {
    this.error = '';

    try {
      if (!this.peer || !this.peer.localDescription) {
        throw new Error('Сначала создайте приглашение.');
      }
      const signal = await decodeSignal(code, 'answer');
      this.status = 'connecting';
      await this.peer.setRemoteDescription(signal.description);
    } catch (error) {
      this.handleError(error);
      throw error;
    }
  }

  toggleMicrophone(): void {
    this.microphoneEnabled = !this.microphoneEnabled;
    this.localStream?.getAudioTracks().forEach((track) => {
      track.enabled = this.microphoneEnabled;
    });
  }

  toggleCamera(): void {
    this.cameraEnabled = !this.cameraEnabled;
    this.localStream?.getVideoTracks().forEach((track) => {
      track.enabled = this.cameraEnabled;
    });
  }

  stop(): void {
    this.peer?.close();
    this.peer = null;
    this.localStream?.getTracks().forEach((track) => track.stop());
    this.remoteStream?.getTracks().forEach((track) => track.stop());
    this.localStream = null;
    this.remoteStream = null;
    this.status = 'idle';
    this.error = '';
    this.connectionLabel = '';
    this.diagnostics = initialDiagnostics();
    this.microphoneEnabled = true;
    this.cameraEnabled = true;
  }

  private async ensureMedia(): Promise<void> {
    if (this.localStream?.active) return;

    if (!window.isSecureContext) {
      throw new Error(
        'Камера и микрофон недоступны по HTTP. Откройте приложение через HTTPS.'
      );
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error(
        'В этом браузере недоступен доступ к камере и микрофону. Проверьте HTTPS и разрешения сайта.'
      );
    }

    this.localStream = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: { echoCancellation: true, noiseSuppression: true }
    });
  }

  private async createPeer(): Promise<void> {
    this.peer?.close();
    const iceServers = await iceServerStore.resolveIceServers();
    const peer = new RTCPeerConnection({ iceServers });
    this.peer = peer;
    this.remoteStream = new MediaStream();
    this.diagnostics = initialDiagnostics();

    this.localStream?.getTracks().forEach((track) => {
      peer.addTrack(track, this.localStream!);
    });

    peer.addEventListener('track', (event) => {
      const stream = event.streams[0];
      if (stream) {
        this.remoteStream = stream;
      } else {
        this.remoteStream?.addTrack(event.track);
      }
    });

    peer.addEventListener('connectionstatechange', () => {
      this.connectionLabel = peer.connectionState;
      if (peer.connectionState === 'connected') this.status = 'connected';
      if (peer.connectionState === 'connecting') this.status = 'connecting';
      if (peer.connectionState === 'disconnected' || peer.connectionState === 'closed') {
        this.status = 'disconnected';
      }
      if (peer.connectionState === 'failed') {
        this.status = 'failed';
        this.error =
          'Не удалось установить прямое соединение. Возможно, сети участников требуют TURN-сервер.';
      }
    });

    peer.addEventListener('icecandidate', (event) => {
      if (!event.candidate) return;
      this.diagnostics.localCandidates = [
        ...this.diagnostics.localCandidates,
        toCandidateSummary(event.candidate)
      ];
    });

    peer.addEventListener('icegatheringstatechange', () => {
      this.diagnostics.gatheringState = peer.iceGatheringState;
    });

    peer.addEventListener('iceconnectionstatechange', () => {
      this.diagnostics.iceConnectionState = peer.iceConnectionState;
      if (peer.iceConnectionState === 'connected' || peer.iceConnectionState === 'completed') {
        void this.updateSelectedPair();
      }
    });
  }

  private async updateSelectedPair(): Promise<void> {
    if (!this.peer) return;

    const stats = await this.peer.getStats();
    let pair: RTCIceCandidatePairStats | null = null;

    stats.forEach((report) => {
      if (report.type === 'transport') {
        const transport = report as RTCTransportStats;
        if (transport.selectedCandidatePairId) {
          const candidate = stats.get(transport.selectedCandidatePairId);
          if (candidate) pair = candidate as RTCIceCandidatePairStats;
        }
      }
    });

    if (!pair) {
      stats.forEach((report) => {
        if (report.type === 'candidate-pair' && (report as RTCIceCandidatePairStats).nominated) {
          pair = report as RTCIceCandidatePairStats;
        }
      });
    }

    const resolvedPair = pair as RTCIceCandidatePairStats | null;
    if (!resolvedPair) return;

    const local = stats.get(resolvedPair.localCandidateId);
    const remote = stats.get(resolvedPair.remoteCandidateId);
    if (!local || !remote) return;

    this.diagnostics.selectedPair = {
      local: {
        kind: local.candidateType as CandidateSummary['kind'],
        protocol: local.protocol ?? '',
        address: local.address ?? local.ip ?? null,
        port: local.port ?? null
      },
      remote: {
        kind: remote.candidateType as CandidateSummary['kind'],
        protocol: remote.protocol ?? '',
        address: remote.address ?? remote.ip ?? null,
        port: remote.port ?? null
      }
    };
  }

  private handleError(error: unknown): void {
    this.status = 'failed';
    if (error instanceof DOMException && error.name === 'NotAllowedError') {
      this.error = 'Доступ к камере или микрофону запрещен.';
    } else {
      this.error = error instanceof Error ? error.message : 'Произошла неизвестная ошибка.';
    }
  }
}
