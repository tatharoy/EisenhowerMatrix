// Mac helper for the mic button: listens for one phrase, prints it as a line
// of JSON and exits. A line on stdin (or closing it) stops the recording.
import Foundation

let listener = SpeechListener()
listener.start { text, error in
    var reply = ["text": text]
    if let error { reply["error"] = error }
    FileHandle.standardOutput.write(try! JSONSerialization.data(withJSONObject: reply))
    exit(0)
}
DispatchQueue.global().async {
    _ = readLine()
    DispatchQueue.main.async { listener.stop() }
}
RunLoop.main.run()
