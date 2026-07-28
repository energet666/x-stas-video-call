<script lang="ts">
  import { formatEndpoint, type CandidateSummary } from '$lib/webrtc/ice-probe.svelte';
  import type { SelectedCandidatePair } from '$lib/webrtc/call.svelte';

  let {
    candidates,
    gatheringState = '',
    connectionState = '',
    selectedPair = null,
    verdict = '',
    loading = false
  }: {
    candidates: CandidateSummary[];
    gatheringState?: string;
    connectionState?: string;
    selectedPair?: SelectedCandidatePair | null;
    verdict?: string;
    loading?: boolean;
  } = $props();

  const kindLabel: Record<string, string> = {
    host: 'host (локальный)',
    srflx: 'srflx (через STUN)',
    prflx: 'prflx',
    relay: 'relay (через TURN)'
  };

  let counts = $derived({
    host: candidates.filter((c) => c.kind === 'host').length,
    srflx: candidates.filter((c) => c.kind === 'srflx').length,
    prflx: candidates.filter((c) => c.kind === 'prflx').length,
    relay: candidates.filter((c) => c.kind === 'relay').length
  });
</script>

<div class="diagnostics">
  {#if gatheringState || connectionState}
    <div class="row states">
      {#if gatheringState}<span>ICE gathering: <b>{gatheringState}</b></span>{/if}
      {#if connectionState}<span>ICE connection: <b>{connectionState}</b></span>{/if}
    </div>
  {/if}

  <div class="row counts">
    <span class:zero={counts.host === 0}>host: <b>{counts.host}</b></span>
    <span class:zero={counts.srflx === 0}>srflx: <b>{counts.srflx}</b></span>
    <span class:zero={counts.relay === 0}>relay: <b>{counts.relay}</b></span>
    {#if loading}<span class="pending">собираем кандидатов…</span>{/if}
  </div>

  {#if selectedPair}
    <div class="row pair">
      <span>Выбрана пара: <b>{kindLabel[selectedPair.local.kind] ?? selectedPair.local.kind}</b> ↔ <b>{kindLabel[selectedPair.remote.kind] ?? selectedPair.remote.kind}</b></span>
      {#if formatEndpoint(selectedPair.local) || formatEndpoint(selectedPair.remote)}
        <span class="addr">
          {formatEndpoint(selectedPair.local) ?? '—'} → {formatEndpoint(selectedPair.remote) ?? '—'}
        </span>
      {/if}
    </div>
  {/if}

  {#if verdict}
    <p class:bad={counts.srflx === 0 && counts.relay === 0} class="verdict">{verdict}</p>
  {/if}

  {#if candidates.length}
    <details>
      <summary>Все кандидаты ({candidates.length})</summary>
      <ul>
        {#each candidates as candidate, index (index)}
          <li>
            <span class="kind">{kindLabel[candidate.kind] ?? candidate.kind}</span>
            <span class="proto">{candidate.protocol}</span>
            {#if candidate.address}<span class="addr">{formatEndpoint(candidate)}</span>{/if}
          </li>
        {/each}
      </ul>
    </details>
  {/if}
</div>

<style>
  .diagnostics {
    display: grid;
    gap: 10px;
    border: 1px solid var(--line);
    border-radius: 16px;
    background: var(--field);
    padding: 16px 18px;
    font-size: 13px;
  }

  .row {
    display: flex;
    flex-wrap: wrap;
    gap: 14px;
    color: var(--muted);
  }

  .row b {
    color: var(--text);
  }

  .counts .zero b {
    color: var(--muted);
  }

  .pair .addr {
    color: var(--text);
    font: 12px/1.4 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  }

  .pending {
    color: var(--accent-dark);
    font-weight: 650;
  }

  .verdict {
    margin: 0;
    color: var(--accent-dark);
    font-weight: 650;
    line-height: 1.5;
  }

  .verdict.bad {
    color: #8f2922;
  }

  details {
    color: var(--muted);
  }

  summary {
    cursor: pointer;
    font-weight: 650;
    color: var(--text);
  }

  ul {
    display: grid;
    gap: 6px;
    margin: 10px 0 0;
    padding: 0;
    list-style: none;
    font: 12px/1.4 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  }

  li {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
  }

  .kind {
    min-width: 130px;
    color: var(--text);
  }
</style>
