<script lang="ts">
  let {
    value = $bindable(''),
    label,
    hint = '',
    readonly = false,
    placeholder = ''
  }: {
    value?: string;
    label: string;
    hint?: string;
    readonly?: boolean;
    placeholder?: string;
  } = $props();

  let copied = $state(false);

  async function copy(): Promise<void> {
    await navigator.clipboard.writeText(value);
    copied = true;
    window.setTimeout(() => (copied = false), 1800);
  }
</script>

<label>
  <span class="label-row">
    <span>{label}</span>
    {#if hint}<small>{hint}</small>{/if}
  </span>
  <textarea bind:value {readonly} {placeholder} spellcheck="false"></textarea>
</label>

{#if readonly && value}
  <button class="copy" type="button" onclick={copy}>{copied ? 'Скопировано' : 'Копировать код'}</button>
{/if}

<style>
  label {
    display: grid;
    gap: 9px;
  }

  .label-row {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 16px;
    font-weight: 650;
  }

  small {
    color: var(--muted);
    font-size: 12px;
    font-weight: 450;
  }

  textarea {
    width: 100%;
    min-height: 112px;
    resize: vertical;
    border: 1px solid var(--line);
    border-radius: 14px;
    outline: none;
    background: var(--field);
    padding: 13px 14px;
    color: var(--text);
    font: 12px/1.55 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    transition:
      border-color 160ms ease,
      box-shadow 160ms ease;
  }

  textarea:focus {
    border-color: var(--accent);
    box-shadow: 0 0 0 3px rgb(199 255 94 / 12%);
  }

  .copy {
    justify-self: start;
    border: 0;
    background: transparent;
    padding: 0;
    color: var(--accent-dark);
    font: inherit;
    font-size: 13px;
    font-weight: 700;
    cursor: pointer;
  }
</style>
