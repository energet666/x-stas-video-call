<script lang="ts">
  import {
    iceServerStore,
    fetchDynamicIceServers,
    type IceServerEntry,
    type IceServerKind
  } from '$lib/webrtc/ice-servers.svelte';
  import { IceProbe, countByKind, type CandidateKind } from '$lib/webrtc/ice-probe.svelte';

  type RowResult = {
    state: 'idle' | 'testing' | 'done' | 'error';
    counts: Record<CandidateKind, number>;
    elapsedMs: number | null;
    error: string;
  };

  const idleResult: RowResult = {
    state: 'idle',
    counts: { host: 0, srflx: 0, prflx: 0, relay: 0 },
    elapsedMs: null,
    error: ''
  };

  let results = $state<Record<string, RowResult>>({});

  let newKind = $state<IceServerKind>('stun');
  let newLabel = $state('');
  let newUrl = $state('');
  let newUsername = $state('');
  let newCredential = $state('');
  let newCredentialsUrl = $state('');
  let addError = $state('');

  let stunServers = $derived(iceServerStore.servers.filter((server) => server.kind === 'stun'));
  let turnServers = $derived(iceServerStore.servers.filter((server) => server.kind === 'turn'));
  let dynamicServers = $derived(
    iceServerStore.servers.filter((server) => server.kind === 'dynamic')
  );

  function resultFor(id: string): RowResult {
    return results[id] ?? idleResult;
  }

  function isReachable(server: IceServerEntry, counts: RowResult['counts']): boolean {
    if (server.kind === 'turn') return counts.relay > 0;
    if (server.kind === 'dynamic') return counts.srflx > 0 || counts.relay > 0;
    return counts.srflx > 0;
  }

  async function testServer(server: IceServerEntry): Promise<void> {
    results[server.id] = { ...idleResult, state: 'testing' };
    const probe = new IceProbe();

    if (server.kind === 'dynamic') {
      try {
        const iceServers = await fetchDynamicIceServers(server.credentialsUrl!);
        await probe.run(iceServers);
        results[server.id] = {
          state: probe.state === 'error' ? 'error' : 'done',
          counts: countByKind(probe.candidates),
          elapsedMs: probe.elapsedMs,
          error: probe.error
        };
      } catch (error) {
        results[server.id] = {
          ...idleResult,
          state: 'error',
          error: error instanceof Error ? error.message : 'Не удалось получить креды у провайдера.'
        };
      }
      return;
    }

    const iceServer: RTCIceServer = {
      urls: server.url!,
      ...(server.username ? { username: server.username } : {}),
      ...(server.credential ? { credential: server.credential } : {})
    };
    await probe.run([iceServer]);
    results[server.id] = {
      state: probe.state === 'error' ? 'error' : 'done',
      counts: countByKind(probe.candidates),
      elapsedMs: probe.elapsedMs,
      error: probe.error
    };
  }

  function addServer(): void {
    const error = iceServerStore.addCustom({
      kind: newKind,
      label: newLabel,
      url: newUrl,
      username: newUsername,
      credential: newCredential,
      credentialsUrl: newCredentialsUrl
    });
    if (error) {
      addError = error;
      return;
    }
    addError = '';
    newLabel = '';
    newUrl = '';
    newUsername = '';
    newCredential = '';
    newCredentialsUrl = '';
  }
</script>

