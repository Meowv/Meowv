import { onBeforeUnmount, watch, type Ref } from 'vue';
import { useMediaStore } from '@/features/media';
import type { Tone } from './definition';

const urls = {
  classic: new URL('./assets/classic.wav', import.meta.url).href,
  soft: new URL('./assets/soft.wav', import.meta.url).href,
};

type Voice = { source: AudioBufferSourceNode; gain: GainNode; owner: symbol };
type Sound = { ready: Promise<AudioBuffer>; buffer?: AudioBuffer };
export function createFishAudio() {
  let context: AudioContext | undefined;
  const sounds = new Map<Tone, Sound>();
  const voices = new Set<Voice>();
  let latest = 0;
  let users = 0;
  function prepare(tone: Tone) {
    let sound = sounds.get(tone);
    if (!sound) {
      // 离线解码不会打开扬声器，播放用的 AudioContext 只在首次敲击时创建。
      const ready = fetch(urls[tone]).then(async (response) => {
        if (!response.ok) throw new Error('Wooden fish sample unavailable');
        const data = await response.arrayBuffer();
        return new OfflineAudioContext(1, 1, 44100).decodeAudioData(data);
      });
      const entry: Sound = { ready };
      sound = entry;
      sounds.set(tone, entry);
      void ready.then(
        (buffer) => {
          entry.buffer = buffer;
        },
        () => {
          if (sounds.get(tone) === entry) sounds.delete(tone);
        },
      );
    }
    return sound;
  }
  function fade(voice: Voice) {
    voices.delete(voice);
    const now = voice.gain.context.currentTime;
    voice.gain.gain.setTargetAtTime(0, now, 0.001);
    voice.source.stop(now + 0.006);
  }
  function connect(onError: () => void) {
    users++;
    let volume = 0,
      disposed = false,
      reported = false;
    const owner = Symbol();
    function setVolume(next: number) {
      volume = Math.max(0, Math.min(next, 1)) * 0.55;
      for (const voice of voices)
        if (voice.owner === owner) {
          if (!volume) fade(voice);
          else voice.gain.gain.setTargetAtTime(volume, voice.gain.context.currentTime, 0.005);
        }
    }
    async function play(tone: Tone) {
      if (!volume || disposed) return;
      const start = performance.now();
      const sequence = ++latest;
      try {
        const ctx = (context ??= new AudioContext({ latencyHint: 'interactive' }));
        const sound = prepare(tone);
        const resume = ctx.state === 'running' ? undefined : ctx.resume();
        let buffer = sound.buffer;
        if (resume || !buffer) {
          [buffer] = await Promise.all([sound.ready, resume]);
          if (
            context !== ctx ||
            sequence !== latest ||
            disposed ||
            !volume ||
            performance.now() - start > 150
          )
            return;
        }
        const source = ctx.createBufferSource();
        const gain = ctx.createGain();
        gain.gain.value = volume;
        source.buffer = buffer;
        source.connect(gain);
        gain.connect(ctx.destination);
        if (voices.size >= 4) fade(voices.values().next().value!);
        const voice = { source, gain, owner };

        source.onended = () => {
          voices.delete(voice);
          source.disconnect();
          gain.disconnect();
        };
        source.start();
        voices.add(voice);
        reported = false;
      } catch {
        if (disposed) return;
        if (!reported && volume) onError();
        reported = true;
      }
    }
    function dispose() {
      if (disposed) return;
      disposed = true;
      for (const voice of voices) if (voice.owner === owner) fade(voice);
      if (--users) return;
      sounds.clear();
      void context?.close().catch(() => {});
      context = undefined;
    }
    return { play, setVolume, dispose };
  }
  return { prepare, connect };
}

const audio = createFishAudio();
export function useWoodenFishAudio(tone: Ref<Tone>, muted: Ref<boolean>, onError: () => void) {
  const media = useMediaStore();
  const channel = audio.connect(onError);
  watch(tone, (value) => audio.prepare(value), { immediate: true });
  watch(() => (muted.value || media.muted ? 0 : media.volume), channel.setVolume, {
    immediate: true,
    flush: 'sync',
  });
  onBeforeUnmount(channel.dispose);
  return {
    play: () => void channel.play(tone.value),
    systemMuted: () => media.muted || media.volume === 0,
  };
}
