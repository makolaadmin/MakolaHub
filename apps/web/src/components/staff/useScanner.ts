import { useEffect, useEffectEvent } from "react";
import { ScanReader, SILENCE_MS } from "@/lib/scanner";

type Field = HTMLInputElement | HTMLTextAreaElement;

const TYPED = "input:not([type='radio'], [type='checkbox'], [type='button'], [type='submit']), textarea";

/** A field as it was before the scan typed into it, for React as for the page. */
function keep(field: Field | null) {
  if (!field) return () => {};
  const { value, selectionStart, selectionEnd } = field;
  return () => {
    if (field.value === value) return;
    const type = field instanceof HTMLTextAreaElement ? HTMLTextAreaElement : HTMLInputElement;
    Object.getOwnPropertyDescriptor(type.prototype, "value")!.set!.call(field, value);
    field.dispatchEvent(new Event("input", { bubbles: true }));
    try {
      field.setSelectionRange(selectionStart, selectionEnd);
    } catch {
      // An email or number field has no selection to set.
    }
  };
}

/**
 * Every scan of the till, wherever the cursor is (ADR-152). The code never stays in a field, and the
 * Enter or Tab after it presses no button and leaves no field. Typing by hand passes untouched.
 */
export function useScanner(onCode: (code: string) => void) {
  const scanned = useEffectEvent(onCode);
  useEffect(() => {
    const reader = new ScanReader();
    let restore = () => {};
    let timer = 0;
    const take = (code: string) => {
      restore();
      restore = () => {};
      scanned(code);
    };
    const swallow = (event: KeyboardEvent) => {
      event.preventDefault();
      event.stopImmediatePropagation();
    };
    const onKey = (event: KeyboardEvent) => {
      if (["Shift", "Control", "Alt", "Meta", "CapsLock", "NumLock"].includes(event.key)) return;
      window.clearTimeout(timer);
      // Some scanners end with a line feed, which the browser reads as Ctrl+J.
      const lineFeed = event.ctrlKey && event.key.toLowerCase() === "j";
      if (event.key === "Enter" || event.key === "Tab" || lineFeed) {
        const code = event.repeat ? null : reader.end(event.timeStamp);
        if (code) {
          swallow(event);
          take(code);
        } else if (reader.trails(event.timeStamp)) swallow(event);
        return;
      }
      // A key held down repeats as fast as a scanner types.
      if (event.key.length !== 1 || event.repeat || event.ctrlKey || event.metaKey || event.altKey) {
        reader.reset();
        return;
      }
      if (reader.key(event.key, event.timeStamp))
        restore = keep(event.target instanceof Element ? event.target.closest<Field>(TYPED) : null);
      timer = window.setTimeout(() => {
        const code = reader.silence();
        if (code) take(code);
      }, SILENCE_MS);
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("keydown", onKey, true);
    };
  }, []);
}

let audio: AudioContext | null = null;

/** Two low notes: that scan added nothing. The scanner itself beeps for every code it reads. */
export function soundRefused() {
  try {
    audio ??= new AudioContext();
    void audio.resume();
    for (const start of [audio.currentTime, audio.currentTime + 0.16]) {
      const note = audio.createOscillator();
      const gain = audio.createGain();
      note.type = "square";
      note.frequency.value = 220;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.2, start + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.13);
      note.connect(gain).connect(audio.destination);
      note.start(start);
      note.stop(start + 0.14);
    }
  } catch {
    // No sound on this device: the till says it in words as well.
  }
}
