import AVFoundation
import Speech

/// Turns one spoken phrase into text with Apple's speech recognition.
/// Shared by the iPhone app and the Mac helper (electron/speech). Call from the
/// main thread. Error codes match the ones the web mic button already explains.
final class SpeechListener {
    private let engine = AVAudioEngine()
    private var request: SFSpeechAudioBufferRecognitionRequest?
    private var task: SFSpeechRecognitionTask?
    private var timer: Timer?
    private var limit: Timer?
    private var text = ""
    private var completion: ((_ text: String, _ error: String?) -> Void)?
    private var stopping = false

    func start(completion: @escaping (_ text: String, _ error: String?) -> Void) {
        guard self.completion == nil else { return completion("", "busy") }
        self.completion = completion
        text = ""
        stopping = false
        SFSpeechRecognizer.requestAuthorization { status in
            guard status == .authorized else {
                return DispatchQueue.main.async { self.finish("not-allowed") }
            }
            AVCaptureDevice.requestAccess(for: .audio) { granted in
                DispatchQueue.main.async {
                    if granted { self.listen() } else { self.finish("not-allowed") }
                }
            }
        }
    }

    /// Stops recording and reports what was heard.
    func stop() {
        guard completion != nil, !stopping else { return }
        stopping = true
        // Stopped before recording began, e.g. while a permission prompt is up.
        guard request != nil else { return finish(nil) }
        stopAudio()
        request?.endAudio()
        // Give the recognizer a moment to settle on the final words.
        wait(1.5) { self.finish(nil) }
    }

    private func listen() {
        guard completion != nil else { return }
        guard let recognizer = SFSpeechRecognizer(locale: Locale(identifier: "en-US")), recognizer.isAvailable else {
            return finish("service-not-allowed")
        }
        #if os(iOS)
        do {
            let session = AVAudioSession.sharedInstance()
            try session.setCategory(.record, mode: .measurement, options: .duckOthers)
            try session.setActive(true, options: .notifyOthersOnDeactivation)
        } catch {
            return finish("audio-capture")
        }
        #endif
        let input = engine.inputNode
        let format = input.outputFormat(forBus: 0)
        guard format.sampleRate > 0, format.channelCount > 0 else { return finish("audio-capture") }

        let request = SFSpeechAudioBufferRecognitionRequest()
        request.shouldReportPartialResults = true
        self.request = request
        input.installTap(onBus: 0, bufferSize: 1024, format: format) { buffer, _ in request.append(buffer) }
        engine.prepare()
        do { try engine.start() } catch { return finish("audio-capture") }

        task = recognizer.recognitionTask(with: request) { result, error in
            DispatchQueue.main.async {
                guard self.request === request else { return }
                if let result {
                    self.text = result.bestTranscription.formattedString
                    if result.isFinal { return self.finish(nil) }
                    // A pause after speaking ends the phrase.
                    if !self.stopping { self.wait(2) { self.stop() } }
                }
                if error != nil { self.finish(self.text.isEmpty ? "no-speech" : nil) }
            }
        }
        wait(8) { self.stop() } // nothing said
        limit = Timer.scheduledTimer(withTimeInterval: 55, repeats: false) { _ in self.stop() }
    }

    private func wait(_ seconds: TimeInterval, then action: @escaping () -> Void) {
        timer?.invalidate()
        timer = Timer.scheduledTimer(withTimeInterval: seconds, repeats: false) { _ in action() }
    }

    private func stopAudio() {
        guard engine.isRunning else { return }
        engine.stop()
        engine.inputNode.removeTap(onBus: 0)
    }

    private func finish(_ error: String?) {
        guard let done = completion else { return }
        completion = nil
        timer?.invalidate()
        limit?.invalidate()
        stopAudio()
        task?.cancel()
        task = nil
        request = nil
        #if os(iOS)
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
        #endif
        done(text, error ?? (text.isEmpty ? "no-speech" : nil))
    }
}
