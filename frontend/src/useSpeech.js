import { useEffect, useRef, useState, useCallback } from "react";
import { NativeBridge } from "./githubApi.js";
import { isCapacitorNative } from "./api.js";

// Apple's speech recognition, where the app can reach it: natively on iPhone,
// and through the Electron preload script on the Mac.
function nativeRecognizer() {
  if (isCapacitorNative()) {
    return { start: () => NativeBridge.startSpeech(), stop: () => NativeBridge.stopSpeech() };
  }
  return window.nativeSpeech || null;
}

// Uses the native recognizer above, otherwise the browser's Web Speech API
// (Chrome and Edge; not Firefox, partial in Safari).
//
// This hook is the seam between the UI and the speech backend. If voice
// input ever needs to move to a server-side service (e.g. Azure Speech),
// only this file changes -- MicButton and NewTaskForm stay the same.
export function useSpeech() {
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const [transcript, setTranscript] = useState("");
  const [error, setError] = useState(null);
  const recognitionRef = useRef(null);

  useEffect(() => {
    if (nativeRecognizer()) {
      setSupported(true);
      // Don't leave the microphone on if the button goes away.
      return () => nativeRecognizer().stop();
    }
    const SpeechRecognition =
      window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setSupported(false);
      return;
    }
    setSupported(true);

    const recognition = new SpeechRecognition();
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.lang = "en-US";

    recognition.onresult = (event) => {
      let text = "";
      for (let i = 0; i < event.results.length; i++) {
        text += event.results[i][0].transcript;
      }
      setTranscript(text);
    };

    recognition.onerror = (event) => {
      setError(event.error || "speech recognition error");
      setListening(false);
    };

    recognition.onend = () => {
      setListening(false);
    };

    recognitionRef.current = recognition;

    return () => {
      recognition.onresult = null;
      recognition.onerror = null;
      recognition.onend = null;
      recognition.abort();
    };
  }, []);

  const start = useCallback(() => {
    const native = nativeRecognizer();
    if (native) {
      setError(null);
      setTranscript("");
      setListening(true);
      native
        .start()
        .then(({ text, error }) => {
          if (text) setTranscript(text);
          else if (error && error !== "busy") setError(error);
        })
        .catch(() => setError("service-not-allowed"))
        .finally(() => setListening(false));
      return;
    }
    if (!recognitionRef.current) return;
    setError(null);
    setTranscript("");
    try {
      recognitionRef.current.start();
      setListening(true);
    } catch {
      // start() throws if already listening -- ignore.
    }
  }, []);

  const stop = useCallback(() => {
    // Native: stays "listening" until the text comes back.
    if (nativeRecognizer()) return void nativeRecognizer().stop();
    recognitionRef.current?.stop();
    setListening(false);
  }, []);

  return { supported, listening, transcript, error, start, stop };
}
