<script lang="ts">
  import { onMount } from 'svelte';
  import SignalBox from '$lib/components/SignalBox.svelte';
  import VideoTile from '$lib/components/VideoTile.svelte';
  import Diagnostics from '$lib/components/Diagnostics.svelte';
  import { CallSession, type CallStatus } from '$lib/webrtc/call.svelte';
  import { invitationUrl } from '$lib/webrtc/signaling';
  import { IceProbe, describeReachability } from '$lib/webrtc/ice-probe.svelte';

  type Mode = 'home' | 'host' | 'guest';

  const call = new CallSession();
  let mode = $state<Mode>('home');
  let offerCode = $state('');
  let answerCode = $state('');
  let incomingCode = $state('');
  let copiedLink = $state(false);
  let answerApplied = $state(false);
  let showDiagnostics = $state(false);
  const probe = new IceProbe();
  let busy = $derived(
    call.status === 'requesting-media' ||
      call.status === 'creating-offer' ||
      call.status === 'creating-answer'
  );
  let inCall = $derived(call.status === 'connected' || call.status === 'connecting');

  const statusText: Record<CallStatus, string> = {
    idle: 'Готово к звонку',
    'requesting-media': 'Запрашиваем камеру и микрофон…',
    'creating-offer': 'Создаем приглашение…',
    'waiting-answer': 'Ждем код ответа',
    'creating-answer': 'Создаем ответ…',
    'answer-ready': 'Отправьте код ответа',
    connecting: 'Устанавливаем прямое соединение…',
    connected: 'Соединение установлено',
    disconnected: 'Соединение завершено',
    failed: 'Не удалось продолжить'
  };

  onMount(() => {
    const params = new URLSearchParams(window.location.hash.slice(1));
    const invitation = params.get('join');
    if (invitation) {
      incomingCode = invitation;
      mode = 'guest';
    }
  });

  async function createCall(): Promise<void> {
    mode = 'host';
    offerCode = await call.createOffer().catch(() => '');
  }

  async function joinCall(): Promise<void> {
    answerCode = await call.acceptOffer(incomingCode).catch(() => '');
  }

  async function finishConnection(): Promise<void> {
    try {
      await call.acceptAnswer(incomingCode);
      answerApplied = true;
    } catch {
      answerApplied = false;
    }
  }

  async function copyLink(): Promise<void> {
    await navigator.clipboard.writeText(invitationUrl(offerCode));
    copiedLink = true;
    window.setTimeout(() => (copiedLink = false), 1800);
  }

  async function runProbe(): Promise<void> {
    await probe.run();
  }

  function reset(): void {
    showDiagnostics = false;
    call.stop();
    mode = 'home';
    offerCode = '';
    answerCode = '';
    incomingCode = '';
    answerApplied = false;
    history.replaceState(null, '', `${location.pathname}${location.search}`);
  }
</script>

<svelte:head>
  <title>Handshake — приватные видеозвонки</title>
</svelte:head>

<header>
  <a class="brand" href="/" onclick={(event) => { event.preventDefault(); reset(); }}>
    <span class="logo">H</span>
    <span>Handshake</span>
  </a>
  <span class="privacy"><i></i> без аккаунтов и хранения</span>
</header>

