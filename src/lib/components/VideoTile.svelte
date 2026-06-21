<script lang="ts">
  let {
    stream,
    muted = false,
    label,
    placeholder
  }: {
    stream: MediaStream | null;
    muted?: boolean;
    label: string;
    placeholder: string;
  } = $props();

  let video: HTMLVideoElement;

  $effect(() => {
    if (video && video.srcObject !== stream) {
      video.srcObject = stream;
    }
  });
</script>

<div class="tile" class:empty={!stream}>
  <video bind:this={video} autoplay playsinline {muted}></video>
  {#if !stream}
    <div class="placeholder">
      <span class="avatar">{label.slice(0, 1)}</span>
      <span>{placeholder}</span>
    </div>
  {/if}
  <span class="label">{label}</span>
</div>

<style>
  .tile {
    position: relative;
    min-height: 260px;
    overflow: hidden;
    border: 1px solid var(--line);
    border-radius: 24px;
    background: #111014;
    box-shadow: 0 24px 70px rgb(0 0 0 / 20%);
  }

  video {
    display: block;
    width: 100%;
    height: 100%;
    min-height: 260px;
    object-fit: cover;
    background: #111014;
  }

  .placeholder {
    position: absolute;
    inset: 0;
    display: grid;
    place-content: center;
    justify-items: center;
    gap: 14px;
    color: var(--muted);
  }

  .avatar {
    display: grid;
    width: 72px;
    height: 72px;
    place-items: center;
    border-radius: 50%;
    background: #2b2930;
    color: var(--accent);
    font-size: 28px;
    font-weight: 700;
  }

  .label {
    position: absolute;
    bottom: 14px;
    left: 14px;
    padding: 7px 11px;
    border-radius: 999px;
    background: rgb(0 0 0 / 56%);
    color: white;
    font-size: 13px;
    backdrop-filter: blur(8px);
  }
</style>
