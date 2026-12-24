'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

const KEY = 'tastora.sound';
let audio: AudioContext | undefined;

/** Two rising notes. Made here, so there is no file to load when it matters. */
function play(): void {
  audio ??= new AudioContext();
  const start = audio.currentTime + 0.02;
  [660, 880].forEach((frequency, index) => {
    const at = start + index * 0.18;
    const note = audio!.createOscillator();
    const volume = audio!.createGain();
    note.frequency.value = frequency;
    volume.gain.setValueAtTime(0.0001, at);
    volume.gain.exponentialRampToValueAtTime(0.4, at + 0.02);
    volume.gain.exponentialRampToValueAtTime(0.0001, at + 0.5);
    note.connect(volume).connect(audio!.destination);
    note.start(at);
    note.stop(at + 0.55);
  });
}

/**
 * Plays a sound when `ids` gains one that was not there before. `ids` is undefined while loading,
 * and what is there first makes no sound.
 */
export function useChime(ids: string[] | undefined) {
  const [isOn, setIsOn] = useState(false);
  const known = useRef<Set<string>>(undefined);
  const key = ids?.join();

  useEffect(() => {
    // Storage does not exist while the page is rendered on the server.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setIsOn(read());
    // Browsers keep a page silent until someone has touched it.
    const wake = () => {
      if (!read()) return;
      audio ??= new AudioContext();
      void audio.resume();
    };
    window.addEventListener('pointerdown', wake);
    return () => window.removeEventListener('pointerdown', wake);
  }, []);

  useEffect(() => {
    if (key === undefined) return;
    const now = key ? key.split(',') : [];
    const before = known.current;
    known.current = new Set([...(before ?? []), ...now]);
    if (isOn && before && now.some((id) => !before.has(id))) play();
  }, [isOn, key]);

  const toggle = useCallback((next: boolean) => {
    setIsOn(next);
    write(next);
    // So that people know what to listen for.
    if (next) play();
  }, []);
  return { isOn, toggle };
}

function read(): boolean {
  try {
    return localStorage.getItem(KEY) !== null;
  } catch {
    return false;
  }
}

function write(isOn: boolean): void {
  try {
    if (isOn) localStorage.setItem(KEY, '1');
    else localStorage.removeItem(KEY);
  } catch {
    // The choice then lasts until the page is reloaded.
  }
}