<main>
  {#if mode === 'home'}
    <section class="hero">
      <div class="eyebrow">P2P · WEBRTC · 1:1</div>
      <h1>Видеозвонок,<br /><em>только между вами.</em></h1>
      <p>
        Создайте приглашение и передайте его собеседнику сами. Никаких комнат,
        регистраций и серверного хранения.
      </p>

      <div class="home-actions">
        <button class="primary large" type="button" onclick={createCall}>
          Создать звонок <span>→</span>
        </button>
        <button class="secondary large" type="button" onclick={() => (mode = 'guest')}>
          У меня есть приглашение
        </button>
      </div>

      <div class="facts">
        <span><b>01</b> Медиа идет напрямую</span>
        <span><b>02</b> Коды передаете вы</span>
        <span><b>03</b> После звонка ничего не остается</span>
      </div>

      <div class="network-check">
        <button
          class="secondary compact"
          type="button"
          disabled={probe.state === 'gathering'}
          onclick={runProbe}
        >
          {probe.state === 'gathering' ? 'Проверяем STUN…' : 'Проверить доступность STUN'}
        </button>

        {#if probe.state === 'error'}
          <p class="error">{probe.error}</p>
        {:else if probe.state === 'gathering' || probe.state === 'done'}
          <Diagnostics
            candidates={probe.candidates}
            loading={probe.state === 'gathering'}
            verdict={describeReachability(probe.state, probe.candidates)}
          />
        {/if}
      </div>
    </section>
  {:else}
    <section class="workspace">
      <div class="workspace-head">
        <div>
          <button class="back" type="button" onclick={reset}>← На главную</button>
          <h1>{mode === 'host' ? 'Ваш звонок' : 'Подключение'}</h1>
        </div>
        <div class="workspace-head-right">
          <div class:live={call.status === 'connected'} class="status">
            <i></i>{statusText[call.status]}
          </div>
          <button
            class="diag-toggle"
            type="button"
            onclick={() => (showDiagnostics = !showDiagnostics)}
          >
            {showDiagnostics ? 'Скрыть диагностику' : 'Диагностика ICE'}
          </button>
        </div>
      </div>

      {#if call.error}
        <div class="error" role="alert">{call.error}</div>
      {/if}

      {#if showDiagnostics}
        <div class="diag-panel">
          <Diagnostics
            candidates={call.diagnostics.localCandidates}
            gatheringState={call.diagnostics.gatheringState}
            connectionState={call.diagnostics.iceConnectionState}
            selectedPair={call.diagnostics.selectedPair}
            verdict={describeReachability(
              call.diagnostics.gatheringState === 'complete' ? 'done' : 'gathering',
              call.diagnostics.localCandidates
            )}
          />
        </div>
      {/if}

      {#if mode === 'host' && offerCode && !answerApplied}
        <div class="panel split">
          <div>
            <span class="step">Шаг 1</span>
            <h2>Отправьте приглашение</h2>
            <p>Передайте ссылку или код собеседнику через любой удобный канал.</p>
            <SignalBox value={offerCode} label="Код приглашения" readonly />
            <button class="secondary compact" type="button" onclick={copyLink}>
              {copiedLink ? 'Ссылка скопирована' : 'Скопировать ссылку-приглашение'}
            </button>
          </div>
          <div>
            <span class="step">Шаг 2</span>
            <h2>Вставьте ответ</h2>
            <p>Собеседник пришлет ответный код. Вставьте его сюда.</p>
            <SignalBox
              bind:value={incomingCode}
              label="Код ответа"
              placeholder="hc1.…"
            />
            <button
              class="primary"
              type="button"
              disabled={!incomingCode.trim() || busy}
              onclick={finishConnection}
            >
              Подключиться
            </button>
          </div>
        </div>
      {:else if mode === 'guest' && !answerCode}
        <div class="panel centered">
          <span class="step">Подключиться к звонку</span>
          <h2>Вставьте приглашение</h2>
          <p>Разрешите камеру и микрофон после проверки кода.</p>
          <SignalBox
            bind:value={incomingCode}
            label="Код приглашения"
            placeholder="hc1.…"
          />
          <button
            class="primary"
            type="button"
            disabled={!incomingCode.trim() || busy}
            onclick={joinCall}
          >
            {busy ? 'Подготавливаем…' : 'Создать ответ'}
          </button>
        </div>
      {:else if mode === 'guest' && answerCode}
        <div class="panel centered">
          <span class="step">Последний шаг</span>
          <h2>Отправьте код ответа</h2>
          <p>Верните этот код создателю звонка. Соединение запустится автоматически.</p>
          <SignalBox value={answerCode} label="Код ответа" readonly />
        </div>
      {/if}

      {#if call.localStream || inCall}
        <div class:preview={!inCall} class="videos">
          {#if inCall}
            <VideoTile
              stream={call.remoteStream}
              label="Собеседник"
              placeholder={call.status === 'connected' ? 'Камера выключена' : 'Ожидаем подключение'}
            />
          {/if}
          <VideoTile stream={call.localStream} muted label="Вы" placeholder="Камера не запущена" />
        </div>

        <div class="media-controls">
          <button
            class:off={!call.microphoneEnabled}
            type="button"
            onclick={() => call.toggleMicrophone()}
            aria-label="Переключить микрофон"
          >
            {call.microphoneEnabled ? 'Микрофон' : 'Микрофон выкл.'}
          </button>
          <button
            class:off={!call.cameraEnabled}
            type="button"
            onclick={() => call.toggleCamera()}
            aria-label="Переключить камеру"
          >
            {call.cameraEnabled ? 'Камера' : 'Камера выкл.'}
          </button>
          <button class="hangup" type="button" onclick={reset}>Завершить</button>
        </div>
      {/if}
    </section>
  {/if}
</main>

<footer>
  <span>Handshake / экспериментальный P2P-инструмент</span>
  <span>Для соединения используется публичный STUN</span>
</footer>

<style>
  :global(*) {
    box-sizing: border-box;
  }

  :global(:root) {
    font-family:
      Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    color: var(--text);
    background: var(--bg);
    font-synthesis: none;
    --bg: #f3f1eb;
    --text: #18171b;
    --muted: #77737c;
    --line: #d9d5cc;
    --panel: #fbfaf6;
    --field: #f1efe9;
    --accent: #c7ff5e;
    --accent-dark: #4f720e;
  }

  :global(body) {
    margin: 0;
    min-width: 320px;
    min-height: 100vh;
  }

  :global(button),
  :global(textarea) {
    font: inherit;
  }

  header,
  footer,
  main {
    width: min(1180px, calc(100% - 40px));
    margin-inline: auto;
  }

  header {
    display: flex;
    min-height: 88px;
    align-items: center;
    justify-content: space-between;
    border-bottom: 1px solid var(--line);
  }

  .brand {
    display: flex;
    align-items: center;
    gap: 10px;
    color: inherit;
    text-decoration: none;
    font-weight: 750;
    letter-spacing: -0.02em;
  }

  .logo {
    display: grid;
    width: 34px;
    height: 34px;
    place-items: center;
    border-radius: 10px;
    background: var(--text);
    color: var(--accent);
  }

  .privacy,
  .status {
    display: flex;
    align-items: center;
    gap: 8px;
    color: var(--muted);
    font-size: 13px;
  }

  .privacy i,
  .status i {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: #94b94b;
  }

  main {
    min-height: calc(100vh - 160px);
  }

  .hero {
    padding: clamp(70px, 11vw, 145px) 0 80px;
  }

  .eyebrow,
  .step {
    color: var(--accent-dark);
    font-size: 12px;
    font-weight: 800;
    letter-spacing: 0.14em;
    text-transform: uppercase;
  }

  h1,
  h2,
  p {
    margin-top: 0;
  }

  .hero h1 {
    max-width: 900px;
    margin-bottom: 28px;
    font-size: clamp(54px, 8.5vw, 112px);
    line-height: 0.9;
    letter-spacing: -0.07em;
  }

  .hero h1 em {
    color: var(--muted);
    font-family: Georgia, serif;
    font-weight: 400;
  }

  .hero > p {
    max-width: 580px;
    margin-bottom: 38px;
    color: var(--muted);
    font-size: clamp(17px, 2vw, 21px);
    line-height: 1.55;
  }

  .home-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
    margin-bottom: 100px;
  }

  button {
    border-radius: 999px;
    cursor: pointer;
    transition:
      transform 150ms ease,
      opacity 150ms ease,
      background 150ms ease;
  }

  button:hover:not(:disabled) {
    transform: translateY(-1px);
  }

  button:disabled {
    cursor: not-allowed;
    opacity: 0.45;
  }

  .primary,
  .secondary {
    border: 1px solid var(--text);
    padding: 13px 20px;
    font-weight: 700;
  }

  .primary {
    background: var(--text);
    color: white;
  }

  .secondary {
    background: transparent;
    color: var(--text);
  }

  .large {
    padding: 18px 25px;
  }

  .primary span {
    padding-left: 20px;
    color: var(--accent);
  }

  .compact {
    margin-top: 14px;
    padding: 10px 15px;
    font-size: 13px;
  }

  .facts {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    border-top: 1px solid var(--line);
  }

  .network-check {
    display: grid;
    gap: 14px;
    margin-top: 34px;
  }

  .network-check .error {
    margin: 0;
  }

  .diag-panel {
    margin: 0 0 20px;
  }

  .facts span {
    display: flex;
    gap: 18px;
    padding: 20px 20px 20px 0;
    color: var(--muted);
    font-size: 13px;
  }

  .facts b {
    color: var(--text);
  }

  .workspace {
    padding: 46px 0 70px;
  }

  .workspace-head {
    display: flex;
    align-items: end;
    justify-content: space-between;
    margin-bottom: 28px;
  }

  .workspace-head h1 {
    margin: 8px 0 0;
    font-size: clamp(34px, 5vw, 58px);
    letter-spacing: -0.055em;
  }

  .back {
    border: 0;
    background: transparent;
    padding: 0;
    color: var(--muted);
    font-size: 13px;
  }

  .workspace-head-right {
    display: flex;
    align-items: center;
    gap: 10px;
  }

  .status {
    border: 1px solid var(--line);
    border-radius: 999px;
    padding: 9px 13px;
    background: var(--panel);
  }

  .diag-toggle {
    border: 1px solid var(--line);
    border-radius: 999px;
    background: transparent;
    padding: 9px 13px;
    color: var(--muted);
    font-size: 13px;
    font-weight: 650;
  }

  .status.live {
    color: var(--text);
  }

  .status.live i {
    background: #5dd05d;
    box-shadow: 0 0 0 4px rgb(93 208 93 / 15%);
  }

  .videos {
    display: grid;
    grid-template-columns: 2fr 1fr;
    gap: 14px;
    margin-top: 28px;
  }

  .videos.preview {
    width: min(360px, 100%);
    grid-template-columns: 1fr;
  }

  .media-controls {
    display: flex;
    justify-content: center;
    gap: 9px;
    margin: 18px 0 28px;
  }

  .media-controls button {
    border: 1px solid var(--line);
    background: var(--panel);
    padding: 11px 16px;
    color: var(--text);
    font-size: 13px;
    font-weight: 650;
  }

  .media-controls button.off,
  .media-controls .hangup {
    border-color: #ddc4c1;
    background: #f3dcda;
    color: #8f2922;
  }

  .panel {
    border: 1px solid var(--line);
    border-radius: 24px;
    background: var(--panel);
    box-shadow: 0 18px 60px rgb(58 50 39 / 7%);
  }

  .panel.split {
    display: grid;
    grid-template-columns: 1fr 1fr;
  }

  .panel.split > div {
    min-width: 0;
    padding: clamp(24px, 4vw, 42px);
  }

  .panel.split > div + div {
    border-left: 1px solid var(--line);
  }

  .panel.centered {
    width: min(620px, 100%);
    margin-inline: auto;
    padding: clamp(26px, 5vw, 48px);
  }

  .panel h2 {
    margin: 9px 0 8px;
    font-size: 27px;
    letter-spacing: -0.035em;
  }

  .panel p {
    margin-bottom: 24px;
    color: var(--muted);
    font-size: 14px;
    line-height: 1.5;
  }

  .panel .primary {
    margin-top: 18px;
  }

  .error {
    margin: 0 0 20px;
    border: 1px solid #e3b5b0;
    border-radius: 14px;
    background: #f8dfdc;
    padding: 13px 16px;
    color: #8f2922;
    font-size: 14px;
  }

  footer {
    display: flex;
    min-height: 72px;
    align-items: center;
    justify-content: space-between;
    border-top: 1px solid var(--line);
    color: var(--muted);
    font-size: 11px;
    text-transform: uppercase;
    letter-spacing: 0.08em;
  }

  @media (max-width: 760px) {
    header,
    footer,
    main {
      width: min(100% - 26px, 1180px);
    }

    .privacy {
      display: none;
    }

    .hero {
      padding-top: 70px;
    }

    .hero h1 {
      font-size: clamp(48px, 16vw, 76px);
    }

    .home-actions {
      display: grid;
      margin-bottom: 70px;
    }

    .facts,
    .panel.split,
    .videos {
      grid-template-columns: 1fr;
    }

    .facts span {
      border-bottom: 1px solid var(--line);
    }

    .workspace-head {
      align-items: start;
      gap: 15px;
    }

    .status {
      max-width: 170px;
    }

    .panel.split > div + div {
      border-top: 1px solid var(--line);
      border-left: 0;
    }

    footer {
      display: grid;
      gap: 7px;
      padding: 20px 0;
    }
  }
</style>