{#snippet serverRow(server: IceServerEntry)}
  {@const result = resultFor(server.id)}
  <li>
    <label class="pick">
      <input
        type="checkbox"
        checked={iceServerStore.isSelected(server.id)}
        onchange={() => iceServerStore.toggle(server.id)}
      />
      <span class="label">{server.label}</span>
      <span class="url">{server.url ?? server.credentialsUrl}</span>
    </label>

    {#if server.kind === 'turn'}
      <div class="creds">
        <input
          type="text"
          placeholder="Имя пользователя"
          value={server.username ?? ''}
          oninput={(event) =>
            iceServerStore.setCredentials(
              server.id,
              (event.currentTarget as HTMLInputElement).value,
              server.credential ?? ''
            )}
        />
        <input
          type="text"
          placeholder="Пароль"
          value={server.credential ?? ''}
          oninput={(event) =>
            iceServerStore.setCredentials(
              server.id,
              server.username ?? '',
              (event.currentTarget as HTMLInputElement).value
            )}
        />
      </div>
    {/if}

    <div class="test">
      <button
        class="secondary compact"
        type="button"
        disabled={result.state === 'testing'}
        onclick={() => testServer(server)}
      >
        {result.state === 'testing' ? 'Проверяем…' : 'Тест'}
      </button>

      {#if result.state === 'error'}
        <span class="verdict bad">{result.error}</span>
      {:else if result.state === 'done'}
        {@const reachable = isReachable(server, result.counts)}
        <span class="verdict" class:bad={!reachable}>
          {reachable ? 'отвечает' : 'недоступен'}
          · srflx {result.counts.srflx} · relay {result.counts.relay}
          · {result.elapsedMs} мс
        </span>
      {/if}

      {#if server.custom}
        <button class="remove" type="button" onclick={() => iceServerStore.removeCustom(server.id)}>
          ×
        </button>
      {/if}
    </div>
  </li>
{/snippet}

<div class="manager">
  <section>
    <h3>STUN</h3>
    <ul class="servers">
      {#each stunServers as server (server.id)}
        {@render serverRow(server)}
      {/each}
    </ul>
  </section>

  <section>
    <h3>TURN</h3>
    <p class="hint">
      TURN ретранслирует медиа через сервер. Полезно, когда STUN не проходит (строгие NAT,
      корпоративные сети). Публичные серверы ниже — это общий ресурс: подходят для проверки, но
      не гарантируют стабильность и приватность.
    </p>
    <ul class="servers">
      {#each turnServers as server (server.id)}
        {@render serverRow(server)}
      {/each}
    </ul>
  </section>

  {#if dynamicServers.length}
    <section>
      <h3>Динамические провайдеры</h3>
      <p class="hint">
        Провайдер вроде Metered отдает временные TURN-креды через свой API (например,
        <code>https://ваше-приложение.metered.live/api/v1/turn/credentials?apiKey=…</code>).
        Приложение запрашивает их заново перед каждым звонком.
      </p>
      <ul class="servers">
        {#each dynamicServers as server (server.id)}
          {@render serverRow(server)}
        {/each}
      </ul>
    </section>
  {/if}

  <section class="add">
    <h3>Добавить сервер</h3>
    <div class="add-form">
      <div class="kind-toggle">
        <button
          type="button"
          class:active={newKind === 'stun'}
          onclick={() => (newKind = 'stun')}
        >
          STUN
        </button>
        <button
          type="button"
          class:active={newKind === 'turn'}
          onclick={() => (newKind = 'turn')}
        >
          TURN
        </button>
        <button
          type="button"
          class:active={newKind === 'dynamic'}
          onclick={() => (newKind = 'dynamic')}
        >
          Провайдер (API)
        </button>
      </div>
      <input type="text" placeholder="Название (необязательно)" bind:value={newLabel} />
      {#if newKind === 'dynamic'}
        <input
          type="text"
          placeholder="https://ваше-приложение.metered.live/api/v1/turn/credentials?apiKey=…"
          bind:value={newCredentialsUrl}
        />
      {:else}
        <input
          type="text"
          placeholder={newKind === 'stun' ? 'stun:example.com:3478' : 'turn:example.com:3478'}
          bind:value={newUrl}
        />
        {#if newKind === 'turn'}
          <input type="text" placeholder="Имя пользователя" bind:value={newUsername} />
          <input type="text" placeholder="Пароль" bind:value={newCredential} />
        {/if}
      {/if}
      <button class="secondary compact" type="button" onclick={addServer}>Добавить</button>
    </div>
    {#if addError}<p class="error">{addError}</p>{/if}
  </section>
</div>

<style>
  .manager {
    display: grid;
    gap: 20px;
    border: 1px solid var(--line);
    border-radius: 16px;
    background: var(--field);
    padding: 16px 18px;
  }

  h3 {
    margin: 0 0 10px;
    font-size: 14px;
    letter-spacing: 0.02em;
    text-transform: uppercase;
    color: var(--muted);
  }

  .hint {
    margin: 0 0 12px;
    color: var(--muted);
    font-size: 13px;
    line-height: 1.5;
  }

  .servers {
    display: grid;
    gap: 10px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .servers li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    border-bottom: 1px solid var(--line);
    padding-bottom: 10px;
  }

  .servers li:last-child {
    border-bottom: 0;
    padding-bottom: 0;
  }

  .pick {
    display: flex;
    align-items: center;
    gap: 10px;
    cursor: pointer;
  }

  .creds {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  .creds input {
    width: 150px;
    border: 1px solid var(--line);
    border-radius: 8px;
    background: var(--panel);
    padding: 7px 10px;
    color: var(--text);
    font-size: 12px;
  }

  .label {
    font-weight: 650;
  }

  .url {
    color: var(--muted);
    font: 12px/1.4 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  }

  .test {
    display: flex;
    align-items: center;
    gap: 10px;
  }

  .verdict {
    color: var(--accent-dark);
    font-size: 12px;
    font-weight: 650;
    white-space: nowrap;
  }

  .verdict.bad {
    color: #8f2922;
  }

  .remove {
    border: 0;
    background: transparent;
    padding: 0 4px;
    color: var(--muted);
    font-size: 16px;
    line-height: 1;
  }

  .add-form {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
  }

  .kind-toggle {
    display: flex;
    border: 1px solid var(--line);
    border-radius: 10px;
    overflow: hidden;
  }

  .kind-toggle button {
    border: 0;
    background: transparent;
    padding: 9px 14px;
    color: var(--muted);
    font-size: 13px;
    font-weight: 650;
  }

  .kind-toggle button.active {
    background: var(--text);
    color: var(--panel);
  }

  .add-form input {
    flex: 1;
    min-width: 160px;
    border: 1px solid var(--line);
    border-radius: 10px;
    background: var(--panel);
    padding: 9px 12px;
    color: var(--text);
    font-size: 13px;
  }

  .error {
    margin: 8px 0 0;
    color: #8f2922;
    font-size: 13px;
  }

  button {
    border-radius: 999px;
    cursor: pointer;
  }

  .secondary {
    border: 1px solid var(--text);
    background: transparent;
    color: var(--text);
    font-weight: 700;
  }

  .compact {
    padding: 8px 14px;
    font-size: 13px;
  }

  button:disabled {
    cursor: not-allowed;
    opacity: 0.45;
  }
</style>
