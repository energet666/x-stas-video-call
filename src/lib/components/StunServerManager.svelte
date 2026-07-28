<script lang="ts">
  import { stunServers, type StunServer } from '$lib/webrtc/stun-servers.svelte';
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
  let newLabel = $state('');
  let newUrl = $state('');
  let addError = $state('');

  function resultFor(id: string): RowResult {
    return results[id] ?? idleResult;
  }

  async function testServer(server: StunServer): Promise<void> {
    results[server.id] = { ...idleResult, state: 'testing' };
    const probe = new IceProbe();
    await probe.run([{ urls: server.url }]);
    results[server.id] = {
      state: probe.state === 'error' ? 'error' : 'done',
      counts: countByKind(probe.candidates),
      elapsedMs: probe.elapsedMs,
      error: probe.error
    };
  }

  function addServer(): void {
    const error = stunServers.addCustom(newLabel, newUrl);
    if (error) {
      addError = error;
      return;
    }
    addError = '';
    newLabel = '';
    newUrl = '';
  }
</script>

<div class="manager">
  <ul class="servers">
    {#each stunServers.servers as server (server.id)}
      {@const result = resultFor(server.id)}
      <li>
        <label class="pick">
          <input
            type="checkbox"
            checked={stunServers.isSelected(server.id)}
            onchange={() => stunServers.toggle(server.id)}
          />
          <span class="label">{server.label}</span>
          <span class="url">{server.url}</span>
        </label>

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
            <span class="verdict" class:bad={result.counts.srflx === 0 && result.counts.relay === 0}>
              {#if result.counts.srflx === 0 && result.counts.relay === 0}
                недоступен
              {:else}
                отвечает
              {/if}
              · srflx {result.counts.srflx} · {result.elapsedMs} мс
            </span>
          {/if}

          {#if server.custom}
            <button class="remove" type="button" onclick={() => stunServers.removeCustom(server.id)}>
              ×
            </button>
          {/if}
        </div>
      </li>
    {/each}
  </ul>

  <div class="add">
    <input type="text" placeholder="Название (необязательно)" bind:value={newLabel} />
    <input type="text" placeholder="stun:example.com:3478" bind:value={newUrl} />
    <button class="secondary compact" type="button" onclick={addServer}>Добавить сервер</button>
  </div>
  {#if addError}<p class="error">{addError}</p>{/if}
</div>

<style>
  .manager {
    display: grid;
    gap: 16px;
    border: 1px solid var(--line);
    border-radius: 16px;
    background: var(--field);
    padding: 16px 18px;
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

  .add {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
  }

  .add input {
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
    margin: 0;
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
