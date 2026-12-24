import { useCallback, useEffect, useRef, useState } from 'react';

type Heard = { results: ArrayLike<ArrayLike<{ transcript: string }>> };
type Recogniser = {
  lang: string; interimResults: boolean; continuous: boolean;
  onresult: ((event: Heard) => void) | null; onerror: ((event: { error: string }) => void) | null; onend: (() => void) | null;
  start: () => void; abort: () => void;
};

function recogniser(): (new () => Recogniser) | undefined {
  const browser = window as unknown as { SpeechRecognition?: new () => Recogniser; webkitSpeechRecognition?: new () => Recogniser };
  return browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
}

/** Speaking instead of typing, on phones and browsers that can. */
export function useDictation(onText: (text: string) => void) {
  const [listening, setListening] = useState(false);
  const [problem, setProblem] = useState('');
  const current = useRef<Recogniser | null>(null);
  const heard = useRef(onText);
  heard.current = onText;

  const stop = useCallback(() => {
    const running = current.current;
    current.current = null;
    if (running) { running.onresult = null; running.onerror = null; running.onend = null; running.abort(); }
    setListening(false);
  }, []);

  const start = useCallback(() => {
    const Recognition = recogniser();
    if (!Recognition) return;
    stop();
    setProblem('');
    const next = new Recognition();
    next.lang = 'en-NZ';
    next.interimResults = false;
    next.continuous = false;
    next.onresult = (event) => heard.current(Array.from(event.results).map((result) => result[0]?.transcript ?? '').join(' ').trim());
    next.onerror = ({ error }) => setProblem(error === 'not-allowed' ? 'The microphone is not allowed here. Use the mic on your keyboard.' : 'Did not hear that. Try again, or type it.');
    next.onend = () => { current.current = null; setListening(false); };
    current.current = next;
    setListening(true);
    try { next.start(); } catch { stop(); setProblem('Could not start the microphone. Use the mic on your keyboard.'); }
  }, [stop]);

  useEffect(() => stop, [stop]);
  return { available: typeof window !== 'undefined' && Boolean(recogniser()), listening, problem, start, stop };
}
